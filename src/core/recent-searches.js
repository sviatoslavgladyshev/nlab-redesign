// The last few searches, shown under an empty search field (ui/suggest.js). Signed out, they stay in this browser.
// Signed in, they are saved with the account (in its Supabase user metadata) and follow it to other devices; the
// browser then holds a copy, plus the changes not sent yet: a search usually leaves the page before it could be saved.
import { db, dbEnabled, currentUser, initAuth } from './db.js';

const MAX = 5, OWNER = 'nlab-recent-owner', PULLED = 'nlab-recent-pulled';
const storage = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
  drop(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
};
// whose list this is: known from the last visit before the session has been restored
const owner = () => (dbEnabled ? storage.get(OWNER) : null);
const keyOf = (id) => (id ? `nlab-recent:${id}` : 'nlab-recent');
const read = (id = owner()) => ({ list: [], add: [], gone: [], ...storage.get(keyOf(id)) });
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const without = (list, q) => list.filter((x) => !same(x, q));

export const recentSearches = () => read().list;

function change(q, keep) {
  const id = owner(), s = read(id), front = (list) => (keep ? [q, ...without(list, q)].slice(0, MAX) : without(list, q));
  const next = { list: front(s.list) };
  if (id) Object.assign(next, { add: front(s.add), gone: keep ? without(s.gone, q) : [...without(s.gone, q), q] });
  storage.set(keyOf(id), next);
  if (id) sync();
}
export const rememberSearch = (q) => { const text = q.trim().slice(0, 80); if (text.length > 1) change(text, true); };
export const forgetSearch = (q) => change(q, false);

let queue = Promise.resolve();
const sync = () => (queue = queue.then(syncNow).catch(() => { /* offline: sent on a later visit */ }));
async function syncNow() {
  const id = currentUser()?.id;
  if (!id || id !== owner()) return;
  const sent = read(id), waiting = sent.add.length + sent.gone.length;
  if (!waiting && sessionStorage.getItem(PULLED) === id) return; // up to date for this visit
  const { auth } = await db();
  const { data, error } = await auth.getUser();
  if (error) throw error;
  const saved = data.user.user_metadata?.recent_searches;
  const merge = (s) => [...s.add, ...(Array.isArray(saved) ? saved : []).filter((q) => typeof q === 'string' && ![...s.add, ...s.gone].some((x) => same(x, q)))].slice(0, MAX);
  if (waiting) { const { error: failed } = await auth.updateUser({ data: { recent_searches: merge(sent) } }); if (failed) throw failed; }
  if (id !== owner()) return; // signed out meanwhile
  const now = read(id); // whatever changed while this was on its way stays waiting
  storage.set(keyOf(id), { list: merge({ add: [...now.add], gone: now.gone }), add: now.add.filter((q) => !sent.add.includes(q)), gone: now.gone.filter((q) => !sent.gone.includes(q)) });
  sessionStorage.setItem(PULLED, id);
}

function settle() {
  const id = currentUser()?.id || null, before = owner();
  if (before && before !== id) storage.drop(keyOf(before)); // signed out: leave nothing of the account behind
  if (id) { storage.set(OWNER, id); sync(); } else { storage.drop(OWNER); try { sessionStorage.removeItem(PULLED); } catch { /* storage unavailable */ } }
}
if (dbEnabled) {
  initAuth().then(settle, () => {});
  addEventListener('account-change', settle);
}
