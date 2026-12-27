import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { InteriorMatName, InteriorMaterials } from './materials';

/**
 * Flagship interior kit (Phase 3 Task 1): the geometry accumulator and solid primitives generalised from the Phase 0
 * lab (src/flagship/lab/labRoom.ts), in the train's local frame (x across, y above the rail top, z from the nose).
 *
 * Hygiene rules the bake relies on (tested by scripts/flagship-interior-test.ts):
 *   - every polygon is oriented from a hint, so winding and normals never disagree;
 *   - faces that rest against something are never emitted (`omit` lists / `keep` predicates);
 *   - no coplanar overlaps, no sliver triangles (long thin quads are subdivided);
 *   - vertex-baked parts (trim, hardware, glass) keep every edge <= 0.25 m;
 *   - one mesh per (part, material), tagged `userData.mat` (InteriorMatName) and `userData.bake`.
 */

export type V3 = [number, number, number];
export type V2 = [number, number];
export type BakeTag = 'lightmap' | 'vertex' | 'leaf';

export const vsub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vadd = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vscale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const vdot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vcross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vlen = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const vnorm = (a: V3): V3 => vscale(a, 1 / (vlen(a) || 1));
export const vavg = (pts: V3[]): V3 => vscale(pts.reduce((s, p) => vadd(s, p), [0, 0, 0] as V3), 1 / pts.length);
export const vlerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP: V3 = [0, 1, 0];
export const DOWN: V3 = [0, -1, 0];

const MIN_AREA = 1e-8;
const MAX_STRIP_RATIO = 300;

interface Vtx {
  p: V3;
  n: V3;
  uv?: V2;
}

/**
 * Triangle accumulator with two channels: `flat` (UVs from the library's world projection) and `explicit` (analytic UVs:
 * curved walls, grain-aligned panels and boards). Quads are subdivided so thin strips never make slivers and, for
 * vertex-baked parts, so no edge exceeds `maxEdge`.
 */
export class Acc {
  readonly fp: number[] = [];
  readonly fn: number[] = [];
  readonly ep: number[] = [];
  readonly en: number[] = [];
  readonly eu: number[] = [];
  maxEdge = Infinity;
  /** Flat faces get vertical-grain UVs (grain along y) instead of the world projection. */
  vertical = false;

  constructor(readonly tile: number) {}

  private static normalOf(pts: V3[]): V3 | null {
    let best: V3 | null = null;
    for (let i = 1; i < pts.length - 1; i++) {
      const c = vcross(vsub(pts[i]!, pts[0]!), vsub(pts[i + 1]!, pts[0]!));
      if (!best || vlen(c) > vlen(best)) best = c;
    }
    return best && vlen(best) > 1e-12 ? vnorm(best) : null;
  }

  private vgUV(p: V3, n: V3): V2 {
    const t = this.tile;
    const ax = Math.abs(n[0]);
    const ay = Math.abs(n[1]);
    const az = Math.abs(n[2]);
    if (ay >= ax && ay >= az) return [p[2] / t, p[0] / t];
    if (ax >= az) return [p[1] / t, p[2] / t];
    return [p[1] / t, p[0] / t];
  }

  private push(a: Vtx, b: Vtx, c: Vtx, explicit: boolean): void {
    if (vlen(vcross(vsub(b.p, a.p), vsub(c.p, a.p))) / 2 < MIN_AREA) return;
    if (this.maxEdge < Infinity) {
      const eab = vlen(vsub(a.p, b.p));
      const ebc = vlen(vsub(b.p, c.p));
      const eca = vlen(vsub(c.p, a.p));
      const m = Math.max(eab, ebc, eca);
      if (m > this.maxEdge * 1.0001) {
        const mid = (u: Vtx, v: Vtx): Vtx => ({
          p: vlerp(u.p, v.p, 0.5),
          n: vnorm(vlerp(u.n, v.n, 0.5)),
          uv: u.uv && v.uv ? [(u.uv[0] + v.uv[0]) / 2, (u.uv[1] + v.uv[1]) / 2] : undefined,
        });
        if (m === eab) {
          const x = mid(a, b);
          this.push(a, x, c, explicit);
          this.push(x, b, c, explicit);
        } else if (m === ebc) {
          const x = mid(b, c);
          this.push(a, b, x, explicit);
          this.push(a, x, c, explicit);
        } else {
          const x = mid(c, a);
          this.push(a, b, x, explicit);
          this.push(x, b, c, explicit);
        }
        return;
      }
    }
    for (const v of [a, b, c]) {
      if (explicit) {
        this.ep.push(v.p[0], v.p[1], v.p[2]);
        this.en.push(v.n[0], v.n[1], v.n[2]);
        this.eu.push(v.uv![0], v.uv![1]);
      } else {
        this.fp.push(v.p[0], v.p[1], v.p[2]);
        this.fn.push(v.n[0], v.n[1], v.n[2]);
      }
    }
  }

