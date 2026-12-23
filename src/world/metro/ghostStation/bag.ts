import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../../concourse/geo';

/** Surface of a prop (see `propMaterial`): linear albedo, roughness, metalness, grain. */
export interface Surf { c: readonly [number, number, number]; rough: number; metal?: number; grain?: 0 | 1 | 2 | 3 }
const s = (c: readonly [number, number, number], rough: number, grain: 0 | 1 | 2 | 3 = 0, metal = 0): Surf => ({ c, rough, grain, metal });
export const SURF = {
  stone: s([0.46, 0.41, 0.32], 0.7, 3), stoneDark: s([0.16, 0.14, 0.11], 0.85, 3), plaster: s([0.34, 0.29, 0.21], 0.9, 3),
  ballast: s([0.085, 0.072, 0.056], 0.98, 3), brick: s([0.27, 0.125, 0.08], 0.9, 3), paint: s([0.6, 0.57, 0.48], 0.75, 3),
  glazeCream: s([0.70, 0.62, 0.46], 0.2), glazeGreen: s([0.028, 0.1, 0.06], 0.16),
  iron: s([0.035, 0.033, 0.03], 0.55), ironRust: s([0.13, 0.062, 0.034], 0.85, 3), ironGreen: s([0.075, 0.12, 0.085], 0.5),
  rail: s([0.19, 0.12, 0.085], 0.5, 0, 0.6), bronze: s([0.42, 0.26, 0.12], 0.36, 0, 0.92), brass: s([0.62, 0.42, 0.18], 0.28, 0, 0.95), steel: s([0.4, 0.39, 0.36], 0.4, 0, 0.9),
  woodRaw: s([0.44, 0.32, 0.185], 0.78, 1), woodGrey: s([0.22, 0.18, 0.125], 0.85, 1), woodDark: s([0.17, 0.09, 0.045], 0.42, 1), varnish: s([0.33, 0.15, 0.058], 0.24, 1),
  carRed: s([0.2, 0.034, 0.024], 0.26, 1), carCream: s([0.52, 0.44, 0.29], 0.36, 1), carRoof: s([0.09, 0.08, 0.065], 0.8, 3), ceiling: s([0.58, 0.52, 0.38], 0.5, 1),
  wool: s([0.2, 0.22, 0.18], 0.95, 2), woolBrown: s([0.24, 0.155, 0.095], 0.95, 2), woolNavy: s([0.055, 0.075, 0.125], 0.95, 2), tweed: s([0.27, 0.22, 0.15], 0.95, 2), woolRed: s([0.3, 0.05, 0.04], 0.95, 2),
  linen: s([0.62, 0.57, 0.46], 0.92, 2), ticking: s([0.4, 0.37, 0.31], 0.92, 2), canvas: s([0.26, 0.22, 0.135], 0.93, 2), hessian: s([0.42, 0.33, 0.2], 0.97, 2), leather: s([0.115, 0.055, 0.026], 0.5), rattan: s([0.4, 0.27, 0.12], 0.5, 2),
  enamel: s([0.72, 0.7, 0.62], 0.16), enamelBlue: s([0.03, 0.06, 0.16], 0.18), china: s([0.75, 0.72, 0.64], 0.14), tea: s([0.055, 0.022, 0.008], 0.08),
  card: s([0.33, 0.235, 0.13], 0.92), paper: s([0.6, 0.54, 0.4], 0.92), black: s([0.012, 0.011, 0.01], 0.4), glassDark: s([0.012, 0.016, 0.018], 0.12), opal: s([0.55, 0.52, 0.44], 0.2), string: s([0.35, 0.28, 0.17], 0.95),
  bottleGreen: s([0.02, 0.07, 0.035], 0.08), bottleBrown: s([0.07, 0.026, 0.008], 0.08), crossGreen: s([0.02, 0.13, 0.06], 0.4), lampRed: s([0.3, 0.012, 0.01], 0.12),
  flame: s([4.2, 2.3, 0.95], 1), flameLow: s([3.0, 1.55, 0.58], 1),
} as const satisfies Record<string, Surf>;
export const tint = (a: Surf, k: number): Surf => ({ ...a, c: [a.c[0] * k, a.c[1] * k, a.c[2] * k] });

