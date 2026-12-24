// The light behind the page headers: it spreads softly from the title, and mathematical symbols drift out of it.
// There is one, in the frame of the app (#sky in index.html); when the page changes it moves to the new header, taking
// its size, place and colour. Each symbol is a link to the nLab page about it; it stops and shows the page's name under
// the pointer. The light is computed on a small grid and scaled up, so it costs almost nothing. With reduced motion the
// picture is still, and the symbols can be clicked all the same. It rests while off the screen.
//   const refresh = sky(header, { around: '.title, .search' });   // a view names its header; refresh() after changes
//   stage(root)                                                   // the router: light the header of this view, if it has one
import 'katex/dist/katex.min.css'; // the symbols are set in KaTeX's fonts
import { pageUrl } from '../core/nlab.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// [symbol, KaTeX font, nLab page]
const SYMBOLS = [
  ['∫', 'KaTeX_Size2', 'integral'], ['∞', 'KaTeX_Main', '(infinity,1)-category'], ['∂', 'KaTeX_Main', 'derivative'], ['⊗', 'KaTeX_Main', 'tensor product'],
  ['∇', 'KaTeX_Main', 'covariant derivative'], ['π', 'KaTeX_Math', 'homotopy group'], ['ψ', 'KaTeX_Math', 'quantum state'], ['∑', 'KaTeX_Size2', 'dependent sum'],
  ['⊣', 'KaTeX_Main', 'adjunction'], ['λ', 'KaTeX_Math', 'lambda-calculus'], ['≃', 'KaTeX_Main', 'homotopy equivalence'], ['ℏ', 'KaTeX_AMS', "Planck's constant"],
  ['Ω', 'KaTeX_Main', 'loop space'], ['∀', 'KaTeX_Main', 'universal quantifier'], ['∮', 'KaTeX_Size2', 'holonomy'], ['↪', 'KaTeX_Main', 'monomorphism'],
  ['ω', 'KaTeX_Math', 'symplectic manifold'], ['∃', 'KaTeX_Main', 'existential quantifier'], ['⊢', 'KaTeX_Main', 'judgment'], ['∏', 'KaTeX_Size2', 'dependent product'],
  ['φ', 'KaTeX_Math', 'scalar field'], ['⊕', 'KaTeX_Main', 'direct sum'], ['Γ', 'KaTeX_Main', 'global section'], ['ℵ', 'KaTeX_Main', 'cardinal number'],
  ['∘', 'KaTeX_Main', 'composition'], ['Δ', 'KaTeX_Main', 'simplex category'], ['⋊', 'KaTeX_AMS', 'semidirect product'], ['θ', 'KaTeX_Math', 'theta function'],
];
// the paper, and the three colours of the light (r, g, b)
const LIGHT = { base: [255, 255, 255], a: [188, 211, 252], b: [208, 218, 252], c: [208, 233, 250], strength: 0.72 };
const DARK = { base: [0, 0, 0], a: [22, 48, 104], b: [24, 36, 92], c: [10, 50, 84], strength: 0.7 };
const TONES = {
  violet: [{ a: [219, 204, 250], b: [234, 214, 250], c: [208, 212, 252] }, { a: [58, 24, 104], b: [74, 22, 84], c: [30, 30, 98] }], // pages in another colour (theme.css, "Page colours"): [light, dark]
  green: [{ a: [186, 229, 194], b: [214, 238, 204], c: [196, 234, 220] }, { a: [16, 74, 32], b: [30, 62, 24], c: [8, 62, 50] }],
  red: [{ a: [252, 200, 206], b: [253, 219, 211], c: [250, 211, 226] }, { a: [98, 22, 36], b: [84, 30, 24], c: [76, 18, 54] }],
};

const headers = new Map(); // header element → options
let hero = null, options = {}, on = null; // `on`: the view on the stage
export function sky(header, opts) {
  headers.set(header, opts);
  if (!hero && on?.contains(header)) queueMicrotask(() => { if (!hero && on?.contains(header)) stage(on); }); // it came after the view was shown
  return () => { if (hero === header) measure(); };
}

const host = document.querySelector('#sky');
const canvas = Object.assign(document.createElement('canvas'), { className: 'hero-sky' });
const layer = Object.assign(document.createElement('div'), { className: 'hero-symbols' });
host.append(canvas, layer); // hidden from screen readers: search reaches the same pages
const GW = 112, GH = 70, ctx = canvas.getContext('2d'), img = ctx.createImageData(GW, GH);
canvas.width = GW; canvas.height = GH; // stretched over the header

const grain = Float32Array.from({ length: GW * GH }, () => Math.random() - 0.5); // against visible steps

let W = 0, H = 0, pal, box = null, visible = true, queued = false, last = 0, time = 40;
// what is painted: it follows the palette, the height and the place of the title, so a new page's light grows out of the old one's
let shownLight = null, snap = true;
const readPalette = () => { const { mode, tone } = document.documentElement.dataset, dark = mode === 'dark'; pal = { ...(dark ? DARK : LIGHT), ...TONES[tone]?.[dark ? 1 : 0] }; };
readPalette();
const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