  private fill(input: Vtx[], hint: V3, explicit: boolean, keepNormals: boolean): void {
    const n0 = Acc.normalOf(input.map((v) => v.p));
    if (!n0) return;
    const flip = vdot(n0, hint) < 0;
    const fn = flip ? vscale(n0, -1) : n0;
    const vs = (flip ? [...input].reverse() : [...input]).map((v) => ({ p: v.p, n: keepNormals ? v.n : fn, uv: v.uv }));
    if (this.vertical && !explicit) {
      explicit = true;
      for (const v of vs) v.uv = this.vgUV(v.p, fn);
    }
    if (vs.length !== 4) {
      for (let i = 1; i < vs.length - 1; i++) this.push(vs[0]!, vs[i]!, vs[i + 1]!, explicit);
      return;
    }
    const [a, b, c, d] = vs as [Vtx, Vtx, Vtx, Vtx];
    const la = (vlen(vsub(b.p, a.p)) + vlen(vsub(c.p, d.p))) / 2;
    const lb = (vlen(vsub(d.p, a.p)) + vlen(vsub(c.p, b.p))) / 2;
    if (la < 1e-9 || lb < 1e-9) {
      this.push(a, b, c, explicit);
      this.push(a, c, d, explicit);
      return;
    }
    let na = Math.max(1, Math.ceil(la / this.maxEdge - 1e-9));
    let nb = Math.max(1, Math.ceil(lb / this.maxEdge - 1e-9));
    while (la / na / (lb / nb) > MAX_STRIP_RATIO) na++;
    while (lb / nb / (la / na) > MAX_STRIP_RATIO) nb++;
    if (na === 1 && nb === 1) {
      this.push(a, b, c, explicit);
      this.push(a, c, d, explicit);
      return;
    }
    const at = (s: number, t: number): Vtx => {
      const ab = vlerp(a.p, b.p, s);
      const dc = vlerp(d.p, c.p, s);
      const nab = vlerp(a.n, b.n, s);
      const ndc = vlerp(d.n, c.n, s);
      let uv: V2 | undefined;
      if (a.uv && b.uv && c.uv && d.uv) {
        const u0: V2 = [a.uv[0] + (b.uv[0] - a.uv[0]) * s, a.uv[1] + (b.uv[1] - a.uv[1]) * s];
        const u1: V2 = [d.uv[0] + (c.uv[0] - d.uv[0]) * s, d.uv[1] + (c.uv[1] - d.uv[1]) * s];
        uv = [u0[0] + (u1[0] - u0[0]) * t, u0[1] + (u1[1] - u0[1]) * t];
      }
      return { p: vlerp(ab, dc, t), n: vnorm(vlerp(nab, ndc, t)), uv };
    };
    for (let i = 0; i < na; i++) {
      for (let j = 0; j < nb; j++) {
        const v00 = at(i / na, j / nb);
        const v10 = at((i + 1) / na, j / nb);
        const v11 = at((i + 1) / na, (j + 1) / nb);
        const v01 = at(i / na, (j + 1) / nb);
        this.push(v00, v10, v11, explicit);
        this.push(v00, v11, v01, explicit);
      }
    }
  }

  /** Flat-shaded convex planar polygon whose normal has a positive dot with `hint`. */
  poly(pts: V3[], hint: V3): void {
    this.fill(pts.map((p) => ({ p, n: UP })), hint, false, false);
  }

  /** Polygon with explicit UVs (and optional per-vertex normals), oriented from `hint`. */
  uvPoly(pts: V3[], uvs: V2[], hint: V3, nors?: V3[]): void {
    this.fill(pts.map((p, i) => ({ p, n: nors ? nors[i]! : UP, uv: uvs[i]! })), hint, true, !!nors);
  }

