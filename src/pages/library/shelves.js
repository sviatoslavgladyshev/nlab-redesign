// The library as books. A shelf is a field, a book is a subject, and its thickness follows how many pages the subject
// has. The largest subjects of a field face you, the others stand from A to Z. A book opens (book.js) on its pages.
// Books and board are pictures of solids, computed when a shelf comes near (solid.js). Parallax: the shelf slides a little as
// it passes the middle of the window;
// behind it the symbol of the field drifts at its own speed. A book under the pointer rises straight up, clear of its neighbours.
// A screen that is too narrow gets the whole shelf smaller; on a phone the books of a field stand on several boards.
import { esc } from '../../core/nlab.js';
import { drift } from '../../ui/drift.js';
import oak from './wood.webp';
import { prepare, paintBook, paintBoard } from './solid.js';

export const CLOTH = ['#1d4f91', '#1f7a8c', '#2a7a3b', '#b0701a', '#6d4f2a', '#40608f', '#5d3691', '#8a3f6b', '#5a6b2f', '#a41e32', '#53565e'];
const WIDE = 1120, PHONE = 700, BOOKS = 500; // screens narrower than these, and how wide the books of one board are on a phone
const FRONT = 1500 / (1500 - 74); // the front edge of the board is nearer to the eye (solid.js)
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const SIGNS = ['⊣', '⊗', 'π', '∇', '∂', 'Ω', '⊢', 'λ', '∫', 'ψ', '∑'];
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; };
export const subjectName = (s) => { const t = s.replace(/\binfinity\b/g, '∞').replace(/^lie /, 'Lie '); return /^[a-z]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t; };

const mix = (a, b, k) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;

