import { IX, type ShellContext } from './section';
import { UP, cbox, extrude, hexa, numerals, numeralsWidth, tube, uniqSorted, vadd, vscale, type Acc, type Face, type V2, type V3 } from './kit';

/**
 * Interior joinery shared by the Promenade, stairs and rooms (Phase 3 Task 2): planar walls clipped to the tumblehome,
 * closed solid walnut doors with brass numerals, glass balustrades with a brass cap, and wall-hugging profile runs.
 * All coordinates are train-local (x across, y above the rail, z from the nose).
 */

/** A wall plane: constant x (runs along z) or constant z (runs across x); `dir` is the side it faces. */
export interface Plane {
  axis: 'x' | 'z';
  at: number;
  dir: 1 | -1;
}
/** (u along the wall, y, d toward the viewer) -> local point. */
export function planePoint(p: Plane, u: number, y: number, d = 0): V3 {
  return p.axis === 'x' ? [p.at + p.dir * d, y, u] : [u, y, p.at + p.dir * d];
}
const outN = (p: Plane): V3 => (p.axis === 'x' ? [p.dir, 0, 0] : [0, 0, p.dir]);
/** Unit vector along u. */
const uN = (p: Plane): V3 => (p.axis === 'x' ? [0, 0, 1] : [1, 0, 0]);

/** Box in a plane's basis: u0..u1 along the wall, y0..y1, d0..d1 off the wall. `omit`: faces never emitted. */
export function pbox(acc: Acc, p: Plane, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, omit: ('back' | 'front' | 'bottom' | 'top' | 'u0' | 'u1')[] = [], chamfer = 0): void {
  const a = planePoint(p, u0, y0, d0);
  const b = planePoint(p, u1, y1, d1);
  const faces: Face[] = [];
  const map: Record<string, Face> =
    p.axis === 'x'
      ? { back: p.dir > 0 ? 'x-' : 'x+', front: p.dir > 0 ? 'x+' : 'x-', u0: 'z-', u1: 'z+', bottom: 'y-', top: 'y+' }
      : { back: p.dir > 0 ? 'z-' : 'z+', front: p.dir > 0 ? 'z+' : 'z-', u0: 'x-', u1: 'x+', bottom: 'y-', top: 'y+' };
  for (const o of omit) faces.push(map[o]!);
  if (chamfer > 0) cbox(acc, a[0], b[0], a[1], b[1], a[2], b[2], chamfer, faces);
  else {
    const lo: V3 = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
    const hi: V3 = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
    const om: number[] = [];
    if (faces.includes('y-')) om.push(0);
    if (faces.includes('y+')) om.push(1);
    if (faces.includes('z-')) om.push(2);
    if (faces.includes('x+')) om.push(3);
    if (faces.includes('z+')) om.push(4);
    if (faces.includes('x-')) om.push(5);
    hexa(acc, [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], lo[1], hi[2]], [lo[0], lo[1], hi[2]], [lo[0], hi[1], lo[2]], [hi[0], hi[1], lo[2]], [hi[0], hi[1], hi[2]], [lo[0], hi[1], hi[2]]], om);
  }
}

export interface WallHole {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  /** Per-hole reveal depth (a niche) and whether it has a sill face. */
  reveal?: number;
  sill?: boolean;
}

/**
 * A planar wall face from u0..u1 x y0..y1 with rectangular holes, walnut below `datum` (horizontal grain), plaster
 * above. For z-planes the u extent is clipped to the inner skin at each height (the tumblehome). Holes get reveal
 * returns `reveal` deep (the leaf / glazing sits there).
 */
