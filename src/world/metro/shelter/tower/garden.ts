import * as THREE from 'three';
import { rng, type P2 } from '../../../concourse/geo';
import { S, rod, tint, type Bag, type Surf } from '../bag';
import { G } from '../lodge/finish';
import type { Lodge } from '../lodge/kit';
import { MORE } from '../lodge/patterns';
import { streetBench } from '../lodge/props';
import type { Kit, P3 } from '../rooms/kit';
import { bench } from '../rooms/props';
import { FIN, GLOW, HOME_STYLE } from './finish';
import { TOW } from './light';
import { foliage } from './modules';
import { GARDEN, lampPosts } from './plan';

/** The garden at the bottom of the shaft. Frame: the axis at the garden's floor, axes as the world's. */
const flat = (k: Kit, g: THREE.BufferGeometry, s: Surf, y: number, x = 0, z = 0): void => { const q = g.clone().rotateX(-Math.PI / 2).translate(x, 0, z), p = q.getAttribute('position'), uv = q.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i)); k.add(q, s, 0, y, 0, 0, 0, 0, 'keep'); };
const PATHS = GARDEN.paths;

/** The pool's edge, grown by `d`: from its middle, how far to the farthest of its circles. */
export function poolEdge(d: number, n = 96): P2[] {
  const [cx, cz] = [0.3, -7.0]; return Array.from({ length: n }, (_, i): P2 => { const a = (i / n) * 2 * Math.PI, ux = Math.cos(a), uz = Math.sin(a); let far = 0; for (const [x, z, r0] of GARDEN.pool) { const r = r0 + d, fx = x - cx, fz = z - cz, b = fx * ux + fz * uz, q = b * b - (fx * fx + fz * fz - r * r); if (q >= 0) far = Math.max(far, b + Math.sqrt(q)); } return [cx + ux * far, cz + uz * far]; });
}
function band(k: Kit, a: readonly P2[], ya: number, b: readonly P2[], yb: number, s: Surf): void { // a strip between two closed outlines
  const pos: number[] = [], uv: number[] = [], n = a.length; let u = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(a[j]![0] - a[i]![0], a[j]![1] - a[i]![1]), w = Math.hypot(a[i]![0] - b[i]![0], ya - yb, a[i]![1] - b[i]![1]); for (const [p, y, q, v] of [[a[i]!, ya, u, 0], [b[i]!, yb, u, w], [b[j]!, yb, u + l, w], [a[i]!, ya, u, 0], [b[j]!, yb, u + l, w], [a[j]!, ya, u + l, 0]] as const) { pos.push(p[0], y, p[1]); uv.push(q, v); } u += l; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); k.add(g, s, 0, 0, 0, 0, 0, 0, 'keep');
}
const sheet = (pts: readonly P2[]): THREE.BufferGeometry => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))));

