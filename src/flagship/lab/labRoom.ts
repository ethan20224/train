import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary, MaterialName } from '../../core/types';
import { FLAGSHIP, RAIL, SUN_DIRECTION, flagshipDeckY, flagshipSectionZ, type Vec3 } from '../../layout';

/**
 * Flagship lab room (phase-0 spike): a 14 m two-deck slice of the grand-hotel atrium, built in code in world
 * coordinates (so a Blender round trip needs no transform). Walnut, honed travertine, plaster, brass, glass.
 *
 * Layout in local z (0 .. 14, world z = LAB.zMin + local): a double-height void over the first `voidLength` metres,
 * then a Deck-2 gallery on the west side; a straight travertine stair along the east wall rises to a landing across
 * the far end. Side walls are vertical to the waist (Deck-2 floor + waistHeight) and then curve (tumblehome) in to
 * `roofInnerWidth` under the roof.
 *
 * One mesh per (surface group, material), named `lab:<part>`, tagged `userData.mat` (library material) and
 * `userData.bake` (how Task 6 bakes light into it):
 *   - 'lightmap': large surfaces (floors, walls, ceiling, gallery, stair, large panels, exterior shell). These are
 *     lightmap-unwrapped (second UV set) and baked to a texture.
 *   - 'vertex': small trim and hardware (brass, skirting/architraves) plus glass. These are baked to a per-vertex
 *     colour attribute; their faces are subdivided so no edge exceeds ~0.25 m, which keeps vertex light smooth.
 *
 * Geometry hygiene (the bake needs it): no faces hidden behind other surfaces (trim and panels omit the faces that sit
 * against a wall or floor, slab bottoms and caps that rest on something are dropped), no coplanar overlaps, no sliver
 * triangles (long thin faces are subdivided), each glass pane is a single polygon on a double-sided material. The only
 * overhang is the exterior shell, which extends 2 cm past both ends so its caps never share a plane with the interior
 * end walls.
 */

export const LAB = {
  zMin: flagshipSectionZ('atrium').zMin,
  length: 14,
  /** Spike-only: lifts the floors 1 cm so they never share a plane with island B's deck. */
  floorLift: 0.01,
  voidLength: 9,
  galleryWidth: 2.0,
  /** Height of the body waist above the Deck-2 floor; walls are vertical below it. */
  waistHeight: 1.0,
  roofInnerWidth: 5.0,
  glassRoofWidth: 1.6,
} as const;

export interface LabAnchors {
  sofa: Vec3;
  sofaYaw: number;
  /** Tree root. Position and `treeScale` are the baked maple's FINAL transform: the bake and the runtime both read them. */
  tree: Vec3;
  /** Uniform scale about the tree root (the unscaled maple is ~6.1 m wide, 5.6 m tall: 0.75 gives a 4.6 m crown, 4.2 m tall). */
  treeScale: number;
  lamps: Vec3[];
  /** Cove-light segments (start, end) inside the ceiling recess. */
  cove: [Vec3, Vec3][];
  sunDirection: Vec3;
}

// ---------------------------------------------------------------------------------------------------------------
// Dimensions (all derived from the FLAGSHIP block)
// ---------------------------------------------------------------------------------------------------------------
const HW = FLAGSHIP.interiorWidth / 2; // 2.8
const WALL_T = (FLAGSHIP.bodyWidth - FLAGSHIP.interiorWidth) / 2; // 0.2
const HR = LAB.roofInnerWidth / 2; // 2.5
const D1 = flagshipDeckY(1);
const D2 = flagshipDeckY(2);
const Y1 = D1 + LAB.floorLift; // Deck-1 floor top
const Y2 = D2 + LAB.floorLift; // Gallery floor top
const SLAB_BOTTOM = D1 + FLAGSHIP.clearCeiling; // gallery underside = Deck-1 ceiling
const CEIL = D2 + FLAGSHIP.clearCeiling; // Deck-2 soffit
const ROOF = RAIL.topY + FLAGSHIP.roofAboveRail.twoDeck; // outer roof crown
const WAIST = D2 + LAB.waistHeight;
const L = LAB.length;
const GAL_Z0 = LAB.voidLength; // gallery starts here (local z)
const GAL_X1 = -HW + LAB.galleryWidth; // gallery east edge (x)
const SHELL_OVERHANG = 0.02;

/**
 * Exclusion volume for the context export: the lab's interior volume expanded by 0.3 m. Station triangles whose
 * centroid lies inside it (e.g. the lamp arms that poke through the walls) must not occlude the bake.
 */
export const LAB_EXCLUSION = {
  xMax: FLAGSHIP.bodyWidth / 2 + 0.3,
  yMin: D1,
  yMax: ROOF + 0.3,
  zMin: LAB.zMin - 0.3,
  zMax: LAB.zMin + LAB.length + 0.3,
} as const;
export function insideLabExclusion(x: number, y: number, z: number): boolean {
  const e = LAB_EXCLUSION;
  return Math.abs(x) <= e.xMax && y >= e.yMin && y <= e.yMax && z >= e.zMin && z <= e.zMax;
}

// Stair: straight flight on the east wall, from the void floor up to the landing across the far end.
const STAIR_W = 1.4;
const STAIR_X0 = HW - STAIR_W;
const STAIR_RISERS = 17;
const STAIR_RISE = (Y2 - Y1) / STAIR_RISERS;
const STAIR_GOING = 0.29;
const STAIR_Z1 = L - 1.0; // top of the flight; the landing is the last metre
const STAIR_Z0 = STAIR_Z1 - (STAIR_RISERS - 1) * STAIR_GOING;
const stairNoseY = (zl: number): number => Y1 + STAIR_RISE + (zl - STAIR_Z0) * (STAIR_RISE / STAIR_GOING);
const stairTopAt = (zl: number): number =>
  zl <= STAIR_Z0 ? Y1 : zl >= STAIR_Z1 ? Y2 : Y1 + STAIR_RISE * Math.min(STAIR_RISERS - 1, Math.floor((zl - STAIR_Z0) / STAIR_GOING) + 1);

// Window schedule (local z): Deck-1 ribbon and tall Deck-2 windows. Sills/heads in world y.
const RIBBON = { y0: 0.85, y1: 2.05 };
const TALL = { y0: 3.4, y1: 5.35 };
const WALNUT_TOP = 3.4; // walnut below this height on the walls, plaster above

// --- tumblehome wall profile ----------------------------------------------------------------------------------
/** Inner wall half-width at height y. */
function wIn(y: number): number {
  if (y <= WAIST) return HW;
  const t = Math.min(1, (y - WAIST) / (CEIL - WAIST));
  return HW - (HW - HR) * t * t;
}
function dwIn(y: number): number {
  if (y <= WAIST || y >= CEIL) return 0;
  return (-2 * (HW - HR) * (y - WAIST)) / ((CEIL - WAIST) * (CEIL - WAIST));
}
/** Arc length along the wall surface from y = 0 (for analytic UVs). */
function arcLen(y: number): number {
  if (y <= WAIST) return y;
  const n = 48;
  const h = (y - WAIST) / n;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const m = WAIST + (i + 0.5) * h;
    s += Math.sqrt(1 + dwIn(m) * dwIn(m)) * h;
  }
  return WAIST + s;
}

