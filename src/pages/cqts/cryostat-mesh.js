// The parts of the quantum computer (cryostat.js draws it). Built once, in a worker, so the page never waits for it.
import { Mesh, add, sub, cross, unit } from '../../ui/mesh.js';

const { PI, sin, cos, min, max, hypot } = Math, TAU = 2 * PI;
export const GOLD = 0, COPPER = 1, STEEL = 2, BOARD = 3, CHIP = 4;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));

const PLATES = [[3, 1.72], [1.95, 1.52], [1.05, 1.3], [0.25, 1.14], [-0.62, 1.02]]; // height, radius
export function build() {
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
  // every triangle faces the way its normals point, so the far sides need not be drawn; flat ones are left out
  const v = new Float32Array(m.v), index = new Uint32Array(m.i.length); let count = 0;
  for (let k = 0; k < m.i.length; k += 3) {
    const [a, b, c] = [m.i[k], m.i[k + 1], m.i[k + 2]], A = a * 7, B = b * 7, C = c * 7;
    const ux = v[B] - v[A], uy = v[B + 1] - v[A + 1], uz = v[B + 2] - v[A + 2], wx = v[C] - v[A], wy = v[C + 1] - v[A + 1], wz = v[C + 2] - v[A + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    if (x * x + y * y + z * z < 1e-14) continue;
    const out = x * (v[A + 3] + v[B + 3] + v[C + 3]) + y * (v[A + 4] + v[B + 4] + v[C + 4]) + z * (v[A + 5] + v[B + 5] + v[C + 5]) >= 0;
    index[count++] = a; index[count++] = out ? b : c; index[count++] = out ? c : b;
  }
  return { v, i: index.slice(0, count) };
}
