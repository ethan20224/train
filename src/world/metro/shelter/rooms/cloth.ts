import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PAT, S, T, tint, turn, type Bag, type Surf } from '../bag';

/** Cloth and stuffing: garments on hooks, cushions, hanging lengths. Shapes only; the weave is the material's (light.ts). */
type V3 = readonly [number, number, number];
const TAU = Math.PI * 2, clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v)), ease = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Value at x of the curve through [x, y] pairs. */
const curve = (pts: ReadonlyArray<readonly [number, number]>, x: number): number => { for (let i = 1; i < pts.length; i++) if (x <= pts[i]![0]) return mix(pts[i - 1]![1], pts[i]![1], ease(pts[i - 1]![0], pts[i]![0], x)); return pts[pts.length - 1]![1]; };

/** Grid of nu x nv quads through `at(u, v)`, u and v 0..1; uv in metres along both. `closed`: u comes round to itself. */
export function sheet(nu: number, nv: number, at: (u: number, v: number) => V3, w: number, h: number, closed = false): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], id: number[] = [], row = nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...at(closed && i === nu ? 0 : i / nu, j / nv)); uv.push((i / nu) * w, (j / nv) * h); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * row + i; id.push(a, a + row, a + 1, a + 1, a + row, a + row + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals();
  if (closed) { const n = g.getAttribute('normal'), a = new THREE.Vector3(), b = new THREE.Vector3(); for (let j = 0; j <= nv; j++) { a.fromBufferAttribute(n, j * row).add(b.fromBufferAttribute(n, j * row + nu)).normalize(); n.setXYZ(j * row, a.x, a.y, a.z); n.setXYZ(j * row + nu, a.x, a.y, a.z); } }
  return g;
}

export type Garment = 'overcoat' | 'trench' | 'jacket' | 'apron';
/**
 * A garment hung by its loop, 1 m from the hook to the hem before scaling, back to the wall (z = 0). The shoulders have slid down, the skirt falls in folds
 * that start under the arms, the sleeves hang bent and creased. `s` gives weave and roughness; its colour is the instance's.
 */
