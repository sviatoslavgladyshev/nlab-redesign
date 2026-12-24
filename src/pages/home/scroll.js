// What the home page does as you scroll. The two sciences of the headline part and make room; the fields take the stage
// one after another, each model turning into its place as the last one leaves; the posts settle; and at the end the two
// halves of the last line meet while the light behind them opens. Only transforms and opacity change, so nothing below moves.
// With reduced motion the fields still follow the scroll, without travelling, and the rest stands still.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clip = (x) => Math.min(1, Math.max(0, x)), soft = (x) => { const t = clip(x); return t * t * (3 - 2 * t); };

export function scrollScenes(view) {
  const $ = (s) => view.querySelector(s), $$ = (s) => [...view.querySelectorAll(s)];
  const hero = $('.hero-v3'), [left, amp, right] = ['.t-left', '.t-amp', '.t-right'].map((s) => hero.querySelector(s)), lead = hero.querySelector('.t-lead'), search = hero.querySelector('.big-search');
  const stage = $('.hm-stage'), names = $$('.hm-names li'), models = $$('.hm-models .hm-field'), posts = $('#posts'), news = $('#new'), last = $('.hm-write'), [one, two] = ['.t-left', '.t-right'].map((s) => last.querySelector(s));
  let at = 0, close = 0, picked = null, active = -1, queued = false;
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  const move = (el, x, y, opacity, more = '') => { el.style.transform = x || y || more ? `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) ${more}` : ''; el.style.opacity = opacity >= 1 ? '' : opacity.toFixed(3); };

  function frame() {
    queued = false;
    if (!view.isConnected) return;
    const H = innerHeight, W = innerWidth, still = calm.matches;
    let moving = false;

    if (scrollY < H * 1.1 && !still) {
      const t = clip(scrollY / (H * 0.42)), go = t * W * 0.17, fade = 1 - soft((t - 0.35) / 0.65);
      move(left, -go, 0, fade); move(right, go, 0, fade); move(amp, 0, 0, fade, t ? `rotate(${(-40 * t * t).toFixed(1)}deg) scale(${(1 + 1.3 * t * t).toFixed(3)})` : '');
      move(lead, 0, -70 * t, fade); move(search, 0, 40 * t, 1 - soft((t - 0.45) / 0.55));
    }

    const s = stage.getBoundingClientRect();
    if (s.bottom > -H * 0.2 && s.top < H * 1.2) {
      const way = clip(-s.top / Math.max(1, s.height - H)) * (models.length - 1), k = Math.min(models.length - 2, Math.floor(way));
      const goal = picked ?? k + soft((way - k - 0.22) / 0.56); // each rests a while before the next one comes
      at = still ? goal : at + (goal - at) * 0.13;
      if (Math.abs(goal - at) > 0.001) moving = true; else at = goal;
      models.forEach((el, i) => {
        const d = i - at, near = clip(1 - Math.abs(d) * 1.25), on = near > 0.004;
        el.toggleAttribute('data-off', !on); el.style.visibility = on ? '' : 'hidden';
        if (!on) return;
        el.spin = still ? 0 : -d * 2.4;
        el.style.opacity = soft(near * 1.15).toFixed(3);
        el.style.transform = still ? '' : `translate3d(0, ${(d * H * 0.42).toFixed(1)}px, 0) scale(${(1 - 0.42 * Math.abs(d)).toFixed(3)})`;
      });
      const now = Math.round(at);
      if (now !== active) { active = now; names.forEach((el, i) => el.classList.toggle('is-on', i === now)); models.forEach((el, i) => el.classList.toggle('is-on', i === now)); }
    }

    if (!still) {
      const n = news.getBoundingClientRect();
      if (n.top < H * 1.1 && n.bottom > 0) { const t = 1 - soft((H - n.top) / (H * 0.62)); [...posts.children].forEach((el, i) => move(el, 0, t * (40 + i * 46), 1 - t * 0.9)); }
      const e = last.getBoundingClientRect();
      if (e.top < H * 1.1) {
        const goal = clip((H * 0.98 - e.top) / Math.min(H * 0.72, e.height * 0.95)); close += (goal - close) * 0.16;
        if (Math.abs(goal - close) > 0.002) moving = true;
        const t = 1 - soft(close); move(one, -t * W * 0.16, 0, 1 - t); move(two, t * W * 0.16, 0, 1 - t); last.style.setProperty('--open', (0.35 + 0.65 * (1 - t)).toFixed(3));
      }
    }
    if (moving) queue();
  }
  names.forEach((el, i) => {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { picked = i; queue(); } });
    el.addEventListener('pointerleave', () => { picked = null; queue(); });
    el.addEventListener('focusin', () => { picked = i; queue(); }); el.addEventListener('focusout', () => { picked = null; queue(); });
  });
  addEventListener('scroll', () => { if (view.isConnected) queue(); }, { passive: true }); addEventListener('resize', queue);
  new MutationObserver(queue).observe(posts, { childList: true });
  queue();
  return queue;
}