function follow(dt) {
  if (!box) return;
  const goal = { ...pal, box, H };
  if (!shownLight || snap || reduce) { shownLight = structuredClone(goal); snap = false; } else {
    const k = 1 - Math.exp(-dt * 5.5), near = (x, y) => x + (y - x) * k, now = shownLight;
    for (const key of ['base', 'a', 'b', 'c']) now[key] = now[key].map((x, i) => near(x, goal[key][i]));
    for (const key of ['l', 'r', 't', 'b']) now.box[key] = near(now.box[key], goal.box[key]);
    now.strength = near(now.strength, goal.strength); now.H = near(now.H, goal.H);
  }
  const height = `${Math.round(shownLight.H)}px`;
  if (canvas.style.height !== height) canvas.style.height = height;
}
function paintLight(t) {
  if (!shownLight) return;
  const { base, a, b, c, strength, box, H } = shownLight, d = img.data;
  const cx = (box.l + box.r) / 2, cy = (box.t + box.b) / 2, rx = Math.max(W * 0.5, (box.r - box.l) * 0.72), ry = H * 0.5;
  for (let j = 0, k = 0; j < GH; j++) {
    const y = (j / (GH - 1)) * H, v = (y - cy) / ry, foot = smooth((H - y) / (H * 0.22)); // plain paper at the lower edge
    for (let i = 0; i < GW; i++, k += 4) {
      const u = ((i / (GW - 1)) * W - cx) / rx, r = Math.hypot(u, v), th = Math.atan2(v, u);
      // the rim breathes, and the colours run outwards from the middle
      const rim = 1 + 0.13 * Math.sin(2 * th + t * 0.2) + 0.09 * Math.sin(3 * th - t * 0.27);
      const glow = (1 - smooth((r / rim - 0.12) / 0.88)) * strength * foot;
      const p = u + 0.3 * Math.sin(2.1 * v + t * 0.21), q = v + 0.28 * Math.sin(2.6 * u + t * 0.17);
      const wa = smooth(0.62 + 0.45 * Math.sin(3.4 * r - t * 0.42 + 0.8 * p)) * glow;
      const wb = smooth(0.42 + 0.6 * Math.sin(2.6 * q - 2.2 * p - t * 0.2)) * glow * 0.8;
      const wc = smooth(0.35 + 0.6 * Math.sin(2.8 * p - 1.9 * q + 2 - t * 0.26)) * glow * 0.7;
      for (let m = 0; m < 3; m++) {
        let x = base[m];
        x += (a[m] - x) * wa; x += (b[m] - x) * wb; x += (c[m] - x) * wc;
        d[k + m] = x + grain[k >> 2];
      }
      d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// 0 on the headline and search field, 1 a little way outside; also 0 at the edges of the hero
const room = (x, y, pad) => {
  const dx = Math.max(box.l - x, 0, x - box.r), dy = Math.max(box.t - y, 0, y - box.b);
  return smooth((Math.min(x, W - x) - 12) / 40) * smooth((y - 80) / 40) * smooth((H - y - 20) / 60) * smooth((Math.hypot(dx, dy) - pad) / 45);
};
let next = 0;
const flock = [];
function launch(s, age = 0) {
  let best = null, score = -1;
  for (let i = 0; i < 40; i++) { // heading for the emptiest of forty places
    const x = Math.random() * W, y = Math.random() * H;
    if (room(x, y, 34) < 0.7) continue;
    const gap = Math.min(400, ...flock.filter((o) => o !== s && o.life).map((o) => Math.hypot(o.tx - x, o.ty - y))) * (0.8 + 0.2 * Math.random());
    if (gap > score) { score = gap; best = [x, y]; }
  }
  while (flock.some((o) => o !== s && o.sym === SYMBOLS[next % SYMBOLS.length][0])) next++; // never two of a kind
  const [sym, font, page] = SYMBOLS[next++ % SYMBOLS.length], near = Math.random() ** 1.5, phone = W < 760;
  const [tx, ty] = best || [-99, -99], cx = (box.l + box.r) / 2, cy = (box.t + box.b) / 2;
  // it sets out from where the line to that place leaves the headline and search field
  const edge = Math.min((box.r - box.l) / 2 / Math.max(1, Math.abs(tx - cx)), (box.b - box.t) / 2 / Math.max(1, Math.abs(ty - cy)), 1);
  Object.assign(s, { sym, near, age, tx, ty, sx: cx + (tx - cx) * edge, sy: cy + (ty - cy) * edge, life: best ? 18 + Math.random() * 12 : 2,
    size: ((phone ? 22 : 28) + (phone ? 20 : 44) * near) * (options.size || 1), turn: (Math.random() - 0.5) * 0.4, lit: 0 });
  s.el.href = pageUrl(page);
  s.el.style.fontSize = `${s.size}px`;
  s.glyph.textContent = sym;
  s.glyph.style.setProperty('--soft', `${(0.9 + s.size * 0.022).toFixed(2)}px`);
  s.glyph.style.fontFamily = `${font}, KaTeX_Main, serif`;
  s.glyph.style.fontStyle = font === 'KaTeX_Math' ? 'italic' : '';
  s.name.textContent = page;
  s.name.style.top = `calc(100% + ${font === 'KaTeX_Size2' ? Math.round(s.size * 0.55) : 0}px)`; // the tall signs hang below their line
  s.x = s.sx; s.y = s.sy;
}
function add() {
  const el = document.createElement('a'), glyph = document.createElement('span'), name = document.createElement('small'), s = { el, glyph, name, held: false };
  el.tabIndex = -1; el.draggable = false;
  el.append(glyph, name); layer.append(el);
  el.addEventListener('pointerenter', () => { s.held = true; }); el.addEventListener('pointerleave', () => { s.held = false; });
  flock.push(s);
  return s;
}
function moveSymbols(dt) {
  for (const s of flock) {
    if (!s.held) s.age += dt; // it waits under the pointer
    if (s.age > s.life) launch(s);
    const t = s.age / s.life, way = 1 - (1 - t) ** 1.7;
    const x = s.sx + (s.tx - s.sx) * way, y = s.sy + (s.ty - s.sy) * way;
    s.x = x; s.y = y;
    // where two come close, the smaller one fades
    const clear = Math.min(1, ...flock.map((o) => (o === s || o.size < s.size || o.held ? 1 : smooth((Math.hypot(o.x - x, o.y - y) - 0.5 * (o.size + s.size)) / 30))));
    s.lit += ((s.held ? 1 : 0) - s.lit) * (reduce ? 1 : 1 - Math.exp(-dt * 12));
    const calm = smooth(t / 0.2) * smooth((1 - t) / 0.25) * room(x, y, s.size * 0.35) * clear * (0.34 + 0.3 * s.near);
    const alpha = calm + (1 - calm) * s.lit;
    s.el.style.opacity = alpha.toFixed(3);
    s.el.style.pointerEvents = alpha > 0.08 ? 'auto' : 'none';
    s.el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) translate(-50%, -50%) scale(${(0.7 + 0.3 * way + 0.12 * s.lit).toFixed(4)})`;
    s.glyph.style.transform = `rotate(${(s.turn * (1 - way) * (1 - s.lit)).toFixed(4)}rad)`;
  }
}

function frame(now = performance.now()) {
  queued = false;
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
  last = now; time += dt * 1.6;
  follow(dt); paintLight(time);
  if (box) moveSymbols(dt);
  if (!reduce) queue();
}
const queue = () => { if (visible && !queued) { queued = true; requestAnimationFrame(frame); } };
if (reduce) for (const type of ['pointerover', 'pointerout']) layer.addEventListener(type, () => queue());

const locate = () => {
  const h = hero.getBoundingClientRect(), all = [...hero.querySelectorAll(options.around)].map((el) => el.getBoundingClientRect()).filter((r) => r.width);
  if (!all.length) all.push({ left: h.left + W / 2, right: h.left + W / 2, top: h.top + H / 2, bottom: h.top + H / 2 });
  box = { l: Math.min(...all.map((r) => r.left)) - h.left, r: Math.max(...all.map((r) => r.right)) - h.left, t: Math.min(...all.map((r) => r.top)) - h.top, b: Math.max(...all.map((r) => r.bottom)) - h.top };
};
function measure() {
  if (!hero?.isConnected) return;
  const resized = W !== hero.clientWidth || H !== hero.clientHeight;
  W = hero.clientWidth; H = hero.clientHeight;
  host.classList.toggle('is-off', !W || !H); // the header is hidden
  if (!W || !H) { W = H = 0; snap = true; return; }
  layer.style.height = `${H}px`;
  locate();
  if (resized) scatter();
  queue();
}
function scatter() {
  const count = Math.round(Math.min(20, Math.max(7, (W * H) / 60000)));
  while (flock.length > count) flock.pop().el.remove();
  while (flock.length < count) add();
  for (const s of flock) { launch(s); s.age = s.life * (reduce ? 0.6 : 0.05 + Math.random() * 0.7); }
}
const resizing = new ResizeObserver(() => measure());
export function stage(root) {
  on = root;
  const next = [...headers.keys()].find((el) => root.contains(el)) || null, was = hero;
  if (was) resizing.unobserve(was);
  hero = next; options = headers.get(next) || {};
  readPalette();
  if (!next) { host.classList.add('is-off'); snap = true; return; }
  if (!visible || !was) snap = true; // nothing to grow out of
  W = H = 0; // other symbols for another header
  measure();
  resizing.observe(next);
  if (!reduce) layer.animate({ opacity: [0, 1] }, { duration: 700, easing: 'ease-out' });
}
addEventListener('modechange', () => { readPalette(); queue(); });
new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; queue(); }).observe(canvas);
document.fonts.ready.then(() => measure()); // the headline changes size when its font arrives