export function garment(b: Bag, kind: Garment, s: Surf, seed: number): void {
  const q = seed * 1.7, belt = kind === 'trench', short = kind === 'jacket', apron = kind === 'apron', half = (v: number): number => curve([[0, 0.05], [0.035, 0.074], [0.11, 0.15], [0.18, 0.196], [0.3, 0.193], [0.47, belt ? 0.158 : 0.18], [0.62, 0.198], [1, short ? 0.208 : 0.236]], v), deep = (v: number): number => curve([[0, 0.042], [0.1, 0.058], [0.3, 0.074], [0.47, belt ? 0.058 : 0.072], [1, 0.092]], v);
  /** Point of the body at angle a (front = a quarter turn) and height v, `o` off the cloth. */
  const P = (a: number, v: number, o = 0): V3 => {
    const ca = Math.cos(a), sa = Math.sin(a), e = (t: number): number => Math.sign(t) * Math.abs(t) ** 0.82, fall = ease(0.2, 1, v), drift = 0.5 * Math.sin(v * 2.6 + q);
    const f1 = 1 - 2 * Math.abs(Math.sin(2.5 * a + q + drift)) ** 1.25, f2 = Math.sin(7 * a - q * 1.3 + drift * 1.6), f3 = Math.sin(13 * a + q * 2 + v * 3), pull = Math.exp(-v * 9) * Math.sin(11 * a + q) * 0.006, cinch = belt ? 0.007 * Math.exp(-(((v - 0.47) / 0.07) ** 2)) * Math.sin(17 * a + q) : 0;
    const r = (0.003 + 0.034 * fall) * f1 + (0.002 + 0.011 * fall) * f2 + 0.0028 * fall * f3 + pull + cinch + o, w = half(v), d = deep(v), sway = 0.012 * fall * Math.sin(q * 3);
    return [e(ca) * w + ca * r + sway, -v + 0.012 * fall * Math.sin(3 * a + q), 0.012 + d + Math.max(-d + 0.002, e(sa) * d + sa * r) + 0.018 * fall];
  };
  const dark = tint(s, 0.3), lid = tint(s, 0.9), Q = Math.PI / 2;
  if (apron) { // bib, straps and a skirt: one layer
    b.add(sheet(26, 22, (u, v) => { const w = curve([[0, 0.1], [0.28, 0.115], [0.4, 0.23], [1, 0.25]], v), x = (u - 0.5) * 2; return [x * w + 0.006 * Math.sin(v * 7 + q), -0.12 - v * 0.88, 0.055 + 0.03 * (1 - x * x) + (0.004 + 0.016 * v) * Math.sin(u * 17 + q + v) + 0.006 * Math.sin(u * 31 + v * 4)]; }, 0.5, 0.9), s);
    for (const e of [-1, 1]) b.add(sheet(2, 8, (u, v) => [e * mix(0.012, 0.09, v) + (u - 0.5) * 0.022, -0.125 * v, 0.03 + 0.045 * v], 0.022, 0.14), lid); b.add(sheet(8, 5, (u, v) => { const x = (u - 0.5) * 0.24; return [x, -0.6 - v * 0.17, 0.098 + 0.004 * Math.sin(u * Math.PI) + (0.004 + 0.012 * 0.6) * Math.sin(17 * (0.5 + x / 0.47) + q + 0.6)]; }, 0.24, 0.17), lid); return;
  }
  b.add(sheet(38, 18, (u, v) => P(u * TAU, v), 1.05, 1, true), s); // body
  b.add(sheet(20, 1, (u, v) => { const p = P(u * TAU, 0.985); return [p[0] * (1 - v * 0.96), p[1] + 0.004, 0.09 + (p[2] - 0.09) * (1 - v * 0.96)]; }, 0.4, 0.1, true), dark); // the dark inside it
  // the front that lies over the other: a second thickness down to the hem, stitched edge standing off a little
  b.add(sheet(4, 15, (u, v) => P(Q + 0.16 - u * 0.4, 0.13 + v * 0.868, u === 0 ? 0.001 : u === 1 ? 0.002 : 0.0075), 0.09, 0.87), lid);
  for (let i = 0; i < (short ? 4 : 5); i++) { const v = 0.24 + i * (short ? 0.17 : 0.125), p = P(Q - 0.03, v, 0.008); b.add(turn([[0.0125, 0], [0.0125, 0.003], [0.0095, 0.0045], [0.004, 0.003], [0, 0.003]], 12).rotateX(Q), { ...S.bakelite, c: [0.05, 0.03, 0.018] }, T(p[0], p[1], p[2])); if (belt) { const p2 = P(Q + 0.42, v, 0.003); b.add(turn([[0.0125, 0], [0.0125, 0.003], [0, 0.004]], 10).rotateX(Q), { ...S.bakelite, c: [0.05, 0.03, 0.018] }, T(p2[0], p2[1], p2[2])); } }
  for (const e of [-1, 1]) { // lapels, rolled at the crease, notched where the collar meets them
    b.add(sheet(6, 9, (u, t) => { const wide = (t < 0.26 ? 0.36 + 0.5 * t : 0.62 * (1 - (t - 0.26) / 0.74) ** 0.8) + 0.02; return P(Q - e * (0.02 + u * wide) - (e > 0 ? 0 : 0.03), 0.045 + 0.25 * t - 0.03 * u * (1 - t), 0.006 + 0.012 * Math.sin(Math.min(1, u * 1.5) * Q) * (1 - 0.6 * t) - (u > 0.99 ? 0.009 : 0)); }, 0.11, 0.25), lid);
    // pocket with its flap
    if (kind !== 'trench') b.add(sheet(6, 4, (u, v) => P(Q - e * (0.5 + 0.36 * u), (short ? 0.62 : 0.55) + 0.055 * v + 0.012 * (e > 0 ? u : u), v < 0.01 ? 0.001 : v > 0.99 ? 0.004 : 0.008), 0.12, 0.055), lid);
  }
  b.add(sheet(20, 4, (u, v) => { const a = Q + 0.52 + u * (TAU - 1.04), p = P(a, 0.012 + 0.062 * v, 0.004 + 0.022 * Math.sin(v * Math.PI * 0.62)); return [p[0], p[1] + 0.028 * (1 - v) * (1 - v), Math.max(0.004, p[2])]; }, 0.4, 0.09), lid); // collar, turned down
  if (belt) { b.add(sheet(40, 2, (u, v) => P(u * TAU, 0.452 + 0.036 * v, 0.009), 0.9, 0.036, true), lid); b.add(new THREE.TorusGeometry(0.022, 0.0035, 6, 4).rotateZ(Math.PI / 4), { ...S.bakelite, c: [0.09, 0.045, 0.02] }, T(...P(Q - 0.1, 0.47, 0.016))); b.add(sheet(2, 7, (u, v) => { const p = P(Q - 0.24 - 0.1 * u, 0.47 + 0.2 * v, 0.012); return [p[0] + 0.02 * v, p[1], p[2] + 0.004]; }, 0.034, 0.2), lid); for (const e of [-1, 1]) b.add(sheet(8, 4, (u, v) => P(Q - e * (0.18 + 0.62 * u), 0.14 + (0.11 + 0.02 * Math.sin(u * Math.PI)) * v, v > 0.99 ? 0.003 : 0.01), 0.16, 0.12), lid); }
  for (const e of [-1, 1]) { // sleeves: heavy cloth bent at the elbow, rucked above the cuff
    const len = 0.6, at = (t: number): V3 => [e * curve([[0, 0.128], [0.18, 0.186], [0.55, 0.222 + 0.012 * Math.sin(q)], [1, 0.196 + 0.022 * Math.sin(q * 2 + e)]], t), -0.085 - (len + 0.03) * t, curve([[0, 0.066], [0.5, 0.072], [1, 0.112 + 0.014 * Math.sin(q + e)]], t)];
    const tube = (t: number, a: number, grow: number): V3 => { const c = at(t), r = curve([[0, 0.012], [0.035, 0.04], [0.11, 0.062], [0.2, 0.063], [0.55, 0.055], [0.86, 0.049], [1, 0.05]], t) + grow, k = Math.exp(-(((t - 0.52) / 0.15) ** 2)), l = Math.exp(-(((t - 0.86) / 0.1) ** 2)), m = 0.0042 * k * Math.sin(t * 62 + 1.6 * Math.cos(a - e) + q) + 0.0034 * l * Math.sin(t * 88 + 1.2 * Math.sin(a) + q) + 0.0035 * Math.sin(3 * a + t * 5 + q) + 0.002 * Math.sin(5 * a - t * 9); return [c[0] + Math.cos(a) * (r * 0.86 + m), c[1] + 0.012 * Math.sin(a) * k, Math.max(0.006, c[2] + Math.sin(a) * (r * 1.08 + m))]; };
    b.add(sheet(12, 20, (u, v) => tube(v, u * TAU, 0), 0.36, 0.6, true), s); b.add(sheet(12, 2, (u, v) => tube(0.87 + 0.135 * v, u * TAU, v < 0.01 ? 0 : 0.006), 0.36, 0.08, true), lid); b.add(sheet(12, 1, (u, v) => { const p = tube(0.985, u * TAU, 0.003), c = at(0.985); return [mix(p[0], c[0], v * 0.95), p[1], mix(p[2], c[2], v * 0.95)]; }, 0.2, 0.05, true), dark);
    if (kind === 'overcoat') for (let i = 0; i < 2; i++) { const p = tube(0.9 + i * 0.045, e > 0 ? 0.9 : Math.PI - 0.9, 0.008); b.add(new THREE.SphereGeometry(0.0065, 8, 6).scale(1, 1, 0.6), { ...S.bakelite, c: [0.05, 0.03, 0.018] }, T(p[0], p[1], p[2])); }
  }
  b.add(new THREE.TorusGeometry(0.014, 0.0022, 5, 12), lid, T(0, 0.006, 0.03)); // the loop it hangs by
}

