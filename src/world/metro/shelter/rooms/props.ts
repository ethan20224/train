import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { PAT, S, T, block, cut, plate, rivet, rod, solid, tint, turn, type Surf } from '../bag';
import { text } from '../print';
import { GARMENT_OF, cushion, garment, pillowGeometry } from './cloth';
import { type Draw, type Kit, type P3 } from './kit';

/** Furniture and belongings of the refuge. Each stands at the origin of the current frame: back at z = 0 for things against a wall, else centred; +z front. */
export const WOOL: readonly Surf[] = ([[0.36, 0.085, 0.045], [0.07, 0.13, 0.2], [0.42, 0.25, 0.07], [0.1, 0.17, 0.09], [0.3, 0.27, 0.22], [0.2, 0.07, 0.1], [0.45, 0.38, 0.26], [0.09, 0.16, 0.16]] as const).map((c) => ({ ...S.wool, c }));
export const wool = (i: number): Surf => WOOL[((i % WOOL.length) + WOOL.length) % WOOL.length]!;

// ---- cloth ---------------------------------------------------------------------------------------------------------------------
/** Hanging cloth, top edge at the origin height, x from 0 to w, folds along it. `hem` paints a band near the foot. */
export function drape(k: Kit, w: number, h: number, folds: number, depth: number, s: Surf, o: { seed?: number; hem?: Surf; flare?: number } = {}): void {
  const nx = Math.max(10, Math.round(folds * 11)), q = o.seed ?? 1, at = (i: number, v: number): THREE.Vector3 => { // pinched in pleats at the rail, fuller and freer to the foot
    const u = i / nx, ph = u * folds * Math.PI * 2 + 0.7 * Math.sin(u * 9 + q) + v * 0.5 * Math.sin(q * 3 + u * 5) + 0.25 * Math.sin(v * 5 + u * 11 + q), s1 = Math.sin(ph), full = Math.sign(s1) * Math.abs(s1) ** (0.62 + 0.3 * v), top = Math.exp(-v * h * 14);
    return new THREE.Vector3(u * w + 0.34 * depth * Math.cos(ph) * (0.7 + 0.5 * v) + (o.flare ?? 0) * v * v * (u - 0.5), -v * h - 0.008 * Math.sin(ph * 2 + q) * v, depth * (0.5 + 0.5 * v) * (1 - 0.35 * top) * full + 0.16 * depth * Math.sin(ph * 2.3 + q * 2 + v * 2) * (1 - top) + 0.06 * depth * Math.sin(ph * 5.1 + v * 9));
  };
  const strip = (v0: number, v1: number, n: number, c: Surf): void => {
    const g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], id: number[] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= nx; i++) { const v = v0 + ((v1 - v0) * j) / n, p = at(i, v); pos.push(p.x, p.y, p.z); uv.push((i / nx) * w * 1.6, v * h); }
    for (let j = 0; j < n; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; id.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals();
    k.add(g, c, 0, 0, 0, 0, 0, 0, 'keep');
  };
  if (o.hem) { strip(0, 0.8, 8, s); strip(0.8, 0.88, 1, o.hem); strip(0.88, 1, 1, s); } else strip(0, 1, 10, s);
}
/** Curtain on a rail: x 0..w, partly drawn: cloth gathers in the first `closed` share. */
export function curtain(k: Kit, w: number, h: number, closed: number, s: Surf, o: { seed?: number; hem?: Surf; from?: 'l' | 'r' } = {}): void {
  k.rod([0, 0.02, 0], [w, 0.02, 0], 0.008, S.galv, 6);
  const cw = Math.max(0.16, w * closed);
  k.at(o.from === 'r' ? w - cw : 0, 0, 0, 0, () => drape(k, cw, h, Math.max(3, w * 4.4 * Math.min(1, 0.35 + closed * 0.65)), Math.min(0.055, 0.02 + 0.02 / Math.max(closed, 0.2)), s, o));
}
/** Folded blanket or towel, w x d, n layers. */
export function folded(k: Kit, x: number, y: number, z: number, w: number, d: number, n: number, s: Surf, ry = 0): void {
  for (let i = 0; i < n; i++) k.add(cushion(-w / 2 + 0.004 * (i % 2), 0.001, -d / 2, w / 2, 0.036, d / 2 - 0.006 * (i % 2), 0.017, 0.003, i + x), i % 2 ? tint(s, 1.12) : s, x, y + i * 0.033, z, ry + 0.02 * Math.sin(i * 5 + x * 9));
}
export function pillow(k: Kit, x: number, y: number, z: number, w = 0.5, d = 0.32, s: Surf = S.linen, ry = 0, rx = 0): void {
  k.add(pillowGeometry(w, d, x * 13 + y * 7 + z), s, x, y, z, ry, rx, 0, 'keep');
}
/** A coat, overall or apron on a hook. */
export function coat(k: Kit, x: number, y: number, z: number, s: Surf, len = 0.95, w = 0.42): void {
  k.at(x, y, z, 0, () => {
    k.rod([0, 0.03, 0], [0, 0.0, 0.05], 0.006, S.brass, 6);
    const kind = GARMENT_OF(s, x * 1.7 + len * 3), n = Math.abs(Math.round(x * 5.1 + z * 3)) % 2; // two of each hang differently
    k.many(`coat_${kind}${n}_${s.p ?? 0}`, (b) => garment(b, kind, { ...s, c: [1, 1, 1] }, n * 2.3 + kind.length), 0, -0.012, 0.0, 0.05 * Math.sin(x * 23), s.c, 0, 0.012 * Math.sin(x * 31), [w / 0.44, len, 1]);
  });
}
export function boots(k: Kit, x: number, y: number, z: number, ry: number, s: Surf = S.leather, k2 = 1): void {
  k.at(x, y, z, ry, () => { for (const q of [-0.055, 0.055]) k.many(`boot${s.c[0].toFixed(3)}`, (b) => {
    b.add(turn([[0.045, 0.05], [0.05, 0.12], [0.056, 0.23], [0.052, 0.232], [0.046, 0.12]], 12), s); b.add(new THREE.SphereGeometry(0.052, 12, 8).scale(0.92, 0.72, 1.7), s, T(0, 0.045, 0.045)); b.add(cut(-0.045, 0, -0.05, 0.045, 0.018, 0.13, 0.008), S.rubber);
  }, q, 0, 0.01 * Math.sign(q), q * 0.9, [1, 1, 1], 0, 0, [k2, k2, k2]); });
}