export function planarWall(ctx: ShellContext, p: Plane, u0: number, u1: number, y0: number, y1: number, datum: number, holes: WallHole[] = [], reveal = 0): void {
  const wal = ctx.parts.get('walls', 'flagshipWalnut', 'lightmap');
  const pla = ctx.parts.get('wallsPlaster', 'flagshipPlaster', 'lightmap');
  const tW = ctx.mats.tile('flagshipWalnut');
  const tP = ctx.mats.tile('flagshipPlaster');
  const rows: number[] = [y0, y1, datum, ...holes.flatMap((h) => [h.y0, h.y1])];
  if (p.axis === 'z' && y1 > 4.1) for (let y = 4.1; y < y1; y += 0.2) rows.push(y);
  const ys = uniqSorted(rows.filter((y) => y >= y0 - 1e-9 && y <= y1 + 1e-9));
  const us = uniqSorted([u0, u1, ...holes.flatMap((h) => [h.u0, h.u1])].filter((u) => u >= u0 - 1e-9 && u <= u1 + 1e-9));
  const clip = (u: number, y: number): number => {
    if (p.axis !== 'z') return u;
    const w = ctx.w(y, p.at);
    return Math.max(-w, Math.min(w, u));
  };
  const n = outN(p);
  for (let r = 0; r + 1 < ys.length; r++) {
    const ya = ys[r]!;
    const yb = ys[r + 1]!;
    const yc = (ya + yb) / 2;
    const isW = yc < datum;
    for (let c = 0; c + 1 < us.length; c++) {
      const ua = us[c]!;
      const ub = us[c + 1]!;
      const uc = (ua + ub) / 2;
      if (holes.some((h) => uc > h.u0 && uc < h.u1 && yc > h.y0 && yc < h.y1)) continue;
      const pa0 = clip(ua, ya), pb0 = clip(ub, ya), pa1 = clip(ua, yb), pb1 = clip(ub, yb);
      if (pb0 - pa0 < 1e-6 && pb1 - pa1 < 1e-6) continue;
      const pts: V3[] = [planePoint(p, pa0, ya), planePoint(p, pb0, ya), planePoint(p, pb1, yb), planePoint(p, pa1, yb)];
      const t = isW ? tW : tP;
      const uv = (q: V3): V2 => {
        const u = p.axis === 'x' ? q[2] : q[0];
        return isW ? [u / t, q[1] / t] : [u / t, q[1] / t];
      };
      (isW ? wal : pla).uvPoly(pts, pts.map(uv), n);
    }
  }
  if (reveal > 0 || holes.some((h) => h.reveal)) {
    const ret = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
    for (const h of holes) {
      // sides and head of the reveal, from the face back to the leaf plane
      const back = -(h.reveal ?? reveal);
      if (h.sill) ret.poly([planePoint(p, h.u0, h.y0, 0), planePoint(p, h.u1, h.y0, 0), planePoint(p, h.u1, h.y0, back), planePoint(p, h.u0, h.y0, back)], [0, 1, 0]);
      ret.poly([planePoint(p, h.u0, h.y0, 0), planePoint(p, h.u0, h.y1, 0), planePoint(p, h.u0, h.y1, back), planePoint(p, h.u0, h.y0, back)], uN(p));
      ret.poly([planePoint(p, h.u1, h.y0, 0), planePoint(p, h.u1, h.y1, 0), planePoint(p, h.u1, h.y1, back), planePoint(p, h.u1, h.y0, back)], vscale(uN(p), -1));
      ret.poly([planePoint(p, h.u0, h.y1, 0), planePoint(p, h.u1, h.y1, 0), planePoint(p, h.u1, h.y1, back), planePoint(p, h.u0, h.y1, back)], [0, -1, 0]);
    }
  }
}

/** Raised vertical-grain panels on a planar wall, in columns of ~0.95 m between `u0` and `u1`. */
export function planarPanels(ctx: ShellContext, p: Plane, u0: number, u1: number, y0: number, y1: number, halfGapA = false, halfGapB = false): void {
  if (u1 - u0 < 0.3 || y1 - y0 < 0.2) return;
  const panels = ctx.parts.get('panels', 'flagshipWalnut', 'lightmap');
  const n = Math.max(1, Math.round((u1 - u0) / 0.95));
  const pitch = (u1 - u0) / n;
  const g = 0.05;
  panels.vertical = true;
  for (let k = 0; k < n; k++) {
    const a = u0 + k * pitch + (k === 0 && halfGapA ? g / 2 : g);
    const b = u0 + (k + 1) * pitch - (k === n - 1 && halfGapB ? g / 2 : g);
    if (b - a < 0.2) continue;
    pbox(panels, p, a, b, y0, y1, 0, 0.018, ['back'], 0.007);
  }
  panels.vertical = false;
}

