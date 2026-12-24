// Content layer.
//  • Pages: from the site's database (core/db.js, filled by scripts/db-import.mjs, plus every edit
//    made here). Fallback: the nLab content mirror on GitHub (github.com/ncatlab/nlab-content), served
//    with CORS headers; snapshot/nlab-index.json (scripts/mirror-index.mjs) maps names to its files.
import { dbEnabled, getPage } from './db.js';
import { isExcludedPage } from './page-visibility.js';
import { fillImages } from './images.js';
import { cacheArticle, invalidateArticleCache, readArticleCache, FRESH_FOR } from './article-cache.js';
//  • Latest changes and the nForum: live through the Vite proxy in dev; in the static build from
//    the snapshot written by scripts/snapshot.mjs.
export const ORIGIN = 'https://ncatlab.org';
export const FORUM = 'https://nforum.ncatlab.org';
export const API = '/nlab-api';
export const FORUM_API = '/nforum-api';
export const LIVE = import.meta.env.DEV;
const MIRROR = 'https://raw.githubusercontent.com/ncatlab/nlab-content/master/pages/';

export const decodeName = (seg) => decodeURIComponent(seg.replace(/\+/g, ' '));
export const encodeName = (name) => encodeURIComponent(name).replace(/%20/g, '+');
// Clean URLs: wiki/<Page+name>[?edit|?new…] (relative to the site root, see <base> in each page)
export const pageUrl = (name, q = '') => (name === 'HomePage' ? './' : `wiki/${encodeName(name)}/${q ? `?${q}` : ''}`);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class PageNotFound extends Error {
  constructor(name) { super(`There is no nLab page called “${name}” yet`); this.page = name; }
}

// Map any nLab / nForum URL to its in-site equivalent; everything else becomes absolute.
export function rewriteHref(href) {
  if (!href || href.startsWith('#') || /^(wiki\/|library\/|forum\/|cqts\/|recent|write|all|search\?|\.\/)/.test(href)) return href; // already in-site
  let u;
  try { u = new URL(href, `${ORIGIN}/nlab/show/`); } catch { return href; }
  if (u.protocol === 'javascript:') return '#';
  if (u.hostname === 'ncatlab.org') {
    const m = u.pathname.match(/^\/nlab\/(?:show|edit|source|history|revision)\/([^/]+)/);
    if (m) return pageUrl(decodeName(m[1])) + u.hash;
    if (/^\/nlab\/(latest_revisions|recently_revised)/.test(u.pathname)) return 'recent';
    if (/^\/nlab\/(all_pages|list)/.test(u.pathname)) return 'all';
  }
  if (u.hostname === 'nforum.ncatlab.org') {
    const d = u.pathname.match(/^\/discussion\/(\d+)/);
    if (d) return `forum/?d=${d[1]}${u.hash}`;
    if (u.pathname === '/' || u.pathname === '') return 'forum/';
  }
  return u.href;
}

// Strip anything executable and fix up links/images so a fragment is safe to insert.
export function clean(root, base = ORIGIN) {
  root.querySelectorAll('script, iframe, object, embed, form, link, meta, style').forEach((n) => n.remove());
  root.querySelectorAll('*').forEach((el) => {
    [...el.attributes].forEach((a) => { if (/^on/i.test(a.name) || (a.name === 'href' && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name); });
  });
  root.querySelectorAll('a[href]').forEach((a) => {
    const orig = a.getAttribute('href');
    const h = rewriteHref(orig);
    // Keep the address as written in the source, so the editor can write it back unchanged
    // (e.g. a link to a page's history must not turn into a link to the page itself).
    if (h !== orig && !a.dataset.wiki) a.dataset.srcHref = orig;
    a.setAttribute('href', h);
    if (/^https?:/.test(h)) { a.target = '_blank'; a.rel = 'noopener'; }
  });
  root.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src');
    if (!img.dataset.src && !/^(snapshot\/|img\/|brand\/|og\/)/.test(src)) { const full = new URL(src, base).href; if (full !== src) { img.dataset.src = src; img.src = full; } } // keep the site's own images
    img.loading = 'lazy';
  });
  fillImages(root);
  return root;
}

export const parse = (html) => new DOMParser().parseFromString(html, 'text/html');

