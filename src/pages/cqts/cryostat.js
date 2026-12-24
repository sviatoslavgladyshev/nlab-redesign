// The quantum computer of the Quantum Labs section: a dilution refrigerator, which hangs from its warmest plate and is
// coldest at the bottom, where the chip is. The section is several screens tall and its picture stays in place, so
// scrolling moves the camera down the machine. Things move at their own speeds: the soft symbols
// far behind, the machine, and the words in front. The parts are made in a worker (cryostat-mesh.js); if a computer cannot
// keep up, the picture gets a little coarser instead of slower, and while nothing moves it is drawn half as often. With reduced motion, or without WebGL, the words simply follow one another.
//   cryostat(section)   elements inside: .q-stage, .q-canvas, .q-signs with symbols (data-depth: speed), .q-word with data-at
const { sin, cos, min, max, exp } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), ease = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
// a value that passes smoothly through [place, value] pairs
const along = (keys, p) => { let k = 0; while (k < keys.length - 2 && p > keys[k + 1][0]) k++; const [a, x] = keys[k], [b, y] = keys[k + 1]; return x + (y - x) * ease((p - a) / (b - a)); };

/* ---------- drawing: polished metal, lit by the lamps of a studio ---------- */
const VERT = `attribute vec3 p; attribute vec3 n; attribute float t; uniform mat3 turn; uniform vec4 eye; uniform vec3 lens; varying vec3 N; varying vec3 P; varying vec3 L; varying float T;
void main() { L = p; P = turn * (p - vec3(0.0, eye.x, 0.0)); N = turn * n; T = t; float d = eye.y - P.z; gl_Position = vec4(P.x * lens.x + eye.z * d, P.y * lens.y + eye.w * d, (d - 0.6) * 1.05 - 0.6, d); }`;
const FRAG = `precision highp float; varying vec3 N; varying vec3 P; varying vec3 L; varying float T; uniform vec4 eye; uniform float time; uniform float night; uniform vec2 fade;
float lamps(vec3 r) {
  float v = 0.20 + 0.42 * smoothstep(-0.9, 0.9, r.y);
  v += 0.95 * smoothstep(0.26, 0.05, abs(r.x + 0.62)) * smoothstep(-0.2, 0.5, r.z);
  v += 0.50 * smoothstep(0.16, 0.02, abs(r.x - 0.74)) * smoothstep(-0.3, 0.4, r.z);
  v += 0.60 * smoothstep(0.82, 0.98, r.y);
  return v - 0.16 * smoothstep(0.35, 0.0, abs(r.x + 0.1)) * smoothstep(0.2, 0.9, r.z);
}
float line(float d, float w) { return smoothstep(w, w * 0.35, abs(d)); }
void main() {
  vec3 e = normalize(vec3(0.0, 0.0, eye.y) - P), n = normalize(N);
  vec3 r = reflect(-e, n); float v = lamps(r), rim = pow(1.0 - max(dot(n, e), 0.0), 4.0);
  vec3 c;
  if (T < 0.5) c = mix(vec3(0.42, 0.20, 0.05), vec3(1.0, 0.80, 0.46), clamp(v, 0.0, 1.0)) * (0.35 + 0.80 * v);
  else if (T < 1.5) c = mix(vec3(0.34, 0.12, 0.06), vec3(1.0, 0.66, 0.48), clamp(v, 0.0, 1.0)) * (0.35 + 0.78 * v);
  else if (T < 2.5) c = mix(vec3(0.27, 0.25, 0.34), vec3(0.93, 0.92, 1.0), clamp(v, 0.0, 1.0)) * (0.40 + 0.70 * v);
  else if (T < 3.5) {
    c = vec3(0.12, 0.05, 0.22) * (0.6 + 0.8 * v);
    vec2 q = vec2(L.x, L.y + 1.62); float a = abs(fract(q.x * 7.0) - 0.5);
    c = mix(c, vec3(0.90, 0.68, 0.40) * (0.5 + 0.6 * v), line(a, 0.16) * step(0.32, abs(q.y)) * step(abs(q.x), 0.5));
  } else {
    vec2 q = vec2(L.x, L.y + 1.62) / 0.3, g = q * 2.0, id = floor(g), f = fract(g) - 0.5;
    c = mix(vec3(0.16, 0.05, 0.34), vec3(0.36, 0.17, 0.66), 0.5 + 0.5 * q.y) * (0.55 + 0.7 * v);
    float beat = 0.5 + 0.5 * sin(time * 1.7 + id.x * 1.9 + id.y * 2.7), inside = step(max(abs(q.x), abs(q.y)), 0.96);
    float wire = max(line(f.x, 0.035), line(f.y, 0.035));
    float cross_ = max(step(abs(f.x), 0.24) * step(abs(f.y), 0.075), step(abs(f.y), 0.24) * step(abs(f.x), 0.075));
    float pulse = smoothstep(0.30, 0.0, abs(fract(q.x * 0.5 + q.y * 0.5 - time * 0.22) - 0.5));
    c += inside * wire * mix(vec3(0.30, 0.20, 0.55), vec3(0.75, 0.55, 1.0), pulse) * 0.75;
    c = mix(c, mix(vec3(0.70, 0.52, 1.0), vec3(1.0, 0.95, 1.0), beat), cross_ * inside);
    c += inside * exp(-9.0 * dot(f, f)) * vec3(0.42, 0.24, 0.72) * beat * 0.8;
  }
  c += rim * mix(vec3(0.34, 0.28, 0.46), vec3(0.26, 0.16, 0.42), night);
  float far = smoothstep(0.3, -1.9, P.z); c = mix(c, mix(vec3(0.93, 0.90, 0.98), vec3(0.03, 0.02, 0.06), night), far * mix(0.38, 0.55, night));
  float a = smoothstep(fade.x, fade.y, gl_FragCoord.y); gl_FragColor = vec4(min(c, 1.0) * a, a); // it fades out before it reaches the bar
}`;