const rnd = rng(1910);
/** Merges parts of one material: vertex colour, surface attributes, and uvs in metres with the grain along each part's longest side. */
export class PropBag {
  private readonly parts: THREE.BufferGeometry[] = [];
  add(src: THREE.BufferGeometry, surf: Surf, m?: THREE.Matrix4): this {
    const g = src.index ? src.toNonIndexed() : src.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.computeBoundingBox();
    const p = g.getAttribute('position'), n = p.count, b = g.boundingBox!.getSize(new THREE.Vector3());
    const size = [b.x, b.y, b.z], long = size.indexOf(Math.max(...size));
    const uv = new Float32Array(n * 2), col = new Float32Array(n * 3), sf = new Float32Array(n * 4);
    const seed = rnd(), k = surf.c[0] > 1.2 ? 1 : 0.92 + 0.16 * rnd();
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let i = 0; i + 2 < n; i += 3) {
      A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, i + 1).sub(A); C.fromBufferAttribute(p, i + 2).sub(A);
      const N = B.cross(C), a = [Math.abs(N.x), Math.abs(N.y), Math.abs(N.z)], face = a.indexOf(Math.max(...a));
      const rest = [0, 1, 2].filter((q) => q !== face), v = rest.includes(long) ? long : rest[1]!, u = rest.find((q) => q !== v)!;
      for (let j = i; j < i + 3; j++) { uv[j * 2] = p.getComponent(j, u); uv[j * 2 + 1] = p.getComponent(j, v); }
    }
    for (let i = 0; i < n; i++) { col.set([surf.c[0] * k, surf.c[1] * k, surf.c[2] * k], i * 3); sf.set([surf.rough, surf.metal ?? 0, surf.grain ?? 0, seed], i * 4); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(sf, 4));
    if (m) g.applyMatrix4(m);
    this.parts.push(g);
    return this;
  }
  /** Copies everything added by `fn` (built round the origin) to each placement. */
  stamp(at: readonly THREE.Matrix4[], fn: (b: PropBag) => void): this {
    const one = new PropBag();
    fn(one);
    const g = one.merge();
    for (const m of at) this.parts.push(g.clone().applyMatrix4(m));
    return this;
  }
  merge(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false);
    if (!g) throw new Error('PropBag: nothing to merge');
    this.parts.length = 0;
    return g;
  }
}

// ---- shapes (metres) ------------------------------------------------------------------------------------------------------------
export const T = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
/** Box from min to max corner with eased edges. */
export function block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.004): THREE.BufferGeometry {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  return new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w * 0.45, h * 0.45, d * 0.45)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}
/** Plain box: for parts whose edges are never seen close. */
export function slab(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}
export const turn = (pts: ReadonlyArray<readonly [number, number]>, seg = 20): THREE.BufferGeometry => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg);
export const rod = (r: number, len: number, seg = 10): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, len, seg);
export function pipe(pts: ReadonlyArray<readonly [number, number, number]>, r: number, seg = 6, steps = 0): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(c, steps || (pts.length - 1) * 5, r, seg);
}
/** A stuffed or folded thing: a box with well-rounded edges and an uneven surface. */
export function soft(w: number, h: number, d: number, amp: number, seed: number, seg: readonly [number, number, number] = [10, 3, 6], round = 0.5): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, ...seg), p = g.getAttribute('position'), v = new THREE.Vector3();
  const r = Math.min(w, h, d) * round, c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(THREE.MathUtils.clamp(v.x, -w / 2 + r, w / 2 - r), THREE.MathUtils.clamp(v.y, -h / 2 + r, h / 2 - r), THREE.MathUtils.clamp(v.z, -d / 2 + r, d / 2 - r));
    const n = v.clone().sub(c).normalize();
    v.copy(c).addScaledVector(n, r + amp * (Math.sin(v.x * 23 + seed * 7) * Math.sin(v.z * 19 + seed * 3) + 0.6 * Math.sin(v.x * 41 - v.z * 31 + seed)));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