/* ---------------- Page index & sources (mirror) ---------------- */
let indexP;
export function loadIndex() {
  return (indexP ??= fetch('snapshot/nlab-index.json').then((r) => (r.ok ? r.json() : { pages: [] })).catch(() => ({ pages: [] })).then((idx) => {
    const byName = new Map();
    const alias = new Map();
    const pages = idx.pages.filter(([, name]) => !isExcludedPage(name));
    for (const [dir, name, ...aliases] of pages) {
      const e = { dir, name };
      byName.set(name.toLowerCase(), e);
      for (const a of aliases) if (!alias.has(a.toLowerCase())) alias.set(a.toLowerCase(), e);
    }
    return { ...idx, pages, byName, alias, count: pages.length };
  }));
}

// Resolve a page name the way nLab links do: exact, redirect, then simple plural/case variants.
export async function resolvePage(name) {
  const { byName, alias } = await loadIndex();
  const n = name.trim().replace(/\s+/g, ' ').toLowerCase();
  const tries = [n, n.replace(/_/g, ' '), n.replace(/ies$/, 'y'), n.replace(/es$/, ''), n.replace(/s$/, '')];
  for (const k of tries) {
    const e = byName.get(k) || alias.get(k);
    if (e) return e;
  }
  return null;
}

const sourceCache = new Map();
// The site's database first (it has edits made here); the GitHub mirror when the database is not set
// up, not reachable, or doesn't have the page.
const dbPages = new Map();
async function fromDatabase(name) {
  if (!dbEnabled) return null;
  const key = name.trim().toLowerCase();
  if (!dbPages.has(key)) {
    const timeout = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000));
    dbPages.set(key, Promise.race([getPage(name), timeout]).catch(() => null));
  }
  const row = await dbPages.get(key);
  if (!row) dbPages.delete(key);
  return row && typeof row.source === 'string' ? { name: row.name, source: row.source, meta: { origin: row.origin, updatedAt: row.updated_at, updatedBy: row.updated_by_name, kind: row.kind } } : null;
}
export const forgetPage = (name) => {
  first ??= ''; anew.delete(name);
  dbPages.delete(name.trim().toLowerCase());
  invalidateArticleCache(name);
};

export async function findExistingTitle(name) {
  return (await fromDatabase(name)) ?? (await resolvePage(name));
}

// who presses reload wants the page as it is now, not the copy kept in this browser
const reloaded = performance.getEntriesByType('navigation')[0]?.type === 'reload', anew = new Map();
let first; // only the page that was reloaded: the next ones open at once as ever
export async function fetchSource(name, { fresh = false } = {}) {
  if (isExcludedPage(name)) throw new PageNotFound(name);
  if (!fresh && reloaded && (first ??= name) === name) { // everyone who asks for it waits for the same answer
    if (!anew.has(name)) anew.set(name, fetchSource(name, { fresh: true }));
    const page = await anew.get(name).catch((e) => { if (e instanceof PageNotFound) throw e; return null; });
    if (page && (!readArticleCache(name) || page.source === readArticleCache(name).source)) return page;
  }
  if (!fresh) {
    const cached = readArticleCache(name);
    if (cached && !isExcludedPage(cached.name)) {
      // shown at once; if the saved copy is a few minutes old, refresh it quietly for next time
      if (Date.now() - cached.cachedAt > FRESH_FOR) fetchSource(name, { fresh: true }).catch(() => {});
      return cached;
    }
  }
  const fromDb = await fromDatabase(name);
  if (isExcludedPage(fromDb?.name)) throw new PageNotFound(name);
  if (fromDb) {
    cacheArticle(name, fromDb);
    return fromDb;
  }
  const e = await resolvePage(name);
  if (!e) {
    if (LIVE) { // brand-new pages may not have reached the mirror yet
      const res = await fetch(`${API}/nlab/source/${encodeName(name)}`);
      const ta = res.ok && parse(await res.text()).querySelector('textarea#content');
      if (ta) {
        const page = { name, source: ta.value.replace(/^\n/, '') };
        cacheArticle(name, page);
        return page;
      }
    }
    throw new PageNotFound(name);
  }
  if (!sourceCache.has(e.dir)) {
    sourceCache.set(e.dir, fetch(`${MIRROR}${e.dir}/content.md`).then((r) => {
      if (!r.ok) throw new Error(`Could not load “${e.name}” (HTTP ${r.status})`);
      return r.text();
    }));
  }
  try {
    const page = { name: e.name, source: await sourceCache.get(e.dir), meta: { origin: 'mirror' } };
    cacheArticle(name, page);
    if (e.name !== name && e.name.toLowerCase() !== name.toLowerCase()) cacheArticle(e.name, page);
    return page;
  } catch (err) { sourceCache.delete(e.dir); throw err; }
}

