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
 * One mesh per (surface group, material), named `lab:<part>`, tagged `userData.mat`.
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
  tree: Vec3;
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
/** World point from (x, y, local z). */
const P = (x: number, y: number, zl: number): V3 => [x, y, LAB.zMin + zl];
const Z = (zl: number): number => LAB.zMin + zl;
const UP: V3 = [0, 1, 0];
const DOWN: V3 = [0, -1, 0];

const MIN_AREA = 1e-8;

// ---------------------------------------------------------------------------------------------------------------
// Triangle accumulator. Two channels: `flat` (UVs assigned by the material library's world projection) and
// `explicit` (analytic UVs, for curved walls and grain-aligned floors). Every polygon is oriented from a hint so
// winding and normals can never disagree.
// ---------------------------------------------------------------------------------------------------------------
class Acc {
  readonly fp: number[] = [];
  readonly fn: number[] = [];
  readonly ep: number[] = [];
  readonly en: number[] = [];
  readonly eu: number[] = [];

  private static normalOf(pts: V3[]): V3 | null {
    let best: V3 | null = null;
    for (let i = 1; i < pts.length - 1; i++) {
      const c = vcross(vsub(pts[i]!, pts[0]!), vsub(pts[i + 1]!, pts[0]!));
      if (!best || vlen(c) > vlen(best)) best = c;
    }
    return best && vlen(best) > 1e-12 ? vnorm(best) : null;
  }

  private static area(a: V3, b: V3, c: V3): number {
    return vlen(vcross(vsub(b, a), vsub(c, a))) / 2;
  }

  /** Flat-shaded convex planar polygon whose normal has a positive dot with `hint`. */
  poly(pts: V3[], hint: V3): void {
    const n = Acc.normalOf(pts);
    if (!n) return;
    const flip = vdot(n, hint) < 0;
    const o = flip ? [...pts].reverse() : pts;
    const nn = flip ? vscale(n, -1) : n;
    for (let i = 1; i < o.length - 1; i++) {
      const a = o[0]!;
      const b = o[i]!;
      const c = o[i + 1]!;
      if (Acc.area(a, b, c) < MIN_AREA) continue;
      for (const p of [a, b, c]) {
        this.fp.push(p[0], p[1], p[2]);
        this.fn.push(nn[0], nn[1], nn[2]);
      }
    }
  }

  /** Polygon with explicit UVs (and optional per-vertex normals), oriented from `hint`. */
  uvPoly(pts: V3[], uvs: V2[], hint: V3, nors?: V3[]): void {
    const n = Acc.normalOf(pts);
    if (!n) return;
    const flip = vdot(n, hint) < 0;
    const idx = pts.map((_, i) => i);
    if (flip) idx.reverse();
    for (let i = 1; i < idx.length - 1; i++) {
      const tri = [idx[0]!, idx[i]!, idx[i + 1]!];
      if (Acc.area(pts[tri[0]!]!, pts[tri[1]!]!, pts[tri[2]!]!) < MIN_AREA) continue;
      for (const k of tri) {
        const p = pts[k]!;
        const nv = nors ? nors[k]! : flip ? vscale(n, -1) : n;
        this.ep.push(p[0], p[1], p[2]);
        this.en.push(nv[0], nv[1], nv[2]);
        this.eu.push(uvs[k]![0], uvs[k]![1]);
      }
    }
  }

  /** Imports a non-indexed THREE geometry into the flat channel (normals recomputed from winding). */
  addGeometry(geo: THREE.BufferGeometry): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.getAttribute('position');
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const a: V3 = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      const b: V3 = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)];
      const c: V3 = [pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)];
      if (Acc.area(a, b, c) < MIN_AREA) continue;
      const n = vnorm(vcross(vsub(b, a), vsub(c, a)));
      for (const p of [a, b, c]) {
        this.fp.push(p[0], p[1], p[2]);
        this.fn.push(n[0], n[1], n[2]);
      }
    }
    geo.dispose();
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
// Solid primitives
// ---------------------------------------------------------------------------------------------------------------
/** Hexahedron from 8 points: bottom 0..3 (cyclic), top 4..7 above them. Faces are oriented away from the centre. */
function hexa(acc: Acc, p: V3[]): void {
  const c = vavg(p);
  const faces = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  for (const f of faces) {
    const pts = f.map((i) => p[i]!);
    acc.poly(pts, vsub(vavg(pts), c));
  }
}