export function shelves(LIB, host, onOpen, onBuilt = () => {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const count = new Map(), fieldCount = LIB.fields.map(() => 0);
  for (const p of LIB.pages) { if (p.kind === 's') continue; p.subs.forEach((s) => count.set(s, (count.get(s) || 0) + 1)); p.fields.forEach((f) => { fieldCount[f] += 1; }); }
  const most = Math.max(...count.values());
  // the cloths of one shelf: the colour of the field, deeper, paler, greyer, and now and then linen with coloured letters
  const cloths = (c) => [c, mix(c, '#0c0f18', 0.3), mix(c, '#ffffff', 0.14), mix(c, '#6f655a', 0.34), '#e6dcc6'];
  const solids = new Map(); // subject → its book
  const book = (id, f, facing, k) => {
    const name = subjectName(LIB.subs[id][0]), n = count.get(id), r = hash(name), big = Math.sqrt(n / most), kind = facing ? k : [1, 0, 3, 2, 0, 1, 4][(k + Math.floor(r * 2)) % 7], c = CLOTH[f] || CLOTH[10];
    const w = facing ? 44 : Math.round(32 + 36 * big), h = facing ? 272 : Math.round(Math.min(294, Math.max(220 + 52 * r, 84 + 8.8 * name.length)));
    solids.set(id, { w, h, d: facing ? 192 : 168, z: facing ? 0 : -8 * hash(name + 'z'), turn: facing ? (-66 * Math.PI) / 180 : 0, facing, cloth: cloths(c)[kind], foil: kind === 4 ? mix(c, '#000000', 0.22) : '#f8ecd0', title: name, note: `${n.toLocaleString('en')} pages` });
    return `<button type="button" class="bk${facing ? ' is-facing' : ''}" data-sub="${id}" aria-label="${esc(name)}, ${n.toLocaleString('en')} pages" style="--w:${facing ? 194 : w}px;--h:${h}px"><canvas></canvas></button>`;
  };
  const byName = (a, b) => subjectName(LIB.subs[a][0]).replace(/^[^a-z]+/i, '').localeCompare(subjectName(LIB.subs[b][0]).replace(/^[^a-z]+/i, ''));
  const kindOf = () => (innerWidth < PHONE ? 'phone' : innerWidth < WIDE ? 'narrow' : 'wide');
  let kind = kindOf(), rows = [];
  // the books of a field, on one board or, on a phone, on as many as they need, each about equally full
  const boards = (front, rest) => {
    if (kind !== 'phone') return [[...front, ...rest]];
    const wide = (id) => solids.get(id).w + 2, out = front.length ? [front] : [], all = rest.reduce((n, id) => n + wide(id), 0), each = all / Math.ceil(all / BOOKS);
    let full = 0, last = null;
    for (const id of rest) { if (!last || full + wide(id) / 2 > each) { last = []; out.push(last); full = 0; } last.push(id); full += wide(id); }
    return out;
  };
  const markup = () => LIB.fields.map((field, f) => {
    const ids = [...count.keys()].filter((s) => LIB.subs[s][1] === f).sort((a, b) => count.get(b) - count.get(a)), front = ids.slice(0, ids.length > 6 || kind === 'phone' ? 2 : 3), rest = ids.slice(front.length).sort(byName);
    const html = new Map([...front.map((id, k) => [id, book(id, f, true, k)]), ...rest.map((id, k) => [id, book(id, f, false, k)])]);
    return ids.length ? `<section class="sh" id="shelf-${f}" style="--c:${CLOTH[f] || CLOTH[10]}">
      <i class="sh-sign" data-drift="${f % 2 ? 0.34 : 0.26}" aria-hidden="true">${SIGNS[f] || ''}</i>
      <header data-drift="-0.07"><h2>${esc(field)}</h2><p>${fieldCount[f].toLocaleString('en')} pages</p></header>
      ${boards(front, rest).map((on) => `<div class="sh-case"><div class="sh-row"><canvas class="sh-board"></canvas>${on.map((id) => html.get(id)).join('')}</div></div>`).join('')}</section>` : '';
  }).join('');
  host.addEventListener('click', (e) => { const b = e.target.closest('.bk'); if (b) onOpen(+b.dataset.sub, b); });

  // where a row stands: the ends of its board, and the eye, from a little to the left, so the first book shows its side
  const measure = (r) => {
    const books = r.el.querySelectorAll('.bk'), wide = r.el.offsetWidth, over = kind === 'phone' ? 30 : 48, last = books[books.length - 1];
    r.left = books[0].offsetLeft - over; r.right = last.offsetLeft + last.offsetWidth + over;
    r.eye = kind === 'wide' ? Math.max(-0.1 * wide, Math.min(1.1 * wide, r.box.clientWidth / 2 - r.el.offsetLeft - 190)) : r.left + (r.right - r.left) * 0.38;
  };
  // the whole board, with its nearer front edge, fits between the edges of the screen and stands in the middle
  const fit = (r) => {
    if (kind === 'wide') { r.scale = 1; r.x = 0; return; }
    const [l, e] = [r.left, r.right].map((x) => r.eye + (x - r.eye) * FRONT), room = r.box.clientWidth;
    r.scale = Math.min(1, (room - 36) / (e - l)); r.x = room / 2 - ((l + e) / 2) * r.scale;
    r.box.style.height = `${Math.round(r.el.offsetHeight * r.scale)}px`;
  };
  let queued = false;
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(turn); } };
  function turn() {
    queued = false;
    let moving = false;
    for (const r of rows) {
      if (!r.on || !r.box.offsetParent) continue;
      const b = r.box.getBoundingClientRect(), off = Math.max(-1, Math.min(1, (b.top + b.height / 2 - innerHeight / 2) / innerHeight * 1.5)), goal = still.matches ? 0 : off;
      r.turn = r.turn == null ? goal : r.turn + (goal - r.turn) * 0.14;
      if (Math.abs(goal - r.turn) > 0.002) moving = true;
      r.el.style.transform = `translate3d(${(r.x + r.way * r.turn * (kind === 'wide' ? 80 : 10)).toFixed(1)}px, 0, 0) scale(${r.scale.toFixed(4)})`;
    }
    if (moving) queue();
  }
  const seen = new IntersectionObserver((list) => { list.forEach((e) => { const r = rows.find((x) => x.box === e.target); r.on = e.isIntersecting; if (!r.on) r.turn = null; }); queue(); }, { rootMargin: '15%' });

  // the pictures of a shelf, a few books in each frame, when it is less than a window away
  const url = new URL(oak, document.baseURI).href, ready = prepare(url), waiting = [];
  let painting = false;
  async function paint() {
    if (painting) return;
    painting = true; await ready;
    while (waiting.length) {
      const r = waiting.shift(), { eye } = r;
      if (!r.el.isConnected) continue; // the screen has been turned meanwhile
      const books = [...r.el.querySelectorAll('.bk')].map((el) => { const o = solids.get(+el.dataset.sub); o.x = el.offsetLeft + (o.facing ? 9 : o.w / 2); if (o.facing) { o.z = 6; } return { el, o, canvas: el.firstChild }; });
      const put = (canvas, [l, b, w, h], x) => { canvas.style.cssText = `left:${l - x}px;bottom:${b}px;width:${canvas.width / dpr()}px;height:${canvas.height / dpr()}px`; };
      const board = r.el.firstChild;
      put(board, paintBoard(board, books.map((b) => b.o), r.left, r.right, eye, r.grain), 0);
      let t = performance.now();
      for (const [k, b] of books.entries()) {
        put(b.canvas, paintBook(b.canvas, b.o, eye, [books[k - 1], books[k + 1]].map((n) => (n && !n.o.facing && !b.o.facing ? n.o : null))), b.el.offsetLeft);
        b.el.style.zIndex = 2000 - Math.round(Math.abs(b.o.x - eye)); // the nearer to the eye, the further in front
        if (performance.now() - t > 9) { await new Promise((ok) => requestAnimationFrame(ok)); t = performance.now(); }
      }
      r.el.classList.add('is-painted');
    }
    painting = false;
  }
  const near = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { near.unobserve(e.target); waiting.push(rows.find((x) => x.box === e.target)); } paint(); }, { rootMargin: '100% 0px' });

  function build() {
    seen.disconnect(); near.disconnect(); waiting.length = 0;
    host.innerHTML = markup(); host.dataset.kind = kind;
    drift(host);
    rows = [...host.querySelectorAll('.sh-row')].map((el, k) => ({ el, box: el.parentNode, way: k % 2 ? -1 : 1, grain: (k * 337) % 900, on: false, turn: null, x: 0, scale: 1 }));
    rows.forEach(measure); rows.forEach(fit);
    rows.forEach((r) => { seen.observe(r.box); near.observe(r.box); });
    onBuilt();
  }
  build();
  addEventListener('scroll', queue, { passive: true });
  // turning the screen may call for other boards
  new ResizeObserver(() => { if (!host.offsetWidth) return; if (kind !== kindOf()) { kind = kindOf(); build(); } else { rows.forEach(fit); } queue(); }).observe(host);
  return { solid: (id) => solids.get(id), find: (id) => host.querySelector(`.bk[data-sub="${id}"]`), field: (f) => host.querySelector(`#shelf-${f}`) };
}
