import * as THREE from 'three';
import { PLAYER } from '../../../layout';
import type { Region, Shape } from '../../../player/regions';
import { STERN_END, sternParts, sternRail } from '../../exterior/prow';
import { IX, type SectionPlan, type ShellContext } from '../section';
import { DOWN, UP, box, cbox, tube, uniqSorted, vadd, vnorm, vscale, type Acc, type V2, type V3 } from '../kit';
import { RAIL, SKIRT, planarPanels, planarRun, planarWall, type Plane } from '../joinery';
import { surface, sweepTube } from '../shapes';
import { HEARTH, bookcase, chandelier, desk, deskChair, floorLamp, hearth, ladder, lounge, picture, rug, sideTable, telescope } from './sternFurniture';

/**
 * The Stern (Phase 4, spec §6.3 / §6.7): the train's last room, a quiet drawing room looking back down the line.
 *
 * The Promenade ends in a round-cornered walnut portal under a low gallery lined with books; two steps on, the ceiling
 * lifts two decks and the room runs to the framed glass end: a racetrack of light overhead, slender walnut ribs bending
 * with the hull, a fluted travertine hearth of river stones with a water-vapour fire, deep armchairs, a writing desk.
 * The hull's last corners are walnut, turning into the glass. Two tall glazed leaves stand slid open behind the outer
 * panes: past them the teak terrace, behind its glass balustrade and teak rail, is the edge of the city.
 *
 * Deck 3 (up the stair at the section's front): a hall with two landscapes, then the gallery library, its bowed front
 * over the drawing room. Deck 1 stays behind the stair lobby's closed doors.
 *
 * Everything past `IX.sternEndZ` follows the exterior end volume (exterior/prow.ts `sternParts`), so the inner skin, the
 * glass, the doorway and the balustrade agree with what is seen from outside.
 */
const C = PLAYER.wallClearance;
const F = IX.floor;
const Cl = IX.ceil;
const F2 = F[1];
const F3 = F[2];

export const STERN = {
  /** Portal wall: Promenade face and drawing-room face (on the pier between two Deck-2 windows). */
  entry: 413.15,
  room: 413.45,
  portal: { x: -1.62, w: 1.6, h: 2.42 },
  /** Deck-3 wall between the hall and the gallery library: both faces. */
  upperWall: 412.7,
  upperRoom: 412.92,
  upperDoor: { w: 1.4, h: 2.2 },
  /** Gallery front: where it leaves the side walls, and how far it bows out at the centre. */
  gallery: 417.1,
  bow: 0.7,
  ribs: [417.1, 419.1, 421.1, 423.1],
  /** The lit racetrack in the ceiling: z extent, half width, height of its top. */
  tray: { z0: 418.4, z1: 424.9, half: 1.25, y: 10.03 },
  hearth: [0.1, 422.45] as V2,
  telescope: [1.72, 427.42] as V2,
} as const;

/** Slab hole, ceiling and end walls left to this module. */
export function sternPlan(plan: SectionPlan): void {
  plan.holes[3].push({ x0: -3, x1: 3, z0: STERN.gallery, z1: plan.zb });
  plan.topCeilingGaps = [{ x0: -3, x1: 3, z0: STERN.gallery, z1: plan.zb }];
  plan.endWallSkip = [2, 3];
}

export interface SternBuild {
  regions: Region[];
  /** The fire, its vapour and its light on the floor. */
  extras: THREE.Object3D[];
}

// ------------------------------------------------------------------------------------------------ the end's inner skin
const RAKE_TOP = 9.2; // the face stops leaning here and rolls into the roof
const R_ROLL = 1.0;
const { up: UPPER, low: LOWER } = sternParts();
const marks = UPPER.o.h.marks;
/** Glass outline: half width up the tumblehome, tabulated from the exterior. */
const OUTLINE: V2[] = Array.from({ length: 49 }, (_, k) => {
  const p = UPPER.inset(marks.waist + ((marks.shoulder - marks.waist) * k) / 48, STERN_END.glassInset);
  return [p[1], p[0]];
});
const glassHalf = (y: number): number => {
  if (y <= OUTLINE[0]![0]) return OUTLINE[0]![1];
  for (let k = 0; k + 1 < OUTLINE.length; k++) {
    const [ya, xa] = OUTLINE[k]!;
    const [yb, xb] = OUTLINE[k + 1]!;
    if (y <= yb) return xa + ((xb - xa) * (y - ya)) / (yb - ya);
  }
  return OUTLINE[OUTLINE.length - 1]![1];
};
const glassTop = (x: number): number => {
  const yc = UPPER.o.h.roofY - STERN_END.glassInset;
  const r = 9 - STERN_END.glassInset;
  return yc - (r - Math.sqrt(r * r - x * x));
};
/** Top corners of the glass outline. */
const CORNER: V2 = (() => {
  let y = 8.9;
  while (glassTop(glassHalf(y)) < y) y -= 0.002;
  return [glassHalf(y), y];
})();
const SILL = F2 + 0.135;
/** The glass plane and the room-side face of the end wall. */
const zGlass = (x: number, y: number): number => UPPER.zf(x, y);
const zFace = (x: number, y: number): number => {
  const over = Math.min(0.98, Math.max(0, y - RAKE_TOP));
  return UPPER.zf(x, Math.min(y, RAKE_TOP)) - IX.wallInset - (R_ROLL - Math.sqrt(R_ROLL * R_ROLL - over * over));
};
const doorHalf = (y: number): number => glassHalf(y) * STERN_END.doorC;

/** Plan line of the inner skin at height y, east side: along the flank, round the corner, along the face to x = xe. */
interface PlanPt { x: number; z: number; l: number }
function planLine(w: number, y: number, xe: number): PlanPt[] {
  const rc = Math.min(R_ROLL, w - 1.24);
  const cx = w - rc;
  const zf = zFace(cx, y);
  const pts: V2[] = [];
  const z0 = IX.sternEndZ;
  const zc = zf - rc;
  for (let k = 0; k < 5; k++) pts.push([w, z0 + ((zc - z0) * k) / 5]);
  // the corner: a cubic from the flank's heading to the face's, as the exterior rolls it
  const K = 0.5523 * rc;
  const e = 1e-3;
  const tx = -1;
  const tz = -(zFace(cx, y) - zFace(cx - e, y)) / e;
  const tl = Math.hypot(tx, tz);
  const P: V2[] = [[w, zc], [w, zc + K], [cx - (K * tx) / tl, zf - (K * tz) / tl], [cx, zf]];
  for (let k = 0; k <= 12; k++) {
    const s = k / 12;
    const m = 1 - s;
    const c = [m * m * m, 3 * m * m * s, 3 * m * s * s, s * s * s];
    pts.push([P.reduce((a, p, i) => a + c[i]! * p[0], 0), P.reduce((a, p, i) => a + c[i]! * p[1], 0)]);
  }
  for (let k = 1; k <= 3; k++) {
    const x = cx + ((xe - cx) * k) / 3;
    pts.push([x, zFace(x, y)]);
  }
  let l = 0;
  return pts.map(([x, z], k) => {
    if (k) l += Math.hypot(x - pts[k - 1]![0], z - pts[k - 1]![1]);
    return { x, z, l };
  });
}
const N_PLAN = 21; // points of a plan line

