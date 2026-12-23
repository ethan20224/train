/**
 * What breaks through the Living Cavern's shell, as pure numbers (no three.js): the banyan on the east side and the wet cliff round the rain
 * vortex. Both are height fields over the shell itself: a patch of its stations unrolled to (u, y), u = metres along the wall, so roots and
 * ledges run round the room corners and into the apse without a seam. A value is an inset from the wall line like the shell's own
 * (src/metro/cavernShell.ts); where it is less than the skin's, the shell shows. Meshed in src/world/metro/cavern/{banyan,cliff}.ts.
 */
import { CAVERN, CAVERN_SHELL, PORTAL, VESPER } from '../layoutMetro';
import { STATIONS, apseRadius, noise2, rockRelief, shellInset } from './cavernShell';
import { walkSamples } from './walks';

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const ss = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const fbm = (x: number, y: number): number => noise2(x, y) * 0.55 + noise2(x * 2.03 + 7.1, y * 2.03 + 3.7) * 0.3 + noise2(x * 4.1 + 1.3, y * 4.1 + 9.2) * 0.15;
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const FLOOR = CAVERN.baseFloorY, TOP = -33.6;

// ---- patches of the shell, unrolled --------------------------------------------------------------------------------------------------------
export interface ReliefPoint { x: number; y: number; z: number; nx: number; nz: number }
export class WallPatch {
  /** u of every station of the patch. */
  readonly us: number[] = [0];
  readonly uMax: number;
  constructor(readonly from: number, readonly to: number) {
    const p = (i: number): [number, number] => { const q = STATIONS[i]!.at(-52); return [q.x + q.nx * 0.9, q.z + q.nz * 0.9]; };
    for (let i = from + 1; i <= to; i++) { const a = p(i - 1), b = p(i); this.us.push(this.us[this.us.length - 1]! + Math.hypot(a[0] - b[0], a[1] - b[1])); }
    this.uMax = this.us[this.us.length - 1]!;
  }
  private seek(u: number): { i: number; f: number } {
    let lo = 0, hi = this.us.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.us[m]! <= u) lo = m; else hi = m; }
    return { i: this.from + lo, f: clamp((u - this.us[lo]!) / Math.max(1e-6, this.us[hi]! - this.us[lo]!)) };
  }
  uOf(station: number): number { return this.us[clamp(Math.round(station) - this.from, 0, this.us.length - 1)]!; }
  stationOf(u: number): number { const { i, f } = this.seek(u); return Math.round(i + f); }
  /** Point of the wall line and its normal. */
  line(u: number, y: number): ReliefPoint {
    const { i, f } = this.seek(u), a = STATIONS[i]!.at(y), b = STATIONS[Math.min(this.to, i + 1)]!.at(y), nx = lerp(a.nx, b.nx, f), nz = lerp(a.nz, b.nz, f), l = Math.hypot(nx, nz) || 1;
    return { x: lerp(a.x, b.x, f), y, z: lerp(a.z, b.z, f), nx: nx / l, nz: nz / l };
  }
  point(u: number, y: number, inset: number): ReliefPoint { const p = this.line(u, y); return { ...p, x: p.x + p.nx * inset, z: p.z + p.nz * inset }; }
  skin(u: number, y: number): number { const { i, f } = this.seek(u); return lerp(shellInset(i, y), shellInset(Math.min(this.to, i + 1), y), f); }
  /** The skin with its folds bridged over: what a thick root or a slab of rock rests on. */
  envelope(u: number, y: number): number {
    let e = 0;
    for (let k = -3; k <= 3; k++) { const d = k * 0.42; e = Math.max(e, this.skin(u, clamp(y + d, FLOOR, TOP)) - 0.3 * d * d); }
    return e;
  }
}
const nearest = (x: number, z: number): number => STATIONS.reduce((b, s, i) => { const p = s.at(-60), q = STATIONS[b]!.at(-60); return Math.hypot(p.x - x, p.z - z) < Math.hypot(q.x - x, q.z - z) ? i : b; }, 0);

