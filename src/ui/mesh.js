// Building blocks of the 3D models: points, normals and triangles. No page in here, so a worker can use it too.
const { PI, sin, cos, hypot, abs } = Math, TAU = 2 * PI;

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
