// Library: every nLab page. As books (shelves.js, book.js): a shelf is a field, a book a subject. Or as a list, by kind,
// field and subject, sorted by how often pages are linked to or from A to Z. Looking for a name always gives the list.
// Data: snapshot/library.json, built from the nLab content mirror by scripts/mirror-index.mjs.
import { icons } from '../../ui/app.js';
import { withPageLoading } from '../../ui/page-loading.js';
import { sky } from '../../ui/sky.js';
import 'katex/dist/katex.min.css';
import { esc, pageUrl, displayTitle } from '../../core/nlab.js';
import { isExcludedPage } from '../../core/page-visibility.js';
import { shelves, subjectName } from './shelves.js';
import { canPaint } from './solid.js';
import { onHold, sheet } from '../../ui/hold.js';
import { onKeys, showKeys } from '../../ui/keys.js';
import { mark, marked, markOf, SIGNS } from '../../core/marks.js';
import { go } from '../../core/navigate.js';
import { toast } from '../wiki/shell.js';
export { default as html } from './view.html?raw';
import article from '../wiki/article.css?inline'; // for the articles read in a book
import styles from './library.css?inline';
export const css = article + styles;

const KINDS = [['all', 'Everything'], ['c', 'Concepts'], ['t', 'Theorems'], ['p', 'People'], ['r', 'References'], ['s', 'Sandboxes'], ['mine', 'Yours']];
const PAGE = 48;