/** Distance to the nearest Vesper mouth (0 inside) of a point of an end wall. */
export function mouthDistance(x: number, z: number, y: number): number {
  if (Math.abs(x) < 57) return Infinity;
  const y0 = VESPER.railY - PORTAL.bedBelowRail, spring = y0 + PORTAL.h / 2;
  let d = Infinity;
  for (const tz of VESPER.trackZ) {
    const dz = Math.max(Math.abs(z - tz) - PORTAL.w / 2, 0);
    d = Math.min(d, y < spring ? dz : Math.max(0, Math.hypot(z - tz, (y - spring) * (PORTAL.w / PORTAL.h)) - PORTAL.w / 2));
  }
  return d;
}
/** Pull an inset back until the point stands clear of every boardwalk, stair and landing. */
const near = new Map<WallPatch, ReadonlyArray<{ x: number; y: number; z: number }>>();
function clearOfWalks(patch: WallPatch, u: number, y: number, inset: number, floor: number): number {
  let list = near.get(patch);
  if (!list) { const ws = walkSamples(); near.set(patch, (list = [...ws.ground, ...ws.air].filter((w) => Math.abs(w.x) > 38 && w.x > 0 === STATIONS[patch.from]!.at(-60).x > 0))); }
  const p = patch.line(u, y);
  let i = inset;
  for (let k = 0; k < 40 && i > floor; k++) {
    const x = p.x + p.nx * i, z = p.z + p.nz * i;
    if (!list.some((w) => y < w.y + 2.5 && y > w.y - 0.9 && Math.abs(w.x - x) < 1.6 && Math.hypot(w.x - x, w.z - z) < 1.6)) break;
    i -= 0.1;
  }
  return Math.max(i, floor);
}

// ---- the banyan ----------------------------------------------------------------------------------------------------------------------------
export const EAST_PATCH = new WallPatch(nearest(44.6, 54), nearest(41, 94));
/** u of the axis of the east wall (z = 74). */
export const EAST_U = EAST_PATCH.uOf(nearest(60, 74));
export interface RootCurve { u: number[]; y: number[]; r: number[]; seed: number }