// ---------------------------------------------------------------------------------------------------------------
// Small vector helpers
// ---------------------------------------------------------------------------------------------------------------
type V3 = [number, number, number];
type V2 = [number, number];
const vsub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vadd = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vscale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const vdot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const vnorm = (a: V3): V3 => vscale(a, 1 / (vlen(a) || 1));
const vavg = (pts: V3[]): V3 => vscale(pts.reduce((s, p) => vadd(s, p), [0, 0, 0] as V3), 1 / pts.length);
const vlerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** World point from (x, y, local z). */
const P = (x: number, y: number, zl: number): V3 => [x, y, LAB.zMin + zl];
const Z = (zl: number): number => LAB.zMin + zl;
const UP: V3 = [0, 1, 0];
const DOWN: V3 = [0, -1, 0];

const MIN_AREA = 1e-8;
/** Minimum triangle aspect we aim for (height / longest edge); the test requires 1e-3. */
const MAX_STRIP_RATIO = 400;

// ---------------------------------------------------------------------------------------------------------------
// Triangle accumulator. Two channels: `flat` (UVs assigned by the material library's world projection) and
// `explicit` (analytic UVs: curved walls, grain-aligned floors and panels). Every polygon is oriented from a hint so
// winding and normals can never disagree. Quads are subdivided so thin strips never produce sliver triangles and,
// for vertex-baked parts, so no edge exceeds `maxEdge`.
// ---------------------------------------------------------------------------------------------------------------
interface Vtx {
  p: V3;
  n: V3;
  uv?: V2;
}

class Acc {
  readonly fp: number[] = [];
  readonly fn: number[] = [];
  readonly ep: number[] = [];
  readonly en: number[] = [];
  readonly eu: number[] = [];
  /** Longest allowed edge (vertex-baked parts). */
  maxEdge = Infinity;
  /** Flat faces get vertical-grain UVs (grain along y) instead of the library's world projection. */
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

