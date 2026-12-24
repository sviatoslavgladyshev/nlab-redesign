// Keeps the site's copy of the nLab up to date (Supabase Edge Function "nlab-mirror-sync"): the safety net
// behind "nlab-live-sync", which brings edits within about a minute. The mirror runs about 5 hours behind
// ncatlab.org, but it has every revision, page ids, renames and deletions.
//
// The nLab pushes every edit to its public mirror, github.com/ncatlab/nlab-content: one commit per
// revision, every 15 minutes, each page in pages/…/<nLab page id>/{name, content.md}. Every 15 minutes
// (pg_cron, see supabase/sync.sql) this function:
//   1. asks GitHub which files changed since the last commit it handled (sync_state.mirror_commit),
//   2. downloads the changed pages and refreshes them in the database (sync_mirror_pages),
//   3. recomputes their smart-search embeddings,
//   4. remembers the new commit and writes a line to sync_log.
// Nothing is ever sent to the nLab: it only reads the public mirror.
//
// Secrets (Edge Functions → Secrets):
//   SYNC_SECRET    required; the scheduler sends it in the x-sync-secret header (also stored in the Vault)
//   GITHUB_TOKEN   optional; any GitHub token without permissions raises GitHub's limit from 60 to 5,000 requests an hour
// Deploy: npx supabase functions deploy nlab-mirror-sync   (verify_jwt = false is set in supabase/config.toml)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { pageMeta } from '../_shared/page-meta.js';

const REPO = 'ncatlab/nlab-content';
const BRANCH = 'master';
const STEP = 100;            // commits handled per round (GitHub lists at most 300 changed files per comparison)
const TIME_BUDGET = 100_000; // ms; Edge Functions may run 150 s
const EMBED_LIMIT = 60;      // pages embedded per run; the rest wait for the next run
const EXCLUDED = new Set(['test']); // as src/core/page-visibility.js

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function github(path: string) {
  const token = Deno.env.get('GITHUB_TOKEN');
  const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'nlab-mirror-sync', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok) throw new Error(`GitHub ${path.split('?')[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function raw(commit: string, path: string) {
  const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${commit}/${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`raw ${path}: HTTP ${res.status}`);
  return res.text();
}

// run fn over items, a few at a time
async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
}

// Smart-search embeddings are made by the "search" function, one page per call: the model is too heavy
// to run many times inside this function on the free plan (it stops with WORKER_RESOURCE_LIMIT).
async function embed(pages: { name: string }[], deadline: number) {
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/search`;
  const key = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  let done = 0;
  for (let i = 0; i < pages.length && Date.now() < deadline; i += 3) {
    const results = await Promise.all(pages.slice(i, i + 3).map((p) => fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ embed: p.name }),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
    done += results.filter((r) => r?.embedded).length;
  }
  return done;
}

// One round: from `base` up to at most STEP commits later. Returns the commit reached.
async function syncRound(base: string, totals: Record<string, number>) {
  let cmp = await github(`compare/${base}...${BRANCH}`);
  if (cmp.total_commits === 0) return { reached: base, more: false };
  const more = cmp.total_commits > STEP;
  if (more) cmp = await github(`compare/${base}...${cmp.commits[STEP - 1].sha}`);
  const target: string = cmp.commits[cmp.commits.length - 1].sha; // commits are listed oldest first

  // changed files → nLab pages: pages/…/<id>/name or …/content.md
  const pages = new Map<number, { dir: string; blob: string | null; removed: boolean }>();
  for (const f of cmp.files ?? []) {
    const m = String(f.filename).match(/^pages\/((?:[^/]+\/)*?(\d+))\/(name|content\.md)$/);
    if (!m) continue;
    const id = Number(m[2]);
    const entry = pages.get(id) ?? { dir: m[1], blob: null, removed: false };
    if (m[3] === 'content.md') { entry.blob = f.sha ?? null; entry.removed = f.status === 'removed'; }
    pages.set(id, entry);
  }

  // when the nLab saved each page's newest revision in this range (commit messages: "Update date: … / Page name: …"),
  // so a version the live sync already has newer is not replaced (see sync_mirror_pages)
  const revisedAt = new Map<string, string>();
  for (const c of cmp.commits ?? []) {
    const msg = String(c.commit?.message ?? '');
    const when = msg.match(/^Update date: (.+)$/m)?.[1]?.trim();
    const page = msg.match(/^Page name: (.+)$/m)?.[1]?.trim().toLowerCase();
    if (!when || !page) continue;
    const iso = new Date(when.replace(' ', 'T')).toISOString();
    if (!revisedAt.has(page) || revisedAt.get(page)! < iso) revisedAt.set(page, iso);
  }

  const deleted = [...pages].filter(([, p]) => p.removed).map(([id]) => id);
  const rows = (await pool([...pages].filter(([, p]) => !p.removed), 8, async ([id, p]) => {
    const [name, source] = await Promise.all([raw(target, `pages/${p.dir}/name`), raw(target, `pages/${p.dir}/content.md`)]);
    if (name == null || source == null) return null;
    const title = name.trim();
    if (!title || EXCLUDED.has(title.toLowerCase())) return null;
    const meta = pageMeta(title, source);
    return { page_id: id, name: title, source, dir: p.dir, blob: p.blob, revised_at: revisedAt.get(title.toLowerCase()) ?? null, ...meta };
  })).filter(Boolean) as Record<string, unknown>[];

  // in batches, so one request stays small; deletions go with the first
  const batches: Record<string, unknown>[][] = [];
  for (let i = 0; i < rows.length; i += 40) batches.push(rows.slice(i, i + 40));
  if (!batches.length && deleted.length) batches.push([]);
  for (const [i, batch] of batches.entries()) {
    const { data, error } = await admin.rpc('sync_mirror_pages', { rows: batch, deleted: i === 0 ? deleted : [] });
    if (error) throw error;
    totals.changed += data.changed; totals.skipped += data.skipped; totals.deleted += data.deleted;
  }
  return { reached: target, more };
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('SYNC_SECRET');
  if (!secret || req.headers.get('x-sync-secret') !== secret) return json({ error: 'Forbidden' }, 403);

  const started = Date.now();
  const totals = { changed: 0, skipped: 0, deleted: 0, embedded: 0 };
  const { data: state } = await admin.from('sync_state').select('value').eq('key', 'mirror_commit').maybeSingle();
  const from = state?.value;
  if (!from) return json({ error: 'sync_state.mirror_commit is missing: run supabase/sync.sql' }, 500);

  let at = from, error: string | null = null;
  try {
    // catch up in rounds while there is time; each round's progress is saved
    for (;;) {
      const { reached, more } = await syncRound(at, totals);
      if (reached !== at) {
        at = reached;
        await admin.from('sync_state').upsert({ key: 'mirror_commit', value: at, updated_at: new Date().toISOString() });
      }
      if (!more || Date.now() - started > TIME_BUDGET) break;
    }
    // refresh smart search for pages that changed (and any left over from earlier runs)
    const { data: todo, error: e } = await admin.rpc('pages_to_embed', { p_limit: EMBED_LIMIT });
    if (e) throw e;
    if (todo?.length) totals.embedded = await embed(todo, started + TIME_BUDGET + 30_000);
  } catch (e) {
    error = String((e as Error)?.message ?? e);
  }

  if (at !== from || error || totals.embedded) {
    await admin.from('sync_log').insert({ from_commit: from, to_commit: at, ...totals, error });
  }
  return json({ from, to: at, ...totals, error, ms: Date.now() - started }, error ? 500 : 200);
});