export function cryostat(section) {
  const stage = section.querySelector('.q-stage'), canvas = section.querySelector('.q-canvas');
  const words = [...section.querySelectorAll('.q-word')].map((el) => ({ el, at: +el.dataset.at, last: el.dataset.last != null }));
  const signs = [...section.querySelectorAll('[data-depth]')].map((el, k) => ({ el, k, depth: +el.dataset.depth }));
  const gl = !matchMedia('(prefers-reduced-motion: reduce)').matches && canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'high-performance' });
  if (!gl || !gl.getExtension('OES_element_index_uint')) { section.classList.add('is-plain'); return; }
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('Cryostat:', gl.getProgramInfoLog(program)); section.classList.add('is-plain'); return; }
  gl.useProgram(program); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
  const spot = Object.fromEntries(['turn', 'eye', 'lens', 'time', 'night', 'fade'].map((k) => [k, gl.getUniformLocation(program, k)]));

  let count = 0, width = 0, height = 0, place = null, shown = false, queued = false, last = 0, time = 0, drawn = 0;
  let sharp = min(devicePixelRatio || 1, innerWidth < 800 ? 1.75 : 1.5), slow = 0, steady = 0, best = 100; // points of the picture per point of the page
  const pointer = [0, 0], lean = [0, 0];
  const load = (m) => {
    count = m.i.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
    for (const [name, size, offset] of [['p', 3, 0], ['n', 3, 12], ['t', 1, 24]]) { const at = gl.getAttribLocation(program, name); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 28, offset); }
    queue();
  };
  const here = () => import('./cryostat-mesh.js').then((m) => load(m.build()));
  try {
    const worker = new Worker(new URL('./cryostat-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => load(e.data); worker.onerror = (e) => { e.preventDefault(); if (!count) here(); };
  } catch { here(); }
  const fit = () => {
    const w = stage.clientWidth, h = stage.clientHeight, x = Math.round(w * sharp), y = Math.round(h * sharp);
    if (!w || (canvas.width === x && canvas.height === y && h === height)) return;
    width = w; height = h; canvas.width = x; canvas.height = y;
    gl.viewport(0, 0, canvas.width, canvas.height); queue();
  };
  const goal = () => { const r = section.getBoundingClientRect(); return clamp(-r.top / max(1, r.height - height)); };

  function draw(p) {
    const narrow = width < 900;
    const y = along([[0, 0.62], [0.3, 1.95], [0.62, -0.35], [0.9, -1.5], [1, -1.5]], p), far = along([[0, 9.8], [0.3, 5.4], [0.62, 4.9], [0.9, 3.25], [1, 3.1]], p);
    const side = narrow ? 0 : along([[0, 0.42], [0.12, 0.42], [0.34, -0.42], [0.46, -0.42], [0.66, 0.42], [0.74, 0.42], [0.92, -0.42], [1, -0.42]], p);
    const spin = along([[0, -2.5], [0.9, 0], [1, 0.12]], p) + lean[0] * 0.14, pitch = along([[0, 0.12], [0.3, 0.2], [0.62, -0.1], [0.9, 0.03], [1, 0]], p) + lean[1] * 0.06;
    const [cy, sy, cx, sx] = [cos(spin), sin(spin), cos(pitch), sin(pitch)], f = 2.5, aspect = width / height;
    gl.uniformMatrix3fv(spot.turn, false, [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
    gl.uniform4f(spot.eye, y, far * (narrow ? 1.35 : 1), side, narrow ? 0.3 : 0);
    gl.uniform3f(spot.lens, f / aspect, f, 0);
    gl.uniform2f(spot.fade, canvas.height - 78 * sharp, canvas.height - 150 * sharp); gl.uniform1f(spot.time, time); gl.uniform1f(spot.night, document.documentElement.dataset.mode === 'dark' ? 1 : 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (count) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
    for (const l of words) {
      const off = l.last ? min(0, p - l.at) : p - l.at, show = 1 - ease((Math.abs(off) - 0.07) / 0.07);
      if (!show && l.gone) continue; // out of sight already
      l.gone = !show;
      l.el.style.opacity = show; l.el.style.visibility = show ? 'visible' : 'hidden';
      l.el.style.transform = `translate3d(0, ${(-off * height * 2.1).toFixed(1)}px, 0)`;
    }
    for (const { el, k, depth } of signs) el.style.transform = `translate3d(${(12 * sin(time * 0.3 + k * 2) - lean[0] * 26 * depth).toFixed(1)}px, ${(10 * cos(time * 0.24 + k) - p * height * 5.4 * depth).toFixed(1)}px, 0)`;
  }
  function frame(now) {
    queued = false;
    if (!shown || !section.offsetParent) return;
    const target = goal(), calm = place != null && Math.abs(target - place) < 2e-4 && lean.every((v, k) => Math.abs(pointer[k] - v) < 0.01);
    if (last) judge(now - last, calm);
    last = now;
    if (calm && now - drawn < 30) { queue(); return; } // only the chip glimmers now
    const dt = min(0.05, drawn ? (now - drawn) / 1000 : 0);
    drawn = now; time += dt;
    fit();
    place = place == null || Math.abs(target - place) > 0.5 ? target : place + (target - place) * (1 - exp(-dt * 9));
    lean.forEach((v, k) => { lean[k] = v + (pointer[k] - v) * (1 - exp(-dt * 4)); });
    if (width) draw(place);
    queue();
  }
  // several late frames in a short time: fewer points from now on. `best` is the rhythm of the screen (a laptop that saves its
  // battery shows only 30 pictures a second, and that is not our fault)
  function judge(gap, calm) {
    if (gap > 5) best = min(best, gap);
    if (calm || gap > 250) return; // standing still, or back from another tab
    if (gap > max(22, best * 1.4)) slow += 1; steady += 1;
    if (slow >= 8) { if (sharp > 0.7) sharp = max(0.7, sharp * 0.8); slow = steady = 0; } else if (steady >= 60) slow = steady = 0;
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  new IntersectionObserver(([e]) => { shown = e.isIntersecting; last = drawn = 0; if (shown) queue(); else place = null; }, { rootMargin: '200px' }).observe(section);
  new ResizeObserver(fit).observe(stage);
  stage.addEventListener('pointermove', (e) => { pointer[0] = (e.clientX / innerWidth - 0.5) * 2; pointer[1] = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
}