/** Stuffed block, corner to corner: soft edges of radius r, faces that belly out by `puff`, the odd dent. */
export function cushion(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.05, puff = 0.018, seed = 1): THREE.BufferGeometry {
  const w = Math.abs(x1 - x0) / 2, h = Math.abs(y1 - y0) / 2, d = Math.abs(z1 - z0) / 2, R = Math.min(r, w * 0.98, h * 0.98, d * 0.98), n = (l: number): number => Math.min(14, Math.max(4, Math.round(l / 0.085))), nx = n(2 * w), ny = Math.max(4, Math.min(6, n(2 * h))), nz = n(2 * d);
  let g: THREE.BufferGeometry = new THREE.BoxGeometry(2, 2, 2, nx, ny, nz); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.getAttribute('position'), sq = (v: number, half: number): number => { const s = Math.sign(v), a = Math.abs(v), k = Math.min(0.7, R / half); return s * (a < 0.5 ? a * (1 - k) * 2 : 1 - k * (1 - Math.sin(((a - 0.5) * 2 * Math.PI) / 2)) ); }; // half the grid lines go to the rounding
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i), b = p.getY(i), c = p.getZ(i), x = sq(a, w) * w, y = sq(b, h) * h, z = sq(c, d) * d, ix = clamp(x, -w + R, w - R), iy = clamp(y, -h + R, h - R), iz = clamp(z, -d + R, d - R), v = new THREE.Vector3(x - ix, y - iy, z - iz); if (v.lengthSq() > 1e-12) v.normalize().multiplyScalar(R);
    const bx = 1 - a * a, by = 1 - b * b, bz = 1 - c * c, dent = 0.0045 * Math.sin(a * 5 + seed) * Math.sin(c * 4 + seed * 2.3) + 0.002 * Math.sin(a * 13 + c * 7 + seed), nn = v.clone().normalize();
    p.setXYZ(i, ix + v.x + nn.x * puff * by * bz, iy + v.y + nn.y * (puff * bx * bz + dent * bx * bz), iz + v.z + nn.z * puff * bx * by);
  }
  g.computeVertexNormals(); return g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}