const MOUTHS = VESPER.trackZ.map((z) => EAST_U + z - 74);
function growRoot(out: RootCurve[], rnd: () => number, u0: number, y0: number, r0: number, r1: number, lean: number, settle: number, len: number, kids: number): void {
  const step = 0.25, c: RootCurve = { u: [], y: [], r: [], seed: Math.floor(rnd() * 1e6) }, ph = rnd() * 6.28, ph2 = rnd() * 6.28, forks: Array<{ u: number; y: number; r: number; side: number; lean: number }> = [];
  let u = u0, y = y0, ang = lean, next = 3 + rnd() * 4;
  for (let s = 0; s <= len; s += step) {
    const t = s / len;
    // the ground flare; a root that reaches the floor runs on along it for a moment
    const foot = ss(FLOOR + 3.2, FLOOR, y), r = lerp(r0, r1, t ** 0.75) * (1 + 0.09 * Math.sin(s * 0.9 + ph) + 0.13 * (noise2(s * 0.5 + ph * 9, ph2) - 0.5)) * (1 + 0.45 * foot) * (t > 0.94 ? Math.sqrt(Math.max(0.02, (1 - t) / 0.06)) : 1);
    c.u.push(u); c.y.push(y); c.r.push(r);
    ang += (settle - ang) * 0.028 + 0.041 * (Math.sin(s * 0.55 + ph) * 0.6 + Math.sin(s * 0.23 + ph2)) * (0.3 + 0.7 * Math.min(1, 0.65 / r)); // the thick ones hold their line
    let du = Math.sin(ang) * step, dy = -Math.cos(ang) * step;
    for (const m of MOUTHS) { // round a tunnel, never across it
      const spring = VESPER.railY - PORTAL.bedBelowRail + PORTAL.h / 2, ex = u - m, ey = Math.max(0, y - spring), d = Math.hypot(ex, ey), need = PORTAL.w / 2 + r + 0.75;
      if (d < need + 2.4) { const k = clamp((need + 2.4 - d) / 2.4); du += (ex >= 0 ? 1 : -1) * k * step * 1.15; dy *= 1 - 0.6 * k * clamp(ey / need); if (d < need) dy += (ey / (d || 1)) * step * 0.5; }
    }
    u += du; y += dy;
    if (y < FLOOR - 0.1) break;
    if (u < 0.6 || u > EAST_PATCH.uMax - 0.6) break;
    if (s > next && kids > 0 && t < 0.8) { next = s + 3.5 + rnd() * 5; forks.push({ u, y, r, side: rnd() < 0.5 ? -1 : 1, lean: ang }); }
  }
  if (c.u.length > 6) out.push(c);
  for (const f of forks) {
    const q = 0.4 + rnd() * 0.28, open = 0.45 + rnd() * 0.75;
    growRoot(out, rnd, f.u, f.y, f.r * q, Math.max(0.1, f.r * q * 0.35), f.lean + f.side * open, f.side * (0.1 + rnd() * 0.35), 7 + rnd() * 17, kids - 1);
  }
}
let roots: RootCurve[] | null = null;
export function rootCurves(): readonly RootCurve[] {
  if (roots) return roots;
  const rnd = rng(7731), out: RootCurve[] = [];
  // the trunks, fused under the sky, leaning apart towards the floor: legs beside both tunnels and a sheaf between them
  for (const [du, r, lean, settle] of [[-11.5, 1.6, -0.5, -0.2], [-8.4, 2.1, -0.3, -0.24], [-5.0, 2.5, -0.14, -0.2], [-1.9, 2.7, -0.05, -0.02], [1.5, 2.6, 0.08, 0.05], [4.8, 2.6, 0.12, 0.2], [8.2, 2.1, 0.3, 0.26], [11.6, 1.6, 0.52, 0.2]] as const) growRoot(out, rnd, EAST_U + du, TOP, r, r * 0.4, lean, settle, 46, 2);
  // great laterals that run out along the wall, round the corners and down over the shell
  for (const [du, y, r, lean, settle, len] of [[-6, -37.5, 1.25, -1.45, -0.75, 44], [6.5, -37, 1.3, 1.42, 0.8, 46], [-5, -44, 1.05, -1.2, -0.55, 40], [5.5, -45.5, 1.0, 1.25, 0.5, 38], [-3.5, -52, 0.85, -1.15, -0.35, 30], [4.5, -53, 0.85, 1.2, 0.3, 30], [-8, -35, 0.8, -1.62, -1.0, 34], [8.5, -35.2, 0.8, 1.6, 1.05, 34]] as const) growRoot(out, rnd, EAST_U + du, y, r, r * 0.22, lean, settle, len, 1);
  return (roots = out);
}

