import * as THREE from 'three';
import { FLAGSHIP_DOORS, PLAYER } from '../../../layout';
import { obbShape, circleShape, pathShape, polyShape, boundsOf, rectShape, type Region, type Shape } from '../../../player/regions';
import { IX, type Rect2, type SectionPlan, type ShellContext } from '../section';
import { UP, bar, box, cbox, tube, vadd, type Acc, type V2, type V3 } from '../kit';
import { BAL, DOOR, door, planarWall, type Plane, type WallHole } from '../joinery';
import { LocalAcc, softBox, surface, turned } from '../shapes';
import { SWEEP, bronzeCap, buildSweepStair, glassAndRail, stairEdge, stations, sweepStair, type EdgePt, type SweepStair } from '../sweepStair';
import { TROLLEY, armchair, blankets, floorLamp, flowerPedestal, garmentBag, hatBox, rug, settee, sideTable, steamPlaceholder, suitcase, tableLamp, teaTable, trolley, trunk, type Hide } from '../furniture';

/**
 * The Grand Atrium and the Trunk Room (Phase 3 Task 4, spec §6.3). Train-local; section z 171.6..199.6, the portals'
 * axis at 185.6, the Grove's void running on across the forward joint.
 *
 *   Deck 1  travertine hall: the brass compass on the portal axis, the stair's foot beside it, the lounge under the open
 *           roof at the Grove end (bouclé settee, two tub chairs, tea), the Trunk Room behind glass in the aft bays.
 *   Deck 2  the Promenade keeps its line on the WEST side as a bridge over the hall (its slab meets the west portal's
 *           transom), opens level onto the stair's landing, and turns into a mezzanine over the Trunk Room.
 *   Deck 3  a gallery over the aft bays, its edge scooped round the head of the stair like the bell of a horn.
 *
 * The floating stair (sweepStair.ts) stands in the 3.1 m between the bridge and the east wall, open to the glass roof.
 * Slab edges the stair and curves meet are built here (`edgeGaps` keeps the shell's own edge faces off them).
 */
const F = IX.floor;
const Cl = IX.ceil;
const C = PLAYER.wallClearance;
/** Bridge edge (= the Promenade's void edge). */
const XB = -0.35;
export const ATRIUM = {
  portalZ: FLAGSHIP_DOORS.find((d) => d.id === 'atrium')!.offset,
  /** Lanes of the stair and the end of its turn. */
  xUp: 2.15,
  xBack: 0.45,
  zTurn: 178.76,
  /** Ribs of the void (z), on every other window mullion and beside the portals. */
  ribs: [173.897, 176.491, 179.086, 182.05, 187.95],
  /** Mezzanine: straight edge, the shell's slab line behind it, start and x end of the curve off the bridge. */
  mezzEdge: 189.2,
  mezzSlab: 189.3,
  mezzCurve: [187.8, 1.15] as const,
  /** Gallery: where its edge meets the side walls, the shell's slab line. */
  galEdge: 188.52,
  galSlab: 188.6,
  /** Trunk Room: glass front, door half-width, racks. */
  screenZ: 189.42,
  doorHalf: 0.8,
  rackDepth: 0.64,
  rackZ: [190.95, 198.15] as const,
} as const;

let stairCache: SweepStair | null = null;
export const atriumStairPath = (): SweepStair => (stairCache ??= sweepStair({ xUp: ATRIUM.xUp, xBack: ATRIUM.xBack, zTurn: ATRIUM.zTurn, y: F }));

/** Slab holes: the bridge stays on the west, the mezzanine and the gallery aft; edges built here are left open. */
export function atriumPlan(plan: SectionPlan): void {
  plan.holes[2].push({ x0: XB, x1: 3, z0: plan.za, z1: ATRIUM.mezzSlab });
  plan.holes[3].push({ x0: -3, x1: 3, z0: plan.za, z1: ATRIUM.galSlab });
  const strip = (x0: number, x1: number, z0: number, z1: number): Rect2 => ({ x0, x1, z0, z1 });
  plan.soffitGaps = [{ x0: -3, x1: XB, z0: plan.za, z1: ATRIUM.mezzCurve[0] }];
  plan.edgeGaps = {
    2: [strip(XB - 0.1, XB, plan.za - 1, ATRIUM.mezzSlab + 0.1), strip(-3, 3, ATRIUM.mezzSlab, ATRIUM.mezzSlab + 0.1)],
    3: [strip(-3, 3, ATRIUM.galSlab, ATRIUM.galSlab + 0.1)],
  };
}

export interface AtriumBuild {
  /** Walkable regions besides the Promenade's own strip. */
  regions: Region[];
  /** Loose objects (steam) that are not baked. */
  extras: THREE.Object3D[];
}
export interface AtriumHooks {
  bal(pts: [number, number][], y: number, toWalk: [number, number][], opts?: { openA?: boolean; openB?: boolean }): void;
  joinery(p: Plane, u0: number, u1: number, holes: WallHole[], yF: number): void;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Quarter ellipse from angle a to b about (cx, cz). */
const arc = (cx: number, cz: number, rx: number, rz: number, a: number, b: number, n: number): { p: V2; n: V2 }[] =>
  Array.from({ length: n + 1 }, (_, k) => {
    const t = lerp(a, b, k / n);
    const nx = Math.cos(t) / rx, nz = Math.sin(t) / rz;
    const l = Math.hypot(nx, nz);
    return { p: [cx + rx * Math.cos(t), cz + rz * Math.sin(t)] as V2, n: [nx / l, nz / l] as V2 };
  });

export function buildAtrium(ctx: ShellContext, zEnd: number, hooks: AtriumHooks): AtriumBuild {
  const plan = ctx.plan;
  const st = atriumStairPath();
  const regions: Region[] = [];
  const extras: THREE.Object3D[] = [];
  const stair = buildSweepStair(ctx, st);
  regions.push(...stair.regions);
  const gateZ: [number, number] = [ATRIUM.zTurn + stair.gate[0] - st.sLand0, ATRIUM.zTurn + stair.gate[1] - st.sLand0];

  aftWalls(ctx, zEnd, hooks);
  const deck2 = mezzanine(ctx, zEnd, gateZ, hooks);
  const deck3 = gallery(ctx, st, stair.gate);
  mullions(ctx);
  ribs(ctx);
  compass(ctx, 0, ATRIUM.portalZ);
  sconces(ctx);
  pendants(ctx);

  // ------------------------------------------------------------------------------------------------ Deck 1
  const holes: Shape[] = [];
  const at = (s: number): V2 => st.at(s).p;
  // under the ribbon until 1.95 m of headroom; the flared first steps
  holes.push(pathShape(stations(-SWEEP.prow, 5.35, 0.2).map(at), SWEEP.width / 2 + 0.33));
  holes.push(obbShape(st.at(0).p[0] - 0.62, st.zFoot - 0.25, 0, 1, 0.75, 0.75));
  const lounge = buildLounge(ctx, holes);
  extras.push(steamPlaceholder(lounge));
  const fl: V3 = [-0.6, F[0], 181.2];
  flowerPedestal(ctx, { at: fl, yaw: 0.4 });
  holes.push(circleShape(fl[0], fl[2], 0.21 + 0.36));
  regions.push({ xMin: -2.8 + C, xMax: 2.8 - C, zMin: plan.za, zMax: ATRIUM.screenZ - 0.34, y: F[0], holes });
  regions.push(...trunkRoom(ctx, zEnd));
  regions.push(...deck2, ...deck3);
  return { regions, extras };
}

// ------------------------------------------------------------------------------------------------ slabs and edges
/** Walnut fascia under a floor edge: a bronze line at the floor, a rounded lower lip, a short return to the soffit. */
function fascia(ctx: ShellContext, pts: EdgePt[], topY: number, capA = false, capB = false, D = -0.315): void {
  const wal = ctx.parts.get('fascia', 'flagshipWalnut', 'vertex');
  const bronze = ctx.parts.get('ribbonEdge', 'bronze', 'vertex');
  const r = Math.min(0.09, -D * 0.42);
  const prof: V2[] = [[0, topY], [0, D + r]];
  for (let k = 1; k <= 5; k++) { const t = (k / 5) * (Math.PI / 2); prof.push([-r * (1 - Math.cos(t)), D + r * (1 - Math.sin(t))]); }
  prof.push([-0.17, D], [-0.17, D + 0.017]);
  let len = 0;
  const L = pts.map((q, k) => (len += k ? Math.hypot(q.p[0] - pts[k - 1]!.p[0], q.p[2] - pts[k - 1]!.p[2]) : 0));
  const put = (k: number, q: V2): V3 => { const e = pts[k]!; return [e.p[0] + e.out[0] * q[0], e.p[1] + q[1], e.p[2] + e.out[1] * q[0]]; };
  const strip = (acc: Acc, P: V2[], sharp: boolean): void => {
    let v = 0;
    const N = P.map((_, j) => {
      const a = P[Math.max(0, j - 1)]!, b = P[Math.min(P.length - 1, j + 1)]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] as V2;
    });
    for (let j = 0; j + 1 < P.length; j++) {
      const a = P[j]!, b = P[j + 1]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const fl: V2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      const crisp = sharp || j >= P.length - 2 || j === 0;
      for (let k = 0; k + 1 < pts.length; k++) {
        const nv = (i: number, q: V2): V3 => { const o = pts[i]!.out; return [o[0] * q[0], q[1], o[1] * q[0]]; };
        const na = crisp ? fl : N[j]!, nb = crisp ? fl : N[j + 1]!;
        const u = (i: number): number => L[i]! / acc.tile;
        acc.uvPoly([put(k, a), put(k + 1, a), put(k + 1, b), put(k, b)], [[u(k), v / acc.tile], [u(k + 1), v / acc.tile], [u(k + 1), (v + l) / acc.tile], [u(k), (v + l) / acc.tile]], nv(k, fl), [nv(k, na), nv(k + 1, na), nv(k + 1, nb), nv(k, nb)]);
      }
      v += l;
    }
  };
  strip(wal, prof, false);
  if (topY <= 0) strip(bronze, [[0.0, 0.002], [0.005, 0.0], [0.005, -0.03], [0.0, -0.033]], true);
  for (const [on, k, s] of [[capA, 0, -1], [capB, pts.length - 1, 1]] as const) {
    if (!on) continue;
    const e = pts[k]!;
    const along: V3 = [e.out[1] * s, 0, -e.out[0] * s];
    const nb = pts[k === 0 ? 1 : k - 1]!;
    const d = (e.p[0] - nb.p[0]) * along[0] + (e.p[2] - nb.p[2]) * along[2];
    const n: V3 = d >= 0 ? along : [-along[0], 0, -along[2]];
    for (let j = 1; j + 2 < prof.length; j++) wal.poly([put(k, [-0.17, D + r]), put(k, prof[j]!), put(k, prof[j + 1]!)], n);
    if (topY > D + r) wal.poly([put(k, [-0.17, D + r]), put(k, [0, D + r]), put(k, [0, topY]), put(k, [-0.17, topY])], n);
  }
}

