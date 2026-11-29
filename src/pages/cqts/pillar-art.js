// CQTS research cards: live pictures instead of still ones.
//   braidArt — three unbroken strands braiding without end: crossings
//              alternate σ₁, σ₂⁻¹, and the over-strand really passes over (a gap is cut in the under one).
//   becArt   — a simulated Bose–Einstein condensate in false colour: two clouds overlap and interfere,
//              the fringes drift with the relative phase, and the cloud "breathes" (its lowest collective mode).
// Both stop off screen and show one still frame with reduced motion.

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function loop(el, canvas, draw) {
  let raf = 0, visible = false, t0 = 0, W = 0, H = 0;
  const ctx = canvas.getContext('2d');
  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = el.clientWidth; H = el.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(ctx, W, H, reduce ? 2.5 : (performance.now() - t0) / 1000);
  };
  const frame = (now) => {
    draw(ctx, W, H, (now - t0) / 1000);
    raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
  };
  const start = () => { if (!raf && visible && !reduce) raf = requestAnimationFrame(frame); };
  t0 = performance.now();
  new ResizeObserver(size).observe(el);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); }, { rootMargin: '120px' }).observe(el);
  document.addEventListener('visibilitychange', start);
}

/* ---------------- braid ---------------- */
// strands drawn in ink on the page (light), or light on dark: a line figure either way
const strandColours = () => (document.documentElement.dataset.mode === 'dark' ? ['#c9b6ec', '#e8e2f5', '#8fb0ff'] : ['#9b7fd1', '#57068c', '#3a5fc4']);
// σ₁ σ₂⁻¹ repeated: its permutation is a 3-cycle, so after 6 crossings every strand is back in place
const WORD = [[0, 1], [1, -1], [0, 1], [1, -1], [0, 1], [1, -1]];

export function braidArt(el) {
  if (!el) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'cq-live';
  canvas.setAttribute('aria-hidden', 'true');
  el.append(canvas);
  el.classList.add('is-live');

  loop(el, canvas, (ctx, W, H, t) => {
    ctx.clearRect(0, 0, W, H);
    const STRAND = strandColours();
    const L = Math.max(90, W / 3.4); // width of one crossing
    const slots = [0.24, 0.5, 0.76].map((k) => H * k);
    const lw = Math.max(5, H * 0.035);
    const shift = (t * 26) % (L * WORD.length); // the braid flows to the left
    // the visible crossings move with the shift: start one before the left edge, end one past the right
    const first = Math.floor(shift / L) - 1, last = first + Math.ceil(W / L) + 2;
    // which strand sits in which slot at crossing number k (k may be negative)
    const permAt = (k) => {
      const n = ((k % 6) + 6) % 6;
      const p = [0, 1, 2];
      for (let i = 0; i < n; i++) { const [s] = WORD[i]; [p[s], p[s + 1]] = [p[s + 1], p[s]]; }
      return p;
    };
    const ease = (u) => (1 - Math.cos(Math.PI * u)) / 2;
    ctx.lineCap = 'round';
    for (let k = first; k <= last; k++) {
      const x0 = k * L - shift;
      if (x0 > W + L || x0 + L < -L) continue;
      const [s, sign] = WORD[((k % 6) + 6) % 6];
      const p = permAt(k);
      const path = (slotFrom, slotTo, u0 = 0, u1 = 1) => {
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const u = u0 + (u1 - u0) * (i / 24), x = x0 + u * L, y = slots[slotFrom] + (slots[slotTo] - slots[slotFrom]) * ease(u);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
      };
      // the strand that stays put
      const still = 3 - s - (s + 1);
      path(still, still); ctx.strokeStyle = STRAND[p[still]]; ctx.lineWidth = lw; ctx.stroke();
      // σ (sign +1): the strand moving down passes over; σ⁻¹: the one moving up
      const down = [s, s + 1], up = [s + 1, s];
      const [under, over] = sign > 0 ? [up, down] : [down, up];
      path(under[0], under[1]); ctx.strokeStyle = STRAND[p[under[0]]]; ctx.lineWidth = lw; ctx.stroke();
      // the over-strand is drawn last, on top: every line stays unbroken from edge to edge
      path(over[0], over[1]); ctx.strokeStyle = STRAND[p[over[0]]]; ctx.lineWidth = lw; ctx.stroke();
    }
  });
}

/* ---------------- Bose–Einstein condensate ---------------- */
// false-colour map in the style of the classic absorption images: black, blue, cyan, green, yellow, red, white
const STOPS = [[0, 0, 0, 0], [0.12, 20, 10, 90], [0.28, 30, 80, 220], [0.42, 20, 200, 230], [0.56, 60, 220, 90], [0.7, 240, 230, 40], [0.84, 240, 70, 30], [1, 255, 240, 235]];
const LUT = (() => {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    let j = 0;
    while (j < STOPS.length - 2 && v > STOPS[j + 1][0]) j++;
    const [a, ...ca] = STOPS[j], [b, ...cb] = STOPS[j + 1], u = (v - a) / (b - a);
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = ca[c] + (cb[c] - ca[c]) * u;
  }
  return lut;
})();

export function becArt(el) {
  if (!el) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'cq-live';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Simulated false-colour image of two interfering Bose–Einstein condensates');
  el.append(canvas);
  el.classList.add('is-live');
  // the field is computed at low resolution and scaled up smoothly
  const off = document.createElement('canvas');
  const octx = off.getContext('2d');
  let img = null;

  loop(el, canvas, (ctx, W, H, t) => {
    const w = Math.max(80, Math.round(W / 4)), h = Math.max(50, Math.round(H / 4));
    if (off.width !== w || off.height !== h) { off.width = w; off.height = h; img = octx.createImageData(w, h); }
    const d = img.data;
    const breathe = 1 + 0.07 * Math.sin(t * 1.3);           // monopole "breathing"
    const quad = 0.05 * Math.sin(t * 0.9 + 1);              // quadrupole wobble
    const ax = 0.36 * breathe * (1 + quad), ay = 0.30 * breathe * (1 - quad);
    const sep = 0.13 + 0.015 * Math.sin(t * 0.5);           // the two clouds sit apart and overlap
    const k = 92 + 8 * Math.sin(t * 0.35);                  // fringe spacing follows the separation
    const phase = t * 1.6;                                   // relative phase drifts: the fringes travel
    const aspect = W / H;
    for (let j = 0; j < h; j++) {
      const y = (j / h - 0.5);
      for (let i = 0; i < w; i++) {
        const x = (i / w - 0.5) * aspect * 0.62;
        // two Thomas–Fermi-like clouds, amplitude sqrt(density), interfering
        const r1 = 1 - ((x + sep) / ax) ** 2 - (y / ay) ** 2, r2 = 1 - ((x - sep) / ax) ** 2 - (y / ay) ** 2;
        const a1 = r1 > 0 ? Math.sqrt(r1) : 0, a2 = r2 > 0 ? Math.sqrt(r2) : 0;
        let n = a1 * a1 + a2 * a2 + 2 * a1 * a2 * Math.cos(k * x + phase);
        // a thin thermal halo around the condensate
        n += 0.18 * Math.exp(-(x * x) / 0.09 - (y * y) / 0.06);
        const v = Math.max(0, Math.min(255, (n / 2.3) * 255)) | 0;
        const o = (j * w + i) * 4;
        d[o] = LUT[v * 3]; d[o + 1] = LUT[v * 3 + 1]; d[o + 2] = LUT[v * 3 + 2]; d[o + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, 0, 0, W, H);
  });
}