/** Pillow w x d lying at the origin: two sheets sewn round the edge, corners that stick out, creases running in from them. */
export function pillowGeometry(w: number, d: number, seed = 1, fat = 0.062): THREE.BufferGeometry {
  const nx = 12, nz = 9, parts = [1, -1].map((side) => sheet(nx, nz, (u, v) => {
    const a = u * 2 - 1, c = v * 2 - 1, s = side > 0 ? a : -a, in1 = 1 - 0.1 * (1 - c * c) * Math.abs(a) ** 3, in2 = 1 - 0.12 * (1 - a * a) * Math.abs(c) ** 3, full = Math.max(0, (1 - Math.abs(a) ** 2.6) * (1 - Math.abs(c) ** 2.6)) ** 0.55, rim = Math.max(Math.abs(a), Math.abs(c)), crease = 0.007 * (rim ** 4) * (1 - rim ** 14) * Math.sin(Math.atan2(c, s) * 17 + seed * 3) + 0.004 * Math.sin(s * 6 + c * 4 + seed) * full;
    return [s * in1 * (w / 2), 0.055 + side * (full * fat * (side > 0 ? 1 : 0.75)) + crease * (side > 0 ? 1 : 0), c * in2 * (d / 2)];
  }, w, d));
  const g = new THREE.BufferGeometry(), all = parts.map((q) => q.toNonIndexed()); for (const [n, k] of [['position', 3], ['normal', 3], ['uv', 2]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(all.flatMap((q) => [...(q.getAttribute(n).array as Float32Array)]), k));
  return g;
}
export const GARMENT_OF = (s: Surf, x: number): Garment => (s.p === PAT.cloth ? 'apron' : (['overcoat', 'trench', 'jacket', 'overcoat'] as const)[Math.abs(Math.round(x * 7.3)) % 4]!);