// ---- small things --------------------------------------------------------------------------------------------------------------
type C3 = P3;
const LABELS: readonly C3[] = [[0.3, 0.07, 0.04], [0.1, 0.15, 0.075], [0.46, 0.32, 0.12], [0.075, 0.115, 0.16], [0.52, 0.46, 0.35], [0.27, 0.155, 0.075]];
export const label = (i: number): C3 => LABELS[((i % LABELS.length) + LABELS.length) % LABELS.length]!;
/** Tin: the instance colour is its paper label (the metal ends are dark enough not to mind). */
export const tin = (k: Kit, x: number, y: number, z: number, c: C3, s = 1): void => k.many('tin', (b) => { b.add(turn([[0.038, 0], [0.038, 0.012]], 12), { c: [0.6, 0.6, 0.6], r: 0.4, m: 0.7 }); b.add(turn([[0.038, 0.012], [0.038, 0.066]], 12), { c: [1, 1, 1], r: 0.55, m: 0 }); b.add(turn([[0.038, 0.066], [0.038, 0.106]], 12), { c: [1.35, 1.45, 1.5], r: 0.55, m: 0 }); b.add(turn([[0.038, 0.106], [0.0385, 0.11], [0.034, 0.1085], [0, 0.108]], 12), { c: [0.5, 0.5, 0.5], r: 0.4, m: 0.6 }); }, x, y, z, x * 37, (() => { const q = 0.78 + 0.4 * Math.abs(Math.sin(x * 71 + y * 13 + z * 29)); return [c[0] * q, c[1] * q, c[2] * q] as const; })(), 0, 0, [s, s, s]);
export const jar = (k: Kit, x: number, y: number, z: number, c: C3, s = 1): void => { k.many('jar', (b) => b.add(turn([[0.042, 0], [0.047, 0.01], [0.047, 0.095], [0.036, 0.12]], 12), { c: [1, 1, 1], r: 0.12, m: 0 }), x, y, z, 0, c, 0, 0, [s, s, s]); k.many('jarLid', (b) => b.add(turn([[0.041, 0.12], [0.041, 0.14], [0, 0.142]], 12), S.brass), x, y, z, 0, [1, 1, 1], 0, 0, [s, s, s]); };
export const bottle = (k: Kit, x: number, y: number, z: number, c: C3, s = 1): void => k.many('bottle', (b) => { b.add(turn([[0, 0], [0.034, 0], [0.037, 0.006], [0.037, 0.13], [0.03, 0.16], [0.0125, 0.19], [0.0125, 0.225], [0.016, 0.228], [0.016, 0.238], [0, 0.24]], 14), { c: [1, 1, 1], r: 0.1, m: 0 }); b.add(turn([[0.0375, 0.045], [0.0377, 0.047], [0.0377, 0.103], [0.0375, 0.105]], 14), { c: [3, 3, 2.6], r: 0.8, m: 0 }); }, x, y, z, x * 31, c, 0, 0, [s, s, s]);
export const mug = (k: Kit, x: number, y: number, z: number, c: C3, ry = 0): void => k.many('mug', (b) => { b.add(turn([[0, 0], [0.036, 0], [0.04, 0.005], [0.04, 0.083], [0.037, 0.085], [0.036, 0.012], [0, 0.01]], 16), { c: [1, 1, 1], r: 0.24, m: 0 }); b.add(new THREE.TorusGeometry(0.024, 0.0045, 5, 10, Math.PI).rotateZ(-Math.PI / 2).translate(0.039, 0.044, 0), { c: [1, 1, 1], r: 0.24, m: 0 }); b.add(turn([[0.0404, 0.079], [0.0404, 0.0865], [0.0365, 0.0868]], 16), { c: [0.05, 0.06, 0.1], r: 0.3, m: 0 }); }, x, y, z, ry, c);
export const plateAt = (k: Kit, x: number, y: number, z: number, c: C3 = [0.7, 0.67, 0.59]): void => k.many('plate', (b) => b.add(turn([[0, 0], [0.07, 0], [0.075, 0.004], [0.112, 0.014], [0.113, 0.017], [0.074, 0.008], [0, 0.007]], 20), { c: [1, 1, 1], r: 0.2, m: 0 }), x, y, z, 0, c);
export const bowlAt = (k: Kit, x: number, y: number, z: number, c: C3 = [0.7, 0.67, 0.59]): void => k.many('bowl', (b) => b.add(turn([[0, 0], [0.036, 0], [0.036, 0.008], [0.07, 0.036], [0.082, 0.062], [0.078, 0.062], [0.066, 0.038], [0.03, 0.012], [0, 0.011]], 18), { c: [1, 1, 1], r: 0.2, m: 0 }), x, y, z, 0, c);
/** Row of books from x0 to x1 standing on y, spines at z. */
export function books(k: Kit, x0: number, x1: number, y: number, z: number, seed = 0): void {
  let x = x0, i = seed;
  while (x < x1 - 0.02) {
    const w = 0.018 + 0.026 * Math.abs(Math.sin(i * 12.7)), h = 0.17 + 0.09 * Math.abs(Math.sin(i * 7.3)), c = wool(Math.floor(Math.abs(Math.sin(i * 3.9)) * 8)).c, lean = i % 9 === 8 ? 0.2 : 0;
    const kind = i % 3; k.many(`book${kind}`, (b) => { // cloth, leather with raised bands, paper: hollow back rounded, pages set in from the boards
      const skin = kind === 1 ? PAT.leather : PAT.cloth, back: P2[] = Array.from({ length: 9 }, (_, q): P2 => { const a = (Math.PI * q) / 8; return [0.5 - 0.5 * Math.cos(a), -0.012 * Math.sin(a) - 0.001]; });
      const g = new THREE.ExtrudeGeometry(new THREE.Shape([...back.map(([u, v]) => new THREE.Vector2(u, v)), new THREE.Vector2(1, 0.008), new THREE.Vector2(0, 0.008)]), { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2); b.add(g, { c: [1, 1, 1], r: kind === 1 ? 0.5 : 0.8, m: 0, p: skin });
      for (const [u0, u1] of [[0, 0.09], [0.91, 1]] as const) b.add(cut(u0, 0, -0.145, u1, 1, -0.004, 0.02), { c: [1, 1, 1], r: 0.75, m: 0, p: skin }); b.add(cut(0.09, 0.022, -0.139, 0.91, 0.978, -0.006, 0.004), { c: [1.7, 1.55, 1.2], r: 0.9, m: 0, p: PAT.paper });
      const bar = (v0: number, v1: number, c: Surf, o: number): void => { const a: P2[] = back.map(([u, v]): P2 => [u, v - o]), pos: number[] = []; for (let q = 0; q + 1 < a.length; q++) { const [p0, p1] = [a[q]!, a[q + 1]!]; for (const [p, v] of [[p0, v0], [p1, v0], [p1, v1], [p0, v0], [p1, v1], [p0, v1]] as const) pos.push(p[0], v, -p[1]); } const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.computeVertexNormals(); b.add(f, c); };
      const gold: Surf = { c: [1.9, 1.5, 0.8], r: 0.35, m: 0.6 }, ink: Surf = { c: [0.25, 0.22, 0.2], r: 0.8, m: 0 };
      if (kind === 1) for (const v of [0.14, 0.34, 0.66, 0.86]) { bar(v, v + 0.018, { c: [0.8, 0.8, 0.8], r: 0.45, m: 0, p: PAT.leather }, 0.0022); bar(v - 0.012, v - 0.006, gold, 0.0006); } if (kind !== 2) for (const [a, c] of [[0.72, 0.78], [0.5, 0.52], [0.08, 0.1]] as const) bar(a, c, gold, 0.0006); else { bar(0.6, 0.86, { c: [1.6, 1.5, 1.25], r: 0.85, m: 0, p: PAT.paper }, 0.0006); for (const v of [0.79, 0.74, 0.69]) bar(v, v + 0.022, ink, 0.001); }
    }, x, y, z - 0.012 * Math.abs(Math.sin(i * 5.1)), 0, [c[0] * 1.1, c[1] * 1.1, c[2] * 1.1], 0, -lean, [w, h, 0.82 + 0.18 * Math.abs(Math.sin(i * 9.1))]);
    x += w + 0.0015 + (lean ? 0.05 : 0); i++;
  }
}
export function candle(k: Kit, x: number, y: number, z: number, h = 0.12, lit = true): void {
  k.turn([[0, 0], [0.045, 0], [0.05, 0.01], [0.022, 0.012], [0.017, 0.014], [0.0165, h], [0, h + 0.002]], { c: [0.7, 0.6, 0.42], r: 0.5, m: 0, e: lit ? 0.18 : 0 }, x, y, z, 14);
  if (lit) k.add(turn([[0, 0], [0.006, 0.008], [0.0075, 0.016], [0.004, 0.034], [0, 0.046]], 8), { c: [1, 0.62, 0.24], r: 1, m: 0, e: 9 }, x, y + h + 0.004, z);
}
export function lantern(k: Kit, x: number, y: number, z: number, lit = true): void {
  k.at(x, y, z, 0.3, () => {
    k.turn([[0, 0], [0.07, 0], [0.075, 0.012], [0.072, 0.05], [0.045, 0.066], [0.04, 0.08]], S.galv, 0, 0, 0, 18);
    k.turn([[0.038, 0.08], [0.056, 0.115], [0.056, 0.165], [0.036, 0.21]], { c: [1, 0.66, 0.34], r: 0.15, m: 0, e: lit ? 1.6 : 0.02 }, 0, 0, 0, 16);
    k.turn([[0.045, 0.208], [0.05, 0.22], [0.034, 0.25], [0.042, 0.262], [0.02, 0.285], [0, 0.288]], S.galv, 0, 0, 0, 18);
    for (const q of [-1, 1]) k.pipe([[q * 0.066, 0.05, 0], [q * 0.082, 0.13, 0], [q * 0.048, 0.225, 0]], 0.0055, S.galv, 0.05, 6);
    k.add(new THREE.TorusGeometry(0.075, 0.0032, 5, 18, Math.PI), S.galv, 0, 0.24, 0, 0, 0.5);
  });
}
export function kettle(k: Kit, x: number, y: number, z: number, s: Surf = S.enamelCream, r = 1, ry = 0): void {
  k.at(x, y, z, ry, () => {
    k.turn([[0, 0], [0.095 * r, 0], [0.11 * r, 0.02 * r], [0.112 * r, 0.07 * r], [0.08 * r, 0.13 * r], [0.05 * r, 0.145 * r], [0.05 * r, 0.152 * r], [0.012 * r, 0.166 * r], [0.018 * r, 0.185 * r], [0, 0.192 * r]], s, 0, 0, 0, 22);
    k.add(rod([0.09 * r, 0.06 * r, 0], [0.18 * r, 0.14 * r, 0], 0.02 * r, 10, 0.011 * r), s);
    k.add(new THREE.TorusGeometry(0.082 * r, 0.0065 * r, 6, 18, Math.PI), S.bakelite, 0, 0.13 * r, 0);
  });
}
export function pot(k: Kit, x: number, y: number, z: number, r: number, h: number, s: Surf = S.galv, lid = true): void {
  k.turn([[0, 0], [r * 0.96, 0], [r, 0.01], [r, h], [r + 0.006, h + 0.004], [r - 0.004, h + 0.004], [r - 0.006, 0.02], ...(lid ? [] : [[0, 0.02] as P2])], s, x, y, z, 24);
  if (lid) { k.turn([[r + 0.004, h + 0.004], [r + 0.004, h + 0.012], [r * 0.6, h + 0.03], [0.015, h + 0.036], [0.018, h + 0.056], [0, h + 0.06]], tint(s, 1.05), x, y, z, 24); }
  for (const q of [-1, 1]) k.add(new THREE.TorusGeometry(0.026, 0.005, 5, 10, Math.PI).rotateX(Math.PI / 2).rotateY(q > 0 ? -Math.PI / 2 : Math.PI / 2), s, x + q * r, y + h * 0.78, z);
}
export function basket(k: Kit, x: number, y: number, z: number, r: number, h: number, fill?: Surf): void {
  k.turn([[0, 0], [r * 0.82, 0], [r * 0.9, h * 0.3], [r, h], [r * 1.05, h * 1.02], [r * 0.98, h * 1.03], [r * 0.86, h * 0.3], [0, h * 0.12]], { ...S.sacking, c: [0.4, 0.27, 0.12] }, x, y, z, 18);
  for (let i = 1; i < 5; i++) k.add(new THREE.TorusGeometry(r * (0.85 + 0.036 * i), 0.006, 4, 18).rotateX(Math.PI / 2), { c: [0.28, 0.17, 0.07], r: 0.9, m: 0 }, x, y + (h * i) / 5, z);
  if (fill) for (let i = 0; i < 5; i++) k.add(new THREE.SphereGeometry(r * 0.42, 10, 6).scale(1.1, 0.5, 1), tint(fill, 0.85 + 0.1 * (i % 3)), x + r * 0.42 * Math.cos(i * 1.9), y + h * 0.92, z + r * 0.42 * Math.sin(i * 1.9));
}
export function bucket(k: Kit, x: number, y: number, z: number, s: Surf = S.enamelRed, sand = true): void {
  k.turn([[0, 0], [0.1, 0], [0.105, 0.01], [0.14, 0.26], [0.146, 0.265], [0.135, 0.265], [0.128, 0.225]], s, x, y, z, 20);
  k.turn([[0.128, 0.215], [0.06, 0.235], [0, 0.24]], sand ? { c: [0.36, 0.27, 0.16], r: 1, m: 0 } : S.water, x, y, z, 18);
  k.add(new THREE.TorusGeometry(0.14, 0.004, 5, 18, Math.PI).rotateX(0.7), S.galv, x, y + 0.25, z);
}
/** 20 l water can. */
export const can = (k: Kit, x: number, y: number, z: number, ry = 0, c: C3 = [1, 1, 1]): void => k.many('can', (b) => {
  b.add(block(-0.085, 0, -0.17, 0.085, 0.4, 0.17, 0.034), { ...S.olive, c: [0.13, 0.15, 0.085] }); for (const q of [-1, 1]) b.add(plate([[-0.12, 0.06], [0.12, 0.06], [0.12, 0.32], [-0.12, 0.32]], 0.006, 0.002).rotateY((q * Math.PI) / 2), { ...S.olive, c: [0.15, 0.17, 0.1] }, T(q * 0.085, 0, 0));
  b.add(rod([0, 0.44, -0.08], [0, 0.44, 0.06], 0.011, 8), S.olive); for (const z2 of [-0.08, 0.06]) b.add(rod([0, 0.39, z2], [0, 0.44, z2], 0.011, 8), S.olive); b.add(turn([[0.03, 0.39], [0.03, 0.43], [0.024, 0.436], [0, 0.436]], 14), S.galv, T(0, 0, 0.12));
}, x, y, z, ry, c);
export const sack = (k: Kit, x: number, y: number, z: number, ry: number, c: C3 = [1, 1, 1], lying = false): void => k.many(lying ? 'sackL' : 'sack', (b) => {
  const g = new THREE.SphereGeometry(1, 14, 8), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), q = p.getY(i), c2 = p.getZ(i), e = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.62, w = 1 + 0.05 * Math.sin(a * 7 + q * 5) + 0.03 * Math.sin(c2 * 13); if (lying) p.setXYZ(i, e(a) * 0.36 * w, 0.1 + e(q) * 0.1, e(c2) * 0.22 * w); else p.setXYZ(i, e(a) * 0.2 * w * (q > 0.7 ? 0.6 : 1), 0.27 + e(q) * 0.27, e(c2) * 0.15 * w * (q > 0.7 ? 0.6 : 1)); }
  g.computeVertexNormals(); b.add(g, S.sacking);
  if (!lying) { b.add(turn([[0.05, 0.5], [0.035, 0.55], [0.075, 0.62], [0.07, 0.62], [0.03, 0.56]], 12), S.sacking); b.add(new THREE.TorusGeometry(0.038, 0.007, 5, 12).rotateX(Math.PI / 2), S.leather, T(0, 0.55, 0)); }
}, x, y, z, ry, c);
/** Slatted crate, w x h x d, back at z = 0. */
export function crate(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, s: Surf = S.pine): void {
  k.at(x, y, z, ry, () => {
    k.box(-w / 2 + 0.012, 0.01, -d / 2 + 0.012, w / 2 - 0.012, h - 0.02, d / 2 - 0.012, tint(s, 0.35));
    const n = Math.max(2, Math.round(h / 0.11));
    for (let i = 0; i < n; i++) { const y0 = (h * i) / n + 0.006, y1 = (h * (i + 1)) / n - 0.006, t = tint(s, 0.85 + 0.25 * Math.abs(Math.sin(i * 5 + x * 7))); k.box(-w / 2, y0, d / 2 - 0.014, w / 2, y1, d / 2, t, 0.003); k.box(-w / 2, y0, -d / 2, w / 2, y1, -d / 2 + 0.014, t, 0.003); for (const q of [-1, 1]) k.box(q * w / 2 - 0.007, y0, -d / 2, q * w / 2 + 0.007, y1, d / 2, t, 0.003); }
    for (const q of [-1, 1]) k.box(q * (w / 2 - 0.035) - 0.03, 0, d / 2, q * (w / 2 - 0.035) + 0.03, h, d / 2 + 0.012, tint(s, 0.9), 0.003);
  });
}

