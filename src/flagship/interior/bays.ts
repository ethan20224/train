import type { Region } from '../../player/regions';
import { IX, type ShellContext } from './section';
import { box, cbox, lathe, tube, type V2, type V3 } from './kit';
import { addLamp } from './lamps';
import { RAIL, SKIRT, planarRun, planarWall, type Plane, type WallHole } from './joinery';

/**
 * Promenade bays (Phase 3 Task 2, fix round 1): the walk is a sequence of places, not a tube. Repeating with variation
 * every ~4 m, alternating sides:
 *   'recess'    - the inboard wall steps back 0.85 m into a panelled window bay facing the glass: a built-in cognac
 *                 leather banquette, a walnut side table and a reading lamp with a glowing shade;
 *   'art'       - a lit niche in the inboard wall with a framed landscape (script-painted canvas) - the collector's layer;
 *   'sculpture' - a deeper lit niche with a bronze form on a travertine plinth;
 *   'planter'   - on the window side, a carved travertine trough of moss and ferns (the B layer), 0.35 m deep so the
 *                 walk keeps 2.0 m clear.
 * Inboard bays leave the nav edge where it is (their furniture is never walkable); planters cut a hole in the walk.
 */

export type BayKind = 'recess' | 'art' | 'sculpture' | 'planter';
export interface Bay {
  kind: BayKind;
  z0: number;
  z1: number;
  seed: number;
}
export const BAY_LEN: Record<BayKind, number> = { recess: 2.7, art: 1.6, sculpture: 1.3, planter: 2.0 };
export const BAY = { recessBack: 0.4, nicheDepth: 0.3, sculptDepth: 0.5, planterFront: -2.45, planterH: 0.5 } as const;

const F2 = IX.floor[1];
const C2 = IX.ceil[1];
const xIn = -0.45;

let rs = 1;
const rnd = (): number => (rs = (rs * 16807) % 2147483647) / 2147483647;

/** Inboard-wall holes for niche bays (the recess is a gap, the planter is on the other side). */
export function bayHoles(bays: readonly Bay[]): WallHole[] {
  const out: WallHole[] = [];
  for (const b of bays) {
    if (b.kind === 'art') out.push({ u0: b.z0, u1: b.z1, y0: F2 + 0.6, y1: F2 + 2.15, reveal: BAY.nicheDepth, sill: true });
    if (b.kind === 'sculpture') out.push({ u0: b.z0, u1: b.z1, y0: F2, y1: F2 + 2.4, reveal: BAY.sculptDepth });
  }
  return out;
}

