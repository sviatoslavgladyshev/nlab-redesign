// The library as books. A shelf is a field, a book is a subject, and its thickness follows how many pages the subject
// has. The largest subjects of a field face you, the others stand from A to Z. A book opens (book.js) on its pages.
// Books and board are pictures of solids, computed when a shelf comes near (solid.js). Parallax: the shelf slides a little as
// it passes the middle of the window;
// behind it the symbol of the field drifts at its own speed. A book under the pointer rises straight up, clear of its neighbours.
import { esc } from '../../core/nlab.js';
import { drift } from '../../ui/drift.js';
import oak from './wood.webp';
import { prepare, paintBook, paintBoard } from './solid.js';

export const CLOTH = ['#1d4f91', '#1f7a8c', '#2a7a3b', '#b0701a', '#6d4f2a', '#40608f', '#5d3691', '#8a3f6b', '#5a6b2f', '#a41e32', '#53565e'];
const dpr = () => Math.min(devicePixelRatio || 1, 2);
const SIGNS = ['⊣', '⊗', 'π', '∇', '∂', 'Ω', '⊢', 'λ', '∫', 'ψ', '∑'];
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; };
export const subjectName = (s) => { const t = s.replace(/\binfinity\b/g, '∞').replace(/^lie /, 'Lie '); return /^[a-z]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t; };

const mix = (a, b, k) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;

export function shelves(LIB, host, onOpen) {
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
  host.innerHTML = LIB.fields.map((field, f) => {
    const ids = [...count.keys()].filter((s) => LIB.subs[s][1] === f).sort((a, b) => count.get(b) - count.get(a)), front = ids.slice(0, ids.length > 6 ? 2 : 3), rest = ids.slice(front.length).sort(byName);
    return ids.length ? `<section class="sh" id="shelf-${f}" style="--c:${CLOTH[f] || CLOTH[10]}">
      <i class="sh-sign" data-drift="${f % 2 ? 0.34 : 0.26}" aria-hidden="true">${SIGNS[f] || ''}</i>
      <header data-drift="-0.07"><h2>${esc(field)}</h2><p>${fieldCount[f].toLocaleString('en')} pages</p></header>
      <div class="sh-case"><div class="sh-row"><canvas class="sh-board"></canvas>${front.map((id, k) => book(id, f, true, k)).join('')}${rest.map((id, k) => book(id, f, false, k)).join('')}</div></div></section>` : '';
  }).join('');
  host.addEventListener('click', (e) => { const b = e.target.closest('.bk'); if (b) onOpen(+b.dataset.sub, b); });
  drift(host);

  const rows = [...host.querySelectorAll('.sh-row')].map((el, k) => ({ el, box: el.parentNode, way: k % 2 ? -1 : 1, grain: (k * 337) % 900, on: false, turn: null }));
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
      r.el.style.transform = `translate3d(${(r.way * r.turn * Math.min(80, innerWidth * 0.06)).toFixed(1)}px, 0, 0)`;
    }
    if (moving) queue();
  }
  const seen = new IntersectionObserver((list) => { list.forEach((e) => { const r = rows.find((x) => x.box === e.target); r.on = e.isIntersecting; if (!r.on) r.turn = null; }); queue(); }, { rootMargin: '15%' });
  rows.forEach((r) => seen.observe(r.box));

  // the pictures of a shelf, a few books in each frame, when it is less than a window away
  const url = new URL(oak, document.baseURI).href, ready = prepare(url), waiting = [];
  let painting = false;
  async function paint() {
    if (painting) return;
    painting = true; await ready;
    while (waiting.length) {
      const r = waiting.shift(), wide = r.el.offsetWidth, left = r.el.offsetLeft, eye = Math.max(-0.1 * wide, Math.min(1.1 * wide, r.box.scrollWidth > r.box.clientWidth + 4 ? wide / 2 : r.box.clientWidth / 2 - left - 190)); // from a little to the left, so the first book shows its side
      const books = [...r.el.querySelectorAll('.bk')].map((el) => { const o = solids.get(+el.dataset.sub); o.x = el.offsetLeft + (o.facing ? 9 : o.w / 2); if (o.facing) { o.z = 6; } return { el, o, canvas: el.firstChild }; });
      const put = (canvas, [l, b, w, h], x) => { canvas.style.cssText = `left:${l - x}px;bottom:${b}px;width:${canvas.width / dpr()}px;height:${canvas.height / dpr()}px`; };
      const board = r.el.firstChild, over = innerWidth <= 760 ? 26 : 48, first = books[0].el.offsetLeft, last = books.at(-1).el;
      put(board, paintBoard(board, books.map((b) => b.o), first - over, last.offsetLeft + last.offsetWidth + over, eye, r.grain), 0);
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
  rows.forEach((r) => near.observe(r.box));
  addEventListener('scroll', queue, { passive: true }); addEventListener('resize', queue);
  return { solid: (id) => solids.get(id), find: (id) => host.querySelector(`.bk[data-sub="${id}"]`), field: (f) => host.querySelector(`#shelf-${f}`) };
}