export function garden(k: Kit): void {
  const st = FIN.stone, grass: Surf = { c: [0.07, 0.125, 0.03], r: 0.9, m: 0, p: TOW.grass };
  // plaza, lawn, promenade, paths between them
  flat(k, new THREE.CircleGeometry(3.95, 48), FIN.plaza, 0.004); { const s = new THREE.Shape(); s.absarc(0, 0, 12.0, 0, Math.PI * 2); const c = new THREE.Path(); c.absarc(0, 0, 3.8, 0, Math.PI * 2); const p = new THREE.Path(poolEdge(0.1).map(([x, z]) => new THREE.Vector2(x, -z))); s.holes.push(c, p); flat(k, new THREE.ShapeGeometry(s, 64), grass, 0); }
  flat(k, new THREE.RingGeometry(11.85, 15.3, 84, 1), FIN.path, 0.006); for (const [r, w] of [[3.95, 0.11], [11.9, 0.1]] as const) k.turn([[r - w, 0], [r - w, 0.035], [r + w, 0.035], [r + w, 0]], st, 0, 0, 0, 72);
  for (const a of PATHS) k.at(0, 0, 0, a, () => { for (let i = 0; i < 10; i++) { const z = 4.35 + i * 0.77, w = 0.72 + 0.1 * Math.sin(i * 5 + a); k.box(-w, -0.02, z - 0.33, w, 0.022 + 0.004 * Math.sin(i * 7), z + 0.33, i % 3 ? st : tint(st, 0.9), 0.012); } });
  // pool: a seat all round, stone lip, tiled inside
  const o = poolEdge(GARDEN.curb), o1 = poolEdge(GARDEN.curb + 0.03), i0 = poolEdge(0), i1 = poolEdge(-0.03); band(k, o, 0, o, 0.36, st); band(k, o, 0.36, o1, 0.37, st); band(k, o1, 0.37, o1, 0.43, tint(st, 1.12)); band(k, o1, 0.43, i1, 0.435, tint(st, 1.12)); band(k, i1, 0.435, i1, 0.36, tint(st, 1.1)); band(k, i0, 0.36, i0, 0.1, { ...S.tile, c: [0.12, 0.28, 0.26] });
  flat(k, sheet(i0), { c: HOME_STYLE ? [0.05, 0.17, 0.15] : [0.045, 0.13, 0.13], r: 0.05, m: 0, p: TOW.pool }, 0.3);
  const r = rng(17); for (let i = 0; i < 26; i++) { const c = GARDEN.pool[1 + (i % 2)]!, a = r() * 6.3, d = c[2] * (0.35 + 0.55 * r()), q = 0.1 + 0.13 * r(); k.add(new THREE.CircleGeometry(q, 12, 0.3, 5.7).rotateX(-Math.PI / 2), { ...S.leaf, c: [0.07, 0.2, 0.05] }, c[0] + d * Math.cos(a), 0.306 + 0.002 * (i % 4), c[1] + d * Math.sin(a), r() * 6); if (i % 6 === 0) for (let p = 0; p < 9; p++) k.add(new THREE.ConeGeometry(0.035, 0.13, 4).translate(0, 0.065, 0), { c: [0.75, 0.5, 0.5], r: 0.7, m: 0 }, c[0] + d * Math.cos(a), 0.31, c[1] + d * Math.sin(a), p * 0.7, 0.25 + 0.4 * (p % 2)); }
  // spring at the head of the pool: water over a stone sill, warm from the rock
  k.at(0.3, 0, -9.9, 0, () => { k.box(-0.75, 0, -0.55, 0.75, 1.15, 0.0, st, 0.04); k.box(-0.95, 1.15, -0.62, 0.95, 1.27, 0.12, tint(st, 1.1), 0.03); k.box(-0.42, 0.7, -0.05, 0.42, 0.78, 0.2, tint(st, 1.05), 0.02); const film: Surf = { c: [0.55, 0.66, 0.64], r: 0.12, m: 0, e: 0.12 }; const n = 9, pts: P3[] = Array.from({ length: n }, (_, i): P3 => { const t = i / (n - 1); return [0, 0.785 - 0.48 * t * t, 0.18 + 0.3 * t]; }); for (let i = 0; i + 1 < n; i++) { const a = pts[i]!, b = pts[i + 1]!, w = 0.36 - 0.05 * (i / n); k.face([-w, b[1], b[2]], [w, b[1], b[2]], [w, a[1], a[2]], [-w, a[1], a[2]], film); } for (let i = 0; i < 9; i++) k.many('stone', (b) => b.add(new THREE.IcosahedronGeometry(0.24, 1).scale(1.2, 0.7, 1), st), -1.2 + i * 0.3 + 0.1 * r(), 0.05, -0.15 - 0.4 * (i % 3) * r(), r() * 6, [0.8 + 0.4 * r(), 0.8 + 0.3 * r(), 0.8 + 0.3 * r()], 0, 0, [0.6 + r(), 0.6 + r(), 0.6 + r()]); });
  // trees in round beds, ferns and flowers at their feet
  GARDEN.trees.forEach(([x, z, h, q], i) => { k.at(x, 0, z, 0, () => { k.turn([[q, 0], [q, 0.32], [q + 0.03, 0.34], [q + 0.03, 0.4], [q - 0.16, 0.4], [q - 0.18, 0.3], [0, 0.34]], st, 0, 0, 0, 34); k.turn([[q - 0.17, 0.33], [0, 0.42]], S.soil, 0, 0, 0, 20); undergrowth(k, q, i); tree(k, h, 41 + i * 13); }); });
  // loose planting on the lawn, along the promenade
  for (let i = 0; i < 46; i++) { const a = r() * 6.283, d = 8.8 + 2.7 * r(), x = Math.sin(a) * d, z = Math.cos(a) * d; if (Math.hypot(x - 0.3, z + 7) < 5.1 || GARDEN.trees.some((t) => Math.hypot(x - t[0], z - t[1]) < 1.7) || PATHS.some((p) => Math.abs(Math.atan2(Math.sin(a - p), Math.cos(a - p))) * d < 1.35) || GARDEN.benches.some((b) => Math.hypot(x - b[0], z - b[1]) < 1.5)) continue; k.many(i % 3 ? 'fern' : 'tuft', i % 3 ? fern : tuft, x, 0, z, r() * 6.3, [0.8 + 0.5 * r(), 0.8 + 0.4 * r(), 0.8], 0, 0, [0.8 + 0.6 * r(), 0.8 + 0.6 * r(), 0.8 + 0.6 * r()]); }
  for (const [x, z, a, l] of GARDEN.benches) k.at(x, 0, z, a, () => (HOME_STYLE ? streetBench(k as Lodge, l) : bench(k, l, 0.42)));
  for (const [x, z] of lampPosts()) k.at(x, 0, z, 0, () => post(k));
}
const fern = (b: Bag): void => foliage(b, 46, 5, (r) => ({ p: [0.12 * (r() - 0.5), 0.02, 0.12 * (r() - 0.5)], ry: r() * 6.3, rx: -0.15 - 1.0 * r() }), 0.44, 0.021, [0.08, 0.2, 0.035], TOW.leafy);
const tuft = (b: Bag): void => { foliage(b, 20, 9, (r) => ({ p: [0.2 * (r() - 0.5), 0.0, 0.2 * (r() - 0.5)], ry: r() * 6.3, rx: -0.9 - 0.5 * r() }), 0.4, 0.018, [0.1, 0.22, 0.04]); foliage(b, 16, 12, (r) => ({ p: [0.3 * (r() - 0.5), 0.32 + 0.12 * r(), 0.3 * (r() - 0.5)], ry: r() * 6.3, rx: -0.6 * r() }), 0.075, 0.03, [0.6, 0.42, 0.42]); };
function undergrowth(k: Kit, q: number, i: number): void { const r = rng(100 + i); for (let j = 0; j < 9; j++) { const a = (j / 9) * 6.283 + r(), d = (q - 0.32) * (0.55 + 0.4 * r()); k.many(j % 3 === 1 ? 'tuft' : 'fern', j % 3 === 1 ? tuft : fern, Math.cos(a) * d, 0.36, Math.sin(a) * d, r() * 6.3, [0.8 + 0.5 * r(), 0.85 + 0.4 * r(), 0.8], 0, 0, [0.7, 0.75, 0.7]); } }
/** Trunk, limbs and a crown of leafy sprigs, `h` tall. */
function tree(k: Kit, h: number, seed: number): void {
  const r = rng(seed), bark: Surf = { c: [0.17, 0.12, 0.08], r: 0.92, m: 0, p: MORE.bark }, tips: THREE.Vector3[] = [], s = h / 6;
  const limb = (a: THREE.Vector3, d: THREE.Vector3, l: number, q: number, depth: number): void => {
    const n = depth > 2 ? 5 : 3; let p = a.clone(); const dir = d.clone().normalize(); for (let i = 0; i < n; i++) { const e = p.clone().addScaledVector(dir, l / n), r0 = q * (1 - (0.42 * i) / n), r1 = q * (1 - (0.42 * (i + 1)) / n); k.add(rod([p.x, p.y, p.z], [e.x, e.y, e.z], r0, depth > 2 ? 10 : depth > 1 ? 7 : 5, r1), bark); p = e; const sway = depth > 2 ? 0.16 : 0.36; dir.add(new THREE.Vector3((r() - 0.5) * sway, 0.05 + (r() - 0.5) * 0.16, (r() - 0.5) * sway)).normalize(); if (depth < 2 && i > 0) tips.push(p.clone()); }
    if (!depth) { tips.push(p); return; } const m = depth > 2 ? 5 : 3; for (let i = 0; i < m; i++) { const t = (i / m) * 6.283 + r() * (depth > 2 ? 0.6 : 1.3), w = depth > 2 ? 0.95 : 0.6 + 0.4 * r(); limb(p.clone().addScaledVector(dir, -l * 0.13 * i), new THREE.Vector3(Math.cos(t) * w, 0.55 + 0.35 * r(), Math.sin(t) * w).addScaledVector(dir, 0.5), l * (0.55 + 0.14 * r()), q * 0.52, depth - 1); }
  };
  limb(new THREE.Vector3(0, 0.34, 0), new THREE.Vector3((r() - 0.5) * 0.14, 1, (r() - 0.5) * 0.14), 2.5 * s, 0.15 * s, 3); for (let i = 0; i < 5; i++) { const a = i * 1.257 + r(); k.add(rod([0.07 * Math.cos(a), 0.72, 0.07 * Math.sin(a)], [0.34 * Math.cos(a), 0.33, 0.34 * Math.sin(a)], 0.05, 6, 0.028), bark); }
  for (const t of tips) for (let i = 0; i < 4; i++) { const c = 0.75 + 0.5 * r(); k.many('sprig', sprig, t.x + (r() - 0.5) * 0.75 * s, t.y + (r() - 0.4) * 0.6 * s, t.z + (r() - 0.5) * 0.75 * s, r() * 6.3, [c * (0.9 + 0.5 * r()), c, c * 0.8], (r() - 0.5) * 1.2, (r() - 0.5) * 1.2, [s * 1.15, s * 1.15, s * 1.15]); }
}
const sprig = (b: Bag): void => foliage(b, 30, 3, (r) => ({ p: [0.42 * (r() - 0.5), 0.3 * (r() - 0.5), 0.42 * (r() - 0.5)], ry: r() * 6.3, rx: 0.9 * (r() - 0.3) }), 0.17, 0.034, [0.115, 0.235, 0.038], TOW.leafy);
function post(k: Kit): void {
  k.turn([[0.11, 0], [0.11, 0.05], [0.07, 0.09], [0.075, 0.45], [0.045, 0.54], [0.032, 0.6], [0.028, 2.3], [0.05, 2.34], [0.05, 2.38]], HOME_STYLE ? G.iron : S.greyPaint, 0, 0, 0, 14); k.add(new THREE.SphereGeometry(0.15, 16, 12), { ...GLOW, e: 4 }, 0, 2.52, 0); k.turn([[0.08, 2.65], [0.055, 2.69], [0.012, 2.74], [0, 2.8]], HOME_STYLE ? G.brass : S.galv, 0, 0, 0, 14); if (!HOME_STYLE) for (let i = 0; i < 3; i++) k.add(new THREE.TorusGeometry(0.165, 0.006, 4, 22).rotateY((i * Math.PI) / 3), S.galv, 0, 2.52, 0);
}