/** Build a bay's contents (and, for the recess, its three walls); returns nav holes for the walk. */
export function buildBay(ctx: ShellContext, b: Bay): Region['holes'] {
  rs = 1 + Math.floor(b.seed * 7919) % 100000;
  const parts = ctx.parts;
  const trim = parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = parts.get('brass', 'brass', 'vertex');
  const bronze = parts.get('bronze', 'bronze', 'vertex');
  const leather = parts.get('leather', 'leather', 'lightmap');
  const furn = parts.get('furniture', 'flagshipWalnut', 'lightmap');
  const shade = parts.get('lampShades', 'lampShade', 'vertex');
  const stone = parts.get('stone', 'flagshipTravertine', 'lightmap');
  const pla = parts.get('wallsPlaster', 'flagshipPlaster', 'lightmap');
  const zc = (b.z0 + b.z1) / 2;
  if (b.kind === 'recess') {
    const xb = BAY.recessBack;
    const back: Plane = { axis: 'x', at: xb, dir: -1 };
    const sA: Plane = { axis: 'z', at: b.z0, dir: 1 };
    const sB: Plane = { axis: 'z', at: b.z1, dir: -1 };
    planarWall(ctx, back, b.z0, b.z1, F2, C2, F2 + IX.datum);
    planarWall(ctx, sA, xIn, xb, F2, C2, F2 + IX.datum);
    planarWall(ctx, sB, xIn, xb, F2, C2, F2 + IX.datum);
    planarRun(trim, back, SKIRT, F2, b.z0, b.z1, false, false, true);
    planarRun(brass, back, RAIL, F2 + IX.datum, b.z0, b.z1, false, false, false);
    for (const [p, a, c] of [[sA, xIn, xb], [sB, xIn, xb]] as const) {
      planarRun(trim, p, SKIRT, F2, a, c, true, false, true);
      planarRun(brass, p, RAIL, F2 + IX.datum, a, c, true, false, false);
    }
    // banquette: walnut plinth, a leather seat in two cushions and a buttoned back, along the back wall
    const bz0 = b.z0 + 0.06;
    const bz1 = b.z1 - 0.8;
    const sx0 = xb - 0.56;
    box(furn, sx0, xb, F2, F2 + 0.13, bz0, bz1, ['y-', 'x+']);
    const mid = (bz0 + bz1) / 2;
    for (const [za, zb] of [[bz0, mid - 0.004], [mid + 0.004, bz1]] as const) cbox(leather, sx0 - 0.015, xb, F2 + 0.13, F2 + 0.43, za, zb, 0.035, ['y-', 'x+']);
    cbox(leather, xb - 0.2, xb, F2 + 0.43, F2 + 0.98, bz0 + 0.02, bz1 - 0.02, 0.05, ['y-', 'x+']);
    // side table and reading lamp at the open end
    const tx = xb - 0.32;
    const tz = b.z1 - 0.42;
    lathe(furn, tx, F2 + 0.56, tz, [[0, 0], [0.23, 0], [0.24, 0.015], [0.24, 0.035], [0, 0.035]], 20);
    tube(brass, [tx, F2, tz], [tx, F2 + 0.56, tz], 0.018, 10, [false, false]);
    lathe(brass, tx, F2, tz, [[0.18, 0], [0.16, 0.014], [0, 0.016]], 16);
    tube(brass, [tx, F2 + 0.595, tz], [tx, F2 + 1.0, tz], 0.008, 8, [false, true]);
    lathe(brass, tx, F2 + 0.595, tz, [[0.07, 0], [0.06, 0.02], [0, 0.025]], 14);
    lathe(shade, tx, F2 + 0.9, tz, [[0.17, 0], [0.11, 0.2]], 18);
    addLamp(ctx.anchors, [tx, F2 + 1.0, tz], 'shade');
    ctx.anchors.assets.push({ name: 'banquette', position: [xb, F2, (bz0 + bz1) / 2], yaw: 0, scale: 1 });
    return [];
  }
  if (b.kind === 'art') {
    const d = BAY.nicheDepth;
    const y0 = F2 + 0.6;
    const y1 = F2 + 2.15;
    const xb = xIn + d;
    pla.poly([[xb, y0, b.z0], [xb, y0, b.z1], [xb, y1, b.z1], [xb, y1, b.z0]], [-1, 0, 0]);
    // the painting: canvas in a brass frame, proud of the niche back
    const cw = b.z1 - b.z0 - 0.42;
    const chh = Math.min(1.05, cw * 0.78);
    const pz0 = zc - cw / 2;
    const pz1 = zc + cw / 2;
    const py0 = (y0 + y1) / 2 - chh / 2 + 0.03;
    const py1 = py0 + chh;
    const canvas = parts.get('paintings', 'painting', 'lightmap');
    const cell = Math.floor(b.seed * 4) % 4;
    const u0 = (cell % 2) / 2;
    const v1 = 1 - Math.floor(cell / 2) / 2;
    const cx = xb - 0.022;
    canvas.uvPoly([[cx, py0, pz1], [cx, py0, pz0], [cx, py1, pz0], [cx, py1, pz1]], [[u0 + 0.01, v1 - 0.49], [u0 + 0.49, v1 - 0.49], [u0 + 0.49, v1 - 0.01], [u0 + 0.01, v1 - 0.01]], [-1, 0, 0]);
    const fw = 0.055;
    const fd0 = xb;
    const fd1 = xb - 0.04;
    cbox(brass, fd1, fd0, py0 - fw, py0, pz0 - fw, pz1 + fw, 0.008, ['x+']);
    cbox(brass, fd1, fd0, py1, py1 + fw, pz0 - fw, pz1 + fw, 0.008, ['x+']);
    cbox(brass, fd1, fd0, py0, py1, pz0 - fw, pz0, 0.008, ['x+', 'y-', 'y+']);
    cbox(brass, fd1, fd0, py0, py1, pz1, pz1 + fw, 0.008, ['x+', 'y-', 'y+']);
    // the canvas edge between the frame and the canvas face (closes the 2.2 cm step)
    // a glowing strip tucked under the niche head
    box(shade, xIn + 0.04, xIn + 0.1, y1 - 0.02, y1, b.z0 + 0.06, b.z1 - 0.06, ['y+']);
    for (const f of [-0.3, 0, 0.3]) addLamp(ctx.anchors, [xIn + 0.07, y1 - 0.03, zc + f * (b.z1 - b.z0)], 'picture', 0.4);
    return [];
  }
  if (b.kind === 'sculpture') {
    const d = BAY.sculptDepth;
    const y1 = F2 + 2.4;
    const xb = xIn + d;
    pla.poly([[xb, F2, b.z0], [xb, F2, b.z1], [xb, y1, b.z1], [xb, y1, b.z0]], [-1, 0, 0]);
    const px = xIn + d / 2;
    cbox(stone, px - 0.21, px + 0.21, F2, F2 + 0.92, zc - 0.21, zc + 0.21, 0.012, ['y-']);
    // a bronze form: three stacked swelling volumes, slightly different per bay
    const s = 0.85 + rnd() * 0.35;
    lathe(bronze, px, F2 + 0.92, zc, [[0.11, 0.0], [0.13, 0.03], [0.07, 0.16], [0.15, 0.34], [0.16, 0.42], [0.09, 0.58], [0.12, 0.7], [0.07, 0.8], [0, 0.84]], 24, [1, s]);
    box(shade, xIn + 0.05, xIn + 0.12, y1 - 0.02, y1, b.z0 + 0.06, b.z1 - 0.06, ['y+']);
    for (const f of [-0.3, 0, 0.3]) addLamp(ctx.anchors, [xIn + 0.085, y1 - 0.03, zc + f * (b.z1 - b.z0)], 'picture', 0.45);
    ctx.anchors.assets.push({ name: 'sculpture', position: [px, F2 + 0.92, zc], yaw: 0, scale: s });
    return [];
  }
  // planter: a travertine trough against the window wall, moss mounds and fern clumps
  const x0 = -ctx.w(F2 + BAY.planterH, zc) + 0.005;
  const x1 = BAY.planterFront;
  cbox(stone, x0, x1, F2, F2 + BAY.planterH, b.z0, b.z1, 0.02, ['y-']);
  // a recessed soil bed: moss mounds standing on the trough top
  const moss = parts.get('moss', 'moss', 'vertex');
  const fern = parts.get('ferns', 'fern', 'vertex');
  const yT = F2 + BAY.planterH;
  const n = 5;
  for (let k = 0; k < n; k++) {
    const mz = b.z0 + 0.22 + ((b.z1 - b.z0 - 0.44) * (k + 0.5)) / n + (rnd() - 0.5) * 0.08;
    const mx = x1 - 0.16 + (rnd() - 0.5) * 0.03;
    lathe(moss, mx, yT, mz, [[0.13, 0], [0.11, 0.035], [0.06, 0.06], [0, 0.065]], 10, [0.85 + rnd() * 0.15, 0.8 + rnd() * 0.6]);
    // a fern clump: 5 arching fronds
    if (k % 2 === 0 || rnd() > 0.5) {
      for (let f = 0; f < 5; f++) {
        // a fan opening toward the walk (never back into the window wall or the handrail)
        const a = -1.25 + (f / 4) * 2.5 + (rnd() - 0.5) * 0.25;
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        // lean mostly toward the walk (+x), never into the handrail line
        const lean = 0.25 + 0.25 * dx;
        const len = 0.42 + rnd() * 0.18;
        const wdt = 0.24;
        const root: V3 = [mx, yT + 0.03, mz];
        const midP: V3 = [mx + dx * lean * len * 0.5, yT + 0.03 + len * 0.62, mz + dz * lean * len * 0.5];
        const tip: V3 = [mx + dx * lean * len * 1.25, yT + 0.03 + len * 0.82, mz + dz * lean * len * 1.25];
        const sx = -dz * wdt * 0.5;
        const sz = dx * wdt * 0.5;
        const quad = (p: V3, q: V3, va: number, vb: number, wa: number, wb: number): void => {
          const pts: V3[] = [[p[0] - sx * wa, p[1], p[2] - sz * wa], [p[0] + sx * wa, p[1], p[2] + sz * wa], [q[0] + sx * wb, q[1], q[2] + sz * wb], [q[0] - sx * wb, q[1], q[2] - sz * wb]];
          const uvs: V2[] = [[0.5 - 0.5 * wa, va], [0.5 + 0.5 * wa, va], [0.5 + 0.5 * wb, vb], [0.5 - 0.5 * wb, vb]];
          fern.uvPoly(pts, uvs, [dx, 0.6, dz]);
        };
        quad(root, midP, 0.02, 0.55, 0.7, 1.0);
        quad(midP, tip, 0.55, 0.98, 1.0, 0.85);
      }
    }
  }
  ctx.anchors.assets.push({ name: 'planter', position: [(x0 + x1) / 2, F2, zc], yaw: 0, scale: 1 });
  return [{ kind: 'rect', xMin: -3, xMax: x1 + 0.4, zMin: b.z0 - 0.4, zMax: b.z1 + 0.4 }];
}