// ---- furniture -----------------------------------------------------------------------------------------------------------------
export function chair(k: Kit, x: number, z: number, ry: number, wood: Surf = S.walnut, seat?: Surf): void {
  const s = solid(wood);
  const id = `chair${s.c[0].toFixed(3)}${seat ? seat.c[0].toFixed(3) : ''}`;
  k.shade(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0.4);
  k.many(id, (b) => {
    b.add(block(-0.2, 0.43, -0.2, 0.2, 0.452, 0.2, 0.01), s); if (seat) b.add(block(-0.19, 0.448, -0.19, 0.19, 0.482, 0.19, 0.016), seat);
    for (const q of [-1, 1]) { b.add(rod([q * 0.175, 0, 0.185], [q * 0.165, 0.435, 0.165], 0.012, 8, 0.017), s); b.add(rod([q * 0.175, 0, -0.22], [q * 0.165, 0.435, -0.175], 0.013, 8, 0.017), s); b.add(rod([q * 0.165, 0.435, -0.175], [q * 0.175, 0.84, -0.235], 0.016, 8, 0.012), s); b.add(rod([q * 0.172, 0.2, 0.175], [q * 0.172, 0.2, -0.2], 0.008, 6), s); }
    b.add(plate([[-0.18, 0], [0.18, 0], [0.18, 0.075], [0, 0.095], [-0.18, 0.075]], 0.016, 0.004), s, T(0, 0.75, -0.232, 0, -0.12)); b.add(cut(-0.17, 0.58, -0.215, 0.17, 0.62, -0.2), s);
  }, x, 0, z, ry);
}
export function stool(k: Kit, x: number, z: number, h = 0.46, wood: Surf = S.pine): void {
  const s = solid(wood);
  k.shade(x - 0.13, x + 0.13, z - 0.13, z + 0.13, 0.4);
  k.many(`stool${h}`, (b) => { b.add(turn([[0, h - 0.03], [0.155, h - 0.03], [0.165, h - 0.018], [0.16, h], [0, h + 0.004]], 24), s); for (let i = 0; i < 3; i++) { const a = i * 2.094; b.add(rod([0.16 * Math.cos(a), 0, 0.16 * Math.sin(a)], [0.09 * Math.cos(a), h - 0.03, 0.09 * Math.sin(a)], 0.013, 8, 0.018), s); } }, x, 0, z, x * 7);
}
/** Trestle table centred at the origin with planked top; legs in timber or steel. */
export function table(k: Kit, w: number, d: number, h: number, s: Surf = S.timber, o: { steel?: boolean } = {}): void {
  k.shade(-w / 2, w / 2, -d / 2, d / 2);
  k.add(block(-w / 2, h - 0.036, -d / 2, w / 2, h, d / 2, 0.012), s);
  const l = o.steel ? S.greyPaint : s;
  if (o.steel) for (const q of [-1, 1]) k.pipe([[q * (w / 2 - 0.12), 0.01, d / 2 - 0.06], [q * (w / 2 - 0.12), h - 0.05, d / 2 - 0.1], [q * (w / 2 - 0.12), h - 0.05, -d / 2 + 0.1], [q * (w / 2 - 0.12), 0.01, -d / 2 + 0.06]], 0.016, l, 0.06);
  else { for (const p of [-1, 1]) for (const q of [-1, 1]) k.box(p * (w / 2 - 0.09) - 0.03, 0, q * (d / 2 - 0.09) - 0.03, p * (w / 2 - 0.09) + 0.03, h - 0.035, q * (d / 2 - 0.09) + 0.03, l, 0.008); for (const q of [-1, 1]) k.box(-w / 2 + 0.07, h - 0.13, q * (d / 2 - 0.09) - 0.012, w / 2 - 0.07, h - 0.034, q * (d / 2 - 0.09) + 0.012, l); }
}
export function bench(k: Kit, w: number, d = 0.32, h = 0.45, s: Surf = S.timber, shade = true): void {
  if (shade) k.shade(-w / 2, w / 2, -d / 2, d / 2);
  k.add(block(-w / 2, h - 0.04, -d / 2, w / 2, h, d / 2, 0.012), s);
  const n = Math.max(2, Math.round(w / 1.6) + 1);
  for (let i = 0; i < n; i++) { const x = -w / 2 + 0.18 + ((w - 0.36) * i) / (n - 1); k.add(plate([[-d / 2 + 0.02, 0], [-d / 2 + 0.07, 0], [0, 0.1], [d / 2 - 0.07, 0], [d / 2 - 0.02, 0], [d / 2 - 0.05, h - 0.04], [-d / 2 + 0.05, h - 0.04]], 0.034, 0.004), s, x - 0.017, 0, 0, Math.PI / 2); }
  k.box(-w / 2 + 0.18, h - 0.14, -0.015, w / 2 - 0.18, h - 0.07, 0.015, s);
}
/** Cord sewn into the front seam of a cushion. */
const piping = (k: Kit, x0: number, x1: number, y: number, z: number, s: Surf): void => k.rod([x0 + 0.03, y, z], [x1 - 0.03, y, z], 0.0045, s, 6);
/** Deep armchair or sofa of width w, loose cushions, throw over one arm. */
export function sofa(k: Kit, w: number, s: Surf, thrown?: Surf): void {
  k.shade(-w / 2, w / 2, 0.02, 0.86);
  k.add(block(-w / 2 + 0.05, 0.1, 0.06, w / 2 - 0.05, 0.32, 0.84, 0.03), s);
  k.add(cushion(-w / 2 + 0.05, 0.1, 0.0, w / 2 - 0.05, 0.86, 0.2, 0.075, 0.012, w), s);
  for (const q of [-1, 1]) { k.add(cushion(q > 0 ? w / 2 - 0.17 : -w / 2, 0.08, 0.02, q > 0 ? w / 2 : -w / 2 + 0.17, 0.58, 0.84, 0.075, 0.012, q), s); for (const z of [0.1, 0.76]) k.add(turn([[0.018, 0], [0.026, 0.1]], 10), S.walnut, q * (w / 2 - 0.1), 0, z); }
  const n = Math.max(1, Math.round((w - 0.34) / 0.62)), cw = (w - 0.36) / n;
  for (let i = 0; i < n; i++) { const x = -w / 2 + 0.18 + cw * i; k.add(cushion(x + 0.004, 0.3, 0.17, x + cw - 0.004, 0.44, 0.85, 0.052, 0.026, i + w), tint(s, 1.12)); piping(k, x + 0.012, x + cw - 0.012, 0.432, 0.838, tint(s, 0.7)); k.add(cushion(-cw / 2 + 0.006, 0, -0.06, cw / 2 - 0.006, 0.42, 0.06, 0.055, 0.03, i * 3 + w), tint(s, 1.06), x + cw / 2, 0.43, 0.24, 0, -0.16); }
  if (thrown) { k.at(-w / 2 + 0.085, 0.595, 0.24, 0, () => { k.add(block(-0.1, -0.02, 0, 0.1, 0.0, 0.42, 0.01), thrown); }); k.at(-w / 2 - 0.012, 0.585, 0.66, Math.PI / 2, () => drape(k, 0.42, 0.42, 1.6, 0.01, thrown, { seed: w })); }
}
/** Steel rack: posts and `n` shelves from y0; returns nothing, `level` gives a shelf height. */
export function rack(k: Kit, w: number, d: number, h: number, n: number, s: Surf = S.greyPaint, y0 = 0.12, plank?: Surf): readonly number[] {
  k.shade(-w / 2, w / 2, 0, d);
  const bays = Math.max(1, Math.round(w / 1.3)), ys = Array.from({ length: n }, (_, i) => y0 + ((h - y0 - 0.02) * i) / Math.max(1, n - 0.15));
  for (let i = 0; i <= bays; i++) for (const z of [0.018, d - 0.018]) { const x = -w / 2 + (w * i) / bays; k.box(x - 0.018, 0, z - 0.018, x + 0.018, h, z + 0.018, s, 0.004); }
  for (const y of ys) { k.box(-w / 2, y - 0.02, 0.004, w / 2, y, d - 0.004, plank ?? tint(s, 1.05), 0.003); if (!plank) k.box(-w / 2, y - 0.035, d - 0.008, w / 2, y + 0.002, d + 0.002, s, 0.003); }
  for (let i = 0; i < bays; i++) { const x = -w / 2 + (w * i) / bays, q = w / bays; k.rod([x, y0, 0.01], [x + q, h - 0.04, 0.01], 0.005, s, 5); }
  return ys;
}
export function locker(k: Kit, x: number, s: Surf, h = 1.85, w = 0.42, d = 0.45, number?: string): void {
  k.at(x, 0, 0, 0, () => {
    k.box(-w / 2 + 0.003, 0.06, 0, w / 2 - 0.003, h, d - 0.012, s, 0.008); k.box(-w / 2 + 0.014, 0.08, d - 0.016, w / 2 - 0.014, h - 0.02, d, tint(s, 1.08), 0.005);
    for (let i = 0; i < 4; i++) for (const y of [h - 0.22, 0.24]) k.box(-0.11, y + i * 0.03, d - 0.002, 0.11, y + 0.01 + i * 0.03, d + 0.003, tint(s, 0.35), 0.001);
    k.box(w / 2 - 0.075, h * 0.52, d, w / 2 - 0.05, h * 0.52 + 0.11, d + 0.018, S.galv, 0.005);
    if (number) k.print(0.13, 0.07, 340, (g, W, H) => { g.fillStyle = '#d8c9a4'; g.fillRect(0, 0, W, H); text(g, number, W / 2, H / 2, H * 0.6, '#2a251c', { max: W * 0.9 }); }, 0, h - 0.32, d + 0.004);
  });
}
export interface BunkLook { seed: number; closed: readonly [number, number]; cloth: Surf; hem?: Surf; kid?: boolean }
/** Timber two-tier bunk along x (length l), wall at z = 0, open side +z: mattress, bedding, curtain per tier, a shelf with somebody's things. */
export function bunk(k: Kit, l: number, d: number, o: BunkLook, name: string): void {
  const p = S.pine, q = o.seed, tiers = [0.36, 1.3] as const, H = 2.12;
  k.shade(0, l, 0, d);
  for (const x of [0.035, l - 0.035]) for (const z of [0.035, d - 0.035]) k.box(x - 0.035, 0, z - 0.035, x + 0.035, H, z + 0.035, S.pineV, 0.008);
  for (const y of tiers) { k.box(0.02, y - 0.1, d - 0.045, l - 0.02, y + 0.06, d - 0.02, p); k.box(0.02, y - 0.1, 0.01, l - 0.02, y + 0.06, 0.035, p); k.box(0.04, y - 0.05, 0.03, l - 0.04, y - 0.03, d - 0.04, tint(p, 0.7)); for (const x of [0.03, l - 0.03]) k.box(x - 0.012, y + 0.06, 0.05, x + 0.012, y + 0.4, d - 0.05, S.pine, 0.005); }
  k.box(0.02, H - 0.08, d - 0.045, l - 0.02, H, d - 0.02, p); k.box(0.02, H - 0.08, 0.01, l - 0.02, H, 0.035, p);
  k.box(l * 0.35, tiers[1] + 0.06, d - 0.04, l - 0.07, tiers[1] + 0.2, d - 0.022, p); // rail of the top bunk
  for (const x of [l * 0.12, l * 0.3]) k.box(x - 0.016, 0, d - 0.018, x + 0.016, tiers[1] + 0.05, d + 0.014, S.pineV); for (let i = 0; i < 4; i++) k.rod([l * 0.12, 0.28 + i * 0.28, d - 0.002], [l * 0.3, 0.28 + i * 0.28, d - 0.002], 0.014, p);
  tiers.forEach((y, t) => {
    const c = wool(q * 3 + t * 5 + 1), c2 = wool(q + t * 2 + 4);
    k.add(cushion(0.06, y - 0.03, 0.045, l - 0.06, y + 0.1, d - 0.05, 0.045, 0.008, q), S.linen);
    k.add(cushion(0.62, y + 0.0, 0.04, l - 0.055, y + 0.122 + 0.012 * Math.sin(q), d - 0.042, 0.05, 0.014, q + t), c); k.add(cushion(0.55, y + 0.02, 0.042, 0.76, y + 0.137, d - 0.044, 0.05, 0.01, q + 3), tint(S.linen, 1.05));
    for (const x of [0.95, 1.05, l - 0.3]) k.box(x, y + 0.02, 0.038, x + 0.035, y + 0.128 + 0.012 * Math.sin(q), d - 0.0395, c2, 0.004);
    pillow(k, 0.32, y + 0.09, d * 0.48, 0.42, d * 0.62, S.linen, Math.PI / 2 * 0 + 0.06 * Math.sin(q * 7 + t));
    if ((q + t) % 3 === 0) folded(k, l - 0.32, y + 0.13, d * 0.45, 0.4, 0.5, 2, c2, 0.1);
    // wall side: a narrow shelf, a picture or two
    k.box(0.5, y + 0.5, 0.0, 1.35, y + 0.52, 0.15, p, 0.004);
    const n = (q * 5 + t * 3) % 5;
    books(k, 0.56, 0.56 + 0.1 + 0.05 * n, y + 0.52, 0.14, q * 13 + t * 7); mug(k, 0.98, y + 0.52, 0.07, tint({ c: [0.6, 0.56, 0.48], r: 1, m: 0 }, 1).c as P3, q);
    if (n > 1) k.add(new THREE.SphereGeometry(0.045, 10, 8), c2, 1.2, y + 0.565, 0.08);
    if (t === 1 || n % 2) k.print(0.2, 0.145, 300, NOTE[(q + t) % NOTE.length]!, 1.62, y + 0.5, 0.041, 0, 0, 0.05 * Math.sin(q * 5 + t), `note${(q + t) % NOTE.length}`);
    k.at(0.05, t ? H - 0.02 : tiers[1] - 0.11, d + 0.02, 0, () => curtain(k, l - 0.1, t ? H - tiers[1] - 0.08 : tiers[1] - tiers[0] - 0.04, o.closed[t as 0 | 1], t ? tint(o.cloth, 0.92) : o.cloth, { seed: q + t * 3, ...(o.hem ? { hem: o.hem } : {}), from: (q + t) % 2 ? 'l' : 'r' }));
  });
  k.print(0.16, 0.09, 330, (g, w, h) => { g.fillStyle = '#d8c9a4'; g.fillRect(0, 0, w, h); text(g, name, w / 2, h * 0.52, h * 0.52, '#2a251c', { max: w * 0.88, spacing: 0.04 }); }, l * 0.62, tiers[1] - 0.02, d - 0.0185);
}
const photo = (a: string, b: string, art: Draw): Draw => (g, w, h) => { g.fillStyle = '#e2d8bf'; g.fillRect(0, 0, w, h); const m = h * 0.07; const l = g.createLinearGradient(0, m, 0, h - m); l.addColorStop(0, a); l.addColorStop(1, b); g.fillStyle = l; g.fillRect(m, m, w - 2 * m, h - 2 * m); g.save(); g.beginPath(); g.rect(m, m, w - 2 * m, h - 2 * m); g.clip(); art(g, w, h); g.restore(); };
const folk = (n: number): Draw => (g, w, h) => { for (let i = 0; i < n; i++) { const x = w * (0.5 + (i - (n - 1) / 2) * 0.2), y = h * (0.42 + 0.05 * (i % 2)); g.fillStyle = '#4a3a2c'; g.beginPath(); g.ellipse(x, h, w * 0.1, h * 0.42, 0, 0, 7); g.fill(); g.fillStyle = '#b79e7c'; g.beginPath(); g.arc(x, y, h * 0.1, 0, 7); g.fill(); g.fillStyle = '#33271c'; g.beginPath(); g.arc(x, y - h * 0.03, h * 0.1, Math.PI, 0); g.fill(); } };
/** Pictures people brought: family photographs, a lake, a house. */
export const NOTE: readonly Draw[] = [
  photo('#cbb58c', '#7d6748', folk(2)), photo('#d3c4a0', '#8c7a57', folk(3)),
  photo('#b9a988', '#8d8064', (g, w, h) => { g.fillStyle = '#5c5038'; g.beginPath(); g.moveTo(0, h * 0.6); g.lineTo(w * 0.35, h * 0.3); g.lineTo(w * 0.6, h * 0.55); g.lineTo(w * 0.8, h * 0.38); g.lineTo(w, h * 0.6); g.fill(); g.fillStyle = '#c9bb95'; g.fillRect(0, h * 0.62, w, h * 0.4); }),
  photo('#c7b48c', '#86704c', (g, w, h) => { g.fillStyle = '#54432e'; g.fillRect(w * 0.3, h * 0.45, w * 0.4, h * 0.4); g.beginPath(); g.moveTo(w * 0.24, h * 0.46); g.lineTo(w * 0.5, h * 0.22); g.lineTo(w * 0.76, h * 0.46); g.fill(); g.fillStyle = '#d9c591'; g.fillRect(w * 0.38, h * 0.55, w * 0.08, h * 0.1); g.fillRect(w * 0.55, h * 0.55, w * 0.08, h * 0.1); }),
  photo('#cdb98f', '#7b6646', folk(1)),
];

