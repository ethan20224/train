import * as THREE from 'three';
import type { ShellContext } from './section';
import { box, cbox, tube, vadd, vnorm, vscale, type Acc, type Face, type V2, type V3 } from './kit';
import type { InteriorMatName } from './materials';
import { LocalAcc, softBox, spline, surface, sweepTube, turned } from './shapes';

/**
 * Code-built furniture for the Atrium and the Trunk Room (Phase 3 Task 4): a curved bouclé settee, cognac leather tub
 * chairs in bent walnut shells, a tea table laid for tea, reading lamps, a pedestal with flowers, steamer trunks, cases
 * and hat boxes, a brass luggage trolley. Every piece is drawn in its own axes (x to its left-right, y up from the floor,
 * z toward its front) and placed by position and yaw. Furniture bakes per vertex ('vertex'), plants as 'leaf'.
 */
export interface Place {
  at: V3;
  yaw?: number;
}
const loc = (ctx: ShellContext, part: string, mat: InteriorMatName, p: Place, bake: 'vertex' | 'leaf' = 'vertex'): LocalAcc =>
  new LocalAcc(ctx.parts.get(part, mat, bake), p.at, p.yaw ?? 0);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const spow = (v: number, e: number): number => Math.sign(v) * Math.abs(v) ** e;

let seed = 1;
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const reseed = (n: number): void => { seed = 1 + (Math.abs(Math.floor(n * 7919)) % 100000); };

/** A small bevelled block centred on `c`. */
const block = (acc: Acc, c: V3, s: V3, bevel: number, omit: Face[] = []): void =>
  cbox(acc, c[0] - s[0] / 2, c[0] + s[0] / 2, c[1] - s[1] / 2, c[1] + s[1] / 2, c[2] - s[2] / 2, c[2] + s[2] / 2, bevel, omit);

/** Tapered turned leg with a brass ferrule. */
function leg(wood: Acc, brass: Acc, top: V3, foot: V3, r0 = 0.021, r1 = 0.013): void {
  const at = (t: number): V3 => [lerp(top[0], foot[0], t), lerp(top[1], foot[1], t), lerp(top[2], foot[2], t)];
  sweepTube(wood, [at(0), at(0.35), at(0.78)], (k) => lerp(r0, r1, [0, 0.35, 0.78][k]!), 10, [false, false]);
  sweepTube(brass, [at(0.78), at(1)], (k) => lerp(r0, r1, [0.78, 1][k]!) + 0.0012, 10, [true, false]);
}

// --------------------------------------------------------------------------------------------------- settee
export const SETTEE = { length: 2.5, depth: 0.98, height: 0.8 } as const;
/** A long curved settee in cream bouclé: one soft roll wraps a deep seat and drops into the arms; walnut legs. */
export function settee(ctx: ShellContext, p: Place): void {
  const bo = loc(ctx, 'boucle', 'flagshipBoucle', p);
  const wood = loc(ctx, 'legs', 'flagshipWalnut', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const t = bo.tile * 0.62; // a tighter loop than the furnishing fabric's own scale
  const R = 2.9; // plan radius: the ends come forward
  const half = SETTEE.length / 2;
  const plan = (x: number, d: number): V2 => {
    const a = x / R;
    return [(R - d) * Math.sin(a), R - (R - d) * Math.cos(a)];
  };
  /** A closed soft section swept along the plan curve; `sec` gives the centre (d, y) and half sizes at x. */
  const roll = (x0: number, x1: number, e: number, sec: (x: number) => { d: number; y: number; a: number; b: number; tilt: number }, end: number, nu: number, nv: number): void => {
    surface(bo, (u, v) => {
      // round the ends off as a quarter ellipse
      const w = u * 2 - 1;
      const x = lerp(x0, x1, 0.5 + 0.5 * Math.sin((w * Math.PI) / 2));
      const near = Math.min(x - x0, x1 - x);
      const k = near >= end ? 1 : Math.sqrt(Math.max(0, 1 - (1 - near / end) ** 2));
      const s = sec(x);
      const th = v * Math.PI * 2;
      const du = spow(Math.cos(th), e) * s.a * (0.25 + 0.75 * k) * (k < 1e-4 ? 0 : 1) * Math.min(1, k * 1.6);
      const dv = spow(Math.sin(th), e) * s.b * k;
      const c = Math.cos(s.tilt), q = Math.sin(s.tilt);
      const [px, pz] = plan(x, s.d + du * c - dv * q);
      return [px, s.y + du * q + dv * c, pz - 0.1];
    }, nu, nv, { uv: (u, v) => [(u * (x1 - x0)) / t, (v * 1.9) / t] });
  };
  // the seat: a deep cushion with a sat-in sag
  roll(-half + 0.13, half - 0.13, 0.62, (x) => {
    const sag = 0.018 * Math.exp(-(((x - 0.45) / 0.42) ** 2)) + 0.022 * Math.exp(-(((x + 0.5) / 0.4) ** 2));
    return { d: 0.12, y: 0.315 - sag, a: 0.44, b: 0.145, tilt: 0.03 };
  }, 0.16, 38, 24);
  // the base under it, set back
  roll(-half + 0.2, half - 0.2, 0.45, () => ({ d: 0.06, y: 0.2, a: 0.38, b: 0.06, tilt: 0 }), 0.1, 18, 12);
  // the back: one roll along the curve, sinking toward the arms
  roll(-half + 0.02, half - 0.02, 0.72, (x) => {
    const k = smooth((Math.abs(x) - 0.55) / (half - 0.62));
    const top = lerp(0.8, 0.6, k);
    return { d: -0.29, y: (top + 0.24) / 2, a: 0.155, b: (top - 0.24) / 2, tilt: 0.12 };
  }, 0.2, 42, 22);
  // arms: the roll carried forward at both ends
  for (const s of [-1, 1]) {
    surface(bo, (u, v) => {
      const w = u * 2 - 1;
      const g = 0.5 + 0.5 * Math.sin((w * Math.PI) / 2);
      const d = lerp(-0.42, 0.5, g);
      const near = Math.min(d + 0.42, 0.5 - d);
      const k = near >= 0.2 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - near / 0.2) ** 2));
      const top = lerp(0.6, 0.5, smooth(g));
      const yc = (top + 0.17) / 2;
      const th = v * Math.PI * 2;
      const [px, pz] = plan(s * (half - 0.13) + spow(Math.cos(th), 0.72) * 0.13 * k, d);
      return [px, yc + spow(Math.sin(th), 0.72) * ((top - 0.17) / 2) * k, pz - 0.1];
    }, 20, 20, { uv: (u, v) => [(u * 0.95) / t, (v * 1.1) / t] });
  }
  for (const [x, d] of [[-0.95, -0.22], [0.95, -0.22], [-0.95, 0.34], [0.95, 0.34], [0, 0.34], [0, -0.22]] as const) {
    const [px, pz] = plan(x, d);
    leg(wood, brass, [px, 0.16, pz - 0.1], [px + Math.sign(x) * 0.025, 0, pz - 0.1 + Math.sign(d) * 0.025]);
  }
  // cushions left where people sat: oxblood wool and cognac leather
  const lean = (x: number, yaw: number, part: string, mat: InteriorMatName, w: number): void => {
    const [px, pz] = plan(x, -0.055);
    const q = new LocalAcc(ctx.parts.get(part, mat, 'vertex'), vadd(p.at, bo.dir([px, 0.44 + w * 0.46, pz - 0.1])), (p.yaw ?? 0) + yaw, -0.3);
    softBox(q, [0, 0, 0], [w, w, 0.09], 0.044, { crown: [0, 0, 0.05], seg: 6, round: 3, wobble: 0.003 });
  };
  lean(-0.78, 0.32, 'cushionWool', 'wool', 0.44);
  lean(0.86, -0.36, 'furnLeather', 'leather', 0.4);
}

