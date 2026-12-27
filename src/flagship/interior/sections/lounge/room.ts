import { RAIL, SKIRT, planarPanels, planarRun, planarWall, type Plane } from '../../joinery';
import { cbox, tube, type Acc, type V2, type V3 } from '../../kit';
import { IX, type ShellContext } from '../../section';
import { sweepTube, turned } from '../../shapes';
import { disc, planPath, steps, stripsX, sweep, type PathPt } from './forms';
import { DOWN_RUN, LOUNGE as L, S, UP_RUN, stageZ, stepZ } from './plan';

/** The Night Lounge's fixed architecture: stage, sunken pit and steps, the feature wall with its brass sun, both stairs. */
const F = IX.floor;
const Cl = IX.ceil;

/** Half-round vertical ribs (tambour) side by side along a wall. `place(u, y, d)`: d metres off the wall. */
export function tambour(acc: Acc, u0: number, u1: number, pitch: number, place: (u: number, y: number, d: number) => V3, out: V3, along: V3, yLo: (u: number) => number, yHi: (u: number) => number, depth = 0.022): void {
  const n = Math.max(1, Math.round((u1 - u0) / pitch));
  const p = (u1 - u0) / n;
  const t = acc.tile;
  const sec: [number, number][] = [[0, 0], [0.16, 0.72], [0.5, 1], [0.84, 0.72], [1, 0]];
  const nor = (k: number): V3 => {
    const a = [-0.92, -0.62, 0, 0.62, 0.92][k]!;
    const c = Math.sqrt(1 - a * a);
    return [out[0] * c + along[0] * a, out[1] * c + along[1] * a, out[2] * c + along[2] * a];
  };
  for (let i = 0; i < n; i++) {
    const a = u0 + i * p;
    for (let k = 0; k + 1 < sec.length; k++) {
      const ua = a + sec[k]![0] * p, ub = a + sec[k + 1]![0] * p;
      const da = sec[k]![1] * depth, db = sec[k + 1]![1] * depth;
      const [y0a, y1a, y0b, y1b] = [yLo(ua), yHi(ua), yLo(ub), yHi(ub)];
      if (y1a - y0a < 0.02 || y1b - y0b < 0.02) continue;
      const na = nor(k), nb = nor(k + 1);
      acc.uvPoly(
        [place(ua, y0a, da), place(ub, y0b, db), place(ub, y1b, db), place(ua, y1a, da)],
        [[y0a / t, (ua + i * 0.31) / t], [y0b / t, (ub + i * 0.31) / t], [y1b / t, (ub + i * 0.31) / t], [y1a / t, (ua + i * 0.31) / t]],
        out,
        [na, nb, nb, na],
      );
    }
  }
}

/** A brass nosing along an edge path with a hidden light line under it (floor surface at y). */
export function litNosing(ctx: ShellContext, path: readonly PathPt[], y: number, glow = true): void {
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  sweep(brass, path, y, { pts: [[0, -0.034], [0.022, -0.034], [0.032, -0.026], [0.034, -0.012], [0.026, -0.002], [0, 0]], inside: [0.01, -0.016] });
  if (!glow) return;
  sweep(ctx.parts.get('glowLines', 'lampShade', 'vertex'), path, y, { pts: [[0.003, -0.056], [0.003, -0.036]], inside: [-1, -0.045] });
  for (let k = 0; k + 1 < path.length; k += 6) {
    const a = path[k]!, b = path[Math.min(path.length - 1, k + 6)]!;
    ctx.anchors.cove.push([[a.x + a.nx * 0.03, y - 0.06, a.z + a.nz * 0.03], [b.x + b.nx * 0.03, y - 0.06, b.z + b.nz * 0.03]]);
  }
}

