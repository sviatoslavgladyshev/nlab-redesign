// The books and their shelf, as solids. Each picture is computed once on the graphics chip by following the light: a book
// is a cloth case with a round spine, a groove where the boards turn, soft edges, and paper set a little lower, with a
// headband at the spine; the shelf is an oak board. Light falls from the upper left, so books throw a soft shadow on
// their neighbours and on the board. The pictures of one shelf share one eye, so that together they are one scene.
//   units: pixels of the page. x to the right along the shelf, y up from the board, z towards the reader
//   a book: { w thickness, h height, d depth, x, z where the middle of its spine is, turn (radians), cloth, foil [r, g, b], title, note, facing }
const FAR = 1500, HIGH = 520; // the eye: its distance from the spines, and its height above the board
export const BOARD = { front: 74, back: -190, thick: 34 };

const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
const FRAG = `precision highp float;
uniform vec4 view;       // the part of the picture plane shown: left, bottom, width, height
uniform vec2 size;       // in pixels
uniform vec3 eye, place, dims, cloth, foil; // place: x, z, turn. dims: w, h, d
uniform float flat_, board, seed;
uniform vec4 beside[2];  // the neighbours: middle, half width, height, front
uniform vec4 shelf;      // the board: left, right, offset of the grain
uniform sampler2D print, oak, shadow;
const vec3 SUN = vec3(-.46, .70, .546);
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float rmax(float a, float b, float r) { vec2 q = vec2(a, b) + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec3 into(vec3 p) { p -= vec3(place.x, 0., place.y); float c = cos(place.z), s = sin(place.z); return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z); }
vec3 outof(vec3 p) { float c = cos(place.z), s = sin(place.z); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
const float B = 4.6; // the boards
// distance to the case seen from above, without its ends: round at the spine, open at the back
float core(vec3 p) {
  float hw = dims.x * .5, k = p.x / hw, groove = (p.z + 13.) / 4.2;
  float bulge = min(9., dims.x * .15) * min(k * k, 1.), R = min(hw * .82, 13.);
  return rmax(abs(p.x) - hw + 1.7 * exp(-groove * groove), p.z + bulge, R);
}
vec2 book(vec3 p) { // distance, material: 0 cloth, 1 paper, 2 headband
  float c = core(p), y = abs(p.y - dims.y * .5) - dims.y * .5, back = -(p.z + dims.z);
  float ends = rmax(y, back, 8.);
  float a = rmax(rmax(c, -(c + B), 1.9), ends, 2.1);
  float b = rmax(c + B - .4, max(y + 3., back + 5.), 1.2);
  float h = max(length(vec2(c + B + 2., p.y - dims.y + 3.4)) - 2.4, -(p.z + 11. + min(9., dims.x * .15)));
  return a < b && a < h ? vec2(a, 0.) : b < h ? vec2(b, 1.) : vec2(h, 2.);
}
float slab(vec3 p) { vec3 c = vec3((shelf.x + shelf.y) * .5, ${(-BOARD.thick / 2).toFixed(1)}, ${((BOARD.front + BOARD.back) / 2).toFixed(1)}), q = abs(p - c) - vec3((shelf.y - shelf.x) * .5, ${(BOARD.thick / 2).toFixed(1)}, ${((BOARD.front - BOARD.back) / 2).toFixed(1)}) + 9.; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - 9.; }
vec2 map(vec3 p) { return board > .5 ? vec2(slab(p), 3.) : book(into(p)); }
float around(vec3 p) { // the neighbours, for shadows only
  float d = 1e4;
  for (int i = 0; i < 2; i++) { vec4 n = beside[i]; if (n.y > 0.) { vec3 q = abs(p - vec3(n.x, n.z * .5, n.w - 84.)) - vec3(n.y, n.z * .5, 84.) + 6.; d = min(d, length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - 6.); } }
  return d;
}
float shade(vec3 p) { // how much of a wide light reaches p
  float t = 3., r = 1.;
  for (int i = 0; i < 26; i++) { float d = min(map(p + SUN * t).x, around(p + SUN * t)); r = min(r, .5 + .5 * d / (.16 * t + 1.)); if (r <= 0. || t > 210.) break; t += clamp(d * .8, 2.5, 22.); }
  r = max(r, 0.); return r * r * (3. - 2. * r);
}
float hollow(vec3 p, vec3 n) {
  float o = 0., k = 1.;
  for (int i = 0; i < 5; i++) { float h = 1.5 + 4.4 * float(i); vec3 q = p + n * h; float d = min(min(map(q).x, around(q)), board > .5 ? 1e4 : q.y + 1.); o += max(h - d, 0.) * k; k *= .72; }
  return clamp(1. - o * .036, .16, 1.);
}
vec4 light(vec3 p, float pix, float m, vec3 ray) {
  vec2 e = vec2(1., -1.) * max(.35, pix * .5);
  vec3 n = normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
  vec3 q = into(p), l = n, base; float gloss = .1, tight = 14., bare = 1.;
  { float c = cos(place.z), s = sin(place.z); l = vec3(c * n.x - s * n.z, n.y, s * n.x + c * n.z); }
  if (board > .5) {
    float s = ${BOARD.front.toFixed(1)} - p.z + p.y;
    base = texture2D(oak, vec2((p.x + shelf.z) / 2048., (44. + s) / 420.)).rgb; base = base * base * vec3(1.02, .98, .94);
    gloss = .16; tight = 26.;
    float on = smoothstep(.2, .9, n.y);
    bare = 1. - on * texture2D(shadow, vec2((p.x - shelf.x) / (shelf.y - shelf.x), (p.z - ${BOARD.back.toFixed(1)}) / ${(BOARD.front - BOARD.back).toFixed(1)})).a;
  } else if (m < .5) {
    vec2 g = abs(l.x) > .6 ? q.zy : q.xy;
    vec2 th = g * 2.7; float weave = sin(th.x) * sin(th.y);
    base = cloth * (1. + .05 * weave + .11 * (noise(g * .045 + seed) - .5) + .10 * (noise(g * .9 + seed) - .5));
    n = normalize(n + .035 * outof(vec3(sin(th.x + 1.), cos(th.y), 0.)));
    vec2 uv = vec2(-1.);
    if (flat_ < .5 && l.z > .25 && q.z > -14.) uv = vec2(q.x / dims.x + .5, q.y / dims.y);
    if (flat_ > .5 && l.x > .6) uv = vec2(-q.z / dims.z, q.y / dims.y);
    if (uv.x >= 0.) { float ink = texture2D(print, vec2(uv.x, 1. - uv.y)).a; ink *= flat_ < .5 ? smoothstep(.22, .5, l.z) : 1.; base = mix(base, foil, ink); gloss = mix(gloss, .34, ink); tight = mix(tight, 30., ink); }
    // cloth wears paler along its edges
    float worn = smoothstep(.55, .95, 1. - max(max(abs(l.x), abs(l.y)), abs(l.z))); base *= 1. + .5 * worn;
  } else if (m < 1.5) {
    float leaf = q.x * 1.5 + .5 * noise(vec2(q.x * 2., q.z * .02)), line = noise(vec2(leaf * 1.6, q.z * .03 + 7.));
    base = vec3(.80, .71, .55) * (.62 + .5 * line);
    gloss = .02;
  } else { base = mix(vec3(.80, .74, .62), cloth, flat_ > .5 ? 1. : smoothstep(-.6, .6, sin(q.x * 1.3)) * .8); gloss = .06; }
  float key = max(dot(n, SUN), 0.) * shade(p + n * 1.) * bare, ao = hollow(p, n) * mix(1., bare, .62);
  float sky = .5 + .5 * n.y, front = max(n.z, 0.);
  vec3 h = normalize(SUN - ray);
  vec3 c = base * (key * vec3(1.62, 1.55, 1.42) + ao * (vec3(.40, .43, .48) * sky + vec3(.34, .33, .32) * front + vec3(.10, .07, .045)));
  c += gloss * vec3(1., .97, .9) * (pow(max(dot(n, h), 0.), tight) * (.25 + .75 * key) + .22 * ao * pow(1. - max(dot(n, -ray), 0.), 4.));
  c = c / (1. + .16 * c);
  return vec4(pow(c, vec3(1. / 2.2)), 1.);
}
vec4 trace(vec2 at, float pix) {
  vec3 from = eye, ray = normalize(vec3(at, 0.) - eye);
  if (flat_ > 1.5 || flat_ < -.5) { from = vec3(at, 300.); ray = vec3(0., 0., -1.); }
  // enter the box that holds it
  vec3 lo, hi;
  if (board > .5) { lo = vec3(shelf.x, ${(-BOARD.thick).toFixed(1)}, ${BOARD.back.toFixed(1)}); hi = vec3(shelf.y, 0., ${BOARD.front.toFixed(1)}); }
  else { lo = vec3(-dims.x * .5, 0., -dims.z); hi = vec3(dims.x * .5, dims.y, 0.); }
  vec3 o = board > .5 ? from : into(from), r = board > .5 ? ray : into(ray + vec3(place.x, 0., place.y));
  vec3 a = (lo - 2. - o) / r, b = (hi + 2. - o) / r, n = min(a, b), f = max(a, b);
  float t = max(n.x, max(n.y, n.z)), end = min(f.x, min(f.y, f.z));
  if (t > end) return vec4(0.);
  float best = 1e4, bt = t, m = 0.;
  for (int i = 0; i < 90; i++) {
    vec2 d = map(from + ray * t);
    if (d.x < best) { best = d.x; bt = t; m = d.y; }
    if (d.x < .04 || t > end) break;
    t += d.x * .82;
  }
  float cover = clamp(1.25 - best / pix, 0., 1.);
  return cover <= 0. ? vec4(0.) : light(from + ray * bt, pix, m, ray) * cover;
}
void main() {
  vec4 c = vec4(0.); float pix = view.z / size.x;
  for (int i = 0; i < SAMPLES; i++) { float k = float(i); vec2 j = SAMPLES > 2 ? vec2(mod(k, 2.), floor(k / 2.)) * .5 - .25 : vec2(k, k) * .5 - .25; c += trace(view.xy + (gl_FragCoord.xy + j) / size * view.zw, pix * .7); }
  gl_FragColor = c / float(SAMPLES);
}`;