/** A profile run (skirting, rail) along a planar wall: profile (d off the wall, v up) from u0 to u1 at base y. */
export function planarRun(acc: Acc, p: Plane, prof: V2[], y: number, u0: number, u1: number, capA: boolean, capB: boolean, dropBottom: boolean): void {
  extrude(
    acc,
    prof,
    (d, v, u) => planePoint(p, u, y + v, d),
    u0,
    u1,
    (c, nn) => {
      const n = outN(p);
      if (nn[0] * n[0] + nn[2] * n[2] < -0.5) return false; // against the wall
      if (dropBottom && nn[1] < -0.5) return false;
      const along = uN(p);
      const cu = c[0] * along[0] + c[2] * along[2];
      const nu = nn[0] * along[0] + nn[2] * along[2];
      if (nu < -0.5 && Math.abs(cu - u0) < 1e-6) return capA;
      if (nu > 0.5 && Math.abs(cu - u1) < 1e-6) return capB;
      return true;
    },
  );
}

export const SKIRT: V2[] = [[0, 0], [0.024, 0], [0.024, 0.1], [0.017, 0.114], [0.017, 0.13], [0.009, 0.14], [0, 0.14]];
export const RAIL: V2[] = [[0, 0], [0.012, 0], [0.016, 0.006], [0.016, 0.02], [0.012, 0.026], [0, 0.026]];

// ------------------------------------------------------------------------------------------------ doors
export const DOOR = { w: 0.95, h: 2.25, arch: 0.085, archD: 0.032, reveal: 0.045, leafT: 0.04 } as const;

/**
 * A closed, solid walnut door in a wall plane (the opening must already be a hole in the wall, `DOOR.reveal` deep):
 * architrave (head + jambs), the leaf with two raised panels (vertical grain), a brass lever and brass numerals.
 * `uc` is the door's centre along the wall; `width` may be 2 x for a pair (a walnut astragal covers the meeting stiles).
 */
export function door(ctx: ShellContext, p: Plane, uc: number, y0: number, label: string, width: number = DOOR.w, height: number = DOOR.h): WallHole {
  const trim = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const leafAcc = ctx.parts.get('doors', 'flagshipWalnut', 'lightmap');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const u0 = uc - width / 2;
  const u1 = uc + width / 2;
  const y1 = y0 + height;
  const A = DOOR.arch;
  const D = DOOR.archD;
  // architrave: head over the full width, jambs below it (their tops rest under the head)
  pbox(trim, p, u0 - A, u1 + A, y1, y1 + A, 0, D, ['back'], 0.006);
  pbox(trim, p, u0 - A, u0, y0, y1, 0, D, ['back', 'bottom', 'top'], 0.006);
  pbox(trim, p, u1, u1 + A, y0, y1, 0, D, ['back', 'bottom', 'top'], 0.006);
  // a plinth block at each jamb foot (deeper than the skirting)
  // leaf(s): front face at -reveal + leafT... the leaf fills the opening flush with the reveal back
  const back = -DOOR.reveal;
  const leaves = width > 1.3 ? 2 : 1;
  const lw = width / leaves;
  leafAcc.vertical = true;
  for (let k = 0; k < leaves; k++) {
    const a = u0 + k * lw;
    const b = a + lw;
    // the leaf face (single quad in the opening) and its raised panels
    leafAcc.poly([planePoint(p, a, y0, back), planePoint(p, b, y0, back), planePoint(p, b, y1, back), planePoint(p, a, y1, back)], outN(p));
    const m = 0.11;
    pbox(leafAcc, p, a + m, b - m, y0 + 0.14, y0 + 0.92, back, back + 0.016, ['back'], 0.007);
    pbox(leafAcc, p, a + m, b - m, y0 + 1.06, y1 - 0.13, back, back + 0.016, ['back'], 0.007);
    // lever handle on the meeting / latch stile at 1.0 m: a rose and a lever bar
    const hu = leaves === 2 ? (k === 0 ? b - 0.075 : a + 0.075) : b - 0.075;
    const yh = y0 + 1.0;
    const rose0 = planePoint(p, hu, yh, back);
    const rose1 = planePoint(p, hu, yh, back + 0.012);
    tube(brass, rose0, rose1, 0.026, 10, [false, true]);
    const stem1 = planePoint(p, hu, yh, back + 0.055);
    tube(brass, rose1, stem1, 0.009, 8, [false, false]);
    const dirU = leaves === 2 ? (k === 0 ? -1 : 1) : -1;
    const lever1 = vadd(stem1, vscale(p.axis === 'x' ? [0, 0, 1] : [1, 0, 0], dirU * 0.12));
    tube(brass, vadd(stem1, vscale(outN(p), -0.009)), vadd(lever1, vscale(outN(p), -0.009)), 0.0095, 8, [true, true]);
  }
  if (leaves === 2) pbox(leafAcc, p, uc - 0.02, uc + 0.02, y0, y1, back, back + 0.022, ['back', 'bottom', 'top'], 0.004);
  leafAcc.vertical = false;
  // brass numerals centred on the (left) leaf's upper panel at eye height
  if (label) {
    const h = 0.085;
    const wN = numeralsWidth(label, h);
    // a pair carries its number on the left leaf's upper panel
    const cu = leaves === 2 ? u0 + lw / 2 : uc;
    const yN = y0 + 1.5;
    const panelFront = back + 0.016;
    const right: V3 = p.axis === 'x' ? [0, 0, p.dir > 0 ? -1 : 1] : [p.dir > 0 ? 1 : -1, 0, 0];
    // text runs to the viewer's right: origin at the left end
    const sign = right[0] + right[2];
    const origin = planePoint(p, cu - (sign * wN) / 2, yN, panelFront);
    numerals(brass, label, origin, right, outN(p), h, 0.004);
  }
  return { u0, u1, y0, y1 };
}

