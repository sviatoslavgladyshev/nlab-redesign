// Home hero: a slowly turning 3D constellation of the nLab's most-linked concepts.
// Nodes are coloured by field, joined to their nearest neighbours, react to the pointer and
// open their page on click. Scrolling zooms the constellation in while the hero text lifts away.
import { pageUrl, displayTitle } from '../../core/nlab.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function heroField(hero) {
  const canvas = document.createElement('canvas');
  canvas.className = 'home-field';
  canvas.setAttribute('aria-hidden', 'true');
  hero.prepend(canvas);
  const ctx = canvas.getContext('2d');

  // The real knowledge graph: the most-linked concepts and the actual [[links]] between their pages
  let g;
  try { g = await (await fetch('snapshot/graph.json')).json(); } catch { return; }
  const maxIn = Math.max(...g.nodes.map((n) => n[1]));
  const nodes = g.nodes.map(([name, inb, f], i) => {
    const k = (i + 0.5) / g.nodes.length, phi = Math.acos(1 - 2 * k), th = Math.PI * (1 + Math.sqrt(5)) * i;
    return { name, label: displayTitle(name), w: Math.sqrt(inb / maxIn), f, x: Math.sin(phi) * Math.cos(th), y: Math.cos(phi), z: Math.sin(phi) * Math.sin(th), vx: 0, vy: 0, vz: 0 };
  });
  const edges = g.edges;
  const nbrs = nodes.map(() => new Set());
  edges.forEach(([a, b]) => { nbrs[a].add(b); nbrs[b].add(a); });
  // force layout in 3D: linked pages attract, all pages repel; heavily linked hubs drift to the centre
  for (let it = 0; it < 260; it++) {
    const cool = 1 - it / 260;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
        const d2 = dx * dx + dy * dy + dz * dz + 0.01, f = 0.012 / d2;
        a.vx += dx * f; a.vy += dy * f; a.vz += dz * f; b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f;
      }
    }
    for (const [i, j] of edges) {
      const a = nodes[i], b = nodes[j];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, f = 0.004;
      a.vx += dx * f; a.vy += dy * f; a.vz += dz * f; b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f;
    }
    for (const n of nodes) {
      n.vx -= n.x * 0.01; n.vy -= n.y * 0.01; n.vz -= n.z * 0.01;
      n.x += n.vx * cool; n.y += n.vy * cool; n.z += n.vz * cool; n.vx *= 0.6; n.vy *= 0.6; n.vz *= 0.6;
    }
  }
  // Spread evenly. A force layout leaves the cloud lopsided (more pages on one side), and with a slow
  // turn the empty side faces the reader for minutes. So: centre the cloud, then give every page one of
  // N evenly spaced directions (a Fibonacci sphere), the free one nearest to where the layout put it,
  // hubs choosing first; neighbourhoods survive, gaps don't. Radius by rank keeps hubs nearer the middle.
  const mean = ['x', 'y', 'z'].map((a) => nodes.reduce((s, n) => s + n[a], 0) / nodes.length);
  nodes.forEach((n) => { n.x -= mean[0]; n.y -= mean[1]; n.z -= mean[2]; });
  const N = nodes.length;
  const dirs = Array.from({ length: N }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), th = Math.PI * (3 - Math.sqrt(5)) * i;
    return { x: r * Math.cos(th), y, z: r * Math.sin(th), free: true };
  });
  // The big, labelled pages decide where the eye goes, so they get an evenly spread share of the
  // directions of their own (every (N/K)-th point of the spiral); everyone else takes what is left.
  const ranked = [...nodes].sort((a, b) => b.w - a.w);
  const K = Math.min(40, Math.ceil(N / 3));
  const hubDirs = new Set(Array.from({ length: K }, (_, k) => dirs[Math.min(N - 1, Math.round(((k + 0.5) * N) / K - 0.5))]));
  const place = (n, pool) => {
    const d = Math.hypot(n.x, n.y, n.z) || 1, ux = n.x / d, uy = n.y / d, uz = n.z / d;
    let best = null, bestDot = -2;
    for (const q of pool) if (q.free) { const dot = q.x * ux + q.y * uy + q.z * uz; if (dot > bestDot) { bestDot = dot; best = q; } }
    if (!best) { place(n, dirs); return; }
    best.free = false; n.x = best.x; n.y = best.y; n.z = best.z;
  };
  ranked.slice(0, K).forEach((n) => place(n, hubDirs));
  ranked.slice(K).forEach((n) => place(n, dirs));
  const byDist = nodes.map((n, i) => [n.w, i]).sort((p, q) => q[0] - p[0]); // hubs first = innermost
  byDist.forEach(([, i], k) => {
    const n = nodes[i], r = 0.42 + 0.58 * Math.cbrt((k + 1) / N);
    n.x *= r; n.y *= r; n.z *= r;
  });
  // the cloud stays a sphere in space (so the side nearest the reader is always the middle of the
  // screen); it is widened only when projected, to fill the hero
  const SX = 1.5, SY = 0.9;

  let W = 0, H = 0, rot = 0.3, tilt = -0.15, hover = -1, running = true, zoom = 1, intro = reduce ? 1 : 0;
  // hover is eased too: `focus` is the page being looked at, `mix` how far the rest has faded for it
  let focus = -1, mix = 0, last = 0;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, px: -1, py: -1 };
  let pal;
  const readPalette = () => {
    const dark = document.documentElement.dataset.mode === 'dark';
    pal = {
      dark,
      field: dark ? ['#8ab4f8', '#81c995', '#f28b82', '#fdd663', '#c58af9', '#78d9ec'] : ['#1d4f91', '#2a7a3b', '#a8253b', '#b7791f', '#6b3fa0', '#1f7a8c'],
      ink: dark ? '232,234,237' : '27,29,33',
      halo: dark ? '15,18,24' : '255,255,255',
    };
  };
  readPalette();
  addEventListener('modechange', readPalette);
  const colorOf = (n) => (n.f < 0 ? pal.field[5] : pal.field[n.f % 5]);

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = hero.clientWidth; H = hero.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  new ResizeObserver(resize).observe(hero);
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    ptr.px = e.clientX - r.left; ptr.py = e.clientY - r.top;
    ptr.tx = (ptr.px / W - 0.5) * 2; ptr.ty = (ptr.py / H - 0.5) * 2;
  });
  hero.addEventListener('pointerleave', () => { ptr.tx = 0; ptr.ty = 0; ptr.px = -1; hover = -1; });
  canvas.addEventListener('click', () => { if (hover >= 0) location.href = pageUrl(nodes[hover].name); });

  // keep labels away from the centred text block
  const textBox = () => {
    const r = hero.querySelector('.hero-center')?.getBoundingClientRect(), h = hero.getBoundingClientRect();
    return r ? { l: r.left - h.left - 20, r: r.right - h.left + 20, t: r.top - h.top - 10, b: r.bottom - h.top + 10 } : null;
  };

  function frame(now = performance.now()) {
    if (!running) return;
    // time-based, so the motion is the same on every screen; slow enough to read the labels
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
    last = now;
    if (!reduce) rot += dt * 0.026;            // one turn in about four minutes
    intro = Math.min(1, intro + dt / 2.4);      // fades in over ~2.4 s, without spinning
    const ease = intro * intro * (3 - 2 * intro);
    const k = 1 - Math.exp(-dt * 1.6);          // the pointer is followed gently
    ptr.x += (ptr.tx - ptr.x) * k; ptr.y += (ptr.ty - ptr.y) * k;
    const ry = rot + ptr.x * 0.16, rx = tilt + ptr.y * 0.1;
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    const f = Math.min(W * 0.68, H * 1.12) * zoom * (0.9 + 0.1 * ease), camD = 2.4;
    for (const n of nodes) {
      const x1 = n.x * cy - n.z * sy, z1 = n.x * sy + n.z * cy;
      const y2 = n.y * cx - z1 * sx, z2 = n.y * sx + z1 * cx;
      n.d = z2 + camD; n.s = f / n.d; n.sx = W / 2 + x1 * n.s * SX; n.sy = H / 2 + y2 * n.s * SY;
      n.depth = Math.max(0, Math.min(1, (camD + 1.1 - n.d) / 2.2));
    }
    ctx.clearRect(0, 0, W, H);
    const box = textBox();
    const navH = document.body.classList.contains('home') ? (document.querySelector('.nav')?.offsetHeight || 64) : 0;
    const inBox = (x, y) => box && x > box.l && x < box.r && y > box.t && y < box.b;

    // which page is under the pointer (a little hysteresis, so the focus doesn't flicker between neighbours)
    const order = [...nodes.keys()].sort((a, b) => nodes[b].d - nodes[a].d);
    hover = -1;
    if (ptr.px >= 0) {
      let best = 16;
      for (const q of order) { const n = nodes[q], dd = Math.hypot(n.sx - ptr.px, n.sy - ptr.py) - (q === focus ? 6 : 0); if (dd < best && n.depth > 0.35) { best = dd; hover = q; } }
    }
    if (hover >= 0) focus = hover;
    mix += ((hover >= 0 ? 1 : 0) - mix) * (1 - Math.exp(-dt * 6)); // ~0.4 s in and out
    if (mix < 0.01 && hover < 0) focus = -1;
    const related = (q) => focus >= 0 && (q === focus || nbrs[focus].has(q));

    // links: the focused page's links take its colour; all others fade back rather than vanish
    for (const [i, j] of edges) {
      const a = nodes[i], b = nodes[j], d = (a.depth + b.depth) / 2;
      const lit = focus >= 0 && (focus === i || focus === j);
      const fade = (inBox((a.sx + b.sx) / 2, (a.sy + b.sy) / 2) ? 0.2 : 1) * ease;
      // long chords across the hero are what made one side look heavy (the dense core of the graph
      // sends dozens of them); they fade with length, so the evenly spread dots carry the picture
      const len = Math.hypot(a.sx - b.sx, a.sy - b.sy) / Math.max(1, Math.min(W, H));
      const short = Math.max(0, 1 - len / 0.55) ** 1.6;
      const base = (0.012 + d * 0.06) * fade * short;
      if (lit) {
        ctx.strokeStyle = colorOf(nodes[focus]); ctx.globalAlpha = 0.15 + 0.6 * mix; ctx.lineWidth = 1 + 0.4 * mix;
      } else {
        ctx.strokeStyle = `rgba(${pal.ink}, ${(base * (1 - 0.75 * mix)).toFixed(4)})`; ctx.globalAlpha = 1; ctx.lineWidth = 1;
      }
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // labels: nearest first, never overlapping, never over the text block
    const placed = [];
    const labelOk = (x, y, w, h) => !placed.some((q) => x < q.x + q.w && x + w > q.x && y < q.y + q.h && y + h > q.y);
    const labelFor = new Map();
    [...order].reverse().forEach((q) => {
      const n = nodes[q], rel = related(q);
      if (!(n.depth > 0.62 || rel) || (inBox(n.sx, n.sy) && q !== focus) || n.sy < navH + 18) return;
      const size = Math.round(11.5 + n.depth * 3.5 + (q === focus ? 1.5 : 0));
      ctx.font = `${q === focus ? 600 : 400} ${size}px 'Source Serif 4 Variable', Georgia, serif`;
      const w = ctx.measureText(n.label).width, r = (2 + n.w * 4) * (0.55 + n.depth * 0.7);
      // near the right edge the label goes to the left of its dot, so it is never cut off
      const left = n.sx + r + 6 + w > W - 14;
      const rect = { x: left ? n.sx - r - 6 - w : n.sx + r + 6, y: n.sy - size + 4, w, h: size + 2 };
      if (q === focus || labelOk(rect.x - 4, rect.y - 3, rect.w + 8, rect.h + 6)) { placed.push(rect); labelFor.set(q, { size, x: rect.x }); }
    });
    // nodes, back to front
    for (const q of order) {
      const n = nodes[q], c = colorOf(n), r = (2 + n.w * 4) * (0.55 + n.depth * 0.7), lit = q === focus, rel = related(q);
      const dim = rel ? 1 : 1 - 0.7 * mix;
      ctx.globalAlpha = (0.2 + n.depth * 0.45) * (inBox(n.sx, n.sy) && !lit ? 0.3 : 1) * ease * dim * (lit ? 1 + 0.5 * mix : 1);
      if (n.depth > 0.5 || lit) {
        const g = ctx.createRadialGradient(n.sx, n.sy, 0, n.sx, n.sy, r * 3.2);
        g.addColorStop(0, `${c}24`); g.addColorStop(1, `${c}00`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.sx, n.sy, r * 3.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(n.sx, n.sy, r + (lit ? 1.5 * mix : 0), 0, Math.PI * 2); ctx.fill();
      if (labelFor.has(q)) {
        const { size, x: lx } = labelFor.get(q);
        ctx.font = `${lit ? 600 : 400} ${size}px 'Source Serif 4 Variable', Georgia, serif`;
        ctx.globalAlpha = (rel ? 1 : 1 - 0.8 * mix) * ease;
        ctx.fillStyle = lit ? c : `rgba(${pal.ink}, ${(0.32 + n.depth * 0.3).toFixed(3)})`;
        ctx.fillText(n.label, lx, n.sy + 4);
      }
      ctx.globalAlpha = 1;
    }
    canvas.style.cursor = hover >= 0 ? 'pointer' : '';
    if (!reduce) requestAnimationFrame(frame);
  }
  new IntersectionObserver(([e]) => { const was = running; running = e.isIntersecting; if (running && !was) requestAnimationFrame(frame); }).observe(hero);
  requestAnimationFrame(frame);

  // scroll: zoom into the constellation, lift the text
  const content = hero.querySelector('.hero-center');
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const p = Math.min(1, scrollY / Math.max(1, H));
      zoom = 1 + p * 0.55;
      if (!reduce && content) { content.style.transform = `translate3d(0, ${p * -60}px, 0)`; content.style.opacity = String(1 - p * 1.3); }
      if (reduce) frame();
    });
  }, { passive: true });
}