/** Floor and soffit between a curved edge and the shell's straight slab line at z = zs, in columns along x. */
function apron(ctx: ShellContext, edge: V2[], zs: number, yTop: number, part: string): void {
  const floor = ctx.parts.get(part, 'flagshipTravertine', 'lightmap');
  const soffit = ctx.parts.get('ceiling', 'flagshipPlaster', 'lightmap');
  for (let k = 0; k + 1 < edge.length; k++) {
    const [xa, za] = edge[k]!, [xb, zb] = edge[k + 1]!;
    if (Math.abs(xb - xa) < 1e-6) continue;
    floor.poly([[xa, yTop, za], [xb, yTop, zb], [xb, yTop, zs], [xa, yTop, zs]], UP);
    const w = ctx.w(yTop - IX.slab, zs);
    const cl = (x: number): number => Math.max(-w, Math.min(w, x));
    soffit.poly([[cl(xa), yTop - IX.slab, za], [cl(xb), yTop - IX.slab, zb], [cl(xb), yTop - IX.slab, zs], [cl(xa), yTop - IX.slab, zs]], [0, -1, 0]);
  }
}

/** Balustrade in the Promenade's own section (bronze shoe, glass, brass cap) bent along a curve. */
function curvedBalustrade(ctx: ShellContext, pts: EdgePt[]): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const H = BAL.h;
  const loop = (hw: number, y0: number, y1: number, c: number): V2[] => [[-hw + c, y0], [hw - c, y0], [hw, y0 + c], [hw, y1 - c], [hw - c, y1], [-hw + c, y1], [-hw, y1 - c], [-hw, y0 + c]];
  const run = (acc: Acc, sec: V2[], drop: (n: V2) => boolean): void => {
    for (let j = 0; j < sec.length; j++) {
      const a = sec[j]!, b = sec[(j + 1) % sec.length]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n: V2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      if (drop(n)) continue;
      for (let k = 0; k + 1 < pts.length; k++) {
        const P = pts[k]!, Q = pts[k + 1]!;
        const p = (e: EdgePt, q: V2): V3 => [e.p[0] + e.out[0] * q[0], e.p[1] + q[1], e.p[2] + e.out[1] * q[0]];
        const nn = (e: EdgePt): V3 => [e.out[0] * n[0], n[1], e.out[1] * n[0]];
        acc.uvPoly([p(P, a), p(Q, a), p(Q, b), p(P, b)], [[0, 0], [0.1, 0], [0.1, 0.05], [0, 0.05]], nn(P), [nn(P), nn(Q), nn(Q), nn(P)]);
      }
    }
  };
  run(brass, loop(BAL.capHW, H - 0.05, H, 0.009), () => false);
  run(bronze, loop(BAL.shoeHW, 0, 0.07, 0.006), (n) => n[1] < -0.5);
  let acc = 0;
  const L = pts.map((q, k) => (acc += k ? Math.hypot(q.p[0] - pts[k - 1]!.p[0], q.p[2] - pts[k - 1]!.p[2]) : 0));
  const at = (d: number): V3 => {
    let i = 0;
    while (i + 2 < pts.length && L[i + 1]! < d) i++;
    const f = Math.min(1, Math.max(0, (d - L[i]!) / (L[i + 1]! - L[i]!)));
    return [lerp(pts[i]!.p[0], pts[i + 1]!.p[0], f), pts[i]!.p[1], lerp(pts[i]!.p[2], pts[i + 1]!.p[2], f)];
  };
  const n = Math.max(1, Math.ceil(acc / 1.3));
  for (let k = 0; k < n; k++) {
    const a = (acc * k) / n + (k ? BAL.postHW + 0.01 : 0.01);
    const b = (acc * (k + 1)) / n - (k < n - 1 ? BAL.postHW + 0.01 : 0.01);
    const m = Math.max(1, Math.ceil((b - a) / 0.14));
    surface(glass, (u, v) => { const q = at(lerp(a, b, u)); return [q[0], q[1] + lerp(0.07, H - 0.05, v), q[2]]; }, m, 4, { out: () => [pts[0]!.out[0], 0, pts[0]!.out[1]] });
    if (k) { const q = at((acc * k) / n); tube(bronze, [q[0], q[1] + 0.07, q[2]], [q[0], q[1] + H - 0.05, q[2]], BAL.postHW, 14, [false, false]); }
  }
}

/** The bridge's section: its soffit rises from the wall to a thin edge over the void. Heights below the floor. */
const WING = { edge: -0.155, wall: -0.27, cove: -0.15, coveX: -2.62 } as const;
/**
 * The underside of the bridge: plaster climbing toward the void, a lit cove along the window wall and a row of backlit
 * alabaster laylights in brass, so the low side of the hall is a source of light and the eye runs out into the height.
 */