export function init(view) {
  const here = () => view.isConnected && !view.classList.contains('is-leaving'); // on screen, and staying
  const $ = (s, r = view) => r.querySelector(s), $$ = (s, r = view) => [...r.querySelectorAll(s)];
  const refresh = sky($('.lib-head'), { around: '.title, .lib-sub, .lib-search', size: 0.75 });
  const root = document.documentElement; // data-lib-view is remembered on this device, and set early in index.html
  const playful = () => root.dataset.libView === 'playful' && canPaint();
  const state = { kind: 'all', field: null, sub: null, q: '', sort: 'linked', letter: null, page: null, shown: PAGE };
  const asBooks = () => playful() && !state.q && state.kind === 'all';
  let LIB, books, book, opening;
  const start = async (id, el, page) => { await opening; if (here() && state.sub === id) book.start(id, el, page); };

  const readUrl = () => {
    const p = new URLSearchParams(location.search), number = (k) => (p.has(k) ? +p.get(k) : null);
    Object.assign(state, { kind: KINDS.some((k) => k[0] === p.get('kind')) ? p.get('kind') : 'all', field: number('field'), sub: number('sub'), q: p.get('q') || '', sort: p.get('sort') === 'az' ? 'az' : 'linked', letter: p.get('letter'), page: p.get('page') });
    if (state.page && state.sub != null) root.dataset.libView = 'playful'; // a link to a page in a book opens the book, for this visit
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
    if (kind === 'mine') { if (!mine.has(p.name)) return false; } else if (kind === 'all' ? p.kind === 's' : p.kind !== kind) return false; // sandboxes only in their own section
    if (sub != null && !p.subs.includes(sub)) return false;
    if (field === -2 && p.subs.length) return false; // not yet sorted
    if (field != null && field >= 0 && !p.fields.includes(field)) return false;
    return !state.q || p.lower.includes(state.q.toLowerCase());
  }

  let mine = new Set();
  let lastKey = '';
  function render() {
    if (!LIB) return;
    const shelved = asBooks();
    $('#lib-shelves').hidden = !shelved; $('#lib-list').hidden = shelved;
    $('#lib-sub').textContent = shelved ? 'Take a book from a shelf to see its pages, or hold it to mark it' : 'Every page of the nLab, by field and subject';
    $$('#lib-view [data-view]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.view === 'playful') === playful())));
    if (shelved) books ||= shelves(LIB, $('#lib-shelves'), (id, el) => { state.sub = id; writeUrl(true); start(id, el); }, () => queueMicrotask(signs));
    else list();
    if (shelved) signs();
    writeUrl(); refresh();
  }

  function list() {
    mine = new Set(marked('page').map(([n]) => n));
    const of = (over) => LIB.pages.filter((p) => matches(p, over));
    $('#lib-kinds').innerHTML = KINDS.filter(([k]) => k !== 'mine' || mine.size || state.kind === k).map(([k, label]) => `<button type="button" data-kind="${k}" aria-pressed="${state.kind === k}">${label}</button>`).join('');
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
    else grid.innerHTML = html || `<div class="lib-empty"><p>${state.kind === 'mine' ? 'Press and hold a page to mark it. It waits for you here.' : 'No page has this name.'}</p>${state.q ? `<a class="solid" href="${esc(pageUrl(state.q, 'new'))}"><i data-lucide="pen-line"></i>Write “${esc(state.q)}”</a>` : ''}</div>`;
    [...grid.children].slice(old).forEach((c) => c.matches('[data-name]') && previews.observe(c));
    $('#lib-more').hidden = items.length <= state.shown;
    lastKey = key;
    fitSide();
  }

  const fitSide = () => $('.lib-side').style.setProperty('--top', `${Math.min(100, innerHeight - $('.lib-side').offsetHeight - 28)}px`);
  addEventListener('resize', () => { if (here()) fitSide(); });
  const card = (p) => `<a class="lib-card" href="${esc(pageUrl(p.name))}" data-name="${esc(p.name)}">${sign('page', p.name)}<b>${esc(displayTitle(p.name, p.kind === 'p'))}</b>${p.kind === 'p'
    ? `<span class="lc-fields">${esc(p.fields.slice(0, 3).map((f) => LIB.fields[f]).join(', '))}</span>` : '<span class="lc-ex"></span>'}</a>`;
  const previews = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    previews.unobserve(e.target);
    const box = $('.lc-ex', e.target);
    if (box) import('../../ui/preview.js').then(({ fillPreview }) => fillPreview(box, e.target.dataset.name));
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

  /* ---------- marks: hold a book or a page ---------- */
  const sign = (kind, name) => { const m = markOf(kind, name); return m.sign || m.kept ? `<i class="lib-mark" aria-label="Marked">${m.sign || '🔖'}</i>` : ''; };
  const subject = (el) => LIB.subs[+el.dataset.sub][0];
  function signs() { for (const el of $$('#lib-shelves .bk')) { el.querySelector('.lib-mark')?.remove(); const s = sign('book', subject(el)); if (s) el.insertAdjacentHTML('beforeend', s); } }
  function marks(el, at) {
    const book = el.matches('.bk'), kind = book ? 'book' : 'page', name = book ? subject(el) : el.dataset.name, m = markOf(kind, name);
    const set = (change) => {
      mark(kind, name, change);
      if (state.kind === 'mine') { list(); return; }
      el.querySelector('.lib-mark')?.remove(); el.insertAdjacentHTML(book ? 'beforeend' : 'afterbegin', sign(kind, name));
      el.querySelector('.lib-mark')?.animate({ scale: ['.3', '1.3', '1'] }, { duration: 460, easing: 'cubic-bezier(.2, 1.2, .3, 1)' });
      if (!book && !asBooks()) { mine = new Set(marked('page').map(([n]) => n)); if (!$('#lib-kinds [data-kind="mine"]')) $('#lib-kinds').insertAdjacentHTML('beforeend', '<button type="button" data-kind="mine" aria-pressed="false">Yours</button>'); }
    };
    sheet(at, { label: 'Your mark', emoji: SIGNS.map(([s, label]) => [s, () => set({ sign: m.sign === s ? null : s }), m.sign === s, label]),
      actions: [['bookmark', m.kept ? 'Take the bookmark out' : 'Put a bookmark in', () => set({ kept: !m.kept })],
        ...(book ? [['dices', 'Any page of it', () => { const all = LIB.pages.filter((p) => p.kind !== 's' && p.subs.includes(+el.dataset.sub)); go(pageUrl(all[Math.floor(Math.random() * all.length)].name)); }]]
          : [['link', 'Copy link', () => navigator.clipboard.writeText(el.href).then(() => toast('Link copied'), () => toast('The link could not be copied'))]])] });
  }
  onHold(view, '.bk, .lib-card', marks);

  /* ---------- the keyboard ---------- */
  const things = () => $$(asBooks() ? '#lib-shelves .bk' : '#lib-grid .lib-card'), current = () => document.activeElement?.closest?.('.bk, .lib-card');
  function move(x, y) {
    const all = things(), now = current(), box = (el) => el.getBoundingClientRect();
    let next;
    if (!now) next = all.find((el) => box(el).top > 60);
    else if (x) next = all[all.indexOf(now) + x];
    else { // the nearest one on the next row
      const a = box(now), mid = (r) => r.left + r.width / 2, gap = (el) => (box(el).bottom - a.bottom) * y;
      const rows = all.filter((el) => gap(el) > 60), near = Math.min(...rows.map(gap));
      next = rows.filter((el) => gap(el) < near + 60).sort((p, q) => Math.abs(mid(box(p)) - mid(a)) - Math.abs(mid(box(q)) - mid(a)))[0];
    }
    if (!next) return false;
    next.focus({ preventScroll: true, focusVisible: true });
    next.scrollIntoView({ block: 'center', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  const show = (v) => { const b = $(`#lib-view [data-view="${v}"]`); b.click(); };
  const listKeys = () => showKeys('Shortcuts', [['Moving', [['left right', 'Along the shelf'], ['up down', 'Another shelf'], ['enter', 'Take the book'], ['esc', 'Put it back'], ['/', 'Find a page']]],
    ['Reading', [['left right', 'Turn the page of an open book'], ['m', 'Mark a book or a page'], ['r', 'Any page'], ['b', 'Books'], ['l', 'List'], ['?', 'These shortcuts']]]]);
  const step = (x, y) => () => (y && !current() ? false : move(x, y)); // up and down scroll, until a book is chosen
  onKeys({ left: step(-1, 0), right: step(1, 0), up: step(0, -1), down: step(0, 1), '/': () => { $('#lib-q').focus(); }, b: () => show('playful'), l: () => show('traditional'), '?': listKeys,
    m: () => { const el = current(); if (!el) return false; const r = el.getBoundingClientRect(); marks(el, { x: r.left + 30, y: r.top + 20 }); },
    r: () => { const all = LIB.pages.filter((p) => p.kind === 'c' || p.kind === 't'); go(pageUrl(all[Math.floor(Math.random() * all.length)].name)); } }, { when: () => here() && LIB });
  $('.keys-open').addEventListener('click', listKeys);

  /* ---------- load ---------- */
  withPageLoading('Loading the library…', async () => {
    const response = await fetch('snapshot/library.json');
    if (!response.ok) throw new Error('Library index request failed');
    const { fields, subs, pages } = await response.json();
    LIB = { fields, subs, pages: pages.filter(([name]) => !isExcludedPage(name)).map(([name, kind, inbound, ids]) => ({ name, kind, inbound, subs: ids, lower: name.toLowerCase(), fields: [...new Set(ids.map((s) => subs[s][1]))] })) };
    // the open book comes with everything that sets an article; the shelves don't wait for it
    opening = import('./book.js').then(({ reader }) => { book = reader(LIB, view, { solid: (id) => books.solid(id), onPage: (name) => { state.page = name; writeUrl(true); }, onClose: () => { state.sub = state.page = null; writeUrl(); } }); return book; });
    if (here()) enter(); // otherwise it is drawn when it is next shown
  }).catch(() => { $('#lib-list').hidden = false; $('#lib-grid').innerHTML = '<p class="lib-empty">The library could not be loaded.</p>'; });

  function enter() {
    readUrl();
    state.shown = PAGE;
    $('#lib-q').value = state.q;
    render();
    if (!LIB) return;
    if (!asBooks() || state.sub == null) book?.stop(true);
    if (!asBooks()) return;
    if (state.sub != null && LIB.subs[state.sub]) start(state.sub, books.find(state.sub), state.page);
    else if (state.field >= 0 && state.field != null && scrollY < 10) requestAnimationFrame(() => { const s = books.field(state.field); if (s && here()) scrollTo({ top: s.getBoundingClientRect().top + scrollY - (innerHeight - s.offsetHeight) / 2, behavior: 'instant' }); });
  }
  return { enter, leave: () => { if (!/library\/?$/.test(location.pathname)) book?.stop(true); } };
}