// ---- plants --------------------------------------------------------------------------------------------------------------------
const leafGeo = (l: number, w: number, bend: number, up: number): THREE.BufferGeometry => {
  const g = new THREE.PlaneGeometry(w, l, 2, 3).translate(0, l / 2, 0), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const v = p.getY(i) / l, u = p.getX(i), k = Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.9)) ** 0.8; const a = up - bend * v; p.setXYZ(i, u * k, l * v * Math.sin(up - bend * v * 0.5), l * v * Math.cos(up - bend * v * 0.5) - Math.abs(u) * 0.25 * Math.cos(a)); }
  g.computeVertexNormals(); return g;
};
/** Broad-leaved plant in a pot at the origin; s = overall height. */
export function plant(k: Kit, x: number, y: number, z: number, s: number, kind = 0, potS: Surf = S.clay): void {
  k.at(x, y, z, x * 3.1, () => {
    const r = Math.max(0.055, s * 0.17), h = r * 1.5;
    k.turn([[0, 0], [r * 0.72, 0], [r * 0.98, h * 0.84], [r * 1.08, h * 0.85], [r * 1.08, h], [r * 0.96, h], [r * 0.94, h * 0.88]], potS, 0, 0, 0, 18); k.turn([[r * 0.95, h * 0.88], [0, h * 0.91]], S.soil, 0, 0, 0, 14);
    k.many(`plant${kind}`, (b) => {
      const n = [15, 18, 22][kind]!;
      for (let i = 0; i < n; i++) { const a = i * 2.4, t = i / n; if (kind === 0) b.add(leafGeo(0.55 + 0.35 * t, 0.17, 1.5 - t, 1.0 + 0.5 * t), tint(S.leaf, 0.8 + 0.5 * t), T(0, 0.02, 0, a)); else if (kind === 1) b.add(leafGeo(0.95 - 0.3 * t, 0.055, 0.35, 1.2 + 0.3 * t), tint(S.leaf, 0.7 + 0.5 * (i % 3) / 2), T(0.03 * Math.cos(a), 0, 0.03 * Math.sin(a), a)); else { const q = 0.12 + 0.75 * t; b.add(leafGeo(0.2, 0.11, 0.9, 0.7), tint(S.leaf, 0.8 + 0.4 * (i % 2)), T(0.06 * Math.sin(q * 7), q, 0.06 * Math.cos(q * 6), a)); } }
      if (kind === 2) b.add(rod([0, 0, 0], [0.03, 0.9, 0.03], 0.009, 6), { c: [0.12, 0.14, 0.04], r: 0.8, m: 0 });
    }, 0, h * 0.88, 0, 0, [1, 1, 1], 0, 0, [s, s, s]);
  });
}
/** Lettuce head: `c` tints it (red leaf, endive, basil). */
export const lettuce = (k: Kit, x: number, y: number, z: number, s: number, c: P3, ry: number): void => k.many('lettuce', (b) => { for (let i = 0; i < 11; i++) { const t = i / 11; b.add(leafGeo(0.15 - 0.05 * t, 0.12 - 0.03 * t, 1.1 - 0.9 * t, 0.65 + 0.75 * t), { ...S.leaf, c: [0.15 + 0.12 * t, 0.36 + 0.16 * t, 0.05 + 0.03 * t] }, T(0, 0, 0, i * 2.4)); } }, x, y, z, ry, c, 0, 0, [s, s, s]);
/** Tomato vine up a string, 0.62 m at s = 1. */
export const vine = (k: Kit, x: number, y: number, z: number, s: number, ry: number): void => k.many('vine', (b) => {
  b.add(rod([0, 0, 0], [0.01, 0.62, 0], 0.005, 5), { c: [0.12, 0.2, 0.04], r: 0.8, m: 0 });
  for (let i = 0; i < 12; i++) b.add(leafGeo(0.13, 0.085, 1.0, 0.6), tint(S.leaf, 0.9 + 0.5 * (i % 3) / 2), T(0, 0.06 + i * 0.047, 0, i * 2.4));
  for (let i = 0; i < 6; i++) { const a = i * 1.9; b.add(new THREE.SphereGeometry(0.023, 8, 6), { c: i % 3 ? [0.55, 0.045, 0.015] : [0.5, 0.3, 0.04], r: 0.22, m: 0 }, T(0.05 * Math.cos(a), 0.12 + i * 0.075, 0.05 * Math.sin(a))); }
}, x, y, z, ry, [1, 1, 1], 0, 0, [s, s, s]);