  get triangles(): number {
    return (this.fp.length + this.ep.length) / 9;
  }

  build(applyWorldUVs: (g: THREE.BufferGeometry, tile: number) => THREE.BufferGeometry): THREE.BufferGeometry | null {
    const parts: THREE.BufferGeometry[] = [];
    if (this.fp.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.fp, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.fn, 3));
      parts.push(applyWorldUVs(g, this.tile));
    }
    if (this.ep.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.ep, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.en, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.eu, 2));
      parts.push(g);
    }
    if (parts.length === 0) return null;
    const merged = parts.length === 1 ? parts[0]! : mergeGeometries(parts, false);
    if (!merged) throw new Error('interior kit: could not merge geometry parts');
    return merged;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Parts: named accumulators -> tagged meshes
// ---------------------------------------------------------------------------------------------------------------
export class Parts {
  private readonly map = new Map<string, { mat: InteriorMatName; acc: Acc; bake: BakeTag }>();
  constructor(readonly mats: InteriorMaterials, readonly prefix: string) {}

  /** The accumulator for (name, material); vertex-baked parts subdivide to 0.25 m edges. */
  get(name: string, mat: InteriorMatName, bake: BakeTag): Acc {
    const key = `${this.prefix}:${name}`;
    let p = this.map.get(key);
    if (!p) {
      const acc = new Acc(this.mats.tile(mat));
      if (bake === 'vertex') acc.maxEdge = 0.25;
      p = { mat, acc, bake };
      this.map.set(key, p);
    } else if (p.mat !== mat || p.bake !== bake) throw new Error(`interior part ${key} reused with a different material / bake`);
    return p.acc;
  }

  meshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [name, { mat, acc, bake }] of this.map) {
      const geo = acc.build((g, t) => this.mats.lib.applyWorldUVs(g, t));
      if (!geo) continue;
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.mats.get(mat));
      mesh.name = name;
      mesh.userData.mat = mat;
      mesh.userData.bake = bake;
      mesh.matrixAutoUpdate = false;
      out.push(mesh);
    }
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Solid primitives. `omit` lists faces that rest against something and are never emitted.
// ---------------------------------------------------------------------------------------------------------------
export type Face = 'x-' | 'x+' | 'y-' | 'y+' | 'z-' | 'z+';

/** Hexahedron from 8 points: bottom 0..3 (cyclic), top 4..7 above them. Face indices: 0 bottom, 1 top, 2..5 sides. */
export function hexa(acc: Acc, p: V3[], omitIdx: number[] = []): void {
  const c = vavg(p);
  const faces = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  faces.forEach((f, k) => {
    if (omitIdx.includes(k)) return;
    const pts = f.map((i) => p[i]!);
    acc.poly(pts, vsub(vavg(pts), c));
  });
}

export function box(acc: Acc, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, omit: Face[] = []): void {
  const omitIdx: number[] = [];
  if (omit.includes('y-')) omitIdx.push(0);
  if (omit.includes('y+')) omitIdx.push(1);
  if (omit.includes('z-')) omitIdx.push(2);
  if (omit.includes('x+')) omitIdx.push(3);
  if (omit.includes('z+')) omitIdx.push(4);
  if (omit.includes('x-')) omitIdx.push(5);
  hexa(acc, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], omitIdx);
}

