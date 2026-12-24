// The quantum computer of the Quantum Labs section: a dilution refrigerator, which hangs from its warmest plate and is
// coldest at the bottom, where the chip is. The section is several screens tall and its picture stays in place, so
// scrolling moves the camera down the machine. Things move at their own speeds: the soft symbols
// far behind, the machine, and the words in front. With reduced motion, or without WebGL, the words simply follow one another.
//   cryostat(section)   elements inside: .q-stage, .q-canvas, .q-signs with symbols (data-depth: speed), .q-word with data-at
import { Mesh, add, sub, cross, unit } from '../../ui/field-art.js';

const { PI, sin, cos, min, max, exp, hypot } = Math, TAU = 2 * PI;
const GOLD = 0, COPPER = 1, STEEL = 2, BOARD = 3, CHIP = 4;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), ease = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
// a value that passes smoothly through [place, value] pairs
const along = (keys, p) => { let k = 0; while (k < keys.length - 2 && p > keys[k + 1][0]) k++; const [a, x] = keys[k], [b, y] = keys[k + 1]; return x + (y - x) * ease((p - a) / (b - a)); };

/* ---------- the machine ---------- */
const PLATES = [[3, 1.72], [1.95, 1.52], [1.05, 1.3], [0.25, 1.14], [-0.62, 1.02]]; // height, radius
function build() {
  const m = new Mesh();
  const lathe = (x, z, profile, mat, k = 72) => { // a turned part: [radius, height] from top to bottom
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], l = hypot(r1 - r0, y1 - y0) || 1, nr = (y0 - y1) / l, ny = (r1 - r0) / l;
      m.grid(1, k, (u, w) => { const c = cos(TAU * w), s = sin(TAU * w), r = r0 + (r1 - r0) * u; return [[x + r * c, y0 + (y1 - y0) * u, z + r * s], [nr * c, ny, nr * s], mat]; });
    }
  };
  const post = (x, z, y0, y1, r, mat, k = 16) => lathe(x, z, [[0, y0], [r, y0], [r, y1], [0, y1]], mat, k);
  const tube = (at, r, mat, steps = 30, k = 8) => m.grid(steps, k, (u, w) => {
    const c = at(u), d = unit(sub(at(u + 2e-3), at(u - 2e-3))), x = unit(cross(d, [0.31, 0.2, 0.93])), y = cross(d, x);
    const n = add([x[0] * cos(TAU * w), x[1] * cos(TAU * w), x[2] * cos(TAU * w)], y, sin(TAU * w));
    return [add(c, n, r), n, mat];
  });

  PLATES.forEach(([y, R], i) => {
    lathe(0, 0, [[0, y + 0.05], [R - 0.02, y + 0.05], [R, y + 0.03], [R, y - 0.03], [R - 0.02, y - 0.05], [0, y - 0.05]], GOLD, 120);
    for (let k = 0; k < 24; k++) { const a = TAU * (k + 0.5) / 24, r = R - 0.09; post(r * cos(a), r * sin(a), y + 0.075, y - 0.075, 0.028, STEEL, 10); }
    if (i === PLATES.length - 1) return;
    const [below, R2] = PLATES[i + 1], top = y - 0.05, end = below + 0.05;
    // the rods that carry the next plate
    for (let k = 0; k < 6; k++) { const a = TAU * k / 6 + (k % 2 ? 0.16 : -0.16) + 0.52, r = R2 - 0.2; post(r * cos(a), r * sin(a), top, end, 0.032, k % 2 ? GOLD : STEEL, 14); }
    // the microwave lines: straight, then a loop that lets the metal shrink, then an attenuator on the plate
    for (let k = 0; k < 26; k++) {
      const a = TAU * k / 26 + 0.06, row = k % 2, r = R2 - 0.36 - 0.13 * row, bend = 0.1 + 0.035 * row, x = cos(a), z = sin(a), h = top - end;
      tube((u) => { const s = clamp((u - 0.28) / 0.44), q = r + bend * sin(PI * s) ** 2 * sin(TAU * s); return [q * x, top - h * u + 0.05 * sin(TAU * s) * sin(PI * s), q * z]; }, 0.0155, row ? COPPER : STEEL);
      post(r * x, r * z, end + 0.17, end, 0.034, row ? GOLD : COPPER, 10);
      post(r * x, r * z, top, top - 0.07, 0.03, GOLD, 10);
    }
  });
  // the middle: the pulse tube, the still, the exchangers and the mixing chamber
  post(-0.36, -0.1, 2.95, 2, 0.17, STEEL, 40); post(0.3, 0.2, 2.95, 2, 0.12, STEEL, 40);
  lathe(-0.36, -0.1, [[0, 1.9], [0.25, 1.9], [0.27, 1.88], [0.27, 1.64], [0.25, 1.62], [0, 1.62]], COPPER, 48);
  lathe(0.22, 0.12, [[0, 1.45], [0.32, 1.45], [0.35, 1.42], [0.35, 1.13], [0.32, 1.1], [0, 1.1]], GOLD, 56);
  tube((u) => { const a = TAU * 7 * u, r = 0.34; return [r * cos(a), 0.93 - 0.56 * u, r * sin(a)]; }, 0.034, STEEL, 260, 10);
  [0, 1, 2, 3].forEach((k) => lathe(0, 0, [[0, 0.1 - k * 0.14], [0.3, 0.1 - k * 0.14], [0.32, 0.08 - k * 0.14], [0.32, 0.02 - k * 0.14], [0.3, -k * 0.14], [0, -k * 0.14]], k % 2 ? COPPER : GOLD, 56));
  // under the coldest plate: a frame with the board that carries the chip
  const low = -0.67, foot = -2.5;
  for (const s of [-1, 1]) { post(0.72 * s, -0.12, low, foot, 0.045, GOLD, 20); post(0.72 * s, 0.12, low, foot, 0.045, GOLD, 20); }
  lathe(0, 0, [[0, foot + 0.04], [0.92, foot + 0.04], [0.94, foot + 0.02], [0.94, foot - 0.02], [0.92, foot - 0.04], [0, foot - 0.04]], GOLD, 96);
  const slab = (x, y, z, w, h, d, mat) => {
    for (const [n, u, v, a, b, c] of [[[0, 0, 1], [1, 0, 0], [0, 1, 0], w, h, d], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], w, h, d], [[1, 0, 0], [0, 0, -1], [0, 1, 0], d, h, w], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], d, h, w], [[0, 1, 0], [1, 0, 0], [0, 0, -1], w, d, h], [[0, -1, 0], [1, 0, 0], [0, 0, 1], w, d, h]]) {
      const o = add([x, y, z], n, c);
      m.face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => add(add(o, u, a * s), v, b * t)), n, mat);
    }
  };
  const Y = -1.62;
  slab(0, Y, 0, 0.67, 0.67, 0.035, GOLD); slab(0, Y, 0.05, 0.56, 0.56, 0.02, BOARD); slab(0, Y, 0.08, 0.3, 0.3, 0.014, CHIP);
  for (let k = 0; k < 8; k++) {
    const t = (k - 3.5) / 3.5, x = 0.46 * t, sway = 0.1 * (k % 2 ? 1 : -1);
    post(x, 0.12, Y + 0.56, Y + 0.44, 0.032, GOLD, 12);
    tube((u) => [x + sway * sin(PI * u) ** 2 * sin(TAU * u), low + (Y + 0.56 - low) * u, 0.12 + 0.2 * sin(PI * u) ** 2], 0.015, k % 2 ? COPPER : STEEL);
    post(x, 0.09, Y - 0.44, Y - 0.56, 0.032, GOLD, 12);
  }
  return m;
}

