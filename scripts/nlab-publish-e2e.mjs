// End-to-end test of publishing to the nLab: a signed-in user → Edge Function nlab-publish → the nLab's edit
// form → the nLab's history → this site's database. LOCAL ONLY: a local Supabase (supabase start, with
// schema/content/rag/sync/publish .sql applied) and the local nLab from ~/nlab-local on 127.0.0.1:3000.
//
//   supabase functions serve nlab-publish --env-file <file with NLAB_URL=http://host.docker.internal:3000>
//   node scripts/nlab-publish-e2e.mjs
import { createClient } from '@supabase/supabase-js';
import { nlabClient, contentHash, normalize } from '../supabase/functions/_shared/nlab-web.js';
import { execFileSync } from 'node:child_process';
const status = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
const API = status.API_URL, ANON = status.ANON_KEY, SERVICE = status.SERVICE_ROLE_KEY;
for (const url of [API, 'http://127.0.0.1:3000']) {
  if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) { console.error(`Refusing: ${url} is not local.`); process.exit(2); }
}
const admin = createClient(API, SERVICE, { auth: { persistSession: false } });
const nlab = nlabClient({ baseUrl: 'http://127.0.0.1:3000' });
const PAGE = `Sandbox e2e ${Date.now().toString(36)}`;
await nlab.publish({ name: PAGE, create: true, author: 'Local Tester', announcement: 'x', content: 'A page to try publishing on. It needs a few sentences, so that a complete rewrite can be told apart from an edit by the spam detector.' });
let failed = 0; const RUN = 'r' + Date.now();
const check = (l, c, d) => { console.log(`${c ? 'ok  ' : 'FAIL'}  ${l}${c ? '' : '  ' + JSON.stringify(d).slice(0, 300)}`); if (!c) failed++; };

// the site's copy of the page, as the mirror import would have it (LF line endings)
const live = await nlab.getPage(PAGE);
await admin.from('pages').delete().eq('name', PAGE);
const { error: pe } = await admin.from('pages').insert({ name: PAGE, source: normalize(live.content), origin: 'mirror', mirror_dir: '0/0/0/0/999' });
check('(site copy of the page)', !pe, pe);

// a signed-in user with a display name
const email = `e2e-${Date.now()}@example.test`;
const { data: u } = await admin.auth.admin.createUser({ email, password: 'pw-e2e-123456', email_confirm: true });
await admin.from('profiles').insert({ user_id: u.user.id, display_name: 'Ada Tester' });
const userClient = createClient(API, ANON, { auth: { persistSession: false } });
const { data: s } = await userClient.auth.signInWithPassword({ email, password: 'pw-e2e-123456' });
const token = s.session.access_token;

const call = (body) => fetch(`${API}/functions/v1/nlab-publish`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(async (r) => ({ http: r.status, ...(await r.json()) }));

const original = normalize(live.content);
const edited = `${original}\n\nEnd-to-end test line ${Date.now()}.`;
const base_hash = await contentHash(PAGE, original);

const r1 = await call({ name: PAGE, content: edited, base_hash, request_id: RUN + '-1', note: 'e2e' });
check('publishes through the Edge Function (200 saved)', r1.http === 200 && r1.status === 'saved', r1);
const onNlab = await nlab.getPage(PAGE);
check('the edit is on the nLab', normalize(onNlab.content) === edited, onNlab.content.slice(-80));
const { data: copy } = await admin.from('pages').select('source, origin, updated_by_name').eq('name', PAGE).single();
check('the site copy is updated at once, still owned by the nLab', normalize(copy.source) === edited && copy.origin === 'mirror', copy && { origin: copy.origin, by: copy.updated_by_name });
check('author recorded as "Ada Tester (via nlab-redesign)"', copy.updated_by_name === 'Ada Tester (via nlab-redesign)', copy.updated_by_name);

const r2 = await call({ name: PAGE, content: edited, base_hash, request_id: RUN + '-1' });
check('a retry with the same request_id is answered, not saved again', r2.http === 200 && r2.repeated, r2);

const r3 = await call({ name: PAGE, content: `${original}\nStale.`, base_hash, request_id: RUN + '-2' });
check('a stale base gives 409 with the current text', r3.http === 409 && r3.status === 'conflict' && normalize(r3.current.content) === edited, { http: r3.http, status: r3.status });

const r4 = await call({ name: PAGE, content: 'x'.repeat(50), base_hash: await contentHash(PAGE, edited), request_id: RUN + '-3' });
check('a spam-like rewrite gives 422 with the nLab message', r4.http === 422 && /spam/i.test(r4.error), r4);

const other = await nlab.getPage('adjunction');
const r5 = await call({ name: 'adjunction', content: `${other.content}\nNot allowed.`, base_hash: other.hash, request_id: RUN + '-5' });
check('refuses pages that are not sandboxes (403), and leaves them alone', r5.http === 403 && r5.status === 'sandbox-only' && (await nlab.getPage('adjunction')).hash === other.hash, r5);

const noauth = await fetch(`${API}/functions/v1/nlab-publish`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' }, body: '{}' });
check('refuses without a signed-in user', noauth.status === 401, noauth.status);

const { data: log } = await admin.from('nlab_publish_log').select('request_id, status').order('id');
console.log(log);
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