function wingSoffit(ctx: ShellContext, za: number, zb: number): void {
  const y = F[1];
  const pla = ctx.parts.get('ceiling', 'flagshipPlaster', 'lightmap');
  const beam = ctx.parts.get('beams', 'flagshipWalnut', 'lightmap');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const glow = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const x0 = WING.coveX, x1 = XB - 0.16;
  const yAt = (x: number): number => y + WING.wall + ((WING.edge + 0.012 - WING.wall) * (x - x0)) / (x1 - x0);
  const zA = za + 0.3; // behind the joint beam
  // cove: wall face, top, lip
  const xw = -2.8;
  pla.poly([[xw, Cl[0], zA], [xw, Cl[0], zb], [xw, y + WING.cove, zb], [xw, y + WING.cove, zA]], [1, 0, 0]);
  pla.poly([[xw, y + WING.cove, zA], [x0, y + WING.cove, zA], [x0, y + WING.cove, zb], [xw, y + WING.cove, zb]], [0, -1, 0]);
  pla.poly([[x0, yAt(x0) + 0.004, zA], [x0, yAt(x0) + 0.004, zb], [x0, y + WING.cove, zb], [x0, y + WING.cove, zA]], [-1, 0, 0]);
  cbox(brass, x0, x0 + 0.014, yAt(x0) - 0.03, yAt(x0) + 0.004, zA, zb, 0.002, ['y+', 'z-', 'z+']);
  box(glow, x0 - 0.045, x0 - 0.015, y + WING.cove - 0.022, y + WING.cove - 0.006, zA + 0.05, zb - 0.05);
  ctx.anchors.cove.push([[x0 - 0.03, y + WING.cove - 0.03, zA + 0.1], [x0 - 0.03, y + WING.cove - 0.03, zb - 0.1]]);
  // laylights on the rhythm of the window mullions, plaster between them
  const n = Math.round((zb - zA) / 1.3);
  const pitch = (zb - zA) / n;
  const lx0 = -2.2, lx1 = -0.86, m = 0.13;
  const sl = (xa: number, xb: number, z0: number, z1: number): void => pla.poly([[xa, yAt(xa), z0], [xb, yAt(xb), z0], [xb, yAt(xb), z1], [xa, yAt(xa), z1]], [0, -1, 0]);
  sl(x0 + 0.014, lx0, zA, zb);
  sl(lx1, x1, zA, zb);
  for (let k = 0; k <= n; k++) {
    const c = zA + k * pitch;
    sl(lx0, lx1, Math.max(zA, c - m), Math.min(zb, c + m));
    if (k < n) laylight(ctx, lx0, lx1, c + m, c + pitch - m, yAt);
  }
  // the ends: a walnut beam at the joint with the Grove, the mezzanine's deeper floor behind
  const yb = Cl[0] - 0.07;
  beam.poly([[xw, yb, za + 0.001], [XB, yb, za + 0.001], [XB, yb, zA], [xw, yb, zA]], [0, -1, 0]);
  beam.poly([[xw, yb, zA], [XB, yb, zA], [XB, y + WING.edge, zA], [x1, y + WING.edge, zA], [xw, y + WING.cove, zA]], [0, 0, 1]);
  beam.poly([[XB, yb, za + 0.001], [XB, yb, zA], [XB, y + WING.edge, zA], [XB, y + WING.edge, za + 0.001]], [1, 0, 0]);
  beam.poly([[xw, Cl[0], zb], [XB - 0.17, Cl[0], zb], [XB - 0.17, y + WING.edge, zb], [xw, y + WING.cove, zb]], [0, 0, -1]);
}

