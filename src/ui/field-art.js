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
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { PI, sin, cos, sinh, cosh, hypot, abs } = Math, TAU = 2 * PI;

/* ---------- meshes: vertices are x y z, normal, tone (0–1, a place between the two colours) ---------- */
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => add(a, b, -1);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Mesh {
  v = []; i = [];
  get n() { return this.v.length / 7; }
  // a grid of points, (rows + 1) × (cols + 1); point(r, c) gives [position, normal, tone]
  grid(rows, cols, point) {
    const o = this.n;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const [p, n, t] = point(r / rows, c / cols); this.v.push(...p, ...n, t); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = o + r * (cols + 1) + c, b = a + cols + 1; this.i.push(a, b, a + 1, b, b + 1, a + 1); }
    return this;
  }
  // a surface given by a formula; its normals come from neighbouring points
  surface(rows, cols, f, tone) {
    const e = 1e-3;
    return this.grid(rows, cols, (u, w) => [f(u, w), unit(cross(sub(f(u + e, w), f(u - e, w)), sub(f(u, w + e), f(u, w - e)))), tone(u, w)]);
  }
  ball(c, r, tone, k = 14) {
    return this.grid(k, k * 2, (u, w) => { const n = [sin(PI * u) * cos(TAU * w), cos(PI * u), sin(PI * u) * sin(TAU * w)]; return [add(c, n, r), n, tone]; });
  }
  // a straight rod, or a cone if the radii differ
  rod(a, b, r0, r1, tone, k = 14) {
    const d = unit(sub(b, a)), x = unit(cross(d, abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), y = cross(d, x), lean = (r0 - r1) / (hypot(...sub(b, a)) || 1);
    return this.grid(1, k, (u, w) => { const n = add([x[0] * cos(TAU * w), x[1] * cos(TAU * w), x[2] * cos(TAU * w)], y, sin(TAU * w)); return [add(add(a, sub(b, a), u), n, r0 + (r1 - r0) * u), unit(add(n, d, lean)), tone]; });
  }
  disc(c, n, r, tone) {
    const x = unit(cross(n, abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), y = cross(n, x);
    return this.grid(1, 14, (u, w) => [add(add(c, x, r * u * cos(TAU * w)), y, r * u * sin(TAU * w)), n, tone]);
  }
  face(points, n, tone) {
    const o = this.n;
    points.forEach((p) => this.v.push(...p, ...n, tone));
    for (let k = 1; k < points.length - 1; k++) this.i.push(o, o + k, o + k + 1);
    return this;
  }
}

/* ---------- the six models; `still` ones are built once ---------- */
const MODELS = {
  braid: { still: true, tilt: 0.16, build() {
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
  0: { still: true, tilt: 0.32, build() {
    const m = new Mesh(), q = [[0, 1.12, 0], ...[0, 1, 2].map((k) => [1.06 * cos(TAU * k / 3 + 0.5), -0.5, 1.06 * sin(TAU * k / 3 + 0.5)])];
    q.forEach((p, k) => m.ball(p, 0.17, k / 3, 18));
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const d = unit(sub(q[j], q[i])), a = add(q[i], d, 0.27), b = add(q[j], d, -0.27), neck = add(b, d, -0.24);
      m.rod(a, neck, 0.036, 0.036, 0.45).rod(neck, b, 0.105, 0.002, 0.45, 20).disc(neck, [-d[0], -d[1], -d[2]], 0.105, 0.45).ball(a, 0.036, 0.45, 6);
    }
    return m;
  } },
  2: { still: true, tilt: 0.5, build() {
    const at = (t) => [(sin(t) + 2 * sin(2 * t)) * 0.39, (cos(t) - 2 * cos(2 * t)) * 0.39, -sin(3 * t) * 0.42];
    return new Mesh().grid(220, 28, (u, w) => {
      const t = TAU * u, c = at(t), d = unit(sub(at(t + 1e-3), at(t - 1e-3))), x = unit(cross(d, [0, 0, 1])), y = cross(d, x);
      const n = add([x[0] * cos(TAU * w), x[1] * cos(TAU * w), x[2] * cos(TAU * w)], y, sin(TAU * w));
      return [add(c, n, 0.235), n, 0.5 + 0.5 * sin(t)];
    });
  } },
  9: { tilt: 0.42, build(time) {
    const a = time * 0.35, amp = (u, w) => { const z = cos(PI * u), s = sin(PI * u); return cos(a) * (3 * z * z - 1) / 2 + sin(a) * 0.866 * s * s * cos(2 * TAU * w); };
    return new Mesh().surface(72, 96, (u, w) => { const r = 1.28 * abs(amp(u, w)) + 0.004, s = sin(PI * u); return [r * s * cos(TAU * w), r * cos(PI * u), r * s * sin(TAU * w)]; }, (u, w) => (amp(u, w) > 0 ? 0 : 1));
  } },
  6: { tilt: 0.38, build(time) {
    const m = new Mesh(), a = time * 0.3, q = Array.from({ length: 16 }, (_, k) => {
      const [x, y, z, w] = [1, 2, 4, 8].map((b) => (k & b ? 1 : -1)), X = x * cos(a) - w * sin(a), W = x * sin(a) + w * cos(a), p = 1.32 / (3.1 - W);
      return [X * p, y * p, z * p, (W + 1.42) / 2.84];
    });
    q.forEach((p, k) => {
      m.ball(p, 0.052 + 0.035 * p[3], p[3], 10);
      for (const b of [1, 2, 4, 8]) if (!(k & b)) { const o = q[k | b]; m.rod(p, o, 0.016 + 0.014 * p[3], 0.016 + 0.014 * o[3], (p[3] + o[3]) / 2, 10); }
    });
    return m;
  } },
  3: { tilt: 0.34, build(time) {
    const a = (PI / 4) * (1 + cos(time * 0.45)), k = 0.37; // 90°: catenoid, 0°: helicoid
    return new Mesh().surface(26, 120, (u, w) => {
      const v = 2.5 * (u - 0.5), s = TAU * (w - 0.5);
      return [k * (cos(a) * sinh(v) * sin(s) + sin(a) * cosh(v) * cos(s)), k * (s * cos(a) + v * sin(a)), k * (-cos(a) * sinh(v) * cos(s) + sin(a) * cosh(v) * sin(s))];
    }, (u) => u);
  } },
  1: { still: true, tilt: 0.45, build() {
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
const VERT = `attribute vec3 p; attribute vec3 n; attribute float t; uniform mat3 turn; varying vec3 N; varying vec3 P; varying float T;
void main() { P = turn * p; N = turn * n; T = t; float d = 6.2 - P.z; gl_Position = vec4(P.xy * 4.0, (d - 6.2) * d / 3.0, d); }`;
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
  const stage = document.createElement('canvas'), gl = fields.length && stage.getContext('webgl', { alpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('Field models:', gl.getProgramInfoLog(program)); return; }
  gl.useProgram(program); gl.enable(gl.DEPTH_TEST);
  const spot = (name) => gl.getUniformLocation(program, name), turn = spot('turn');
  const attrs = [['p', 3, 0], ['n', 3, 12], ['t', 1, 24]].map(([name, size, offset]) => [gl.getAttribLocation(program, name), size, offset]);
  attrs.forEach(([at]) => gl.enableVertexAttribArray(at));

  let size = 0, queued = false, last = 0;
  // the three colours of the nLab logo in turn: blue, green, red
  const at = Object.fromEntries(['a', 'b', 'sky', 'night'].map((k) => [k, spot(k)]));
  let colours = LIGHT;
  const palette = () => { colours = document.documentElement.dataset.mode === 'dark' ? DARK : LIGHT; };
  const paint = (f) => { const c = f.el.dataset.model ? VIOLET[colours === DARK ? 1 : 0] : colours[fields.indexOf(f) % 3]; for (const k of ['a', 'b', 'sky']) gl.uniform3fv(at[k], c[k]); gl.uniform1f(at.night, colours === DARK ? 1 : 0); };
  const load = (f) => {
    const m = f.model.build(f.time);
    f.vertices ??= gl.createBuffer(); f.indices ??= gl.createBuffer(); f.count = m.i.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, f.vertices); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f.indices); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.i), gl.DYNAMIC_DRAW);
  };
  const draw = (f) => {
    if (!f.model.still || !f.vertices) load(f);
    gl.bindBuffer(gl.ARRAY_BUFFER, f.vertices); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f.indices);
    attrs.forEach(([at, n, offset]) => gl.vertexAttribPointer(at, n, gl.FLOAT, false, 28, offset));
    const y = f.angle + (f.el.spin || 0), x = f.model.tilt, [cy, sy, cx, sx] = [cos(y), sin(y), cos(x), sin(x)];
    gl.uniformMatrix3fv(turn, false, [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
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
  new ResizeObserver(fit).observe(fields[0].canvas);
  addEventListener('modechange', () => { palette(); queue(); });
}
