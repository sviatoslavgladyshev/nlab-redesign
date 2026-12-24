// End-to-end test of supabase/functions/_shared/nlab-web.js against a LOCAL nLab (see ~/nlab-local).
// It edits pages, so it refuses to run against anything but localhost.
//
//   node scripts/nlab-bridge-test.mjs [http://127.0.0.1:3000]
import { nlabClient, contentHash, isSandboxPage, signedAuthor } from '../supabase/functions/_shared/nlab-web.js';

const BASE = process.argv[2] || 'http://127.0.0.1:3000';
if (!['127.0.0.1', 'localhost'].includes(new URL(BASE).hostname)) {
  console.error(`Refusing to edit pages on ${BASE}: this test only runs against a local nLab.`);
  process.exit(2);
}
const client = () => nlabClient({ baseUrl: BASE, userAgent: 'nlab-new-site-sync' });
const stamp = Date.now().toString(36);
let failed = 0;
const check = (label, cond, detail) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'}  ${label}${cond ? '' : `  ${JSON.stringify(detail)?.slice(0, 300)}`}`);
  if (!cond) failed++;
};

// someone editing in a browser: opens the edit form (takes the lock)
async function openEditor(name, author) {
  return fetch(`${BASE}/nlab/edit/${encodeURIComponent(name)}`, { headers: { Cookie: `author=${encodeURIComponent(author)}` }, redirect: 'manual' });
}

const PAGE = 'categorical trace'; // an ordinary page that hardly any other links to, so that saving it re-renders little; the Sandbox rule is part 9
const a = client();
const start = await a.getPage(PAGE);
check('reads a page with its hash', start && start.hash === await contentHash(PAGE, start.content), start?.name);

// 1. an ordinary edit
const r1 = await a.publish({ name: PAGE, content: `${start.content}\n\nBridge test ${stamp}: a small addition.`, baseHash: start.hash, author: 'Jane Doe (via nlab-redesign)' });
check('saves an edit', r1.status === 'saved', r1);

// 2. a second edit by the same author within 30 minutes: the nLab merges it into the same revision,
//    and the hash still moves on, so the next check is exact
const r2 = await a.publish({ name: PAGE, content: `${r1.content}\nAnd one more line.`, baseHash: r1.hash, author: 'Jane Doe (via nlab-redesign)' });
check('saves a quick follow-up edit (merged revision)', r2.status === 'saved' && r2.hash !== r1.hash, r2);

// 3. conflict: someone else saved after Jane loaded the page
const mid = await a.getPage(PAGE);
const other = await client().publish({ name: PAGE, content: `${mid.content}\nEdited on ncatlab.org by someone else.`, author: 'Other Person' });
check('(someone else edits on the nLab)', other.status === 'saved', other);
const r3 = await a.publish({ name: PAGE, content: `${mid.content}\nJane's stale edit.`, baseHash: mid.hash, author: 'Jane Doe (via nlab-redesign)' });
check('refuses a stale edit: conflict, with the current text', r3.status === 'conflict' && r3.current.content.includes('someone else'), r3);

// 4. locked: someone has the edit form open on ncatlab.org
await openEditor(PAGE, 'Busy Editor');
const r4 = await a.publish({ name: PAGE, content: `${other.content}\nWhile locked.`, baseHash: other.hash, author: 'Jane Doe (via nlab-redesign)' });
check('refuses while someone else holds the lock', r4.status === 'locked' && /Busy Editor/.test(r4.lockedBy || ''), r4);
await fetch(`${BASE}/nlab/cancel_edit/${encodeURIComponent(PAGE)}`, { redirect: 'manual' }); // Busy Editor cancels