/** Axis-aligned box with chamfered edges; omitted faces are extended by the chamfer so the rest meets the bounds. */
export function cbox(acc: Acc, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number, omit: Face[] = []): void {
  const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)];
  const hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
  const cc = Math.min(c, (hi[0]! - lo[0]!) / 2.2, (hi[1]! - lo[1]!) / 2.2, (hi[2]! - lo[2]!) / 2.2);
  const om = (a: number, s: number): boolean => omit.includes(`${'xyz'[a]}${s ? '+' : '-'}` as Face);
  for (let a = 0; a < 3; a++) {
    if (om(a, 0)) lo[a] = lo[a]! - cc;
    if (om(a, 1)) hi[a] = hi[a]! + cc;
  }
  const pt = (s: number[], a: number): V3 => {
    const p: number[] = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const full = s[k] ? hi[k]! : lo[k]!;
      p[k] = k === a ? full : s[k] ? hi[k]! - cc : lo[k]! + cc;
    }
    return p as V3;
  };
  const e = (k: number, sign: number): V3 => {
    const v: V3 = [0, 0, 0];
    v[k] = sign;
    return v;
  };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3;
    const d = (a + 2) % 3;
    for (let sa = 0; sa < 2; sa++) {
      if (om(a, sa)) continue;
      const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([sb, sd]) => {
        const s = [0, 0, 0];
        s[a] = sa;
        s[b] = sb!;
        s[d] = sd!;
        return pt(s, a);
      });
      acc.poly(corners, e(a, sa ? 1 : -1));
    }
  }
  for (let a = 0; a < 3; a++) {
    for (let b = a + 1; b < 3; b++) {
      const t = 3 - a - b;
      for (let sa = 0; sa < 2; sa++) {
        for (let sb = 0; sb < 2; sb++) {
          if (om(a, sa) || om(b, sb)) continue;
          const s0 = [0, 0, 0];
          s0[a] = sa;
          s0[b] = sb;
          s0[t] = 0;
          const s1 = [...s0];
          s1[t] = 1;
          acc.poly([pt(s0, a), pt(s1, a), pt(s1, b), pt(s0, b)], vadd(e(a, sa ? 1 : -1), e(b, sb ? 1 : -1)));
        }
      }
    }
  }
  for (let sx = 0; sx < 2; sx++) {
    for (let sy = 0; sy < 2; sy++) {
      for (let sz = 0; sz < 2; sz++) {
        if (om(0, sx) || om(1, sy) || om(2, sz)) continue;
        const s = [sx, sy, sz];
        acc.poly([pt(s, 0), pt(s, 1), pt(s, 2)], [sx ? 1 : -1, sy ? 1 : -1, sz ? 1 : -1]);
      }
    }
  }
}

/** Rectangular-section bar between two points (handrails, numeral strokes). Face indices as hexa (0/1 = ends... see below). */
export function bar(acc: Acc, a: V3, b: V3, w: number, h: number, omitIdx: number[] = [], upHint: V3 = UP): void {
  const dir = vnorm(vsub(b, a));
  let side = vcross(upHint, dir);
  if (vlen(side) < 1e-6) side = vcross([1, 0, 0], dir);
  side = vnorm(side);
  const up = vnorm(vcross(dir, side));
  const sec = (o: V3): V3[] => [
    vadd(o, vadd(vscale(side, -w / 2), vscale(up, -h / 2))),
    vadd(o, vadd(vscale(side, w / 2), vscale(up, -h / 2))),
    vadd(o, vadd(vscale(side, w / 2), vscale(up, h / 2))),
    vadd(o, vadd(vscale(side, -w / 2), vscale(up, h / 2))),
  ];
  hexa(acc, [...sec(a), ...sec(b)], omitIdx);
}

/** Round bar (n-gon tube) between two points; `caps` closes the ends. */
export function tube(acc: Acc, a: V3, b: V3, r: number, n = 8, caps: [boolean, boolean] = [true, true]): void {
  const dir = vnorm(vsub(b, a));
  let side = vcross(UP, dir);
  if (vlen(side) < 1e-6) side = vcross([1, 0, 0], dir);
  side = vnorm(side);
  const up = vnorm(vcross(dir, side));
  const ring = (o: V3): { p: V3; n: V3 }[] =>
    Array.from({ length: n }, (_, k) => {
      const t = (k / n) * Math.PI * 2;
      const nn = vadd(vscale(side, Math.cos(t)), vscale(up, Math.sin(t)));
      return { p: vadd(o, vscale(nn, r)), n: nn };
    });
  const ra = ring(a);
  const rb = ring(b);
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    const pts = [ra[k]!.p, ra[k1]!.p, rb[k1]!.p, rb[k]!.p];
    const nors = [ra[k]!.n, ra[k1]!.n, rb[k1]!.n, rb[k]!.n];
    acc.uvPoly(pts, [[0, 0], [1, 0], [1, 1], [0, 1]], vavg(nors), nors);
  }
  if (caps[0]) acc.poly(ra.map((v) => v.p), vscale(dir, -1));
  if (caps[1]) acc.poly(rb.map((v) => v.p), dir);
}

function dropCollinear(pts: V2[]): V2[] {
  const out: V2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n]!;
    const b = pts[i]!;
    const c = pts[(i + 1) % n]!;
    if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-9) out.push(b);
  }
  return out;
}

