// The library as books. A shelf is a field, a book is a subject, and its thickness follows how many pages the subject
// has. The largest subjects of a field face you, the others stand from A to Z. A book opens (book.js) on its pages.
// Parallax: the covers stand in front of the spines and the shelf turns a little as it passes the middle of the window;
// behind it the symbol of the field drifts at its own speed. A book under the pointer rises straight up, clear of its neighbours.
import { esc } from '../../core/nlab.js';
import { drift } from '../../ui/drift.js';

export const CLOTH = ['#1d4f91', '#1f7a8c', '#2a7a3b', '#b0701a', '#6d4f2a', '#40608f', '#5d3691', '#8a3f6b', '#5a6b2f', '#a41e32', '#53565e'];
const SIGNS = ['⊣', '⊗', 'π', '∇', '∂', 'Ω', '⊢', 'λ', '∫', 'ψ', '∑'];
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967295; };
export const subjectName = (s) => { const t = s.replace(/\binfinity\b/g, '∞').replace(/^lie /, 'Lie '); return /^[a-z]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t; };

export function shelves(LIB, host, onOpen) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const count = new Map(), fieldCount = LIB.fields.map(() => 0);
  for (const p of LIB.pages) { if (p.kind === 's') continue; p.subs.forEach((s) => count.set(s, (count.get(s) || 0) + 1)); p.fields.forEach((f) => { fieldCount[f] += 1; }); }
  const most = Math.max(...count.values());
  const book = (id, facing) => {
    const name = subjectName(LIB.subs[id][0]), n = count.get(id), r = hash(name), big = Math.sqrt(n / most);
    const w = facing ? 186 : Math.round(36 + 40 * big), h = facing ? 268 : Math.round(Math.min(292, Math.max(222 + 44 * r, 66 + 8.6 * name.length)));
    const type = Math.min(24, Math.floor(240 / Math.max(...name.split(/[ -]/).map((x) => x.length))));
    return `<button type="button" class="bk${facing ? ' is-facing' : ''}" data-sub="${id}" aria-label="${esc(name)}, ${n.toLocaleString('en')} pages" style="--w:${w}px;--h:${h}px;--z:${facing ? 30 : 0}px;--l:${facing ? 0 : 4 + Math.round(r * 997) % 4 * 8}%;--t:${type}px"><b>${esc(name)}</b>${facing ? `<em>${n.toLocaleString('en')} pages</em>` : ''}</button>`;
  };
  const byName = (a, b) => subjectName(LIB.subs[a][0]).replace(/^[^a-z]+/i, '').localeCompare(subjectName(LIB.subs[b][0]).replace(/^[^a-z]+/i, ''));
  host.innerHTML = LIB.fields.map((field, f) => {
    const ids = [...count.keys()].filter((s) => LIB.subs[s][1] === f).sort((a, b) => count.get(b) - count.get(a)), front = ids.slice(0, ids.length > 6 ? 2 : 3), rest = ids.slice(front.length).sort(byName);
    return ids.length ? `<section class="sh" id="shelf-${f}" style="--c:${CLOTH[f] || CLOTH[10]}">
      <i class="sh-sign" data-drift="${f % 2 ? 0.34 : 0.26}" aria-hidden="true">${SIGNS[f] || ''}</i>
      <header data-drift="-0.07"><h2>${esc(field)}</h2><p>${fieldCount[f].toLocaleString('en')} pages</p></header>
      <div class="sh-case"><div class="sh-row">${front.map((id) => book(id, true)).join('')}${rest.map((id) => book(id)).join('')}<i class="sh-board"></i></div></div></section>` : '';
  }).join('');
  host.addEventListener('click', (e) => { const b = e.target.closest('.bk'); if (b) onOpen(+b.dataset.sub, b); });
  drift(host);

  // the turn of a shelf depends on where it is in the window
  const rows = [...host.querySelectorAll('.sh-row')].map((el, k) => ({ el, box: el.parentNode, way: k % 2 ? -1 : 1, on: false, turn: null }));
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
      r.el.style.transform = `translate3d(${(r.way * r.turn * Math.min(70, innerWidth * 0.05)).toFixed(1)}px, 0, 0) rotateY(${(r.way * r.turn * 11).toFixed(2)}deg)`;
    }
    if (moving) queue();
  }
  const seen = new IntersectionObserver((list) => { list.forEach((e) => { const r = rows.find((x) => x.box === e.target); r.on = e.isIntersecting; if (!r.on) r.turn = null; }); queue(); }, { rootMargin: '15%' });
  rows.forEach((r) => seen.observe(r.box));
  addEventListener('scroll', queue, { passive: true }); addEventListener('resize', queue);
  return { find: (id) => host.querySelector(`.bk[data-sub="${id}"]`), field: (f) => host.querySelector(`#shelf-${f}`) };
}
