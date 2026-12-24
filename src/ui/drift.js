// Parallax: an element with data-drift="0.1" lags behind the page by a tenth of the distance between its centre and the
// centre of the window; a negative number makes it run ahead. In the middle of the window everything is in its place.
const still = matchMedia('(prefers-reduced-motion: reduce)');
export function drift(root) {
  const items = [...root.querySelectorAll('[data-drift]')].map((el) => ({ el, k: +el.dataset.drift, y: 0, on: false }));
  let queued = false;
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(move); } };
  function move() {
    queued = false;
    let moving = false;
    if (still.matches || innerWidth <= 1000) { items.forEach((i) => { i.y = 0; i.el.style.transform = ''; }); return; }
    for (const i of items) {
      if (!i.on || !i.el.offsetParent) continue;
      const r = i.el.getBoundingClientRect(), middle = r.top - i.y + r.height / 2 - innerHeight / 2, goal = -middle * i.k, next = i.y + (goal - i.y) * 0.16;
      if (Math.abs(goal - next) > 0.2) moving = true;
      i.y = next; i.el.style.transform = `translate3d(0, ${next.toFixed(1)}px, 0)`;
    }
    if (moving) queue();
  }
  const seen = new IntersectionObserver((list) => { list.forEach((e) => { items.find((i) => i.el === e.target).on = e.isIntersecting; }); queue(); }, { rootMargin: '30%' });
  items.forEach((i) => seen.observe(i.el));
  addEventListener('scroll', queue, { passive: true }); addEventListener('resize', queue);
}
