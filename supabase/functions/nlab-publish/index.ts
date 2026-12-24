// Publishes an edit made on this site to the nLab (Supabase Edge Function "nlab-publish").
//
// The edit is saved on the nLab through its ordinary edit form (../_shared/nlab-web.js): no change to the
// nLab's code is needed, and all its rules apply (page lock, spam checks, history, nForum announcement).
// Agreed with the nLab team: only pages whose name starts with "Sandbox" are edited from here, and every
// request carries the User-Agent "nlab-new-site-sync", so they can block it at any time.
// Once the nLab has stored it, the stored page is copied into this site's database (apply_nlab_publish).
//
// POST, with the signed-in user's token (Authorization: Bearer …)
//   { name, content, base_hash, announcement?, new_name?, create?, note?, request_id }
//   base_hash: contentHash(name, the source the author started from), as nlab-web.js computes it
// Replies
//   200 { status: 'saved', name, hash }
//   409 { status: 'conflict', current: { name, content, hash } }   the page changed on the nLab meanwhile
//   423 { status: 'locked', lockedBy, minutes }                     someone is editing it on the nLab
//   422 { status: 'rejected', error }                               the nLab refused it (its message)
//   403 { status: 'sandbox-only' }                                 only pages named "Sandbox…" may be edited from here
//   404 { status: 'missing' }   400 bad request   401 not signed in   403 no display name
//   429 too many edits          503 publishing to the nLab is switched off
//
// Secrets (Edge Functions → Secrets):
//   NLAB_URL               the nLab to publish to, e.g. http://host.docker.internal:3000 for a local copy.
//                          Unset = switched off (503). Point it at https://ncatlab.org only with the nLab team's OK.
//   NLAB_AUTHOR_SUFFIX     optional, default " (via nlab-redesign)": added to every author name in the nLab history
//   NLAB_PUBLISH_PER_HOUR  optional, default 20: edits per user per hour
import { createClient } from 'npm:@supabase/supabase-js@2';
import { isSandboxPage, nlabClient, signedAuthor } from '../_shared/nlab-web.js';
import { pageMeta } from '../_shared/page-meta.js';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const HTTP: Record<string, number> = { saved: 200, conflict: 409, locked: 423, rejected: 422, missing: 404 };
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const nlabUrl = Deno.env.get('NLAB_URL');
  if (!nlabUrl) return json({ status: 'off', error: 'Publishing to the nLab is switched off.' }, 503);

  // who is publishing
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const user = auth?.user;
  if (!user) return json({ error: 'Please sign in to publish.' }, 401);
  const { data: who } = await admin.rpc('author_name_of', { p_user: user.id });
  if (!who) return json({ error: 'Please set your display name first: it goes into the nLab page history.' }, 403);
  const author = signedAuthor(String(who), Deno.env.get('NLAB_AUTHOR_SUFFIX') || ' (via nlab-redesign)');

  // what
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Expected JSON.' }, 400); }
  const name = str(body.name, 300).trim();
  const content = str(body.content, 2_000_000);
  const requestId = str(body.request_id, 100);
  const create = body.create === true;
  const newName = str(body.new_name, 300).trim() || null;
  const baseHash = str(body.base_hash, 64) || null;
  if (!name || !content.trim() || !requestId) return json({ error: 'name, content and request_id are required.' }, 400);
  if (!create && !baseHash) return json({ error: 'base_hash is required to edit an existing page.' }, 400);

  if (!isSandboxPage(name) || (newName && !isSandboxPage(newName))) {
    return json({ status: 'sandbox-only', error: 'For now, only pages whose name starts with “Sandbox” can be edited on the nLab from here.' }, 403);
  }

  // a retry of a request already handled: answer as before, never save twice
  const { data: seen } = await admin.from('nlab_publish_log').select('status, error, result_name, user_id').eq('request_id', requestId).maybeSingle();
  if (seen) {
    if (seen.user_id !== user.id) return json({ error: 'request_id already used.' }, 400);
    if (seen.status === 'sending') return json({ status: 'sending', error: 'This edit is still being sent.' }, 409);
    return json({ status: seen.status, name: seen.result_name, error: seen.error, repeated: true }, HTTP[seen.status] ?? 500);
  }

  // rate limit
  const perHour = Number(Deno.env.get('NLAB_PUBLISH_PER_HOUR') ?? 20);
  const { count } = await admin.from('nlab_publish_log').select('id', { count: 'exact', head: true })
    .eq('user_id', user.id).gt('at', new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= perHour) return json({ error: 'That is a lot of edits: please wait a little before publishing more.' }, 429);

  const { data: logRow, error: logErr } = await admin.from('nlab_publish_log')
    .insert({ user_id: user.id, request_id: requestId, page_name: name, new_name: newName }).select('id').single();
  if (logErr) return json({ error: logErr.code === '23505' ? 'This edit is already being sent.' : logErr.message }, 409);
  const finish = (patch: Record<string, unknown>) =>
    admin.from('nlab_publish_log').update({ ...patch, finished_at: new Date().toISOString() }).eq('id', logRow.id);

  try {
    const nlab = nlabClient({ baseUrl: nlabUrl, userAgent: 'nlab-new-site-sync' });
    const result = await nlab.publish({
      name, content, baseHash, author, create, newName, allowed: isSandboxPage,
      announcement: str(body.announcement, 5000),
    });

    if (result.status === 'saved') {
      const meta = pageMeta(result.name, result.content);
      const { error } = await admin.rpc('apply_nlab_publish', {
        p_old_name: name, p_name: result.name, p_source: result.content, p_kind: meta.kind, p_summary: meta.summary,
        p_fields: meta.fields, p_links: meta.links, p_aliases: meta.aliases, p_user: user.id, p_author_name: author,
        p_note: str(body.note, 500),
      });
      // the edit is on the nLab either way; if the copy here failed, the mirror sync brings it later
      await finish({ status: 'saved', result_name: result.name, error: error ? `copy here: ${error.message}` : null });
      embed(result.name);
      return json({ status: 'saved', name: result.name, hash: result.hash });
    }

    await finish({ status: result.status, error: 'error' in result ? result.error : null });
    return json(result, HTTP[result.status] ?? 500);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // unknown whether the nLab stored it: free the request_id, so a retry checks again (and never saves twice:
    // the nLab then already holds this text, which publish() reports as saved)
    await admin.from('nlab_publish_log').delete().eq('id', logRow.id);
    return json({ status: 'failed', error: `Could not reach the nLab: ${message}` }, 502);
  }
});

// refresh the page's smart-search embedding (best effort)
function embed(name: string) {
  const key = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify({ embed: name }),
  }).catch(() => {});
}
