// Talks to an nLab (ncatlab.org, or a local copy) through its ordinary public web interface: the same
// pages and the same edit form a person uses in a browser. It needs no change to the nLab's code.
//
//   recentChanges()       the 15 most recently changed pages, newest first: [{ name, revisedAt, author }]
//                         (the nLab's Atom feed: cached on the nLab, cleared on every save, about 8 KB)
//   pageName(id)          the current name of a page, by its nLab page id (renames are followed)
//   getPage(name)         { name, content, hash } or null; content is the stored source
//   publish({...})        saves an edit the way the edit form does: takes the page lock, checks that the
//                         page hasn't changed since the author started (by content hash), saves, and
//                         reports the result as one of: saved · conflict · locked · rejected · missing
//
// The nLab's own rules all still apply, because the save goes through its own form handler: the spam
// checks, the renderer check, page history, the 30-minute page lock and the nForum announcement.
//
// Runs in Deno (Edge Functions) and in Node 18+ (scripts/nlab-bridge-test.mjs): it only uses fetch and
// Web Crypto.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", '#x27': "'" };
export const decodeHtml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39|#x27);/gi, (m, e) => {
  const k = e.toLowerCase();
  if (k in ENTITIES) return ENTITIES[k];
  if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16));
  if (k.startsWith('#')) return String.fromCodePoint(parseInt(k.slice(1), 10));
  return m;
});
const stripTags = (s) => decodeHtml(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

// Line endings vary (a browser sends CRLF; the mirror has LF), so they don't count as a change.
export const normalize = (s) => String(s ?? '').replace(/\r\n?/g, '\n');
// Agreed with the nLab team (December 2026): this site saves edits only to pages whose name starts with "Sandbox".
export const isSandboxPage = (name) => /^Sandbox/.test(String(name ?? '').trim());
// "Jane Doe" + " (via …)", never longer than the nLab's author column (60 characters): the name gives way, not the suffix
export function signedAuthor(name, suffix, max = 60) {
  const room = Math.max(1, max - [...suffix].length), letters = [...String(name).replace(/\s+/g, ' ').trim()];
  return `${letters.slice(0, room).join('').trim()}${suffix}`;
}
export async function contentHash(name, content) {
  const bytes = new TextEncoder().encode(`${name}\u0000${normalize(content)}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** @param {{ baseUrl: string, web?: string, userAgent?: string, timeoutMs?: number }} options */
export function nlabClient({ baseUrl, web = 'nlab', userAgent = 'nlab-bridge', timeoutMs = 60_000 }) {
  if (!baseUrl) throw new Error('nlabClient: baseUrl is required');
  const root = baseUrl.replace(/\/+$/, '');
  const path = (action, name) => `${root}/${web}/${action}/${encodeURIComponent(name)}`;

  // one cookie jar per client: the session cookie carries the error message after a failed save
  const jar = new Map();
  const remember = (res) => {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of list) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  };
  const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

  async function request(url, { method = 'GET', form = null } = {}) {
    const headers = { 'User-Agent': userAgent, Accept: 'text/html' };
    if (jar.size) headers.Cookie = cookieHeader();
    let body;
    if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    const res = await fetch(url, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    remember(res);
    const location = res.headers.get('location');
    const text = res.status >= 300 && res.status < 400 ? '' : await res.text();
    return { status: res.status, location: location ? new URL(location, url).href : null, text };
  }
  // the page name in a /<web>/<action>/<name> URL
  const nameIn = (url, action) => {
    const m = new URL(url).pathname.match(new RegExp(`^/${web}/${action}/(.+)$`));
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null; // the nLab writes spaces as + (a real + is %2B)
  };

  async function pageName(pageId) {
    const r = await request(`${root}/${web}/show_by_id/${encodeURIComponent(pageId)}`);
    return r.location ? nameIn(r.location, 'show') : null;
  }

  async function recentChanges() {
    const r = await request(`${root}/${web}/atom_with_headlines`);
    if (r.status !== 200) throw new Error(`The nLab's list of changes answered HTTP ${r.status}`);
    return [...r.text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
      name: decodeHtml((e.match(/<title[^>]*>([\s\S]*?)<\/title>/) ?? [])[1] ?? '').trim(),
      revisedAt: (e.match(/<updated>([^<]+)<\/updated>/) ?? [])[1] ?? null,
      author: decodeHtml((e.match(/<author>\s*<name>([\s\S]*?)<\/name>/) ?? [])[1] ?? '').trim(),
    })).filter((x) => x.name && x.revisedAt);
  }

  async function getPage(name) {
    const r = await request(path('source', name));
    if (r.status !== 200) return null; // the nLab sends unknown pages to the home page
    const m = r.text.match(/<textarea id='content'[^>]*>([\s\S]*?)<\/textarea>/);
    if (!m) throw new Error(`Unexpected source page for "${name}" (HTTP ${r.status})`);
    const titled = r.text.match(/<title>\s*([\s\S]*) in [^<]*<\/title>/); // greedy: names may contain " in "
    const shownName = titled ? decodeHtml(titled[1].trim()) : name;
    const content = decodeHtml(m[1]);
    return { name: shownName, content, hash: await contentHash(name, content) };
  }

  // Opens the edit form, which takes the page's 30-minute lock in our author's name, as a browser would.
  async function lock(name) {
    const r = await request(path('edit', name));
    if (r.status === 200) return { ok: true };
    if (r.location && nameIn(r.location, 'locked')) {
      const page = await request(r.location);
      const who = page.text.match(/<p>\s*([\s\S]*?)(?:just started editing|has been editing)[^<]*?(\d+)?\s*(?:minutes)?/);
      return { ok: false, locked: true, lockedBy: who ? stripTags(who[1]) : null, minutes: who?.[2] ? Number(who[2]) : 0 };
    }
    return { ok: false, missing: true };
  }
  const unlock = (name) => request(path('cancel_edit', name)).catch(() => null);

  // The error the nLab shows after a failed save (it keeps it in the session for the next page).
  async function errorAfter(location) {
    const r = await request(location);
    const m = r.text.match(/<div class="errorExplanation">([\s\S]*?)<\/div>/);
    return m ? stripTags(m[1]) : 'The nLab did not accept this edit.';
  }

  /**
   * Publish an edit.
   *   name          the page's current name on the nLab (null with create: true)
   *   content       the full new source
   *   baseHash      contentHash(name, source the author started from); null when creating a page
   *   author        the name recorded in the page history, e.g. "Jane Doe (via nlab-redesign)"
   *   announcement  the nForum comment: required for new pages and renames on the nLab web
   *   newName       to rename the page
   *   create        true to create a new page called `name`
   *   allowed       (name) => boolean: which pages may be edited, asked for the name the nLab itself gives the page
   *                 (a name may lead to another page) and for the new name
   * Result: { status: 'saved', name, hash, content }
   *       | { status: 'conflict', current: { name, content, hash } }
   *       | { status: 'locked', lockedBy, minutes }
   *       | { status: 'rejected', error }
   *       | { status: 'missing' }   (the page doesn't exist, or already exists when creating)
   * @param {{ name: string, content: string, baseHash?: string | null, author: string, announcement?: string,
   *           newName?: string | null, create?: boolean, allowed?: (name: string) => boolean }} edit
   */
  async function publish({ name, content, baseHash = null, author, announcement = '', newName = null, create = false, allowed = () => true }) {
    if (!author || !String(author).trim()) throw new Error('publish: author is required');
    jar.set('author', encodeURIComponent(author)); // the nLab records the lock under this name, as for a browser

    // the edit form sends CRLF line endings, as stored for most pages
    const body = normalize(content).replace(/\n/g, '\r\n');
    const form = { content: body, author, see_if_human: '', alter_title: newName && newName !== name ? '1' : '', announcement: announcement ?? '' };

    const refuse = () => ({ status: 'rejected', error: 'This site may not edit this page on the nLab.' });
    if (!allowed(name) || (newName && !allowed(newName))) return refuse();

    if (create) {
      const existing = await getPage(name);
      if (existing && normalize(existing.content) === normalize(body)) return { status: 'saved', name: existing.name, hash: existing.hash, content: existing.content, unchanged: true };
      if (existing) return { status: 'missing', error: `A page called "${name}" already exists.` };
      const r = await request(path('save', name), { method: 'POST', form });
      return finish(r, name, body);
    }

    // 1. the page as it is now: has it changed since the author started?
    const before = await getPage(name);
    if (!before) return { status: 'missing' };
    if (!allowed(before.name)) return refuse();
    const target = newName || name;
    // already there (a retry after a lost answer): nothing to do
    if (before.name === target && normalize(before.content) === normalize(body)) return { status: 'saved', name: before.name, hash: before.hash, content: before.content, unchanged: true };
    if (baseHash && before.hash !== baseHash) return { status: 'conflict', current: before };

    // 2. take the lock, as the edit form does; someone else editing right now → locked
    const held = await lock(name);
    if (!held.ok) return held.locked ? { status: 'locked', lockedBy: held.lockedBy, minutes: held.minutes } : { status: 'missing' };

    // 3. check again now that we hold the lock (closes the gap between 1 and 2)
    const now = await getPage(name);
    if (!now) { await unlock(name); return { status: 'missing' }; }
    if (baseHash && now.hash !== baseHash) { await unlock(name); return { status: 'conflict', current: now }; }

    // 4. save through the ordinary form handler (it releases the lock)
    const r = await request(path('save', name), { method: 'POST', form: { ...form, new_name: newName || name } });
    return finish(r, newName || name, body);
  }

  async function finish(r, expectedName, body) {
    const shown = r.location && nameIn(r.location, 'show');
    if (shown) {
      const saved = await getPage(shown);
      if (saved && normalize(saved.content) === normalize(body)) return { status: 'saved', name: saved.name, hash: saved.hash, content: saved.content };
      // redirected to the page, but it doesn't hold our text: something else went wrong
      return { status: 'rejected', error: 'The nLab did not store this edit.' };
    }
    if (r.location && (nameIn(r.location, 'edit') || nameIn(r.location, 'new'))) {
      const error = await errorAfter(r.location);
      const reopened = nameIn(r.location, 'edit');
      if (reopened) await unlock(reopened); // looking at the error reopened the edit form, which took the lock
      return { status: 'rejected', error };
    }
    // the honeypot answer is an empty page with status 200; anything else is unexpected
    return { status: 'rejected', error: `Unexpected answer from the nLab (HTTP ${r.status}).` };
  }

  return { recentChanges, pageName, getPage, publish, unlock };
}
