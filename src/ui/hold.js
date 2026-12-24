// Press and hold: a finger or the mouse kept still on something opens a small sheet beside it, with reactions and what
// else can be done. The click that would follow is swallowed. Moving, scrolling or letting go early is nothing.
//   onHold(root, '.msg', (el, at) => …);   sheet(at, { emoji: [['👍', fn, on]], actions: [['reply', 'Reply', fn]] })
import { esc } from '../core/nlab.js';
import { icons } from './app.js';

const WAIT = 420;
export function onHold(root, selector, open) {
  let timer = 0, el = null, x = 0, y = 0, held = false;
  const off = () => { clearTimeout(timer); el?.classList.remove('is-held'); el = null; };
  root.addEventListener('pointerdown', (e) => {
    off(); held = false;
    if (e.button || !e.isPrimary) return;
    el = e.target.closest(selector);
    if (!el || e.target.closest('.hold-no')) { el = null; return; }
    [x, y] = [e.clientX, e.clientY];
    const mine = el;
    setTimeout(() => { if (el === mine) mine.classList.add('is-held'); }, 90);
    timer = setTimeout(() => {
      held = true;
      const s = getSelection(); if (s.isCollapsed || e.pointerType !== 'mouse') s.removeAllRanges();
      navigator.vibrate?.(8);
      off();
      open(mine, { x, y });
    }, WAIT);
  });
  root.addEventListener('pointermove', (e) => { if (el && Math.hypot(e.clientX - x, e.clientY - y) > 8) off(); });
  for (const t of ['pointerup', 'pointercancel', 'dragstart']) root.addEventListener(t, off);
  addEventListener('scroll', off, { passive: true });
  root.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true });
  // a long touch would open the browser's own menu for a link
  root.addEventListener('contextmenu', (e) => { if (e.target.closest(selector) && (held || matchMedia('(hover: none)').matches)) e.preventDefault(); });
}

let shown = null;
export function sheet(at, { emoji = [], actions = [], label = 'Reactions' }) {
  shown?.();
  const from = document.activeElement, box = document.createElement('div');
  box.className = 'hold-sheet';
  box.setAttribute('role', 'menu'); box.setAttribute('aria-label', label);
  box.innerHTML = `${emoji.length ? `<div class="hs-emoji">${emoji.map(([sign, , on, name = ''], k) => `<button type="button" role="menuitemcheckbox" aria-checked="${!!on}" data-e="${k}"${name ? ` aria-label="${esc(name)}"` : ''}>${sign}</button>`).join('')}</div>` : ''}
    ${actions.map(([icon, name], k) => `<button type="button" role="menuitem" class="hs-act" data-a="${k}"><i data-lucide="${icon}"></i>${esc(name)}</button>`).join('')}`;
  document.body.append(box);
  icons();
  const r = box.getBoundingClientRect(), above = at.y - r.height - 14;
  box.style.left = `${Math.max(10, Math.min(innerWidth - r.width - 10, at.x - 44))}px`;
  box.style.top = `${above > 70 ? above : Math.min(innerHeight - r.height - 10, at.y + 18)}px`;
  box.style.transformOrigin = `${at.x - parseFloat(box.style.left)}px ${above > 70 ? '100%' : '0'}`;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) {
    box.animate({ opacity: [0, 1], scale: ['.86', '1'] }, { duration: 260, easing: 'cubic-bezier(.2, 1.2, .3, 1)' });
    [...box.querySelectorAll('.hs-emoji button')].forEach((b, k) => b.animate({ opacity: [0, 1], translate: ['0 14px', '0 0'] }, { duration: 340, delay: 24 * k, fill: 'backwards', easing: 'cubic-bezier(.2, 1.4, .3, 1)' }));
  }
  const ac = new AbortController(), shut = shown = (focus = false) => { ac.abort(); box.remove(); shown = null; if (focus) from?.focus?.({ preventScroll: true }); };
  const all = [...box.querySelectorAll('button')];
  box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; shut(true); (b.dataset.e ? emoji[+b.dataset.e] : actions[+b.dataset.a])[b.dataset.e ? 1 : 2](); });
  addEventListener('pointerdown', (e) => { if (!box.contains(e.target)) shut(); }, { capture: true, signal: ac.signal });
  addEventListener('scroll', () => shut(), { passive: true, signal: ac.signal });
  addEventListener('popstate', () => shut(), { signal: ac.signal });
  addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') shut(true); else if (step) all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus(); else if (/^[1-9]$/.test(e.key) && emoji[e.key - 1]) { shut(true); emoji[e.key - 1][1](); } else return;
    e.preventDefault(); e.stopPropagation();
  }, { capture: true, signal: ac.signal });
  all[0]?.focus({ preventScroll: true, focusVisible: false });
}
