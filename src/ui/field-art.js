// Small 3D models, lit and slowly turning: one for each field on the home page, and one for the theory group of CQTS.
//   category theory: a commuting tetrahedron, four objects and the arrows between them
//   homotopy & topology: the trefoil knot
//   physics: a d-orbital of the hydrogen atom, passing from one shape to another
//   logic: the Boolean algebra of four statements, a four-dimensional cube turning in 4D
//   geometry: the catenoid bending into the helicoid, without stretching anywhere
//   CQTS theory: a braid of three strands
//   algebra: the permutohedron, whose 24 corners are the permutations of four things
// One WebGL context draws them all, one after another, and each is copied to its own canvas. They run only while on
// screen; with reduced motion each is drawn once. Without WebGL the fields are plain names.
import { Mesh, add, sub, cross, unit } from './mesh.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { PI, sin, cos, hypot, abs } = Math, TAU = 2 * PI;

/* ---------- the six models; each is built once; those with a `kind` move, and the graphics chip works out how ---------- */
const MODELS = {
  braid: { tilt: 0.16, build() {
    const m = new Mesh();
    for (let s = 0; s < 3; s++) {
      const at = (u) => { const a = TAU * (1.5 * u + s / 3); return [0.62 * sin(a), 2.5 * (u - 0.5), 0.3 * sin(2 * a)]; };
      m.grid(150, 24, (u, w) => {
        const c = at(u), d = unit(sub(at(u + 1e-3), at(u - 1e-3))), x = unit(cross(d, [0, 0, 1])), y = cross(d, x);
        const n = add([x[0] * cos(TAU * w), x[1] * cos(TAU * w), x[2] * cos(TAU * w)], y, sin(TAU * w));
        return [add(c, n, 0.155), n, s / 2];
      });
      m.ball(at(0), 0.155, s / 2, 16).ball(at(1), 0.155, s / 2, 16);
    }
    return m;
  } },
  0: { tilt: 0.32, build() {
    const m = new Mesh(), q = [[0, 1.12, 0], ...[0, 1, 2].map((k) => [1.06 * cos(TAU * k / 3 + 0.5), -0.5, 1.06 * sin(TAU * k / 3 + 0.5)])];
    q.forEach((p, k) => m.ball(p, 0.17, k / 3, 18));
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const d = unit(sub(q[j], q[i])), a = add(q[i], d, 0.27), b = add(q[j], d, -0.27), neck = add(b, d, -0.24);
      m.rod(a, neck, 0.036, 0.036, 0.45).rod(neck, b, 0.105, 0.002, 0.45, 20).disc(neck, [-d[0], -d[1], -d[2]], 0.105, 0.45).ball(a, 0.036, 0.45, 6);
    }
    return m;
  } },
  2: { tilt: 0.5, build() {
    const at = (t) => [(sin(t) + 2 * sin(2 * t)) * 0.39, (cos(t) - 2 * cos(2 * t)) * 0.39, -sin(3 * t) * 0.42];
    return new Mesh().grid(220, 28, (u, w) => {
      const t = TAU * u, c = at(t), d = unit(sub(at(t + 1e-3), at(t - 1e-3))), x = unit(cross(d, [0, 0, 1])), y = cross(d, x);
      const n = add([x[0] * cos(TAU * w), x[1] * cos(TAU * w), x[2] * cos(TAU * w)], y, sin(TAU * w));
      return [add(c, n, 0.235), n, 0.5 + 0.5 * sin(t)];
    });
  } },
  9: { kind: 1, tilt: 0.42, build: () => new Mesh().grid(72, 96, (u, w) => [[u, w, 0], [0, 0, 1], 0]) },
  // a corner or an edge names its corners (p.x, p.y) and how far along it is (p.z); the shader knows where they are now
  6: { kind: 2, tilt: 0.38, build() {
    const m = new Mesh();
    for (let k = 0; k < 16; k++) {
      m.grid(10, 20, (u, w) => [[k, k, -1], [sin(PI * u) * cos(TAU * w), cos(PI * u), sin(PI * u) * sin(TAU * w)], 0]);
      for (const b of [1, 2, 4, 8]) if (!(k & b)) m.grid(1, 10, (u, w) => [[k, k | b, u], [cos(TAU * w), sin(TAU * w), 0], 0]);
    }
    return m;
  }, corners(time) {
    const a = time * 0.3, out = new Float32Array(64);
    for (let k = 0; k < 16; k++) {
      const [x, y, z, w] = [1, 2, 4, 8].map((b) => (k & b ? 1 : -1)), X = x * cos(a) - w * sin(a), W = x * sin(a) + w * cos(a), p = 1.32 / (3.1 - W);
      out.set([X * p, y * p, z * p, (W + 1.42) / 2.84], k * 4);
    }
    return out;
  } },
  3: { kind: 3, tilt: 0.34, build: () => new Mesh().grid(26, 120, (u, w) => [[u, w, 0], [0, 0, 1], u]) },
  1: { tilt: 0.45, build() {
    const m = new Mesh(), k = 0.52, q = [], signs = [-1, 1];
    for (const z of [0, 1, 2]) for (const flip of [0, 1]) for (const s of signs) for (const t of signs) { const p = [0, 0, 0]; p[(z + 1 + flip) % 3] = s; p[(z + 2 - flip) % 3] = 2 * t; q.push(p); }
    const planes = [...[0, 1, 2].flatMap((c) => signs.map((s) => [[0, 1, 2].map((j) => (j === c ? s : 0)), 2, 1])), ...signs.flatMap((x) => signs.flatMap((y) => signs.map((z) => [[x, y, z], 3, 0.12])))];
    for (const [d, h, tone] of planes) {
      const n = unit(d), on = q.filter((p) => abs(p[0] * d[0] + p[1] * d[1] + p[2] * d[2] - h) < 1e-6), mid = on.reduce((s, p) => add(s, p, 1 / on.length), [0, 0, 0]);
      const x = unit(sub(on[0], mid)), y = cross(n, x), angle = (p) => { const e = sub(p, mid); return Math.atan2(e[0] * y[0] + e[1] * y[1] + e[2] * y[2], e[0] * x[0] + e[1] * x[1] + e[2] * x[2]); };
      m.face(on.sort((p, r) => angle(p) - angle(r)).map((p) => p.map((c) => c * k)), n, tone);
    }
    q.forEach((p, i) => { m.ball(p.map((c) => c * k), 0.042, 0.5, 8); q.forEach((r, j) => { if (j > i && abs(hypot(...sub(p, r)) - Math.SQRT2) < 1e-6) m.rod(p.map((c) => c * k), r.map((c) => c * k), 0.026, 0.026, 0.5, 10); }); });
    return m;
  } },
};

