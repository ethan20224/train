import * as THREE from 'three';
import { SUN_DIRECTION, type Vec3 } from '../../layout';
import { vadd, vcross, vdot, vlen, vnorm, vscale, vsub, type V2, type V3 } from './kit';

/**
 * Shared helpers for the living parts of the interior (maple, ferns, flowers, water): a seeded generator, value noise,
 * smooth curves and an indexed skinner for branches and stems. Pure and deterministic (tests build everything in node).
 */

// TODO(merge): identical to FLAGSHIP_ROOF_SUN in src/layout.ts on branch `flagship`; import it from there after the merge.
/** Art-directed roof sun of the glass-roofed towers: the compass direction of SUN_DIRECTION, 48 deg up. */
export const FLAGSHIP_ROOF_SUN = ((): { azimuth: number; elevation: number; direction: Vec3 } => {
  const azimuth = Math.atan2(SUN_DIRECTION[0], SUN_DIRECTION[2]);
  const elevation = (48 * Math.PI) / 180;
  const c = Math.cos(elevation);
  return { azimuth, elevation, direction: [c * Math.sin(azimuth), Math.sin(elevation), c * Math.cos(azimuth)] };
})();

/** Seeded generator (mulberry32): same seed, same plant, on every machine. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash3 = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483629);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const fade = (t: number): number => t * t * (3 - 2 * t);
/** Smooth value noise in 0..1 (hot: no closures). */
export function noise3(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const u = fade(x - i), v = fade(y - j), w = fade(z - k);
  const a0 = hash3(i, j, k), a1 = hash3(i, j + 1, k), b0 = hash3(i, j, k + 1), b1 = hash3(i, j + 1, k + 1);
  const x00 = a0 + (hash3(i + 1, j, k) - a0) * u;
  const x10 = a1 + (hash3(i + 1, j + 1, k) - a1) * u;
  const x01 = b0 + (hash3(i + 1, j, k + 1) - b0) * u;
  const x11 = b1 + (hash3(i + 1, j + 1, k + 1) - b1) * u;
  const y0 = x00 + (x10 - x00) * v;
  return y0 + (x01 + (x11 - x01) * v - y0) * w;
}
export const fbm3 = (x: number, y: number, z: number, octaves = 3): number => {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let k = 0; k < octaves; k++) {
    s += a * noise3(x * f, y * f, z * f);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
};
export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smoothstep = (a: number, b: number, t: number): number => fade(clamp01((t - a) / (b - a)));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Centripetal-free uniform Catmull-Rom through `pts`, resampled at about `step` metres. Extra channels follow along. */
export function resample(pts: number[][], step: number): number[][] {
  const n = pts.length;
  const at = (k: number): number[] => pts[Math.max(0, Math.min(n - 1, k))]!;
  const fine: number[][] = [];
  for (let k = 0; k + 1 < n; k++) {
    const a = at(k - 1), b = at(k), c = at(k + 1), d = at(k + 2);
    for (let j = 0; j < 24; j++) {
      const t = j / 24;
      fine.push(b.map((_, i) => {
        const p0 = a[i]!, p1 = b[i]!, p2 = c[i]!, p3 = d[i]!;
        return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      }));
    }
  }
  fine.push([...pts[n - 1]!]);
  const seg = (a: number[], b: number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  let total = 0;
  for (let k = 1; k < fine.length; k++) total += seg(fine[k]!, fine[k - 1]!);
  const m = Math.max(1, Math.round(total / step));
  const out: number[][] = [[...fine[0]!]];
  let acc = 0;
  let next = 1;
  for (let k = 1; k < fine.length && next < m; k++) {
    const d = seg(fine[k]!, fine[k - 1]!);
    while (next < m && acc + d >= (total * next) / m) {
      const t = ((total * next) / m - acc) / (d || 1);
      out.push(fine[k]!.map((v, i) => mix(fine[k - 1]![i]!, v, t)));
      next++;
    }
    acc += d;
  }
  out.push([...fine[fine.length - 1]!]);
  return out;
}

/** Indexed triangle soup for organic meshes, with optional extra channels. */
export class Mesher {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly u: number[] = [];
  readonly c: number[] = [];
  readonly i: number[] = [];

  vert(p: V3, n: V3, uv: V2, c?: V3): number {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.u.push(uv[0], uv[1]);
    if (c) this.c.push(c[0], c[1], c[2]);
    return this.p.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.i.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.i.push(a, b, c, a, c, d);
  }

  get triangles(): number {
    return this.i.length / 3;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    const count = this.p.length / 3;
    g.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

export interface SkinOptions {
  /** Segments around. */
  seg: number;
  /** Metres per texture repeat (both ways; the repeats around are a whole number, so the bark never shows a seam). */
  tile: number;
  /** Radius multiplier by (angle, distance along): root flare, burls. */
  shape?: (angle: number, s: number) => number;
  /** Per-vertex colour by distance along. */
  colour?: (s: number) => V3;
}

/** Skins a polyline with per-point radii as a smooth tube (parallel-transported frames); a tapered tip closes itself. */
export function skin(m: Mesher, pts: readonly V3[], radii: readonly number[], o: SkinOptions): void {
  const n = pts.length;
  if (n < 2) return;
  const tan = (k: number): V3 => vnorm(vsub(pts[Math.min(n - 1, k + 1)]!, pts[Math.max(0, k - 1)]!));
  let t = tan(0);
  let side = vcross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t);
  side = vnorm(side);
  const around = Math.max(1, Math.round((2 * Math.PI * radii[0]!) / o.tile));
  let s = 0;
  const first = m.p.length / 3;
  for (let k = 0; k < n; k++) {
    if (k) s += vlen(vsub(pts[k]!, pts[k - 1]!));
    t = tan(k);
    side = vsub(side, vscale(t, vdot(side, t)));
    side = vlen(side) < 1e-6 ? vnorm(vcross(t, [0.3, 0.1, 0.9])) : vnorm(side);
    const up = vcross(t, side);
    const slope = (radii[Math.min(n - 1, k + 1)]! - radii[Math.max(0, k - 1)]!) / (vlen(vsub(pts[Math.min(n - 1, k + 1)]!, pts[Math.max(0, k - 1)]!)) || 1);
    const col = o.colour?.(s);
    for (let j = 0; j <= o.seg; j++) {
      const a = (j / o.seg) * Math.PI * 2;
      const dir = vadd(vscale(side, Math.cos(a)), vscale(up, Math.sin(a)));
      const r = radii[k]! * (o.shape ? o.shape(a, s) : 1);
      m.vert(vadd(pts[k]!, vscale(dir, r)), vnorm(vadd(dir, vscale(t, -slope))), [(j / o.seg) * around, s / o.tile], col);
    }
  }
  const w = o.seg + 1;
  for (let k = 0; k + 1 < n; k++) for (let j = 0; j < o.seg; j++) {
    const a = first + k * w + j;
    m.quad(a, a + 1, a + w + 1, a + w);
  }
}
