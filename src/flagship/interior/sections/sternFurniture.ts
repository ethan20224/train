import * as THREE from 'three';
import { IX, type ShellContext } from '../section';
import { DOWN, UP, cbox, tube, vadd, vnorm, vscale, type Acc, type V2, type V3 } from '../kit';
import { BOOK_CELLS, type InteriorMatName } from '../materials';
import { planePoint, type Plane } from '../joinery';
import { LocalAcc, softBox, surface, sweepTube, turned } from '../shapes';
import { vapourFire } from './sternFire';

/**
 * The Stern drawing room's furniture: channelled lounge chairs, a kidney-shaped writing desk laid with a letter begun,
 * the fluted travertine hearth, bookcases, a library ladder, reading lamps, a cloud of blown-glass drops and the brass
 * telescope on the terrace. Pieces are drawn in their own axes (x left-right, y up from the floor, z toward the front)
 * and placed by position and yaw; loose furniture bakes per vertex.
 */
export interface Place { at: V3; yaw?: number }
const loc = (ctx: ShellContext, part: string, mat: InteriorMatName, p: Place, tilt = 0): LocalAcc => new LocalAcc(ctx.parts.get(part, mat, 'vertex'), p.at, p.yaw ?? 0, tilt);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
const spow = (v: number, e: number): number => Math.sign(v) * Math.abs(v) ** e;
let seed = 1;
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A tapered walnut leg on a brass ferrule. */
function leg(wood: Acc, brass: Acc, top: V3, foot: V3, r0: number, r1: number): void {
  const at = (t: number): V3 => [lerp(top[0], foot[0], t), lerp(top[1], foot[1], t), lerp(top[2], foot[2], t)];
  sweepTube(wood, [at(0), at(0.4), at(0.8)], (k) => lerp(r0, r1, [0, 0.4, 0.8][k]!), 10, [false, false]);
  sweepTube(brass, [at(0.8), at(1)], (k) => lerp(r0, r1, [0.8, 1][k]!) + 0.0015, 10, [true, false]);
}

// ------------------------------------------------------------------------------------------------ chairs
interface ChairSpec { w: number; arm: number; top: number; wall: number; seat: number; channels: number }
/** An upholstered shell: one padded sheet that wraps from arm to arm, rising to a high winged back, channelled inside. */
function shell(acc: Acc, s: ChairSpec): void {
  const R = s.w; // plan radius of the back's centre line
  const straight = 0.36;
  const total = 2 * straight + Math.PI * R;
  const plan = (l: number): { x: number; z: number; nx: number; nz: number } => {
    if (l < straight) return { x: -R, z: straight - l, nx: -1, nz: 0 };
    if (l > total - straight) return { x: R, z: l - (total - straight), nx: 1, nz: 0 };
    const a = Math.PI + (l - straight) / R; // from -x round behind (-z) to +x
    return { x: R * Math.cos(a), z: R * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) };
  };
  const nu = s.channels * 4;
  const nv = 26;
  const T = acc.tile;
  surface(acc, (u, v) => {
    // ends rounded off in plan
    const w = u * 2 - 1;
    const l = total * (0.5 + 0.5 * Math.sin((w * Math.PI) / 2) * 0.985 + 0.5 * 0.015 * w);
    const near = Math.min(l, total - l);
    const k = near >= 0.13 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - near / 0.13) ** 2));
    const q = plan(l);
    const back = smooth(1 - Math.abs(l / total - 0.5) / 0.36); // 1 at the spine, 0 at the arms
    const wing = smooth(1 - Math.abs(l / total - 0.5) / 0.27);
    const top = lerp(s.arm, s.top, wing) - 0.05 * (1 - k);
    const bot = 0.17;
    const th = v * Math.PI * 2;
    const y = (top + bot) / 2 + spow(Math.sin(th), 0.7) * ((top - bot) / 2) * (0.5 + 0.5 * k);
    const h = (y - 0.3) / (s.top - 0.3);
    const c = spow(Math.cos(th), 0.62);
    // channels pinch the inner face between vertical seams
    const pinch = c < 0 ? 0.016 * (1 - Math.abs(Math.sin((l / total) * Math.PI * s.channels)) ** 0.45) * smooth((y - 0.3) / 0.1) * smooth((top - y) / 0.07) : 0;
    const o = c * (s.wall / 2) * k + pinch + 0.11 * back * Math.max(0, h) * Math.max(0, h) + 0.05 * Math.max(0, h) * back;
    return [q.x + q.nx * o, y, q.z + q.nz * o];
  }, nu, nv, { uv: (u, v) => [(u * total) / T, (v * 1.8) / T] });
}