// --------------------------------------------------------------------------------------------------- tub chair
/** A low tub chair: a bent walnut shell, channelled cognac leather inside it, a deep seat, a brass swivel foot. */
export function armchair(ctx: ShellContext, p: Place): void {
  const wood = loc(ctx, 'chairShell', 'flagshipWalnut', p);
  const lea = loc(ctx, 'furnLeather', 'leather', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const tW = wood.tile;
  const tL = lea.tile;
  const A = 2.2; // half opening angle from the back
  const topY = (f: number): number => lerp(0.78, 0.585, smooth((Math.abs(f) - 0.35) / 1.45)) - 0.05 * smooth((Math.abs(f) - 1.9) / 0.3);
  const rad = (f: number): number => 0.385 + 0.02 * Math.cos(f); // a touch deeper than wide
  const pt = (f: number, r: number, y: number): V3 => {
    // the back leans: radius grows with height
    const rr = r + (y - 0.2) * 0.09;
    return [Math.sin(f) * rr, y, -Math.cos(f) * rr];
  };
  // shell: one bent sheet (outside, inside, rolled edges) 16 mm thick
  const T = 0.016;
  const sec = (v: number, y0: number, y1: number): [number, number] => {
    // closed loop: outside up, over the top, inside down, under
    const L = y1 - y0;
    if (v < 0.42) return [T, y0 + (v / 0.42) * L];
    if (v < 0.5) { const a = ((v - 0.42) / 0.08) * Math.PI; return [T / 2 + (T / 2) * Math.cos(a), y1 + (T / 2) * Math.sin(a)]; }
    if (v < 0.92) return [0, y1 - ((v - 0.5) / 0.42) * L];
    const a = ((v - 0.92) / 0.08) * Math.PI;
    return [T / 2 - (T / 2) * Math.cos(a), y0 - (T / 2) * Math.sin(a)];
  };
  const vs = [...Array.from({ length: 7 }, (_, k) => (0.42 * k) / 6), 0.44, 0.46, 0.48, ...Array.from({ length: 5 }, (_, k) => 0.5 + (0.42 * k) / 4), 0.94, 0.96, 0.98, 1];
  surface(wood, (u, v) => {
    const f = lerp(-A, A, u);
    // the front corners are cut round
    const e = Math.max(0, (Math.abs(f) - (A - 0.2)) / 0.2);
    const cut = 0.13 * (1 - Math.sqrt(Math.max(0, 1 - e * e)));
    const [r, y] = sec(v, 0.17 + cut * 0.6, topY(f) - cut);
    return pt(f, rad(f) + r, y);
  }, 0, 0, {
    us: [0, 0.01, 0.025, 0.045, ...Array.from({ length: 29 }, (_, k) => 0.07 + (0.86 * k) / 28), 0.955, 0.975, 0.99, 1],
    vs,
    uv: (u, v) => [(u * 2 * A * 0.42) / tW, (v < 0.5 ? v * 1.4 : (1 - v) * 1.4) / tW],
  });
  for (const u of [0, 1]) {
    // the sheet's front edges
    const f = u ? A : -A;
    const cut = 0.13;
    const n = 6;
    const ya = 0.17 + cut * 0.6;
    const yb = topY(f) - cut;
    for (let k = 0; k < n; k++) {
      const y0 = lerp(ya, yb, k / n);
      const y1 = lerp(ya, yb, (k + 1) / n);
      wood.poly([pt(f, rad(f), y0), pt(f, rad(f) + T, y0), pt(f, rad(f) + T, y1), pt(f, rad(f), y1)], [Math.cos(f) * Math.sign(f), 0, Math.sin(Math.abs(f))]);
    }
  }
  // the inside: a leather pad in vertical channels, rolling over the shell's edge
  const B = A - 0.05;
  surface(lea, (u, v) => {
    const f = lerp(-B, B, u);
    const e = Math.max(0, (Math.abs(f) - (B - 0.2)) / 0.2);
    const k = Math.sqrt(Math.max(0, 1 - e * e));
    const yT = topY(f) + 0.012 - 0.1 * (1 - k);
    const yB = 0.3;
    const chan = 0.0065 * Math.abs(Math.cos(f * 11.5)) * k;
    const th = lerp(0.85, 5.0, v); // from the rolled lip over the shell, down the inside, to under the seat
    const a = 0.04 * (0.35 + 0.65 * k);
    const cR = rad(f) - 0.034;
    const h = (yT - yB) / 2;
    const s = spow(Math.sin(th), 0.55);
    // fuller at the small of the back
    const swell = 0.018 * Math.exp(-(((s + 0.15) / 0.5) ** 2)) * (Math.cos(th) < 0 ? 1 : 0) * smooth((1.6 - Math.abs(f)) / 0.8);
    return pt(f, cR + spow(Math.cos(th), 0.7) * a - (Math.cos(th) < 0 ? chan + swell : 0), yB + h + s * h);
  }, 64, 12, { uv: (u, v) => [(u * 2 * B * 0.36) / tL, (v * 0.7) / tL], out: (q) => [-q[0], 0.1, -q[2]] });
  // the seat: a round-cornered cushion with a crown and a dip, piped
  const plan = (a: number, k: number): V2 => {
    const c = Math.cos(a), s = Math.sin(a);
    return [spow(c, 0.72) * 0.315 * k, spow(s, 0.72) * 0.325 * k + 0.035];
  };
  const seatTop = (k: number, x: number, z: number): number => 0.415 + 0.03 * (1 - k ** 4) - 0.02 * Math.exp(-((x * x + (z - 0.02) ** 2) / 0.028));
  surface(lea, (u, v) => {
    const a = u * Math.PI * 2;
    // v: bottom centre -> side -> top centre
    if (v < 0.25) { const k = (v / 0.25) * 0.93; const [x, z] = plan(a, k); return [x, 0.275, z]; }
    if (v < 0.55) { const t = ((v - 0.25) / 0.3) * Math.PI - Math.PI / 2; const [x, z] = plan(a, 0.93 + 0.07 * Math.cos(t)); return [x, 0.345 + 0.07 * Math.sin(t), z]; }
    const k = 0.93 * (1 - (v - 0.55) / 0.45);
    const [x, z] = plan(a, k);
    return [x, lerp(0.415, seatTop(k, x, z), smooth((1 - k) * 6)), z];
  }, 0, 0, {
    us: Array.from({ length: 33 }, (_, k) => k / 32),
    vs: [0.0, 0.25, 0.29, 0.33, 0.37, 0.4, 0.43, 0.47, 0.51, 0.55, 0.6, 0.66, 0.74, 0.82, 0.9, 1],
    uv: (_u, _v, q) => [q[0] / tL, (q[2] + q[1]) / tL],
  });
  const ring = (y: number): V3[] => Array.from({ length: 37 }, (_, k) => { const [x, z] = plan((k / 36) * Math.PI * 2, 0.965); return [x, y, z]; });
  sweepTube(lea, ring(0.411), 0.0055, 5, [false, false], true);
  // under-frame, column and foot
  turned(wood, 0, 0.235, 0.0, [[0, 0], [0.24, 0], [0.265, 0.02], [0.265, 0.042]], 28);
  turned(brass, 0, 0, 0, [[0.255, 0], [0.255, 0.006], [0.245, 0.013], [0.08, 0.024], [0.034, 0.05], [0.028, 0.1], [0.028, 0.236]], 32);
}

// --------------------------------------------------------------------------------------------------- tea table
/** A low round table: walnut top in a brass band on a bronze trumpet foot, laid for tea. Returns the spout's tip. */
export function teaTable(ctx: ShellContext, p: Place): V3 {
  const wood = loc(ctx, 'tables', 'flagshipWalnut', p);
  const bronze = loc(ctx, 'bronze', 'bronze', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const H = 0.44;
  turned(bronze, 0, 0, 0, [[0.27, 0], [0.272, 0.008], [0.255, 0.018], [0.16, 0.04], [0.085, 0.085], [0.05, 0.16], [0.042, 0.24], [0.055, 0.32], [0.1, 0.375], [0.2, H - 0.035]], 36);
  turned(wood, 0, H - 0.035, 0, [[0, 0], [0.4, 0], [0.442, 0.012]], 48);
  turned(brass, 0, H - 0.024, 0, [[0.44, 0], [0.4465, 0.001], [0.4485, 0.005], [0.4485, 0.019], [0.4465, 0.0235], [0.4395, 0.0245]], 48);
  turned(wood, 0, H, 0, [[0.4397, 0], [0, 0]], 48);
  const at = (x: number, z: number, yaw = 0): Place => ({ at: vadd(p.at, new LocalAcc(brass, [0, 0, 0], p.yaw ?? 0).dir([x, H, z])), yaw: (p.yaw ?? 0) + yaw });
  // a round brass tray with the pot, milk and sugar
  const tray = at(-0.1, -0.1);
  const tb = loc(ctx, 'brass', 'brass', tray);
  turned(tb, 0, 0, 0, [[0.2, 0], [0.212, 0.012], [0.21, 0.015], [0.2, 0.006], [0, 0.005]], 40);
  const on = (q: Place, x: number, y: number, z: number, yaw = 0): Place => ({ at: vadd(q.at, new LocalAcc(brass, [0, 0, 0], q.yaw ?? 0).dir([x, y, z])), yaw: (q.yaw ?? 0) + yaw });
  const spout = teapot(ctx, on(tray, -0.03, 0.006, 0.0, 0.5));
  // milk jug and sugar bowl
  const jug = loc(ctx, 'silver', 'silver', on(tray, 0.11, 0.006, 0.07, 2.2));
  turned(jug, 0, 0, 0, [[0, 0], [0.022, 0], [0.024, 0.004], [0.034, 0.025], [0.032, 0.05], [0.026, 0.066], [0.03, 0.078], [0.028, 0.078], [0.024, 0.066], [0, 0.05]], 20);
  sweepTube(jug, spline([[-0.026, 0.066, 0], [-0.05, 0.062, 0], [-0.052, 0.035, 0], [-0.032, 0.022, 0]], 5), 0.0032, 6);
  const sug = loc(ctx, 'porcelain', 'porcelain', on(tray, 0.09, 0.006, -0.09));
  turned(sug, 0, 0, 0, [[0, 0], [0.02, 0], [0.022, 0.006], [0.036, 0.024], [0.038, 0.04], [0.035, 0.04], [0.03, 0.022], [0, 0.018]], 22);
  // three cups, one off its saucer's centre; a plate of biscuits; a book left open
  for (const [x, z, a] of [[0.3, -0.1, 0.4], [-0.31, 0.16, 2.6], [0.1, -0.33, -0.8]] as const) cup(ctx, at(x, z, a));
  const plate = at(-0.1, 0.29);
  const pl = loc(ctx, 'porcelain', 'porcelain', plate);
  turned(pl, 0, 0, 0, [[0.045, 0], [0.05, 0.004], [0.088, 0.013], [0.087, 0.016], [0.048, 0.007], [0, 0.006]], 32);
  reseed(3);
  for (let k = 0; k < 6; k++) {
    const q = on(plate, Math.cos(k * 1.1) * 0.026, 0.0075 + (k % 3) * 0.0092, Math.sin(k * 1.1) * 0.026, k);
    softBox(loc(ctx, 'furnLeather', 'leather', q), [0, 0.004, 0], [0.05, 0.0075, 0.026], 0.003, { seg: 1, round: 1 });
  }
  openBook(ctx, at(0.17, 0.18, 0.78));
  return spout;
}

/** A pot-bellied silver teapot; the spout points along +x. Returns the spout's tip in train space. */
function teapot(ctx: ShellContext, p: Place): V3 {
  const s = loc(ctx, 'silver', 'silver', p);
  const wood = loc(ctx, 'tables', 'flagshipWalnut', p);
  turned(s, 0, 0, 0, [[0, 0], [0.04, 0], [0.045, 0.004], [0.043, 0.01], [0.062, 0.028], [0.074, 0.05], [0.076, 0.068], [0.07, 0.088], [0.055, 0.104], [0.042, 0.112], [0.044, 0.116], [0.042, 0.119], [0.03, 0.128], [0.012, 0.134], [0.008, 0.139]], 36);
  turned(wood, 0, 0.139, 0, [[0.006, 0], [0.012, 0.005], [0.013, 0.012], [0.009, 0.018], [0, 0.02]], 14);
  const sp = spline([[0.058, 0.045, 0], [0.095, 0.058, 0], [0.112, 0.088, 0], [0.138, 0.112, 0]], 6);
  sweepTube(s, sp, (k) => lerp(0.017, 0.0065, (k / (sp.length - 1)) ** 0.7), 12, [false, false]);
  const h = spline([[-0.056, 0.098, 0], [-0.098, 0.114, 0], [-0.122, 0.082, 0], [-0.104, 0.046, 0], [-0.068, 0.036, 0]], 6);
  sweepTube(wood, h, (k) => 0.0058 + 0.0022 * Math.sin((k / (h.length - 1)) * Math.PI), 10);
  return s.pos([0.142, 0.118, 0]);
}

/** Cup and saucer with a brass-gold rim and tea in it. */
function cup(ctx: ShellContext, p: Place): void {
  const c = loc(ctx, 'porcelain', 'porcelain', p);
  const g = loc(ctx, 'brass', 'brass', p);
  const tea = loc(ctx, 'stoneDark', 'stoneDark', p);
  turned(c, 0, 0, 0, [[0.032, 0], [0.036, 0.003], [0.07, 0.013], [0.069, 0.0155], [0.036, 0.0065], [0, 0.006]], 28);
  turned(g, 0, 0.0128, 0, [[0.0695, 0], [0.071, 0.0012], [0.0695, 0.003]], 28);
  turned(c, 0, 0.0075, 0, [[0, 0], [0.02, 0], [0.022, 0.004], [0.034, 0.02], [0.041, 0.046], [0.0385, 0.046], [0.032, 0.022], [0.02, 0.01]], 26);
  turned(g, 0, 0.0525, 0, [[0.0405, 0], [0.0418, 0.0012], [0.04, 0.0026], [0.0382, 0.0012]], 26);
  turned(tea, 0, 0.044, 0, [[0.0375, 0], [0, 0]], 24);
  sweepTube(c, spline([[0.038, 0.046, 0], [0.058, 0.044, 0], [0.057, 0.026, 0], [0.035, 0.022, 0]], 5), 0.0028, 7);
}

function openBook(ctx: ShellContext, p: Place): void {
  const cover = loc(ctx, 'trunkOxblood', 'leatherOxblood', p);
  const page = loc(ctx, 'porcelain', 'porcelain', p);
  softBox(cover, [0, 0.003, 0], [0.29, 0.006, 0.2], 0.0025, { seg: 2, round: 1, omit: ['y-'] });
  for (const s of [-1, 1]) {
    surface(page, (u, v) => [s * (0.002 + 0.134 * u), 0.0065 + 0.016 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.86) ** 0.8 * (1 - 0.25 * u), -0.094 + 0.188 * v], 8, 1, { out: () => [0, 1, 0] });
    for (const z of [-0.094, 0.094]) {
      const y = (u: number): number => 0.0065 + 0.016 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.86) ** 0.8 * (1 - 0.25 * u);
      for (let k = 0; k < 6; k++) page.poly([[s * (0.002 + 0.134 * (k / 6)), 0.006, z], [s * (0.002 + 0.134 * ((k + 1) / 6)), 0.006, z], [s * (0.002 + 0.134 * ((k + 1) / 6)), y((k + 1) / 6), z], [s * (0.002 + 0.134 * (k / 6)), y(k / 6), z]], [0, 0, Math.sign(z)]);
    }
  }
}