/** Stage, pit floor, pit walls and the curved steps. */
export function sunkenPit(ctx: ShellContext): void {
  const wal = ctx.parts.get('walls', 'flagshipWalnut', 'lightmap');
  const stone = ctx.parts.get('stairs', 'flagshipTravertine', 'lightmap');
  const pit = ctx.parts.get('floor1-pit', 'woolNight', 'lightmap');
  const yP = L.pitY;
  const xs = steps(-2.8, 2.8, 0.2);
  // the stage floor between the shell's cut and its bowed edge; the pit floor; the terrace behind the last riser
  stripsX(ctx.parts.get('floor1', 'flagshipTravertine', 'lightmap'), xs, () => L.pit.z0, stageZ, F[0], true);
  stripsX(pit, xs, stageZ, (x) => stepZ(0, x), yP, true);
  const n = L.steps.n;
  const rise = (F[0] - yP) / n;
  const edge = (fn: (x: number) => number, side: 1 | -1): PathPt[] => planPath(xs.map((x): V2 => [x, fn(x)]), side);
  for (let k = 0; k < n; k++) {
    const y0 = yP + k * rise;
    const path = edge((x) => stepZ(k, x), 1);
    sweep(stone, path, y0, { pts: [[0, 0], [0, rise - 0.034]], inside: [-1, 0.05] });
    litNosing(ctx, path, y0 + rise);
    stripsX(k === n - 1 ? ctx.parts.get('floor1', 'flagshipTravertine', 'lightmap') : stone, xs, (x) => stepZ(k, x), k === n - 1 ? () => L.pit.z1 : (x) => stepZ(k + 1, x), y0 + rise, true);
  }
  // the stage front: tambour under a lit brass edge
  const sp = edge(stageZ, -1);
  const face = ctx.parts.get('tambour', 'flagshipWalnut', 'vertex');
  const at = (u: number): PathPt => {
    const f = ((u + 2.8) / 5.6) * (sp.length - 1);
    const k = Math.min(sp.length - 2, Math.max(0, Math.floor(f)));
    const a = sp[k]!, b = sp[k + 1]!, t = f - k;
    return { ...a, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: a.nx + (b.nx - a.nx) * t, nz: a.nz + (b.nz - a.nz) * t };
  };
  tambour(face, -2.79, 2.79, 0.062, (u, y, d) => { const q = at(u); return [q.x + q.nx * d, y, q.z + q.nz * d]; }, [0, 0, 1], [1, 0, 0], () => yP, () => F[0] - 0.034);
  litNosing(ctx, sp, F[0]);
  // pit side walls below the Deck-1 floor line
  for (const s of [-1, 1] as const) wal.poly([[s * 2.8, yP, stageZ(2.8)], [s * 2.8, yP, stepZ(n - 1, 2.8)], [s * 2.8, F[0], stepZ(n - 1, 2.8)], [s * 2.8, F[0], stageZ(2.8)]], [-s, 0, 0]);
}

/** Highest y at |x| under the leaning flank, by bisection. */
function headAt(ctx: ShellContext, x: number, z: number, cap: number): number {
  let lo = 4.1, hi = cap;
  if (ctx.w(cap, z) >= Math.abs(x) + 0.05) return cap;
  for (let k = 0; k < 24; k++) {
    const m = (lo + hi) / 2;
    if (ctx.w(m, z) >= Math.abs(x) + 0.05) lo = m;
    else hi = m;
  }
  return lo;
}