/* ---------- drawing ---------- */
const VERT = `attribute vec3 p; attribute vec3 n; attribute float t; uniform mat3 turn; uniform float kind; uniform float time; uniform vec4 q[16]; varying vec3 N; varying vec3 P; varying float T;
const float PI = 3.14159265;
float amp(vec2 u) { float a = time * 0.35, z = cos(PI * u.x), s = sin(PI * u.x); return cos(a) * (3.0 * z * z - 1.0) / 2.0 + sin(a) * 0.866 * s * s * cos(4.0 * PI * u.y); }
vec3 orbital(vec2 u) { float r = 1.28 * abs(amp(u)) + 0.004, s = sin(PI * u.x), w = 2.0 * PI * u.y; return r * vec3(s * cos(w), cos(PI * u.x), s * sin(w)); }
vec3 surface(vec2 u) { // 90 degrees: catenoid, 0: helicoid
  float a = PI / 4.0 * (1.0 + cos(time * 0.45)), v = 2.5 * (u.x - 0.5), s = 2.0 * PI * (u.y - 0.5), h = (exp(v) - exp(-v)) / 2.0, c = (exp(v) + exp(-v)) / 2.0;
  return 0.37 * vec3(cos(a) * h * sin(s) + sin(a) * c * cos(s), s * cos(a) + v * sin(a), -cos(a) * h * cos(s) + sin(a) * c * sin(s));
}
void main() {
  vec3 x = p, m = n; float tone = t; const vec2 E = vec2(0.003, 0.0);
  if (kind > 2.5) { x = surface(p.xy); m = normalize(cross(surface(p.xy + E) - surface(p.xy - E), surface(p.xy + E.yx) - surface(p.xy - E.yx))); }
  else if (kind > 1.5) {
    vec4 a = q[int(p.x + 0.5)], b = q[int(p.y + 0.5)];
    if (p.z < -0.5) { x = a.xyz + n * (0.052 + 0.035 * a.w); tone = a.w; } else {
      vec3 e = b.xyz - a.xyz, d = normalize(e), i = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), k = i * n.x + cross(d, i) * n.y;
      float r0 = 0.016 + 0.014 * a.w, r1 = 0.016 + 0.014 * b.w;
      x = a.xyz + e * p.z + k * mix(r0, r1, p.z); m = normalize(k + d * (r0 - r1) / length(e)); tone = (a.w + b.w) / 2.0;
    }
  } else if (kind > 0.5) {
    vec2 u = vec2(clamp(p.x, 0.006, 0.994), p.y); x = orbital(p.xy); tone = amp(p.xy) > 0.0 ? 0.0 : 1.0;
    m = normalize(cross(orbital(u + E) - orbital(u - E), orbital(u + E.yx) - orbital(u - E.yx)) + vec3(0.0, 1e-9, 0.0));
  }
  P = turn * x; N = turn * m; T = tone; float d = 6.2 - P.z; gl_Position = vec4(P.xy * 4.0, (d - 6.2) * d / 3.0, d);
}`;
const FRAG = `precision highp float; varying vec3 N; varying vec3 P; varying float T; uniform vec3 a; uniform vec3 b; uniform vec3 sky; uniform float night;
void main() {
  vec3 eye = normalize(vec3(0.0, 0.0, 6.2) - P), n = normalize(N); if (dot(n, eye) < 0.0) n = -n;
  vec3 key = normalize(vec3(-0.55, 0.85, 0.75));
  float light = 0.5 + 0.5 * dot(n, key), rim = pow(1.0 - max(dot(n, eye), 0.0), 3.0), gloss = pow(max(dot(n, normalize(key + eye)), 0.0), 60.0);
  vec3 c = mix(a, b, smoothstep(0.0, 1.0, T));
  c = c * mix(0.42, 1.12, light * light) + sky * (0.16 * (0.5 + 0.5 * n.y) + 0.5 * rim) + gloss * 0.42;
  c *= mix(1.0, 0.86 + 0.14 * smoothstep(-1.4, 1.0, P.z), 1.0 - night);
  gl_FragColor = vec4(c, 1.0);
}`;
const LIGHT = [
  { a: [0.13, 0.33, 0.66], b: [0.52, 0.68, 0.96], sky: [0.72, 0.82, 1] },
  { a: [0.10, 0.40, 0.14], b: [0.50, 0.78, 0.48], sky: [0.76, 0.95, 0.78] },
  { a: [0.64, 0.10, 0.18], b: [0.97, 0.52, 0.55], sky: [1, 0.80, 0.80] },
];
const DARK = [
  { a: [0.16, 0.36, 0.78], b: [0.55, 0.70, 0.98], sky: [0.35, 0.50, 0.90] },
  { a: [0.12, 0.46, 0.18], b: [0.52, 0.84, 0.52], sky: [0.30, 0.70, 0.36] },
  { a: [0.70, 0.13, 0.22], b: [1, 0.56, 0.60], sky: [0.85, 0.34, 0.40] },
];

