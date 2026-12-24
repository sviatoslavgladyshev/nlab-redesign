// Brings edits made on ncatlab.org to this site within about a minute (Supabase Edge Function "nlab-live-sync").
//
// Every minute (pg_cron, see supabase/sync.sql) this function:
//   1. reads the nLab's list of the 15 most recently changed pages: its Atom feed, which the nLab keeps
//      cached and clears on every save (about 8 KB; the same feed any feed reader uses);
//   2. for each page whose nLab time is newer than the version held here, reads its source (/nlab/source/…,
//      also cached on the nLab) and stores it (sync_live_pages);
//   3. refreshes those pages' smart-search embeddings.
// It only reads public pages; nothing is ever sent to the nLab. More than 15 pages changed within one minute
// (rare) are caught by "nlab-mirror-sync", as are renames' page ids and deletions.
//
// Secrets (Edge Functions → Secrets):
//   SYNC_SECRET     required; the scheduler sends it in the x-sync-secret header (as for nlab-mirror-sync)
//   NLAB_READ_URL   optional, default https://ncatlab.org: the nLab to read from (a local copy for testing)
// Deploy: npx supabase functions deploy nlab-live-sync   (verify_jwt = false is set in supabase/config.toml)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { nlabClient } from '../_shared/nlab-web.js';
import { pageMeta } from '../_shared/page-meta.js';

const EXCLUDED = new Set(['test']); // as src/core/page-visibility.js and nlab-mirror-sync
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Smart-search embeddings are made by the "search" function, one page per call (as in nlab-mirror-sync)
// Stops at the deadline, so a run stays well within its minute; pages left over are embedded later by
// nlab-mirror-sync (pages_to_embed).
async function embed(names: string[], deadline: number) {
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/search`;
  const key = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  let done = 0;
  for (const name of names) {
    if (Date.now() > deadline) break;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ embed: name }),
    }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r?.embedded) done++;
  }
  return done;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('SYNC_SECRET');
  if (!secret || req.headers.get('x-sync-secret') !== secret) return json({ error: 'Forbidden' }, 403);

  const started = Date.now();
  const nlab = nlabClient({ baseUrl: Deno.env.get('NLAB_READ_URL') || 'https://ncatlab.org', userAgent: 'nlab-new-site-sync', timeoutMs: 20_000 });
  const totals = { changed: 0, skipped: 0, deleted: 0, embedded: 0 };
  let error: string | null = null, missed = false, newest: string | null = null;

  try {
    const recent = (await nlab.recentChanges()).filter((x) => !EXCLUDED.has(x.name.toLowerCase()));
    newest = recent[0]?.revisedAt ?? null;

    // all 15 newer than the newest seen last time: some changes may have scrolled past (the mirror has them)
    const { data: seen } = await admin.from('sync_state').select('value').eq('key', 'live_newest').maybeSingle();
    if (seen?.value && recent.length && recent.every((x) => x.revisedAt > seen.value)) missed = true;

    // which of them the site holds an older version of (or not at all)
    const { data: held, error: e1 } = await admin.rpc('live_page_times', { names: recent.map((x) => x.name) });
    if (e1) throw e1;
    const byName = new Map((held ?? []).map((h: { name: string; origin: string; nlab_revised_at: string | null }) => [h.name.toLowerCase(), h]));
    const stale = recent.filter((x) => {
      const h = byName.get(x.name.toLowerCase()) as { origin: string; nlab_revised_at: string | null } | undefined;
      if (h?.origin === 'site') return false;                 // edited on this site: never overwritten
      return !h?.nlab_revised_at || new Date(h.nlab_revised_at) < new Date(x.revisedAt);
    });
    totals.skipped = recent.length - stale.length;

    const rows = [];
    for (const x of stale) {
      const page = await nlab.getPage(x.name);
      if (!page) { totals.skipped++; continue; }            // renamed or deleted since: the mirror handles it
      rows.push({ name: page.name, source: page.content.replace(/\r\n?/g, '\n'), revised_at: x.revisedAt, ...pageMeta(page.name, page.content) });
    }
    if (rows.length) {
      const { data, error: e2 } = await admin.rpc('sync_live_pages', { rows });
      if (e2) throw e2;
      totals.changed = data.changed; totals.skipped += data.skipped;
      totals.embedded = await embed(rows.map((r) => r.name), started + 35_000);
    }
    if (newest) await admin.from('sync_state').upsert({ key: 'live_newest', value: newest, updated_at: new Date().toISOString() });
  } catch (e) {
    error = String((e as Error)?.message ?? e);
  }

  if (totals.changed || error || missed) {
    await admin.from('sync_log').insert({ source: 'live', to_commit: newest, ...totals, error: error ?? (missed ? 'more than 15 changes in a minute: the mirror sync brings the rest' : null) });
  }
  return json({ ...totals, newest, missed, error, ms: Date.now() - started }, error ? 500 : 200);
});