/** Axis-aligned box in world coordinates. */
function box(acc: Acc, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  hexa(acc, [
    [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
    [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
  ]);
}

/** Axis-aligned box with every edge chamfered by `c` (44 triangles). */
function cbox(acc: Acc, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number): void {
  const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)];
  const hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
  const cc = Math.min(c, (hi[0]! - lo[0]!) / 2.2, (hi[1]! - lo[1]!) / 2.2, (hi[2]! - lo[2]!) / 2.2);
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
        const s = [sx, sy, sz];
        acc.poly([pt(s, 0), pt(s, 1), pt(s, 2)], [sx ? 1 : -1, sy ? 1 : -1, sz ? 1 : -1]);
      }
    }
  }
}

/** Rectangular-section bar between two points (handrails, sloped glazing shoes). */
function bar(acc: Acc, a: V3, b: V3, w: number, h: number): void {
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
  hexa(acc, [...sec(a), ...sec(b)]);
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
const shapeOf = (pts: V2[]): THREE.Shape => new THREE.Shape(dropCollinear(pts).map(([x, y]) => new THREE.Vector2(x, y)));

/** Profile (world x, y) extruded along world z from z0 to z1. */
function extrudeZ(acc: Acc, profile: V2[], z0: number, z1: number): void {
  const g = new THREE.ExtrudeGeometry(shapeOf(profile), { depth: z1 - z0, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, z0);
  acc.addGeometry(g);
}
const M_X = new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1);
/** Profile (world z, y) extruded along world x from x0 to x1. */
function extrudeX(acc: Acc, profile: V2[], x0: number, x1: number): void {
  const g = new THREE.ExtrudeGeometry(shapeOf(profile.map(([z, y]) => [-z, y] as V2)), { depth: x1 - x0, bevelEnabled: false, steps: 1 });
  g.applyMatrix4(M_X);
  g.translate(x0, 0, 0);
  acc.addGeometry(g);
}
const M_Y = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
/** Plan polygon (world x, z) extruded up from y0 to y1. */
function prismY(acc: Acc, plan: V2[], y0: number, y1: number): void {
  const g = new THREE.ExtrudeGeometry(shapeOf(plan.map(([x, z]) => [x, -z] as V2)), { depth: y1 - y0, bevelEnabled: false, steps: 1 });
  g.applyMatrix4(M_Y);
  g.translate(0, y0, 0);
  acc.addGeometry(g);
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

export function buildLabRoomSkeleton(lib: MaterialLibrary): { group: THREE.Group; meshes: THREE.Mesh[]; anchors: LabAnchors } {
  const parts = new Map<string, { mat: MaterialName; acc: Acc }>();
  const part = (name: string, mat: MaterialName): Acc => {
    let p = parts.get(name);
    if (!p) {
      p = { mat, acc: new Acc() };
      parts.set(name, p);
    }
    return p.acc;
  };
  const floor1 = part('lab:floor1', 'flagshipTravertine');
  const stair = part('lab:stair', 'flagshipTravertine');
  const gallery = part('lab:gallery', 'flagshipWalnut');
  const galleryUnder = part('lab:galleryUnder', 'flagshipPlaster');
  const wallsWalnut = part('lab:wallsWalnut', 'flagshipWalnut');
  const wallsPlaster = part('lab:wallsPlaster', 'flagshipPlaster');
  const joinery = part('lab:joinery', 'flagshipWalnut');
  const ceiling = part('lab:ceiling', 'flagshipPlaster');
  const brass = part('lab:brass', 'brass');
  const glass = part('lab:glass', 'glass');
  const shell = part('lab:shell', 'trainPaint');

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
  {
    const lineRect = (x: number, z0: number, z1: number, w: number): void => {
      const h = 0.004;
      box(brass, -x, -x + w, Y1, Y1 + h, Z(z0), Z(z1)); // west side
      box(brass, x - w, x, Y1, Y1 + h, Z(z0), Z(z1)); // east side
      box(brass, -x + w, x - w, Y1, Y1 + h, Z(z0), Z(z0 + w)); // south end
      box(brass, -x + w, x - w, Y1, Y1 + h, Z(z1 - w), Z(z1)); // north end
    };
    lineRect(2.25, 0.5, 8.0, 0.018);
    lineRect(2.25 - 0.07, 0.5 + 0.07, 8.0 - 0.07, 0.006);
  }

  // --- stair mass + nosings ----------------------------------------------------------------------------------
  {
    const prof: V2[] = [[Z(STAIR_Z0), Y1]];
    for (let i = 1; i < STAIR_RISERS; i++) {
      prof.push([Z(STAIR_Z0 + (i - 1) * STAIR_GOING), Y1 + i * STAIR_RISE]);
      prof.push([Z(STAIR_Z0 + i * STAIR_GOING), Y1 + i * STAIR_RISE]);
    }
    prof.push([Z(STAIR_Z1), Y2], [Z(L), Y2], [Z(L), Y1]);
    extrudeX(stair, prof, STAIR_X0, HW);
    for (let i = 1; i < STAIR_RISERS; i++) {
      const zn = STAIR_Z0 + (i - 1) * STAIR_GOING;
      box(brass, STAIR_X0 + 0.02, HW - 0.02, Y1 + i * STAIR_RISE, Y1 + i * STAIR_RISE + 0.004, Z(zn + 0.012), Z(zn + 0.04));
    }
  }

  // --- gallery slab (plaster structure + walnut finish) and landing ------------------------------------------
  const galPlan: V2[] = [
    [-HW, Z(GAL_Z0)], [GAL_X1, Z(GAL_Z0)], [GAL_X1, Z(STAIR_Z1)], [STAIR_X0, Z(STAIR_Z1)], [STAIR_X0, Z(L)], [-HW, Z(L)],
  ];
  {
    const finishT = 0.05;
    prismY(galleryUnder, galPlan, SLAB_BOTTOM, Y2 - finishT);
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
      gallery.poly([[a[0], Y2 - finishT, a[1]], [b[0], Y2 - finishT, b[1]], [b[0], Y2, b[1]], [a[0], Y2, a[1]]], out);
    };
    edge([-HW, Z(GAL_Z0)], [GAL_X1, Z(GAL_Z0)], [0, 0, -1]);
    edge([GAL_X1, Z(GAL_Z0)], [GAL_X1, Z(STAIR_Z1)], [1, 0, 0]);
    edge([GAL_X1, Z(STAIR_Z1)], [STAIR_X0, Z(STAIR_Z1)], [0, 0, -1]);
  }

  // --- side walls (inner skin, exterior shell, reveals, glazing, frames) ---------------------------------------
  const smoothWallQuad = (acc: Acc, tile: number, s: number, offset: number, outward: boolean, zA: number, zB: number, yB: number, yT: number): void => {
    const xy = (y: number): number => s * (wIn(y) + offset);
    const nor = (y: number): V3 => {
      const d = dwIn(y);
      const n = vnorm([-s, d, 0]);
      return outward ? vscale(n, -1) : n;
    };
    const pts: V3[] = [P(xy(yB), yB, zA), P(xy(yB), yB, zB), P(xy(yT), yT, zB), P(xy(yT), yT, zA)];
    const uvs: V2[] = [
      [Z(zA) / tile, arcLen(yB) / tile], [Z(zB) / tile, arcLen(yB) / tile], [Z(zB) / tile, arcLen(yT) / tile], [Z(zA) / tile, arcLen(yT) / tile],
    ];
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
        smoothWallQuad(isWalnut ? wallsWalnut : wallsPlaster, isWalnut ? tileWalnut : tilePlaster, s, 0, false, cols[i]!, cols[i + 1]!, ROWS[j]!, ROWS[j + 1]!);
        smoothWallQuad(shell, tilePaint, s, WALL_T, true, cols[i]!, cols[i + 1]!, ROWS[j]!, ROWS[j + 1]!);
      }
    }
  }

  for (const o of ops) {
    const xin = (y: number): number => o.s * wIn(y);
    const xout = (y: number): number => o.s * (wIn(y) + WALL_T);
    const sillAcc = wallsWalnut;
    const headAcc = o.kind === 'ribbon' ? wallsWalnut : wallsPlaster;
    const jambAcc = headAcc;
    sillAcc.poly([P(xin(o.y0), o.y0, o.z0), P(xout(o.y0), o.y0, o.z0), P(xout(o.y0), o.y0, o.z1), P(xin(o.y0), o.y0, o.z1)], UP);
    headAcc.poly([P(xin(o.y1), o.y1, o.z0), P(xout(o.y1), o.y1, o.z0), P(xout(o.y1), o.y1, o.z1), P(xin(o.y1), o.y1, o.z1)], DOWN);
    const rows = ROWS.filter((y) => y >= o.y0 - 1e-6 && y <= o.y1 + 1e-6);
    for (let j = 0; j + 1 < rows.length; j++) {
      const yb = rows[j]!;
      const yt = rows[j + 1]!;
      for (const [z, dir] of [[o.z0, 1], [o.z1, -1]] as const) {
        jambAcc.poly([P(xin(yb), yb, z), P(xout(yb), yb, z), P(xout(yt), yt, z), P(xin(yt), yt, z)], [0, 0, dir]);
      }
    }
    // glazing plane through the head/sill chord, sitting in the reveal
    const gx = (y: number): number => o.s * (wIn(o.y0) + ((wIn(o.y1) - wIn(o.y0)) * (y - o.y0)) / (o.y1 - o.y0) + 0.1);
    const gp = (y: number, z: number, d = 0): V3 => P(gx(y) + o.s * d, y, z);
    const pane = [gp(o.y0, o.z0), gp(o.y0, o.z1), gp(o.y1, o.z1), gp(o.y1, o.z0)];
    glass.poly(pane, [-o.s, 0, 0]);
    glass.poly(pane, [o.s, 0, 0]);
    // brass frame: perimeter + mullions
    const fw = o.kind === 'ribbon' ? 0.04 : 0.05;
    const mw = 0.028;
    const th = 0.02;
    const frameBar = (za: number, zb: number, ya: number, yb: number): void => {
      const c = (y: number, z: number, d: number): V3 => gp(y, z, d);
      hexa(brass, [
        c(ya, za, -th), c(ya, zb, -th), c(ya, zb, th), c(ya, za, th),
        c(yb, za, -th), c(yb, zb, -th), c(yb, zb, th), c(yb, za, th),
      ]);
    };
    frameBar(o.z0, o.z0 + fw, o.y0, o.y1);
    frameBar(o.z1 - fw, o.z1, o.y0, o.y1);
    frameBar(o.z0 + fw, o.z1 - fw, o.y0, o.y0 + fw);
    frameBar(o.z0 + fw, o.z1 - fw, o.y1 - fw, o.y1);
    const inner = o.z1 - o.z0 - 2 * fw;
    const nMul = o.kind === 'ribbon' ? Math.max(0, Math.round(inner / 1.25) - 1) : 1;
    for (let m = 1; m <= nMul; m++) {
      const zm = o.z0 + fw + (inner * m) / (nMul + 1);
      frameBar(zm - mw / 2, zm + mw / 2, o.y0 + fw, o.y1 - fw);
    }
  }

  // --- end walls (z = 0 faces +z, z = L faces -z) -------------------------------------------------------------
  for (const [zl, dir] of [[0, 1], [L, -1]] as const) {
    for (let j = 0; j + 1 < ROWS.length; j++) {
      const yb = ROWS[j]!;
      const yt = ROWS[j + 1]!;
      const isWalnut = (yb + yt) / 2 < WALNUT_TOP;
      const tile = isWalnut ? tileWalnut : tilePlaster;
      const acc = isWalnut ? wallsWalnut : wallsPlaster;
      const pts = [P(-wIn(yb), yb, zl), P(wIn(yb), yb, zl), P(wIn(yt), yt, zl), P(-wIn(yt), yt, zl)];
      const uvs: V2[] = pts.map((p) => [p[0] / tile, p[1] / tile] as V2);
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
  for (const s of [-1, 1] as const) {
    for (let j = 0; j < 6; j++) {
      const a = crownPts[j]!;
      const b = crownPts[j + 1]!;
      const mid = (j + 0.5) / 6 * (Math.PI / 2);
      shell.poly([P(s * a[0], a[1], 0), P(s * a[0], a[1], L), P(s * b[0], b[1], L), P(s * b[0], b[1], 0)], [s * Math.cos(mid) / 0.8, Math.sin(mid) / (ROOF - CEIL), 0]);
    }
    // crown top strip beside the hole
    shell.poly([P(s * WELL_TOP_HX, ROOF, 0), P(s * CROWN_X, ROOF, 0), P(s * CROWN_X, ROOF, L), P(s * WELL_TOP_HX, ROOF, L)], UP);
    // hole rim (vertical, facing the opening)
    shell.poly([P(s * WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0), P(s * WELL_TOP_HX, ROOF, WELL_TOP_Z0), P(s * WELL_TOP_HX, ROOF, WELL_TOP_Z1), P(s * WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1)], [-s, 0, 0]);
  }
  shell.poly([P(-WELL_TOP_HX, ROOF, 0), P(WELL_TOP_HX, ROOF, 0), P(WELL_TOP_HX, ROOF, WELL_TOP_Z0), P(-WELL_TOP_HX, ROOF, WELL_TOP_Z0)], UP);
  shell.poly([P(-WELL_TOP_HX, ROOF, WELL_TOP_Z1), P(WELL_TOP_HX, ROOF, WELL_TOP_Z1), P(WELL_TOP_HX, ROOF, L), P(-WELL_TOP_HX, ROOF, L)], UP);
  shell.poly([P(-WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0), P(WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z0), P(WELL_TOP_HX, ROOF, WELL_TOP_Z0), P(-WELL_TOP_HX, ROOF, WELL_TOP_Z0)], [0, 0, 1]);
  shell.poly([P(-WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1), P(WELL_TOP_HX, WELL_TOP_Y, WELL_TOP_Z1), P(WELL_TOP_HX, ROOF, WELL_TOP_Z1), P(-WELL_TOP_HX, ROOF, WELL_TOP_Z1)], [0, 0, -1]);
  // end caps close the body at both ends (outward faces)
  for (const [zl, dir] of [[0, -1], [L, 1]] as const) {
    const outline: V3[] = [];
    const wallYs = ROWS.filter((y) => y <= CEIL);
    for (const y of wallYs) outline.push(P(-(wIn(y) + WALL_T), y, zl));
    for (let j = 0; j <= 6; j++) outline.push(P(-crownPts[j]![0], crownPts[j]![1], zl));
    for (let j = 6; j >= 0; j--) outline.push(P(crownPts[j]![0], crownPts[j]![1], zl));
    for (let k = wallYs.length - 1; k >= 0; k--) outline.push(P(wIn(wallYs[k]!) + WALL_T, wallYs[k]!, zl));
    shell.poly(outline, [0, 0, dir]);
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
    // roof glass + brass glazing bars
    const gy = WELL_TOP_Y + 0.02;
    const roofGlass = [P(-WELL_TOP_HX, gy, WELL_TOP_Z0), P(WELL_TOP_HX, gy, WELL_TOP_Z0), P(WELL_TOP_HX, gy, WELL_TOP_Z1), P(-WELL_TOP_HX, gy, WELL_TOP_Z1)];
    glass.poly(roofGlass, UP);
    glass.poly(roofGlass, DOWN);
    const nBars = 6;
    for (let b = 0; b <= nBars; b++) {
      const zb = WELL_TOP_Z0 + ((WELL_TOP_Z1 - WELL_TOP_Z0) * b) / nBars;
      cbox(brass, -WELL_TOP_HX, WELL_TOP_HX, gy - 0.02, gy + 0.012, Z(zb - 0.02), Z(zb + 0.02), 0.004);
    }
    cbox(brass, -0.015, 0.015, gy - 0.02, gy + 0.012, Z(WELL_TOP_Z0), Z(WELL_TOP_Z1), 0.004);
  }

  // --- joinery: skirting, panelling, picture rail, doors -------------------------------------------------------
  {
    const skirtProfile = (s: number, y0: number): V2[] =>
      ([[0, 0], [0.026, 0], [0.026, 0.105], [0.019, 0.118], [0.019, 0.135], [0.01, 0.146], [0, 0.146]] as V2[]).map(([p, h]) => [s * (HW - p), y0 + h] as V2);
    // Deck-1 long walls; the east skirting stops at the stair foot.
    extrudeZ(joinery, skirtProfile(-1, Y1), Z(0), Z(L));
    extrudeZ(joinery, skirtProfile(1, Y1), Z(0), Z(STAIR_Z0 + 0.15));
    // Deck-1 end walls (between the long skirtings)
    const endSkirt = (zl: number, dir: number, x0: number, x1: number, y0: number): void => {
      const prof = ([[0, 0], [0.026, 0], [0.026, 0.105], [0.019, 0.118], [0.019, 0.135], [0.01, 0.146], [0, 0.146]] as V2[]).map(([p, h]) => [Z(zl) + dir * p, y0 + h] as V2);
      extrudeX(joinery, prof, x0, x1);
    };
    endSkirt(0, 1, -HW + 0.026, HW - 0.026, Y1);
    endSkirt(L, -1, -HW + 0.026, STAIR_X0, Y1);
    // Deck-2 (gallery side, landing)
    extrudeZ(joinery, skirtProfile(-1, Y2), Z(GAL_Z0), Z(L));
    extrudeZ(joinery, skirtProfile(1, Y2), Z(STAIR_Z1), Z(L));
    endSkirt(L, -1, -HW + 0.026, HW - 0.026, Y2);

    // Raised panels on the walls
    const PT = 0.022;
    const PC = 0.006;
    /** Fine brass bead framing a raised panel (rectangle in a vertical plane, proud of the wall). */
    const BEAD_GAP = 0.035;
    const BEAD_W = 0.009;
    const beadFrame = (xa: number, xb: number, ya: number, yb: number, za: number, zb: number): void => {
      // exactly one of (xa..xb) / (za..zb) is the thin axis; the frame lies in the other two.
      const g = BEAD_GAP;
      const w = BEAD_W;
      if (Math.abs(xb - xa) < Math.abs(zb - za)) {
        const [y0, y1, z0, z1] = [ya - g, yb + g, za - g, zb + g];
        box(brass, xa, xb, y0 - w, y0, z0 - w, z1 + w);
        box(brass, xa, xb, y1, y1 + w, z0 - w, z1 + w);
        box(brass, xa, xb, y0, y1, z0 - w, z0);
        box(brass, xa, xb, y0, y1, z1, z1 + w);
      } else {
        const [y0, y1, x0, x1] = [ya - g, yb + g, xa - g, xb + g];
        box(brass, x0 - w, x1 + w, y0 - w, y0, za, zb);
        box(brass, x0 - w, x1 + w, y1, y1 + w, za, zb);
        box(brass, x0 - w, x0, y0, y1, za, zb);
        box(brass, x1, x1 + w, y0, y1, za, zb);
      }
    };
    const sidePanel = (s: number, z0: number, z1: number, y0: number, y1: number): void => {
      if (z1 - z0 < 0.25 || y1 - y0 < 0.18) return;
      cbox(joinery, s * (HW - PT), s * HW, y0, y1, Z(z0), Z(z1), PC);
      beadFrame(s * (HW - 0.008), s * HW, y0, y1, Z(z0), Z(z1));
    };
    const PITCH = 1.4;
    const INS = 0.06;
    for (const s of [-1, 1] as const) {
      const ribbonEnd = s < 0 ? 12.4 : 8.0;
      for (let k = 0; k * PITCH < L - 0.1; k++) {
        const z0 = k * PITCH + INS;
        const z1 = (k + 1) * PITCH - INS;
        // wainscot under the ribbon
        if (!(s > 0 && z0 >= STAIR_Z0 + 1.3)) sidePanel(s, z0, z1, Y1 + 0.21, RIBBON.y0 - 0.08);
        // transom above the ribbon / tall panel where no ribbon
        if (z0 < ribbonEnd - 0.01) sidePanel(s, z0, z1, RIBBON.y1 + 0.08, SLAB_BOTTOM - 0.08);
        else {
          const lo = s > 0 ? Math.max(Y1 + 0.21, stairTopAt(z1) + 0.15) : Y1 + 0.21;
          sidePanel(s, z0, z1, lo, SLAB_BOTTOM - 0.08);
        }
        // upper band under the Deck-2 sills, clear of the gallery floor and the stair landing
        const bandOk = s < 0 ? z1 <= GAL_Z0 - 0.1 : z0 < STAIR_Z1 - 1.5;
        if (bandOk) sidePanel(s, z0, z1, SLAB_BOTTOM + 0.08, WALNUT_TOP - 0.08);
      }
      // brass picture rail on the Deck-1 datum
      const railZ1 = s < 0 ? GAL_Z0 : STAIR_Z1 - 0.8;
      cbox(brass, s * (HW - 0.012), s * HW, SLAB_BOTTOM + 0.005, SLAB_BOTTOM + 0.03, Z(0), Z(railZ1), 0.003);
    }

    // End walls: panel columns, with a door pair centred on each
    const endPanel = (zl: number, dir: number, x0: number, x1: number, y0: number, y1: number): void => {
      if (x1 - x0 < 0.25 || y1 - y0 < 0.18) return;
      cbox(joinery, x0, x1, y0, y1, Z(zl), Z(zl) + dir * PT, PC);
      beadFrame(x0, x1, y0, y1, Z(zl), Z(zl) + dir * 0.008);
    };
    const doorPair = (zl: number, dir: number, cx: number): void => {
      const w = 1.7;
      const h = 2.3;
      const z = Z(zl);
      const dp = (x0: number, x1: number, y0: number, y1: number, t: number, c: number): void => cbox(joinery, x0, x1, y0, y1, z, z + dir * t, c);
      // architrave
      dp(cx - w / 2 - 0.14, cx - w / 2, Y1, Y1 + h + 0.14, 0.05, 0.008);
      dp(cx + w / 2, cx + w / 2 + 0.14, Y1, Y1 + h + 0.14, 0.05, 0.008);
      dp(cx - w / 2 - 0.14, cx + w / 2 + 0.14, Y1 + h, Y1 + h + 0.14, 0.05, 0.008);
      // leaves with raised panels
      for (const sgn of [-1, 1]) {
        const xa = sgn < 0 ? cx - w / 2 : cx + 0.004;
        const xb = sgn < 0 ? cx - 0.004 : cx + w / 2;
        dp(xa, xb, Y1, Y1 + h, 0.032, 0.006);
        dp(xa + 0.1, xb - 0.1, Y1 + 0.12, Y1 + 0.95, 0.05, 0.008);
        dp(xa + 0.1, xb - 0.1, Y1 + 1.07, Y1 + h - 0.12, 0.05, 0.008);
        const px = sgn < 0 ? xb - 0.07 : xa + 0.07;
        cbox(brass, px - 0.012, px + 0.012, Y1 + 0.9, Y1 + 1.4, z + dir * 0.05, z + dir * 0.09, 0.004);
      }
      cbox(brass, cx - w / 2 - 0.14, cx + w / 2 + 0.14, Y1 + h + 0.14, Y1 + h + 0.16, z, z + dir * 0.058, 0.003);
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
        if (!hitsDoor) {
          endPanel(zl, dir, x0, x1, Y1 + 0.21, RIBBON.y0 - 0.08);
          endPanel(zl, dir, x0, x1, RIBBON.y0 + 0.08, SLAB_BOTTOM - 0.08);
        } else {
          endPanel(zl, dir, x0, x1, Y1 + 0.21, RIBBON.y0 - 0.08);
        }
        endPanel(zl, dir, x0, x1, SLAB_BOTTOM + 0.08, WALNUT_TOP - 0.08);
      }
    };
    endColumns(0, 1, -HW, HW, 0);
    doorPair(0, 1, 0);
    endColumns(L, -1, -HW, STAIR_X0, -0.7);
    doorPair(L, -1, -0.7);
  }

  // --- balustrades (bronze-capped glass) -----------------------------------------------------------------------
  {
    const balRun = (xa: number, za: number, xb: number, zb: number, y: number): void => {
      const len = Math.hypot(xb - xa, zb - za);
      const n = Math.max(1, Math.ceil(len / 1.3));
      const along: V3 = vnorm([xb - xa, 0, zb - za]);
      const perp: V3 = [along[2], 0, -along[0]];
      const at = (t: number): [number, number] => [xa + (xb - xa) * t, za + (zb - za) * t];
      const hx = Math.abs(along[0]) > 0.5;
      const post = (t: number): void => {
        const [px, pz] = at(t);
        cbox(brass, px - 0.0225, px + 0.0225, y, y + 1.0, Z(pz - 0.0225), Z(pz + 0.0225), 0.006);
      };
      for (let i = 0; i <= n; i++) post(i / n);
      for (let i = 0; i < n; i++) {
        const [ax, az] = at(i / n);
        const [bx, bz] = at((i + 1) / n);
        const g0: V3 = P(ax + along[0] * 0.03, y + 0.07, az + along[2] * 0.03);
        const g1: V3 = P(bx - along[0] * 0.03, y + 0.07, bz - along[2] * 0.03);
        const pane = [g0, g1, [g1[0], y + 0.94, g1[2]] as V3, [g0[0], y + 0.94, g0[2]] as V3];
        glass.poly(pane, perp);
        glass.poly(pane, vscale(perp, -1));
      }
      const mn = (a: number, b: number): number => Math.min(a, b);
      const mx = (a: number, b: number): number => Math.max(a, b);
      if (hx) {
        cbox(brass, mn(xa, xb) - 0.0225, mx(xa, xb) + 0.0225, y + 0.95, y + 0.995, Z(za - 0.035), Z(za + 0.035), 0.008);
        cbox(brass, mn(xa, xb) - 0.0225, mx(xa, xb) + 0.0225, y, y + 0.07, Z(za - 0.03), Z(za + 0.03), 0.006);
      } else {
        cbox(brass, xa - 0.035, xa + 0.035, y + 0.95, y + 0.995, Z(mn(za, zb) - 0.0225), Z(mx(za, zb) + 0.0225), 0.008);
        cbox(brass, xa - 0.03, xa + 0.03, y, y + 0.07, Z(mn(za, zb) - 0.0225), Z(mx(za, zb) + 0.0225), 0.006);
      }
    };
    const edgeIn = 0.075;
    balRun(-HW + 0.03, GAL_Z0 + edgeIn, GAL_X1 - edgeIn, GAL_Z0 + edgeIn, Y2);
    balRun(GAL_X1 - edgeIn, GAL_Z0 + edgeIn, GAL_X1 - edgeIn, STAIR_Z1 - edgeIn, Y2);
    balRun(GAL_X1 - edgeIn, STAIR_Z1 - edgeIn, STAIR_X0 + 0.03, STAIR_Z1 - edgeIn, Y2);

    // Stair flight rail on the open (west) edge
    const rx = STAIR_X0 + 0.045;
    const nose = (zl: number): number => stairNoseY(zl);
    const posts: number[] = [];
    for (let i = 0; i <= STAIR_RISERS - 1; i += 3) posts.push(STAIR_Z0 + i * STAIR_GOING + 0.04);
    posts.push(STAIR_Z1 - 0.04);
    for (const zp of posts) cbox(brass, rx - 0.0225, rx + 0.0225, nose(zp), nose(zp) + 0.99, Z(zp - 0.0225), Z(zp + 0.0225), 0.006);
    for (let i = 0; i + 1 < posts.length; i++) {
      const za = posts[i]! + 0.03;
      const zb = posts[i + 1]! - 0.03;
      const pane = [P(rx, nose(za) + 0.07, za), P(rx, nose(zb) + 0.07, zb), P(rx, nose(zb) + 0.94, zb), P(rx, nose(za) + 0.94, za)];
      glass.poly(pane, [1, 0, 0]);
      glass.poly(pane, [-1, 0, 0]);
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
  for (const [name, { mat, acc }] of parts) {
    const geo = acc.build(lib, mat);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, lib.get(mat));
    mesh.name = name;
    mesh.userData.mat = mat;
    group.add(mesh);
    meshes.push(mesh);
  }

  const anchors: LabAnchors = {
    sofa: [-1.5, Y1, Z(3.0)],
    sofaYaw: Math.PI / 2,
    tree: [1.15, Y1, Z(5.0)],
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