/** A deep lounge chair: the channelled shell, a feather seat and a small bolster, on splayed walnut legs. */
export function lounge(ctx: ShellContext, p: Place, cover: 'leather' | 'boucle'): void {
  const mat: InteriorMatName = cover === 'leather' ? 'leather' : 'flagshipBoucle';
  const part = cover === 'leather' ? 'furnLeather' : 'furnBoucle';
  const hide = loc(ctx, part, mat, p);
  const wood = loc(ctx, 'furnWood', 'flagshipWalnut', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const s: ChairSpec = { w: 0.355, arm: 0.6, top: 1.06, wall: 0.13, seat: 0.42, channels: 17 };
  shell(hide, s);
  // seat: a deck and a crowned cushion with a hollow where someone sat
  softBox(hide, [0, 0.235, 0.045], [0.6, 0.12, 0.66], 0.035, { seg: 3, round: 2, omit: ['y+'] });
  softBox(hide, [0, 0.365, 0.075], [0.575, 0.17, 0.66], 0.06, { crown: [0, 0.028, 0.012], seg: 6, round: 3, wobble: 0.004 });
  // a bolster at the small of the back
  const pillow = new LocalAcc(ctx.parts.get(cover === 'leather' ? 'furnBoucle' : 'furnLeather', cover === 'leather' ? 'flagshipBoucle' : 'leather', 'vertex'), vadd(p.at, hide.dir([0.015, 0.565, -0.15])), (p.yaw ?? 0) + 0.06, -0.3);
  softBox(pillow, [0, 0, 0], [0.44, 0.27, 0.1], 0.047, { crown: [0, 0, 0.035], seg: 5, round: 3, wobble: 0.003 });
  for (const [x, z] of [[-0.27, 0.3], [0.27, 0.3], [-0.22, -0.22], [0.22, -0.22]] as const) leg(wood, brass, [x, 0.2, z], [x * 1.16, 0, z * 1.16], 0.021, 0.012);
}

/** The desk's companion: the same shell, low and light. */
export function deskChair(ctx: ShellContext, p: Place): void {
  const hide = loc(ctx, 'furnLeather', 'leather', p);
  const wood = loc(ctx, 'furnWood', 'flagshipWalnut', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const q: Place = { at: vadd(p.at, [0, 0.12, 0]), yaw: p.yaw };
  shell(loc(ctx, 'furnLeather', 'leather', q), { w: 0.25, arm: 0.52, top: 0.72, wall: 0.075, seat: 0.4, channels: 13 });
  softBox(hide, [0, 0.41, 0.05], [0.43, 0.12, 0.5], 0.05, { crown: [0, 0.02, 0.006], seg: 5, round: 3 });
  for (const [x, z] of [[-0.19, 0.24], [0.19, 0.24], [-0.16, -0.17], [0.16, -0.17]] as const) leg(wood, brass, [x, 0.36, z], [x * 1.22, 0, z * 1.22], 0.017, 0.01);
}

// ------------------------------------------------------------------------------------------------ small things
/** A tumbler with two fingers of whisky. */
function tumbler(ctx: ShellContext, p: Place): void {
  const [x, y, z] = p.at;
  const glass = ctx.parts.get('glassware', 'glassInterior', 'vertex');
  turned(glass, x, y, z, [[0, 0.001], [0.033, 0.001], [0.037, 0.008], [0.04, 0.09]], 18);
  turned(ctx.parts.get('furnLeather', 'leather', 'vertex'), x, y + 0.012, z, [[0, 0], [0.034, 0], [0.0365, 0.03], [0, 0.0305]], 16);
}

/** An open book lying on its spine: two fanned page blocks over a cloth board, a ribbon down the gutter. */
export function openBook(ctx: ShellContext, p: Place, k = 1): void {
  const pages = loc(ctx, 'books', 'books', p);
  const board = loc(ctx, 'furnLeather', 'leather', p);
  const W = 0.15 * k;
  const D = 0.215 * k;
  cbox(board, -W - 0.006, W + 0.006, 0, 0.004, -D / 2 - 0.005, D / 2 + 0.005, 0.0012, ['y-']);
  const uv = (a: number, b: number): V2 => [(BOOK_CELLS % 8) / 8 + 0.01 + 0.105 * a, 1 - (Math.floor(BOOK_CELLS / 8) + 0.95 - 0.9 * b) / 4];
  for (const s of [-1, 1]) {
    const n = 7;
    const y = (t: number): number => 0.005 + 0.021 * k * Math.sin(Math.PI * Math.min(1, 0.13 + t * 0.72)) * (1 - t * 0.55);
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n];
      const nn = (t: number): V3 => vnorm([-s * (y(t + 0.02) - y(t - 0.02)) / (0.04 * W), 1, 0]);
      pages.uvPoly([[s * a * W, y(a), -D / 2], [s * b * W, y(b), -D / 2], [s * b * W, y(b), D / 2], [s * a * W, y(a), D / 2]], [uv(0.2, 0), uv(0.2, 0.1), uv(0.24, 0.1), uv(0.24, 0)], UP, [nn(a), nn(b), nn(b), nn(a)]);
      for (const e of [-1, 1]) pages.uvPoly([[s * a * W, 0.004, (e * D) / 2], [s * b * W, 0.004, (e * D) / 2], [s * b * W, y(b), (e * D) / 2], [s * a * W, y(a), (e * D) / 2]], [uv(a, 0), uv(b, 0), uv(b, 0.1), uv(a, 0.1)], [0, 0, e]);
      // lines of print
    }
    pages.uvPoly([[s * W, 0.004, -D / 2], [s * W, 0.004, D / 2], [s * W, y(1), D / 2], [s * W, y(1), -D / 2]], [uv(0, 0), uv(1, 0), uv(1, 0.1), uv(0, 0.1)], [s, 0, 0]);
    const ink = loc(ctx, 'ink', 'shadowGap', p);
    for (let r = 0; r < 13; r++) {
      const z = -D * 0.38 + (r / 12) * D * 0.76;
      const e = r === 12 ? 0.55 : 0.86;
      for (let i = 0; i < 3; i++) {
        const [a, b] = [0.14 + ((e - 0.14) * i) / 3, 0.14 + ((e - 0.14) * (i + 1)) / 3];
        ink.poly([[s * a * W, y(a) + 0.0011, z], [s * b * W, y(b) + 0.0011, z], [s * b * W, y(b) + 0.0011, z + 0.0028 * k], [s * a * W, y(a) + 0.0011, z + 0.0028 * k]], UP);
      }
    }
  }
}