  /** Vertical-grain projection: grain direction (texture u) follows world y on walls. */
  private vgUV(p: V3, n: V3): V2 {
    const t = this.tile;
    const ax = Math.abs(n[0]);
    const ay = Math.abs(n[1]);
    const az = Math.abs(n[2]);
    if (ay >= ax && ay >= az) return [p[0] / t, p[2] / t];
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

  /** Orients, subdivides (quads) and emits a convex planar polygon. */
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

  build(lib: MaterialLibrary, mat: MaterialName): THREE.BufferGeometry | null {
    const parts: THREE.BufferGeometry[] = [];
    if (this.fp.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.fp, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.fn, 3));
      parts.push(lib.applyWorldUVs(g, lib.tileSize(mat)));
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
    if (!merged) throw new Error('labRoom: could not merge geometry parts');
    return merged;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Solid primitives. `omit` lists faces that rest against something (wall, floor, neighbouring bar) and are therefore
// never emitted: 'x-', 'x+', 'y-', 'y+', 'z-', 'z+'.
// ---------------------------------------------------------------------------------------------------------------
type Face = 'x-' | 'x+' | 'y-' | 'y+' | 'z-' | 'z+';

/** Hexahedron from 8 points: bottom 0..3 (cyclic), top 4..7 above them. Faces are oriented away from the centre. */
function hexa(acc: Acc, p: V3[], omitIdx: number[] = []): void {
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

/** Axis-aligned box in world coordinates. */
function box(acc: Acc, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, omit: Face[] = []): void {
  const omitIdx: number[] = [];
  if (omit.includes('y-')) omitIdx.push(0);
  if (omit.includes('y+')) omitIdx.push(1);
  if (omit.includes('z-')) omitIdx.push(2);
  if (omit.includes('x+')) omitIdx.push(3);
  if (omit.includes('z+')) omitIdx.push(4);
  if (omit.includes('x-')) omitIdx.push(5);
  hexa(
    acc,
    [
      [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
      [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
    ],
    omitIdx,
  );
}

/**
 * Axis-aligned box with every edge chamfered by `c` (44 triangles). Faces in `omit` are not emitted and the box is
 * extended by `c` toward them first, so the remaining faces run exactly up to the original bounds without any
 * chamfer geometry on the hidden side.
 */
function cbox(acc: Acc, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number, omit: Face[] = []): void {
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

/** Rectangular-section bar between two points (handrails, sloped glazing shoes). */
function bar(acc: Acc, a: V3, b: V3, w: number, h: number, omitIdx: number[] = []): void {
  const dir = vnorm(vsub(b, a));
  let side = vcross(UP, dir);
  if (vlen(side) < 1e-6) side = [1, 0, 0];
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

/**
 * Rectangular ring (frame) in a plane perpendicular to `axis`, standing proud of `base` by `depth` (signed). No back
 * face (it sits on a wall or floor). u/v are the two other axes: axis 1 -> (x, z), axis 0 -> (y, z), axis 2 -> (x, y).
 * `outer` is [u0, u1, v0, v1]; the border is `w` wide.
 */
function rectRing(acc: Acc, axis: 0 | 1 | 2, base: number, depth: number, outer: [number, number, number, number], w: number): void {
  const pt = (u: number, v: number, a: number): V3 => (axis === 1 ? [u, a, v] : axis === 0 ? [a, u, v] : [u, v, a]);
  const front = base + depth;
  const [u0, u1, v0, v1] = outer;
  const iu0 = u0 + w;
  const iu1 = u1 - w;
  const iv0 = v0 + w;
  const iv1 = v1 - w;
  const dirA = pt(0, 0, Math.sign(depth));
  const dirO = pt(0, 0, 0);
  const hintFront = vsub(dirA, dirO);
  const rect = (a0: number, a1: number, b0: number, b1: number): void =>
    acc.poly([pt(a0, b0, front), pt(a1, b0, front), pt(a1, b1, front), pt(a0, b1, front)], hintFront);
  rect(u0, u1, v0, iv0);
  rect(u0, u1, iv1, v1);
  rect(u0, iu0, iv0, iv1);
  rect(iu1, u1, iv0, iv1);
  const cen = pt((u0 + u1) / 2, (v0 + v1) / 2, base);
  const side = (a: V3, b: V3, c: V3, d: V3, outward: boolean): void => {
    const mid = vavg([a, b, c, d]);
    const h = vsub(mid, cen);
    acc.poly([a, b, c, d], outward ? h : vscale(h, -1));
  };
  // outer sides
  side(pt(u0, v0, base), pt(u1, v0, base), pt(u1, v0, front), pt(u0, v0, front), true);
  side(pt(u0, v1, base), pt(u1, v1, base), pt(u1, v1, front), pt(u0, v1, front), true);
  side(pt(u0, v0, base), pt(u0, v1, base), pt(u0, v1, front), pt(u0, v0, front), true);
  side(pt(u1, v0, base), pt(u1, v1, base), pt(u1, v1, front), pt(u1, v0, front), true);
  // inner sides (face the hole)
  side(pt(iu0, iv0, base), pt(iu1, iv0, base), pt(iu1, iv0, front), pt(iu0, iv0, front), false);
  side(pt(iu0, iv1, base), pt(iu1, iv1, base), pt(iu1, iv1, front), pt(iu0, iv1, front), false);
  side(pt(iu0, iv0, base), pt(iu0, iv1, base), pt(iu0, iv1, front), pt(iu0, iv0, front), false);
  side(pt(iu1, iv0, base), pt(iu1, iv1, base), pt(iu1, iv1, front), pt(iu1, iv0, front), false);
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

type Keep = (centroid: V3, normal: V3) => boolean;
/**
 * Extrudes a 2D profile along a third axis. `map(u, v, t)` places a profile point (u, v) at extrusion parameter t in
 * world space. Side faces are quads (so long runs subdivide cleanly); caps are triangulated. Any face for which `keep`
 * returns false is dropped (the back against a wall, the bottom on a floor, caps that butt another surface).
 */
function extrude(acc: Acc, profile: V2[], map: (u: number, v: number, t: number) => V3, t0: number, t1: number, keep: Keep = () => true): void {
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

const uniqSorted = (v: number[]): number[] => {
  const s = [...v].sort((a, b) => a - b);
  return s.filter((x, i) => i === 0 || x - s[i - 1]! > 1e-6);
};

// ---------------------------------------------------------------------------------------------------------------
// The room
// ---------------------------------------------------------------------------------------------------------------
interface Opening {
  s: 1 | -1;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  kind: 'ribbon' | 'tall';
}

function openings(): Opening[] {
  const out: Opening[] = [];
  out.push({ s: -1, z0: 0.6, z1: 12.4, ...RIBBON, kind: 'ribbon' });
  out.push({ s: 1, z0: 0.6, z1: 8.0, ...RIBBON, kind: 'ribbon' });
  for (const s of [-1, 1] as const) {
    for (let k = 0; k < 5; k++) {
      const c = 1.4 + k * 2.8;
      out.push({ s, z0: c - 0.75, z1: c + 0.75, ...TALL, kind: 'tall' });
    }
  }
  return out;
}

type BakeTag = 'lightmap' | 'vertex';

export function buildLabRoomSkeleton(lib: MaterialLibrary): { group: THREE.Group; meshes: THREE.Mesh[]; anchors: LabAnchors } {
  const parts = new Map<string, { mat: MaterialName; acc: Acc; bake: BakeTag }>();
  const part = (name: string, mat: MaterialName, bake: BakeTag): Acc => {
    let p = parts.get(name);
    if (!p) {
      const acc = new Acc(lib.tileSize(mat));
      if (bake === 'vertex') acc.maxEdge = 0.25;
      p = { mat, acc, bake };
      parts.set(name, p);
    }
    return p.acc;
  };
  const floor1 = part('lab:floor1', 'flagshipTravertine', 'lightmap');
  const stair = part('lab:stair', 'flagshipTravertine', 'lightmap');
  const gallery = part('lab:gallery', 'flagshipWalnut', 'lightmap');
  const galleryUnder = part('lab:galleryUnder', 'flagshipPlaster', 'lightmap');
  const wallsWalnut = part('lab:wallsWalnut', 'flagshipWalnut', 'lightmap');
  const wallsPlaster = part('lab:wallsPlaster', 'flagshipPlaster', 'lightmap');
  const panels = part('lab:panels', 'flagshipWalnut', 'lightmap');
  const trim = part('lab:trim', 'flagshipWalnut', 'vertex');
  const ceiling = part('lab:ceiling', 'flagshipPlaster', 'lightmap');
  const brass = part('lab:brass', 'brass', 'vertex');
  const glass = part('lab:glass', 'glass', 'vertex');
  const shell = part('lab:shell', 'trainPaint', 'lightmap');

  const ops = openings();
  const curveRows: number[] = [];
  for (let k = 1; k <= 8; k++) curveRows.push(WAIST + (k * (CEIL - WAIST)) / 8);
  const ROWS = uniqSorted([-0.2, RIBBON.y0, RIBBON.y1, SLAB_BOTTOM, WALNUT_TOP, WAIST, TALL.y1, ...curveRows, CEIL]);

  const tileWalnut = lib.tileSize('flagshipWalnut');
  const tilePlaster = lib.tileSize('flagshipPlaster');
  const tilePaint = lib.tileSize('trainPaint');

  // --- floor -------------------------------------------------------------------------------------------------
  floor1.poly([P(-HW, Y1, 0), P(HW, Y1, 0), P(HW, Y1, L), P(-HW, Y1, L)], UP);

  // Inlaid brass border panel in the void (two fine lines), clear of the stair foot.
  rectRing(brass, 1, Y1, 0.004, [-2.25, 2.25, Z(0.5), Z(8.0)], 0.018);
  rectRing(brass, 1, Y1, 0.004, [-2.18, 2.18, Z(0.57), Z(7.93)], 0.006);

  // --- stair: treads, risers and the open (west) side as columns; the back, east side and bottom are hidden ------
  {
    const topOf = (i: number): number => Y1 + i * STAIR_RISE;
    const tread = (i: number): [number, number] => [STAIR_Z0 + (i - 1) * STAIR_GOING, STAIR_Z0 + i * STAIR_GOING];
    for (let i = 1; i < STAIR_RISERS; i++) {
      const [za, zb] = tread(i);
      stair.poly([P(STAIR_X0, topOf(i), za), P(HW, topOf(i), za), P(HW, topOf(i), zb), P(STAIR_X0, topOf(i), zb)], UP); // tread
      stair.poly([P(STAIR_X0, topOf(i - 1), za), P(HW, topOf(i - 1), za), P(HW, topOf(i), za), P(STAIR_X0, topOf(i), za)], [0, 0, -1]); // riser
      stair.poly([P(STAIR_X0, Y1, za), P(STAIR_X0, Y1, zb), P(STAIR_X0, topOf(i), zb), P(STAIR_X0, topOf(i), za)], [-1, 0, 0]); // open side
      box(brass, STAIR_X0 + 0.02, HW - 0.02, topOf(i), topOf(i) + 0.004, Z(za + 0.012), Z(za + 0.04), ['y-']);
    }
    // last riser up to the landing, the landing top, and the side of the landing block
    stair.poly([P(STAIR_X0, topOf(STAIR_RISERS - 1), STAIR_Z1), P(HW, topOf(STAIR_RISERS - 1), STAIR_Z1), P(HW, Y2, STAIR_Z1), P(STAIR_X0, Y2, STAIR_Z1)], [0, 0, -1]);
    stair.poly([P(STAIR_X0, Y2, STAIR_Z1), P(HW, Y2, STAIR_Z1), P(HW, Y2, L), P(STAIR_X0, Y2, L)], UP);
    stair.poly([P(STAIR_X0, Y1, STAIR_Z1), P(STAIR_X0, Y1, L), P(STAIR_X0, Y2, L), P(STAIR_X0, Y2, STAIR_Z1)], [-1, 0, 0]);
  }

  // --- gallery slab (plaster structure + walnut finish) and landing ------------------------------------------
  const galPlan: V2[] = [
    [-HW, GAL_Z0], [GAL_X1, GAL_Z0], [GAL_X1, STAIR_Z1], [STAIR_X0, STAIR_Z1], [STAIR_X0, L], [-HW, L],
  ];
  {
    const finishT = 0.05;
    // Underside and the edges facing the void; the faces against the walls and the stair block, and the top (covered
    // by the walnut finish), are never emitted.
    extrude(
      galleryUnder,
      galPlan,
      (u, v, t) => [u, t, Z(v)],
      SLAB_BOTTOM,
      Y2 - finishT,
      (c, n) => {
        if (n[1] > 0.5) return false;
        if (n[0] < -0.5 && Math.abs(c[0] + HW) < 1e-6) return false;
        if (n[2] > 0.5 && Math.abs(c[2] - Z(L)) < 1e-6) return false;
        if (n[0] > 0.5 && Math.abs(c[0] - STAIR_X0) < 1e-6) return false;
        return true;
      },
    );
    // finish top, boards running along z (u = z, v = x)
    const top = (x0: number, x1: number, z0: number, z1: number): void =>
      gallery.uvPoly(
        [P(x0, Y2, z0), P(x1, Y2, z0), P(x1, Y2, z1), P(x0, Y2, z1)],
        [[Z(z0) / tileWalnut, x0 / tileWalnut], [Z(z0) / tileWalnut, x1 / tileWalnut], [Z(z1) / tileWalnut, x1 / tileWalnut], [Z(z1) / tileWalnut, x0 / tileWalnut]],
        UP,
      );
    top(-HW, GAL_X1, GAL_Z0, STAIR_Z1);
    top(-HW, STAIR_X0, STAIR_Z1, L);
    // finish edge (5 cm nosing) on the edges that face the void
    const edge = (a: V2, b: V2, out: V3): void => {
      gallery.poly([[a[0], Y2 - finishT, Z(a[1])], [b[0], Y2 - finishT, Z(b[1])], [b[0], Y2, Z(b[1])], [a[0], Y2, Z(a[1])]], out);
    };
    edge([-HW, GAL_Z0], [GAL_X1, GAL_Z0], [0, 0, -1]);
    edge([GAL_X1, GAL_Z0], [GAL_X1, STAIR_Z1], [1, 0, 0]);
    edge([GAL_X1, STAIR_Z1], [STAIR_X0, STAIR_Z1], [0, 0, -1]);
  }

  // --- side walls (inner skin, exterior shell, reveals, glazing, frames) ---------------------------------------
  /** Wall quad on a tumblehome wall. `vertGrain` swaps the UVs so the texture's grain runs vertically. */
  const smoothWallQuad = (
    acc: Acc, tile: number, vertGrain: boolean, s: number, offset: number, outward: boolean, zA: number, zB: number, yB: number, yT: number,
  ): void => {
    const xy = (y: number): number => s * (wIn(y) + offset);
    const nor = (y: number): V3 => {
      const n = vnorm([-s, dwIn(y), 0]);
      return outward ? vscale(n, -1) : n;
    };
    const pts: V3[] = [P(xy(yB), yB, zA), P(xy(yB), yB, zB), P(xy(yT), yT, zB), P(xy(yT), yT, zA)];
    const uv = (z: number, y: number): V2 => (vertGrain ? [arcLen(y) / tile, Z(z) / tile] : [Z(z) / tile, arcLen(y) / tile]);
    const uvs: V2[] = [uv(zA, yB), uv(zB, yB), uv(zB, yT), uv(zA, yT)];
    const nors = [nor(yB), nor(yB), nor(yT), nor(yT)];
    acc.uvPoly(pts, uvs, vavg(nors), nors);
  };

  for (const s of [-1, 1] as const) {
    const wallOps = ops.filter((o) => o.s === s);
    const cols = uniqSorted([0, L, ...wallOps.flatMap((o) => [o.z0, o.z1])]);
    for (let i = 0; i + 1 < cols.length; i++) {
      for (let j = 0; j + 1 < ROWS.length; j++) {
        const zc = (cols[i]! + cols[i + 1]!) / 2;
        const yc = (ROWS[j]! + ROWS[j + 1]!) / 2;
        if (wallOps.some((o) => zc > o.z0 && zc < o.z1 && yc > o.y0 && yc < o.y1)) continue;
        const isWalnut = yc < WALNUT_TOP;
        smoothWallQuad(isWalnut ? wallsWalnut : wallsPlaster, isWalnut ? tileWalnut : tilePlaster, isWalnut, s, 0, false, cols[i]!, cols[i + 1]!, ROWS[j]!, ROWS[j + 1]!);
        // exterior skin overhangs both ends by 2 cm so its end caps never share a plane with the interior end walls
        const zA = i === 0 ? -SHELL_OVERHANG : cols[i]!;
        const zB = i + 2 === cols.length ? L + SHELL_OVERHANG : cols[i + 1]!;
        smoothWallQuad(shell, tilePaint, false, s, WALL_T, true, zA, zB, ROWS[j]!, ROWS[j + 1]!);
      }
    }
  }

  for (const o of ops) {
    const xin = (y: number): number => o.s * wIn(y);
    const xout = (y: number): number => o.s * (wIn(y) + WALL_T);
    const sillAcc = wallsWalnut;
    const headAcc = o.kind === 'ribbon' ? wallsWalnut : wallsPlaster;
    sillAcc.poly([P(xin(o.y0), o.y0, o.z0), P(xout(o.y0), o.y0, o.z0), P(xout(o.y0), o.y0, o.z1), P(xin(o.y0), o.y0, o.z1)], UP);
    headAcc.poly([P(xin(o.y1), o.y1, o.z0), P(xout(o.y1), o.y1, o.z0), P(xout(o.y1), o.y1, o.z1), P(xin(o.y1), o.y1, o.z1)], DOWN);
    const rows = ROWS.filter((y) => y >= o.y0 - 1e-6 && y <= o.y1 + 1e-6);
    for (let j = 0; j + 1 < rows.length; j++) {
      const yb = rows[j]!;
      const yt = rows[j + 1]!;
      for (const [z, dir] of [[o.z0, 1], [o.z1, -1]] as const) {
        headAcc.poly([P(xin(yb), yb, z), P(xout(yb), yb, z), P(xout(yt), yt, z), P(xin(yt), yt, z)], [0, 0, dir]);
      }
    }
    // glazing plane through the head/sill chord, sitting in the reveal: one polygon, double-sided material
    const gx = (y: number): number => o.s * (wIn(o.y0) + ((wIn(o.y1) - wIn(o.y0)) * (y - o.y0)) / (o.y1 - o.y0) + 0.1);
    const gp = (y: number, z: number, d = 0): V3 => P(gx(y) + o.s * d, y, z);
    glass.poly([gp(o.y0, o.z0), gp(o.y0, o.z1), gp(o.y1, o.z1), gp(o.y1, o.z0)], [-o.s, 0, 0]);
    // brass frame: perimeter + mullions. Faces resting on the reveal or on a neighbouring bar are omitted.
    const fw = o.kind === 'ribbon' ? 0.04 : 0.05;
    const mw = 0.028;
    const th = 0.02;
    // hexa face indices: 0 bottom (y0), 1 top (y1), 3 z = zb end, 5 z = za end
    const frameBar = (za: number, zb: number, ya: number, yb: number, omitIdx: number[]): void => {
      const c = (y: number, z: number, d: number): V3 => gp(y, z, d);
      hexa(
        brass,
        [
          c(ya, za, -th), c(ya, zb, -th), c(ya, zb, th), c(ya, za, th),
          c(yb, za, -th), c(yb, zb, -th), c(yb, zb, th), c(yb, za, th),
        ],
        omitIdx,
      );
    };
    frameBar(o.z0, o.z0 + fw, o.y0, o.y1, [5, 0, 1]);
    frameBar(o.z1 - fw, o.z1, o.y0, o.y1, [3, 0, 1]);
    frameBar(o.z0 + fw, o.z1 - fw, o.y0, o.y0 + fw, [5, 3, 0]);
    frameBar(o.z0 + fw, o.z1 - fw, o.y1 - fw, o.y1, [5, 3, 1]);
    const inner = o.z1 - o.z0 - 2 * fw;
    const nMul = o.kind === 'ribbon' ? Math.max(0, Math.round(inner / 1.25) - 1) : 1;
    for (let m = 1; m <= nMul; m++) {
      const zm = o.z0 + fw + (inner * m) / (nMul + 1);
      frameBar(zm - mw / 2, zm + mw / 2, o.y0 + fw, o.y1 - fw, [0, 1]);
    }
  }

  // --- end walls (z = 0 faces +z, z = L faces -z); walnut grain runs vertically ---------------------------------
  for (const [zl, dir] of [[0, 1], [L, -1]] as const) {
    for (let j = 0; j + 1 < ROWS.length; j++) {
      const yb = ROWS[j]!;
      const yt = ROWS[j + 1]!;
      const isWalnut = (yb + yt) / 2 < WALNUT_TOP;
      const tile = isWalnut ? tileWalnut : tilePlaster;
      const acc = isWalnut ? wallsWalnut : wallsPlaster;
      const pts = [P(-wIn(yb), yb, zl), P(wIn(yb), yb, zl), P(wIn(yt), yt, zl), P(-wIn(yt), yt, zl)];
      const uvs: V2[] = pts.map((p) => (isWalnut ? [p[1] / tile, p[0] / tile] : [p[0] / tile, p[1] / tile]) as V2);
      acc.uvPoly(pts, uvs, [0, 0, dir]);
    }
  }

  // --- exterior shell: roof crown, glass-roof hole, end caps ---------------------------------------------------
  const CROWN_X = HR + WALL_T - 0.8; // 1.9
  const crownPts: V2[] = [];
  for (let j = 0; j <= 6; j++) {
    const th = (j / 6) * (Math.PI / 2);
    crownPts.push([CROWN_X + 0.8 * Math.cos(th), CEIL + (ROOF - CEIL) * Math.sin(th)]);
  }
  const WELL_Z0 = 0.4;
  const WELL_Z1 = 8.6;
  const WELL_BOT_HX = 1.1;
  const WELL_TOP_HX = LAB.glassRoofWidth / 2;
  const WELL_TOP_Y = ROOF - 0.1;
  const WELL_TOP_Z0 = 0.7;
  const WELL_TOP_Z1 = 8.3;
  const ZS0 = -SHELL_OVERHANG;
  const ZS1 = L + SHELL_OVERHANG;
  for (const s of [-1, 1] as const) {
    for (let j = 0; j < 6; j++) {
      const a = crownPts[j]!;
      const b = crownPts[j + 1]!;
      const mid = ((j + 0.5) / 6) * (Math.PI / 2);
      shell.poly([P(s * a[0], a[1], ZS0), P(s * a[0], a[1], ZS1), P(s * b[0], b[1], ZS1), P(s * b[0], b[1], ZS0)], [(s * Math.cos(mid)) / 0.8, Math.sin(mid) / (ROOF - CEIL), 0]);
    }
    // crown top strip beside the hole
    shell.poly([P(s * WELL_TOP_HX, ROOF, ZS0), P(s * CROWN_X, ROOF, ZS0), P(s * CROWN_X, ROOF, ZS1), P(s * WELL_TOP_HX, ROOF, ZS1)], UP);
    // hole rim (vertical, facing the opening)
    shell.poly([P(s * WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0), P(s * WELL_TOP_HX, ROOF, WELL_TOP_Z0), P(s * WELL_TOP_HX, ROOF, WELL_TOP_Z1), P(s * WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1)], [-s, 0, 0]);
  }
  shell.poly([P(-WELL_TOP_HX, ROOF, ZS0), P(WELL_TOP_HX, ROOF, ZS0), P(WELL_TOP_HX, ROOF, WELL_TOP_Z0), P(-WELL_TOP_HX, ROOF, WELL_TOP_Z0)], UP);
  shell.poly([P(-WELL_TOP_HX, ROOF, WELL_TOP_Z1), P(WELL_TOP_HX, ROOF, WELL_TOP_Z1), P(WELL_TOP_HX, ROOF, ZS1), P(-WELL_TOP_HX, ROOF, ZS1)], UP);
  shell.poly([P(-WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0), P(WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0), P(WELL_TOP_HX, ROOF, WELL_TOP_Z0), P(-WELL_TOP_HX, ROOF, WELL_TOP_Z0)], [0, 0, 1]);
  shell.poly([P(-WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1), P(WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1), P(WELL_TOP_HX, ROOF, WELL_TOP_Z1), P(-WELL_TOP_HX, ROOF, WELL_TOP_Z1)], [0, 0, -1]);
  // end caps close the body at both ends (outward faces), as quads between matching left/right profile rows
  {
    const rowsCap: [number, number][] = ROWS.filter((y) => y <= CEIL).map((y) => [y, wIn(y) + WALL_T] as [number, number]);
    for (let j = 1; j <= 6; j++) rowsCap.push([crownPts[j]![1], crownPts[j]![0]]);
    for (const [zl, dir] of [[ZS0, -1], [ZS1, 1]] as const) {
      for (let j = 0; j + 1 < rowsCap.length; j++) {
        const [yb, xb] = rowsCap[j]!;
        const [yt, xt] = rowsCap[j + 1]!;
        shell.poly([P(-xb, yb, zl), P(xb, yb, zl), P(xt, yt, zl), P(-xt, yt, zl)], [0, 0, dir]);
      }
    }
  }

  // --- ceiling: soffit, cove recess, glass-roof light well -----------------------------------------------------
  {
    const soffit = (x0: number, x1: number, z0: number, z1: number): void =>
      ceiling.poly([P(x0, CEIL, z0), P(x1, CEIL, z0), P(x1, CEIL, z1), P(x0, CEIL, z1)], DOWN);
    const COVE_UP = 0.15;
    soffit(-HR, -2.4, 0, L);
    soffit(-2.05, -WELL_BOT_HX, 0, L);
    soffit(WELL_BOT_HX, 2.05, 0, L);
    soffit(2.4, HR, 0, L);
    soffit(-WELL_BOT_HX, WELL_BOT_HX, 0, WELL_Z0);
    soffit(-WELL_BOT_HX, WELL_BOT_HX, WELL_Z1, L);
    for (const s of [-1, 1] as const) {
      const xa = s * 2.4;
      const xb = s * 2.05;
      ceiling.poly([P(xa, CEIL + COVE_UP, 0), P(xb, CEIL + COVE_UP, 0), P(xb, CEIL + COVE_UP, L), P(xa, CEIL + COVE_UP, L)], DOWN);
      ceiling.poly([P(xa, CEIL, 0), P(xa, CEIL + COVE_UP, 0), P(xa, CEIL + COVE_UP, L), P(xa, CEIL, L)], [-s, 0, 0]);
      ceiling.poly([P(xb, CEIL, 0), P(xb, CEIL + COVE_UP, 0), P(xb, CEIL + COVE_UP, L), P(xb, CEIL, L)], [s, 0, 0]);
      for (const [zl, dir] of [[0, 1], [L, -1]] as const) {
        ceiling.poly([P(xa, CEIL, zl), P(xb, CEIL, zl), P(xb, CEIL + COVE_UP, zl), P(xa, CEIL + COVE_UP, zl)], [0, 0, dir]);
      }
    }
    // splayed light well
    const center: V3 = P(0, (CEIL + WELL_TOP_Y) / 2, (WELL_Z0 + WELL_Z1) / 2);
    const splay = (pts: V3[]): void => ceiling.poly(pts, vsub(center, vavg(pts)));
    splay([P(-WELL_BOT_HX, CEIL, WELL_Z0), P(-WELL_BOT_HX, CEIL, WELL_Z1), P(-WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1), P(-WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0)]);
    splay([P(WELL_BOT_HX, CEIL, WELL_Z0), P(WELL_BOT_HX, CEIL, WELL_Z1), P(WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1), P(WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0)]);
    splay([P(-WELL_BOT_HX, CEIL, WELL_Z0), P(WELL_BOT_HX, CEIL, WELL_Z0), P(WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0), P(-WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0)]);
    splay([P(-WELL_BOT_HX, CEIL, WELL_Z1), P(WELL_BOT_HX, CEIL, WELL_Z1), P(WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1), P(-WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1)]);
    // roof glass (one polygon, double-sided material) + brass glazing bars
    const gy = WELL_TOP_Y + 0.02;
    glass.poly([P(-WELL_TOP_HX, gy, WELL_TOP_Z0), P(WELL_TOP_HX, gy, WELL_TOP_Z0), P(WELL_TOP_HX, gy, WELL_TOP_Z1), P(-WELL_TOP_HX, gy, WELL_TOP_Z1)], UP);
    const nBars = 6;
    const zb = (b: number): number => WELL_TOP_Z0 + ((WELL_TOP_Z1 - WELL_TOP_Z0) * b) / nBars;
    for (let b = 1; b < nBars; b++) {
      cbox(brass, -WELL_TOP_HX, WELL_TOP_HX, gy - 0.02, gy + 0.012, Z(zb(b) - 0.02), Z(zb(b) + 0.02), 0.004, ['x-', 'x+']);
    }
    for (let b = 0; b < nBars; b++) {
      const za = b === 0 ? WELL_TOP_Z0 : zb(b) + 0.02;
      const zz = b === nBars - 1 ? WELL_TOP_Z1 : zb(b + 1) - 0.02;
      cbox(brass, -0.015, 0.015, gy - 0.02, gy + 0.012, Z(za), Z(zz), 0.004, ['z-', 'z+']);
    }
  }

  // --- joinery: skirting, panelling, picture rail, doors -------------------------------------------------------
  {
    const SK = [[0, 0], [0.026, 0], [0.026, 0.105], [0.019, 0.118], [0.019, 0.135], [0.01, 0.146], [0, 0.146]] as V2[];
    const eps = 1e-6;
    /** Long skirting along z on wall side `s` (profile coordinate u = world x). Drops the wall plane and the floor. */
    const skirtZ = (s: number, y0: number, za: number, zb: number): void =>
      extrude(
        trim,
        SK.map(([p, h]) => [s * (HW - p), y0 + h] as V2),
        (u, v, t) => [u, v, Z(t)],
        za,
        zb,
        (c, n) => !(Math.abs(Math.abs(c[0]) - HW) < eps && n[0] * s > 0.5) && !(Math.abs(c[1] - y0) < eps && n[1] < -0.5) && !(Math.abs(c[2] - Z(0)) < eps && n[2] < -0.5) && !(Math.abs(c[2] - Z(L - 0.026)) < eps && n[2] > 0.5) && !(Math.abs(c[2] - Z(0.026)) < eps && n[2] < -0.5),
      );
    /** End skirting along x at end wall z = zl (dir = +1 faces +z). */
    const skirtX = (zl: number, dir: number, x0: number, x1: number, y0: number, dropEastCap: boolean): void =>
      extrude(
        trim,
        SK.map(([p, h]) => [Z(zl) + dir * p, y0 + h] as V2),
        (u, v, t) => [t, v, u],
        x0,
        x1,
        (c, n) => !(Math.abs(c[2] - Z(zl)) < eps && n[2] * dir < -0.5) && !(Math.abs(c[1] - y0) < eps && n[1] < -0.5) && !(Math.abs(Math.abs(c[0]) - HW) < eps && Math.abs(n[0]) > 0.5) && !(dropEastCap && Math.abs(c[0] - STAIR_X0) < eps && n[0] > 0.5),
      );
    // Deck 1: west wall runs between the end skirtings, east stops at the stair foot
    skirtZ(-1, Y1, 0.026, L - 0.026);
    skirtZ(1, Y1, 0.026, STAIR_Z0 + 0.15);
    skirtX(0, 1, -HW, HW, Y1, false);
    skirtX(L, -1, -HW, STAIR_X0, Y1, true);
    // Deck 2: gallery west wall, landing east wall, landing end wall
    skirtZ(-1, Y2, GAL_Z0, L - 0.026);
    skirtZ(1, Y2, STAIR_Z1, L - 0.026);
    skirtX(L, -1, -HW, HW, Y2, false);

    // Raised panels on the walls (walnut, backs omitted) framed by a brass bead
    const PT = 0.022;
    const PC = 0.006;
    const BEAD_GAP = 0.035;
    const BEAD_W = 0.009;
    const sidePanel = (s: number, z0: number, z1: number, y0: number, y1: number, vertGrain: boolean): void => {
      if (z1 - z0 < 0.25 || y1 - y0 < 0.18) return;
      panels.vertical = vertGrain;
      cbox(panels, s * (HW - PT), s * HW, y0, y1, Z(z0), Z(z1), PC, [s > 0 ? 'x+' : 'x-']);
      panels.vertical = false;
      const g = BEAD_GAP;
      rectRing(brass, 0, s * HW, -s * 0.008, [y0 - g - BEAD_W, y1 + g + BEAD_W, Z(z0) - g - BEAD_W, Z(z1) + g + BEAD_W], BEAD_W);
    };
    const PITCH = 1.4;
    const INS = 0.06;
    for (let k = 0; k * PITCH < L - 0.1; k++) {
      for (const s of [-1, 1] as const) {
        const ribbonEnd = s < 0 ? 12.4 : 8.0;
        const z0 = k * PITCH + INS;
        const z1 = (k + 1) * PITCH - INS;
        if (z0 < ribbonEnd - 0.01) {
          // wainscot (dado) under the ribbon: horizontal grain; transom above it: vertical grain
          if (!(s > 0 && z0 >= STAIR_Z0 + 1.3)) sidePanel(s, z0, z1, Y1 + 0.21, RIBBON.y0 - 0.08, false);
          sidePanel(s, z0, z1, RIBBON.y1 + 0.08, SLAB_BOTTOM - 0.08, true);
        } else {
          // no ribbon here: one tall panel (clear of the stair on the east wall), vertical grain
          const lo = s > 0 ? Math.max(Y1 + 0.21, stairTopAt(z1) + 0.15) : Y1 + 0.21;
          sidePanel(s, z0, z1, lo, SLAB_BOTTOM - 0.08, true);
        }
        // upper band under the Deck-2 sills, clear of the gallery floor and the stair landing
        const bandOk = s < 0 ? z1 <= GAL_Z0 - 0.1 : z0 < STAIR_Z1 - 1.5;
        if (bandOk) sidePanel(s, z0, z1, SLAB_BOTTOM + 0.08, WALNUT_TOP - 0.08, true);
      }
    }
    // brass picture rail on the Deck-1 datum
    for (const s of [-1, 1] as const) {
      const railZ1 = s < 0 ? GAL_Z0 : STAIR_Z1 - 0.8;
      cbox(brass, s * (HW - 0.012), s * HW, SLAB_BOTTOM + 0.005, SLAB_BOTTOM + 0.03, Z(0), Z(railZ1), 0.003, [s > 0 ? 'x+' : 'x-', 'z-', ...(s < 0 ? (['z+'] as Face[]) : [])]);
    }

    // End walls: panel columns, with a door pair centred on each
    const endPanel = (zl: number, dir: number, x0: number, x1: number, y0: number, y1: number, vertGrain: boolean): void => {
      if (x1 - x0 < 0.25 || y1 - y0 < 0.18) return;
      panels.vertical = vertGrain;
      cbox(panels, x0, x1, y0, y1, Z(zl), Z(zl) + dir * PT, PC, [dir > 0 ? 'z-' : 'z+']);
      panels.vertical = false;
      const g = BEAD_GAP;
      rectRing(brass, 2, Z(zl), dir * 0.008, [x0 - g - BEAD_W, x1 + g + BEAD_W, y0 - g - BEAD_W, y1 + g + BEAD_W], BEAD_W);
    };
    const doorPair = (zl: number, dir: number, cx: number): void => {
      const w = 1.7;
      const h = 2.3;
      const z = Z(zl);
      const back: Face = dir > 0 ? 'z-' : 'z+';
      // architrave: one inverted-U extrusion, back and floor faces dropped
      const xo0 = cx - w / 2 - 0.14;
      const xo1 = cx + w / 2 + 0.14;
      const xi0 = cx - w / 2;
      const xi1 = cx + w / 2;
      extrude(
        trim,
        [[xo0, Y1], [xi0, Y1], [xi0, Y1 + h], [xi1, Y1 + h], [xi1, Y1], [xo1, Y1], [xo1, Y1 + h + 0.14], [xo0, Y1 + h + 0.14]],
        (u, v, t) => [u, v, z + dir * t],
        0,
        0.05,
        (c, n) => !(Math.abs(c[2] - z) < 1e-6) && !(Math.abs(c[1] - Y1) < 1e-6 && n[1] < -0.5),
      );
      // leaves: vertical grain, resting on the floor, the wall and the architrave
      panels.vertical = true;
      for (const sgn of [-1, 1]) {
        const xa = sgn < 0 ? cx - w / 2 : cx + 0.004;
        const xb = sgn < 0 ? cx - 0.004 : cx + w / 2;
        const outer: Face = sgn < 0 ? 'x-' : 'x+';
        cbox(panels, xa, xb, Y1, Y1 + h, z, z + dir * 0.032, 0.006, [back, 'y-', 'y+', outer]);
        const f0 = z + dir * 0.032;
        const f1 = z + dir * 0.05;
        cbox(panels, xa + 0.1, xb - 0.1, Y1 + 0.12, Y1 + 0.95, f0, f1, 0.008, [back]);
        cbox(panels, xa + 0.1, xb - 0.1, Y1 + 1.07, Y1 + h - 0.12, f0, f1, 0.008, [back]);
        const px = sgn < 0 ? xb - 0.07 : xa + 0.07;
        cbox(brass, px - 0.012, px + 0.012, Y1 + 0.9, Y1 + 1.4, f1, z + dir * 0.09, 0.004, [back]);
      }
      panels.vertical = false;
    };
    const endColumns = (zl: number, dir: number, xa: number, xb: number, doorCx: number): void => {
      const n = Math.round((xb - xa) / 1.4);
      const pitch = (xb - xa) / n;
      const doorLo = doorCx - 0.85 - 0.14;
      const doorHi = doorCx + 0.85 + 0.14;
      for (let k = 0; k < n; k++) {
        const x0 = xa + k * pitch + 0.07;
        const x1 = xa + (k + 1) * pitch - 0.07;
        const hitsDoor = x1 > doorLo - 0.05 && x0 < doorHi + 0.05;
        endPanel(zl, dir, x0, x1, Y1 + 0.21, RIBBON.y0 - 0.08, false);
        if (!hitsDoor) endPanel(zl, dir, x0, x1, RIBBON.y0 + 0.08, SLAB_BOTTOM - 0.08, true);
        endPanel(zl, dir, x0, x1, SLAB_BOTTOM + 0.08, WALNUT_TOP - 0.08, true);
      }
    };
    endColumns(0, 1, -HW, HW, 0);
    doorPair(0, 1, 0);
    endColumns(L, -1, -HW, STAIR_X0, -0.7);
    doorPair(L, -1, -0.7);
  }

  // --- balustrades (bronze-capped glass) -----------------------------------------------------------------------
  {
    const CAP_HW = 0.035;
    const SHOE_HW = 0.03;
    const POST_HW = 0.0225;
    /** Axis-aligned polyline balustrade: pts are (x, local z); every segment runs along x or z. */
    const balustrade = (pts: [number, number][], y: number): void => {
      const n = pts.length;
      const postAt = (px: number, pz: number): void =>
        cbox(brass, px - POST_HW, px + POST_HW, y + 0.07, y + 0.95, Z(pz - POST_HW), Z(pz + POST_HW), 0.006, ['y-', 'y+']);
      for (let k = 0; k + 1 < n; k++) {
        const [xa, za] = pts[k]!;
        const [xb, zb] = pts[k + 1]!;
        const alongX = Math.abs(xb - xa) > Math.abs(zb - za);
        const len = Math.hypot(xb - xa, zb - za);
        const d = alongX ? Math.sign(xb - xa) : Math.sign(zb - za);
        const startCorner = k > 0;
        const endCorner = k + 2 < n;
        const a0 = alongX ? xa : za;
        const a1 = alongX ? xb : zb;
        const across = alongX ? za : xa;
        // cap and shoe: run between the corner blocks (or past the end posts by half a post)
        const run = (hw: number, y0: number, y1: number, c: number, withBottom: boolean): void => {
          const s0 = a0 + d * (startCorner ? hw : -POST_HW);
          const s1 = a1 - d * (endCorner ? hw : -POST_HW);
          const lo = Math.min(s0, s1);
          const hi = Math.max(s0, s1);
          const omit: Face[] = [];
          if (!withBottom) omit.push('y-');
          const loIsStart = s0 < s1;
          if (startCorner) omit.push(`${alongX ? 'x' : 'z'}${loIsStart ? '-' : '+'}` as Face);
          if (endCorner) omit.push(`${alongX ? 'x' : 'z'}${loIsStart ? '+' : '-'}` as Face);
          if (alongX) cbox(brass, lo, hi, y0, y1, Z(across - hw), Z(across + hw), c, omit);
          else cbox(brass, across - hw, across + hw, y0, y1, Z(lo), Z(hi), c, omit);
        };
        run(CAP_HW, y + 0.95, y + 0.995, 0.008, true);
        run(SHOE_HW, y, y + 0.07, 0.006, false);
        // posts and glass between them
        const panes = Math.max(1, Math.ceil(len / 1.3));
        const at = (t: number): [number, number] => [xa + (xb - xa) * t, za + (zb - za) * t];
        for (let i = 0; i <= panes; i++) {
          if ((i === 0 || i === panes) && (i === 0 ? startCorner : endCorner)) continue; // the corner block carries it
          const [px, pz] = at(i / panes);
          postAt(px, pz);
        }
        const along: V3 = alongX ? [d, 0, 0] : [0, 0, d];
        const perp: V3 = [along[2], 0, -along[0]];
        for (let i = 0; i < panes; i++) {
          const [ax, az] = at(i / panes);
          const [bx, bz] = at((i + 1) / panes);
          const g0: V3 = P(ax + along[0] * (POST_HW + 0.01), y + 0.07, az + along[2] * (POST_HW + 0.01));
          const g1: V3 = P(bx - along[0] * (POST_HW + 0.01), y + 0.07, bz - along[2] * (POST_HW + 0.01));
          glass.poly([g0, g1, [g1[0], y + 0.95, g1[2]], [g0[0], y + 0.95, g0[2]]], perp);
        }
      }
      // corner blocks (cap + shoe + post) at interior vertices, open toward the two runs they join
      for (let k = 1; k + 1 < n; k++) {
        const [px, pz] = pts[k]!;
        const [pxa, pza] = pts[k - 1]!;
        const [pxb, pzb] = pts[k + 1]!;
        const inX = Math.abs(px - pxa) > Math.abs(pz - pza);
        const outX = Math.abs(pxb - px) > Math.abs(pzb - pz);
        const inFace = (inX ? `x${Math.sign(px - pxa) > 0 ? '-' : '+'}` : `z${Math.sign(pz - pza) > 0 ? '-' : '+'}`) as Face;
        const outFace = (outX ? `x${Math.sign(pxb - px) > 0 ? '+' : '-'}` : `z${Math.sign(pzb - pz) > 0 ? '+' : '-'}`) as Face;
        cbox(brass, px - CAP_HW, px + CAP_HW, y + 0.95, y + 0.995, Z(pz - CAP_HW), Z(pz + CAP_HW), 0.008, [inFace, outFace]);
        cbox(brass, px - SHOE_HW, px + SHOE_HW, y, y + 0.07, Z(pz - SHOE_HW), Z(pz + SHOE_HW), 0.006, ['y-', inFace, outFace]);
        postAt(px, pz);
      }
    };
    const edgeIn = 0.075;
    balustrade(
      [
        [-HW + 0.03, GAL_Z0 + edgeIn],
        [GAL_X1 - edgeIn, GAL_Z0 + edgeIn],
        [GAL_X1 - edgeIn, STAIR_Z1 - edgeIn],
        [STAIR_X0 + 0.045, STAIR_Z1 - edgeIn],
      ],
      Y2,
    );

    // Stair flight rail on the open (west) edge: posts, single-polygon glass panes, sloped handrail and shoe
    const rx = STAIR_X0 + 0.045;
    const nose = (zl: number): number => stairNoseY(zl);
    const posts: number[] = [];
    for (let i = 0; i <= STAIR_RISERS - 1; i += 3) posts.push(STAIR_Z0 + i * STAIR_GOING + 0.04);
    posts.push(STAIR_Z1 - 0.04);
    for (const zp of posts) cbox(brass, rx - POST_HW, rx + POST_HW, nose(zp), nose(zp) + 0.97, Z(zp - POST_HW), Z(zp + POST_HW), 0.006, ['y-', 'y+']);
    for (let i = 0; i + 1 < posts.length; i++) {
      const za = posts[i]! + POST_HW + 0.01;
      const zb = posts[i + 1]! - POST_HW - 0.01;
      glass.poly([P(rx, nose(za) + 0.07, za), P(rx, nose(zb) + 0.07, zb), P(rx, nose(zb) + 0.95, zb), P(rx, nose(za) + 0.95, za)], [1, 0, 0]);
    }
    const ra = posts[0]!;
    const rb = posts[posts.length - 1]!;
    bar(brass, P(rx, nose(ra) + 0.975, ra), P(rx, nose(rb) + 0.975, rb), 0.06, 0.045);
    bar(brass, P(rx, nose(ra) + 0.035, ra), P(rx, nose(rb) + 0.035, rb), 0.055, 0.06);
  }

  // --- assemble meshes -----------------------------------------------------------------------------------------
  const group = new THREE.Group();
  group.name = 'flagshipLab';
  const meshes: THREE.Mesh[] = [];
  for (const [name, { mat, acc, bake }] of parts) {
    const geo = acc.build(lib, mat);
    if (!geo) continue;
    let material = lib.get(mat);
    if (mat === 'glass') {
      // each pane is a single polygon: the lab's own glass material is double-sided (the shared one is untouched)
      material = material.clone();
      material.side = THREE.DoubleSide;
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.userData.mat = mat;
    mesh.userData.bake = bake;
    group.add(mesh);
    meshes.push(mesh);
  }

  const anchors: LabAnchors = {
    sofa: [-1.5, Y1, Z(3.0)],
    sofaYaw: Math.PI / 2,
    // x = 0.25 keeps the 0.75-scaled crown inside |x| < 2.6 (unscaled root x was 1.15: the crown reached the window wall)
    tree: [0.25, Y1, Z(5.0)],
    treeScale: 0.75,
    lamps: [
      [-2.3, Y1, Z(6.8)],
      [2.3, Y1, Z(1.2)],
      [-2.3, Y2, Z(10.8)],
    ],
    cove: [
      [[-2.225, CEIL + 0.1, Z(0.5)], [-2.225, CEIL + 0.1, Z(L - 0.5)]],
      [[2.225, CEIL + 0.1, Z(0.5)], [2.225, CEIL + 0.1, Z(L - 0.5)]],
    ],
    sunDirection: SUN_DIRECTION,
  };
  return { group, meshes, anchors };
}