const linear = (hex) => [1, 3, 5].map((k) => (parseInt(hex.slice(k, k + 2), 16) / 255) ** 2.2);
let gl, at, stage, oak, tried = false;
const dpr = () => Math.min(devicePixelRatio || 1, 2);
function texture(unit, image) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
}
// false where there is no WebGL: the library is then a list
export function canPaint() {
  if (tried) return !!gl;
  tried = true;
  stage = document.createElement('canvas');
  gl = stage.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  if (!gl) return false;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, `#define SAMPLES ${dpr() < 1.5 ? 4 : 2}\n${FRAG}`]]) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('Books:', gl.getProgramInfoLog(program), ...gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s))); gl = null; return false; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, 'p'); const p = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  at = new Proxy({}, { get: (o, k) => (o[k] ??= gl.getUniformLocation(program, k)) });
  gl.uniform1i(at.print, 0); gl.uniform1i(at.oak, 1); gl.uniform1i(at.shadow, 2);
  stage.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; tried = false; oak = null; });
  return true;
}
// what is needed before the first picture: the wood, and the typeface of the titles
let wood;
export const prepare = (url) => Promise.all([(wood ??= Object.assign(new Image(), { src: url })).decode(), document.fonts.load('550 24px Geist'), document.fonts.load('400 14px Geist')]).catch(() => {});