/** The forward wall behind the stage: full-height tambour and a brass sun round a glowing onyx disc, two decks up. */
export function featureWall(ctx: ShellContext): void {
  const z = L.void.z0;
  const p: Plane = { axis: 'z', at: z, dir: 1 };
  planarWall(ctx, p, -3, 3, F[0], Cl[0], F[0] + IX.datum);
  const ribs = ctx.parts.get('tambour', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const ch = ctx.parts.get('champagne', 'champagne', 'vertex');
  const zf = z + 0.03;
  // carcass edges so the ribbed panel stands off the wall as one slab
  const place = (u: number, y: number, d: number): V3 => [u, y, zf + d];
  const xg = -0.29; // the gallery's slab edge is at -0.35: the panel rises through the void beside it
  tambour(ribs, -2.74, xg, 0.068, place, [0, 0, 1], [1, 0, 0], () => F[0] + 0.12, () => Cl[0] - 0.05);
  tambour(ribs, xg, 2.74, 0.068, place, [0, 0, 1], [1, 0, 0], () => F[0] + 0.12, (u) => headAt(ctx, u, z, Cl[1] - 0.08));
  cbox(brass, -2.76, 2.76, F[0], F[0] + 0.12, z, zf + 0.018, 0.006, ['y-', 'z-']);
  cbox(brass, xg - 0.028, xg - 0.002, Cl[0] - 0.05, Cl[1] - 0.08, z, zf + 0.026, 0.005, ['z-']);
  cbox(brass, -2.74, xg - 0.03, Cl[0] - 0.05, Cl[0] - 0.02, z, zf + 0.026, 0.005, ['z-']);
  // the sun: a backlit onyx disc in a champagne ring, 36 rays of three lengths tipped with small spheres
  const [mx, my, R] = [1.12, 5.32, 0.4];
  const amber = ctx.parts.get('amberDisc', 'amberGlow', 'vertex');
  const zs = zf + 0.075;
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * 2 * Math.PI, b = ((k + 1) / 40) * 2 * Math.PI;
    const q = (r: number, t: number): V3 => [mx + r * Math.cos(t), my + r * Math.sin(t), zs + 0.045 * (1 - (r / R) ** 2)];
    const uv = (r: number, t: number): V2 => [0.5 + 0.42 * (r / R) * Math.cos(t), 0.52 + 0.42 * (r / R) * Math.sin(t)];
    const nn = (r: number, t: number): V3 => { const s = 0.22 * (r / R); return [s * Math.cos(t), s * Math.sin(t), Math.sqrt(1 - s * s)]; };
    amber.uvPoly([q(0, a), q(R * 0.55, a), q(R * 0.55, b)], [uv(0, a), uv(R * 0.55, a), uv(R * 0.55, b)], [0, 0, 1], [nn(0, a), nn(R * 0.55, a), nn(R * 0.55, b)]);
    amber.uvPoly([q(R * 0.55, a), q(R, a), q(R, b), q(R * 0.55, b)], [uv(R * 0.55, a), uv(R, a), uv(R, b), uv(R * 0.55, b)], [0, 0, 1], [nn(R * 0.55, a), nn(R, a), nn(R, b), nn(R * 0.55, b)]);
  }
  const ring = (r: number, w: number): void => {
    const pts: V3[] = Array.from({ length: 49 }, (_, k) => [mx + r * Math.cos((k / 48) * 2 * Math.PI), my + r * Math.sin((k / 48) * 2 * Math.PI), zs]);
    sweepTube(ch, pts, w, 8, [false, false], true);
  };
  ring(R + 0.012, 0.018);
  ring(R + 0.075, 0.007);
  const N = 40;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * 2 * Math.PI + 0.04;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    let len = [1.35, 0.32, 0.72, 0.32][k % 4]!;
    // stay on the panel: gallery edge, flank, ceiling
    for (; len > 0.12; len -= 0.02) {
      const x = mx + (R + 0.1 + len) * c, y = my + (R + 0.1 + len) * s;
      if (x > xg + 0.08 && y < headAt(ctx, x, z, Cl[1] - 0.1) - 0.06 && Math.abs(x) < 2.62) break;
    }
    if (len < 0.14) continue;
    const at = (r: number, dz = 0): V3 => [mx + r * c, my + r * s, zs + dz];
    sweepTube(brass, [at(R + 0.07), at(R + 0.07 + len * 0.5), at(R + 0.1 + len)], (q) => [0.0085, 0.0065, 0.0035][q]!, 6, [false, true]);
    const tip = at(R + 0.1 + len);
    turned(k % 4 === 0 ? ch : brass, tip[0], tip[1] - 0.017, tip[2], [[0, 0], [0.011, 0.004], [0.017, 0.017], [0.011, 0.03], [0, 0.034]], 10);
  }
  for (const [dx, dy] of [[-0.3, 0.3], [0.3, 0.3], [0, -0.42]] as const) tube(brass, [mx + dx, my + dy, zf + 0.018], [mx + dx, my + dy, zs + 0.004], 0.008, 6, [false, false]);
  ctx.anchors.lamps.push([mx, my, zs + 0.12]);
}