// ------------------------------------------------------------------------------------------------ balustrades
export const BAL = { capHW: 0.035, shoeHW: 0.03, postHW: 0.0225, h: 1.0 } as const;

/**
 * Glass balustrade along an axis-aligned polyline (x, z pairs) at floor height y: bronze shoe and posts, one glass
 * polygon per bay, a brass cap rail. The polyline is the balustrade's CENTRE line.
 */
export function balustrade(ctx: ShellContext, pts: [number, number][], y: number, open: { a?: boolean; b?: boolean } = {}): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const { capHW: CAP_HW, shoeHW: SHOE_HW, postHW: POST_HW } = BAL;
  const H = BAL.h;
  const n = pts.length;
  const postAt = (px: number, pz: number): void => cbox(bronze, px - POST_HW, px + POST_HW, y + 0.07, y + H - 0.05, pz - POST_HW, pz + POST_HW, 0.006, ['y-', 'y+']);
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
    // an open end (butting a wall, or continued across a joint) has no post and no end face
    const openS = k === 0 && !!open.a;
    const openE = k + 2 === n && !!open.b;
    const runPiece = (acc: Acc, hw: number, y0: number, y1: number, c: number, withBottom: boolean): void => {
      const s0 = a0 + d * (startCorner ? hw : openS ? 0 : -POST_HW);
      const s1 = a1 - d * (endCorner ? hw : openE ? 0 : -POST_HW);
      const lo = Math.min(s0, s1);
      const hi = Math.max(s0, s1);
      const omit: Face[] = [];
      if (!withBottom) omit.push('y-');
      const loIsStart = s0 < s1;
      if (startCorner || openS) omit.push(`${alongX ? 'x' : 'z'}${loIsStart ? '-' : '+'}` as Face);
      if (endCorner || openE) omit.push(`${alongX ? 'x' : 'z'}${loIsStart ? '+' : '-'}` as Face);
      if (alongX) cbox(acc, lo, hi, y0, y1, across - hw, across + hw, c, omit);
      else cbox(acc, across - hw, across + hw, y0, y1, lo, hi, c, omit);
    };
    runPiece(brass, CAP_HW, y + H - 0.05, y + H, 0.009, true);
    runPiece(bronze, SHOE_HW, y, y + 0.07, 0.006, false);
    const panes = Math.max(1, Math.ceil(len / 1.3));
    const at = (t: number): [number, number] => [xa + (xb - xa) * t, za + (zb - za) * t];
    for (let i = 0; i <= panes; i++) {
      if ((i === 0 || i === panes) && (i === 0 ? startCorner || openS : endCorner || openE)) continue;
      const [px, pz] = at(i / panes);
      postAt(px, pz);
    }
    const along: V3 = alongX ? [d, 0, 0] : [0, 0, d];
    const perp: V3 = [along[2], 0, -along[0]];
    for (let i = 0; i < panes; i++) {
      const [ax, az] = at(i / panes);
      const [bx, bz] = at((i + 1) / panes);
      const s0 = i === 0 && openS ? 0.01 : POST_HW + 0.01;
      const s1 = i === panes - 1 && openE ? 0.01 : POST_HW + 0.01;
      const g0: V3 = [ax + along[0] * s0, y + 0.07, az + along[2] * s0];
      const g1: V3 = [bx - along[0] * s1, y + 0.07, bz - along[2] * s1];
      glass.poly([g0, g1, [g1[0], y + H - 0.05, g1[2]], [g0[0], y + H - 0.05, g0[2]]], perp);
    }
  }
  for (let k = 1; k + 1 < n; k++) {
    const [px, pz] = pts[k]!;
    const [pxa, pza] = pts[k - 1]!;
    const [pxb, pzb] = pts[k + 1]!;
    const inX = Math.abs(px - pxa) > Math.abs(pz - pza);
    const outX = Math.abs(pxb - px) > Math.abs(pzb - pz);
    const inFace = (inX ? `x${Math.sign(px - pxa) > 0 ? '-' : '+'}` : `z${Math.sign(pz - pza) > 0 ? '-' : '+'}`) as Face;
    const outFace = (outX ? `x${Math.sign(pxb - px) > 0 ? '+' : '-'}` : `z${Math.sign(pzb - pz) > 0 ? '+' : '-'}`) as Face;
    cbox(brass, px - CAP_HW, px + CAP_HW, y + H - 0.05, y + H, pz - CAP_HW, pz + CAP_HW, 0.009, [inFace, outFace]);
    cbox(bronze, px - SHOE_HW, px + SHOE_HW, y, y + 0.07, pz - SHOE_HW, pz + SHOE_HW, 0.006, ['y-', inFace, outFace]);
    postAt(px, pz);
  }
}

