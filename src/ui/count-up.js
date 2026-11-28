// Count-up numbers: a number counts from 0 to its value the first time it scrolls into view.
//
//   countUp(el)                 — use the number already in the element's text ("1,900+" keeps its "+")
//   countUp(el, 20806)          — set or change the value; if it has already been counted, it glides to the new one
//   countUp(el, n, { delay })   — start late, in ms (to stagger a row of numbers)
//
// The text in the HTML stays the no-JS / SEO fallback. Screen readers get the final value only, never
// the moving digits. A hidden copy of the final value holds the width, so nothing around it shifts.
// With reduced motion the value is shown at once.

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const easeOut = (t) => (t >= 1 ? 1 : 1 - 2 ** (-9 * t)); // fast start, long soft landing
const WAIT_FOR_DATA = 700; // ms: a value still coming from the network gets this long before we count to the fallback

const states = new WeakMap();

const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const s = states.get(e.target);
    if (!s) return;
    s.seen = true;
    // A value read from the HTML may be stale; give the live value a moment to arrive.
    if (s.provisional) s.waitTimer = setTimeout(() => { s.waitTimer = 0; begin(s); }, WAIT_FOR_DATA);
    else begin(s);
  });
}, { threshold: 0.6, rootMargin: '0px 0px -6% 0px' }) : null;

function parse(text) {
  const m = /^(\D*?)([\d,.]+)(.*)$/s.exec(text.trim());
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, ''));
  return Number.isFinite(n) ? { prefix: m[1], value: n, suffix: m[3] } : null;
}

function build(el, s) {
  el.classList.add('cu');
  el.textContent = '';
  s.sr = Object.assign(document.createElement('span'), { className: 'cu-sr' });
  const box = Object.assign(document.createElement('span'), { className: 'cu-box' });
  box.setAttribute('aria-hidden', 'true');
  s.ghost = Object.assign(document.createElement('span'), { className: 'cu-ghost' });
  s.out = Object.assign(document.createElement('span'), { className: 'cu-val' });
  box.append(s.ghost, s.out);
  el.append(s.sr, box);
}

const text = (s, n) => `${s.prefix}${fmt(n)}${s.suffix}`;

function paint(s, n) {
  s.shown = n;
  s.out.textContent = text(s, n);
  s.el.style.setProperty('--cu-p', s.target ? Math.min(1, n / s.target).toFixed(3) : '1');
}

function begin(s) {
  if (s.started || s.target == null) return;
  s.started = true;
  s.el.classList.add('cu-run');
  s.delayTimer = setTimeout(() => { s.delayTimer = 0; run(s, 0, s.target, s.duration); }, s.delay);
}

function run(s, from, to, duration) {
  cancelAnimationFrame(s.raf);
  if (reduce || duration <= 0 || from === to) { paint(s, to); done(s); return; }
  let t0 = 0; // set on the first frame, so a background tab doesn't skip the animation
  const step = (now) => {
    if (!t0) t0 = now;
    const p = Math.min(1, (now - t0) / duration);
    paint(s, from + (to - from) * easeOut(p));
    if (p < 1) s.raf = requestAnimationFrame(step); else done(s);
  };
  s.raf = requestAnimationFrame(step);
}

function done(s) {
  s.raf = 0;
  s.el.classList.add('cu-done');
}

export function countUp(el, value, { delay, duration } = {}) {
  if (!el) return;
  let s = states.get(el);
  if (!s) {
    const parsed = parse(el.textContent) || { prefix: '', value: null, suffix: '' };
    s = { el, prefix: parsed.prefix, suffix: parsed.suffix, target: parsed.value, provisional: value == null,
      delay: 0, duration: 1700, shown: 0, started: false, seen: false, raf: 0, waitTimer: 0, delayTimer: 0 };
    states.set(el, s);
    build(el, s);
    if (reduce || !io) {
      s.started = s.seen = true;
    } else {
      io.observe(el);
    }
  }
  if (delay != null) s.delay = delay;
  if (duration != null) s.duration = duration;

  if (value != null) {
    if (s.provisional) s.suffix = ''; // "1,900+" was an estimate; the live value is exact
    s.provisional = false;
    s.target = value;
  }
  if (s.target == null) { s.sr.textContent = ''; s.ghost.textContent = ''; s.out.textContent = ''; return; }

  s.sr.textContent = text(s, s.target);
  s.ghost.textContent = text(s, s.target);

  if (reduce || !io) { paint(s, s.target); done(s); return; }
  if (!s.started) {
    paint(s, 0);
    if (s.seen && !s.provisional) { clearTimeout(s.waitTimer); s.waitTimer = 0; begin(s); }
    return;
  }
  if (s.delayTimer) return; // about to start: it will count to the new target
  // Already counting or counted: glide from what is on screen to the new value.
  s.el.classList.remove('cu-done');
  run(s, s.shown, s.target, s.raf ? 900 : 700);
}