/** Walnut fascia with a light line along the void's slab edges (gallery side and landing side). */
export function voidFascia(ctx: ShellContext, xEdge: number): void {
  const wal = ctx.parts.get('fascia', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const glow = ctx.parts.get('glowLines', 'lampShade', 'vertex');
  const { z0, z1 } = L.void;
  const yb = Cl[0] - 0.06, yt = F[1] - 0.004;
  const zi = z0 + 0.06; // behind the feature wall's ribs
  cbox(wal, xEdge, xEdge + 0.03, yb, yt, zi, z1 - 0.03, 0.006, ['x-', 'z+']);
  cbox(wal, xEdge, 2.79, yb, yt, z1 - 0.03, z1, 0.006, ['z+', 'x+']);
  cbox(brass, xEdge + 0.03, xEdge + 0.036, yb + 0.03, yb + 0.042, zi, z1 - 0.036, 0.0015, ['x-', 'z+']);
  cbox(brass, xEdge + 0.03, 2.785, yb + 0.03, yb + 0.042, z1 - 0.036, z1 - 0.03, 0.0015, ['z+', 'x+']);
  // the light line tucked behind the fascia's lower lip, washing the lower ceiling
  cbox(glow, xEdge - 0.045, xEdge - 0.012, Cl[0] - 0.022, Cl[0], z0 + 0.1, z1 + 0.05, 0.004, ['y+']);
  cbox(glow, xEdge + 0.02, 2.74, Cl[0] - 0.022, Cl[0], z1 + 0.012, z1 + 0.045, 0.004, ['y+']);
  ctx.anchors.cove.push([[xEdge - 0.03, Cl[0] - 0.04, z0 + 0.2], [xEdge - 0.03, Cl[0] - 0.04, z1]], [[xEdge + 0.1, Cl[0] - 0.04, z1 + 0.03], [2.7, Cl[0] - 0.04, z1 + 0.03]]);
}

// ------------------------------------------------------------------------------------------------ the stairs
interface Flight {
  yLow: number;
  yHigh: number;
  risers: number;
  zFoot: number;
  /** Deck floor the parapet stands on, and the ceiling it dies into. */
  yFloor: number;
  yCeil: number;
}
const noseOf = (f: Flight): ((z: number) => number) => {
  const rise = (f.yHigh - f.yLow) / f.risers;
  return (z) => f.yLow + rise + ((z - f.zFoot) * rise) / S.going;
};

/** One flight: travertine treads with an oxblood runner and brass rods, a tambour parapet with a swept brass rail. */
function flight(ctx: ShellContext, f: Flight): void {
  const tread = ctx.parts.get('stairs', 'flagshipTravertine', 'lightmap');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const wool = ctx.parts.get('stairRunner', 'wool', 'lightmap');
  const ribs = ctx.parts.get('tambour', 'flagshipWalnut', 'vertex');
  const wal = ctx.parts.get('walls', 'flagshipWalnut', 'lightmap');
  const { x0, x1, going: G } = S;
  const T = L.parapet;
  const run = (f.risers - 1) * G;
  const rise = (f.yHigh - f.yLow) / f.risers;
  const nose = noseOf(f);
  const rx0 = x0 + 0.2, rx1 = x1 - 0.2; // runner
  for (let k = 1; k < f.risers; k++) {
    const z = f.zFoot + (k - 1) * G;
    const yb = f.yLow + (k - 1) * rise, yt = yb + rise;
    tread.poly([[x0, yb, z], [x1, yb, z], [x1, yt, z], [x0, yt, z]], [0, 0, -1]);
    tread.poly([[x0, yt, z], [x1, yt, z], [x1, yt, z + G], [x0, yt, z + G]], [0, 1, 0]);
    // the runner, 6 mm proud, wrapped round a soft nosing
    const h = 0.006;
    wool.poly([[rx0, yb + (k > 1 ? h : 0), z - h], [rx1, yb + (k > 1 ? h : 0), z - h], [rx1, yt - 0.01, z - h], [rx0, yt - 0.01, z - h]], [0, 0, -1]);
    wool.poly([[rx0, yt - 0.01, z - h], [rx1, yt - 0.01, z - h], [rx1, yt + h, z + 0.01], [rx0, yt + h, z + 0.01]], [0, 1, -1]);
    wool.poly([[rx0, yt + h, z + 0.01], [rx1, yt + h, z + 0.01], [rx1, yt + h, z + G - h], [rx0, yt + h, z + G - h]], [0, 1, 0]);
    // brass stair rod in the crook of each step
    tube(brass, [rx0 - 0.03, yb + 0.014, z - 0.014], [rx1 + 0.03, yb + 0.014, z - 0.014], 0.006, 6, [true, true]);
  }
  // ---- parapet on the west side: ribbed outside, plain inside, its cap following the pitch from a level newel
  const zN = f.zFoot - 0.26;
  const cap = (z: number): number => Math.min(f.yCeil, nose(Math.max(f.zFoot + 0.02, z)) + 0.9);
  const zTop = f.zFoot + ((f.yCeil - 0.9 - nose(f.zFoot)) * G) / rise; // where the cap meets the ceiling
  const zEnd = f.yCeil === Cl[0] ? L.snugEnd : f.zFoot + run;
  const xo = x0 - T;
  tambour(ribs, zN, zEnd, 0.068, (u, y, d) => [xo - d, y, u], [-1, 0, 0], [0, 0, 1], () => f.yFloor, cap, 0.02);
  const zs = [zN, ...steps(f.zFoot, zTop, 0.28), ...(zEnd > zTop + 0.01 ? [zEnd] : [])];
  const under = (z: number): number => Math.max(f.yFloor, nose(z) - 0.48);
  for (let k = 0; k + 1 < zs.length; k++) {
    const a = zs[k]!, b = zs[k + 1]!;
    if (a >= f.zFoot + run - 1e-6) break;
    const bb = Math.min(b, f.zFoot + run);
    const lo = (z: number): number => (z < f.zFoot ? f.yFloor : under(z));
    wal.uvPoly([[x0, lo(a), a], [x0, lo(bb), bb], [x0, cap(bb), bb], [x0, cap(a), a]], ([[a, lo(a)], [bb, lo(bb)], [bb, cap(bb)], [a, cap(a)]] as V2[]).map(([u, v]): V2 => [v, u]), [1, 0, 0]);
  }
  // the newel: a half-round nose at the foot of the parapet
  const nw = 8;
  for (let k = 0; k < nw; k++) {
    const p = (j: number): [number, number] => { const t = Math.PI * (j / nw); return [(xo + x0) / 2 - (T / 2 + 0) * Math.cos(t), zN - (T / 2) * Math.sin(t)]; };
    const [ax, az] = p(k), [bx, bz] = p(k + 1);
    const cx = (xo + x0) / 2;
    const n = (x: number, z: number): V3 => { const l = Math.hypot(x - cx, z - zN) || 1; return [(x - cx) / l, 0, (z - zN) / l]; };
    ribs.uvPoly([[ax, f.yFloor, az], [bx, f.yFloor, bz], [bx, cap(zN), bz], [ax, cap(zN), az]], [[0, k / 40], [0, (k + 1) / 40], [1, (k + 1) / 40], [1, k / 40]], n((ax + bx) / 2, (az + bz) / 2), [n(ax, az), n(bx, bz), n(bx, bz), n(ax, az)]);
    ribs.poly([[cx, cap(zN), zN], [ax, cap(zN), az], [bx, cap(zN), bz]], [0, 1, 0]);
  }
  // cap board and the swept rail on it
  const zc = [zN, ...steps(f.zFoot, zTop, 0.24)];
  for (let k = 0; k + 1 < zc.length; k++) {
    const a = zc[k]!, b = zc[k + 1]!;
    ribs.poly([[xo - 0.022, cap(a), a], [x0, cap(a), a], [x0, cap(b), b], [xo - 0.022, cap(b), b]], [0, 1, -0.4]);
  }
  const xr = (xo + x0) / 2;
  const rail: V3[] = [[xr, cap(zN) - 0.06, zN - 0.16], [xr, cap(zN) + 0.0, zN - 0.13], [xr, cap(zN) + 0.035, zN - 0.05], ...zc.slice(1).map((z): V3 => [xr, cap(z) + 0.038 + (z === f.zFoot ? 0.006 : 0), z])];
  const tooHigh = rail.findIndex((q) => q[1] > f.yCeil - 0.02);
  const pts = tooHigh > 0 ? rail.slice(0, tooHigh) : rail;
  sweepTube(brass, pts, 0.024, 12, [true, true]);
  // the wall-side handrail
  const railY = (z: number): number => nose(Math.min(f.zFoot + run, Math.max(f.zFoot, z))) + 0.72;
  const wr: V3[] = steps(f.zFoot - 0.2, f.zFoot + run + 0.15, 0.3).map((z) => [x1 - 0.07, railY(z), z]);
  sweepTube(brass, wr, 0.019, 10);
  for (const t of [0.12, 0.5, 0.88]) {
    const z = f.zFoot + run * t;
    tube(brass, [x1, railY(z) - 0.05, z], [x1 - 0.07, railY(z) - 0.05, z], 0.007, 6, [false, true]);
    tube(brass, [x1 - 0.07, railY(z) - 0.05, z], [x1 - 0.07, railY(z) - 0.012, z], 0.007, 6, [false, false]);
  }
}

/** Both flights, stacked, with the walls round them. */
export function stairs(ctx: ShellContext): void {
  const trim = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const down: Flight = { yLow: F[0], yHigh: F[1], risers: S.downRisers, zFoot: S.foot, yFloor: F[0], yCeil: Cl[0] };
  const up: Flight = { yLow: F[1], yHigh: L.dome.y, risers: S.upRisers, zFoot: S.foot, yFloor: F[1], yCeil: Cl[1] };
  flight(ctx, down);
  flight(ctx, up);
  // the raking soffit of the upper flight, over the head of the stair down
  const sof = ctx.parts.get('stairSoffit', 'flagshipPlaster', 'lightmap');
  const zE = S.foot + UP_RUN;
  const yE = noseOf(up)(zE) - 0.4817;
  sof.poly([[S.x0, Cl[0], S.foot], [S.x1, Cl[0], S.foot], [S.x1, yE, zE], [S.x0, yE, zE]], [0, -1, -0.6]);
  // walls: the east side of both flights, the end of the landing, the closed corner east of the stairs
  const east: Plane = { axis: 'x', at: S.x1, dir: -1 };
  planarWall(ctx, east, S.foot, S.foot + DOWN_RUN, F[0], Cl[0], F[0] + IX.datum);
  planarWall(ctx, east, S.foot, L.landingEnd, F[1], Cl[1], F[1] + IX.datum);
  planarRun(trim, east, SKIRT, F[1], S.foot + DOWN_RUN, L.landingEnd, true, false, true);
  const end: Plane = { axis: 'z', at: L.landingEnd, dir: -1 };
  planarWall(ctx, end, -0.33, S.x1, F[1], Cl[1], F[1] + IX.datum);
  planarRun(trim, end, SKIRT, F[1], -0.33, S.x1 - 0.024, false, false, true);
  planarRun(brass, end, RAIL, F[1] + IX.datum, -0.33, S.x1 - 0.002, true, false, false);
  planarPanels(ctx, end, -0.31, S.x1 - 0.03, F[1] + 0.2, F[1] + IX.datum - 0.1);
  const back: Plane = { axis: 'z', at: S.foot, dir: -1 };
  for (const d of [0, 1] as const) {
    planarWall(ctx, back, S.x1, 3, F[d], Cl[d], F[d] + IX.datum);
    planarRun(trim, back, SKIRT, F[d], S.x1, 2.77, true, false, true);
    planarRun(brass, back, RAIL, F[d] + IX.datum, S.x1, 2.78, true, false, false);
    planarPanels(ctx, back, S.x1 + 0.02, 2.77, F[d] + 0.2, F[d] + IX.datum - 0.1);
  }
  ctx.anchors.lamps.push([0.65, Cl[1] - 0.3, L.landingEnd - 0.7]);
}

/** The snug's end wall beside the stair. */
export function snugWall(ctx: ShellContext): void {
  const p: Plane = { axis: 'z', at: L.snugEnd, dir: -1 };
  planarWall(ctx, p, -3, S.x0 - L.parapet, F[0], Cl[0], F[0] + IX.datum);
  planarRun(ctx.parts.get('brass', 'brass', 'vertex'), p, RAIL, F[0] + IX.datum, -2.77, S.x0 - L.parapet - 0.03, false, true, false);
}

/** A dropped plaster disc with light spilling round its rim: the ceiling over each table. */
export function halo(ctx: ShellContext, x: number, z: number, r: number, yCeil: number = Cl[0]): void {
  const pla = ctx.parts.get('halos', 'flagshipPlaster', 'vertex');
  const glow = ctx.parts.get('glowLines', 'lampShade', 'vertex');
  const ch = ctx.parts.get('champagne', 'champagne', 'vertex');
  turned(pla, x, yCeil - 0.085, z, [[0, 0], [r * 0.5, 0], [r - 0.03, 0.004], [r - 0.006, 0.016]], 48);
  turned(ch, x, yCeil - 0.069, z, [[r - 0.006, 0], [r, 0.004], [r, 0.014], [r - 0.012, 0.018]], 48);
  turned(glow, x, yCeil - 0.05, z, [[r - 0.07, 0], [r - 0.07, 0.05]], 48);
  disc(pla, x, yCeil - 0.051, z, r - 0.07, r - 0.012, true, 48);
  ctx.anchors.cove.push([[x - r * 0.7, yCeil - 0.03, z], [x + r * 0.7, yCeil - 0.03, z]]);
}