/** Build the Stern's rooms into the section; returns its walkable regions and the fire. */
export function buildStern(ctx: ShellContext): SternBuild {
  const regions: Region[] = [];
  entryWall(ctx);
  endBay(ctx);
  glassEnd(ctx);
  ceiling(ctx);
  for (const z of STERN.ribs) rib(ctx, z);
  gallery(ctx, regions);
  terrace(ctx, regions);
  const extras = furnish(ctx, regions);
  return { regions, extras };
}

// ------------------------------------------------------------------------------------------------ walls and portals
/** A round-cornered walnut portal through a wall: architraves on both faces, a lined reveal and a brass bead. */
function portal(ctx: ShellContext, xc: number, w: number, y0: number, h: number, zA: number, zB: number): { u0: number; u1: number; y0: number; y1: number } {
  const trim = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const A = 0.09;
  const D = 0.03;
  const r = 0.38;
  const n = 10;
  const x0 = xc - w / 2;
  const x1 = xc + w / 2;
  const y1 = y0 + h;
  // inner outline from the left foot over the top to the right foot, with the outer point each one faces
  const inner: V2[] = [[x0, y0], [x0, y0 + 0.9], [x0, y1 - r]];
  const outer: V2[] = [[x0 - A, y0], [x0 - A, y0 + 0.9], [x0 - A, y1 - r]];
  for (let k = 1; k <= n; k++) {
    const a = Math.PI - (k / n) * (Math.PI / 2);
    inner.push([x0 + r + r * Math.cos(a), y1 - r + r * Math.sin(a)]);
    outer.push(k < n / 2 ? [x0 - A, y1 - r + (r + A) * Math.tan((k / n) * (Math.PI / 2))] : [x0 + r - (r + A) * Math.tan(Math.PI / 2 - (k / n) * (Math.PI / 2)), y1 + A]);
  }
  for (let k = inner.length - 1; k >= 0; k--) {
    inner.push([2 * xc - inner[k]![0], inner[k]![1]]);
    outer.push([2 * xc - outer[k]![0], outer[k]![1]]);
  }
  let run = 0;
  for (let k = 0; k + 1 < inner.length; k++) {
    const [a, b, c, d] = [inner[k]!, inner[k + 1]!, outer[k + 1]!, outer[k]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    for (const [z, dir] of [[zA, -1], [zB, 1]] as const) {
      const zf = z + dir * D;
      trim.vertical = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
      trim.poly([[a[0], a[1], zf], [b[0], b[1], zf], [c[0], c[1], zf], [d[0], d[1], zf]], [0, 0, dir]);
      if (Math.hypot(c[0] - d[0], c[1] - d[1]) > 1e-6) {
        const mid: V3 = [(c[0] + d[0]) / 2 - xc, Math.max(0, (c[1] + d[1]) / 2 - (y1 - r)), 0];
        trim.poly([[d[0], d[1], z], [c[0], c[1], z], [c[0], c[1], zf], [d[0], d[1], zf]], Math.abs(c[1] - d[1]) > Math.abs(c[0] - d[0]) ? [mid[0], 0, 0] : UP);
      }
    }
    trim.vertical = false;
    // the reveal: smooth round the corners, grain along the opening
    const nor = (p: V2): V3 => {
      const cxn = p[0] < xc ? x0 + r : x1 - r;
      if (p[1] <= y1 - r + 1e-9) return [p[0] < xc ? 1 : -1, 0, 0];
      if ((p[0] - (x0 + r)) * (p[0] - (x1 - r)) <= 1e-9) return DOWN;
      return vnorm([cxn - p[0], y1 - r - p[1], 0]);
    };
    const t = trim.tile;
    const za = zA - D;
    const zb = zB + D;
    trim.uvPoly([[a[0], a[1], za], [b[0], b[1], za], [b[0], b[1], zb], [a[0], a[1], zb]], [[run / t, 0], [(run + len) / t, 0], [(run + len) / t, (zb - za) / t], [run / t, (zb - za) / t]], [xc - (a[0] + b[0]) / 2, y0 + 1 - (a[1] + b[1]) / 2, 0], [nor(a), nor(b), nor(b), nor(a)]);
    run += len;
  }
  // a brass bead let into the middle of the reveal, and the sill
  const zm = (zA + zB) / 2;
  const bead = inner.filter((p, k) => k === 0 || Math.hypot(p[0] - inner[k - 1]![0], p[1] - inner[k - 1]![1]) > 1e-6).map(([x, y]): V3 => [x, y, zm]);
  sweepTube(brass, bead, 0.007, 6, [false, false]);
  cbox(brass, x0 + 0.01, x1 - 0.01, y0, y0 + 0.004, zm - 0.02, zm + 0.02, 0.0015, ['y-']);
  return { u0: x0 - A, u1: x1 + A, y0, y1: y1 + A };
}

/** Skirting, brass rail and raised panels on a cross wall between u0 and u1. */
function dress(ctx: ShellContext, p: Plane, u0: number, u1: number, yF: number, capA: boolean, capB: boolean): void {
  if (u1 - u0 < 0.08) return;
  planarRun(ctx.parts.get('trim', 'flagshipWalnut', 'vertex'), p, SKIRT, yF, u0, u1, capA, capB, true);
  planarRun(ctx.parts.get('brass', 'brass', 'vertex'), p, RAIL, yF + IX.datum, u0, u1, capA, capB, false);
  planarPanels(ctx, p, u0, u1, yF + 0.2, yF + IX.datum - 0.1);
}

/** A cross wall standing in a ceiling cove: closes the recess above it. */
function covePlug(ctx: ShellContext, z: number, dir: 1 | -1, y: number): void {
  const pla = ctx.parts.get('wallsPlaster', 'flagshipPlaster', 'lightmap');
  const yR = y + IX.coveUp;
  const xo = Math.min(ctx.w(y, z) - IX.coveGap, ctx.w(yR + 0.01, z) - 0.03);
  for (const s of [-1, 1]) pla.poly([[s * (xo - IX.coveW), y, z], [s * xo, y, z], [s * xo, yR, z], [s * (xo - IX.coveW), yR, z]], [0, 0, dir]);
}

function entryWall(ctx: ShellContext): void {
  const { x, w, h } = STERN.portal;
  const xIn = -0.45;
  // the Promenade's side
  const hole = portal(ctx, x, w, F2, h, STERN.entry, STERN.room);
  const a: Plane = { axis: 'z', at: STERN.entry, dir: -1 };
  planarWall(ctx, a, -3, xIn, F2, Cl[1], F2 + IX.datum, [hole]);
  dress(ctx, a, -ctx.w(F2 + IX.datum, a.at) + 0.03, hole.u0, F2, false, false);
  dress(ctx, a, hole.u1, xIn - 0.03, F2, false, false);
  covePlug(ctx, a.at, -1, Cl[1]);
  // the room's side
  const b: Plane = { axis: 'z', at: STERN.room, dir: 1 };
  planarWall(ctx, b, -3, 3, F2, Cl[1], F2 + IX.datum, [hole]);
  dress(ctx, b, -ctx.w(F2 + IX.datum, b.at) + 0.03, hole.u0, F2, false, false);
  covePlug(ctx, b.at, 1, Cl[1]);
}

// ------------------------------------------------------------------------------------------------ the end bay
/** Rows of the end wall: the glass corner and the trim lines are exact. */
const ROWS = uniqSorted([F2, SILL, F2 + IX.datum, ...STERN_END.transom, CORNER[1], RAKE_TOP, Cl[2], ...Array.from({ length: 28 }, (_, k) => F2 + 0.2 * (k + 1)).filter((y) => y < Cl[2])], 0.03);

function endBay(ctx: ShellContext): void {
  const wal = ctx.parts.get('endWall', 'flagshipWalnut', 'lightmap');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const trim = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const tW = wal.tile;
  const w = (y: number): number => ctx.w(y, IX.sternEndZ);
  const xEnd = (y: number): number => (y <= CORNER[1] ? glassHalf(y) : CORNER[0]);
  const lines = new Map<number, PlanPt[]>();
  const line = (y: number): PlanPt[] => {
    let l = lines.get(y);
    if (!l) lines.set(y, (l = planLine(w(y), y, xEnd(y))));
    return l;
  };
  const idx = Array.from({ length: N_PLAN }, (_, k) => k);
  for (const s of [-1, 1]) {
    // the walnut skin: flank, corner and face in one bookmatched sheet, grain up the wall
    surface(wal, (u, y) => {
      const l = line(y);
      const k = Math.min(N_PLAN - 2, Math.floor(u));
      const f = u - k;
      const [a, b] = [l[k]!, l[k + 1]!];
      return [s * (a.x + (b.x - a.x) * f), y, a.z + (b.z - a.z) * f];
    }, 0, 0, {
      us: idx, vs: ROWS,
      uv: (u, y) => [y / tW, line(ROWS[0]!)[Math.round(u)]!.l / tW],
      out: (p) => [-p[0], 0, IX.sternEndZ - 0.5 - p[2]],
    });
    // brass inlays: the wainscot rail and three verticals running up into the ceiling
    const inlay = (k: number): V3[] => ROWS.map((y) => {
      const q = line(y);
      const [a, b] = [q[k - 1]!, q[k + 1]!];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      return [s * (q[k]!.x - ((b.z - a.z) / l) * -0.001), y, q[k]!.z - 0.001] as V3;
    });
    for (const k of [5, 11, 17]) sweepTube(brass, inlay(k), 0.0055, 6, [false, false]);
    // skirting and rail follow the curve
    const curve = (y: number, to: number): { p: V3; n: V3 }[] => {
      const q = line(y).slice(0, to);
      return q.map((c, k) => {
        const a = q[Math.max(0, k - 1)]!;
        const b = q[Math.min(q.length - 1, k + 1)]!;
        const l = Math.hypot(b.x - a.x, b.z - a.z);
        return { p: [s * c.x, y, c.z] as V3, n: [(-s * (b.z - a.z)) / l, 0, (b.x - a.x) / l] as V3 };
      });
    };
    sweepProfile(trim, SKIRT, curve(F2, N_PLAN), true);
    sweepProfile(brass, RAIL, curve(ROWS.find((y) => Math.abs(y - F2 - IX.datum) < 1e-6)!, N_PLAN - 1), false);
  }
  // above the glass
  const xs = Array.from({ length: 9 }, (_, k) => -CORNER[0] + (2 * CORNER[0] * k) / 8);
  const top = ROWS.filter((y) => y > 8.95);
  surface(wal, (x, v) => {
    const y = v < 1 ? glassTop(x) + (top[0]! - glassTop(x)) * v : top[Math.round(v) - 1]!;
    return [x, y, zFace(x, y)];
  }, 0, 0, { us: xs, vs: [0, ...top.map((_, k) => k + 1)], uv: (x, _v, p) => [p[1] / tW, (line(F2)[N_PLAN - 1]!.l + CORNER[0] - Math.abs(x)) / tW], out: () => [0, 0, -1] });

  // the floor runs out to the skin, and through the doorway to the glass line
  const floor = ctx.parts.get('floor2', 'flagshipTravertine', 'lightmap');
  const q = line(F2);
  for (const s of [-1, 1]) {
    const pts = q.slice(5).map((c): V2 => [c.x, c.z]);
    pts.push([doorHalf(F2), zFace(doorHalf(F2), F2)]);
    for (let k = 0; k + 1 < pts.length; k++) {
      const [a, b] = [pts[k]!, pts[k + 1]!];
      floor.poly([[s * a[0], F2, IX.sternEndZ], [s * b[0], F2, IX.sternEndZ], [s * b[0], F2, b[1]], [s * a[0], F2, a[1]]], UP);
    }
  }
  const dh = doorHalf(F2);
  for (let k = 0; k < 4; k++) {
    const a = -dh + (2 * dh * k) / 4;
    const b = -dh + (2 * dh * (k + 1)) / 4;
    floor.poly([[a, F2, IX.sternEndZ], [b, F2, IX.sternEndZ], [b, F2, zGlass(b, F2) - 0.004], [a, F2, zGlass(a, F2) - 0.004]], UP);
    // brass threshold, following the end's curve
    const zo = (x: number, o: number): number => zGlass(x, F2) + o;
    brass.poly([[a, F2 + 0.006, zo(a, -0.16)], [b, F2 + 0.006, zo(b, -0.16)], [b, F2 + 0.006, zo(b, 0.012)], [a, F2 + 0.006, zo(a, 0.012)]], UP);
    brass.poly([[a, F2, zo(a, -0.166)], [b, F2, zo(b, -0.166)], [b, F2 + 0.006, zo(b, -0.16)], [a, F2 + 0.006, zo(a, -0.16)]], [0, 1, -1]);
  }
}

/** Sweep a (d off the wall, v up) profile along a curve with wall normals. */
function sweepProfile(acc: Acc, prof: readonly V2[], curve: { p: V3; n: V3 }[], dropBottom: boolean): void {
  const at = (k: number, i: number): V3 => {
    const { p, n } = curve[k]!;
    const [d, v] = prof[i]!;
    return [p[0] + n[0] * d, p[1] + v, p[2] + n[2] * d];
  };
  let run = 0;
  for (let k = 0; k + 1 < curve.length; k++) {
    const len = Math.hypot(curve[k + 1]!.p[0] - curve[k]!.p[0], curve[k + 1]!.p[2] - curve[k]!.p[2]);
    for (let i = 0; i + 1 < prof.length; i++) {
      const [da, va] = prof[i]!;
      const [db, vb] = prof[i + 1]!;
      if (dropBottom && va === 0 && vb === 0) continue;
      const l = Math.hypot(db - da, vb - va);
      const nd = (vb - va) / l;
      const nv = -(db - da) / l;
      const nor = (j: number): V3 => vadd(vscale(curve[j]!.n, nd), [0, nv, 0]);
      const t = acc.tile;
      acc.uvPoly([at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i + 1)], [[run / t, (da + va) / t], [(run + len) / t, (da + va) / t], [(run + len) / t, (db + vb) / t], [run / t, (db + vb) / t]], nor(k), [nor(k), nor(k + 1), nor(k + 1), nor(k)]);
    }
    run += len;
  }
}