/** A round walnut pedestal table with a brass edge, set with a book left open or a drink. */
export function sideTable(ctx: ShellContext, p: Place, on: 'book' | 'glass'): void {
  const [x, y, z] = p.at;
  const wood = ctx.parts.get('furnWood', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  turned(wood, x, y, z, [[0, 0.485], [0.2, 0.485], [0.216, 0.496], [0.216, 0.508], [0, 0.508]], 36);
  turned(brass, x, y, z, [[0.2162, 0.495], [0.2195, 0.497], [0.2195, 0.507], [0.2162, 0.509]], 36);
  turned(brass, x, y, z, [[0.13, 0], [0.13, 0.006], [0.05, 0.02], [0.016, 0.07], [0.012, 0.25], [0.016, 0.44], [0.055, 0.485]], 24);
  if (on === 'book') {
    openBook(ctx, { at: [x - 0.035, y + 0.508, z - 0.03], yaw: 0.35 }, 0.8);
    tumbler(ctx, { at: [x + 0.13, y + 0.508, z + 0.08] });
  } else tumbler(ctx, { at: [x + 0.03, y + 0.508, z] });
}

/** A brass reading lamp: weighted foot, slim stem, a tapered linen shade between two brass rings. */
export function floorLamp(ctx: ShellContext, p: Place, h = 1.5): void {
  const [x, y, z] = p.at;
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  turned(brass, x, y, z, [[0.14, 0], [0.14, 0.012], [0.05, 0.026], [0.011, 0.05], [0.0095, h - 0.3]], 28);
  shade(ctx, [x, y + h - 0.3, z], 0.19, 0.12, 0.27);
  ctx.anchors.lamps.push([x, y + h - 0.18, z]);
}
function shade(ctx: ShellContext, at: V3, r0: number, r1: number, h: number): void {
  const lin = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  turned(lin, at[0], at[1], at[2], [[r0, 0], [lerp(r0, r1, 0.5) - 0.004, h / 2], [r1, h]], 28);
  turned(brass, at[0], at[1], at[2], [[r0 + 0.0005, -0.004], [r0 + 0.0035, -0.002], [r0 + 0.002, 0.008]], 28);
  turned(brass, at[0], at[1], at[2], [[r1 + 0.001, h - 0.007], [r1 + 0.003, h - 0.003], [r1 + 0.0005, h + 0.002]], 28);
}

// ------------------------------------------------------------------------------------------------ rug
/** A racetrack rug of deep green wool along z, centred on `cx`: `rugCanvas` runs from its edge to its spine. */
export function rug(ctx: ShellContext, cx: number, z0: number, z1: number, half: number, y: number): void {
  const acc = ctx.parts.get('sternRug', 'sternRug', 'vertex');
  const H = 0.014;
  const n = 22;
  const edge: { p: V2; n: V2 }[] = [];
  for (const [zc, a0] of [[z1 - half, 0], [z0 + half, Math.PI]] as const) {
    for (let k = 0; k <= n; k++) {
      const a = a0 + (k / n) * Math.PI;
      edge.push({ p: [cx + half * Math.cos(a), zc + half * Math.sin(a)], n: [Math.cos(a), Math.sin(a)] });
    }
  }
  const spine = (q: V2): V2 => [cx, Math.min(z1 - half, Math.max(z0 + half, q[1]))];
  const rings = [0, 0.035, 0.1, 0.2, 0.32, 0.46, 0.62, 0.8, 1];
  let run = 0;
  for (let k = 0; k < edge.length; k++) {
    const [a, b] = [edge[k]!, edge[(k + 1) % edge.length]!];
    const len = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
    if (len < 1e-6) continue;
    const [sa, sb] = [spine(a.p), spine(b.p)];
    const pt = (q: V2, s: V2, f: number): V3 => [q[0] + (s[0] - q[0]) * f, y + H * (f < 0.01 ? 0.55 : 1), q[1] + (s[1] - q[1]) * f];
    const steps = Math.max(1, Math.ceil(len / 0.6));
    for (let q = 0; q < steps; q++) {
      const mix = (u: V2, v: V2, f: number): V2 => [lerp(u[0], v[0], f), lerp(u[1], v[1], f)];
      const [ea, eb] = [mix(a.p, b.p, q / steps), mix(a.p, b.p, (q + 1) / steps)];
      const [ca, cb] = [mix(sa, sb, q / steps), mix(sa, sb, (q + 1) / steps)];
      const [ua, ub] = [(run + (len * q) / steps) / 2, (run + (len * (q + 1)) / steps) / 2];
      for (let r = 0; r + 1 < rings.length; r++) {
        const [f0, f1] = [rings[r]!, rings[r + 1]!];
        const P: V3[] = [pt(ea, ca, f0), pt(eb, cb, f0), pt(eb, cb, f1), pt(ea, ca, f1)];
        const U: V2[] = [[ua, f0], [ub, f0], [ub, f1], [ua, f1]];
        if (Math.hypot(P[2]![0] - P[3]![0], P[2]![2] - P[3]![2]) < 1e-6) acc.uvPoly(P.slice(0, 3), U.slice(0, 3), UP);
        else acc.uvPoly(P, U, UP);
      }
      const lo = (e: V2): V3 => [e[0], y, e[1]];
      acc.uvPoly([lo(ea), lo(eb), pt(eb, cb, 0), pt(ea, ca, 0)], [[ua, 0], [ub, 0], [ub, 0.02], [ua, 0.02]], [a.n[0] + b.n[0], 0, a.n[1] + b.n[1]]);
    }
    run += len;
  }
}

// ------------------------------------------------------------------------------------------------ hearth
/** Racetrack along x: `half` = half length overall, `r` = end radius (half width). */
export const HEARTH = { half: 1.02, r: 0.42, h: 0.43, bed: { half: 0.86, r: 0.24 } } as const;

/** The hearth: a fluted drum of honed travertine, a bronze trough of river stones, and the vapour fire over them. */
export function hearth(ctx: ShellContext, at: V3): THREE.Object3D[] {
  const stone = ctx.parts.get('hearthStone', 'flagshipTravertine', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const pebble = ctx.parts.get('riverStones', 'riverStone', 'vertex');
  const [x0, y0, z0] = at;
  const T = stone.tile;
  const { half, r, h, bed } = HEARTH;
  /** Point on the racetrack grown by d, at run fraction u (0..1), with its outward normal. */
  const track = (u: number, hl: number, rr: number): { x: number; z: number; nx: number; nz: number } => {
    const s = hl - rr; // half of the straight
    const P = 4 * s + 2 * Math.PI * rr;
    let l = (((u % 1) + 1) % 1) * P;
    if (l < 2 * s) return { x: -s + l, z: rr, nx: 0, nz: 1 };
    l -= 2 * s;
    if (l < Math.PI * rr) {
      const a = Math.PI / 2 - l / rr;
      return { x: s + rr * Math.cos(a), z: rr * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) };
    }
    l -= Math.PI * rr;
    if (l < 2 * s) return { x: s - l, z: -rr, nx: 0, nz: -1 };
    l -= 2 * s;
    const a = -Math.PI / 2 - l / rr;
    return { x: -s + rr * Math.cos(a), z: rr * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) };
  };
  const per = 4 * (half - r) + 2 * Math.PI * r;
  const flutes = 62;
  const FL = 0.017;
  // the drum, in shallow scallops, on a recessed bronze toe, under a plain rounded rim
  const yA = 0.045;
  const yB = h - 0.075;
  surface(stone, (u, v) => {
    const q = track(u, half, r);
    const y = lerp(yA, yB, v);
    const fade = Math.min(smooth((y - yA) / 0.03), smooth((yB - y) / 0.03));
    const d = -0.012 - FL * fade * Math.abs(Math.sin(u * Math.PI * flutes)) ** 0.8;
    return [x0 + q.x + q.nx * d, y0 + y, z0 + q.z + q.nz * d];
  }, 0, 0, {
    us: Array.from({ length: flutes * 4 + 1 }, (_, k) => k / (flutes * 4)), vs: [0, 0.06, 0.12, 0.5, 0.88, 0.94, 1],
    uv: (u, v) => [(u * per) / T, lerp(yA, yB, v) / T], out: (p) => [p[0] - x0, 0, (p[2] - z0) * 3],
  });
  /** A ring swept round the track: profile (offset from the outer track, height); `inner` measures from the bed. */
  const sweep = (acc: Acc, prof: { d: number; y: number; bed?: boolean }[], n: number, out: (u: number, v: number) => V3): void => {
    let run = 0;
    const lens = prof.map((q, k) => {
      if (k) {
        const o = prof[k - 1]!;
        run += Math.hypot(q.d - o.d + (q.bed !== o.bed ? half - bed.half : 0), q.y - o.y);
      }
      return run;
    });
    surface(acc, (u, v) => {
      const q = prof[Math.round(v)]!;
      const e = q.bed ? track(u, bed.half, bed.r) : track(u, half, r);
      return [x0 + e.x + e.nx * q.d, y0 + q.y, z0 + e.z + e.nz * q.d];
    }, 0, 0, { us: Array.from({ length: n + 1 }, (_, k) => k / n), vs: prof.map((_, k) => k), uv: (u, v) => [(u * per) / T, lens[Math.round(v)]! / T], normal: out });
  };
  const flat = (k: V3) => (): V3 => k;
  const radial = (up: number) => (u: number): V3 => {
    const q = track(u, half, r);
    return vnorm([q.nx, up, q.nz]);
  };
  const N = 96;
  sweep(bronze, [{ d: -0.05, y: 0 }, { d: -0.05, y: yA }], N, radial(0));
  sweep(stone, [{ d: -0.05, y: yA }, { d: -0.012, y: yA }], N, flat(DOWN));
  sweep(stone, [{ d: -0.012, y: yB }, { d: 0, y: yB }], N, flat(DOWN));
  sweep(stone, [{ d: 0, y: yB }, { d: 0, y: h - 0.022 }], N, radial(0));
  const nose = 4;
  sweep(stone, Array.from({ length: nose + 1 }, (_, k) => ({ d: -0.022 + 0.022 * Math.cos((k / nose) * (Math.PI / 2)), y: h - 0.022 + 0.022 * Math.sin((k / nose) * (Math.PI / 2)) })), N, (u, v) => {
    const a = (v / nose) * (Math.PI / 2);
    const q = track(u, half, r);
    return [q.nx * Math.cos(a), Math.sin(a), q.nz * Math.cos(a)];
  });
  sweep(stone, [{ d: -0.022, y: h }, { d: 0.012, y: h, bed: true }], N, flat(UP));
  // bronze trough: a slim lip and a wall down to the bed
  sweep(bronze, [{ d: 0.012, y: h + 0.004, bed: true }, { d: 0, y: h + 0.004, bed: true }], N, flat(UP));
  sweep(bronze, [{ d: 0.012, y: h, bed: true }, { d: 0.012, y: h + 0.004, bed: true }], N, radial(0));
  sweep(bronze, [{ d: 0, y: h + 0.004, bed: true }, { d: 0, y: h - 0.09, bed: true }], N, (u) => vscale(radial(0)(u), -1));
  // river stones, packed in two layers
  seed = 91;
  const yBed = h - 0.055;
  const put: { x: number; z: number; r: number; y: number }[] = [];
  for (const [layer, tries, r0, r1] of [[0, 900, 0.036, 0.055], [1, 420, 0.026, 0.042]] as const) {
    for (let k = 0; k < tries; k++) {
      const rad = lerp(r0, r1, rnd());
      const x = (rnd() * 2 - 1) * (bed.half - rad);
      const z = (rnd() * 2 - 1) * (bed.r - rad);
      const ex = Math.max(0, Math.abs(x) - (bed.half - bed.r));
      if (Math.hypot(ex, z) > bed.r - rad * 1.05) continue;
      if (put.some((q) => q.y === layer && Math.hypot(q.x - x, q.z - z) < (q.r + rad) * (layer ? 1.35 : 0.86))) continue;
      put.push({ x, z, r: rad, y: layer });
    }
  }
  for (const q of put) {
    const yaw = rnd() * 3.1;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const ax = q.r * (1.05 + rnd() * 0.2);
    const az = q.r * (0.75 + rnd() * 0.15);
    const ay = q.r * (0.5 + rnd() * 0.14);
    const cy = yBed + (q.y ? 0.034 : -0.004) + rnd() * 0.008;
    const u0 = rnd() * 9;
    surface(pebble, (u, v) => {
      const a = u * Math.PI * 2;
      const b = (v - 0.5) * Math.PI;
      const px = ax * Math.cos(a) * Math.cos(b);
      const pz = az * Math.sin(a) * Math.cos(b);
      return [x0 + q.x + px * c + pz * s, y0 + cy + ay * Math.sin(b), z0 + q.z - px * s + pz * c];
    }, 9, 6, { uv: (u, v) => [u0 + u * 0.3, u0 + v * 0.14] });
  }
  ctx.anchors.lamps.push([x0, y0 + h + 0.2, z0]);
  return vapourFire([x0, y0 + yBed + 0.01, z0], bed.half - bed.r, bed.r - 0.05, { half: half - r, r, yTop: y0 + h, yFloor: y0 });
}

