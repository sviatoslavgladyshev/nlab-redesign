// Instant page-name suggestions for every search box, from the list of all nLab pages
// (snapshot/pages.json, written by scripts/snapshot.mjs). Arrow keys + Enter, Esc to close.
// With `start`, an empty field opens a short list: the last searches, then a few pages and ready-made searches.
import { go } from '../core/navigate.js';
import { pageUrl, esc } from '../core/nlab.js';
import { recentSearches, rememberSearch, forgetSearch } from '../core/recent-searches.js';
import { isExcludedPage } from '../core/page-visibility.js';

let names, loaded = [];
export const loadNames = () => (names ??= fetch('snapshot/pages.json')
  .then((r) => (r.ok ? r.json() : []))
  .catch(() => [])
  .then((list) => { loaded = list.filter((name) => !isExcludedPage(name)); return loaded; }));
export const pageExists = (q) => loaded.find((n) => n.toLowerCase() === q.trim().toLowerCase());

export async function randomPage() {
  const list = await loadNames();
  return list.length ? list[Math.floor(Math.random() * list.length)] : 'category theory';
}

function rank(list, q) {
  const ql = q.toLowerCase();
  const hits = [];
  for (const n of list) {
    const l = n.toLowerCase();
    const i = l.indexOf(ql);
    if (i < 0) continue;
    const score = (l === ql ? 0 : i === 0 ? 1 : /[\s(-]/.test(l[i - 1]) ? 2 : 3) * 1000 + n.length;
    hits.push([score, n]);
  }
  return hits.sort((a, b) => a[0] - b[0]).slice(0, 7).map((h) => h[1]);
}

const mark = (name, q) => {
  const i = name.toLowerCase().indexOf(q.toLowerCase());
  return i < 0 ? esc(name) : `${esc(name.slice(0, i))}<b>${esc(name.slice(i, i + q.length))}</b>${esc(name.slice(i + q.length))}`;
};

const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  search: icon('M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM21 21l-4.3-4.3'),
  page: icon('M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20'),
  person: icon('M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z'),
  theorem: icon('M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2'),
  recent: icon('M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2'),
  remove: icon('M18 6 6 18M6 6l12 12'),
  add: icon('M5 12h14M12 5v14'),
};
const searchUrl = (q) => `search?q=${encodeURIComponent(q)}`;
const row = (name, html) => `${ICON[name]}<span>${html}</span>`;

// a query in the search language (kind:person …, "…", a OR b) is not the name of a page
const isQuery = (q) => /["()]|\b(kind|title|summary):|\s(OR|AND|NOT)\b|\*$/.test(q);

let uid = 0;
/* The list under an empty search field: [icon, text, address]. The search language is in core/search-engine.js. */
export const START = [
  ['page', 'Yoneda lemma', pageUrl('Yoneda lemma')],
  ['page', 'Homotopy type theory', pageUrl('homotopy type theory')],
  ['page', 'Hopf fibration', pageUrl('Hopf fibration')],
  ['person', 'People who work on cohomology', searchUrl('kind:person cohomology')],
  ['theorem', 'Theorems about topoi', searchUrl('kind:theorem topos')],
];
export function attachSuggest(form, { edit = false, start = null } = {}) {
  const input = form.querySelector('input');
  if (!input) return;
  const box = document.createElement('div');
  box.className = 'suggest';
  box.id = `suggest-${++uid}`;
  box.setAttribute('role', 'listbox');
  box.hidden = true;
  form.append(box);
  form.classList.add('has-suggest');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-controls', box.id);
  input.setAttribute('aria-expanded', 'false');

  let items = [], active = -1;
  const close = () => { if (box.hidden) return; box.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const setActive = (i) => {
    active = i;
    box.querySelectorAll('[role="option"]').forEach((el, k) => el.setAttribute('aria-selected', String(k === i)));
    if (i < 0) input.removeAttribute('aria-activedescendant');
    else { input.setAttribute('aria-activedescendant', `${box.id}-${i}`); box.querySelector(`#${box.id}-${i}`)?.scrollIntoView({ block: 'nearest' }); }
  };
  const note = (i) => { if (!edit && items[i]?.typed) rememberSearch(items[i].typed); };
  const choose = (i) => { if (!items[i]) return; note(i); close(); input.blur(); go(items[i].href); };
  const render = (list) => {
    items = list;
    box.innerHTML = items.map((it, i) => `<div class="sg-row" role="presentation"><a role="option" id="${box.id}-${i}" data-i="${i}" href="${esc(it.href)}" aria-selected="false">${it.html}</a>${
      it.recent ? `<button type="button" class="sg-x" tabindex="-1" data-forget="${esc(it.recent)}" aria-label="Remove “${esc(it.recent)}” from recent searches" title="Remove">${ICON.remove}</button>` : ''}</div>`).join('');
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActive(-1);
  };
  // how many rows there is room for below the field: the list never has to scroll
  const room = () => Math.max(3, Math.floor((innerHeight - form.getBoundingClientRect().bottom - 36) / 36));

  const update = async () => {
    const q = input.value.trim();
    if (!q && start) {
      const past = recentSearches().slice(0, 3);
      render([
        ...past.map((r) => ({ href: pageExists(r) ? pageUrl(pageExists(r)) : searchUrl(r), html: row('recent', esc(r)), typed: r, recent: r })),
        ...start.filter(([, text]) => !past.some((r) => r.toLowerCase() === text.toLowerCase())).map(([name, text, href]) => ({ href, html: row(name, esc(text)) })),
      ].slice(0, Math.min(5, room())));
      return;
    }
    if (q.length < (start ? 1 : 2)) { close(); return; }
    const list = rank(await loadNames(), q);
    if (input.value.trim() !== q) return; // typed on meanwhile
    const isPage = pageExists(q), canCreate = !isPage && (edit || !isQuery(q));
    const names = list.slice(0, Math.min(start ? 5 : 7, Math.max(1, room() - !edit - canCreate)));
    render([
      ...names.map((n) => ({ href: pageUrl(n, edit ? 'edit' : ''), html: row('page', mark(n, q)), typed: n })),
      ...(edit ? [] : [{ href: searchUrl(q), html: row('search', `Search for “${esc(q)}”`), typed: q }]),
      ...(canCreate ? [{ href: pageUrl(q, 'new'), html: row('add', `Create the page “${esc(q)}”`) }] : []),
    ]);
  };

  input.addEventListener('focus', () => { loadNames(); if (start || input.value.trim().length > 1) update(); });
  if (start) input.addEventListener('click', () => { if (box.hidden) update(); });
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); if (box.hidden) input.blur(); else close(); return; } // first the list, then the field
    if (e.key === '/' && start && !input.value) { e.preventDefault(); if (box.hidden) update(); else close(); return; } // the menu key
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((active + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(((active < 0 ? 0 : active) - 1 + items.length) % items.length); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(active); }
  });
  // Enter with no selection: open an exact match directly, otherwise search
  form.addEventListener('submit', (e) => {
    const exact = pageExists(input.value);
    if (!edit) rememberSearch(exact || input.value);
    if (exact) { e.stopImmediatePropagation(); e.preventDefault(); close(); input.blur(); go(pageUrl(exact, edit ? 'edit' : '')); }
  }, { capture: true });
  box.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus while clicking
  box.addEventListener('click', (e) => {
    const x = e.target.closest('[data-forget]');
    if (x) { forgetSearch(x.dataset.forget); update(); return; }
    const i = e.target.closest('[data-i]')?.dataset.i;
    note(i);
    if (i) { close(); input.blur(); }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
}
