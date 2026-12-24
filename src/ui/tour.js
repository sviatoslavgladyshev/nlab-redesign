// A short tour: the page grows quiet, one thing stays clear, and a card beside it says what it is for.
//   tour([{ at: '#ws-tools', title, text }, …])  → resolves when it ends. Arrow keys and Enter go on, Escape leaves.
import { esc } from '../core/nlab.js';
import { icons } from './app.js';

export function tour(steps, { last = 'Start writing' } = {}) {
  const there = (s) => [...document.querySelectorAll(s)].find((el) => el.getClientRects().length);
  steps = steps.filter((s) => !s.at || there(s.at));
  return new Promise((done) => {
    const veil = document.createElement('dialog');
    veil.className = 'tour';
    veil.setAttribute('aria-label', 'How the editor works');
    veil.innerHTML = '<div class="tour-light"></div><section class="tour-card" aria-live="polite"></section>';
    document.body.append(veil);
    const light = veil.firstChild, card = veil.lastChild;
    let i = 0;
    const place = () => {
      const s = steps[i], el = s.at && there(s.at), r = el?.getBoundingClientRect(), pad = s.pad ?? 8, W = innerWidth, H = innerHeight;
      const t = Math.max(6, (r?.top ?? H / 2) - pad), l = Math.max(6, (r?.left ?? W / 2) - pad), h = Math.min((r?.height ?? 0) + 2 * pad, H - t - (s.leave ?? 12)), w = Math.min((r?.width ?? 0) + 2 * pad, W - l - 6);
      Object.assign(light.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${h}px`, borderRadius: `${Math.min(s.round ?? 34, h / 2)}px` });
      const c = card.getBoundingClientRect(), under = t + h + 18;
      const y = s.inside ? t + h / 2 - c.height / 2 : under + c.height < H - 12 ? under : Math.max(12, t - c.height - 18);
      card.style.left = `${Math.max(12, Math.min(W - c.width - 12, l + w / 2 - c.width / 2))}px`;
      card.style.top = `${Math.max(12, Math.min(H - c.height - 12, y))}px`;
    };
    const show = (k) => {
      i = k;
      const s = steps[i], end = i === steps.length - 1;
      card.innerHTML = `<h2>${esc(s.title)}</h2><p>${s.text}</p><div class="tour-foot"><small>${i + 1} of ${steps.length}</small>${end ? '' : '<button type="button" class="tbtn" data-off>Skip</button>'}<button type="button" class="tbtn primary" data-on>${end ? esc(last) : 'Next'}</button></div>`;
      icons();
      place();
      card.animate({ opacity: [0, 1], translate: ['0 10px', '0 0'] }, { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' });
      card.querySelector('[data-on]').focus({ focusVisible: false });
    };
    const next = () => (i < steps.length - 1 ? show(i + 1) : veil.close());
    veil.addEventListener('click', (e) => { if (e.target.closest('[data-on]')) next(); else if (e.target.closest('[data-off]')) veil.close(); });
    veil.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft' && i) show(i - 1); });
    addEventListener('resize', place);
    veil.addEventListener('close', () => { removeEventListener('resize', place); veil.remove(); done(); });
    veil.showModal();
    show(0);
  });
}