// ------------------------------------------------------------------------------------------------ books
const cellUV = (cell: number, u: number, v: number): V2 => [((cell % 8) + 0.04 + 0.92 * u) / 8, 1 - (Math.floor(cell / 8) + 0.98 - 0.96 * v) / 4];

/** One upright book: rounded spine toward +z, boards and page block. `lean` tips its head toward +x (m). */
function book(acc: Acc, x: number, y: number, zF: number, w: number, h: number, d: number, cell: number, lean: number): void {
  const X = (q: number, v: number): number => x + q + (lean * v) / h;
  const zB = zF - d;
  const uv = (u: number, v: number): V2 => cellUV(cell, u, v);
  // spine in two facets, normals fanned so it reads round
  const zm = zF + Math.min(0.006, w * 0.18);
  const nl = vnorm([-0.75, 0, 1]);
  const nr = vnorm([0.75, 0, 1]);
  const nm: V3 = [0, 0, 1];
  acc.uvPoly([[X(0, 0), y, zF], [X(w / 2, 0), y, zm], [X(w / 2, h), y + h, zm], [X(0, h), y + h, zF]], [uv(0, 0), uv(0.5, 0), uv(0.5, 1), uv(0, 1)], nm, [nl, nm, nm, nl]);
  acc.uvPoly([[X(w / 2, 0), y, zm], [X(w, 0), y, zF], [X(w, h), y + h, zF], [X(w / 2, h), y + h, zm]], [uv(0.5, 0), uv(1, 0), uv(1, 1), uv(0.5, 1)], nm, [nm, nr, nr, nm]);
  for (const [q, s] of [[0, -1], [w, 1]] as const) acc.uvPoly([[X(q, 0), y, zB], [X(q, 0), y, zF], [X(q, h), y + h, zF], [X(q, h), y + h, zB]], [uv(0.1, 0.45), uv(0.3, 0.45), uv(0.3, 0.6), uv(0.1, 0.6)], [s, 0, 0]);
  const t = Math.min(0.003, w * 0.15);
  acc.uvPoly([[X(0, h), y + h, zB], [X(w, h), y + h, zB], [X(w, h), y + h, zF], [X(0, h), y + h, zF]], [uv(0.1, 0.5), uv(0.9, 0.5), uv(0.9, 0.55), uv(0.1, 0.55)], UP);
  const pg = (u: number, v: number): V2 => cellUV(BOOK_CELLS, u, v);
  acc.uvPoly([[X(t, h), y + h + 0.0012, zB], [X(w - t, h), y + h + 0.0012, zB], [X(w - t, h), y + h + 0.0012, zF - 0.004], [X(t, h), y + h + 0.0012, zF - 0.004]], [pg(0, 0), pg(1, 0), pg(1, 1), pg(0, 1)], UP);
}