export type Keep = (centroid: V3, normal: V3) => boolean;
/**
 * Extrudes a 2D profile along a third axis: `map(u, v, t)` places profile point (u, v) at parameter t. Side faces are
 * quads, caps triangulated; a face is dropped when `keep` returns false (backs against walls, bottoms on floors).
 */
export function extrude(acc: Acc, profile: V2[], map: (u: number, v: number, t: number) => V3, t0: number, t1: number, keep: Keep = () => true): void {
  const pts = dropCollinear(profile);
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const ccw = area2 > 0;
  const o = map(0, 0, 0);
  const dirT = vnorm(vsub(map(0, 0, 1), o));
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    let nu = b[1] - a[1];
    let nv = -(b[0] - a[0]);
    if (!ccw) {
      nu = -nu;
      nv = -nv;
    }
    const hint = vnorm(vsub(map(nu, nv, 0), o));
    const quad = [map(a[0], a[1], t0), map(b[0], b[1], t0), map(b[0], b[1], t1), map(a[0], a[1], t1)];
    if (keep(vavg(quad), hint)) acc.poly(quad, hint);
  }
  const contour = pts.map(([u, v]) => new THREE.Vector2(u, v));
  const idx = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const [tt, sign] of [[t0, -1], [t1, 1]] as const) {
    const hint = vscale(dirT, sign);
    for (const tri of idx) {
      const q = tri.map((k) => map(pts[k]![0], pts[k]![1], tt));
      if (keep(vavg(q), hint)) acc.poly(q, hint);
    }
  }
}

export const uniqSorted = (v: number[], eps = 1e-6): number[] => {
  const s = [...v].sort((a, b) => a - b);
  return s.filter((x, i) => i === 0 || x - s[i - 1]! > eps);
};

/** Points of a rounded rectangle [u0, u1] x [v0, v1] (counter-clockwise from the bottom-left corner arc). */
export function roundedRect(u0: number, u1: number, v0: number, v1: number, r: number, steps = 4): V2[] {
  const rr = Math.max(0, Math.min(r, (u1 - u0) / 2 - 1e-4, (v1 - v0) / 2 - 1e-4));
  if (rr < 1e-4) return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const out: V2[] = [];
  const corner = (cu: number, cv: number, a0: number): void => {
    for (let k = 0; k <= steps; k++) {
      const a = a0 + (k / steps) * (Math.PI / 2);
      out.push([cu + rr * Math.cos(a), cv + rr * Math.sin(a)]);
    }
  };
  corner(u0 + rr, v0 + rr, Math.PI);
  corner(u1 - rr, v0 + rr, -Math.PI / 2);
  corner(u1 - rr, v1 - rr, 0);
  corner(u0 + rr, v1 - rr, Math.PI / 2);
  return out;
}

/**
 * A flat frame face between an outer rectangle and an inner rounded rectangle, built in a (u, v) parameter space and
 * placed by `map`: four straight bands (quads, subdivided cleanly) and four corner fans from the outer corners.
 */
export function frameFace(acc: Acc, map: (u: number, v: number) => V3, outer: [number, number, number, number], inner: [number, number, number, number], r: number, hint: (p: V3) => V3, steps = 4): void {
  const [U0, U1, V0, V1] = outer;
  const [u0, u1, v0, v1] = inner;
  const rr = Math.max(0, Math.min(r, (u1 - u0) / 2 - 1e-4, (v1 - v0) / 2 - 1e-4));
  const q = (pts: V2[]): void => {
    const p3 = pts.map(([u, v]) => map(u, v));
    acc.poly(p3, hint(vavg(p3)));
  };
  // bands: bottom, top (full inner straight length), left, right
  q([[u0 + rr, V0], [u1 - rr, V0], [u1 - rr, v0], [u0 + rr, v0]]);
  q([[u0 + rr, v1], [u1 - rr, v1], [u1 - rr, V1], [u0 + rr, V1]]);
  q([[U0, v0 + rr], [u0, v0 + rr], [u0, v1 - rr], [U0, v1 - rr]]);
  q([[u1, v0 + rr], [U1, v0 + rr], [U1, v1 - rr], [u1, v1 - rr]]);
  // corners: a fan from the outer corner over the inner arc, plus the two triangles to the band ends
  const corner = (cu: number, cv: number, a0: number, ou: number, ov: number): void => {
    if (rr < 1e-4) {
      q([[ou, ov], [cu, ov], [cu, cv], [ou, cv]]);
      return;
    }
    const arc: V2[] = [];
    for (let k = 0; k <= steps; k++) {
      const a = a0 + (k / steps) * (Math.PI / 2);
      arc.push([cu + rr * Math.cos(a), cv + rr * Math.sin(a)]);
    }
    for (let k = 0; k < steps; k++) q([[ou, ov], arc[k]!, arc[k + 1]!]);
    for (const e of [arc[0]!, arc[steps]!]) {
      if (Math.abs(e[1] - cv) < 1e-9) q([[ou, ov], [ou, e[1]], e]); // on the vertical inner edge
      else q([[ou, ov], e, [e[0], ov]]); // on the horizontal inner edge
    }
  };
  corner(u0 + rr, v0 + rr, Math.PI, U0, V0);
  corner(u1 - rr, v0 + rr, -Math.PI / 2, U1, V0);
  corner(u1 - rr, v1 - rr, 0, U1, V1);
  corner(u0 + rr, v1 - rr, Math.PI / 2, U0, V1);
}

