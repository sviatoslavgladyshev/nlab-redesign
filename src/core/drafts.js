// Drafts of edited pages. Always kept in this browser (localStorage), so writing works offline and
// instantly; when you are signed in they are also saved to the site's database, so they follow you
// to every device. On sign-in the two are merged: the newer version of each draft wins.
import { dbEnabled, currentUser, fetchDrafts, saveDraft, deleteDraft } from './db.js';

const PREFIX = 'nlab-draft:';
const draftKey = (name) => `${PREFIX}${name}`;
const local = {
  get(name) { try { return JSON.parse(localStorage.getItem(draftKey(name))); } catch { return null; } },
  set(name, d) { try { localStorage.setItem(draftKey(name), JSON.stringify(d)); return true; } catch { return false; } },
  clear(name) { try { localStorage.removeItem(draftKey(name)); } catch { /* ignore */ } },
  all() {
    try { return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).map((k) => ({ name: k.slice(PREFIX.length), ...JSON.parse(localStorage.getItem(k)) })); } catch { return []; }
  },
};

// The editor saves every few hundred milliseconds while you type; the database gets one write per
// draft every couple of seconds.
const pending = new Map();
const writes = new Map();
const removing = new Set();
let deletionVersion = 0;

function queueWrite(name, write) {
  const next = (writes.get(name) || Promise.resolve()).catch(() => {}).then(write);
  writes.set(name, next);
  const cleanup = () => { if (writes.get(name) === next) writes.delete(name); };
  next.then(cleanup, cleanup);
  return next;
}

const pushLater = (name) => {
  if (!dbEnabled || !currentUser()) return;
  clearTimeout(pending.get(name));
  pending.set(name, setTimeout(() => {
    pending.delete(name);
    const d = local.get(name);
    queueWrite(name, () => d ? store(name, d) : deleteDraft(name)).catch(() => { /* stays local; synced on next sign-in */ });
  }, 1500));
};

// `synced` remembers which version the database has: a draft that is then missing there was finished or deleted on another device
async function store(name, d) {
  await saveDraft(name, d);
  const now = local.get(name);
  if (now) local.set(name, { ...now, synced: d.savedAt });
}

export const drafts = {
  get: (name) => local.get(name),
  set(name, d) { const ok = local.set(name, { ...d, synced: local.get(name)?.synced }); pushLater(name); return ok; },
  clear(name) { local.clear(name); pushLater(name); },
  async remove(name) {
    const user = currentUser();
    const draft = local.get(name);
    removing.add(name);
    deletionVersion++;
    clearTimeout(pending.get(name));
    pending.delete(name);
    try {
      if (dbEnabled && user) await queueWrite(name, () => {
        if (currentUser()?.id !== user.id) throw new Error('Sign back in to delete this draft.');
        return deleteDraft(name);
      });
      if (local.get(name)?.savedAt === draft?.savedAt) local.clear(name);
    } finally {
      deletionVersion++;
      removing.delete(name);
    }
  },
  list: () => local.all().sort((a, b) => b.savedAt - a.savedAt),
};
export const draftsSynced = () => dbEnabled && !!currentUser();

async function sync() {
  if (!dbEnabled || !currentUser()) return;
  try {
    const version = deletionVersion;
    const userId = currentUser().id;
    const remote = new Map((await fetchDrafts()).map((d) => [d.name, d]));
    if (version !== deletionVersion || currentUser()?.id !== userId) return;
    for (const [name, r] of remote) {
      if (removing.has(name)) continue;
      const l = local.get(name);
      if (!l || l.savedAt < r.savedAt) local.set(name, { source: r.source, savedAt: r.savedAt, isNew: r.isNew, synced: r.savedAt });
    }
    for (const l of local.all()) if (!remote.has(l.name) && l.synced && l.savedAt <= l.synced && !removing.has(l.name)) local.clear(l.name);
    dispatchEvent(new CustomEvent('drafts-synced'));
    await Promise.all(local.all().filter((l) => !removing.has(l.name) && (!remote.has(l.name) || remote.get(l.name).savedAt < l.savedAt))
      .map((l) => queueWrite(l.name, () => currentUser()?.id === userId && store(l.name, l))));
  } catch { /* offline or not set up yet: drafts stay in this browser */ }
}
addEventListener('account-change', sync);