// 5. rejected by the spam detector: a complete rewrite by an unknown author
const r5 = await a.publish({ name: PAGE, content: '0123456789 #@! '.repeat(80), baseHash: other.hash, author: 'Jane Doe (via nlab-redesign)' });
check('passes on the spam detector\'s refusal', r5.status === 'rejected' && /spam/i.test(r5.error), r5);
const after5 = await a.getPage(PAGE);
check('a refused edit changes nothing', after5.hash === other.hash, after5.hash);
const r5b = await a.publish({ name: PAGE, content: `${other.content}\nAfter the refusal.`, baseHash: other.hash, author: 'Jane Doe (via nlab-redesign)' });
check('a refused edit leaves the page unlocked', r5b.status === 'saved', r5b);

// 6. new pages need an nForum announcement on the nLab web
const NEW = `Bridge test page ${stamp}`;
const NEW_TEXT = 'A new page made through the bridge.';
const r6 = await a.publish({ name: NEW, create: true, content: NEW_TEXT, author: 'Jane Doe (via nlab-redesign)' });
check('refuses a new page without an announcement', r6.status === 'rejected' && /nForum/.test(r6.error), r6);
const r6b = await a.publish({ name: NEW, create: true, content: NEW_TEXT, author: 'Jane Doe (via nlab-redesign)', announcement: 'New page from the bridge test.' });
check('creates a page with an announcement', r6b.status === 'saved', r6b);
const r6c = await a.publish({ name: NEW, create: true, content: NEW_TEXT, author: 'Jane Doe (via nlab-redesign)', announcement: 'x' });
check('a repeated create (lost answer, retry) is not saved twice', r6c.status === 'saved' && r6c.unchanged, r6c);
const r6d = await a.publish({ name: NEW, create: true, content: 'Different text.', author: 'Jane Doe (via nlab-redesign)', announcement: 'x' });
check('refuses to create a page that exists', r6d.status === 'missing', r6d);

// 7. renames need an announcement too
const made = await a.getPage(NEW);
const RENAMED = `${NEW} renamed`;
const r7 = await a.publish({ name: NEW, newName: RENAMED, content: made.content, baseHash: made.hash, author: 'Jane Doe (via nlab-redesign)' });
check('refuses a rename without an announcement', r7.status === 'rejected' && /nForum/.test(r7.error), r7);
const r7b = await a.publish({ name: NEW, newName: RENAMED, content: made.content, baseHash: made.hash, author: 'Jane Doe (via nlab-redesign)', announcement: 'Renamed for the bridge test.' });
check('renames with an announcement', r7b.status === 'saved' && r7b.name === RENAMED, r7b);

// 8. page ids: renames are followed
const id = await a.pageName('1'); // any id works; this just exercises show_by_id
check('resolves a page id to its name', typeof id === 'string' || id === null, id);

// 9. the rule agreed with the nLab team: only pages whose name starts with "Sandbox"
const sandboxOnly = { author: signedAuthor('Jane Doe', ' (via nlab-redesign)'), allowed: isSandboxPage };
const now = await a.getPage(PAGE);
const r9 = await a.publish({ ...sandboxOnly, name: PAGE, content: `${now.content}\nNot allowed.`, baseHash: now.hash });
check('refuses a page that is not a sandbox', r9.status === 'rejected' && (await a.getPage(PAGE)).hash === now.hash, r9);
const SANDBOX = `Sandbox bridge ${stamp}`;
const r9b = await a.publish({ ...sandboxOnly, name: SANDBOX, create: true, content: 'A sandbox made through the bridge, long enough to be edited again.', announcement: 'x' });
check('creates a sandbox page', r9b.status === 'saved', r9b);
const r9c = await a.publish({ ...sandboxOnly, name: SANDBOX, content: `${r9b.content}\nOne more line.`, baseHash: r9b.hash });
check('edits a sandbox page', r9c.status === 'saved', r9c);
const r9d = await a.publish({ ...sandboxOnly, name: SANDBOX, newName: `Not a box ${stamp}`, content: r9c.content, baseHash: r9c.hash, announcement: 'x' });
check('refuses to rename a sandbox out of the sandboxes', r9d.status === 'rejected', r9d);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