// ---- fittings ------------------------------------------------------------------------------------------------------------------
export const DIAL = (lab: string, v: number, red = 0.8): Draw => (g, ww) => {
  const c = ww / 2; g.fillStyle = '#e6d9b4'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill(); g.strokeStyle = '#17120d';
  g.strokeStyle = '#a3301c'; g.lineWidth = ww * 0.045; g.beginPath(); g.arc(c, c, c * 0.8, Math.PI * (0.8 + 1.4 * red), Math.PI * 2.2); g.stroke(); g.strokeStyle = '#17120d';
  for (let q = 0; q <= 20; q++) { const a = Math.PI * (0.8 + (1.4 * q) / 20), l = q % 5 ? 0.1 : 0.2; g.lineWidth = ww * (q % 5 ? 0.01 : 0.022); g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.86, c + Math.sin(a) * c * 0.86); g.lineTo(c + Math.cos(a) * c * (0.86 - l), c + Math.sin(a) * c * (0.86 - l)); g.stroke(); }
  text(g, lab, c, c * 1.46, c * 0.22, '#17120d', { max: c * 1.15 }); const a = Math.PI * (0.8 + 1.4 * v); g.lineWidth = ww * 0.03; g.beginPath(); g.moveTo(c - Math.cos(a) * c * 0.18, c - Math.sin(a) * c * 0.18); g.lineTo(c + Math.cos(a) * c * 0.72, c + Math.sin(a) * c * 0.72); g.stroke(); g.fillStyle = '#17120d'; g.beginPath(); g.arc(c, c, c * 0.08, 0, 7); g.fill();
};
/** Gauge on the plane z = 0. */
export function dial(k: Kit, x: number, y: number, z: number, r: number, lab: string, v: number, s: Surf = S.brass): void {
  k.many(`bezel${s.m}`, (b) => b.add(turn([[1.16, 0], [1.2, 0.1], [1.16, 0.3], [1.0, 0.34], [0.99, 0.12]], 26).rotateX(Math.PI / 2), s), x, y, z, 0, [1, 1, 1], 0, 0, [r, r, r]);
  k.print(2 * r, 2 * r, 380, DIAL(lab, v), x, y, z + r * 0.14, 0, 0, 0, undefined, { r: 0.22 });
}
export const jewel = (k: Kit, x: number, y: number, z: number, c: P3, lit: boolean): void => k.many(lit ? 'jewelOn' : 'jewelOff', (b) => { b.add(turn([[0.015, 0], [0.019, 0.002], [0.018, 0.01], [0.013, 0.012]], 12).rotateX(Math.PI / 2), { c: [1, 0.8, 0.5], r: 0.3, m: 1 }); b.add(new THREE.SphereGeometry(0.0125, 10, 6).translate(0, 0, 0.008), { c: [1, 1, 1], r: 0.2, m: 0, e: lit ? 2.6 : 0 }); }, x, y, z, 0, lit ? c : [c[0] * 0.16, c[1] * 0.16, c[2] * 0.16]);
export const toggle = (k: Kit, x: number, y: number, z: number, up: boolean): void => k.many(up ? 'togUp' : 'togDn', (b) => b.add(turn([[0.013, 0], [0.013, 0.008], [0.005, 0.01], [0.0065, 0.035], [0, 0.038]], 10).rotateX(Math.PI / 2 - (up ? 0.5 : -0.5)), S.galv), x, y, z);
export const knob = (k: Kit, x: number, y: number, z: number, r = 0.022): void => k.many('knob', (b) => { b.add(turn([[1.15, 0], [1.1, 0.25], [0.85, 0.35], [0.8, 1], [0.7, 1.08], [0, 1.1]], 18).rotateX(Math.PI / 2), S.bakeliteBlack); b.add(cut(-0.05, 0.2, 1.08, 0.05, 0.8, 1.13, 0.01), S.china); }, x, y, z, 0, [1, 1, 1], 0, -0.6 + 1.7 * Math.abs(Math.sin(x * 31 + y * 17)), [r, r, r]);
export function wheel(k: Kit, x: number, y: number, z: number, r: number, s: Surf = S.enamelRed, ry = 0, rx = 0): void {
  k.at(x, y, z, ry, () => { const m = T(0, 0, 0, 0, rx); const put = (g: THREE.BufferGeometry, q: Surf): void => k.add(g.applyMatrix4(m), q); put(new THREE.TorusGeometry(r, r * 0.085, 8, 28), s); for (let i = 0; i < 3; i++) put(rod([-r, 0, 0], [r, 0, 0], r * 0.055, 6).rotateZ((i * Math.PI) / 3), s); put(turn([[r * 0.2, -0.02], [r * 0.2, 0.02], [0, 0.03]], 12).rotateX(Math.PI / 2), S.brass); });
}
export function telephone(k: Kit, x: number, y: number, z: number, ry = 0): void {
  k.at(x, y, z, ry, () => {
    k.add(turn([[0.1, 0], [0.105, 0.012], [0.075, 0.05], [0.05, 0.085], [0, 0.088]], 4).rotateY(Math.PI / 4), S.bakeliteBlack); k.add(turn([[0.043, 0], [0.043, 0.008], [0.015, 0.012], [0, 0.012]], 22), S.brass, 0, 0.045, 0.062, 0, 0.95);
    k.pipe([[-0.105, 0.112, 0], [-0.07, 0.142, 0], [0.07, 0.142, 0], [0.105, 0.112, 0]], 0.0145, S.bakeliteBlack, 0.05); for (const s of [-1, 1]) k.turn([[0.031, 0], [0.034, 0.01], [0.022, 0.034], [0, 0.036]], S.bakeliteBlack, s * 0.108, 0.088, 0, 14);
  });
}
/** Ladder tray along x at the origin, length l, hung from `top`: cables lie in it and sag a little. */
export function tray(k: Kit, l: number, w: number, top: number, cables = 6): void {
  if (k.own.has('trays')) return;
  for (const z of [0, w]) k.box(0, 0, z - 0.012, l, 0.06, z + 0.012, S.galv, 0.004);
  const n = Math.max(2, Math.round(l / 0.32)); for (let i = 0; i < n; i++) { const x = (l * (i + 0.5)) / n; k.box(x - 0.012, 0, 0, x + 0.012, 0.014, w, S.galv, 0.002); }
  for (let i = 0; i < cables; i++) { const z = 0.045 + ((w - 0.09) * i) / Math.max(1, cables - 1), r = 0.011 + 0.009 * Math.abs(Math.sin(i * 4.1)), s = [S.rubber, tint(S.greyPaint, 0.6), S.rubber, { c: [0.22, 0.06, 0.03], r: 0.7, m: 0 } as Surf][i % 4]!, p: P3[] = []; for (let q = 0; q <= Math.max(2, Math.round(l / 2.6)); q++) { const N = Math.max(2, Math.round(l / 2.6)); p.push([(l * q) / N, 0.014 + r + 0.004 * (q % 2), z + 0.012 * Math.sin(q * 2.3 + i)]); } k.pipe(p, r, s, 0.5, 6); }
  const h = Math.max(2, Math.round(l / 1.9)); for (let i = 0; i <= h; i++) { const x = 0.1 + ((l - 0.2) * i) / h; for (const z of [0, w]) k.rod([x, 0.03, z], [x, top, z], 0.005, S.galv, 5); }
}
/** Straight service pipe along x with clips every 2 m to the wall behind (z = 0). */
export function run(k: Kit, l: number, y: number, z: number, r: number, s: Surf): void {
  k.rod([0, y, z], [l, y, z], r, s, 12); const n = Math.max(1, Math.round(l / 2)); for (let i = 0; i <= n; i++) { const x = 0.12 + ((l - 0.24) * i) / n; k.add(new THREE.TorusGeometry(r + 0.006, 0.006, 5, 14).rotateY(Math.PI / 2), S.galv, x, y, z); k.box(x - 0.012, y - 0.012, 0, x + 0.012, y + 0.012, z - r, S.galv, 0.002); }
}
/** Steel door leaf hinged at the origin, lying along +x in the plane z = 0 .. t: blast (orange, wheel and dogs) or plain steel. */
export function leaf(k: Kit, w: number, h: number, blast: boolean): void {
  const s = blast ? S.orange : S.greyPaint, t = blast ? 0.13 : 0.05, rv = 'leafRivet';
  k.box(0.01, 0.03, 0.01, w, h, 0.01 + t, s, 0.012);
  if (blast) {
    for (const x of [0.07, w - 0.07]) k.box(x - 0.05, 0.05, 0.01 + t, x + 0.05, h - 0.02, 0.035 + t, tint(s, 1.05), 0.01); for (const y of [0.09, h * 0.5, h - 0.08]) k.box(0.03, y - 0.055, 0.01 + t, w - 0.02, y + 0.055, 0.035 + t, tint(s, 1.05), 0.01);
    for (const y of [0.35, h * 0.72]) { k.box(-0.05, y - 0.09, -0.02, 0.1, y + 0.09, t + 0.05, tint(S.orange, 0.7), 0.02); }
    wheel(k, w * 0.56, h * 0.5 + 0.02, t + 0.13, Math.min(0.21, w * 0.2), S.greyPaint); k.rod([w * 0.56, h * 0.5 + 0.02, t], [w * 0.56, h * 0.5 + 0.02, t + 0.13], 0.024, S.galv);
    for (const y of [0.45, h * 0.86]) { k.rod([w * 0.56, y, t + 0.05], [w + 0.03, y, t + 0.05], 0.017, S.galv); k.box(w - 0.13, y - 0.05, t + 0.03, w - 0.03, y + 0.05, t + 0.08, tint(S.greyPaint, 0.8)); } k.rod([w * 0.56, 0.45, t + 0.06], [w * 0.56, h * 0.86, t + 0.06], 0.014, S.galv);
  } else { k.rod([w - 0.1, h * 0.48, t + 0.05], [w - 0.1, h * 0.55, t + 0.05], 0.013, S.brass); for (const y of [h * 0.48, h * 0.55]) k.rod([w - 0.1, y, t], [w - 0.1, y, t + 0.05], 0.01, S.brass); k.box(0.1, 0.12, t + 0.008, w - 0.1, 0.32, t + 0.016, S.galv); }
  for (let y = 0.12; y < h - 0.05; y += blast ? 0.16 : 0.22) for (const x of [0.035, w - 0.03]) k.many(rv, (b) => b.add(rivet(0.012), tint(S.greyPaint, 1.2)), x, y, 0.01 + t + (blast ? 0.025 : 0));
}