const VIOLET = [{ a: [0.30, 0.06, 0.52], b: [0.72, 0.58, 0.96], sky: [0.88, 0.80, 1] }, { a: [0.40, 0.16, 0.72], b: [0.80, 0.66, 1], sky: [0.55, 0.36, 0.90] }];

// a model for each .hm-field in root: by data-model, or by the field its link opens
export function fieldArt(root = document) {
  const fields = [...root.querySelectorAll('.hm-field')].map((el) => ({ el, model: MODELS[el.dataset.model || /field=(\d+)/.exec(el.getAttribute('href'))?.[1]] })).filter((f) => f.model);
  const stage = document.createElement('canvas'), gl = fields.length && stage.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('Field models:', gl.getProgramInfoLog(program)); return; }
  gl.useProgram(program); gl.enable(gl.DEPTH_TEST);
  const spot = (name) => gl.getUniformLocation(program, name), [turn, kind, time, q] = ['turn', 'kind', 'time', 'q[0]'].map(spot);
  const attrs = [['p', 3, 0], ['n', 3, 12], ['t', 1, 24]].map(([name, size, offset]) => [gl.getAttribLocation(program, name), size, offset]);
  attrs.forEach(([at]) => gl.enableVertexAttribArray(at));

  let size = 0, queued = false, last = 0;
  // the three colours of the nLab logo in turn: blue, green, red
  const at = Object.fromEntries(['a', 'b', 'sky', 'night'].map((k) => [k, spot(k)]));
  let colours = LIGHT;
  const palette = () => { colours = document.documentElement.dataset.mode === 'dark' ? DARK : LIGHT; };
  const paint = (f) => { const c = f.el.dataset.model ? VIOLET[colours === DARK ? 1 : 0] : colours[fields.indexOf(f) % 3]; for (const k of ['a', 'b', 'sky']) gl.uniform3fv(at[k], c[k]); gl.uniform1f(at.night, colours === DARK ? 1 : 0); };
  const load = (f) => {
    const m = f.model.build();
    f.vertices = gl.createBuffer(); f.indices = gl.createBuffer(); f.count = m.i.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, f.vertices); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f.indices); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.i), gl.STATIC_DRAW);
  };
  const draw = (f) => {
    if (!f.vertices) load(f);
    gl.bindBuffer(gl.ARRAY_BUFFER, f.vertices); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f.indices);
    attrs.forEach(([at, n, offset]) => gl.vertexAttribPointer(at, n, gl.FLOAT, false, 28, offset));
    const y = f.angle + (f.el.spin || 0), x = f.model.tilt, [cy, sy, cx, sx] = [cos(y), sin(y), cos(x), sin(x)];
    gl.uniformMatrix3fv(turn, false, [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
    gl.uniform1f(kind, f.model.kind || 0); gl.uniform1f(time, f.time); if (f.model.corners) gl.uniform4fv(q, f.model.corners(f.time));
    paint(f);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, f.count, gl.UNSIGNED_SHORT, 0);
    f.ctx.clearRect(0, 0, size, size); f.ctx.drawImage(stage, 0, 0);
  };
  const frame = (now) => {
    queued = false;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0), shown = fields.filter((f) => f.visible && !f.el.hasAttribute('data-off'));
    last = now;
    for (const f of shown) {
      f.speed += ((f.hover ? 2.6 : 1) - f.speed) * (1 - Math.exp(-dt * 4)); // it turns faster under the pointer
      if (!reduce) { f.time += dt; f.angle += dt * 0.38 * f.speed; }
      draw(f);
    }
    if (!reduce && fields.some((f) => f.visible)) queue();
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };

  const seen = new IntersectionObserver((list) => { list.forEach((e) => { fields.find((f) => f.el === e.target).visible = e.isIntersecting; }); last = 0; queue(); }, { rootMargin: '60px' });
  fields.forEach((f, k) => {
    const canvas = document.createElement('canvas');
    canvas.className = 'hm-model'; canvas.setAttribute('aria-hidden', 'true');
    Object.assign(f, { canvas, ctx: canvas.getContext('2d'), time: 2 + k, angle: 0.5 + k * 0.7, speed: 1, hover: false, visible: false });
    f.el.prepend(canvas);
    f.el.addEventListener('pointerenter', () => { f.hover = true; }); f.el.addEventListener('pointerleave', () => { f.hover = false; });
    seen.observe(f.el);
  });
  const fit = () => {
    const next = Math.round(fields[0].canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (!next || next === size) return;
    size = stage.width = stage.height = next;
    fields.forEach((f) => { f.canvas.width = f.canvas.height = size; });
    gl.viewport(0, 0, size, size);
    queue();
  };
  palette(); fit();
  // the models are made ready one by one while nothing else happens, so none is built in the middle of a scroll
  const idle = window.requestIdleCallback || ((job) => setTimeout(job, 200));
  const ready = () => { const f = fields.find((x) => !x.vertices); if (f) { load(f); idle(ready); } };
  idle(ready);
  new ResizeObserver(fit).observe(fields[0].canvas);
  addEventListener('modechange', () => { palette(); queue(); });
}