/** One backlit alabaster panel set up into the plaster behind a brass frame. */
function laylight(ctx: ShellContext, xa: number, xb: number, za: number, zb: number, yAt: (x: number) => number): void {
  const ala = ctx.parts.get('alabaster', 'alabaster', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const f = 0.022, t = 0.012, up = 0.016;
  const P = (x: number, z: number, d: number): V3 => [x, yAt(x) + d, z];
  ala.poly([P(xa + f, za + f, up), P(xb - f, za + f, up), P(xb - f, zb - f, up), P(xa + f, zb - f, up)], [0, -1, 0]);
  const O: V2[] = [[xa, za], [xb, za], [xb, zb], [xa, zb]];
  const I: V2[] = [[xa + f, za + f], [xb - f, za + f], [xb - f, zb - f], [xa + f, zb - f]];
  const cx = (xa + xb) / 2, cz = (za + zb) / 2;
  for (let k = 0; k < 4; k++) {
    const a = O[k]!, b = O[(k + 1) % 4]!, c = I[(k + 1) % 4]!, d = I[k]!;
    brass.poly([P(a[0], a[1], -t), P(b[0], b[1], -t), P(c[0], c[1], -t), P(d[0], d[1], -t)], [0, -1, 0]);
    const n: V3 = [(a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz];
    brass.poly([P(a[0], a[1], -t), P(b[0], b[1], -t), P(b[0], b[1], 0.0185), P(a[0], a[1], 0.0185)], n);
    brass.poly([P(d[0], d[1], -t), P(c[0], c[1], -t), P(c[0], c[1], up), P(d[0], d[1], up)], [-n[0], 0, -n[2]]);
  }
  // one brass bar across the middle, on the short span
  brass.poly([P(xa + f, cz - 0.006, 0.004), P(xb - f, cz - 0.006, 0.004), P(xb - f, cz + 0.006, 0.004), P(xa + f, cz + 0.006, 0.004)], [0, -1, 0]);
  ctx.anchors.lamps.push([cx, yAt(cx) - 0.05, cz]);
}

/** Walnut ribs with a bronze nose, one unbroken line from floor to glass roof: they give the void its height. */
function ribs(ctx: ShellContext): void {
  const wal = ctx.parts.get('ribs', 'flagshipWalnut', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const yTop = Cl[2];
  const xWell = 1.65; // the edge of the light well
  const hw = 0.045;
  for (const s of [-1, 1] as const) {
    for (const z of ATRIUM.ribs) {
      // east: 10 cm deep, from the floor (from Deck 2 where the stair climbs past); west: flat behind the handrail
      const D = s > 0 ? 0.1 : 0.048;
      const y0 = s < 0 ? F[1] : z > 177 && z < 183.5 ? F[1] : F[0];
      // the inner line: up the wall, a soft turn, along the ceiling to the light well
      const line: V2[] = [];
      const back: V2[] = [];
      const n = Math.ceil((yTop - 0.02 - y0) / 0.24);
      for (let k = 0; k <= n; k++) {
        const y = lerp(y0, yTop - 0.004, k / n);
        const w = ctx.w(y, z);
        back.push([w + 0.0015, y]);
        // near the top the rib swells into the corner
        const q = Math.max(0, (y - (yTop - 0.75)) / 0.75);
        line.push([w - D - 0.16 * q * q, Math.min(y, yTop - D)]);
      }
      back.push([xWell, yTop - 0.004]);
      line.push([xWell, yTop - D]);
      const V = (p: V2, dz: number): V3 => [s * p[0], p[1], z + dz];
      let len = 0;
      for (let k = 0; k + 1 < line.length; k++) {
        const a = line[k]!, b = line[k + 1]!, c = back[k + 1]!, d = back[k]!;
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const nrm: V3 = [-s * (b[1] - a[1]), b[0] - a[0], 0];
        const u0 = len / wal.tile, u1 = (len + l) / wal.tile;
        if (l > 1e-6) {
          wal.uvPoly([V(a, -hw), V(a, hw), V(b, hw), V(b, -hw)], [[u0, 0], [u0, 0.09], [u1, 0.09], [u1, 0]], nrm);
          // bronze nose: a 14 mm bead standing 6 mm proud
          const o: V3 = [(nrm[0] / l) * 0.006, (nrm[1] / l) * 0.006, 0];
          for (const q of [-1, 1]) bronze.poly([V(a, q * 0.009), vadd(V(a, q * 0.006), o), vadd(V(b, q * 0.006), o), V(b, q * 0.009)], [0, 0, q]);
          bronze.poly([vadd(V(a, -0.006), o), vadd(V(a, 0.006), o), vadd(V(b, 0.006), o), vadd(V(b, -0.006), o)], nrm);
        }
        for (const q of [-1, 1]) wal.uvPoly([V(a, q * hw), V(b, q * hw), V(c, q * hw), V(d, q * hw)], [[u0, 0], [u1, 0], [u1, 0.12], [u0, 0.12]], [0, 0, q]);
        len += l;
      }
      // foot and head
      const w0 = ctx.w(y0, z);
      if (y0 > F[0] && s > 0) wal.poly([V([w0 + 0.0015, y0], -hw), V([w0 + 0.0015, y0], hw), V([w0 - D, y0], hw), V([w0 - D, y0], -hw)], [0, -1, 0]);
      else cbox(bronze, s * (w0 - D - 0.008), s * w0, y0, y0 + 0.09, z - hw - 0.006, z + hw + 0.006, 0.003, ['y-', s > 0 ? 'x+' : 'x-']);
      wal.poly([V([xWell, yTop - D], -hw), V([xWell, yTop - D], hw), V([xWell, yTop - 0.004], hw), V([xWell, yTop - 0.004], -hw)], [-s, 0, 0]);
    }
  }
}

/** Deck 2: the bridge's edges, the link onto the stair's landing, the curve into the mezzanine. Returns its regions. */
function mezzanine(ctx: ShellContext, zEnd: number, gate: [number, number], hooks: AtriumHooks): Region[] {
  const A = ATRIUM;
  const y = F[1];
  const za = ctx.plan.za;
  const [z0, x1] = A.mezzCurve;
  const wE = ctx.w(y, A.mezzEdge);
  // the slab edge: along the bridge, a quarter turn, then across to the east wall
  const curve = arc(x1, z0, x1 - XB, A.mezzEdge - z0, Math.PI, Math.PI / 2, 18);
  const edge: V2[] = [...curve.map((c) => c.p), [lerp(x1, wE, 0.5), A.mezzEdge], [wE, A.mezzEdge]];
  apron(ctx, edge, A.mezzSlab, y, 'floor2');
  const E = (p: V2, out: V2): EdgePt => ({ p: [p[0], y, p[1]], out });
  const line = (zA: number, zB: number): EdgePt[] => stations(zA, zB, 0.24).map((z) => E([XB, z], [1, 0]));
  const curveE = curve.map((c) => E(c.p, [-c.n[0], -c.n[1]]));
  const tail = stations(x1, wE - 0.004, 0.24).map((x) => E([x, A.mezzEdge], [0, -1]));
  // the bridge is a wing, thin at its edge; the mezzanine behind it a full floor
  fascia(ctx, line(za + 0.002, gate[0]), 0, true, true, WING.edge);
  fascia(ctx, line(gate[1], z0), 0, true, false, WING.edge);
  fascia(ctx, [...curveE, ...tail.slice(1)], 0, true, false);
  wingSoffit(ctx, za, z0);
  // the link: a bronze-lipped walnut sill from the bridge into the ribbon's gate
  const steps = ctx.parts.get('ribbonSteps', 'flagshipWalnut', 'vertex');
  const bronze = ctx.parts.get('ribbonEdge', 'bronze', 'vertex');
  const xR = A.xBack - (SWEEP.width / 2 - SWEEP.wall);
  box(steps, XB, xR, y + WING.edge, y, gate[0], gate[1], ['x-', 'x+', 'y+']);
  steps.uvPoly([[XB, y, gate[0]], [xR, y, gate[0]], [xR, y, gate[1]], [XB, y, gate[1]]], [[gate[0], 0], [gate[0], 0.25], [gate[1], 0.25], [gate[1], 0]], UP);
  cbox(bronze, XB - 0.018, XB + 0.006, y, y + 0.0035, gate[0] + 0.002, gate[1] - 0.002, 0.001, ['y-']);
  // balustrades: straight along the bridge either side of the gate, bent round the corner
  const xc = XB - 0.065;
  // ... each returned across the gap to the ribbon's own glass
  const xg = A.xBack - (SWEEP.width / 2 - SWEEP.wall / 2) + 0.007;
  hooks.bal([[xc, za], [xc, gate[0] - 0.036], [xg, gate[0] - 0.036]], y, [[-1, 0], [0, 1]], { openA: true });
  hooks.bal([[xg, gate[1] + 0.036], [xc, gate[1] + 0.036], [xc, z0]], y, [[0, -1], [-1, 0]], { openB: true });
  const inset = 0.065;
  const balC = arc(x1, z0, x1 - XB + inset, A.mezzEdge - z0 + inset, Math.PI, Math.PI / 2, 20).map((c): EdgePt => ({ p: [c.p[0], y, c.p[1]], out: [-c.n[0], -c.n[1]] }));
  curvedBalustrade(ctx, balC);
  hooks.bal([[x1, A.mezzEdge + inset], [ctx.w(y + 0.5, A.mezzEdge) - 0.03, A.mezzEdge + inset]], y, [[0, 1]], { openA: true });

  // furnishing: two tub chairs over the hall, a lamp between; a settee along the glass farther aft
  const holes: Shape[] = [];
  const yR = rug(ctx, 0.75, 2.62, 189.95, 193.3, y);
  rug(ctx, 0.85, 2.62, 194.35, 197.85, y);
  settee(ctx, { at: [2.0, yR, 196.1], yaw: -Math.PI / 2 });
  holes.push(rectShape(1.36 - 0.3, 3, 196.1 - 1.55, 196.1 + 1.55));
  for (const [x, z, yaw] of [[1.72, 190.75, -1.05], [1.72, 192.55, -2.1]] as const) {
    armchair(ctx, { at: [x, yR, z], yaw });
    holes.push(circleShape(x, z, 0.42 + 0.3));
  }
  sideTable(ctx, { at: [2.2, yR, 191.65] }, 0.52, 0.22);
  tableLamp(ctx, { at: [2.2, yR + 0.52, 191.65] });
  holes.push(circleShape(2.2, 191.65, 0.5));
  const off = 0.1 + C;
  const reg = polyShape([
    [XB - off, z0], ...arc(x1, z0, x1 - XB + off, A.mezzEdge - z0 + off, Math.PI, Math.PI / 2, 16).map((c) => c.p),
    [2.8 - C, A.mezzEdge + off], [2.8 - C, 196.8], [2.35 - 0.05, zEnd - C], [XB - off, zEnd - C],
  ]);
  const gateReg: Region = { xMin: XB - off, xMax: A.xBack, zMin: gate[0] + 0.3, zMax: gate[1] - 0.3, y };
  return [gateReg, { ...boundsOf(reg), y, poly: reg, holes }];
}

/** Deck 3: the horn-shaped gallery edge the stair runs into, with its ribbon upstand, bent glass and rail. */
function gallery(ctx: ShellContext, st: SweepStair, gate: readonly [number, number]): Region[] {
  const A = ATRIUM;
  const y = F[2];
  const zT = st.zTop;
  const w = ctx.w(y, A.galEdge);
  const hw = SWEEP.width / 2;
  const xW = A.xBack - hw, xE = A.xBack + hw;
  const rz = A.galEdge - zT;
  const N = 26;
  /** Side curves from the stair to the wall, offset `o` onto the floor. */
  const side = (s: 1 | -1, o: number): { p: V2; n: V2 }[] =>
    s < 0 ? arc(-w, zT, xW + w + o, rz + o, 0, Math.PI / 2, N) : arc(w, zT, w - xE + o, rz + o, Math.PI, Math.PI / 2, N);
  const west = side(-1, 0).map((c) => c.p);
  const east = side(1, 0).map((c) => c.p);
  apron(ctx, [...[...west].reverse(), ...east], A.galSlab, y, 'floor3');
  const wall = ctx.parts.get('ribbon', 'flagshipWalnut', 'vertex');
  // the upstand's top, a hand above the floor, meets the wall a little farther in
  const wTop = ctx.w(y + SWEEP.up + 0.03, A.galEdge) - 0.002;
  const toWall = (x: number): number => Math.max(-wTop, Math.min(wTop, x));
  // each side: the stair's upstand edge carried on round the gallery
  for (const s of [-1, 1] as const) {
    const cur = side(s, SWEEP.wall / 2);
    let d = 0;
    const gal: EdgePt[] = cur.map((c, k) => {
      if (k) d += Math.hypot(c.p[0] - cur[k - 1]!.p[0], c.p[1] - cur[k - 1]!.p[1]);
      return { p: [toWall(c.p[0]), st.line(st.sTop + d), c.p[1]], out: [-c.n[0], -c.n[1]], top: SWEEP.up };
    });
    const outer = side(s, 0).map((c): EdgePt => ({ p: [toWall(c.p[0]), y, c.p[1]], out: [-c.n[0], -c.n[1]] }));
    fascia(ctx, outer, SWEEP.up);
    // inner face of the upstand
    for (let k = 0; k + 1 < gal.length; k++) {
      const P = gal[k]!, Q = gal[k + 1]!;
      const q = (e: EdgePt, yy: number): V3 => [e.p[0] - (e.out[0] * SWEEP.wall) / 2, yy, e.p[2] - (e.out[1] * SWEEP.wall) / 2];
      const n = (e: EdgePt): V3 => [-e.out[0], 0, -e.out[1]];
      wall.uvPoly([q(P, y), q(Q, y), q(Q, y + SWEEP.up), q(P, y + SWEEP.up)], [[k * 0.1, 0], [k * 0.1 + 0.1, 0], [k * 0.1 + 0.1, 0.12], [k * 0.1, 0.12]], n(P), [n(P), n(Q), n(Q), n(P)]);
    }
    // the glass stops where the wall, leaning in, meets the rail
    const wr = ctx.w(y + SWEEP.railH + 0.02, A.galEdge) - 0.012;
    const lean = gal.slice(1).filter((q) => Math.abs(q.p[0]) < wr - 0.01);
    const lastIn = lean[lean.length - 1]!, firstOut = gal[gal.indexOf(lastIn) + 1]!;
    const tf = (wr - Math.abs(lastIn.p[0])) / (Math.abs(firstOut.p[0]) - Math.abs(lastIn.p[0]));
    lean.push({ ...firstOut, p: [lerp(lastIn.p[0], firstOut.p[0], tf), lerp(lastIn.p[1], firstOut.p[1], tf), lerp(lastIn.p[2], firstOut.p[2], tf)] });
    if (s > 0) {
      // the well side: one unbroken edge from the prow to the gallery's east wall
      const run = [...stairEdge(st, 'L', -SWEEP.prow, st.sTop), ...gal.slice(1)];
      bronzeCap(ctx, run);
      glassAndRail(ctx, [...stairEdge(st, 'L', 0.06, st.sTop), ...lean], { curlA: true, endA: true, endB: true });
    } else {
      bronzeCap(ctx, stairEdge(st, 'R', -SWEEP.prow, gate[0]));
      glassAndRail(ctx, stairEdge(st, 'R', 0.06, gate[0] - 0.03), { curlA: true, endA: true });
      bronzeCap(ctx, [...stairEdge(st, 'R', gate[1], st.sTop), ...gal.slice(1)]);
      glassAndRail(ctx, [...stairEdge(st, 'R', gate[1] + 0.03, st.sTop), ...lean], { endB: true });
    }
  }
  // the ribbon's belly closed against the gallery's soffit
  {
    const z = zT;
    const ys = y - IX.slab;
    const L = st.line(st.sTop);
    const n = 14;
    const bottom = (a: number): number => {
      const t = (a + hw) / (2 * hw);
      const r = 0.09;
      const e = Math.min(a + hw, hw - a);
      return L - SWEEP.down - (e < r ? 0 : SWEEP.belly * Math.sin((Math.PI * (t * 2 * hw - r)) / (2 * hw - 2 * r)));
    };
    for (let k = 0; k < n; k++) {
      const a = -hw + 0.09 + ((2 * hw - 0.18) * k) / n;
      const b = -hw + 0.09 + ((2 * hw - 0.18) * (k + 1)) / n;
      wall.poly([[A.xBack + a, bottom(a), z], [A.xBack + b, bottom(b), z], [A.xBack + b, ys, z], [A.xBack + a, ys, z]], [0, 0, 1]);
    }
  }
  const holes: Shape[] = [];
  const yR = rug(ctx, -2.45, -0.55, 189.6, 192.95, y);
  flowerPedestal(ctx, { at: [1.75, y, 191.6], yaw: 1.3 }, 0.72);
  holes.push(circleShape(1.75, 191.6, 0.21 + 0.36));
  for (const [x, z, yaw] of [[-1.35, 190.35, 2.5], [-1.45, 192.1, 1.2]] as const) {
    armchair(ctx, { at: [x, yR, z], yaw });
    holes.push(circleShape(x, z, 0.42 + 0.3));
  }
  floorLamp(ctx, { at: [-2.12, yR, 191.2] }, 1.5);
  holes.push(circleShape(-2.12, 191.2, 0.45));
  const off = SWEEP.wall + C;
  const wx = 2.706 - C;
  const curveIn = (s: 1 | -1): V2[] => side(s, off).map((c) => c.p).filter((p) => Math.abs(p[0]) < wx);
  const reg = polyShape([
    ...curveIn(-1), [-wx, 196.6], [-1.9, 198.75 - C], [1.9, 198.75 - C], [wx, 196.6], ...curveIn(1).reverse(),
  ]);
  return [{ ...boundsOf(reg), y, poly: reg, holes }];
}

/** The aft cross walls: Deck 1 behind the Trunk Room, Deck 2 beside the Promenade, Deck 3 at the gallery's end. */
function aftWalls(ctx: ShellContext, zEnd: number, hooks: AtriumHooks): void {
  const p: Plane = { axis: 'z', at: zEnd, dir: -1 };
  const wall = (deck: 0 | 1 | 2, x0: number, xd: number, wd: number, h: number): void => {
    const hole = door(ctx, p, xd, F[deck], '', wd, h);
    planarWall(ctx, p, x0, 3, F[deck], Cl[deck], F[deck] + IX.datum, [hole], DOOR.reveal);
    const lim = ctx.w(F[deck] + 0.05, zEnd);
    hooks.joinery(p, Math.max(x0, -lim), lim, [hole], F[deck]);
  };
  wall(0, -3, 0, 1.5, DOOR.h);
  wall(1, -0.45, 1.0, 1.5, DOOR.h);
  wall(2, -3, 0, 1.5, 2.15);
}

// ------------------------------------------------------------------------------------------------ the glass
/** Slim walnut mullions with a bronze nose in the curtain bays (on the glass side of the skin, clear of the stair). */
function mullions(ctx: ShellContext): void {
  const wal = ctx.parts.get('mullions', 'flagshipWalnut', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  for (const c of ctx.cuts) {
    if (c.source.kind !== 'curtain') continue;
    const s = c.side === 'east' ? 1 : -1;
    const n = Math.max(2, Math.round((c.z1 - c.z0) / 1.3));
    const ys = Array.from({ length: 9 }, (_, k) => lerp(c.y0, c.y1, k / 8));
    for (let k = 1; k < n; k++) {
      const z = lerp(c.z0, c.z1, k / n);
      const at = (y: number, off: number, dz: number): V3 => [s * (ctx.w(y, z) - off), y, z + dz];
      const hw = 0.021;
      for (let j = 0; j + 1 < ys.length; j++) {
        const a = ys[j]!, b = ys[j + 1]!;
        const O = -0.044;
        for (const d of [-1, 1]) wal.poly([at(a, O, d * hw), at(a, 0, d * hw), at(b, 0, d * hw), at(b, O, d * hw)], [0, 0, d]);
        wal.poly([at(a, 0, -hw), at(a, 0, hw), at(b, 0, hw), at(b, 0, -hw)], [-s, 0, 0]);
        // the bronze nose
        for (const d of [-1, 1]) bronze.poly([at(a, 0, d * 0.007), at(a, 0.007, d * 0.005), at(b, 0.007, d * 0.005), at(b, 0, d * 0.007)], [-s * 0.3, 0, d]);
        bronze.poly([at(a, 0.007, -0.005), at(a, 0.007, 0.005), at(b, 0.007, 0.005), at(b, 0.007, -0.005)], [-s, 0, 0]);
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ the compass
const LETTERS: Record<string, V2[][]> = {
  N: [[[0, 0], [0, 1]], [[0, 1], [0.7, 0]], [[0.7, 0], [0.7, 1]]],
  E: [[[0, 0], [0, 1]], [[0, 1], [0.62, 1]], [[0, 0.52], [0.5, 0.52]], [[0, 0], [0.62, 0]]],
  S: [[[0.62, 0.86], [0.46, 1], [0.16, 1], [0, 0.84], [0.02, 0.66], [0.58, 0.4], [0.64, 0.2], [0.46, 0], [0.14, 0], [0, 0.14]]],
  W: [[[0, 1], [0.24, 0]], [[0.24, 0], [0.45, 0.72]], [[0.45, 0.72], [0.66, 0]], [[0.66, 0], [0.9, 1]]],
};
/** A brass and espresso-marble compass rose let into the travertine on the portals' axis; N points to the Bow. */
function compass(ctx: ShellContext, x: number, z: number): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const dark = ctx.parts.get('inlay', 'stoneDark', 'vertex');
  const y = F[0];
  const e = 0.0013;
  const P = (a: number, r: number, h = e): V3 => [x + Math.sin(a) * r, y + h, z - Math.cos(a) * r]; // a = 0 at the Bow
  const Q = Math.PI / 4;
  const ring = (r: number, hw: number, h: number): void => turned(brass, x, y, z, [[r + hw, 0], [r + hw - 0.0008, h], [r - hw + 0.0008, h], [r - hw, 0]], 96);
  // the marble band between two brass rings
  const R0 = 0.86, R1 = 1.17;
  for (let k = 0; k < 96; k++) {
    const a = (k / 96) * 2 * Math.PI, b = ((k + 1) / 96) * 2 * Math.PI;
    dark.poly([P(a, R0), P(b, R0), P(b, R1), P(a, R1)], UP);
  }
  ring(R0, 0.007, 0.0028);
  ring(R1, 0.009, 0.0028);
  ring(R1 + 0.09, 0.004, 0.0024);
  // four long points and four short ones, each split into a bright and a dark half
  const rs = 0.17, RL = 0.815, RD = 0.5;
  for (let k = 0; k < 4; k++) {
    const a = k * 2 * Q;
    brass.poly([P(a, 0, 0.0016), P(a, RL, 0.0016), P(a + Q, rs, 0.0016)], UP);
    dark.poly([P(a, 0), P(a, RL), P(a - Q, rs)], UP);
    const d = a + Q;
    const on = (t: V3, f: number): V3 => { const s0 = P(d, rs); return [lerp(s0[0], t[0], f), s0[1], lerp(s0[2], t[2], f)]; };
    dark.poly([P(d, rs), P(d, RD), on(P(a, RL), 0.24)], UP);
    const q = [P(d, rs), P(d, RD), on(P(a + 2 * Q, RL), 0.24)].map((v): V3 => [v[0], y + 0.0016, v[2]]);
    brass.poly(q, UP);
  }
  turned(brass, x, y, z, [[0.062, 0], [0.06, 0.004], [0.05, 0.0052], [0, 0.0056]], 40);
  // degree ticks and letters in the band
  for (let k = 0; k < 64; k++) {
    if (k % 16 === 0) continue;
    const a = (k / 64) * 2 * Math.PI;
    const l = k % 8 === 0 ? 0.12 : k % 4 === 0 ? 0.075 : 0.04;
    bar(brass, vadd(P(a, R1 - 0.02, 0), [0, 0.0012, 0]), vadd(P(a, R1 - 0.02 - l, 0), [0, 0.0012, 0]), k % 8 === 0 ? 0.009 : 0.005, 0.0026, [2]);
  }
  ['N', 'E', 'S', 'W'].forEach((ch, k) => {
    const a = k * 2 * Q;
    const h = 0.17;
    const out = [Math.sin(a), -Math.cos(a)] as V2;
    const right = [Math.cos(a), Math.sin(a)] as V2;
    const w = ch === 'W' ? 0.9 : ch === 'N' ? 0.7 : 0.62;
    let q = 0;
    for (const l of LETTERS[ch]!) for (let i = 0; i + 1 < l.length; i++) {
      const at = (p: V2): V3 => {
        const u = (p[0] - w / 2) * h, v = 0.925 + p[1] * h;
        return [x + right[0] * u + out[0] * v, y + 0.0014 + 0.00055 * (q % 5), z + right[1] * u + out[1] * v];
      };
      bar(brass, at(l[i]!), at(l[i + 1]!), 0.016, 0.0028 + 0.0011 * (q % 5), [2]);
      q++;
    }
  });
}

// ------------------------------------------------------------------------------------------------ lights
/** Alabaster and brass wall lights on the piers beside the portals, on every level that has a pier. */
function sconces(ctx: ShellContext): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const shade = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const put = (s: 1 | -1, yc: number, z: number): void => {
    const w = Math.min(ctx.w(yc, z), ctx.w(yc + 0.15, z)) - 0.001; // plumb on a wall that leans in
    const x = s * (w - 0.085);
    softBox(brass, [s * (w - 0.008), yc, z], [0.02, 0.3, 0.075], 0.007, { seg: 2, round: 2 });
    tube(brass, [s * (w - 0.016), yc, z], [x, yc, z], 0.009, 10, [false, false]);
    turned(brass, x, yc - 0.03, z, [[0, 0], [0.03, 0.002], [0.047, 0.014], [0.047, 0.05], [0.043, 0.056]], 20);
    turned(shade, x, yc + 0.02, z, [[0.041, 0], [0.043, 0.02], [0.043, 0.24], [0.038, 0.262], [0.02, 0.272], [0, 0.274]], 20);
    turned(shade, x, yc - 0.24, z, [[0, 0], [0.02, 0.002], [0.038, 0.012], [0.043, 0.034], [0.043, 0.215]], 20);
    ctx.anchors.lamps.push([x, yc, z]);
  };
  for (const z of [182.72, 188.35]) {
    put(-1, F[0] + 1.95, z);
    if (z > 185) put(1, F[0] + 1.95, z);
    put(-1, F[1] + 1.85, z);
    put(1, F[1] + 1.85, z);
  }
}

/** Three opal globes hung on brass rods from the roof's glazing bars down the eye of the stair. */
function pendants(ctx: ShellContext): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const shade = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const roof = ctx.cuts.find((c) => c.side === 'roof');
  if (!roof) return;
  const nb = Math.max(1, Math.round((roof.z1 - roof.z0) / 1.4));
  const bars = Array.from({ length: nb - 1 }, (_, k) => roof.z0 + ((roof.z1 - roof.z0) * (k + 1)) / nb);
  const near = (z: number): number => bars.reduce((b, q) => (Math.abs(q - z) < Math.abs(b - z) ? q : b), bars[0]!);
  const xc = (ATRIUM.xUp + ATRIUM.xBack) / 2;
  const yT = roof.y0 - 0.035;
  for (const [z, y, r] of [[179.9, 5.75, 0.17], [181.4, 6.75, 0.14], [182.8, 7.75, 0.12]] as const) {
    const zb = near(z);
    turned(brass, xc, yT - 0.03, zb, [[0, 0], [0.02, 0.003], [0.05, 0.022], [0.052, 0.03]], 20);
    tube(brass, [xc, y + r + 0.05, zb], [xc, yT - 0.028, zb], 0.0055, 8, [false, false]);
    turned(brass, xc, y + r - 0.03, zb, [[r * 0.52, 0], [r * 0.54, 0.008], [r * 0.42, 0.03], [0.018, 0.05], [0.012, 0.085], [0, 0.086]], 22);
    surface(shade, (u, v) => { const t = lerp(0, 0.83, v) * Math.PI; const a = u * 2 * Math.PI; return [xc + r * Math.sin(t) * Math.cos(a), y - r * Math.cos(t), zb + r * Math.sin(t) * Math.sin(a)]; }, 26, 14, { out: (p) => [p[0] - xc, p[1] - y, p[2] - zb] });
    ctx.anchors.lamps.push([xc, y, zb]);
  }
}

// ------------------------------------------------------------------------------------------------ the lounge
/** The hall's seating at the Grove end. Returns the teapot's spout (for the steam). */
function buildLounge(ctx: ShellContext, holes: Shape[]): V3 {
  const y = F[0];
  // the settee closes the group toward the Grove, so it greets whoever comes in and the maple rises behind it; the walk
  // to the Grove passes west of it, under the bridge
  const h = 0.012;
  const Y = rug(ctx, -1.0, 2.15, 172.0, 175.7, y);
  settee(ctx, { at: [0.45, Y, 172.75], yaw: 0 });
  holes.push(rectShape(0.45 - 1.27 - 0.3, 0.45 + 1.27 + 0.3, 172.1 - 0.3, 173.25 + 0.3));
  for (const [x, z, yaw] of [[-0.72, 174.75, Math.PI / 2 + 0.42], [1.62, 174.7, -Math.PI / 2 - 0.42]] as const) {
    armchair(ctx, { at: [x, Y, z], yaw });
    holes.push(circleShape(x, z, 0.42 + 0.3));
  }
  const spout = teaTable(ctx, { at: [0.45, Y, 174.32], yaw: 0.75 });
  holes.push(circleShape(0.45, 174.32, 0.45 + 0.28));
  floorLamp(ctx, { at: [-1.02, Y - h, 172.35] }, 1.56);
  sideTable(ctx, { at: [2.0, Y, 172.6] }, 0.54, 0.2);
  tableLamp(ctx, { at: [2.0, Y + 0.54, 172.6] });
  holes.push(circleShape(-1.02, 172.35, 0.45), circleShape(2.0, 172.6, 0.5));
  return spout;
}

// ------------------------------------------------------------------------------------------------ the Trunk Room
function trunkRoom(ctx: ShellContext, zEnd: number): Region[] {
  const A = ATRIUM;
  const y = F[0];
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const wal = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const glass = ctx.parts.get('glazing', 'glassInterior', 'vertex');
  const z = A.screenZ;
  const xw = 2.8 - 0.026;
  const D = A.doorHalf;
  const yHead = y + 2.36;
  // ---- the glass front: bronze shoe, posts and transom, a walnut head to the ceiling, two leaves slid open
  const xsP = [-xw, -(xw + D) / 2 - 0.02, -D, D, (xw + D) / 2 + 0.02, xw];
  xsP.forEach((x, k) => {
    const x0 = k === 0 ? x : x - 0.02, x1 = k === 5 ? x : x + 0.02;
    cbox(bronze, x0, x1, y, yHead, z - 0.028, z + 0.028, 0.004, ['y-', 'y+']);
  });
  cbox(bronze, -xw, xw, yHead, yHead + 0.045, z - 0.032, z + 0.032, 0.005);
  cbox(wal, -xw, xw, yHead + 0.045, Cl[0], z - 0.024, z + 0.024, 0.003, ['y+', 'y-']);
  cbox(brass, -xw, xw, yHead + 0.105, yHead + 0.111, z - 0.0275, z - 0.022, 0.001, ['z+', 'x-', 'x+']);
  const panes: [number, number][] = [[-xw, xsP[1]!], [xsP[1]!, -D], [D, xsP[4]!], [xsP[4]!, xw]];
  for (const [a, b] of panes) {
    const x0 = a + 0.021, x1 = b - 0.021;
    cbox(bronze, x0, x1, y, y + 0.07, z - 0.02, z + 0.02, 0.004, ['y-', 'x-', 'x+']);
    glass.poly([[x0, y + 0.07, z], [x1, y + 0.07, z], [x1, yHead, z], [x0, yHead, z]], [0, 0, -1]);
  }
  for (const s of [-1, 1]) {
    const x0 = s * (D + 0.05), x1 = s * (D + 0.05 + 0.82);
    const zl = z + 0.062;
    glass.poly([[x0, y + 0.012, zl], [x1, y + 0.012, zl], [x1, yHead - 0.02, zl], [x0, yHead - 0.02, zl]], [0, 0, -1]);
    cbox(bronze, Math.min(x0, x1), Math.max(x0, x1), y + 0.004, y + 0.07, zl - 0.011, zl + 0.011, 0.003);
    cbox(bronze, Math.min(x0, x1), Math.max(x0, x1), yHead - 0.06, yHead - 0.01, zl - 0.011, zl + 0.011, 0.003);
    const xh = x0 + s * 0.07;
    const zh = zl + 0.03;
    tube(brass, [xh, y + 0.72, zh], [xh, y + 1.42, zh], 0.0095, 12);
    for (const yy of [0.82, 1.32]) tube(brass, [xh, y + yy, zl], [xh, y + yy, zh], 0.006, 8, [false, false]);
  }
  cbox(brass, -D + 0.02, D - 0.02, y, y + 0.0035, z - 0.02, z + 0.02, 0.001, ['y-', 'x-', 'x+']);

  // ---- racks and what stands on them
  const zc = (A.rackZ[0] + A.rackZ[1]) / 2;
  for (const s of [-1, 1] as const) rack(ctx, s, zc, A.rackZ[1] - A.rackZ[0]);
  luggage(ctx, zc);

  // ---- the trolley in the aisle
  const tp: V3 = [0.42, y, 194.6];
  const yaw = Math.PI / 2 + 0.22;
  trolley(ctx, { at: tp, yaw });
  const on = new LocalAcc(brass, tp, yaw);
  const put = (x: number, yy: number, zz: number, a = 0): { at: V3; yaw: number } => ({ at: on.pos([x, TROLLEY.deck + 0.002 + yy, zz]), yaw: yaw + a });
  trunk(ctx, put(-0.06, 0, 0.02, Math.PI), { w: 0.86, h: 0.42, d: 0.48, body: 'leather', trim: 'leatherDark', straps: true, lid: 0.34 });
  suitcase(ctx, put(0.02, 0.43, 0.05, Math.PI + 0.06), 0.62, 0.2, 0.42, 'leatherOxblood', 'leatherDark');
  hatBox(ctx, put(-0.12, 0.66, 0.0, 0.7), 0.17, 0.2, 'trunkCanvas', 'leather');
  garmentBag(ctx, put(-0.4, 0, 0), 1.27 - TROLLEY.deck - 0.0135, 0.8);
  const holes: Shape[] = [obbShape(tp[0], tp[2], Math.cos(yaw), -Math.sin(yaw), TROLLEY.l / 2 + 0.36, TROLLEY.w / 2 + 0.36)];

  for (const zl of [191.4, 194.1, 196.8]) laylight(ctx, -0.75, 0.75, zl - 0.95, zl + 0.95, () => Cl[0] - 0.02);
  const xr = 2.8 - 0.06 - A.rackDepth - 0.4;
  return [
    { xMin: -xr, xMax: xr, zMin: z + 0.08 + C, zMax: zEnd - C, y, holes },
    { xMin: -D + C - 0.05, xMax: D - C + 0.05, zMin: z - 0.34 - C, zMax: z + 0.08 + C + 0.05, y },
  ];
}

const LEVELS = [0.15, 1.2, 2.02] as const;
/** An open walnut luggage rack along one side: brass-shod posts, slatted shelves with a brass rail, a glowing strip under each. */
function rack(ctx: ShellContext, s: 1 | -1, zc: number, len: number): void {
  const d = ATRIUM.rackDepth;
  // local: x along the rack, z from the wall into the room
  const P = { at: [s * (2.8 - 0.06), F[0], zc] as V3, yaw: s < 0 ? Math.PI / 2 : -Math.PI / 2 };
  const wood = new LocalAcc(ctx.parts.get('racks', 'flagshipWalnut', 'vertex'), P.at, P.yaw);
  const brass = new LocalAcc(ctx.parts.get('brass', 'brass', 'vertex'), P.at, P.yaw);
  const glow = new LocalAcc(ctx.parts.get('lampShades', 'lampShade', 'vertex'), P.at, P.yaw);
  const bays = 4;
  const H = 2.2;
  const hw = 0.021;
  for (let k = 0; k <= bays; k++) {
    const x = -len / 2 + (len * k) / bays;
    for (const z of [0.03, d - 0.03]) {
      wood.grain = 1;
      wood.shift = [k * 0.31, z];
      cbox(wood, x - hw, x + hw, 0.045, H, z - hw, z + hw, 0.005, ['y-']);
      cbox(brass, x - hw - 0.002, x + hw + 0.002, 0, 0.047, z - hw - 0.002, z + hw + 0.002, 0.004, ['y-']);
      softBox(brass, [x, H + 0.006, z], [0.034, 0.016, 0.034], 0.007, { seg: 1, round: 2, omit: ['y-'] });
    }
    wood.grain = 2;
    for (const L of LEVELS) cbox(wood, x - 0.014, x + 0.014, L - 0.055, L - 0.012, 0.052, d - 0.052, 0.003, ['z-', 'z+', 'y+']);
  }
  wood.grain = 0;
  for (let b = 0; b < bays; b++) {
    const x0 = -len / 2 + (len * b) / bays + hw + 0.001;
    const x1 = -len / 2 + (len * (b + 1)) / bays - hw - 0.001;
    for (const [i, L] of LEVELS.entries()) {
      const n = 5;
      for (let q = 0; q < n; q++) {
        const z0 = 0.055 + ((d - 0.11) * q) / n;
        wood.shift = [b * 0.27 + q * 0.13, q * 0.21 + i * 0.4];
        box(wood, x0 - hw, x1 + hw - 0.002, L - 0.012, L + 0.01, z0 + 0.006, z0 + (d - 0.11) / n - 0.006, ['x+', 'x-']);
      }
      wood.shift = [b * 0.4, i * 0.3];
      cbox(wood, x0, x1, L - 0.055, L + 0.012, d - 0.047, d - 0.019, 0.004, ['x-', 'x+']);
      cbox(wood, x0, x1, L - 0.055, L + 0.012, 0.019, 0.047, 0.004, ['x-', 'x+']);
      tube(brass, [x0, L + 0.055, d - 0.03], [x1, L + 0.055, d - 0.03], 0.0075, 10, [false, false]);
      const m = 3;
      for (let q = 1; q < m; q++) { const x = lerp(x0, x1, q / m); tube(brass, [x, L + 0.012, d - 0.03], [x, L + 0.05, d - 0.03], 0.0055, 8, [false, false]); }
      if (i > 0) box(glow, x0 + 0.08, x1 - 0.08, L - 0.05, L - 0.04, d - 0.068, d - 0.05, ['y+']);
    }
  }
  for (const [i, L] of LEVELS.entries()) if (i > 0) ctx.anchors.cove.push([wood.pos([-len / 2 + 0.1, L - 0.055, d - 0.06]), wood.pos([len / 2 - 0.1, L - 0.055, d - 0.06])]);
}

/** The guests' trunks (twelve with the trolley's), their cases, hat boxes and rugs, on the racks. */
function luggage(ctx: ShellContext, zc: number): void {
  const d = ATRIUM.rackDepth;
  const put = (s: 1 | -1, u: number, level: number, back = 0, yaw = 0): { at: V3; yaw: number } => {
    const y = s < 0 ? Math.PI / 2 : -Math.PI / 2;
    const L = new LocalAcc(ctx.parts.get('brass', 'brass', 'vertex'), [s * (2.8 - 0.06), F[0], zc], y);
    return { at: L.pos([u, LEVELS[level]! + 0.0145, d / 2 - 0.005 - back]), yaw: y + yaw };
  };
  type T = [1 | -1, number, number, number, number, number, Hide, Hide, { slats?: number; straps?: boolean; lid?: number }?];
  const T1: T[] = [
    // west, floor shelf, forward to aft (u runs +z on the east side, -z on the west)
    [-1, 2.72, 0, 1.12, 0.74, 0.54, 'trunkCanvas', 'leather', { slats: 3, lid: 0.3 }],
    [-1, 0.95, 0, 1.0, 0.62, 0.52, 'leatherOxblood', 'leatherDark', { straps: true, lid: 0.32 }],
    [-1, -0.86, 0, 1.16, 0.8, 0.54, 'leather', 'leatherDark', { slats: 2, lid: 0.28 }],
    [-1, -2.7, 0, 1.02, 0.66, 0.54, 'leatherDark', 'leather', { straps: true, lid: 0.34 }],
    [-1, 0.98, 1, 0.94, 0.46, 0.48, 'leather', 'leatherDark', { straps: true, lid: 0.36 }],
    [-1, -2.62, 1, 1.0, 0.5, 0.5, 'trunkCanvas', 'leatherDark', { slats: 1, lid: 0.36 }],
    [1, -2.7, 0, 1.08, 0.7, 0.54, 'leather', 'leatherDark', { straps: true, slats: 2, lid: 0.3 }],
    [1, -0.9, 0, 1.14, 0.78, 0.54, 'leatherDark', 'leather', { slats: 3, lid: 0.28 }],
    [1, 0.86, 0, 0.98, 0.6, 0.52, 'trunkCanvas', 'leatherOxblood', { straps: true, lid: 0.34 }],
    [1, 2.68, 0, 1.12, 0.76, 0.54, 'leatherOxblood', 'leatherDark', { slats: 2, lid: 0.3 }],
    [1, -0.92, 1, 0.96, 0.48, 0.48, 'leatherOxblood', 'leather', { straps: true, lid: 0.36 }],
  ];
  for (const [s, u, l, w, h, dd, body, trim, o] of T1) trunk(ctx, put(s, u, l, 0, 0.012 * ((u * 10) % 3)), { w, h, d: dd, body, trim, ...o });
  // cases stood on edge like books, a stack lying flat, hat boxes, rugs
  const cases: [1 | -1, number, number, number, number, Hide, Hide][] = [
    [-1, 2.98, 0.62, 0.44, 0.17, 'leatherDark', 'leather'], [-1, 2.77, 0.66, 0.46, 0.18, 'leather', 'leatherDark'], [-1, 2.55, 0.6, 0.42, 0.16, 'leatherOxblood', 'leatherDark'],
    [1, 1.12, 0.62, 0.45, 0.17, 'leather', 'leatherDark'], [1, 0.92, 0.6, 0.42, 0.16, 'trunkCanvas', 'leather'], [1, 0.7, 0.66, 0.47, 0.18, 'leatherDark', 'leather'],
  ];
  for (const [s, u, w, h, t, a, b] of cases) suitcase(ctx, put(s, u, 1, 0, Math.PI / 2 + 0.03 * Math.sin(u * 9)), Math.min(w, 0.56), h, t, a, b);
  hatBox(ctx, put(-1, -0.62, 1), 0.21, 0.27, 'trunkCanvas', 'leatherDark');
  hatBox(ctx, put(-1, -1.13, 1), 0.19, 0.23, 'leatherOxblood', 'leather');
  hatBox(ctx, put(1, -2.95, 1), 0.2, 0.26, 'leather', 'leatherDark');
  hatBox(ctx, put(1, -2.47, 1), 0.22, 0.3, 'trunkCanvas', 'leatherOxblood');
  blankets(ctx, put(1, 2.9, 1, 0, 0.05), 3);
  blankets(ctx, put(1, 2.36, 1, 0, -0.06), 4);
  blankets(ctx, put(-1, 0.6, 2, 0, 0.04), 2);
  hatBox(ctx, put(-1, 2.6, 2), 0.2, 0.22, 'leather', 'leatherDark');
  hatBox(ctx, put(1, 0.9, 2), 0.21, 0.24, 'leatherDark', 'leather');
  hatBox(ctx, put(1, -2.7, 2), 0.18, 0.2, 'leatherOxblood', 'leatherDark');
}
