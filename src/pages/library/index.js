// Library: every nLab page. As books (shelves.js, book.js): a shelf is a field, a book a subject. Or as a list, by kind,
// field and subject, sorted by how often pages are linked to or from A to Z. Looking for a name always gives the list.
// Data: snapshot/library.json, built from the nLab content mirror by scripts/mirror-index.mjs.
import { icons } from '../../ui/app.js';
import { withPageLoading } from '../../ui/page-loading.js';
import { sky } from '../../ui/sky.js';
import 'katex/dist/katex.min.css';
import { esc, pageUrl, displayTitle } from '../../core/nlab.js';
import { fillPreview } from '../../ui/preview.js';
import { isExcludedPage } from '../../core/page-visibility.js';
import { shelves, subjectName } from './shelves.js';
import { reader } from './book.js';
export { default as html } from './view.html?raw';
import article from '../wiki/article.css?inline'; // for the articles read in a book
import styles from './library.css?inline';
export const css = article + styles;

const KINDS = [['all', 'Everything'], ['c', 'Concepts'], ['t', 'Theorems'], ['p', 'People'], ['r', 'References'], ['s', 'Sandboxes']];
const PAGE = 48;

export function init(view) {
  const here = () => view.isConnected && !view.classList.contains('is-leaving'); // on screen, and staying
  const $ = (s, r = view) => r.querySelector(s), $$ = (s, r = view) => [...r.querySelectorAll(s)];
  const refresh = sky($('.lib-head'), { around: '.title, .lib-sub, .lib-search', size: 0.75 });
  const root = document.documentElement; // data-lib-view is remembered on this device, and set early in index.html
  const playful = () => root.dataset.libView === 'playful';
  const state = { kind: 'all', field: null, sub: null, q: '', sort: 'linked', letter: null, page: null, shown: PAGE };
  const asBooks = () => playful() && !state.q && state.kind === 'all';
  let LIB, books, book;

  const readUrl = () => {
    const p = new URLSearchParams(location.search), number = (k) => (p.has(k) ? +p.get(k) : null);
    Object.assign(state, { kind: KINDS.some((k) => k[0] === p.get('kind')) ? p.get('kind') : 'all', field: number('field'), sub: number('sub'), q: p.get('q') || '', sort: p.get('sort') === 'az' ? 'az' : 'linked', letter: p.get('letter'), page: p.get('page') });
  };
  const writeUrl = (push = false) => {
    if (!here()) return;
    const p = new URLSearchParams();
    if (state.kind !== 'all') p.set('kind', state.kind);
    for (const k of ['field', 'sub', 'q', 'letter', 'page']) if (state[k] != null && state[k] !== '') p.set(k, state[k]);
    if (state.sort !== 'linked') p.set('sort', state.sort);
    const next = `library/${p.toString() ? `?${p}` : ''}`;
    if (new URL(next, document.baseURI).href !== location.href) history[push ? 'pushState' : 'replaceState'](null, '', next);
  };

  const letterOf = (n) => { const c = n[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
  function matches(p, { kind = state.kind, field = state.field, sub = state.sub } = {}) {
    if (kind === 'all' ? p.kind === 's' : p.kind !== kind) return false; // sandboxes only in their own section
    if (sub != null && !p.subs.includes(sub)) return false;
    if (field === -2 && p.subs.length) return false; // not yet sorted
    if (field != null && field >= 0 && !p.fields.includes(field)) return false;
    return !state.q || p.lower.includes(state.q.toLowerCase());
  }

  let lastKey = '';
  function render() {
    if (!LIB) return;
    const shelved = asBooks();
    $('#lib-shelves').hidden = !shelved; $('#lib-list').hidden = shelved;
    $('#lib-sub').textContent = shelved ? 'Take a book from a shelf to see its pages' : 'Every page of the nLab, by field and subject';
    $$('#lib-view button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.view === 'playful') === playful())));
    if (shelved) books ||= shelves(LIB, $('#lib-shelves'), (id, el) => { state.sub = id; writeUrl(true); book.start(id, el); });
    else list();
    writeUrl(); refresh();
  }

  function list() {
    const of = (over) => LIB.pages.filter((p) => matches(p, over));
    $('#lib-kinds').innerHTML = KINDS.map(([k, label]) => `<button type="button" data-kind="${k}" aria-pressed="${state.kind === k}">${label}</button>`).join('');
    const counts = LIB.fields.map(() => 0), subs = new Map();
    let unsorted = 0;
    for (const p of of({ field: null, sub: null })) {
      if (!p.subs.length) unsorted += 1;
      p.fields.forEach((f) => { counts[f] += 1; });
      if (state.field != null) p.subs.forEach((s) => { if (LIB.subs[s][1] === state.field) subs.set(s, (subs.get(s) || 0) + 1); });
    }
    const row = (value, label, n) => `<button type="button" data-field="${value}" aria-pressed="${(state.field ?? '') === value}">${esc(label)}<em>${n.toLocaleString('en')}</em></button>`;
    $('#lib-fields').innerHTML = LIB.fields.map((f, i) => (counts[i] ? row(i, f, counts[i]) + (state.field === i ? `<div class="lib-subs">${[...subs].sort((a, b) => b[1] - a[1]).map(([s, n]) => `<button type="button" data-sub="${s}" aria-pressed="${state.sub === s}">${esc(subjectName(LIB.subs[s][0]))}<em>${n.toLocaleString('en')}</em></button>`).join('')}</div>` : '') : '')).join('')
      + (unsorted ? row(-2, 'Not yet sorted', unsorted) : '');

    let items = of();
    if (state.sort === 'az') items.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
    else items.sort((a, b) => b.inbound - a.inbound || a.name.localeCompare(b.name));
    const letters = state.sort === 'az' ? [...new Set(items.map((p) => letterOf(p.name)))].sort() : [];
    $('#lib-az').hidden = !letters.length;
    $('#lib-az').innerHTML = letters.map((l) => `<button type="button" data-letter="${l}" aria-pressed="${state.letter === l}">${l}</button>`).join('');
    if (state.sort === 'az' && state.letter) items = items.filter((p) => letterOf(p.name) === state.letter);
    $$('.lib-sort button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === state.sort)));

    const where = state.sub != null ? subjectName(LIB.subs[state.sub][0]) : state.field === -2 ? 'Not yet sorted' : state.field != null ? LIB.fields[state.field] : state.q ? `“${state.q}”` : KINDS.find(([k]) => k === state.kind)[1];
    $('#lib-count').innerHTML = `<b>${esc(where)}</b> ${items.length.toLocaleString('en')} page${items.length === 1 ? '' : 's'}`;
    const key = JSON.stringify([state.kind, state.field, state.sub, state.q, state.sort, state.letter]), grid = $('#lib-grid');
    const old = key === lastKey ? grid.children.length : 0; // "show more" only adds
    const html = items.slice(old, state.shown).map(card).join('');
    if (old) grid.insertAdjacentHTML('beforeend', html);
    else grid.innerHTML = html || `<div class="lib-empty"><p>No page has this name.</p>${state.q ? `<a class="solid" href="${esc(pageUrl(state.q, 'new'))}">Write “${esc(state.q)}”</a>` : ''}</div>`;
    [...grid.children].slice(old).forEach((c) => c.matches('[data-name]') && previews.observe(c));
    $('#lib-more').hidden = items.length <= state.shown;
    lastKey = key;
    fitSide();
  }

  const fitSide = () => $('.lib-side').style.setProperty('--top', `${Math.min(100, innerHeight - $('.lib-side').offsetHeight - 28)}px`);
  addEventListener('resize', () => { if (here()) fitSide(); });
  const card = (p) => `<a class="lib-card" href="${esc(pageUrl(p.name))}" data-name="${esc(p.name)}"><b>${esc(displayTitle(p.name, p.kind === 'p'))}</b>${p.kind === 'p'
    ? `<span class="lc-fields">${esc(p.fields.slice(0, 3).map((f) => LIB.fields[f]).join(', '))}</span>` : '<span class="lc-ex"></span>'}</a>`;
  const previews = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    previews.unobserve(e.target);
    const box = $('.lc-ex', e.target);
    if (box) fillPreview(box, e.target.dataset.name);
  }), { rootMargin: '400px' });

  /* ---------- events ---------- */
  $('#lib-list').addEventListener('click', (e) => {
    const t = e.target.closest('[data-kind], [data-field], [data-sub], [data-sort], [data-letter]');
    if (!t) return;
    const { kind, field, sub, sort, letter } = t.dataset, toggle = (k, v) => { state[k] = state[k] === v ? null : v; };
    if (kind) state.kind = kind;
    else if (field != null) { toggle('field', +field); state.sub = null; } else if (sub) toggle('sub', +sub);
    else if (sort) { state.sort = sort; state.letter = null; } else toggle('letter', letter);
    state.shown = PAGE;
    list(); writeUrl();
    if (scrollY > $('#lib-list').offsetTop) scrollTo({ top: $('#lib-list').offsetTop - 60, behavior: 'instant' });
  });
  $('#lib-view').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (!b || b.getAttribute('aria-pressed') === 'true') return;
    root.dataset.libView = b.dataset.view;
    try { localStorage.setItem('nlab-library-view', b.dataset.view); } catch { /* private browsing: not remembered */ }
    Object.assign(state, { kind: 'all', field: null, sub: null, letter: null, shown: PAGE });
    if (playful()) { state.q = ''; $('#lib-q').value = ''; }
    render();
  });
  let timer;
  $('#lib-q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { Object.assign(state, { q: e.target.value.trim(), letter: null, shown: PAGE }); if (state.q && playful()) Object.assign(state, { field: null, sub: null }); render(); }, 150); });
  const more = () => { state.shown += PAGE; list(); };
  $('#lib-more').addEventListener('click', more);
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !$('#lib-more').hidden) more(); }, { rootMargin: '600px' }).observe($('.lib-more'));

  /* ---------- load ---------- */
  withPageLoading('Loading the library…', async () => {
    const response = await fetch('snapshot/library.json');
    if (!response.ok) throw new Error('Library index request failed');
    const { fields, subs, pages } = await response.json();
    LIB = { fields, subs, pages: pages.filter(([name]) => !isExcludedPage(name)).map(([name, kind, inbound, ids]) => ({ name, kind, inbound, subs: ids, lower: name.toLowerCase(), fields: [...new Set(ids.map((s) => subs[s][1]))] })) };
    book = reader(LIB, view, { onPage: (name) => { state.page = name; writeUrl(true); }, onClose: () => { state.sub = state.page = null; writeUrl(); } });
    if (here()) enter(); // otherwise it is drawn when it is next shown
  }).catch(() => { $('#lib-list').hidden = false; $('#lib-grid').innerHTML = '<p class="lib-empty">The library could not be loaded.</p>'; });

  function enter() {
    readUrl();
    state.shown = PAGE;
    $('#lib-q').value = state.q;
    render();
    if (!LIB) return;
    if (!asBooks() || state.sub == null) book.stop(true);
    if (!asBooks()) return;
    if (state.sub != null && LIB.subs[state.sub]) book.start(state.sub, books.find(state.sub), state.page);
    else if (state.field >= 0 && state.field != null && scrollY < 10) requestAnimationFrame(() => { const s = books.field(state.field); if (s && here()) scrollTo({ top: s.getBoundingClientRect().top + scrollY - (innerHeight - s.offsetHeight) / 2, behavior: 'instant' }); });
  }
  return { enter, leave: () => { if (!/library\/?$/.test(location.pathname)) book?.stop(true); } };
}