// --------------------------------------------------------------------------------------------------- lamps
/** Floor lamp: brass stem on a stone disc, a drum shade. */
export function floorLamp(ctx: ShellContext, p: Place, h = 1.52): void {
  const brass = loc(ctx, 'brass', 'brass', p);
  const st = loc(ctx, 'stoneDark', 'stoneDark', p);
  turned(st, 0, 0, 0, [[0.145, 0], [0.15, 0.004], [0.15, 0.026], [0.144, 0.032], [0, 0.032]], 30);
  turned(brass, 0, 0.032, 0, [[0.03, 0], [0.028, 0.01], [0.0105, 0.018], [0.0105, h - 0.2]], 14);
  turned(brass, 0, h - 0.17, 0, [[0.0105, 0], [0.022, 0.006], [0.022, 0.05], [0.0, 0.056]], 14);
  drum(ctx, p, h - 0.24, 0.21, 0.17, 0.27);
}
/** Table lamp on a turned bronze body. */
export function tableLamp(ctx: ShellContext, p: Place): void {
  const br = loc(ctx, 'bronze', 'bronze', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  turned(br, 0, 0, 0, [[0.07, 0], [0.072, 0.008], [0.05, 0.02], [0.03, 0.045], [0.062, 0.11], [0.07, 0.15], [0.055, 0.205], [0.02, 0.235], [0.012, 0.25]], 24);
  turned(brass, 0, 0.25, 0, [[0.014, 0], [0.014, 0.01], [0.006, 0.014], [0.006, 0.13]], 10);
  drum(ctx, p, 0.29, 0.15, 0.115, 0.19);
}
function drum(ctx: ShellContext, p: Place, y: number, r0: number, r1: number, h: number): void {
  const shade = loc(ctx, 'lampShades', 'lampShade', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  turned(shade, 0, y, 0, [[r0, 0], [r1, h]], 30);
  for (const [r, yy] of [[r0, y], [r1, y + h]] as const) sweepTube(brass, Array.from({ length: 31 }, (_, k) => { const a = (k / 30) * Math.PI * 2; return [r * Math.cos(a), yy, r * Math.sin(a)] as V3; }), 0.0028, 5, [false, false], true);
  ctx.anchors.lamps.push(vadd(p.at, [0, y + h * 0.45, 0]));
}
/** Side table for a lamp or a glass. */
export function sideTable(ctx: ShellContext, p: Place, h = 0.52, r = 0.21): void {
  const wood = loc(ctx, 'tables', 'flagshipWalnut', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  turned(brass, 0, 0, 0, [[0.15, 0], [0.15, 0.006], [0.14, 0.012], [0.03, 0.02], [0.013, 0.035], [0.013, h - 0.024]], 26);
  turned(wood, 0, h - 0.024, 0, [[0, 0], [r - 0.008, 0], [r, 0.008], [r, 0.017], [r - 0.006, 0.024], [0, 0.024]], 36);
}

// --------------------------------------------------------------------------------------------------- flowers
/**
 * The Atrium's flowers on a fluted travertine pedestal: a bronze urn of peonies, maple branches and greenery.
 * TODO(director, merge): builder G exports the finished arrangement and foliage; this local one stands in until then.
 */
export function flowerPedestal(ctx: ShellContext, p: Place, h = 0.86): void {
  const stone = loc(ctx, 'furnStone', 'flagshipTravertine', p);
  const bronze = loc(ctx, 'bronze', 'bronze', p);
  cbox(stone, -0.21, 0.21, 0, 0.05, -0.21, 0.21, 0.008, ['y-']);
  // a fluted drum
  const n = 16;
  surface(stone, (u, v) => {
    const a = u * Math.PI * 2;
    const r = 0.168 - 0.011 * Math.abs(Math.sin((a * n) / 2)) ** 0.7;
    return [r * Math.cos(a), lerp(0.05, h - 0.045, v), r * Math.sin(a)];
  }, n * 8, 4, { out: (q) => [q[0], 0, q[2]], uv: (u, v) => [(u * 1.05) / stone.tile, (v * h) / stone.tile] });
  turned(stone, 0, h - 0.045, 0, [[0.16, 0], [0.205, 0.008], [0.21, 0.014], [0.21, 0.037], [0.202, 0.045], [0, 0.045]], 40);
  turned(bronze, 0, h, 0, [[0.085, 0], [0.09, 0.008], [0.06, 0.022], [0.045, 0.045], [0.085, 0.08], [0.15, 0.14], [0.178, 0.2], [0.168, 0.25], [0.15, 0.275], [0.165, 0.295], [0.17, 0.3], [0.155, 0.3], [0.14, 0.27], [0, 0.25]], 40);
  flowers(ctx, { at: vadd(p.at, [0, h + 0.27, 0]), yaw: p.yaw });
}

/** A deep-pile rug: a camel field, an oxblood band inside a camel margin; returns its top. */
export function rug(ctx: ShellContext, x0: number, x1: number, z0: number, z1: number, y: number): number {
  const field = ctx.parts.get('rug', 'woolBorder', 'lightmap');
  const edge = ctx.parts.get('rugBorder', 'wool', 'lightmap');
  const h = 0.012, b = 0.09, g = 0.06;
  const rect = (acc: Acc, xa: number, xb: number, za: number, zb: number): void => acc.poly([[xa, y + h, za], [xb, y + h, za], [xb, y + h, zb], [xa, y + h, zb]], [0, 1, 0]);
  const X = [x0, x0 + g, x0 + g + b, x1 - g - b, x1 - g, x1];
  const Z = [z0, z0 + g, z0 + g + b, z1 - g - b, z1 - g, z1];
  rect(field, X[2]!, X[3]!, Z[2]!, Z[3]!);
  for (const [acc, i, j] of [[edge, 1, 2], [field, 0, 1]] as const) {
    const o = 5 - i, q = 5 - j;
    rect(acc, X[i]!, X[o]!, Z[i]!, Z[j]!);
    rect(acc, X[i]!, X[o]!, Z[q]!, Z[o]!);
    rect(acc, X[i]!, X[j]!, Z[j]!, Z[q]!);
    rect(acc, X[q]!, X[o]!, Z[j]!, Z[q]!);
  }
  for (const [xa, za, xb, zb, n] of [[x0, z0, x1, z0, [0, 0, -1]], [x0, z1, x1, z1, [0, 0, 1]], [x0, z0, x0, z1, [-1, 0, 0]], [x1, z0, x1, z1, [1, 0, 0]]] as const) {
    field.poly([[xa, y, za], [xb, y, zb], [xb, y + h, zb], [xa, y + h, za]], [n[0], n[1], n[2]]);
  }
  return y + h;
}

export function flowers(ctx: ShellContext, p: Place, k = 1): void {
  const cream = loc(ctx, 'petals', 'petal', p, 'leaf');
  const warm = loc(ctx, 'petalsWarm', 'petalWarm', p, 'leaf');
  const green = loc(ctx, 'leaves', 'leafGreen', p, 'leaf');
  const twig = loc(ctx, 'legs', 'flagshipWalnut', p);
  reseed(11);
  /** A cupped petal from `c` along `d`, `up` its face. */
  const petal = (acc: Acc, c: V3, d: V3, up: V3, len: number, w: number, cup2: number): void => {
    const s = vnorm([d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]);
    surface(acc, (u, v) => {
      const x = (v - 0.5) * 2;
      const wd = w * Math.sin(Math.PI * Math.min(1, 0.1 + u * 0.86)) ** 0.6;
      const lift = cup2 * (u * u * len + (x * x) * wd * 0.8);
      return vadd(c, vadd(vscale(d, u * len), vadd(vscale(s, x * wd), vscale(up, lift))));
    }, 3, 2, { out: () => up, uv: (u, v) => [u * 0.05, v * 0.05] });
  };
  /** A peony: rings of petals opening from a tight heart, facing `dir`. */
  const bloom = (acc: Acc, c: V3, dir: V3, r: number): void => {
    const n = vnorm(dir);
    let a = vnorm([n[1], -n[0], 0.001 + n[2] * 0.3]);
    const dn = a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
    a = vnorm(vadd(a, vscale(n, -dn)));
    const b: V3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    for (const [ring, m] of [[0, 8], [1, 7], [2, 6], [3, 4]] as const) {
      const open = [1.42, 1.02, 0.62, 0.25][ring]!;
      for (let i = 0; i < m; i++) {
        const t = ((i + ring * 0.5 + rnd() * 0.3) / m) * Math.PI * 2;
        const rad = vadd(vscale(a, Math.cos(t)), vscale(b, Math.sin(t)));
        const o = open + (rnd() - 0.5) * 0.22;
        const d = vnorm(vadd(vscale(rad, Math.sin(o)), vscale(n, Math.cos(o))));
        const up = vnorm(vadd(vscale(rad, -Math.cos(o)), vscale(n, Math.sin(o))));
        petal(acc, vadd(c, vscale(rad, r * 0.08)), d, up, r * (1 - ring * 0.14) * (0.9 + rnd() * 0.2), r * 0.46, 0.6);
      }
    }
  };
  const heads: [V3, number, Acc][] = [];
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4;
    const e = 0.25 + (i / 15) * 1.25;
    const R = (0.24 + rnd() * 0.05) * k;
    heads.push([[Math.cos(a) * Math.cos(e) * R * 1.1, 0.1 * k + Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R * 1.1], (0.075 + rnd() * 0.022) * k, i % 3 === 1 ? warm : cream]);
  }
  for (const [c, r, acc] of heads) {
    bloom(acc, c, [c[0], c[1] - 0.02, c[2]], r);
    sweepTube(green, [[0, -0.06, 0], vscale(c, 0.55), c], 0.004, 4, [false, false]);
  }
  const leafAt = (acc: Acc, c: V3, d: V3, len: number, w: number): void => {
    const f = vnorm(d);
    const j: V3 = [(rnd() - 0.5) * 1.1, 0, (rnd() - 0.5) * 1.1]; // no two leaves lie in one plane
    const dn = j[0] * f[0] + j[2] * f[2];
    const up = vnorm([-f[0] * f[1] + j[0] - f[0] * dn, 1 - f[1] * f[1] + 0.05 - f[1] * dn, -f[2] * f[1] + j[2] - f[2] * dn]);
    petal(acc, c, f, up, len, w, -0.35);
  };
  // greenery filling between the heads and spilling over the rim
  for (let i = 0; i < 38; i++) {
    const a = i * 2.39996;
    const e = -0.25 + ((i * 7) % 38) / 38 * 1.35;
    const R = (0.16 + rnd() * 0.07) * k;
    const c: V3 = [Math.cos(a) * Math.cos(e) * R, 0.05 * k + Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R];
    leafAt(green, c, [Math.cos(a + (rnd() - 0.5) * 0.7), 0.25 + e * 0.5 + (rnd() - 0.5) * 0.5, Math.sin(a + (rnd() - 0.5) * 0.7)], (0.13 + rnd() * 0.07) * k, 0.032 * k);
  }
  // tall branches of autumn leaves
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39996 + 0.4;
    const L = (0.62 + rnd() * 0.3) * k;
    const lean = 0.3 + rnd() * 0.42;
    const pts = spline([0, 0.3, 0.62, 1].map((t): V3 => [Math.cos(a) * lean * L * t ** 1.3 + (rnd() - 0.5) * 0.03, L * t * (1 - 0.12 * t), Math.sin(a) * lean * L * t ** 1.3 + (rnd() - 0.5) * 0.03]), 4);
    sweepTube(twig, pts, (q) => lerp(0.0055, 0.0018, q / (pts.length - 1)) * k, 5, [false, true]);
    for (let j = 4; j < pts.length; j++) {
      for (let m = 0; m < 2; m++) {
        const b = j * 2.4 + m * 2.09;
        leafAt(warm, pts[j]!, [Math.cos(b + rnd()), rnd() * 1.3 - 0.45, Math.sin(b + rnd())], (0.05 + rnd() * 0.045) * k, 0.021 * k);
      }
    }
  }
}

// --------------------------------------------------------------------------------------------------- steam
/**
 * Tea steam: three soft wisps on crossed upright cards, scrolled by a tiny shader (no lights, additive-free alpha).
 * TODO(director, merge): builder G exports the finished steam from water.ts; swap it in here.
 */
export function steamPlaceholder(at: V3): THREE.Mesh {
  const g = new THREE.PlaneGeometry(0.075, 0.3, 1, 8);
  g.translate(0, 0.15, 0);
  const g2 = g.clone().rotateY(Math.PI / 2);
  const geo = new THREE.BufferGeometry();
  const cat = (n: string, s: number): THREE.BufferAttribute => {
    const A = g.getAttribute(n), B = g2.getAttribute(n);
    const out = new Float32Array((A.count + B.count) * s);
    out.set(A.array as Float32Array, 0);
    out.set(B.array as Float32Array, A.count * s);
    return new THREE.BufferAttribute(out, s);
  };
  geo.setAttribute('position', cat('position', 3));
  geo.setAttribute('normal', cat('normal', 3));
  geo.setAttribute('uv', cat('uv', 2));
  const n = g.getAttribute('position').count;
  const ix = Array.from(g.index!.array);
  geo.setIndex([...ix, ...ix.map((i) => i + n)]);
  const t = { value: 0 };
  const m = new THREE.ShaderMaterial({
    name: 'flagshipTeaSteam', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: t },
    vertexShader: 'varying vec2 vUv; uniform float uT; void main(){ vUv=uv; vec3 p=position; float k=uv.y*uv.y; p.x+=sin(uT*0.9+uv.y*5.)*0.022*k; p.z+=cos(uT*0.7+uv.y*4.)*0.018*k; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float uT;
      float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ float w=mix(0.10,0.42,vUv.y); float x=abs(vUv.x-.5)/w; float a=smoothstep(1.,0.,x)*smoothstep(0.,.12,vUv.y)*smoothstep(1.,.35,vUv.y);
      a*=0.35+0.9*n(vec2(vUv.x*5.,vUv.y*5.-uT*.8)); gl_FragColor=vec4(vec3(1.,.95,.88)*.85,a*.3); }`,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'flagship-tea-steam';
  mesh.position.set(...at);
  mesh.renderOrder = 3;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.userData.noShadow = true;
  mesh.userData.noBake = true;
  mesh.onBeforeRender = () => { t.value = (performance.now() / 1000) % 1000; };
  return mesh;
}

// --------------------------------------------------------------------------------------------------- luggage
export type Hide = 'leather' | 'leatherDark' | 'leatherOxblood' | 'trunkCanvas';
const HIDE_PART: Record<Hide, string> = { leather: 'furnLeather', leatherDark: 'trunkDark', leatherOxblood: 'trunkOxblood', trunkCanvas: 'trunkCanvas' };
export interface TrunkSpec {
  /** Width (x), height, depth (z, front at +z). */
  w: number;
  h: number;
  d: number;
  body: Hide;
  trim: Hide;
  /** Walnut slats across the front and lid. */
  slats?: number;
  straps?: boolean;
  /** Lid height as a fraction of h (the seam). */
  lid?: number;
}
/**
 * A steamer trunk: hide or waxed canvas over a box, edges bound in darker leather and nailed, brass corner caps, walnut
 * slats, a brass-lipped lid with a lock plate and two draw catches, leather end handles, optional buckled straps.
 */
export function trunk(ctx: ShellContext, p: Place, s: TrunkSpec): void {
  const body = loc(ctx, HIDE_PART[s.body], s.body, p);
  const trim = loc(ctx, HIDE_PART[s.trim], s.trim, p);
  const wood = loc(ctx, 'legs', 'flagshipWalnut', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const { w, h, d } = s;
  const x = w / 2, z = d / 2;
  body.shift = trim.shift = [p.at[0] * 1.7 + p.at[1], p.at[2] * 1.3];
  softBox(body, [0, h / 2, 0], [w, h, d], 0.012, { seg: 3, round: 2, omit: ['y-'] });
  const E = 0.0035; // binding thickness
  const B = 0.036; // binding width
  // bound edges: flat straps lapping each face of the twelve edges
  const flat = (acc: Acc, a: V3, b: V3, back: Face[]): void => box(acc, Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[2], b[2]), back);
  const ins = 0.004;
  for (const sz of [-1, 1]) {
    const bk: Face = sz > 0 ? 'z-' : 'z+';
    for (const y of [0, h - B]) flat(trim, [-x + ins, y + (y ? 0 : ins), sz * (z - 0.004)], [x - ins, y + B - (y ? ins : 0), sz * (z + E)], [bk]);
    for (const sx of [-1, 1]) flat(trim, [sx * (x - ins), B, sz * (z - 0.004)], [sx * (x - B), h - B, sz * (z + E)], [bk, 'y-', 'y+']);
  }
  for (const sx of [-1, 1]) {
    const bk: Face = sx > 0 ? 'x-' : 'x+';
    for (const y of [0, h - B]) flat(trim, [sx * (x - 0.004), y + (y ? 0 : ins), -z + ins], [sx * (x + E), y + B - (y ? ins : 0), z - ins], [bk]);
    for (const sz of [-1, 1]) flat(trim, [sx * (x - 0.004), B, sz * (z - ins)], [sx * (x + E), h - B, sz * (z - B)], [bk, 'y-', 'y+']);
  }
  for (const sz of [-1, 1]) flat(trim, [-x + ins, h - 0.004, sz * (z - ins)], [x - ins, h + E, sz * (z - B)], ['y-']);
  for (const sx of [-1, 1]) flat(trim, [sx * (x - ins), h - 0.004, -z + B], [sx * (x - B), h + E, z - B], ['y-', 'z-', 'z+']);
  // brass nails along the front and side bindings
  const nail = (c: V3, n: V3): void => dome(brass, c, n, 0.0048);
  const row = (a: V3, b: V3, n: V3): void => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const m = Math.max(2, Math.round(l / 0.055));
    for (let k = 0; k <= m; k++) nail([lerp(a[0], b[0], k / m), lerp(a[1], b[1], k / m), lerp(a[2], b[2], k / m)], n);
  };
  const c = 0.06;
  for (const y of [B / 2, h - B / 2]) row([-x + c, y, z + E], [x - c, y, z + E], [0, 0, 1]);
  for (const sx of [-1, 1]) {
    row([sx * (x - B / 2), c, z + E], [sx * (x - B / 2), h - c, z + E], [0, 0, 1]);
    for (const y of [B / 2, h - B / 2]) row([sx * (x + E), y, -z + c], [sx * (x + E), y, z - c], [sx, 0, 0]);
  }
  row([-x + c, h + E, z - B / 2], [x - c, h + E, z - B / 2], [0, 1, 0]);
  // corner caps
  const K = 0.052;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const yy of [0, 1]) {
    const cy = yy ? h - K / 2 + 0.005 : K / 2;
    block(brass, [sx * (x - K / 2 + 0.0055), cy, sz * (z - K / 2 + 0.0055)], [K, K, K], 0.009, yy ? [] : ['y-']);
  }
  // the lid: a brass lip round the seam, lock plate, two draw catches
  const yl = h * (1 - (s.lid ?? 0.3));
  for (const sz of [-1, 1]) flat(brass, [-x + B + 0.001, yl - 0.007, sz * (z - 0.002)], [x - B - 0.001, yl + 0.007, sz * (z + 0.004)], [sz > 0 ? 'z-' : 'z+', 'x-', 'x+']);
  for (const sx of [-1, 1]) flat(brass, [sx * (x - 0.002), yl - 0.007, -z + B + 0.001], [sx * (x + 0.004), yl + 0.007, z - B - 0.001], [sx > 0 ? 'x-' : 'x+', 'z-', 'z+']);
  block(brass, [0, yl - 0.022, z + 0.0065], [0.07, 0.085, 0.009], 0.003, ['z-']);
  dome(brass, [0, yl - 0.03, z + 0.011], [0, 0, 1], 0.011);
  for (const sx of [-1, 1]) {
    const xc = sx * x * (s.straps ? 0.36 : 0.62);
    block(brass, [xc, yl, z + 0.007], [0.036, 0.1, 0.01], 0.003, ['z-']);
    block(brass, [xc, yl + 0.012, z + 0.0145], [0.024, 0.05, 0.008], 0.003, ['z-']);
  }
  // slats
  const ns = s.slats ?? 0;
  for (let k = 0; k < ns; k++) {
    const y = lerp(0.1, h - 0.1, ns === 1 ? 0.32 : k / (ns - 1));
    if (Math.abs(y - yl) < 0.06) continue;
    cbox(wood, -x + B + 0.004, x - B - 0.004, y - 0.022, y + 0.022, z - 0.002, z + 0.011, 0.003, ['z-']);
    for (const sx of [-1, 1]) nail([sx * (x - B - 0.03), y, z + 0.011], [0, 0, 1]);
  }
  if (ns) for (const q of [-0.5, 0.5]) { cbox(wood, -x + B + 0.004, x - B - 0.004, h - 0.002, h + 0.011, q * d * 0.45 - 0.022, q * d * 0.45 + 0.022, 0.003, ['y-']); }
  // end handles: a leather loop in brass saddles
  for (const sx of [-1, 1]) {
    const y = Math.min(h * 0.52, yl - 0.07);
    for (const q of [-1, 1]) block(brass, [sx * (x + 0.008), y, q * 0.075], [0.016, 0.04, 0.026], 0.004, [sx > 0 ? 'x-' : 'x+']);
    sweepTube(trim, spline([[sx * (x + 0.012), y, -0.078], [sx * (x + 0.02), y - 0.012, -0.06], [sx * (x + 0.032), y - 0.034, 0], [sx * (x + 0.02), y - 0.012, 0.06], [sx * (x + 0.012), y, 0.078]], 5), (k) => 0.0075 + 0.003 * Math.sin((k / 20) * Math.PI), 8);
  }
  if (s.straps) for (const q of [-0.31, 0.31]) strap(ctx, p, s, q * w);
}

/** A leather strap round the front, lid and back of a case at x, with a brass buckle and its tongue. */
function strap(ctx: ShellContext, p: Place, s: { h: number; d: number; trim: Hide; slats?: number }, xc: number): void {
  const trim = loc(ctx, HIDE_PART[s.trim], s.trim, p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const o = s.slats ? 0.0135 : 0.0055;
  const hw = 0.019;
  const z = s.d / 2 + o;
  const y = s.h + o;
  const r = 0.02;
  const path: V2[] = [[z, 0.0], [z, y - r]];
  for (let k = 1; k <= 4; k++) { const a = (k / 4) * (Math.PI / 2); path.push([z - r + r * Math.cos(a), y - r + r * Math.sin(a)]); }
  path.push([0, y + 0.002], [-z + r, y]);
  for (let k = 1; k <= 4; k++) { const a = Math.PI / 2 + (k / 4) * (Math.PI / 2); path.push([-z + r + r * Math.cos(a), y - r + r * Math.sin(a)]); }
  path.push([-z, 0]);
  const T = 0.005;
  for (let k = 0; k + 1 < path.length; k++) {
    const [z0, y0] = path[k]!, [z1, y1] = path[k + 1]!;
    const l = Math.hypot(z1 - z0, y1 - y0) || 1;
    const n: V3 = [0, -(z1 - z0) / l, (y1 - y0) / l];
    const up = (a: V3): V3 => vadd(a, vscale(n, T));
    const A: V3 = [xc - hw, y0, z0], B: V3 = [xc + hw, y0, z0], C: V3 = [xc + hw, y1, z1], D: V3 = [xc - hw, y1, z1];
    trim.poly([up(A), up(B), up(C), up(D)], n);
    trim.poly([A, D, up(D), up(A)], [-1, 0, 0]);
    trim.poly([B, C, up(C), up(B)], [1, 0, 0]);
  }
  // buckle: a brass frame on the front
  const yb = s.h * 0.56;
  const zf = z + T + 0.002;
  const ring: V3[] = [[xc - 0.027, yb - 0.021, zf], [xc + 0.027, yb - 0.021, zf], [xc + 0.027, yb + 0.021, zf], [xc - 0.027, yb + 0.021, zf]];
  for (let k = 0; k < 4; k++) tube(brass, ring[k]!, ring[(k + 1) % 4]!, 0.0032, 6);
  tube(brass, [xc, yb - 0.02, zf + 0.002], [xc, yb + 0.022, zf + 0.002], 0.0024, 6);
  block(trim, [xc, yb - 0.058, z + T], [0.044, 0.014, 0.012], 0.003, ['z-']);
}

/** A small brass stud: five facets, its roundness in the normals. */
function dome(acc: Acc, c: V3, n: V3, r: number): void {
  const a: V3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const b: V3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const m = r > 0.008 ? 10 : 5;
  const rad = (k: number): V3 => { const t = (k / m) * Math.PI * 2; return vadd(vscale(a, Math.cos(t)), vscale(b, Math.sin(t))); };
  const top = vadd(c, vscale(n, r * 0.62));
  for (let k = 0; k < m; k++) {
    const n0 = vnorm(vadd(vscale(rad(k), 1.2), n)), n1 = vnorm(vadd(vscale(rad(k + 1), 1.2), n));
    acc.uvPoly([vadd(c, vscale(rad(k), r)), vadd(c, vscale(rad(k + 1), r)), top], [[0, 0], [0.01, 0], [0, 0.01]], n, [n0, n1, n]);
  }
}

/** A flat leather suitcase lying or standing (`up`), stitched corners, brass catches and a handle on its long edge. */
export function suitcase(ctx: ShellContext, p: Place, w: number, h: number, t: number, hide: Hide, corner: Hide): void {
  const body = loc(ctx, HIDE_PART[hide], hide, p);
  const trim = loc(ctx, HIDE_PART[corner], corner, p);
  const brass = loc(ctx, 'brass', 'brass', p);
  body.shift = [p.at[2] * 1.9, p.at[0] * 2.3];
  // standing: x width, y height, z thickness; the handle on top
  softBox(body, [0, h / 2, 0], [w, h, t], 0.022, { seg: 3, round: 3, crown: [0, 0, 0.004] });
  for (const sx of [-1, 1]) for (const yy of [0, 1]) {
    softBox(trim, [sx * (w / 2 - 0.032), yy ? h - 0.031 : 0.0325, 0], [0.069, 0.069, t + 0.006], 0.022, { seg: 1, round: 2 });
  }
  cbox(brass, -w / 2 + 0.07, w / 2 - 0.07, h - 0.001, h + 0.0027, -0.004, 0.004, 0.001, ['y-']);
  for (const sx of [-1, 1]) softBox(brass, [sx * w * 0.27, h + 0.0045, 0], [0.045, 0.012, 0.026], 0.004, { seg: 1, round: 1, omit: ['y-'] });
  sweepTube(trim, spline([[-0.062, h + 0.002, 0], [-0.056, h + 0.03, 0], [-0.03, h + 0.04, 0], [0.03, h + 0.04, 0], [0.056, h + 0.03, 0], [0.062, h + 0.002, 0]], 4), 0.0085, 8);
}

/** A round hat box: hide drum, banded lid, a strap handle. */
export function hatBox(ctx: ShellContext, p: Place, r: number, h: number, hide: Hide, band: Hide): void {
  const body = loc(ctx, HIDE_PART[hide], hide, p);
  const trim = loc(ctx, HIDE_PART[band], band, p);
  const brass = loc(ctx, 'brass', 'brass', p);
  turned(body, 0, 0, 0, [[r - 0.004, 0], [r, 0.004], [r, h - 0.055]], 40);
  turned(trim, 0, h - 0.06, 0, [[r, 0], [r + 0.005, 0.002], [r + 0.0055, 0.016]], 40);
  turned(body, 0, h - 0.044, 0, [[r + 0.0055, 0], [r + 0.0055, 0.036], [r + 0.001, 0.044], [r - 0.02, 0.049], [0, 0.053]], 40);
  turned(trim, 0, 0, 0, [[r + 0.001, 0.001], [r + 0.0045, 0.002], [r + 0.0045, 0.022], [r + 0.0005, 0.023]], 40);
  sweepTube(trim, spline([[-r * 0.5, h + 0.006, 0], [-r * 0.36, h + 0.03, 0], [0, h + 0.042, 0], [r * 0.36, h + 0.03, 0], [r * 0.5, h + 0.006, 0]], 5), 0.007, 8);
  for (const s of [-1, 1]) dome(brass, [s * r * 0.5, h + 0.0045, 0], [0, 1, 0], 0.012);
}

/** Folded travelling rugs. */
export function blankets(ctx: ShellContext, p: Place, n = 3): void {
  for (let k = 0; k < n; k++) {
    const q = loc(ctx, k % 2 ? 'cushionCamel' : 'cushionWool', k % 2 ? 'woolBorder' : 'wool', p);
    softBox(q, [0.004 * (k % 2), 0.032 + k * 0.058, 0], [0.42 - k * 0.012, 0.06, 0.32 - k * 0.01], 0.028, { crown: [0, 0.004, 0], seg: 3, round: 3, wobble: 0.003 });
  }
}

// --------------------------------------------------------------------------------------------------- trolley
export const TROLLEY = { w: 0.64, l: 1.12, deck: 0.24, h: 1.86 } as const;
/** The brass birdcage trolley: a carpeted deck on rubber wheels, four bowed posts meeting under a finial, a coat rail. */
export function trolley(ctx: ShellContext, p: Place): void {
  const brass = loc(ctx, 'brass', 'brass', p);
  const wood = loc(ctx, 'legs', 'flagshipWalnut', p);
  const wool = loc(ctx, 'cushionWool', 'wool', p);
  const tyre = loc(ctx, 'rubber', 'shadowGap', p);
  const { w, l, deck, h } = TROLLEY;
  const x = l / 2, z = w / 2;
  // deck: walnut board, brass bumper rail, carpet
  const rr = 0.1;
  const outline = (e: number, y: number): V3[] => {
    const out: V3[] = [];
    for (const [cx, cz, a0] of [[x - rr, z - rr, 0], [-x + rr, z - rr, 1], [-x + rr, -z + rr, 2], [x - rr, -z + rr, 3]] as const) {
      for (let k = 0; k <= 5; k++) {
        const a = (a0 + k / 5) * (Math.PI / 2);
        out.push([cx + (rr + e) * Math.cos(a), y, cz + (rr + e) * Math.sin(a)]);
      }
    }
    out.push(out[0]!);
    return out;
  };
  softBox(wood, [0, deck - 0.03, 0], [l, 0.036, w], 0.012, { seg: 4, round: 2 });
  sweepTube(brass, outline(0.012, deck - 0.03), 0.019, 12, [false, false], true);
  softBox(wool, [0, deck - 0.007, 0], [l - 0.07, 0.016, w - 0.07], 0.006, { seg: 5, round: 2, omit: ['y-'] });
  // wheels: two big, two casters
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const R = 0.085;
    const c: V3 = [sx * (x - 0.16), R, sz * (z - 0.075)];
    const ring = (r: number, a: number): V3 => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), c[2]];
    sweepTube(tyre, Array.from({ length: 25 }, (_, k) => ring(R - 0.013, (k / 24) * Math.PI * 2)), 0.013, 8, [false, false], true);
    tube(brass, [c[0], c[1], c[2] - 0.006], [c[0], c[1], c[2] + 0.006], R - 0.022, 24);
    tube(brass, [c[0], c[1], c[2] - 0.026], [c[0], c[1], c[2] + 0.026], 0.014, 12);
    for (const q of [-1, 1]) cbox(brass, c[0] - 0.014, c[0] + 0.014, R - 0.012, deck - 0.045, c[2] + q * 0.026 - 0.003, c[2] + q * 0.026 + 0.003, 0.001);
  }
  // birdcage: posts rise straight, then bow in to the crown
  const top: V3 = [0, h - 0.02, 0];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const bx = sx * (x - 0.05), bz = sz * (z - 0.05);
    const pts: V3[] = [[bx, deck - 0.01, bz], [bx, 0.75, bz], [bx, 1.28, bz]];
    for (let k = 1; k <= 12; k++) {
      const a = (k / 12) * (Math.PI / 2);
      pts.push([bx * Math.cos(a), 1.28 + (top[1] - 1.28) * Math.sin(a), bz * Math.cos(a)]);
    }
    sweepTube(brass, pts, 0.0145, 12, [false, false]);
    turned(brass, bx, deck, bz, [[0.03, 0], [0.028, 0.012], [0.0145, 0.02]], 16);
    turned(brass, bx, 1.26, bz, [[0.0145, 0], [0.02, 0.006], [0.02, 0.018], [0.0145, 0.024]], 14);
  }
  turned(brass, 0, h - 0.045, 0, [[0.0, 0], [0.032, 0.004], [0.036, 0.018], [0.03, 0.036], [0.014, 0.05], [0.012, 0.062], [0.026, 0.078], [0.029, 0.094], [0.022, 0.112], [0, 0.12]], 22);
  // the coat rail with a garment bag and two walnut hangers
  tube(brass, [-(x - 0.05), 1.27, 0], [x - 0.05, 1.27, 0], 0.0115, 12);
  for (const sx of [-1, 1]) tube(brass, [sx * (x - 0.05), 1.27, -(z - 0.05)], [sx * (x - 0.05), 1.27, z - 0.05], 0.0115, 12);
}
/** A long canvas garment bag on a hanger from a rail at height y. */
export function garmentBag(ctx: ShellContext, p: Place, y: number, len = 0.92): void {
  const c = loc(ctx, 'trunkCanvas', 'trunkCanvas', p);
  const brass = loc(ctx, 'brass', 'brass', p);
  const t = c.tile;
  surface(c, (u, v) => {
    const a = u * Math.PI * 2;
    const yy = y - 0.07 - v * len;
    const sh = v < 0.14 ? 0.05 + 0.2 * Math.sin((v / 0.14) * (Math.PI / 2)) : 0.25 + 0.015 * v;
    const th = (v < 0.1 ? 0.012 + 0.03 * (v / 0.1) : 0.042) * (1 + 0.25 * Math.sin(a * 5 + v * 3) * v);
    return [th * Math.cos(a), yy, sh * Math.sin(a)];
  }, 34, 16, { uv: (u, v) => [(v * len) / t, (u * 1.05) / t] });
  sweepTube(brass, spline([[0, y - 0.075, 0], [0, y - 0.03, 0], [0.0, y - 0.004, 0.017], [0, y + 0.015, 0], [0, y + 0.004, -0.014]], 5), 0.0028, 6);
}