/**
 * A walnut bookcase standing against a wall at zBack, facing +z: bays between fluted-edge uprights, shelves of uneven
 * rows of books with gaps, leaning runs, flat stacks and the odd bronze; a picture light of brass along the cornice.
 */
export function bookcase(ctx: ShellContext, x0: number, x1: number, y0: number, h: number, zBack: number, depth: number, bays: number, s0: number): void {
  const wood = ctx.parts.get('bookcase', 'flagshipWalnut', 'lightmap');
  const books = ctx.parts.get('books', 'books', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const bronze = ctx.parts.get('bronze', 'bronze', 'vertex');
  const glow = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const zF = zBack + depth;
  const up = 0.036;
  const sh = 0.026;
  const base = 0.16;
  const top = h - 0.1;
  seed = 1 + s0 * 7717;
  wood.vertical = true;
  // back panel, end panels, uprights
  wood.poly([[x0, y0 + base, zBack + 0.012], [x1, y0 + base, zBack + 0.012], [x1, y0 + top, zBack + 0.012], [x0, y0 + top, zBack + 0.012]], [0, 0, 1]);
  const bw = (x1 - x0 - up) / bays;
  for (let b = 0; b <= bays; b++) {
    const x = x0 + b * bw;
    const omit = ['z-', 'y-', 'y+'] as const;
    cbox(wood, x, x + up, y0 + base, y0 + top, zBack + 0.012, zF, 0.004, [...omit]);
    tube(brass, [x + up / 2, y0 + base, zF + 0.001], [x + up / 2, y0 + top, zF + 0.001], 0.0035, 6, [false, false]);
  }
  wood.vertical = false;
  // plinth and cornice
  cbox(wood, x0, x1, y0, y0 + base, zBack, zF + 0.012, 0.005, ['z-', 'y-']);
  cbox(wood, x0, x1, y0 + top, y0 + h, zBack, zF + 0.026, 0.008, ['z-']);
  cbox(glow, x0 + 0.05, x1 - 0.05, y0 + top - 0.007, y0 + top, zF - 0.05, zF - 0.03, 0.002, ['y+']);
  ctx.anchors.cove.push([[x0 + 0.05, y0 + top - 0.02, zF - 0.04], [x1 - 0.05, y0 + top - 0.02, zF - 0.04]]);
  const rows = Math.round((top - base) / 0.345);
  const pitch = (top - base) / rows;
  for (let b = 0; b < bays; b++) {
    const xa = x0 + b * bw + up;
    const xb = x0 + (b + 1) * bw;
    for (let r = 0; r < rows; r++) {
      const y = y0 + base + r * pitch;
      if (r > 0) cbox(wood, xa, xb, y - sh, y, zBack + 0.012, zF - 0.012, 0.003, ['z-', 'x-', 'x+']);
      const clear = pitch - sh - 0.02;
      let x = xa + 0.004;
      const kind = rnd();
      const stopAt = xb - 0.004 - (kind > 0.55 ? 0.16 + rnd() * 0.14 : 0);
      let run = 0;
      let tone = Math.floor(rnd() * BOOK_CELLS);
      let hh = clear * (0.72 + rnd() * 0.2);
      while (x < stopAt - 0.045) {
        // sets of like volumes, then a change
        if (run <= 0) {
          run = 1 + Math.floor(rnd() * rnd() * 9);
          tone = Math.floor(rnd() * BOOK_CELLS);
          hh = clear * (0.68 + rnd() * 0.28);
        }
        run--;
        const w = 0.02 + rnd() * 0.026;
        const hv = Math.min(clear, hh * (0.985 + rnd() * 0.03));
        book(books, x, y, zF - 0.03 - rnd() * 0.022, w, hv, Math.min(depth - 0.075, 0.17 + rnd() * 0.05), tone, 0);
        x += w + 0.0016;
      }
      const room = xb - 0.004 - x;
      if (kind > 0.55 && room > 0.1) {
        if (kind > 0.82 && room > 0.15) {
          // a small bronze on its own
          const cx = x + room / 2;
          turned(bronze, cx, y, zF - 0.12, [[0.034, 0], [0.036, 0.012], [0.012, 0.03], [0.02, 0.075], [0.034, 0.115], [0.026, 0.155], [0.008, 0.175], [0, 0.178]], 18);
        } else {
          // the last volume leans on its neighbours, or a flat stack
          let yy = y;
          const n = 2 + Math.floor(rnd() * 3);
          for (let k = 0; k < n; k++) {
            const t = 0.022 + rnd() * 0.018;
            const wd = Math.min(room - 0.012, 0.15 + rnd() * 0.06);
            const cell = Math.floor(rnd() * BOOK_CELLS);
            const uv = (u: number, v: number): V2 => cellUV(cell, v, u); // the spine lies on its side
            const z = zF - 0.045 - rnd() * 0.02;
            books.uvPoly([[x + 0.006, yy, z], [x + 0.006 + wd, yy, z], [x + 0.006 + wd, yy + t, z], [x + 0.006, yy + t, z]], [uv(0, 0), uv(1, 0), uv(1, 1), uv(0, 1)], [0, 0, 1]);
            for (const [xx, d] of [[x + 0.006, -1], [x + 0.006 + wd, 1]] as const) books.uvPoly([[xx, yy, z - 0.16], [xx, yy, z], [xx, yy + t, z], [xx, yy + t, z - 0.16]], [cellUV(BOOK_CELLS, 0, 0), cellUV(BOOK_CELLS, 0, 1), cellUV(BOOK_CELLS, 0.4, 1), cellUV(BOOK_CELLS, 0.4, 0)], [d, 0, 0]);
            books.uvPoly([[x + 0.006, yy + t, z - 0.16], [x + 0.006 + wd, yy + t, z - 0.16], [x + 0.006 + wd, yy + t, z], [x + 0.006, yy + t, z]], [cellUV(cell, 0.1, 0.45), cellUV(cell, 0.9, 0.45), cellUV(cell, 0.9, 0.6), cellUV(cell, 0.1, 0.6)], UP);
            yy += t + 0.0004;
          }
        }
      }
    }
  }
  void IX;
}

/** A library ladder leaning on its brass rail: bent walnut stiles, treads, brass hooks and wheels. */
export function ladder(ctx: ShellContext, x: number, y0: number, zShelf: number, h: number, railA: number, railB: number): void {
  const wood = ctx.parts.get('furnWood', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const w = 0.2;
  const zTop = zShelf + 0.075;
  const zFoot = zShelf + 0.52;
  const at = (t: number): V3 => [0, y0 + 0.06 + (h - 0.06) * t, lerp(zFoot, zTop, t)];
  const stile = (s: number, t: number): V3 => vadd(at(t), [x + s * w, 0, 0]);
  for (const s of [-1, 1]) {
    sweepTube(wood, [0, 0.25, 0.5, 0.75, 1].map((t) => stile(s, t)), 0.017, 10, [true, true]);
    tube(brass, vadd(stile(s, 0), [-0.012, -0.03, 0]), vadd(stile(s, 0), [0.012, -0.03, 0]), 0.03, 14, [true, true]);
    // hook over the rail
    const e = stile(s, 0.985);
    sweepTube(brass, [e, vadd(e, [0, 0.03, -0.01]), vadd(e, [0, 0.036, -0.032]), vadd(e, [0, 0.016, -0.05])], 0.006, 6);
  }
  for (let k = 1; k <= 7; k++) {
    const p = at(k / 7.6);
    cbox(wood, x - w, x + w, p[1] - 0.011, p[1] + 0.011, p[2] - 0.045, p[2] + 0.035, 0.005, ['x-', 'x+']);
  }
  const yR = y0 + h - 0.0;
  tube(brass, [railA + 0.05, yR, zShelf + 0.035], [railB - 0.05, yR, zShelf + 0.035], 0.011, 10, [true, true]);
  for (let k = 0; k <= 3; k++) {
    const xx = lerp(railA + 0.1, railB - 0.1, k / 3);
    tube(brass, [xx, yR, zShelf - 0.004], [xx, yR, zShelf + 0.03], 0.006, 6, [false, false]);
  }
}

// ------------------------------------------------------------------------------------------------ desk
/** A kidney-shaped writing desk: walnut top with an inset hide, a slim drawer band, a letter begun beside an open book. */
export function desk(ctx: ShellContext, p: Place): void {
  const wood = loc(ctx, 'furnWood', 'flagshipWalnut', p);
  const hide = loc(ctx, 'furnLeather', 'leather', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const paper = loc(ctx, 'books', 'books', p);
  const ink = loc(ctx, 'ink', 'shadowGap', p);
  const H = 0.74;
  // outline: concave on the sitter's side (-z)
  const N = 48;
  const at = (a: number, k = 1): V2 => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = 0.8 * spow(c, 0.82);
    const z = s > 0 ? 0.36 * spow(s, 0.8) : 0.33 * spow(s, 0.75) + 0.13 * (1 - (x / 0.8) ** 2) ** 1.2;
    return [x * k, (z - 0.03) * k + 0.03];
  };
  const loop = Array.from({ length: N }, (_, k) => at((k / N) * Math.PI * 2));
  const nor = (k: number): V2 => {
    const a = loop[(k + N - 1) % N]!;
    const b = loop[(k + 1) % N]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  wood.grain = 0;
  const ring = (acc: LocalAcc, d0: number, y0: number, d1: number, y1: number, hint?: V3): void => {
    for (let k = 0; k < N; k++) {
      const k1 = (k + 1) % N;
      const o = (j: number, d: number, y: number): V3 => [loop[j]![0] + nor(j)[0] * d, y, loop[j]![1] + nor(j)[1] * d];
      const n0 = nor(k);
      const n1 = nor(k1);
      if (hint) acc.poly([o(k, d0, y0), o(k1, d0, y0), o(k1, d1, y1), o(k, d1, y1)], hint);
      else {
        const s = (k / N) * 3.4;
        const e = ((k + 1) / N) * 3.4;
        const dy = d1 - d0 === 0 ? 0 : (y1 > y0 ? -1 : 1) * Math.sign(d1 - d0) * 0.7;
        acc.uvPoly([o(k, d0, y0), o(k1, d0, y0), o(k1, d1, y1), o(k, d1, y1)], [[s / acc.tile, y0 / acc.tile], [e / acc.tile, y0 / acc.tile], [e / acc.tile, y1 / acc.tile], [s / acc.tile, y1 / acc.tile]], [n0[0] + n1[0], dy, n0[1] + n1[1]], [vnorm([n0[0], dy, n0[1]]), vnorm([n1[0], dy, n1[1]]), vnorm([n1[0], dy, n1[1]]), vnorm([n0[0], dy, n0[1]])]);
      }
    }
  };
  const disc = (acc: LocalAcc, d: number, y: number, up: boolean): void => {
    // strips across the short axis: clean quads, straight grain
    const P = loop.map((q, k): V2 => [q[0] + nor(k)[0] * d, q[1] + nor(k)[1] * d]);
    const tris = THREE.ShapeUtils.triangulateShape(P.map(([x, z]) => new THREE.Vector2(x, z)), []);
    for (const t of tris) acc.poly(t.map((i): V3 => [P[i!]![0], y, P[i!]![1]]), up ? UP : DOWN);
  };
  // top: 28 mm with a softened edge, hide inset in a brass fillet
  ring(wood, 0, H - 0.028, 0, H - 0.005);
  ring(wood, 0, H - 0.005, -0.005, H);
  ring(wood, -0.005, H, -0.06, H, UP);
  ring(brass, -0.06, H + 0.0008, -0.064, H + 0.0008, UP);
  disc(hide, -0.064, H + 0.0004, true);
  disc(wood, 0, H - 0.028, false);
  // drawer band, set in, with two brass pulls on the sitter's side
  ring(wood, -0.05, H - 0.115, -0.05, H - 0.028);
  disc(wood, -0.05, H - 0.115, false);
  for (const s of [-1, 1]) {
    const z = -0.245;
    sweepTube(brass, [[s * 0.42 - 0.05, H - 0.07, z], [s * 0.42 - 0.045, H - 0.072, z - 0.025], [s * 0.42 + 0.045, H - 0.072, z - 0.025], [s * 0.42 + 0.05, H - 0.07, z]], 0.0045, 6);
  }
  for (const [x, z] of [[-0.62, 0.18], [0.62, 0.18], [-0.64, -0.16], [0.64, -0.16]] as const) leg(wood, brass, [x, H - 0.1, z], [x * 1.09, 0, z * 1.25], 0.02, 0.011);
  // on it: the letter, a pen across it, envelopes, an open book, a lamp, a glass
  const cream = (u: number, v: number): V2 => cellUV(BOOK_CELLS, 0.45 + u * 0.05, 0.45 + v * 0.05);
  const sheet = (cx: number, cz: number, w: number, d: number, yaw: number, y: number, lines: number): void => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const q = (u: number, v: number, dy = 0): V3 => [cx + u * c + v * s, H + y + dy, cz - u * s + v * c];
    paper.uvPoly([q(-w / 2, -d / 2), q(w / 2, -d / 2), q(w / 2, d / 2), q(-w / 2, d / 2)], [cream(0, 0), cream(1, 0), cream(1, 1), cream(0, 1)], UP);
    for (let k = 0; k < lines; k++) {
      const v = d * 0.36 - k * d * 0.075;
      const e = k === lines - 1 ? 0.05 : 0.38;
      for (let j = 0; j < 4; j++) {
        const a = lerp(-0.4 * w, e * w, j / 4) + 0.002;
        const b = lerp(-0.4 * w, e * w, (j + 0.8) / 4);
        ink.poly([q(-a, v, 0.0006), q(-b, v, 0.0006), q(-b, v - 0.0022, 0.0006), q(-a, v - 0.0022, 0.0006)], UP);
      }
    }
  };
  sheet(0.0, 0.03, 0.21, 0.29, 0.1, 0.0016, 0);
  sheet(-0.012, 0.022, 0.21, 0.29, 0.02, 0.0028, 7);
  sheet(-0.36, 0.1, 0.23, 0.12, -0.3, 0.0016, 0);
  sheet(-0.35, 0.105, 0.23, 0.12, -0.18, 0.0028, 0);
  sweepTube(ink, [[0.06, H + 0.0095, 0.1], [0.075, H + 0.0095, 0.03], [0.085, H + 0.0085, -0.02]], (k) => [0.0045, 0.0058, 0.0045][k]!, 8);
  sweepTube(brass, [[0.085, H + 0.0085, -0.02], [0.0905, H + 0.0062, -0.05]], (k) => [0.0045, 0.0012][k]!, 8);
  const world = (q: V3): V3 => wood.pos(q);
  openBook(ctx, { at: world([0.35, H + 0.001, 0.1]), yaw: (p.yaw ?? 0) + Math.PI - 0.28 }, 1);
  tumbler(ctx, { at: world([-0.2, H + 0.001, 0.2]) });
  const l = world([-0.56, H, 0.11]);
  const b = ctx.parts.get('brass', 'brass', 'vertex');
  turned(b, l[0], l[1], l[2], [[0.075, 0], [0.075, 0.01], [0.03, 0.022], [0.012, 0.05], [0.018, 0.12], [0.008, 0.19], [0.007, 0.27]], 24);
  shade(ctx, [l[0], l[1] + 0.25, l[2]], 0.145, 0.095, 0.17);
  ctx.anchors.lamps.push([l[0], l[1] + 0.33, l[2]]);
}

// ------------------------------------------------------------------------------------------------ chandelier, pictures
/** A cloud of blown-glass drops on hair-thin brass stems, turning down in a loose spiral from a brass rose. */
export function chandelier(ctx: ShellContext, at: V3): void {
  const glow = ctx.parts.get('lampShades', 'lampShade', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const [x, y, z] = at;
  turned(brass, x, y, z, [[0.34, 0], [0.34, -0.012], [0.3, -0.03], [0.1, -0.036], [0, -0.037]].reverse() as V2[], 36);
  const n = 11;
  for (let k = 0; k < n; k++) {
    const a = k * 2.399;
    const rr = 0.1 + 0.05 * k ** 0.75;
    const px = x + rr * Math.cos(a);
    const pz = z + rr * Math.sin(a) * 1.25;
    const py = y - 0.72 - k * 0.135;
    const s = 0.78 + 0.32 * Math.abs(Math.sin(k * 1.7));
    const cx = x + (px - x) * 0.62;
    const cz = z + (pz - z) * 0.62;
    sweepTube(brass, [[cx, y - 0.03, cz], [lerp(cx, px, 0.7), lerp(y, py, 0.25), lerp(cz, pz, 0.7)], [px, lerp(y, py, 0.6), pz], [px, py + 0.12 * s, pz]], 0.0035, 6, [false, false]);
    turned(brass, px, py, pz, ([[0.024, 0.098], [0.02, 0.125], [0.006, 0.14]] as V2[]).map(([r, h]): V2 => [r * s, h * s]), 14);
    turned(glow, px, py, pz, ([[0, -0.11], [0.03, -0.104], [0.062, -0.075], [0.08, -0.03], [0.078, 0.02], [0.058, 0.066], [0.032, 0.092], [0.022, 0.1]] as V2[]).map(([r, h]): V2 => [r * s, h * s]), 20);
    ctx.anchors.lamps.push([px, py, pz]);
  }
}

/** A framed landscape on a wall plane, `u` across and `y` up at its centre; `cell` picks the painting. */
export function picture(ctx: ShellContext, p: Plane, u: number, y: number, w: number, h: number, cell: number): void {
  const canvas = ctx.parts.get('paintings', 'painting', 'lightmap');
  const wood = ctx.parts.get('trim', 'flagshipWalnut', 'vertex');
  const brass = ctx.parts.get('brass', 'brass', 'vertex');
  const c0 = (cell % 2) / 2;
  const v1 = 1 - Math.floor(cell / 2) / 2;
  const s = p.dir > 0 ? 1 : -1;
  const n: V3 = [0, 0, p.dir];
  canvas.uvPoly([planePoint(p, u - (s * w) / 2, y - h / 2, 0.018), planePoint(p, u + (s * w) / 2, y - h / 2, 0.018), planePoint(p, u + (s * w) / 2, y + h / 2, 0.018), planePoint(p, u - (s * w) / 2, y + h / 2, 0.018)], [[c0 + 0.01, v1 - 0.49], [c0 + 0.49, v1 - 0.49], [c0 + 0.49, v1 - 0.01], [c0 + 0.01, v1 - 0.01]], n);
  const F = 0.05;
  const z = (d: number): number => p.at + p.dir * d;
  const back = p.dir > 0 ? 'z-' : 'z+';
  for (const [x0, x1, y0, y1, side] of [[-w / 2 - F, w / 2 + F, -h / 2 - F, -h / 2, 0], [-w / 2 - F, w / 2 + F, h / 2, h / 2 + F, 0], [-w / 2 - F, -w / 2, -h / 2, h / 2, 1], [w / 2, w / 2 + F, -h / 2, h / 2, 1]] as const) {
    wood.vertical = !!side;
    cbox(wood, u + x0, u + x1, y + y0, y + y1, z(0), z(0.036), 0.007, side ? [back, 'y-', 'y+'] : [back]);
  }
  wood.vertical = false;
  // a slim brass picture light
  tube(brass, planePoint(p, u - 0.16, y + h / 2 + F + 0.07, 0.13), planePoint(p, u + 0.16, y + h / 2 + F + 0.07, 0.13), 0.013, 10, [true, true]);
  sweepTube(brass, [planePoint(p, u, y + h / 2 + F + 0.01, 0.0), planePoint(p, u, y + h / 2 + F + 0.075, 0.03), planePoint(p, u, y + h / 2 + F + 0.09, 0.09), planePoint(p, u, y + h / 2 + F + 0.075, 0.125)], 0.0055, 6, [false, false]);
  ctx.anchors.lamps.push(planePoint(p, u, y + h / 2 + F + 0.05, 0.13));
}

// ------------------------------------------------------------------------------------------------ telescope
/** A brass refractor on a teak tripod, trained down the line. */
export function telescope(ctx: ShellContext, p: Place): void {
  const brass = loc(ctx, 'brass', 'brass', p);
  const teak = loc(ctx, 'teakRail', 'teak', p);
  const dark = loc(ctx, 'furnLeather', 'leather', p);
  const top: V3 = [0, 1.18, 0];
  for (let k = 0; k < 3; k++) {
    const a = 0.5 + (k * 2 * Math.PI) / 3;
    const foot: V3 = [0.3 * Math.sin(a), 0, 0.3 * Math.cos(a)];
    const h = (t: number): V3 => [lerp(top[0] + 0.03 * Math.sin(a), foot[0], t), lerp(top[1], foot[1], t), lerp(top[2] + 0.03 * Math.cos(a), foot[2], t)];
    sweepTube(teak, [h(0), h(0.5), h(0.94)], (q) => [0.016, 0.02, 0.012][q]!, 10, [true, false]);
    sweepTube(brass, [h(0.9), h(1)], (q) => [0.0145, 0.006][q]!, 10, [true, true]);
    // spreader
    tube(brass, h(0.55), [0, 1.18 * 0.45, 0], 0.004, 6, [false, false]);
  }
  sweepTube(brass, [[0, 0.5, 0], [0, 0.56, 0]], 0.016, 10);
  sweepTube(brass, [[0, 1.13, 0], [0, 1.2, 0], [0, 1.27, 0]], (q) => [0.05, 0.05, 0.022][q]!, 16);
  // the tube looks out over the rail, a few degrees down
  const dir = vnorm([0, -0.07, 1]);
  const c: V3 = [0, 1.33, 0];
  const s = (d: number): V3 => vadd(c, vscale(dir, d));
  sweepTube(brass, [s(-0.36), s(-0.34), s(-0.3), s(-0.3), s(-0.14)], (q) => [0.017, 0.019, 0.019, 0.026, 0.026][q]!, 18);
  sweepTube(dark, [s(-0.14), s(0.2)], 0.0355, 20, [true, true]);
  sweepTube(brass, [s(-0.145), s(-0.13)], 0.0385, 20);
  sweepTube(brass, [s(0.19), s(0.205), s(0.44), s(0.445), s(0.5)], (q) => [0.0385, 0.037, 0.037, 0.043, 0.043][q]!, 20, [true, true]);
  sweepTube(brass, [[0.0, 1.26, 0], [0, 1.31, 0]], 0.02, 10);
  sweepTube(brass, [vadd(s(-0.26), [0, 0.055, 0]), vadd(s(0.02), [0, 0.055, 0])], 0.0085, 10);
  for (const d of [-0.2, -0.04]) tube(brass, vadd(s(d), [0, 0.03, 0]), vadd(s(d), [0, 0.055, 0]), 0.004, 6, [false, false]);
  tube(brass, [0.02, 1.24, 0], [0.09, 1.2, -0.05], 0.005, 6, [false, true]);
}