const CELL = 1;
let cells: Map<number, number[]> | null = null;
const key = (a: number, b: number): number => a * 4096 + b;
function segCells(): Map<number, number[]> {
  if (cells) return cells;
  cells = new Map();
  rootCurves().forEach((c, ci) => { for (let i = 0; i + 1 < c.u.length; i++) {
    const r = Math.max(c.r[i]!, c.r[i + 1]!) * 1.05;
    for (let a = Math.floor((Math.min(c.u[i]!, c.u[i + 1]!) - r + 20) / CELL); a <= Math.floor((Math.max(c.u[i]!, c.u[i + 1]!) + r + 20) / CELL); a++) for (let b = Math.floor((-20 - Math.max(c.y[i]!, c.y[i + 1]!) - r) / CELL); b <= Math.floor((-20 - Math.min(c.y[i]!, c.y[i + 1]!) + r) / CELL); b++) {
      const k = key(a, b), l = cells!.get(k); if (l) l.push(ci, i); else cells!.set(k, [ci, i]);
    }
  } });
  return cells;
}
const smax = (a: number, b: number, k: number): number => { const m = Math.min(a, b); if (m <= 1e-4) return Math.max(a, b); const kk = k * ss(0, 0.2, m), h = Math.max(kk - Math.abs(a - b), 0) / kk; return Math.max(a, b) + (h * h * kk) / 4; };
/** Height of the fused roots over what they lie on. */
export function rootHeight(u: number, y: number): number {
  const list = segCells().get(key(Math.floor((u + 20) / CELL), Math.floor((-20 - y) / CELL)));
  if (!list) return 0;
  const cs = rootCurves(), best = new Map<number, { q: number; r: number; side: number; s: number }>();
  for (let k = 0; k < list.length; k += 2) {
    const ci = list[k]!, i = list[k + 1]!, c = cs[ci]!, ax = c.u[i]!, ay = c.y[i]!, dx = c.u[i + 1]! - ax, dy = c.y[i + 1]! - ay, t = clamp(((u - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy + 1e-9)), ox = u - ax - dx * t, oy = y - ay - dy * t;
    const r = lerp(c.r[i]!, c.r[i + 1]!, t), q = Math.hypot(ox, oy) / r, b = best.get(ci);
    if (q < 1 && (!b || q < b.q)) best.set(ci, { q, r, side: Math.sign(ox * dy - oy * dx), s: (i + t) * 0.25 });
  }
  let h = 0;
  for (const [ci, b] of [...best].sort((p, q) => p[0] - q[0])) {
    // long muscles down the big ones
    const flute = 1 + ss(0.45, 1.3, b.r) * 0.085 * Math.cos(b.q * b.side * 7.5 + cs[ci]!.seed + 0.5 * Math.sin(b.s * 0.45 + ci));
    h = smax(h, b.r * (1.02 + 0.4 * ss(0.9, 1.9, b.r)) * flute * (1 - b.q * b.q) ** 0.6, 0.34);
  }
  return h;
}
/** Where the shell has given way: dark earth and rock between the roots. 0 whole shell .. 1 open. */
export function breach(u: number, y: number): number {
  const d = u - EAST_U, w = 12.5 + 4.5 * ss(-62, -40, y) + 7 * (noise2(y * 0.21, 3.3 + Math.sign(d)) - 0.5) + 2.2 * (noise2(y * 0.8, 9 + Math.sign(d)) - 0.5);
  return ss(0.9, -0.5, Math.abs(d) - w) * ss(TOP - 0.2, TOP - 2.4, y);
}
/** Furthest a root may stand from the wall line: slim beside the trains and over the Crossing floor's edge, bold above. */
function eastCap(p: ReliefPoint, y: number): number {
  const flat = Math.abs(p.nx) > 0.98 && p.x > 59;
  return flat ? lerp(1.42, 5.4, ss(-66, -54, y)) : lerp(lerp(1.6, 2.6, ss(-64, -58, y)), 4.2, ss(0.8, 1, Math.abs(p.nx)) * ss(-60, -52, y));
}
export interface Relief { inset: number; /** 0 rock or earth .. 1 bark. */ root: number; skin: number }
export function eastRelief(u: number, y: number): Relief {
  const P = EAST_PATCH, p = P.line(u, y), skin = P.skin(u, y), env = P.envelope(u, y), h = rootHeight(u, y), open = breach(u, y);
  const rock = env + open * (0.12 + 0.55 * fbm(u * 0.33 + 4, y * 0.3)) - (1 - open) * 0.5;
  const bark = h > 0 ? env - 0.12 + h : -1, top = Math.max(rock, bark) + (h > 0 ? 0.12 * ss(0.35, 0, Math.abs(rock - bark)) : 0);
  const d = mouthDistance(p.x, p.z, y), rim = ss(0.35, 1.1, d);
  const cap = Math.max(skin + 0.02, eastCap(p, y));
  let i = top > cap - 0.3 ? cap - 0.3 + 0.3 * Math.tanh((top - cap + 0.3) / 0.3) : top;
  i = lerp(skin - 0.4, i, rim);
  if (i > skin && y < -62) i = clearOfWalks(P, u, y, i, skin - 0.3);
  return { inset: i, root: ss(-0.05, 0.16, bark - rock), skin };
}

// ---- the cliff round the rain vortex -----------------------------------------------------------------------------------------------------------
export const WEST_PATCH = new WallPatch(nearest(-46.5, 94), nearest(-45, 54));
export const WEST_U = WEST_PATCH.uOf(nearest(CAVERN_SHELL.vortex.x - 9, 74));
interface Bed { bw: number; off: number; shelf: number; lip: number; tilt: number; skew: number; zone: number }
const cliffBeds = (() => {
  const rnd = rng(7741), y: number[] = [FLOOR];
  for (;;) { const th = 2.3 + rnd() * 3.4, l = y[y.length - 1]!; if (TOP - l - th < 2.4) break; y.push(l + th); }
  y.push(TOP);
  return { y, b: y.slice(1).map((): Bed => ({ bw: 1.1 + rnd() * rnd() * 5 + rnd() * 1.2, off: rnd() * 40, shelf: 0.45 + rnd() * 0.6, lip: 0.6 + rnd() * 0.45, tilt: (rnd() - 0.5) * 0.1, skew: (rnd() - 0.5) * 1.4, zone: 6 + rnd() * 8 })) };
})();
/** Thin falls beside the great one: place along the wall (u), half width. They run over the ledges into the pool and the garden's spring. */
export const CASCADES = [
  { u: WEST_U - 9.6, half: 0.85, foot: CAVERN_SHELL.vortex.waterY }, { u: WEST_U - 14.2, half: 0.5, foot: CAVERN_SHELL.vortex.waterY },
  { u: WEST_U + 8.8, half: 0.6, foot: CAVERN_SHELL.vortex.waterY }, { u: WEST_U + 13.4, half: 1.0, foot: CAVERN_SHELL.vortex.waterY },
  { u: WEST_PATCH.uOf(nearest(-59, 57.4)), half: 1.15, foot: CAVERN_SHELL.spring.y },
] as const;
/** Beds of wet rock leaning out to a lip and stepping back over a mossy ledge. */
function beds(u: number, y: number): { d: number; ledge: number; bed: number } {
  const { y: Y, b } = cliffBeds, K = b.length;
  let lo = Y[0]!, hi = lo, k = 0, prev = lo;
  for (; k < K; k++) {
    const s = b[k]!, zq = u / s.zone + s.off, zi = Math.floor(zq), h = (i: number): number => noise2(i + 0.5, k * 7.3 + 0.5);
    const raw = Y[k + 1]! + (noise2(u * 0.11 + k * 17.3, k * 5.1) - 0.5) * 2.6 + (noise2(u * 0.55 + k * 3.7, k * 1.9) - 0.5) * 0.9 + (lerp(h(zi), h(zi + 1), ss(0.7, 1, zq - zi)) - 0.5) * 4.4 + s.tilt * (u - WEST_U);
    hi = k === K - 1 ? TOP + 0.5 : Math.max(raw, prev + 0.9); lo = prev;
    if (y < hi || k === K - 1) break;
    prev = hi;
  }
  const s = b[k]!, T = hi - lo, v = y - lo, q = (u + y * s.skew) / s.bw + s.off, i = Math.floor(q), blk = lerp(noise2(i + 0.37, k * 31 + 5.5), noise2(i + 1.37, k * 31 + 5.5), ss(0.55, 1, q - i));
  const lip = (0.12 + 1.15 * ss(0.12, 0.85, blk)) * s.lip * 1.45, sh = Math.min(s.shelf * (0.75 + 0.5 * blk), T * 0.42), face = lip * clamp(v / (T - sh)) ** 0.62, step = lip * (1 - ss(0, 1, (v - T + sh) / sh)), on = ss(T - sh - 0.35, T - sh + 0.35, v);
  return { d: lerp(face, step, on), ledge: on * ss(0.15, 0.7, lip), bed: k };
}
/** How much of the wall the cliff covers: whole round the apse, ragged where it breaks out of the shell. */
export function cliffMask(u: number, y: number): number {
  const e = Math.min(u, WEST_PATCH.uMax - u), side = u < WEST_U ? 1 : 2, ragged = 5.5 + 7 * (noise2(y * 0.16, side * 5.3) - 0.5) + 3 * (noise2(y * 0.62, side * 8.7) - 0.5) + 2.5 * ss(-50, -36, y);
  const top = TOP - 0.7 - 2.6 * noise2(u * 0.3, 41) * ss(6, 13, Math.abs(u - WEST_U));
  return ss(0, 1.6, e - ragged) * ss(top + 0.5, top - 0.7, y);
}
function westCap(p: ReliefPoint, y: number): number {
  const V = CAVERN_SHELL.vortex;
  if (p.x < CAVERN.transept.xMin - 0.3) return Math.max(0.35, apseRadius(y) - lerp(V.poolR + 0.62, 5.5, ss(-69.4, -63, y))); // over the pool, never into the water
  return lerp(1.5, 3.1, ss(-66.5, -58, y));
}
export interface CliffPoint { inset: number; skin: number; ledge: number; bed: number; cover: number }
export function westRelief(u: number, y: number): CliffPoint {
  const P = WEST_PATCH, p = P.line(u, y), skin = P.skin(u, y), m = cliffMask(u, y);
  if (m <= 0) return { inset: skin - 0.5, skin, ledge: 0, bed: 0, cover: 0 };
  const env = P.envelope(u, y), b = beds(u, y), big = 1.7 * (fbm(u * 0.085 + 11, y * 0.07) - 0.38), chip = 0.95 * (rockRelief(u * 0.8 + 60, y * 0.85) - 0.42) + 0.16 * (fbm(u * 0.9 + 3, y * 1.1) - 0.5) + 0.09 * (noise2(u * 3.1, y * 2.7) - 0.5) - 0.13 * (1 - ss(0, 0.09, Math.abs(noise2(u * 0.75 + 5, y * 0.11) - 0.5)));
  let notch = 1;
  for (const c of CASCADES) notch -= 0.42 * Math.exp(-(((u - c.u) / (c.half + 0.55)) ** 2));
  let i = env + 0.22 + Math.max(-0.12, big) + b.d * notch + chip;
  const cap = westCap(p, y);
  if (i > cap - 0.35) i = cap - 0.35 + 0.35 * Math.tanh((i - cap + 0.35) / 0.35);
  i = lerp(skin - 0.5, i, m * ss(0.4, 1.15, mouthDistance(p.x, p.z, y)));
  if (i > skin && y < -62) i = clearOfWalks(P, u, y, i, skin - 0.3);
  return { inset: i, skin, ledge: b.ledge, bed: b.bed, cover: m };
}

/** True where roots or rock cover the skin at a station and height: nothing is planted on the shell there. */
export function covered(station: number, y: number): boolean {
  if (station >= EAST_PATCH.from && station <= EAST_PATCH.to) { const r = eastRelief(EAST_PATCH.uOf(station), y); return r.inset > r.skin + 0.05; }
  if (station >= WEST_PATCH.from && station <= WEST_PATCH.to) { const r = westRelief(WEST_PATCH.uOf(station), y); return r.inset > r.skin + 0.05; }
  return false;
}