// Search page names and redirects (instant, no server needed)
export async function searchPages(q, limit = 200) {
  const { pages } = await loadIndex();
  const ql = q.trim().toLowerCase();
  const words = ql.split(/\s+/).filter(Boolean);
  const hits = [];
  for (const [, name, ...aliases] of pages) {
    const l = name.toLowerCase();
    let score = -1;
    if (l === ql) score = 0;
    else if (l.startsWith(ql)) score = 1;
    else if (l.includes(ql)) score = 2;
    else if (aliases.some((a) => a.toLowerCase().includes(ql))) score = 3;
    else if (words.length > 1 && words.every((w) => l.includes(w))) score = 4;
    if (score >= 0) hits.push({ name, score, via: score === 3 ? aliases.find((a) => a.toLowerCase().includes(ql)) : null });
  }
  hits.sort((a, b) => a.score - b.score || a.name.length - b.name.length);
  return { total: hits.length, hits: hits.slice(0, limit) };
}

/* ---------------- Snapshot (latest changes, forum) ---------------- */
let snapIndex;
const loadSnap = () => (snapIndex ??= fetch('snapshot/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
export const snapshotMeta = async () => (await loadSnap()).fetchedAt || null;

// Fetch a live nLab/nForum path in dev, or its snapshot copy in the static build.
async function fetchLiveOrSnapshot(livePath, snapFile) {
  if (LIVE) {
    const res = await fetch(livePath);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parse(await res.text());
  }
  const res = await fetch(`snapshot/${snapFile}`);
  if (!res.ok) throw new Error('Not in this snapshot');
  return parse(await res.text());
}

// Parse /nlab/latest_revisions into plain records.
export async function latestChanges(limit = 8) {
  const doc = await fetchLiveOrSnapshot(`${API}/nlab/latest_revisions`, 'latest_revisions.html');
  return [...doc.querySelectorAll('#Content ul > li')]
    .filter((li) => li.querySelector('.revisedby'))
    .slice(0, limit)
    .map((li) => {
      const a = li.querySelector('a[href^="/nlab/show/"]');
      const by = li.querySelector('.revisedby');
      const author = by.querySelector('a')?.textContent.trim() || by.textContent.replace(/^\s*by\s*/, '').split(/\s+at\s+/)[0].trim();
      const when = (by.textContent.match(/at\s+(.+?\d{4})\s+at\s+(\d{1,2}:\d{2})/) || []);
      const rev = (li.querySelector('.views')?.textContent.match(/rev\s*#\s*(\d+)/) || [])[1];
      return { title: a?.textContent.trim(), href: rewriteHref(a?.getAttribute('href')), author, date: when[1] || '', time: when[2] || '', rev };
    });
}

// nForum: front page (list of discussions) and single discussions
export const forumFront = () => fetchLiveOrSnapshot(`${FORUM_API}/`, 'forum/index.html');
export const forumDiscussion = (id) => fetchLiveOrSnapshot(`${FORUM_API}/discussion/${id}/`, `forum/d${id}.html`);

/* ---------- Display titles ----------
   Page names are stored in lower case ("topological space"); for display, titles get title case
   and people's names are capitalised — except name particles (ibn, al-, de, van, von…) and small
   words in titles. Words that already contain capitals (nLab, SEAR, K-theory) are left alone. */
const PARTICLES = new Set('ibn bin bint ben bar al el de da di del della dei der den des du dos das van von vom zu zur ter ten te af av la le lo y e'.split(' '));
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
export function displayTitle(name, person = false) {
  let k = -1;
  return String(name).replace(/ ---? /g, ' – ').split(/(\s+)/).map((w) => {
    if (!w || /^\s+$/.test(w)) return w;
    k += 1;
    if (/[A-Z]/.test(w) || !/^[a-z]/.test(w)) return w;
    const lower = w.toLowerCase();
    if (person) {
      if (PARTICLES.has(lower)) return w;
      const m = w.match(/^(al|el|ad|an|ar|as|at|az|ash|ibn)-(.+)$/);
      if (m) return `${m[1]}-${cap(m[2])}`;
      return w.split('-').map(cap).join('-');
    }
    // Concepts in sentence case, as in papers and reference works: "Dense functor", "Hopf fibration".
    // Proper names keep their capitals (handled above); only the first word is capitalised.
    if (k > 0) return w;
    if (/^[a-z](-|$)/.test(w)) return w; // n-category, p-primary group, x
    return cap(w);
  }).join('');
}