/** Brass handrail on standoff brackets along a wall-side line (x(z) given), from z0 to z1 at height y. */
export function wallHandrail(ctx: ShellContext, x: (z: number) => number, bracketX: (z: number) => number, y: number, z0: number, z1: number, capA: boolean, capB: boolean, bracketZ?: number[]): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const n = Math.max(1, Math.ceil((z1 - z0) / 0.5));
  for (let k = 0; k < n; k++) {
    const za = z0 + ((z1 - z0) * k) / n;
    const zb = z0 + ((z1 - z0) * (k + 1)) / n;
    tube(brass, [x(za), y, za], [x(zb), y, zb], 0.021, 10, [k === 0 && capA, k === n - 1 && capB]);
  }
  const nb = Math.max(2, Math.round((z1 - z0) / 1.6) + 1);
  const zsB = bracketZ ?? Array.from({ length: nb }, (_, k) => z0 + 0.35 + ((z1 - z0 - 0.7) * k) / (nb - 1));
  for (const z of zsB) {
    const xr = x(z);
    const xw = bracketX(z);
    // a short arm from the wall rose to under the rail
    tube(brass, [xw, y - 0.06, z], [xr, y - 0.06, z], 0.007, 6, [false, true]);
    tube(brass, [xr, y - 0.06, z], [xr, y - 0.02, z], 0.007, 6, [false, false]);
    tube(brass, [xw, y - 0.06, z], [xw + Math.sign(xr - xw) * 0.012, y - 0.06, z], 0.024, 10, [false, true]);
  }
  void UP;
  void IX;
}