// ---------------------------------------------------------------------------------------------------------------
// Brass numerals: a small stroke font (each digit a set of polylines in a 0..1 x 0..1.6 cell), built as square bars.
// ---------------------------------------------------------------------------------------------------------------
const arcPts = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 8): V2[] =>
  Array.from({ length: n + 1 }, (_, k) => {
    const a = a0 + ((a1 - a0) * k) / n;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as V2;
  });
const D = Math.PI;
const GLYPHS: Record<string, V2[][]> = {
  '0': [arcPts(0.5, 0.8, 0.42, 0.78, 0, 2 * D, 16)],
  '1': [[[0.3, 1.3], [0.55, 1.58], [0.55, 0.02]], [[0.3, 0.02], [0.8, 0.02]]],
  '2': [[...arcPts(0.5, 1.18, 0.4, 0.4, D * 0.95, -D * 0.25, 8), [0.08, 0.02], [0.92, 0.02]]],
  '3': [arcPts(0.5, 1.2, 0.38, 0.38, D * 0.9, -D * 0.5, 8), arcPts(0.5, 0.42, 0.42, 0.4, D * 0.5, -D * 0.9, 8)],
  '4': [[[0.7, 0.02], [0.7, 1.58], [0.06, 0.5], [0.95, 0.5]]],
  '5': [[[0.88, 1.58], [0.18, 1.58], [0.12, 0.86], ...arcPts(0.48, 0.5, 0.42, 0.48, D * 0.75, -D * 0.85, 8)]],
  '6': [[...arcPts(0.5, 0.8, 0.42, 0.78, D * 0.35, D * 1.0, 6), ...arcPts(0.5, 0.45, 0.42, 0.43, D, 3 * D, 12)]],
  '7': [[[0.08, 1.58], [0.92, 1.58], [0.38, 0.02]]],
  '8': [arcPts(0.5, 1.2, 0.34, 0.38, -D / 2, 1.5 * D, 12), arcPts(0.5, 0.42, 0.42, 0.42, D / 2, 2.5 * D, 12)],
  '9': [[...arcPts(0.5, 1.15, 0.42, 0.43, 0, 2 * D, 12), ...arcPts(0.5, 0.8, 0.42, 0.78, 0, -D * 0.65, 6)]],
};

/**
 * Brass numerals on a plane: `origin` is the bottom-left of the text, `right` / `out` unit vectors (text runs along
 * `right`, faces `out`), `h` the cap height. Strokes stand `depth` proud of the plane; their backs are omitted.
 */