/* ---------- drawing: polished metal, lit by the lamps of a studio ---------- */
const VERT = `attribute vec3 p; attribute vec3 n; attribute float t; uniform mat3 turn; uniform vec4 eye; uniform vec3 lens; varying vec3 N; varying vec3 P; varying vec3 L; varying float T;
void main() { L = p; P = turn * (p - vec3(0.0, eye.x, 0.0)); N = turn * n; T = t; float d = eye.y - P.z; gl_Position = vec4(P.x * lens.x + eye.z * d, P.y * lens.y + eye.w * d, (d - 0.6) * 1.05 - 0.6, d); }`;
const FRAG = `precision highp float; varying vec3 N; varying vec3 P; varying vec3 L; varying float T; uniform vec4 eye; uniform float time; uniform float night;
float lamps(vec3 r) {
  float v = 0.20 + 0.42 * smoothstep(-0.9, 0.9, r.y);
  v += 0.95 * smoothstep(0.26, 0.05, abs(r.x + 0.62)) * smoothstep(-0.2, 0.5, r.z);
  v += 0.50 * smoothstep(0.16, 0.02, abs(r.x - 0.74)) * smoothstep(-0.3, 0.4, r.z);
  v += 0.60 * smoothstep(0.82, 0.98, r.y);
  return v - 0.16 * smoothstep(0.35, 0.0, abs(r.x + 0.1)) * smoothstep(0.2, 0.9, r.z);
}
float line(float d, float w) { return smoothstep(w, w * 0.35, abs(d)); }
void main() {
  vec3 e = normalize(vec3(0.0, 0.0, eye.y) - P), n = normalize(N); if (dot(n, e) < 0.0) n = -n;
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
  gl_FragColor = vec4(c, 1.0);
}`;