function draw(canvas, [l, b, w, h], k = dpr()) {
  const W = Math.ceil(w * k), H = Math.ceil(h * k);
  if (stage.width < W || stage.height < H) { stage.width = Math.max(stage.width, W); stage.height = Math.max(stage.height, H); }
  gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, W, H);
  gl.uniform4f(at.view, l, b, W / k, H / k); gl.uniform2f(at.size, W, H);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  canvas.width = W; canvas.height = H;
  canvas.getContext('2d').drawImage(stage, 0, stage.height - H, W, H, 0, 0, W, H);
}

/* ---------- what is printed on a book ---------- */
function print(o, k) {
  const c = document.createElement('canvas'), wide = o.facing ? o.d : o.w, x = c.getContext('2d');
  c.width = Math.ceil(wide * k); c.height = Math.ceil(o.h * k);
  x.scale(k, k); x.fillStyle = '#fff'; x.textBaseline = 'middle';
  const face = (size, weight, space) => { x.font = `${weight} ${size}px Geist, sans-serif`; if ('letterSpacing' in x) x.letterSpacing = `${space * size}px`; };
  if (o.facing) {
    const left = 36, room = wide - left - 16; let size = 25, lines;
    for (; size > 13; size--) { // whole words, as large as they fit
      face(size, 550, -0.035); lines = [''];
      for (const word of o.title.split(' ')) { const t = lines.at(-1) ? `${lines.at(-1)} ${word}` : word; if (x.measureText(t).width > room && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = t; }
      if (lines.every((t) => x.measureText(t).width <= room)) break;
    }
    lines.forEach((t, n) => x.fillText(t, left, 42 + n * size * 1.1));
    face(14, 400, -0.01); x.globalAlpha = 0.85; x.fillText(o.note, left, o.h - 32);
  } else {
    for (const [y, t] of [[21, 1.6], [25.5, 0.9], [o.h - 26.4, 0.9], [o.h - 22.6, 1.6]]) x.fillRect(0, y, wide, t);
    x.translate(wide / 2, o.h / 2); x.rotate(-Math.PI / 2); x.textAlign = 'center';
    let size = 17; do face(size, 550, -0.01); while (x.measureText(o.title).width > o.h - 66 && --size > 11);
    x.fillText(o.title, 0, 1);
  }
  return c;
}
const corners = (o) => [-1, 1].flatMap((i) => [0, 1].flatMap((j) => [0, -1].map((z) => { const x = i * o.w / 2, d = z * o.d, c = Math.cos(o.turn), s = Math.sin(o.turn); return [o.x + c * x + s * d, j * o.h, o.z - s * x + c * d]; })));
const seen = (points, eye) => {
  const at = points.map(([x, y, z]) => { const k = FAR / (FAR - z); return [eye + (x - eye) * k, HIGH + (y - HIGH) * k]; }), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
  const l = Math.floor(Math.min(...xs)) - 3, b = Math.floor(Math.min(...ys)) - 3;
  return [l, b, Math.ceil(Math.max(...xs)) + 3 - l, Math.ceil(Math.max(...ys)) + 3 - b];
};
function set(o, eye, flat) {
  gl.uniform1f(at.board, 0); gl.uniform1f(at.flat_, flat); gl.uniform1f(at.seed, (o.x * 7.3 + o.h) % 97);
  gl.uniform3f(at.eye, eye, HIGH, FAR); gl.uniform3f(at.place, o.x, o.z, o.turn); gl.uniform3f(at.dims, o.w, o.h, o.d);
  gl.uniform3fv(at.cloth, linear(o.cloth)); gl.uniform3fv(at.foil, linear(o.foil));
}
// a book in its place, on a canvas; returns where the canvas belongs: left, bottom, width, height
export function paintBook(canvas, o, eye, beside = []) {
  const where = seen(corners(o), eye), t = texture(0, print(o, dpr() * 1.25));
  set(o, eye, o.facing ? 1 : 0);
  gl.uniform4fv(at.beside, [0, 1].flatMap((k) => (beside[k] ? [beside[k].x, beside[k].w / 2, beside[k].h, beside[k].z] : [0, 0, 0, 0])));
  draw(canvas, where); gl.deleteTexture(t);
  return where;
}
// one side straight from the front, for the book that is taken from the shelf (book.js); `scale`: pixels for each unit
export function paintSide(canvas, o, scale) {
  const k = scale * dpr(), book = { ...o, x: 0, z: o.facing ? 0 : 0, turn: o.facing ? -Math.PI / 2 : 0 }, t = texture(0, print(o, k));
  set(book, 0, o.facing ? 2 : -1); gl.uniform4fv(at.beside, new Float32Array(8));
  draw(canvas, o.facing ? [0, 0, o.d, o.h] : [-o.w / 2, 0, o.w, o.h], k); gl.deleteTexture(t);
}
// the board, from x = left to right, with the shadows of the books on it
export function paintBoard(canvas, books, left, right, eye, grain) {
  const { front, back, thick } = BOARD, c = document.createElement('canvas'), k = 0.5, x = c.getContext('2d'), far = 5000;
  c.width = (right - left) * k; c.height = (front - back) * k;
  const fall = (blur, alpha, dx, dz, grow) => { // only the shadows are drawn: the shapes themselves are off the canvas
    x.shadowBlur = blur * k * 2; x.shadowColor = `rgba(0, 0, 0, ${alpha})`; x.shadowOffsetX = far; x.fillStyle = '#000';
    for (const o of books) {
      const p = corners(o).filter((q) => q[1] === 0); p.sort((a, b) => Math.atan2(a[2] - p[0][2], a[0] - p[0][0]) - Math.atan2(b[2] - p[0][2], b[0] - p[0][0]));
      const mx = p.reduce((s, q) => s + q[0], 0) / 4, mz = p.reduce((s, q) => s + q[2], 0) / 4, ring = p.map((q) => [q, Math.atan2(q[2] - mz, q[0] - mx)]).sort((a, b) => a[1] - b[1]).map((q) => q[0]);
      x.beginPath(); for (const q of ring) x.lineTo((q[0] + Math.sign(q[0] - mx) * grow + dx * o.h - left) * k - far, (q[2] + Math.sign(q[2] - mz) * grow + dz * o.h - back) * k); x.fill();
    }
  };
  fall(3, 0.6, 0, 0, 2); fall(9, 0.42, 0.02, 0.03, 6); fall(20, 0.36, 0.05, 0.08, 10); // where it stands
  for (let s = 1; s <= 9; s++) fall(4 + s * 3, 0.27 - s * 0.015, 0.07 * s, -0.045 * s, 0); // and away from the light, softer the further it falls
  const t = texture(2, c); oak ??= texture(1, wood);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, oak);
  set({ x: 0, z: 0, turn: 0, w: 1, h: 1, d: 1, cloth: '#000000', foil: '#000000' }, eye, 0);
  gl.uniform1f(at.board, 1); gl.uniform4f(at.shelf, left, right, grain, 0); gl.uniform4fv(at.beside, new Float32Array(8));
  const where = seen([left, right].flatMap((a) => [0, -thick].flatMap((b) => [front, back].map((d) => [a, b, d]))), eye);
  draw(canvas, where); gl.deleteTexture(t);
  return where;
}
