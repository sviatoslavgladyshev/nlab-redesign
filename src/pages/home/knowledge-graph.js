// Home hero: a slowly turning 3D constellation of the nLab's most-linked concepts.
// Pages are beads coloured by field, joined by curved links along which small lights travel; the
// best-known ones in view are pills with their name. They react to the pointer and open on click. Scrolling zooms the constellation in while the hero text lifts away.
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
  let SX = 1.5, SY = 0.9; // set in resize(): wide on a desktop, tall on a phone
  // drawing all links makes a grey tangle: each page shows the three to its nearest linked pages
  // (all of a page's links appear when it is pointed at)
  const far = (i, j) => Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y, nodes[i].z - nodes[j].z);
  const seen = new Set();
  nodes.forEach((n, i) => { n.chip = 0; [...nbrs[i]].sort((a, b) => far(i, a) - far(i, b)).slice(0, 3).forEach((j) => seen.add(i < j ? `${i},${j}` : `${j},${i}`)); });
  const threads = [...seen].map((k) => k.split(',').map(Number));
  const pulses = Array.from({ length: 9 }, (_, i) => ({ t: -i * 0.4, v: 0.35, e: threads[(i * 17) % threads.length] }));

  let W = 0, H = 0, rot = 0.3, tilt = -0.15, hover = -1, running = true, zoom = 1, intro = reduce ? 1 : 0;
  // hover is eased too: `focus` is the page being looked at, `mix` how far the rest has faded for it
  let focus = -1, mix = 0, last = 0;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, px: -1, py: -1 };
  let pal;
  const readPalette = () => {
    const dark = document.documentElement.dataset.mode === 'dark';
    pal = {
      dark,
      field: dark ? ['#8ab4f8', '#81c995', '#f28b82', '#fdd663', '#c58af9', '#78d9ec'] : ['#2563eb', '#0d9f8c', '#e2557b', '#e59a2f', '#7c5cfc', '#2f9fd8'],
      ink: dark ? '232,234,237' : '27,29,33',
      chip: dark ? '#17191e' : '#ffffff',
      shadow: dark ? '0,0,0' : '38,56,120',
    };
  };
  readPalette();
  addEventListener('modechange', readPalette);
  const colorOf = (n) => (n.f < 0 ? pal.field[5] : pal.field[n.f % 5]);

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = hero.clientWidth; H = hero.clientHeight;
    [SX, SY] = W < H ? [1.15, 0.62 * (H / W)] : [1.5, 0.9];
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
    const t = hero.querySelector('.title')?.getBoundingClientRect(), s = hero.querySelector('.big-search')?.getBoundingClientRect(), h = hero.getBoundingClientRect();
    return t && s ? { l: Math.min(t.left, s.left) - h.left - 12, r: Math.max(t.right, s.right) - h.left + 12, t: t.top - h.top - 14, b: s.bottom - h.top + 26 } : null;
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

    // which page is under the pointer (a little hysteresis, so the focus doesn't flicker between neighbours)
    const order = [...nodes.keys()].sort((a, b) => nodes[b].d - nodes[a].d);
    hover = -1;
    if (ptr.px >= 0) {
      let best = 16;
      for (const q of order) { const n = nodes[q], on = n.chip > 0.5 && n.box && Math.abs(ptr.px - n.sx) < n.box.w / 2 && Math.abs(ptr.py - n.sy) < n.box.h / 2, dd = on ? -10 : Math.hypot(n.sx - ptr.px, n.sy - ptr.py) - (q === focus ? 6 : 0); if (dd < best && n.depth > 0.35) { best = dd; hover = q; } }
    }
    if (hover >= 0) focus = hover;
    mix += ((hover >= 0 ? 1 : 0) - mix) * (1 - Math.exp(-dt * 6)); // ~0.4 s in and out
    if (mix < 0.01 && hover < 0) focus = -1;
    const related = (q) => focus >= 0 && (q === focus || nbrs[focus].has(q));

    // how visible things are near the headline: 0 behind it, easing to 1 a little way outside
    const clear = (x, y) => {
      if (!box) return 1;
      const t = Math.min(1, Math.hypot(Math.max(box.l - x, 0, x - box.r), Math.max(box.t - y, 0, y - box.b)) / 90);
      return 0.1 + 0.9 * t * t * (3 - 2 * t);
    };
    for (const n of nodes) n.vis = clear(n.sx, n.sy) * ease;

    // links: thin arcs that bow outwards and run from one field's colour to the other's
    const arc = (a, b) => { const mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2; return [mx + (mx - W / 2) * 0.16, my + (my - H / 2) * 0.16]; };
    const link = (i, j, alpha, width) => {
      const a = nodes[i], b = nodes[j], [qx, qy] = arc(a, b);
      const g = ctx.createLinearGradient(a.sx, a.sy, b.sx, b.sy);
      g.addColorStop(0, colorOf(a)); g.addColorStop(1, colorOf(b));
      ctx.strokeStyle = g; ctx.globalAlpha = alpha; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.quadraticCurveTo(qx, qy, b.sx, b.sy); ctx.stroke();
    };
    for (const [i, j] of threads) {
      const a = nodes[i], b = nodes[j], d = (a.depth + b.depth) / 2;
      link(i, j, (0.07 + 0.42 * d * d) * Math.min(a.vis, b.vis) * (1 - 0.8 * mix), 0.7 + 0.5 * d);
    }
    if (focus >= 0) for (const q of nbrs[focus]) link(focus, q, 0.5 * mix * (0.35 + 0.65 * nodes[q].depth) * Math.max(0.35, nodes[q].vis), 1.2);

    // small lights travel along the links
    if (!reduce) for (const p of pulses) {
      p.t += dt * p.v;
      if (p.t > 1) { p.t = -Math.random() * 1.5; p.e = threads[Math.floor(Math.random() * threads.length)]; p.v = 0.28 + Math.random() * 0.2; }
      if (p.t < 0) continue;
      const a = nodes[p.e[0]], b = nodes[p.e[1]], [qx, qy] = arc(a, b), c = colorOf(b), show = Math.sin(Math.PI * p.t) * Math.min(a.vis, b.vis) * (0.3 + 0.7 * (a.depth + b.depth) / 2) * (1 - mix);
      for (let s = 0; s < 16; s++) {
        const t = Math.max(0, p.t - s * 0.006), u = 1 - t;
        ctx.globalAlpha = show * (1 - s / 16) ** 2 * 0.8; ctx.fillStyle = c; ctx.beginPath();
        ctx.arc(u * u * a.sx + 2 * u * t * qx + t * t * b.sx, u * u * a.sy + 2 * u * t * qy + t * t * b.sy, 1.9 - s * 0.08, 0, Math.PI * 2); ctx.fill();
      }
    }

    // the best-known pages become pills: the ones already shown keep their place, so nothing flickers
    const placed = [], most = W < 760 ? 7 : 16;
    const pill = (n, size) => { ctx.font = `500 ${size}px Geist, 'Inter Variable', sans-serif`; const w = ctx.measureText(n.label).width + size * 2.35, h = size * 2.1; return { x: n.sx - w / 2, y: n.sy - h / 2, w, h, size }; };
    const fits = (r) => r.x > 14 && r.x + r.w < W - 14 && r.y > navH + 8 && r.y + r.h < H - 16
      && !(box && r.x < box.r && r.x + r.w > box.l && r.y < box.b && r.y + r.h > box.t)
      && !placed.some((o) => r.x < o.x + o.w + 22 && r.x + r.w + 22 > o.x && r.y < o.y + o.h + 18 && r.y + r.h + 18 > o.y);
    for (const n of nodes) { n.want = false; n.box = pill(n, 11.5 + n.depth * 2); }
    if (focus >= 0 && mix > 0.05) { nodes[focus].want = true; placed.push(nodes[focus].box); }
    for (const n of [...ranked.slice(0, 60)].sort((a, b) => (b.chip > 0.4) - (a.chip > 0.4) || b.w - a.w)) {
      if (n.want || placed.length >= most || n.depth < (n.chip > 0.4 ? 0.3 : 0.4) || !fits(n.box)) continue;
      n.want = true; placed.push(n.box);
    }

    // pages, back to front: small beads, sharper and larger the nearer they are
    for (const q of order) {
      const n = nodes[q], c = colorOf(n), lit = q === focus, rel = related(q);
      n.chip += ((n.want ? 1 : 0) - n.chip) * (1 - Math.exp(-dt * 4));
      const strength = (rel ? 1 : 1 - 0.75 * mix) * (lit ? Math.max(n.vis, mix) : n.vis), r = (1.4 + n.w * 2.6) * (0.5 + n.depth * 0.8);
      ctx.globalAlpha = (0.16 + 0.74 * n.depth) * strength * (1 - n.chip);
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(n.sx, n.sy, r, 0, Math.PI * 2); ctx.fill();
      if (n.chip < 0.02) continue;
      const { x, y, w, h, size } = n.box;
      ctx.globalAlpha = n.chip * ease * (rel ? 1 : 1 - 0.6 * mix) * (lit ? 1 : 0.6 + 0.4 * n.depth);
      ctx.shadowColor = `rgba(${pal.shadow}, ${lit ? 0.22 : 0.1})`; ctx.shadowBlur = lit ? 26 : 16; ctx.shadowOffsetY = lit ? 8 : 5;
      ctx.fillStyle = pal.chip; ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = lit ? c : `rgba(${pal.ink}, .09)`; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x + size * 0.95, n.sy, size * 0.25, 0, Math.PI * 2); ctx.fill();
      ctx.font = `500 ${size}px Geist, 'Inter Variable', sans-serif`; ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(${pal.ink}, .82)`; ctx.fillText(n.label, x + size * 1.5, n.sy + 0.5);
    }
    ctx.globalAlpha = 1;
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