export function cryostat(section) {
  const stage = section.querySelector('.q-stage'), canvas = section.querySelector('.q-canvas');
  const words = [...section.querySelectorAll('.q-word')].map((el) => ({ el, at: +el.dataset.at, last: el.dataset.last != null }));
  const signs = [...section.querySelectorAll('[data-depth]')].map((el, k) => ({ el, k, depth: +el.dataset.depth }));
  const gl = !matchMedia('(prefers-reduced-motion: reduce)').matches && canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!gl || !gl.getExtension('OES_element_index_uint')) { section.classList.add('is-plain'); return; }
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('Cryostat:', gl.getProgramInfoLog(program)); section.classList.add('is-plain'); return; }
  gl.useProgram(program); gl.enable(gl.DEPTH_TEST);
  const spot = Object.fromEntries(['turn', 'eye', 'lens', 'time', 'night'].map((k) => [k, gl.getUniformLocation(program, k)]));

  let count = 0, width = 0, height = 0, place = null, shown = false, queued = false, last = 0, time = 0;
  const pointer = [0, 0], lean = [0, 0];
  const load = () => {
    const m = build();
    count = m.i.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW);
    for (const [name, size, offset] of [['p', 3, 0], ['n', 3, 12], ['t', 1, 24]]) { const at = gl.getAttribLocation(program, name); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 28, offset); }
  };
  const fit = () => {
    const w = stage.clientWidth, h = stage.clientHeight, k = min(devicePixelRatio || 1, 1.75);
    if (!w || (w === width && h === height)) return;
    width = w; height = h; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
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
    gl.uniform1f(spot.time, time); gl.uniform1f(spot.night, document.documentElement.dataset.mode === 'dark' ? 1 : 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
    for (const l of words) {
      const off = l.last ? min(0, p - l.at) : p - l.at, show = 1 - ease((Math.abs(off) - 0.07) / 0.07);
      l.el.style.opacity = show; l.el.style.visibility = show ? 'visible' : 'hidden';
      l.el.style.transform = `translate3d(0, ${(-off * height * 2.1).toFixed(1)}px, 0)`;
    }
    for (const { el, k, depth } of signs) el.style.transform = `translate3d(${(12 * sin(time * 0.3 + k * 2) - lean[0] * 26 * depth).toFixed(1)}px, ${(10 * cos(time * 0.24 + k) - p * height * 5.4 * depth).toFixed(1)}px, 0)`;
  }
  function frame(now) {
    queued = false;
    if (!shown || !section.offsetParent) return;
    const dt = min(0.05, last ? (now - last) / 1000 : 0), target = goal();
    last = now; time += dt;
    fit();
    place = place == null || Math.abs(target - place) > 0.5 ? target : place + (target - place) * (1 - exp(-dt * 9));
    lean.forEach((v, k) => { lean[k] = v + (pointer[k] - v) * (1 - exp(-dt * 4)); });
    if (!count) load();
    draw(place);
    queue();
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  new IntersectionObserver(([e]) => { shown = e.isIntersecting; last = 0; if (shown) queue(); else place = null; }, { rootMargin: '200px' }).observe(section);
  new ResizeObserver(fit).observe(stage);
  stage.addEventListener('pointermove', (e) => { pointer[0] = (e.clientX / innerWidth - 0.5) * 2; pointer[1] = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
}