export function numerals(acc: Acc, text: string, origin: V3, right: V3, out: V3, h: number, depth = 0.004): void {
  const up = vnorm(vcross(out, right));
  const s = h / 1.6;
  const w = h * 0.085;
  const adv = 0.78 * s + w * 1.6;
  const width = text.length * adv - w * 1.6;
  let x = 0;
  let stroke = 0;
  for (const ch of text) {
    const glyph = GLYPHS[ch];
    if (glyph) {
      for (const line of glyph) {
        for (let k = 0; k + 1 < line.length; k++) {
          const [u0, v0] = line[k]!;
          const [u1, v1] = line[k + 1]!;
          const P0 = vadd(origin, vadd(vscale(right, x + u0 * 0.78 * s), vscale(up, v0 * s)));
          const P1 = vadd(origin, vadd(vscale(right, x + u1 * 0.78 * s), vscale(up, v1 * s)));
          // successive strokes step 1.05 mm in depth (a 7-cycle, so closed loops never meet themselves at one depth)
          const dk = depth + (stroke++ % 7) * 0.00105;
          const c0 = vadd(P0, vscale(out, dk / 2));
          const c1 = vadd(P1, vscale(out, dk / 2));
          // extend each stroke by half its width so joints close; back face (toward the plane) omitted
          const dir = vnorm(vsub(c1, c0));
          bar(acc, vsub(c0, vscale(dir, w * 0.3)), vadd(c1, vscale(dir, w * 0.3)), w, dk, [2], out);
        }
      }
    }
    x += adv;
  }
  void width;
}

/** Width of a numeral string at cap height h (for centring). */
export function numeralsWidth(text: string, h: number): number {
  const s = h / 1.6;
  const w = h * 0.085;
  const adv = 0.78 * s + w * 1.6;
  return text.length * adv - w * 1.6;
}

/**
 * A surface of revolution about the vertical axis through (cx, y0, cz): `prof` lists (radius, height) bottom to top;
 * smooth normals from the profile. A point with radius 0 closes the surface there (no cap needed).
 */
export function lathe(acc: Acc, cx: number, y0: number, cz: number, prof: [number, number][], seg = 16, scale: [number, number] = [1, 1]): void {
  const P = prof.map(([r, y]) => [r * scale[0], y * scale[1]] as [number, number]);
  // profile normals (outward), averaged at interior points
  const segN = (k: number): [number, number] => {
    const [r0, y0p] = P[k]!;
    const [r1, y1p] = P[k + 1]!;
    const dr = r1 - r0;
    const dy = y1p - y0p;
    const l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  };
  const nAt = (k: number): [number, number] => {
    const a = k > 0 ? segN(k - 1) : null;
    const b = k < P.length - 1 ? segN(k) : null;
    const n = a && b ? [a[0] + b[0], a[1] + b[1]] : (a ?? b)!;
    const l = Math.hypot(n[0]!, n[1]!) || 1;
    return [n[0]! / l, n[1]! / l];
  };
  for (let k = 0; k + 1 < P.length; k++) {
    const [ra, ya] = P[k]!;
    const [rb, yb] = P[k + 1]!;
    if (Math.abs(ra - rb) < 1e-9 && Math.abs(ya - yb) < 1e-9) continue;
    const na = nAt(k);
    const nb = nAt(k + 1);
    const sn = segN(k);
    for (let j = 0; j < seg; j++) {
      const t0 = (j / seg) * Math.PI * 2;
      const t1 = ((j + 1) / seg) * Math.PI * 2;
      const pt = (r: number, y: number, t: number): V3 => [cx + r * Math.cos(t), y0 + y, cz + r * Math.sin(t)];
      const nv = (n: [number, number], t: number): V3 => vnorm([n[0] * Math.cos(t), n[1], n[0] * Math.sin(t)]);
      const tm = (t0 + t1) / 2;
      const hint: V3 = [sn[0] * Math.cos(tm), sn[1], sn[0] * Math.sin(tm)];
      const pts: V3[] = [pt(ra, ya, t0), pt(ra, ya, t1), pt(rb, yb, t1), pt(rb, yb, t0)];
      const nrs: V3[] = [nv(na, t0), nv(na, t1), nv(nb, t1), nv(nb, t0)];
      const uvs: V2[] = [[j / seg, k / P.length], [(j + 1) / seg, k / P.length], [(j + 1) / seg, (k + 1) / P.length], [j / seg, (k + 1) / P.length]];
      if (ra < 1e-9) acc.uvPoly([pts[0]!, pts[2]!, pts[3]!], [uvs[0]!, uvs[2]!, uvs[3]!], hint, [nrs[0]!, nrs[2]!, nrs[3]!]);
      else if (rb < 1e-9) acc.uvPoly([pts[0]!, pts[1]!, pts[2]!], [uvs[0]!, uvs[1]!, uvs[2]!], hint, [nrs[0]!, nrs[1]!, nrs[2]!]);
      else acc.uvPoly(pts, uvs, hint, nrs);
    }
  }
}