/** The glass outline as a path: east door jamb foot -> sill -> up -> over -> down -> west jamb foot. */
function outline(): V2[] {
  const side = uniqSorted([SILL, ...STERN_END.transom, ...ROWS.filter((y) => y > SILL && y < CORNER[1])], 0.02).map((y): V2 => [glassHalf(y), y]);
  const top = Array.from({ length: 11 }, (_, k): V2 => {
    const x = CORNER[0] * (1 - (2 * k) / 10);
    return [x, glassTop(x)];
  });
  const jamb = doorHalf(SILL);
  return [[jamb, SILL], [(jamb + glassHalf(SILL)) / 2, SILL], ...side, ...top, ...side.map(([x, y]): V2 => [-x, y]).reverse(), [-(jamb + glassHalf(SILL)) / 2, SILL], [-jamb, SILL]];
}

/** Reveal, bronze frame, mullions and the two slid-open leaves of the glass end. */
function glassEnd(ctx: ShellContext): void {
  const trim = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const wal = ctx.parts.get('endWall', 'flagshipWalnut', 'lightmap');
  const O = outline();
  const t = trim.tile;
  /** 2D inward normal of segment k. */
  const inN = (k: number): V2 => {
    const [a, b] = [O[k]!, O[k + 1]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  let run = 0;
  for (let k = 0; k + 1 < O.length; k++) {
    const [a, b] = [O[k]!, O[k + 1]!];
    const n = inN(k);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dA = zGlass(...a) - 0.006 - zFace(...a);
    const dB = zGlass(...b) - 0.006 - zFace(...b);
    trim.uvPoly([[a[0], a[1], zFace(...a)], [b[0], b[1], zFace(...b)], [b[0], b[1], zFace(...b) + dB], [a[0], a[1], zFace(...a) + dA]], [[run / t, 0], [(run + len) / t, 0], [(run + len) / t, dB / t], [run / t, dA / t]], [n[0], n[1], 0]);
    run += len;
  }
  // a brass bead round the opening, on the room side
  sweepTube(brass, O.slice(1, -1).map(([x, y]) => [x, y, zFace(x, y)]), 0.009, 6, [false, false]);
  // the sills under the outer panes (the walnut face between the outline's foot and the door jambs)
  for (const s of [-1, 1]) {
    const xj = doorHalf(F2);
    const xo = glassHalf(F2);
    const n = 3;
    for (let k = 0; k < n; k++) {
      const a = xj + ((xo - xj) * k) / n;
      const b = xj + ((xo - xj) * (k + 1)) / n;
      wal.poly([[s * a, F2, zFace(a, F2)], [s * b, F2, zFace(b, F2)], [s * b, SILL, zFace(b, SILL)], [s * a, SILL, zFace(a, SILL)]], [0, 0, -1]);
    }
    trim.poly([[s * xj, F2, zFace(xj, F2)], [s * xj, F2, zGlass(xj, F2) - 0.006], [s * doorHalf(SILL), SILL, zGlass(xj, SILL) - 0.006], [s * doorHalf(SILL), SILL, zFace(xj, SILL)]], [-s, 0, 0]);
  }
  /** A slim bar on the glass's inner side along `path`, half width `hw` across `side`. */
  const barOn = (acc: Acc, path: V2[], side: V2, hw: number, z0: number, z1: number): void => {
    const pt = (q: V2, u: number, o: number): V3 => {
      const x = q[0] + side[0] * u;
      const y = q[1] + side[1] * u;
      return [x, y, zGlass(x, y) - o];
    };
    for (let k = 0; k + 1 < path.length; k++) {
      const [a, b] = [path[k]!, path[k + 1]!];
      acc.poly([pt(a, -hw, z1), pt(b, -hw, z1), pt(b, hw, z1), pt(a, hw, z1)], [0, 0, -1]);
      for (const u of [-hw, hw]) acc.poly([pt(a, u, z0), pt(b, u, z0), pt(b, u, z1), pt(a, u, z1)], [side[0] * u, side[1] * u, 0]);
    }
  };
  const tr = (STERN_END.transom[0] + STERN_END.transom[1]) / 2;
  const col = (c: number, y0: number, y1: number): V2[] => uniqSorted([y0, y1, ...ROWS.filter((y) => y > y0 && y < y1)], 0.02).map((y) => [c * glassHalf(y), y]);
  const topAt = (c: number): number => glassTop(c * CORNER[0]) - 0.004;
  for (const c of [-STERN_END.doorC, STERN_END.doorC]) barOn(bronze, col(c, F2, topAt(c)), [1, 0], 0.03, 0.004, 0.062);
  barOn(bronze, col(0, STERN_END.transom[1], topAt(0)), [1, 0], 0.03, 0.004, 0.062);
  for (const [c0, c1] of [[-1, -STERN_END.doorC], [-STERN_END.doorC, STERN_END.doorC], [STERN_END.doorC, 1]] as const) {
    const g = glassHalf(tr);
    const pad = (c: number): number => (Math.abs(c) < 1 ? 0.03 * -Math.sign(c) * (Math.abs(c0) + Math.abs(c1) > 1.2 && Math.abs(c) < 1 ? -1 : 1) : 0);
    const xa = c0 * g + pad(c0);
    const xb = c1 * g + pad(c1);
    barOn(bronze, Array.from({ length: 5 }, (_, k): V2 => [xa + ((xb - xa) * k) / 4, tr]), [0, 1], 0.035, 0.004, 0.066);
  }
  // the two tall leaves, slid behind the outer panes
  for (const s of [-1, 1]) {
    const c0 = 0.545;
    const c1 = 0.975;
    const y0 = SILL + 0.02;
    const y1 = STERN_END.transom[0] - 0.02;
    const P = (c: number, y: number, o: number): V3 => {
      const x = s * c * glassHalf(y);
      return [x, y, zGlass(x, y) - o];
    };
    const stile = (ca: number, cb: number, ya: number, yb: number): void => {
      const rows = uniqSorted([ya, yb, ...ROWS.filter((y) => y > ya && y < yb)], 0.02);
      for (let k = 0; k + 1 < rows.length; k++) {
        const [a, b] = [rows[k]!, rows[k + 1]!];
        brass.poly([P(ca, a, 0.112), P(cb, a, 0.112), P(cb, b, 0.112), P(ca, b, 0.112)], [0, 0, -1]);
        for (const c of [ca, cb]) brass.poly([P(c, a, 0.08), P(c, a, 0.112), P(c, b, 0.112), P(c, b, 0.08)], [s * (c - (ca + cb) / 2), 0, 0]);
      }
      for (const y of [ya, yb]) brass.poly([P(ca, y, 0.08), P(cb, y, 0.08), P(cb, y, 0.112), P(ca, y, 0.112)], [0, y - (ya + yb) / 2, 0]);
    };
    const f = 0.024;
    stile(c0, c0 + f, y0, y1);
    stile(c1 - f, c1, y0, y1);
    stile(c0 + f, c1 - f, y0, y0 + 0.09);
    stile(c0 + f, c1 - f, y1 - 0.05, y1);
    const rows = uniqSorted([y0 + 0.09, y1 - 0.05, ...ROWS.filter((y) => y > y0 + 0.09 && y < y1 - 0.05)], 0.02);
    for (let k = 0; k + 1 < rows.length; k++) glass.poly([P(c0 + f, rows[k]!, 0.096), P(c1 - f, rows[k]!, 0.096), P(c1 - f, rows[k + 1]!, 0.096), P(c0 + f, rows[k + 1]!, 0.096)], [0, 0, -1]);
    // a long pull on the leading stile
    const cp = c0 + f / 2;
    tube(brass, P(cp, F2 + 0.85, 0.15), P(cp, F2 + 1.35, 0.15), 0.009, 8, [true, true]);
    for (const y of [F2 + 0.92, F2 + 1.28]) tube(brass, P(cp, y, 0.112), P(cp, y, 0.15), 0.006, 6, [false, false]);
  }
}

// ------------------------------------------------------------------------------------------------ ceiling and ribs
const trayHalf = (z: number): number => {
  const { z0, z1, half } = STERN.tray;
  const c = z < z0 + half ? z0 + half : z > z1 - half ? z1 - half : z;
  return Math.sqrt(Math.max(0, half * half - (z - c) ** 2));
};
/** The racetrack outline (x, z) with outward normals, counter-clockwise; `d` grows it. */
export function racetrack(cx: number, zA: number, zB: number, half: number, n: number, d = 0): { p: V2; n: V2 }[] {
  const out: { p: V2; n: V2 }[] = [];
  for (const [zc, a0] of [[zB - half, 0], [zA + half, Math.PI]] as const) {
    for (let k = 0; k <= n; k++) {
      const a = a0 + (k / n) * Math.PI;
      const nn: V2 = [Math.cos(a), Math.sin(a)];
      out.push({ p: [cx + nn[0] * (half + d), zc + nn[1] * (half + d)], n: nn });
    }
  }
  return out;
}

function ceiling(ctx: ShellContext): void {
  const pla = ctx.parts.get('ceiling', 'flagshipPlaster', 'lightmap');
  const wash = ctx.parts.get('coveWash', 'coveWash', 'vertex');
  const glow = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const y = Cl[2];
  const { z0: T0, z1: T1, half, y: yT } = STERN.tray;
  const w = ctx.w(y, IX.sternEndZ);
  // round the tray in strips across the room
  const n = 14;
  const zs = uniqSorted([STERN.gallery, T0, T1, ...Array.from({ length: n + 1 }, (_, k) => T0 + half - half * Math.cos((k / n) * (Math.PI / 2))), ...Array.from({ length: n + 1 }, (_, k) => T1 - half + half * Math.sin((k / n) * (Math.PI / 2)))], 1e-4);
  for (let k = 0; k + 1 < zs.length; k++) {
    const [a, b] = [zs[k]!, zs[k + 1]!];
    if (b <= T0 + 1e-6) pla.poly([[-w, y, a], [w, y, a], [w, y, b], [-w, y, b]], DOWN);
    else for (const s of [-1, 1]) pla.poly([[s * trayHalf(a), y, a], [s * w, y, a], [s * w, y, b], [s * trayHalf(b), y, b]], DOWN);
  }
  // from the tray's end to the curved end wall
  const pts = planLine(w, y, CORNER[0]).slice(5).map((c): V2 => [c.x, c.z]);
  pts.push([CORNER[0] / 2, zFace(CORNER[0] / 2, y)], [0, zFace(0, y)]);
  for (let k = 0; k + 1 < pts.length; k++) {
    const [a, b] = [pts[k]!, pts[k + 1]!];
    for (const s of [-1, 1]) pla.poly([[s * a[0], y, T1], [s * b[0], y, T1], [s * b[0], y, b[1]], [s * a[0], y, a[1]]], DOWN);
  }
  // the tray: an upstand with a hidden line of light, its lid washed from the edge
  const L = racetrack(0, T0, T1, half, 20);
  const lip = racetrack(0, T0, T1, half, 20, -0.05);
  const yLip = y + 0.03;
  const N = L.length;
  for (let k = 0; k < N; k++) {
    const k1 = (k + 1) % N;
    const [a, b] = [L[k]!, L[k1]!];
    if (Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 1e-6) continue;
    const [la, lb] = [lip[k]!, lip[k1]!];
    const inw = vnorm([-(a.n[0] + b.n[0]), 0, -(a.n[1] + b.n[1])]);
    const band = (acc: Acc, ya: number, yb: number): void => acc.poly([[a.p[0], ya, a.p[1]], [b.p[0], ya, b.p[1]], [b.p[0], yb, b.p[1]], [a.p[0], yb, a.p[1]]], inw);
    pla.poly([[a.p[0], y, a.p[1]], [b.p[0], y, b.p[1]], [lb.p[0], y, lb.p[1]], [la.p[0], y, la.p[1]]], DOWN);
    pla.poly([[la.p[0], y, la.p[1]], [lb.p[0], y, lb.p[1]], [lb.p[0], yLip, lb.p[1]], [la.p[0], yLip, la.p[1]]], inw);
    pla.poly([[a.p[0], yLip, a.p[1]], [b.p[0], yLip, b.p[1]], [lb.p[0], yLip, lb.p[1]], [la.p[0], yLip, la.p[1]]], UP);
    band(glow, yLip, yLip + 0.075);
    band(pla, yLip + 0.075, yT);
    // lid: rings from the edge to the spine, u = distance from the light
    const spine = (q: V2): V2 => [0, Math.min(T1 - half, Math.max(T0 + half, q[1]))];
    const [sa, sb] = [spine(a.p), spine(b.p)];
    const ring = [0, 0.12, 0.3, 0.6, 1];
    const at = (q: V2, c: V2, f: number): V3 => [q[0] + (c[0] - q[0]) * f, yT, q[1] + (c[1] - q[1]) * f];
    for (let r = 0; r + 1 < ring.length; r++) {
      const [f0, f1] = [ring[r]!, ring[r + 1]!];
      const p: V3[] = [at(a.p, sa, f0), at(b.p, sb, f0), at(b.p, sb, f1), at(a.p, sa, f1)];
      const uv: V2[] = [[f0 * 0.98 + 0.01, 0.5], [f0 * 0.98 + 0.01, 0.5], [f1 * 0.98 + 0.01, 0.5], [f1 * 0.98 + 0.01, 0.5]];
      if (Math.hypot(p[2]![0] - p[3]![0], p[2]![2] - p[3]![2]) < 1e-6) wash.uvPoly([p[0]!, p[1]!, p[2]!], uv.slice(0, 3), DOWN);
      else wash.uvPoly(p, uv, DOWN);
    }
    ctx.anchors.cove.push([[a.p[0] - a.n[0] * 0.03, yLip + 0.04, a.p[1] - a.n[1] * 0.03], [b.p[0] - b.n[0] * 0.03, yLip + 0.04, b.p[1] - b.n[1] * 0.03]]);
  }
  const loop = lip.filter((q, k) => k === 0 || Math.hypot(q.p[0] - lip[k - 1]!.p[0], q.p[1] - lip[k - 1]!.p[1]) > 1e-6).map((q): V3 => [q.p[0], y, q.p[1]]);
  sweepTube(brass, [...loop, loop[0]!], 0.008, 6, [false, false], true);
}

/** A slender walnut rib: up both flanks with the hull's curve and in across the ceiling to the tray. */
function rib(ctx: ShellContext, z: number): void {
  const wal = ctx.parts.get('ribs', 'flagshipWalnut', 'lightmap');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const hw = 0.05;
  const d = 0.12;
  const t = wal.tile;
  const yS = Cl[2] - d;
  const w = (y: number): number => ctx.w(y, z);
  const xIn = z < STERN.tray.z0 ? 0 : Math.min(trayHalf(z - hw), trayHalf(z + hw)) + 0.03;
  const over = z === STERN.gallery; // the first rib carries the gallery: it stops at the slab and starts again above it
  const spans: [number, number][] = over ? [[F2, Cl[1]], [F3, yS]] : [[F2, yS]];
  for (const s of [-1, 1]) {
    for (const [ya, yb] of spans) {
      const ys = uniqSorted([ya, yb, ...ROWS.filter((y) => y > ya && y < yb), ...[9.3, 9.5].filter((y) => y > ya && y < yb)], 0.03);
      let run = 0;
      for (let k = 0; k + 1 < ys.length; k++) {
        const [a, b] = [ys[k]!, ys[k + 1]!];
        const [xa, xb] = [w(a) - d, w(b) - d];
        const len = Math.hypot(xb - xa, b - a);
        const uv = (v: number): V2[] => [[run / t, 0], [(run + len) / t, 0], [(run + len) / t, v / t], [run / t, v / t]];
        wal.uvPoly([[s * xa, a, z - hw], [s * xb, b, z - hw], [s * xb, b, z + hw], [s * xa, a, z + hw]], uv(2 * hw), [-s, 0, 0]);
        for (const e of [-1, 1]) wal.uvPoly([[s * xa, a, z + e * hw], [s * xb, b, z + e * hw], [s * w(b), b, z + e * hw], [s * w(a), a, z + e * hw]], uv(d), [0, 0, e]);
        run += len;
      }
      sweepTube(brass, ys.map((y) => [s * (w(y) - d), y, z] as V3), 0.006, 6, [false, false]);
    }
    // across the ceiling
    const xe = w(yS) - d;
    const n = 4;
    for (let k = 0; k < n; k++) {
      const a = xe + ((xIn - xe) * k) / n;
      const b = xe + ((xIn - xe) * (k + 1)) / n;
      wal.uvPoly([[s * a, yS, z - hw], [s * b, yS, z - hw], [s * b, yS, z + hw], [s * a, yS, z + hw]], [[a / t, 0], [b / t, 0], [b / t, 0.1 / t], [a / t, 0.1 / t]], DOWN);
    }
    for (const e of [-1, 1]) {
      const p: V3[] = [[s * w(yS), yS, z + e * hw], [s * xIn, yS, z + e * hw], [s * xIn, Cl[2], z + e * hw], [s * w(Cl[2]), Cl[2], z + e * hw]];
      wal.uvPoly(p, p.map((q): V2 => [q[0] / t, q[1] / t]), [0, 0, e]);
    }
    if (xIn > 0) wal.poly([[s * xIn, yS, z - hw], [s * xIn, yS, z + hw], [s * xIn, Cl[2], z + hw], [s * xIn, Cl[2], z - hw]], [-s, 0, 0]);
    sweepTube(brass, [[s * xe, yS, z], [s * xIn, yS, z]], 0.006, 6, [false, false]);
  }
}

// ------------------------------------------------------------------------------------------------ Deck 3
function gallery(ctx: ShellContext, regions: Region[]): void {
  const { upperWall: zW, upperRoom: zR, upperDoor, gallery: zG, bow } = STERN;
  const hole = portal(ctx, 0, upperDoor.w, F3, upperDoor.h, zW, zR);
  for (const [at, dir] of [[zW, -1], [zR, 1]] as const) {
    const p: Plane = { axis: 'z', at, dir };
    planarWall(ctx, p, -3, 3, F3, Cl[2], F3 + IX.datum, [hole]);
    const wl = ctx.w(F3 + IX.datum, at) - 0.03;
    if (dir < 0) {
      dress(ctx, p, -wl, hole.u0, F3, false, false);
      dress(ctx, p, hole.u1, wl, F3, false, false);
    }
    covePlug(ctx, at, dir, Cl[2]);
  }
  // the bowed front: floor, soffit, a walnut fascia between brass beads and a line of light under its edge
  const hwF = ctx.w(F3, zG);
  const R = (hwF * hwF + bow * bow) / (2 * bow);
  const zc = zG + bow - R;
  const front = (x: number, r = R): number => zc + Math.sqrt(r * r - x * x);
  const floor = ctx.parts.get('floor3', 'flagshipTravertine', 'lightmap');
  const pla = ctx.parts.get('ceiling', 'flagshipPlaster', 'lightmap');
  const fascia = ctx.parts.get('fascia', 'flagshipWalnut', 'lightmap');
  const glow = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const n = 26;
  const xs = Array.from({ length: n + 1 }, (_, k) => -hwF + (2 * hwF * k) / n);
  const t = fascia.tile;
  for (let k = 0; k < n; k++) {
    const [a, b] = [xs[k]!, xs[k + 1]!];
    const [za, zb] = [front(a), front(b)];
    const strip = (acc: Acc, y: number, up: boolean): void => acc.poly([[a, y, zG], [b, y, zG], [b, y, zb], [a, y, za]], up ? UP : DOWN);
    strip(floor, F3, true);
    strip(pla, Cl[1], false);
    const na = vnorm([a, 0, za - zc]);
    const nb = vnorm([b, 0, zb - zc]);
    fascia.uvPoly([[a, Cl[1] - 0.03, za], [b, Cl[1] - 0.03, zb], [b, F3 + 0.02, zb], [a, F3 + 0.02, za]], [[a / t, 0], [b / t, 0], [b / t, 0.35 / t], [a / t, 0.35 / t]], [0, 0, 1], [na, nb, nb, na]);
    // the fascia drops 3 cm below the soffit and hides the light behind it
    if (za > zG + 0.12 && zb > zG + 0.12) {
      const [ia, ib] = [front(a, R - 0.03), front(b, R - 0.03)];
      fascia.poly([[a, Cl[1] - 0.03, za], [b, Cl[1] - 0.03, zb], [b, Cl[1] - 0.03, ib], [a, Cl[1] - 0.03, ia]], DOWN);
      fascia.poly([[a, Cl[1] - 0.03, ia], [b, Cl[1] - 0.03, ib], [b, Cl[1], ib], [a, Cl[1], ia]], [0, 0, -1]);
      const [ga, gb] = [front(a, R - 0.075), front(b, R - 0.075)];
      glow.poly([[a, Cl[1] - 0.004, ia - 0.012], [b, Cl[1] - 0.004, ib - 0.012], [b, Cl[1] - 0.004, gb], [a, Cl[1] - 0.004, ga]], DOWN);
    }
    // the floor's nosing
    const [oa, ob] = [front(a, R - 0.03), front(b, R - 0.03)];
    if (za > zG + 0.06 && zb > zG + 0.06) {
      fascia.poly([[a, F3 + 0.02, za], [b, F3 + 0.02, zb], [b, F3 + 0.02, ob], [a, F3 + 0.02, oa]], UP);
      fascia.poly([[a, F3 + 0.02, oa], [b, F3 + 0.02, ob], [b, F3, ob], [a, F3, oa]], [0, 0, -1]);
    }
    ctx.anchors.cove.push([[a, Cl[1] - 0.02, za - 0.06], [b, Cl[1] - 0.02, zb - 0.06]]);
  }
  for (const y of [Cl[1] - 0.012, F3 + 0.004]) sweepTube(brass, xs.map((x) => [x, y, front(x)] as V3), 0.007, 6, [false, false]);
  // the balustrade
  const Rb = R - 0.09;
  const hwB = ctx.w(F3 + 0.5, zG + 0.1) - 0.02;
  const nb = 7;
  const seg = 5;
  const ang = Math.asin(hwB / Rb);
  const at = (k: number): V2 => {
    const a = -ang + (2 * ang * k) / (nb * seg);
    return [Rb * Math.sin(a), zc + Rb * Math.cos(a)];
  };
  const pts = Array.from({ length: nb * seg + 1 }, (_, k) => at(k));
  sweepTube(brass, pts.map(([x, z]) => [x, F3 + 0.985, z] as V3), 0.026, 10, [false, false]);
  for (let k = 0; k + 1 < pts.length; k++) {
    const [a, b] = [pts[k]!, pts[k + 1]!];
    const mid: V3 = [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2 - zc];
    glass.poly([[a[0], F3 + 0.06, a[1]], [b[0], F3 + 0.06, b[1]], [b[0], F3 + 0.955, b[1]], [a[0], F3 + 0.955, a[1]]], mid);
    for (const [r, dir] of [[-0.02, -1], [0.02, 1]] as const) {
      const o = (p: V2): V2 => [p[0] * (1 + r / Rb), zc + (p[1] - zc) * (1 + r / Rb)];
      const [oa, ob] = [o(a), o(b)];
      bronze.poly([[oa[0], F3, oa[1]], [ob[0], F3, ob[1]], [ob[0], F3 + 0.06, ob[1]], [oa[0], F3 + 0.06, oa[1]]], vscale(mid, dir));
    }
    const o2 = (p: V2, r: number): V2 => [p[0] * (1 + r / Rb), zc + (p[1] - zc) * (1 + r / Rb)];
    const [q0, q1, q2, q3] = [o2(a, -0.02), o2(b, -0.02), o2(b, 0.02), o2(a, 0.02)];
    bronze.poly([[q0[0], F3 + 0.06, q0[1]], [q1[0], F3 + 0.06, q1[1]], [q2[0], F3 + 0.06, q2[1]], [q3[0], F3 + 0.06, q3[1]]], UP);
  }
  for (let k = 1; k < nb; k++) {
    const [x, z] = at(k * seg);
    tube(bronze, [x, F3 + 0.06, z], [x, F3 + 0.965, z], 0.014, 8, [false, false]);
  }
  // furniture: books either side of the way in, a reading chair at the rail, landscapes in the hall
  for (const s of [-1, 1] as const) {
    const xo = 2.16;
    const xi = hole.u1 + 0.05;
    bookcase(ctx, s > 0 ? xi : -xo, s > 0 ? xo : -xi, F3, 2.34, zR, 0.31, 1, 3 + s);
    picture(ctx, { axis: 'z', at: zW, dir: -1 }, s * 1.55, F3 + 1.72, 0.9, 0.66, s > 0 ? 1 : 2);
  }
  lounge(ctx, { at: [1.55, F3, 415.7], yaw: -0.25 }, 'boucle');
  sideTable(ctx, { at: [0.86, F3, 415.85] }, 'book');
  floorLamp(ctx, { at: [2.2, F3, 415.2] });
  // regions: the doorway, then the library to the balustrade
  const half = upperDoor.w / 2 - C;
  const wl = ctx.w(F3 + 0.2, zG) - C;
  regions.push({ xMin: -half, xMax: half, zMin: zW - C - 0.1, zMax: zR + 0.31 + C + 0.1, y: F3 });
  regions.push({
    xMin: -wl, xMax: wl, zMin: zR + 0.31 + C, zMax: zG + bow, y: F3,
    circle: { kind: 'circle', cx: 0, cz: zc, r: Rb - 0.026 - C },
    holes: [{ kind: 'circle', cx: 1.55, cz: 415.7, r: 0.45 + C }, { kind: 'circle', cx: 0.86, cz: 415.85, r: 0.22 + C }, { kind: 'circle', cx: 2.2, cz: 415.2, r: 0.16 + C }],
  });
}

// ------------------------------------------------------------------------------------------------ the terrace
function terrace(ctx: ShellContext, regions: Region[]): void {
  const teak = ctx.parts.get('teak', 'teak', 'vertex');
  const rail = ctx.parts.get('teakRail', 'teak', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const rc = STERN_END.cornerRadius;
  const tW = marks.waist;
  const bu = UPPER.inset(tW, rc);
  const bl = LOWER.inset(tW, rc);
  /** Signed clearances (m) at (x, z): outside the upper body, inside the terrace edge. */
  const outside = (x: number, z: number): number => {
    const ax = Math.abs(x);
    if (ax <= bu[0]) return z - UPPER.zf(ax, F2);
    return z < bu[2] - rc ? ax - 3 : Math.hypot(ax - bu[0], z - (bu[2] - rc)) - rc;
  };
  const inside = (x: number, z: number): number => {
    const ax = Math.abs(x);
    if (ax <= bl[0]) return LOWER.zf(ax, F2) - z;
    return z < bl[2] - rc ? 3 - ax : rc - Math.hypot(ax - bl[0], z - (bl[2] - rc));
  };
  // teak boards laid along the end's curve, a dark joint between them
  const W = 0.092;
  const J = 0.007;
  const H = 0.018;
  const T = teak.tile;
  const sag = (x: number): number => LOWER.zf(0, F2) - LOWER.zf(x, F2);
  const zE = LOWER.zf(0, F2) - STERN_END.railInset - 0.055;
  for (let r = 0; r < 34; r++) {
    const z1 = zE - r * (W + J);
    const z0 = z1 - W;
    const step = 0.12;
    const ok = (x: number): boolean => [z0, z1].every((z) => outside(x, z - sag(x)) > 0.035 && inside(x, z - sag(x)) > STERN_END.railInset + 0.045);
    let start: number | null = null;
    const runs: V2[] = [];
    for (let x = -2.88; x <= 2.8801; x += step / 4) {
      if (ok(x) && start === null) start = x;
      if ((!ok(x) || x > 2.86) && start !== null) {
        if (x - start > 0.16) runs.push([start, x - step / 4]);
        start = null;
      }
    }
    for (const [xa, xb] of runs) {
      const n = Math.max(1, Math.ceil((xb - xa) / 0.24));
      for (let k = 0; k < n; k++) {
        const a = xa + ((xb - xa) * k) / n;
        const b = xa + ((xb - xa) * (k + 1)) / n;
        const q = (x: number, z: number, y: number): V3 => [x, F2 + y, z - sag(x)];
        const v = r * 0.137;
        teak.uvPoly([q(a, z0, H), q(b, z0, H), q(b, z1, H), q(a, z1, H)], [[(a + r * 1.7) / T, v], [(b + r * 1.7) / T, v], [(b + r * 1.7) / T, v + W / T], [(a + r * 1.7) / T, v + W / T]], UP);
        teak.poly([q(a, z0, 0.001), q(b, z0, 0.001), q(b, z0, H), q(a, z0, H)], [0, 0, -1]);
        teak.poly([q(a, z1, 0.001), q(b, z1, 0.001), q(b, z1, H), q(a, z1, H)], [0, 0, 1]);
      }
      for (const [x, s] of [[xa, -1], [xb, 1]] as const) teak.poly([[x, F2 + 0.001, z0 - sag(x)], [x, F2 + 0.001, z1 - sag(x)], [x, F2 + H, z1 - sag(x)], [x, F2 + H, z0 - sag(x)]], [s, 0, 0]);
    }
  }
  // the balustrade from inside: bronze shoe, glass, and a broad teak rail over the metal one
  const run = sternRail(10);
  const across = Array.from({ length: 15 }, (_, k) => (k / 14) * Math.PI * 2);
  const sp = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.72;
  let acc = 0;
  const ls = run.map((r, k) => (acc += k ? Math.hypot(r.q[0] - run[k - 1]!.q[0], r.q[2] - run[k - 1]!.q[2]) : 0));
  const idx = run.map((_, k) => k);
  surface(rail, (u, a) => {
    const { q, n } = run[Math.round(u)]!;
    const o = 0.05 * sp(Math.cos(a));
    return [q[0] + n[0] * o, F2 + 1.055 + 0.052 * sp(Math.sin(a)), q[2] + n[1] * o];
  }, 0, 0, {
    us: idx, vs: across, uv: (u, a) => [ls[Math.round(u)]! / T, (a * 0.05) / T],
    normal: (u, a) => {
      const { n } = run[Math.round(u)]!;
      const c = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 1.28;
      return vnorm([n[0] * c, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 1.28, n[1] * c]);
    },
  });
  for (let k = 0; k + 1 < run.length; k++) {
    const [a, b] = [run[k]!, run[k + 1]!];
    const p = (r: typeof a, o: number, y: number): V3 => [r.q[0] + r.n[0] * o, F2 + y, r.q[2] + r.n[1] * o];
    const inw: V3 = [-(a.n[0] + b.n[0]), 0, -(a.n[1] + b.n[1])];
    glass.poly([p(a, -0.006, 0.05), p(b, -0.006, 0.05), p(b, -0.006, 1.01), p(a, -0.006, 1.01)], inw);
    bronze.poly([p(a, -0.03, 0.001), p(b, -0.03, 0.001), p(b, -0.03, 0.05), p(a, -0.03, 0.05)], inw);
    bronze.poly([p(a, -0.03, 0.05), p(b, -0.03, 0.05), p(b, 0.02, 0.05), p(a, 0.02, 0.05)], UP);
  }
  telescope(ctx, { at: [STERN.telescope[0], F2 + H, STERN.telescope[1]], yaw: 0.12 });

  // regions: through the doorway, then a crescent between the end's face and the balustrade
  const dh = doorHalf(STERN_END.transom[0]) - C; // the leaves' leading edges stand clear of the jambs
  const RP = 7;
  const reach = STERN_END.railInset + 0.05 + C;
  const zi = UPPER.zf(0, F2);
  const zo = LOWER.zf(0, F2);
  const scope: Shape = { kind: 'circle', cx: STERN.telescope[0], cz: STERN.telescope[1], r: 0.3 + C };
  regions.push({ xMin: -dh, xMax: dh, zMin: zi - 1.0, zMax: zi + C + 0.15, y: F2 });
  regions.push({
    xMin: -bl[0], xMax: bl[0], zMin: zi - 0.4, zMax: zo, y: F2,
    circle: { kind: 'circle', cx: 0, cz: zo - RP, r: RP - reach },
    holes: [{ kind: 'circle', cx: 0, cz: zi - RP, r: RP + C }, scope],
  });
  for (const s of [-1, 1]) {
    regions.push({
      xMin: s > 0 ? bl[0] - 0.05 : -3, xMax: s > 0 ? 3 : -bl[0] + 0.05, zMin: bl[2] - rc - 0.4, zMax: zo, y: F2,
      circle: { kind: 'circle', cx: s * bl[0], cz: bl[2] - rc, r: rc - reach - 0.045 }, // the corner is a cubic, a little inside the circle
      holes: [{ kind: 'circle', cx: s * bu[0], cz: bu[2] - rc, r: rc + C }, scope],
    });
  }
}

// ------------------------------------------------------------------------------------------------ furniture
function furnish(ctx: ShellContext, regions: Region[]): THREE.Object3D[] {
  const [hx, hz] = STERN.hearth;
  const holes: Shape[] = [];
  const round = (x: number, z: number, r: number): void => {
    holes.push({ kind: 'circle', cx: x, cz: z, r: r + C });
  };
  rug(ctx, 0.2, 417.55, 421.6, 1.62, F2);
  const extras = hearth(ctx, [hx, F2, hz]);
  const hl = HEARTH.half - HEARTH.r;
  holes.push({ kind: 'rect', xMin: hx - hl, xMax: hx + hl, zMin: hz - HEARTH.r - C, zMax: hz + HEARTH.r + C });
  round(hx - hl, hz, HEARTH.r);
  round(hx + hl, hz, HEARTH.r);
  for (const [x, z, yaw, cover] of [[-0.52, 419.7, 0.2, 'leather'], [1.02, 419.7, -0.24, 'leather'], [2.0, 421.35, -1.2, 'boucle']] as const) {
    lounge(ctx, { at: [x, F2, z], yaw }, cover);
    round(x, z, 0.44);
  }
  sideTable(ctx, { at: [0.25, F2, 419.42] }, 'book');
  round(0.25, 419.42, 0.22);
  floorLamp(ctx, { at: [2.38, F2, 420.45] });
  round(2.38, 420.45, 0.16);
  chandelier(ctx, [0.15, STERN.tray.y, 421.0]);
  // the library under the gallery: books to the ceiling with a ladder, the writing desk facing the view
  const xc0 = STERN.portal.x + STERN.portal.w / 2 + 0.17;
  bookcase(ctx, xc0, 2.5, F2, 2.6, STERN.room, 0.33, 3, 11);
  ladder(ctx, 0.12, F2, STERN.room + 0.33, 2.3, xc0, 2.5);
  desk(ctx, { at: [1.6, F2, 415.75] });
  deskChair(ctx, { at: [1.55, F2, 415.02], yaw: 0.25 });
  holes.push({ kind: 'rect', xMin: xc0 - C, xMax: 3, zMin: 413, zMax: STERN.room + 0.33 + C });
  holes.push({ kind: 'rect', xMin: -0.12 - C, xMax: 0.38 + C, zMin: 413, zMax: 414.5 + C });
  holes.push({ kind: 'rect', xMin: 0.75 - C, xMax: 3, zMin: 413, zMax: 416.15 + C });
  // regions: the portal, the room, the end bay (the hull narrows round its corners)
  const { x, w } = STERN.portal;
  regions.push({ xMin: x - w / 2 + C, xMax: x + w / 2 - C, zMin: STERN.entry - C - 0.1, zMax: STERN.room + C + 0.1, y: F2 });
  regions.push({ xMin: -2.8 + C, xMax: 2.8 - C, zMin: STERN.room + C, zMax: 425.0, y: F2, holes });
  const cxn = ctx.w(F2, IX.sternEndZ) - R_ROLL;
  const zcn = zFace(cxn, F2) - R_ROLL;
  regions.push({ xMin: -cxn, xMax: cxn, zMin: 424.5, zMax: zFace(cxn, F2) - C, y: F2 });
  for (const s of [-1, 1]) regions.push({ xMin: s > 0 ? cxn - 0.1 : -3, xMax: s > 0 ? 3 : -cxn + 0.1, zMin: 424.5, zMax: 426.2, y: F2, circle: { kind: 'circle', cx: s * cxn, cz: zcn, r: R_ROLL - C } });
  void box;
  return extras;
}
