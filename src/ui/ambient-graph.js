// A living background for section headers: a slow web of linked nodes that drifts, leans away from
// the pointer, and shows what the section is about.
//
//   const stop = ambientGraph(header, { mode: 'fields' | 'messages' | 'edits' | 'calm' });
//   stop();   // removes it again (pages that swap views in place)
//
//   fields   — nodes in the colours of the fields (library)
//   messages — now and then a message travels along a link and lands with a ripple (forum)
//   edits    — now and then a page is edited: its node flashes and shows a "+" (recent changes)
//   calm     — only the drift
//
// The canvas sits behind the header's content, fades out towards the text on the left, stops while
// it is off screen, and draws a single still frame with reduced motion.

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FIELD_LIGHT = ['#1d4f91', '#2a7a3b', '#a8253b', '#b7791f', '#6b3fa0', '#1f7a8c'];
const FIELD_DARK = ['#8ab4f8', '#81c995', '#f28b82', '#fdd663', '#c58af9', '#78d9ec'];

export function ambientGraph(host, { mode = 'calm' } = {}) {
  if (!host) return () => {};
  host.classList.add('band');
  const canvas = document.createElement('canvas');
  canvas.className = 'band-art';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);
  const ctx = canvas.getContext('2d');

  let W = 0, H = 0, raf = 0, visible = true, alive = true, last = 0, nextEvent = 600;
  let pal;
  const nodes = [], events = [];
  const ptr = { x: -1e4, y: -1e4, on: false };

  const readPalette = () => {
    const dark = document.documentElement.dataset.mode === 'dark';
    const css = getComputedStyle(document.documentElement);
    let primary = css.getPropertyValue('--primary').trim();
    if (!/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(primary)) primary = dark ? '#8ab4f8' : '#1d4f91';
    pal = { dark, primary, fields: dark ? FIELD_DARK : FIELD_LIGHT, line: dark ? '200,210,230' : '29,55,100', plus: dark ? '#81c995' : '#2a7a3b' };
    nodes.forEach(colour);
  };
  const colour = (n, i) => { n.c = mode === 'fields' ? pal.fields[(i ?? n.i) % pal.fields.length] : (n.i % 7 === 0 ? pal.fields[n.i % 6] : pal.primary); };

  const seed = () => {
    nodes.length = 0;
    const count = Math.round(Math.min(80, Math.max(26, (W * H) / 9000)));
    for (let i = 0; i < count; i++) {
      // denser towards the right, where there is no text
      const u = Math.random() ** 0.6;
      nodes.push({ i, x: W * (0.2 + 0.8 * u), y: Math.random() * H, vx: (Math.random() - 0.5) * 0.12, vy: (Math.random() - 0.5) * 0.12,
        r: 1.6 + Math.random() ** 3 * 3.6, glow: 0, ox: 0, oy: 0 });
    }
    nodes.forEach(colour);
  };

  const resize = () => {
    const r = host.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const nw = Math.round(r.width), nh = Math.round(r.height);
    if (nw === W && nh === H) return;
    const first = !W;
    W = nw; H = nh;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (first || !nodes.length) seed(); else nodes.forEach((n) => { n.x = Math.min(n.x, W); n.y = Math.min(n.y, H); });
    if (reduce) draw(0);
  };

  const LINK = () => Math.max(110, Math.min(170, W / 9));

  const fire = () => {
    if (mode === 'messages') {
      // pick a link and send a message along it
      for (let t = 0; t < 12; t++) {
        const a = nodes[(Math.random() * nodes.length) | 0], b = nodes[(Math.random() * nodes.length) | 0];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (a !== b && d < LINK() && a.x > W * 0.35) { events.push({ kind: 'msg', a, b, t: 0, dur: 900 + d * 4 }); return; }
      }
    } else if (mode === 'edits') {
      const n = nodes[(Math.random() * nodes.length) | 0];
      if (n.x > W * 0.3) events.push({ kind: 'edit', n, t: 0, dur: 1600 });
    } else if (mode === 'fields') {
      const n = nodes[(Math.random() * nodes.length) | 0];
      events.push({ kind: 'glow', n, t: 0, dur: 1800 });
    }
  };

  function step(dt) {
    const k = dt / 16.7;
    for (const n of nodes) {
      n.x += n.vx * k; n.y += n.vy * k;
      if (n.x < -20) n.x = W + 20; if (n.x > W + 20) n.x = -20;
      if (n.y < -20) n.y = H + 20; if (n.y > H + 20) n.y = -20;
      // lean away from the pointer; spring back when it leaves
      let tx = 0, ty = 0;
      if (ptr.on) {
        const dx = n.x - ptr.x, dy = n.y - ptr.y, d = Math.hypot(dx, dy);
        if (d < 140 && d > 0.1) { const f = (1 - d / 140) ** 2 * 26; tx = (dx / d) * f; ty = (dy / d) * f; }
      }
      n.ox += (tx - n.ox) * 0.08 * k; n.oy += (ty - n.oy) * 0.08 * k;
      n.glow = Math.max(0, n.glow - 0.012 * k);
    }
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      e.t += dt;
      if (e.kind === 'msg' && e.t >= e.dur && !e.landed) { e.landed = true; e.b.glow = 1; events.push({ kind: 'ring', n: e.b, t: 0, dur: 900 }); }
      if (e.kind === 'edit' || e.kind === 'glow') e.n.glow = Math.max(e.n.glow, Math.sin(Math.min(1, e.t / e.dur) * Math.PI));
      if (e.t >= e.dur) events.splice(i, 1);
    }
    nextEvent -= dt;
    if (nextEvent <= 0) { fire(); nextEvent = mode === 'messages' ? 520 + Math.random() * 700 : mode === 'edits' ? 900 + Math.random() * 1100 : 1200 + Math.random() * 1600; }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const L = LINK();
    const px = (n) => n.x + n.ox, py = (n) => n.y + n.oy;
    ctx.lineWidth = 1;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = px(a) - px(b), dy = py(a) - py(b);
        if (Math.abs(dx) > L || Math.abs(dy) > L) continue;
        const d = Math.hypot(dx, dy);
        if (d > L) continue;
        const al = (1 - d / L) * (pal.dark ? 0.22 : 0.16) + (a.glow + b.glow) * 0.12;
        ctx.strokeStyle = `rgba(${pal.line},${al.toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(px(a), py(a)); ctx.lineTo(px(b), py(b)); ctx.stroke();
      }
      // a few threads to the pointer
      if (ptr.on) {
        const d = Math.hypot(px(a) - ptr.x, py(a) - ptr.y);
        if (d < 150) { ctx.strokeStyle = `rgba(${pal.line},${((1 - d / 150) * 0.28).toFixed(3)})`; ctx.beginPath(); ctx.moveTo(px(a), py(a)); ctx.lineTo(ptr.x, ptr.y); ctx.stroke(); }
      }
    }
    for (const n of nodes) {
      const r = n.r * (1 + n.glow * 0.8);
      if (n.glow > 0.02) {
        const g = ctx.createRadialGradient(px(n), py(n), 0, px(n), py(n), r * 7);
        g.addColorStop(0, hexA(n.c, 0.35 * n.glow)); g.addColorStop(1, hexA(n.c, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px(n), py(n), r * 7, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = hexA(n.c, 0.55 + n.glow * 0.45);
      ctx.beginPath(); ctx.arc(px(n), py(n), r, 0, Math.PI * 2); ctx.fill();
    }
    for (const e of events) {
      if (e.kind === 'msg' && !e.landed) {
        const p = ease(Math.min(1, e.t / e.dur));
        const x = px(e.a) + (px(e.b) - px(e.a)) * p, y = py(e.a) + (py(e.b) - py(e.a)) * p;
        ctx.strokeStyle = hexA(pal.primary, 0.5); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(px(e.a), py(e.a)); ctx.lineTo(x, y); ctx.stroke(); ctx.lineWidth = 1;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 12);
        g.addColorStop(0, hexA(pal.primary, 0.9)); g.addColorStop(1, hexA(pal.primary, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
      } else if (e.kind === 'ring') {
        const p = e.t / e.dur;
        ctx.strokeStyle = hexA(pal.primary, 0.5 * (1 - p)); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(px(e.n), py(e.n), 4 + p * 26, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
      } else if (e.kind === 'edit') {
        const p = e.t / e.dur, a = Math.sin(Math.min(1, p) * Math.PI);
        ctx.strokeStyle = hexA(pal.plus, 0.55 * (1 - p)); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(px(e.n), py(e.n), 5 + p * 22, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
        ctx.fillStyle = hexA(pal.plus, a * 0.9);
        ctx.font = '600 13px Geist, "Inter Variable", system-ui, sans-serif';
        ctx.fillText('+', px(e.n) + 8, py(e.n) - 8 - p * 10);
      }
    }
  }

  const frame = (now) => {
    if (!alive) return;
    const dt = Math.min(48, last ? now - last : 16.7);
    last = now;
    step(dt); draw();
    raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
  };
  const start = () => { if (!raf && alive && !reduce) { last = 0; raf = requestAnimationFrame(frame); } };

  readPalette();
  resize();
  const ro = new ResizeObserver(resize); ro.observe(host);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }); io.observe(host);
  const onMove = (e) => { const r = host.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; ptr.on = true; };
  const onLeave = () => { ptr.on = false; };
  const onVis = () => { if (!document.hidden) start(); };
  const onMode = () => { readPalette(); if (reduce) draw(); };
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerleave', onLeave);
  document.addEventListener('visibilitychange', onVis);
  addEventListener('modechange', onMode);
  if (reduce) draw(); else start();

  return () => {
    alive = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
    host.removeEventListener('pointermove', onMove); host.removeEventListener('pointerleave', onLeave);
    document.removeEventListener('visibilitychange', onVis); removeEventListener('modechange', onMode);
    canvas.remove(); host.classList.remove('band');
  };
}

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
function hexA(hex, a) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${v[0]},${v[1]},${v[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
