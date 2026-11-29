// Featured article: a live Hopf fibration instead of a still picture.
// Points of the 2-sphere are taken on a few circles of latitude; above each sits a circle (its fibre)
// in the 3-sphere, which stereographic projection turns into a circle in space. Fibres over one
// latitude fill a torus; together they show the nested, pairwise linked circles the article describes.
// Colour follows longitude, as in the classic pictures. The figure turns slowly and leans towards
// the pointer; it pauses off screen, and stays still with reduced motion.

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// latitudes (z on S²) and how many fibres on each
const BANDS = [[-0.8, 18], [-0.4, 24], [0.1, 30]];
const SEG = 72; // points per fibre

function fibre(a, b, c) {
  // fibre over (a, b, c) ∈ S², as a circle in S³ ⊂ ℝ⁴, then stereographic projection to ℝ³
  const k = 1 / Math.sqrt(2 * (1 + c));
  const pts = [];
  for (let s = 0; s <= SEG; s++) {
    const t = (s / SEG) * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t);
    const x0 = k * (1 + c) * ct, x1 = k * (a * st - b * ct), x2 = k * (a * ct + b * st), x3 = k * (1 + c) * st;
    const d = 1 - x0;
    pts.push([x1 / d, x2 / d, x3 / d]);
  }
  return pts;
}

export function hopfFigure(figure) {
  if (!figure) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'hopf-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Animated Hopf fibration: linked circles filling nested tori');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  figure.append(canvas);
  figure.classList.add('is-live');
  figure.querySelector('img')?.remove(); // the still picture was only the fallback

  const fibres = [];
  BANDS.forEach(([z, n], bi) => {
    const r = Math.sqrt(1 - z * z);
    for (let i = 0; i < n; i++) {
      const phi = (i / n) * Math.PI * 2 + bi * 0.3;
      fibres.push({ pts: fibre(r * Math.cos(phi), r * Math.sin(phi), z), hue: (phi / (Math.PI * 2)) * 360, band: bi });
    }
  });
  // centre the figure on its centroid and scale it so most of it fits (a few big outer arcs may run off the edge)
  const all = fibres.flatMap((f) => f.pts);
  const mid = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length);
  for (const p of all) { p[0] -= mid[0]; p[1] -= mid[1]; p[2] -= mid[2]; }
  const radii = all.map((p) => Math.hypot(...p)).sort((x, y) => x - y);
  const norm = 1 / radii[Math.floor(radii.length * 0.985)];

  let W = 0, H = 0, raf = 0, visible = false, last = 0;
  let yaw = 0.6, pitch = 0.5, ty = 0, tp = 0, ly = 0, lp = 0;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = figure.clientWidth; H = figure.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  };

  function draw() {
    if (!W) return;
    ctx.clearRect(0, 0, W, H);
    const Y = yaw + ly, P = pitch + lp;
    const cy = Math.cos(Y), sy = Math.sin(Y), cp = Math.cos(P), sp = Math.sin(P);
    const S = Math.min(W, H) * 0.42, cx0 = W / 2, cy0 = H / 2, cam = 3.2;
    const proj = fibres.map((f) => {
      let zsum = 0;
      const out = f.pts.map(([x, y, z]) => {
        x *= norm; y *= norm; z *= norm;
        // turn about the vertical axis, then tilt
        const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
        const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
        const k = cam / (cam - z2);
        zsum += z2;
        return [cx0 + x1 * S * k, cy0 - y1 * S * k, z2];
      });
      return { f, out, depth: zsum / out.length };
    }).sort((p, q) => p.depth - q.depth);
    ctx.lineCap = 'round';
    for (const { f, out, depth } of proj) {
      const near = (depth + 1) / 2; // 0 far … 1 near
      const light = 52 + f.band * 6;
      ctx.strokeStyle = `hsla(${f.hue.toFixed(0)}, 85%, ${light}%, ${(0.35 + near * 0.6).toFixed(2)})`;
      ctx.lineWidth = 1.1 + near * 1.9;
      ctx.beginPath();
      out.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  }

  const frame = (now) => {
    const dt = Math.min(48, last ? now - last : 16);
    last = now;
    yaw += dt * 0.00018;
    ly += (ty - ly) * 0.05; lp += (tp - lp) * 0.05;
    draw();
    raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
  };
  const start = () => { if (!raf && !reduce && visible) { last = 0; raf = requestAnimationFrame(frame); } };

  const host = figure.closest('a') || figure;
  host.addEventListener('pointermove', (e) => {
    const r = figure.getBoundingClientRect();
    ty = ((e.clientX - r.left) / r.width - 0.5) * 0.6;
    tp = ((e.clientY - r.top) / r.height - 0.5) * 0.4;
  });
  host.addEventListener('pointerleave', () => { ty = 0; tp = 0; });
  new ResizeObserver(resize).observe(figure);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); }, { rootMargin: '100px' }).observe(figure);
  document.addEventListener('visibilitychange', start);
  resize();
}
