/**
 * The Living Cavern shell as pure numbers (no three.js, so Node tests read it): a loft round the cross plan. Every station of the plan has a
 * section curve (inset from the wall line into the cavern, height). A section has four folds; a fold is a light cove (upper skin proud over a
 * wide glowing band), a terrace (lower skin proud, a planted bed with a water channel) or pinched shut, and glides between the three along the
 * plan. The top is a quarter-ellipse vault that rolls into the glowing rim of the sky. Meshed in src/world/metro/shell.ts.
 */
import { CAVERN, CAVERN_SHELL as CS, CROSS_OUTLINE, MERIDIAN, PORTAL, SHELL, SHELTER, SKY, VESPER } from '../layoutMetro';
import { walkSamples } from './walks';

export type P2 = readonly [number, number];
const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ---- section parameters ------------------------------------------------------------------------------------------------------
/** Heights are world y, insets are metres from the wall line into the cavern. */
export interface Section {
  /** Fold heights, low to high, and what each fold is: 1 light cove, 0 pinched shut, -1 terrace. Height of the glowing band of a cove. */
  F: readonly [number, number, number, number]; m: readonly [number, number, number, number]; g: readonly [number, number, number, number];
  /** Inset at the foot and head of the five skins between the folds (head of the top one = `C`). */
  B: readonly [number, number, number, number, number]; T: readonly [number, number, number, number];
  /** Belly of the four lower skins. */
  G: readonly [number, number, number, number];
  /** Top skin: it reaches inset `C` at `yf`, keeps it to `yc`, then vaults to the rim (`Ri`, `yl`). */
  C: number; yf: number; yc: number; Ri: number; yl: number;
}
const pack = (s: Section): number[] => [...s.F, ...s.m, ...s.g, ...s.B, ...s.T, ...s.G, s.C, s.yf, s.yc, s.Ri, s.yl];
const unpack = (v: readonly number[]): Section => ({
  F: v.slice(0, 4) as never, m: v.slice(4, 8) as never, g: v.slice(8, 12) as never, B: v.slice(12, 17) as never, T: v.slice(17, 21) as never,
  G: v.slice(21, 25) as never, C: v[25]!, yf: v[26]!, yc: v[27]!, Ri: v[28]!, yl: v[29]!,
});

/** Long walls of the nave arms: four planted terraces stepping back as they climb. */
const ARM: Section = {
  F: [-64.7, -57.2, -49.2, -41.1], m: [-1, -1, -1, -1], g: [0.7, 0.7, 0.7, 0.7],
  B: [3.7, 2.6, 1.75, 0.95, 0.3], T: [4.7, 3.9, 3.05, 2.15], G: [0.1, 0.12, 0.12, 0.08], C: 0.45, yf: -38.6, yc: -37.6, Ri: 2.7, yl: -33.45,
};
/** Transept walls: one wide, almost level band of light between two calm skins, a green terrace above it. */
const TRANS: Section = {
  F: [-66.6, -58.2, -49.8, -42.0], m: [0, 1, -1, 0], g: [0.6, 1.5, 0.7, 0.6],
  B: [0.1, 0.65, 1.75, 0.95, 1.35], T: [0.45, 0.85, 2.3, 1.2], G: [0, 0, 0.1, 0.05], C: 1.45, yf: -39.8, yc: -39.0, Ri: 3.9, yl: -33.5,
};
/** Rock corners between nave and transept: great rounded piers, their folds nearly shut while terrace turns into light. */
const PIER: Section = {
  F: [-65.6, -57.8, -49.5, -41.5], m: [0, 0, 0, 0], g: [0.6, 1.2, 0.6, 0.7],
  B: [1.7, 1.9, 1.8, 1.5, 1.5], T: [1.9, 1.8, 1.5, 1.45], G: [0.1, 0.15, 0.1, 0.05], C: 1.5, yf: -39.6, yc: -38.4, Ri: 2.35, yl: -33.45,
};
/** East end wall: one calm swelling skin, its folds shut; the banyan (src/metro/cavernRelief.ts) breaks through it. */
const EAST: Section = {
  F: [-62.6, -55.0, -47.4, -40.6], m: [0, 0, 0, 0], g: [0.6, 0.6, 0.6, 0.6],
  B: [0.6, 0.65, 0.85, 1.05, 1.3], T: [0.65, 0.85, 1.05, 1.25], G: [0, 0.05, 0.05, 0.05], C: 1.4, yf: -38.4, yc: -38.0, Ri: 3.4, yl: -33.5,
};
/** West end wall beside the apse (the transept's band dies away into the cliff), and inside it: bare folds behind the wet rock. */
const WEST: Section = {
  F: [-63.6, -58.1, -49.9, -41.8], m: [0, 0, 0, 0], g: [0.6, 1.5, 0.7, 0.6],
  B: [0.5, 0.55, 0.7, 0.8, 0.9], T: [0.55, 0.7, 0.8, 0.9], G: [0.05, 0, 0.05, 0], C: 1.0, yf: -39.6, yc: -39.0, Ri: 3.4, yl: -33.5,
};
const APSE: Section = {
  F: [-64.8, -57.6, -49.8, -42.0], m: [0, 0, 0, 0], g: [0.7, 0.9, 1.0, 0.7],
  B: [0.12, 0.2, 0.35, 0.5, 0.7], T: [0.2, 0.35, 0.5, 0.7], G: [0, 0, 0, 0.05], C: 0.9, yf: -40.0, yc: -39.8, Ri: 3.7, yl: -33.5,
};
/** South end wall (map and Meridian mouths) at its middle, and its corners. */
const SOUTH: Section = {
  F: [-65.2, -58.2, -51.2, -41.45], m: [0, 1, 0, 0], g: [0.6, 1.5, 0.6, 0.3],
  B: [0.6, 0.95, 1.7, 0.9, 0.35], T: [0.8, 1.0, 1.0, 0.35], G: [0.1, 0.05, 0.1, 0.12], C: 0.35, yf: -40.9, yc: -33.7, Ri: 1.7, yl: -32.95,
};
/** North end wall: a long shut eyelid over the command gallery's slot, one wide band of light as its lower lash line. */
const NORTH: Section = {
  F: [-65.2, -58.2, -51.2, -40.8], m: [0, 1, 0, 1], g: [0.6, 1.5, 0.6, 1.25],
  B: [0.6, 0.95, 1.7, 0.9, 1.15], T: [0.8, 1.0, 1.0, 0.45], G: [0.1, 0.05, 0.1, 0.12], C: 0, yf: -37.4, yc: -35.35, Ri: 3.1, yl: -33.3,
};
const with_ = (s: Section, p: Partial<Section>): Section => ({ ...s, ...p });

// ---- plan ----------------------------------------------------------------------------------------------------------------------
/** The cross's walls in CROSS_OUTLINE order (wall i runs from corner i to i + 1; the cavern is on its left). */
export const WALLS = CROSS_OUTLINE.map((a, i) => {
  const b = CROSS_OUTLINE[(i + 1) % CROSS_OUTLINE.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), t: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return { a, b, L, t, n: [-t[1], t[0]] as P2 };
});
export const W = { south: 0, armSE: 1, transSE: 2, east: 3, transNE: 4, armNE: 5, north: 6, armNW: 7, transNW: 8, west: 9, transSW: 10, armSW: 11 } as const;
export const ARMS: readonly number[] = [W.armSE, W.armNE, W.armNW, W.armSW];

/** Plan radius of a room corner at height y: generous, but tight beside the map, which fills its wall from corner to corner. */
export function cornerRadius(corner: number, y: number): number {
  if (corner === 0 || corner === 1) return lerp(6, 0.75, smooth(-47.5, -42.0, y));
  if (corner === 6 || corner === 7) return 6;
  return lerp(4.6, 7, smooth(-63, -54, y));
}
const isRoom = (corner: number): boolean => [0, 1, 3, 4, 6, 7, 9, 10].includes(corner);
/** Plan radius of the apse at height y. */
export const apseRadius = (y: number): number => lerp(CS.apse.rFoot, CS.apse.rTop, smooth(CS.apse.y[0], CS.apse.y[1], y));
const Y_NOM = -60;

interface Station {
  /** Loft coordinate (section parameters are keyed on it). */
  readonly s: number;
  /** Wall this station is a straight part of, or -1 in corners and the apse. */
  readonly wall: number;
  /** Point on the wall line, unit normal into the cavern and coordinate along the wall at height y. */
  at(y: number): { x: number; z: number; nx: number; nz: number; a: number };
}

const LEN = { room: 6, pier: 4, jamb: 3, arc: 18 } as const;
/** Spacing of the stations on straight walls (m). */
export const PITCH = 0.95;

const S0: number[] = [];
interface Straight { wall: number; s0: number; a0(y: number): number; a1(y: number): number }
const straights: Straight[] = [];

export const STATIONS: readonly Station[] = (() => {
  const out: Station[] = [];
  let s = 0;
  const straight = (wall: number, a0: (y: number) => number, a1: (y: number) => number): void => {
    const w = WALLS[wall]!, n0 = a0(Y_NOM), n1 = a1(Y_NOM), n = Math.max(2, Math.round((n1 - n0) / PITCH)), base = s;
    straights.push({ wall, s0: base - n0, a0, a1 });
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      out.push({ s: base + f * (n1 - n0), wall, at: (y) => { const a = lerp(a0(y), a1(y), f); return { x: w.a[0] + w.t[0] * a, z: w.a[1] + w.t[1] * a, nx: w.n[0], nz: w.n[1], a }; } });
    }
    s = base + n1 - n0;
  };
  const fan = (np: P2, nq: P2, at: (y: number) => P2, R: (y: number) => number, len: number, n: number): void => {
    for (let i = 1; i < n; i++) {
      const th = (i / n) * (Math.PI / 2), nx = np[0] * Math.cos(th) + nq[0] * Math.sin(th), nz = np[1] * Math.cos(th) + nq[1] * Math.sin(th);
      out.push({ s: s + (i / n) * len, wall: -1, at: (y) => { const c = at(y), r = R(y); return { x: c[0] + (np[0] + nq[0] - nx) * r, z: c[1] + (np[1] + nq[1] - nz) * r, nx, nz, a: NaN }; } });
    }
    s += len;
  };
  const zero = (): number => 0;
  for (let w = 0; w < WALLS.length; w++) {
    const wall = WALLS[w]!, r0 = isRoom(w) ? (y: number) => cornerRadius(w, y) : zero, e = (w + 1) % WALLS.length, r1 = isRoom(e) ? (y: number) => cornerRadius(e, y) : zero;
    S0[w] = s - r0(Y_NOM);
    if (w !== W.west) straight(w, r0, (y) => wall.L - r1(y));
    else {
      const V = CS.vortex, mid = CAVERN.transept.zMax - V.z, X = CAVERN.transept.xMin;
      straight(w, r0, (y) => mid - apseRadius(y));
      fan([1, 0], [0, -1], (y) => [X, V.z + apseRadius(y)], zero, 2.5, 7);
      const jamb = (sgn: 1 | -1, i: number): Station => ({ s: s + (i / 3) * LEN.jamb, wall: -1, at: (y) => ({ x: lerp(X, V.x, sgn > 0 ? i / 3 : 1 - i / 3), z: V.z + sgn * apseRadius(y), nx: 0, nz: -sgn, a: NaN }) });
      for (let i = 0; i <= 3; i++) out.push(jamb(1, i));
      s += LEN.jamb;
      const N = 30;
      for (let i = 1; i < N; i++) {
        const th = (i / N) * Math.PI, dx = -Math.sin(th), dz = Math.cos(th);
        out.push({ s: s + (i / N) * LEN.arc, wall: -1, at: (y) => ({ x: V.x + dx * apseRadius(y), z: V.z + dz * apseRadius(y), nx: -dx, nz: -dz, a: NaN }) });
      }
      s += LEN.arc;
      for (let i = 0; i <= 3; i++) out.push(jamb(-1, i));
      s += LEN.jamb;
      fan([0, 1], [1, 0], (y) => [X, V.z - apseRadius(y)], zero, 2.5, 7);
      straight(w, (y) => mid + apseRadius(y), (y) => wall.L - r1(y));
    }
    const next = WALLS[e]!;
    if (isRoom(e)) fan(wall.n, next.n, () => wall.b, r1, LEN.room, 9); else fan(wall.n, next.n, () => wall.b, zero, LEN.pier, 11);
  }
  (S0 as number[] & { total?: number }).total = s;
  return out;
})();
export const PERIMETER = (S0 as number[] & { total?: number }).total!;

const straightsOf = WALLS.map((_, w) => straights.filter((q) => q.wall === w));
/** Loft coordinate of a point `a` along a wall at height y. */
function sAt(wall: number, a: number, y: number): number {
  const list = straightsOf[wall]!;
  const q = list.length === 1 || a < WALLS[wall]!.L / 2 ? list[0]! : list[1]!;
  const n0 = q.a0(Y_NOM), n1 = q.a1(Y_NOM), a0 = q.a0(y), a1 = q.a1(y);
  return q.s0 + n0 + ((a - a0) / (a1 - a0)) * (n1 - n0);
}

// ---- keys along the plan ----------------------------------------------------------------------------------------------------------
const keyed: Array<{ s: number; v: number[] }> = (() => {
  const out: Array<{ s: number; v: number[] }> = [];
  const put = (wall: number, a: number, sec: Section): void => { out.push({ s: sAt(wall, a, Y_NOM), v: pack(sec) }); };
  const F = (...v: [number, number, number, number]): Section['F'] => v;
  // south end: middle, corners (slim beside the map)
  put(W.south, 20, SOUTH);
  const SC = with_(SOUTH, { F: F(-65.0, -57.8, -50.2, -41.45), m: [0, 0.4, 0, 0], B: [1.6, 1.8, 1.6, 0.8, 0.35], T: [1.7, 1.6, 0.8, 0.35], Ri: 0.62 });
  put(W.south, 6.5, with_(SOUTH, { Ri: 1.0 })); put(W.south, 33.5, with_(SOUTH, { Ri: 1.0 }));
  const north = with_(NORTH, { F: F(-65.0, -57.8, -50.0, -41.1), m: [0, 0.4, 0, 0.45], B: [1.7, 1.8, 1.7, 1.2, 1.3], T: [1.8, 1.7, 1.1, 0.9], C: 0.9, yf: -38.6, yc: -37.2, Ri: 3.0 });
  put(W.north, 20, with_(NORTH, { F: F(-65.2, -58.0, -51.0, -40.3), Ri: 2.7 }));
  for (const a of [9.8, 30.2]) put(W.north, a, with_(NORTH, { Ri: 3.7 }));
  put(W.north, 6.3, with_(NORTH, { C: 0.35, yc: -36.2 })); put(W.north, 33.7, with_(NORTH, { C: 0.35, yc: -36.2 }));
  // the four long walls; `a` measured from the end wall
  for (const [w, fromStart, end] of [[W.armSE, true, SC], [W.armSW, false, SC], [W.armNE, false, north], [W.armNW, true, north]] as const) {
    const at = (a: number, sec: Section): void => put(w, fromStart ? a : WALLS[w]!.L - a, sec), so = end === SC;
    at(so ? 0.9 : 6.2, end);
    if (so) at(2.6, with_(SC, { Ri: 0.9, B: [2.3, 2.0, 1.7, 0.8, 0.35], T: [2.5, 2.0, 1.0, 0.4] }));
    at(so ? 7.5 : 11, with_(ARM, { F: F(-65.0, -57.5, -49.5, -41.4) }));
    at(17, ARM);
    at(24, with_(ARM, { F: F(-64.2, -56.7, -48.7, -40.7), B: [3.7, 2.8, 1.9, 1.05, 0.35], T: [4.8, 4.05, 3.15, 2.2] }));
    at(30, with_(ARM, { F: F(-64.8, -57.2, -49.0, -41.0), m: [-0.9, -0.9, -0.9, -0.9], B: [3.0, 2.4, 1.9, 1.3, 0.8], T: [3.4, 3.0, 2.4, 2.0], C: 0.9 }));
    at(33.9, with_(PIER, { m: [-0.45, -0.45, -0.45, -0.45], B: [2.1, 1.9, 1.7, 1.4, 1.2], T: [2.3, 2.2, 1.9, 1.7] }));
  }
  // transept walls; `a` measured from the pier
  for (const [w, fromStart, west] of [[W.transSE, true, false], [W.transNE, false, false], [W.transNW, true, true], [W.transSW, false, true]] as const) {
    const at = (a: number, sec: Section): void => put(w, fromStart ? a : WALLS[w]!.L - a, sec);
    at(0.1, with_(PIER, { m: [0, 0.3, -0.2, 0] }));
    at(5.5, with_(TRANS, { Ri: 3.2, B: [0.3, 0.8, 1.75, 1.0, 1.4], T: [0.6, 0.9, 2.2, 1.25] }));
    at(15, TRANS);
    at(24, with_(TRANS, { F: F(-66.6, -58.5, -50.2, -42.4), Ri: 4.5 }));
    at(33, with_(TRANS, { m: west ? [0, 1, -0.3, 0] : [-0.2, 0.4, -1, 0], Ri: 4.1 }));
  }
  // end walls
  for (const a of [7.4, 20, 32.6]) put(W.east, a, a === 20 ? with_(EAST, { Ri: 3.8 }) : EAST);
  for (const a of [7.6, 32.4]) put(W.west, a, WEST);
  for (const a of [12.4, 27.6]) put(W.west, a, with_(WEST, { B: [0.4, 0.5, 0.6, 0.7, 0.8], T: [0.5, 0.6, 0.7, 0.8], Ri: 3.8 }));
  const V = STATIONS.filter((q) => q.wall < 0 && q.at(Y_NOM).x < CAVERN.transept.xMin - 0.5).map((q) => q.s);
  const v0 = Math.min(...V), v1 = Math.max(...V);
  for (const f of [0.1, 0.5, 0.9]) out.push({ s: lerp(v0, v1, f), v: pack(f === 0.5 ? with_(APSE, { F: F(-65.3, -58.2, -50.4, -42.5) }) : APSE) });
  return out.sort((a, b) => a.s - b.s);
})();

/** Periodic monotone cubic through the keys (no overshoot, so a cap in the keys stays a cap). */
const slopes: number[][] = (() => {
  const n = keyed.length, ch = keyed[0]!.v.length, out = keyed.map(() => new Array<number>(ch).fill(0));
  const ds = (i: number): number => (i + 1 < n ? keyed[i + 1]!.s - keyed[i]!.s : keyed[0]!.s + PERIMETER - keyed[i]!.s);
  for (let c = 0; c < ch; c++) for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n, q = (i + 1) % n, h0 = ds(p), h1 = ds(i), d0 = (keyed[i]!.v[c]! - keyed[p]!.v[c]!) / h0, d1 = (keyed[q]!.v[c]! - keyed[i]!.v[c]!) / h1;
    if (d0 * d1 > 0) { const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; out[i]![c] = (w1 + w2) / (w1 / d0 + w2 / d1); }
  }
  return out;
})();
export function sectionAt(s0: number): Section {
  const s = ((s0 % PERIMETER) + PERIMETER) % PERIMETER, n = keyed.length;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (keyed[k]!.s <= s) i = k;
  if (s < keyed[0]!.s) i = n - 1;
  const j = (i + 1) % n, a = keyed[i]!, b = keyed[j]!, h = j > i ? b.s - a.s : b.s + PERIMETER - a.s, u = (s >= a.s ? s - a.s : s + PERIMETER - a.s) / h;
  const h00 = (1 + 2 * u) * (1 - u) ** 2, h10 = u * (1 - u) ** 2, h01 = u * u * (3 - 2 * u), h11 = u * u * (u - 1);
  return unpack(a.v.map((v, c) => h00 * v + h10 * h * slopes[i]![c]! + h01 * b.v[c]! + h11 * h * slopes[j]![c]!));
}

// ---- section curve -----------------------------------------------------------------------------------------------------------------
/** One vertex of a section: inset, height, light of its own (0..1), light washing over it (0..1), planted soil (0..1). */
export interface Row { i: number; y: number; core: number; wash: number; soil: number; t: number }
const RIB = 9, VAULT = 9, ROLL = 5;
/** Inside radius of the rim roll. */
const ROLL_R = 0.34;

/** Section curve from under the floor to the sky plane. Every section has the same number of rows. */
export function sectionRows(p: Section): Row[] {
  const rows: Row[] = [];
  const yFoot = CAVERN.baseFloorY - 0.12;
  const put = (i: number, y: number, core = 0, soil = 0): void => { rows.push({ i, y, core, wash: 0, soil, t: 0 }); };
  const ends: Array<{ y0: number; y1: number }> = [];
  const folds = p.F.map((F, k) => {
    const T = p.T[k]!, B = p.B[k + 1]!, g = p.g[k]!, w = Math.abs(p.m[k]!), M = (T + B) / 2, e = w * w * (3 - 2 * w);
    const pinch: Row[] = Array.from({ length: 9 }, (_, j) => ({ i: lerp(T, B, smooth(0, 8, j)), y: F - 0.3 + ((g + 0.9) * j) / 8, core: 0, wash: 0, soil: 0, t: 0 }));
    const r = Math.min(0.26, Math.max(0.06, (B - T) * 0.35));
    const cove: Array<[number, number, number, number]> = [
      [T, F - 0.3, 0, 0], [T, F, 0.55, 0], [T - 0.06, F + 0.03, 1, 0], [T - 0.16, F + g * 0.55, 1, 0], [T - 0.1, F + g, 0.85, 0],
      [M, F + g + 0.02, 0.42, 0], [B - r, F + g + 0.03, 0.12, 0], [B, F + g + 0.03 + r, 0, 0], [B, F + g + 0.6, 0, 0],
    ];
    const dT = T - B;
    const shelf: Array<[number, number, number, number]> = [
      [T, F - 0.42, 0, 0], [T - 0.015, F - 0.1, 0, 0], [T - 0.13, F, 0, 0], [T - 0.25, F - 0.09, 0, 0], [T - 0.27, F - 0.4, 0, 0.5],
      [T - Math.min(0.85, dT * 0.55), F - 0.4, 0, 1], [B + 0.05, F - 0.22, 0.25, 1], [B, F - 0.08, 0.85, 0], [B, F + 0.6, 0.12, 0],
    ];
    const to = p.m[k]! >= 0 ? cove : shelf;
    const out = pinch.map((q, j): Row => ({ i: lerp(q.i, to[j]![0], e), y: lerp(q.y, to[j]![1], e), core: to[j]![2] * e, wash: 0, soil: to[j]![3] * e, t: 0 }));
    ends.push({ y0: out[0]!.y, y1: out[8]!.y });
    return out;
  });
  // skins below, between and above the folds
  let y0 = yFoot;
  for (let k = 0; k < 4; k++) {
    const y1 = ends[k]!.y0, B = p.B[k]!, i0 = k === 0 ? B : folds[k - 1]![8]!.i, i1 = folds[k]![0]!.i;
        // under a terrace the skin stays back and then swells out as the belly of the planter; under a cove it simply leans over
    const ledge = smooth(0.2, 0.9, -p.m[k]!);
    for (let r = k === 0 ? 0 : 1; r < RIB; r++) { const t = 1 - (1 - r / RIB) ** (1 + 0.55 * ledge); put(lerp(i0, i1, lerp(smooth(0, 1, t), smooth(0.74, 1.04, t), ledge)) + p.G[k]! * 4 * t * (1 - t), lerp(y0, y1, t)); }
    rows.push(...folds[k]!);
    y0 = ends[k]!.y1;
  }
  const i0 = folds[3]![8]!.i, yc = Math.max(p.yc, y0 + 0.3), yf = clamp(p.yf, y0 + 0.2, yc);
  for (let r = 1; r <= 4; r++) { const y = lerp(y0, yf, r / 4); put(lerp(i0, p.C, smooth(y0, yf, y)), y); }
  for (let r = 1; r <= 4; r++) put(p.C, lerp(yf, yc, r / 4));
  for (let r = 1; r <= VAULT; r++) { const th = (r / VAULT) * (Math.PI / 2); put(p.C + (p.Ri - p.C) * (1 - Math.cos(th)), yc + (p.yl - yc) * Math.sin(th)); }
  for (let r = 1; r <= ROLL; r++) { const th = (r / ROLL) * Math.PI; put(p.Ri + ROLL_R * Math.sin(th), p.yl + ROLL_R * (1 - Math.cos(th)), smooth(0.12, 0.5, r / ROLL)); }
  put(Math.max(0.02, p.Ri - 0.7), Math.min(SKY.y - 0.05, p.yl + 2 * ROLL_R + 0.25), 1);
  put(0, SKY.y + 0.015, 0.4);
  // wash: light spilled by the folds and the rim, falling off with distance along the skin
  const lit = [...p.F.map((F, k) => ({ y: F + (p.m[k]! > 0 ? p.g[k]! * 0.5 : 0.1), k: Math.abs(p.m[k]!) * (p.m[k]! > 0 ? 1 : 0.8), up: p.m[k]! < 0 })), { y: p.yl, k: 0.9, up: false }];
  let len = 0;
  rows.forEach((r, j) => {
    if (j > 0) len += Math.hypot(r.i - rows[j - 1]!.i, r.y - rows[j - 1]!.y);
    r.t = len;
    let w = 0;
    for (const l of lit) { const d = r.y - l.y; w += l.k * Math.exp(-Math.abs(d) / (d > 0 === l.up ? 2.6 : 1.5)); }
    r.wash = Math.min(1, w);
  });
  return rows;
}
export const ROWS = sectionRows(ARM).length;

// ---- flat bays: stone that is really a door, a locker or the command gallery's visor ----------------------------------------------------
const course = (n: number): number => CAVERN.baseFloorY + SHELL.plinthH + n * SHELL.courseH;
export interface LeafRect { id: string; wall: number; x0: number; x1: number; y0: number; y1: number; z: number; out: 1 | -1; a0: number; a1: number }
/** Rectangles of the shelter cut out of the shell (ids and sizes are used by world/metro/shelter). */
export const LEAVES: readonly LeafRect[] = (() => {
  const { slot } = SHELTER.gallery, h = SHELTER.hidden, S = CAVERN.transept.zMin, N = CAVERN.transept.zMax, y0 = course(h.courses[0]), y1 = course(h.courses[1]);
  const mk = (id: string, x0: number, x1: number, a: number, b: number, z: number, out: 1 | -1, wall: number): LeafRect => {
    const w = WALLS[wall]!, a0 = (x0 - w.a[0]) * w.t[0], a1 = (x1 - w.a[0]) * w.t[0];
    return { id, wall, x0, x1, y0: a, y1: b, z, out, a0: Math.min(a0, a1), a1: Math.max(a0, a1) };
  };
  return [
    mk('visor', slot.xMin, slot.xMax, course(slot.course), course(slot.course + 1), CAVERN.nave.zMax, 1, W.north),
    mk('door', h.door.xMin, h.door.xMax, y0, y1, S, -1, W.transSE),
    mk('stair', -h.stair.xMax, -h.stair.xMin, y0, y1, N, 1, W.transNW),
    ...h.lockers.flatMap((l, i) => [
      ...(l.south ? [mk(`locker${i}s`, l.xMin, l.xMax, y0, y1, S, -1, W.transSE)] : []),
      ...(l.north ? [mk(`locker${i}n`, -l.xMax, -l.xMin, y0, y1, N, 1, W.transNW)] : []),
    ]),
  ];
})();
/** 0 on and close round a hidden leaf (the skin is exactly the wall plane there), 1 away from it. */
function relief(wall: number, a: number, y: number): number {
  let k = 1;
  for (const l of LEAVES) if (l.wall === wall) {
    const d = Math.hypot(Math.max(l.a0 - a, a - l.a1, 0), Math.max(l.y0 - y, y - l.y1, 0) * (l.id === 'visor' ? 2.6 : 1));
    k = Math.min(k, smooth(1.35, 2.7, d));
  }
  return k;
}

// ---- the surface ---------------------------------------------------------------------------------------------------------------------
export interface SurfacePoint { x: number; y: number; z: number; a: number }
const rowCache = new Map<number, Row[]>();
export const rowsOf = (station: number): Row[] => { let r = rowCache.get(station); if (!r) rowCache.set(station, (r = sectionRows(sectionAt(STATIONS[station]!.s)))); return r; };
/** Vertex (station, row) of the shell. */
export function shellPoint(station: number, row: number): SurfacePoint {
  const st = STATIONS[station]!, r = rowsOf(station)[row]!, b = st.at(r.y), i = st.wall >= 0 && r.y < SKY.y - 1 ? r.i * relief(st.wall, b.a, r.y) : r.i;
  return { x: b.x + b.nx * i, y: r.y, z: b.z + b.nz * i, a: b.a };
}
/** Stations of each straight run of wall, in loft order. */
const runs: ReadonlyArray<ReadonlyArray<{ s: number; i: number }>> = WALLS.map((_, w) => STATIONS.flatMap((q, i) => (q.wall === w ? [{ s: q.s, i }] : [])));
/** Inset of the skin at a point of a wall, as it is meshed (the outermost skin where a fold overlaps itself). */
export function insetAt(wall: number, a: number, y: number): number {
  const s = sAt(wall, a, y), run = runs[wall]!;
  let lo = 0, hi = run.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (run[m]!.s <= s) lo = m; else hi = m; }
  const p = run[lo]!, q = run[hi]!, f = q.s > p.s ? clamp((s - p.s) / (q.s - p.s)) : 0;
  return lerp(skinInset(p.i, y), skinInset(q.i, y), f) * relief(wall, a, y);
}
/** Inset of the outermost skin of a station at height y (terraces included). */
export function skinInset(station: number, y: number): number {
  const r = rowsOf(station);
  let best = y > r[r.length - 1]!.y ? r[r.length - 1]!.i : 0;
  for (let k = 0; k + 1 < r.length; k++) { const p = r[k]!, q = r[k + 1]!; if ((p.y - y) * (q.y - y) <= 0 && p.y !== q.y) best = Math.max(best, lerp(p.i, q.i, (y - p.y) / (q.y - p.y))); }
  return best;
}
/** Free distance from a point of the cavern to the skin at that height, square to the nearest walls (negative = behind the skin). */
export function shellClearance(x: number, y: number, z: number): number {
  let best = Infinity;
  WALLS.forEach((w, k) => {
    const a = (x - w.a[0]) * w.t[0] + (z - w.a[1]) * w.t[1], d = (x - w.a[0]) * w.n[0] + (z - w.a[1]) * w.n[1];
    if (a >= 0 && a <= w.L && d > -3 && d < 20) {
      if (k === W.west && Math.abs(z - CS.vortex.z) < apseRadius(y)) return;
      const lim = (c: number): number => (isRoom(c) ? cornerRadius(c, y) : 0), lo = lim(k), hi = w.L - lim((k + 1) % WALLS.length);
      best = Math.min(best, d - insetAt(k, clamp(a, lo + 0.01, hi - 0.01), y));
    }
    if (!isRoom(k)) { const r = Math.hypot(x - w.a[0], z - w.a[1]); if (r < 12) best = Math.min(best, r - insetAt(k, 0.02, y)); }
  });
  return best;
}

// ---- openings -------------------------------------------------------------------------------------------------------------------------
/** A convex hole in the skin of one wall, in (a, y), with the soft lip that leads into it: `rim[k]` + `lip` * `out[k]` = `cut[k]`. */
export interface Opening { id: string; wall: number; kind: 'mouth' | 'map'; closed: boolean; rim: P2[]; out: P2[]; lip: number; bore: number }
export const OPENINGS: readonly Opening[] = (() => {
  const out: Opening[] = [];
  const hw = PORTAL.w / 2, spring = PORTAL.h / 2, R = PORTAL.h - spring;
  const mouth = (bore: number, wall: number, at: number, railY: number, foot: number, lip: number): void => {
    const bed = railY - PORTAL.bedBelowRail, rim: P2[] = [], nrm: P2[] = [], N = 22;
    for (const y of [foot, bed + 0.9, bed + spring * 0.85]) { rim.push([at + hw, y]); nrm.push([1, 0]); }
    for (let k = 0; k <= N; k++) { const th = (k / N) * Math.PI, nx = Math.cos(th) / hw, ny = Math.sin(th) / R, l = Math.hypot(nx, ny); rim.push([at + hw * Math.cos(th), bed + spring + R * Math.sin(th)]); nrm.push([nx / l, ny / l]); }
    for (const y of [bed + spring * 0.85, bed + 0.9, foot]) { rim.push([at - hw, y]); nrm.push([-1, 0]); }
    out.push({ id: `mouth${bore}`, wall, kind: 'mouth', closed: false, rim, out: nrm, lip, bore });
  };
  const L = CS.mouthLip, mFoot = MERIDIAN.railY - 1.35, vFoot = CAVERN.baseFloorY - 0.05;
  // order and indices as in PORTALS
  mouth(0, W.south, MERIDIAN.trackX[0] + 20, MERIDIAN.railY, mFoot, L.meridian); mouth(3, W.south, MERIDIAN.trackX[1] + 20, MERIDIAN.railY, mFoot, L.meridian);
  mouth(1, W.north, 20 - MERIDIAN.trackX[0], MERIDIAN.railY, mFoot, L.meridian); mouth(2, W.north, 20 - MERIDIAN.trackX[1], MERIDIAN.railY, mFoot, L.meridian);
  VESPER.trackZ.forEach((z, k) => {
    mouth(k === 0 ? 4 : 7, W.west, CAVERN.transept.zMax - z, VESPER.railY, vFoot, L.vesper);
    mouth(k === 0 ? 5 : 6, W.east, z - CAVERN.transept.zMin, VESPER.railY, vFoot, L.vesper);
  });
  const m = CS.map, rim: P2[] = [], nrm: P2[] = [];
  for (const [cx, cy, t0] of [[m.halfW - m.r, m.y1 - m.r, 0], [-m.halfW + m.r, m.y1 - m.r, 1], [-m.halfW + m.r, m.y0 + m.r, 2], [m.halfW - m.r, m.y0 + m.r, 3]] as const) {
    for (let k = 0; k <= 10; k++) { const th = (t0 + k / 10) * (Math.PI / 2); rim.push([20 + cx + m.r * Math.cos(th), cy + m.r * Math.sin(th)]); nrm.push([Math.cos(th), Math.sin(th)]); }
    // stations along the straight edge that follows, so the lip follows the skin
    const n = t0 % 2 === 0 ? 16 : 3;
    const nx = [0, -1, 0, 1][t0]!, ny = [1, 0, -1, 0][t0]!, p = rim[rim.length - 1]!, len = t0 % 2 === 0 ? 2 * (m.halfW - m.r) : m.y1 - m.y0 - 2 * m.r, tx = [-1, 0, 1, 0][t0]!, ty = [0, -1, 0, 1][t0]!;
    for (let k = 1; k < n; k++) { rim.push([p[0] + (tx * len * k) / n, p[1] + (ty * len * k) / n]); nrm.push([nx, ny]); }
  }
  out.push({ id: 'map', wall: W.south, kind: 'map', closed: true, rim, out: nrm, lip: m.lip, bore: -1 });
  return out;
})();
/** Outline of an opening's hole in the skin (the outer edge of its lip). */
export const cutOutline = (o: Opening): P2[] => o.rim.map((p, k): P2 => [p[0] + o.out[k]![0] * o.lip, p[1] + o.out[k]![1] * o.lip]);

/** Planted beds: per station with a terrace fold, the section numbers the planting and the water need. */
export interface Bed { station: number; fold: number; k: number; F: number; T: number; B: number; wall: number }
export const beds = (fold: number): Bed[] => STATIONS.flatMap((st, station): Bed[] => {
  const p = sectionAt(st.s), m = p.m[fold]!;
  return m < -0.35 ? [{ station, fold, k: smooth(0.35, 0.85, -m), F: p.F[fold]!, T: p.T[fold]!, B: p.B[fold + 1]!, wall: st.wall }] : [];
});

// ---- crescent ledges: shorter planters that swell out of the risers between the terraces -------------------------------------------------
/** A crescent planter: a run of stations of one wall, its lip height, and how far it stands out at each station. */
export interface Ledge { wall: number; from: number; to: number; y: number; out(station: number): number }
export const LEDGES: readonly Ledge[] = (() => {
  const out: Ledge[] = [];
  const add = (wall: number, gap: number, centre: number, half: number, lift: number, depth: number): void => {
    const on = STATIONS.map((q, i) => ({ q, i })).filter(({ q }) => q.wall === wall), L = WALLS[wall]!.L, back = wall === W.armNE || wall === W.armSW || wall === W.transNE || wall === W.transSW;
    const mid = on.reduce((b, o) => (Math.abs(o.q.at(Y_NOM).a - (back ? L - centre : centre)) < Math.abs(b.q.at(Y_NOM).a - (back ? L - centre : centre)) ? o : b)).i, n = Math.round(half / PITCH);
    const from = Math.max(on[0]!.i, mid - n), to = Math.min(on[on.length - 1]!.i, mid + n), p = sectionAt(STATIONS[mid]!.s);
    const y = lerp(p.F[gap]!, p.F[gap + 1]!, 0.5) + lift;
    out.push({ wall, from, to, y, out: (i) => 0.02 + depth * Math.max(0, Math.sin((Math.PI * (i - from)) / (to - from))) ** 0.62 });
  };
  ARMS.forEach((w, k) => {
    const j = k % 2; // two rhythms, so facing walls are not mirror images
    add(w, 0, j ? 13.5 : 12, 4.6, -0.3, 1.3); add(w, 0, j ? 25 : 23.5, 4.2, 0.5, 1.2);
    add(w, 1, j ? 18.5 : 17, 5.2, 0.2, 1.2); add(w, 1, j ? 29 : 8.5, 3.0, -0.6, 1.0);
    add(w, 2, j ? 12.5 : 14, 4.4, 0.1, 1.0); add(w, 2, j ? 24 : 26, 4.0, -0.4, 0.95);
  });
  for (const w of [W.transSE, W.transNE, W.transNW, W.transSW]) { add(w, 2, 12, 4.2, 0.3, 1.0); add(w, 2, 25.5, 4.8, -0.5, 1.0); add(w, 1, 19, 4.0, 0.9, 0.9); }
  return out;
})();
export const ledgeBeds = (l: Ledge): Bed[] => {
  const out: Bed[] = [];
  for (let i = l.from; i <= l.to; i++) { const B = skinInset(i, l.y), d = l.out(i); out.push({ station: i, fold: -1, k: smooth(0.25, 0.8, d), F: l.y, T: B + d, B, wall: l.wall }); }
  return out;
};

// ---- the rock the shell grows out of -------------------------------------------------------------------------------------------------------
const hash = (x: number, y: number): number => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export const noise2 = (x: number, y: number): number => {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
};
/** Relief of the natural rock, 0..1, at a place along the plan (metres) and height: dipping beds of broken ledges, larger lumps, small chips. */
export function rockRelief(u: number, y: number): number {
  const dip = y + 0.09 * u + 0.5 * noise2(u * 0.23, y * 0.2 + 9), bed = Math.floor(dip / 0.62), f = dip / 0.62 - bed;
  const block = hash(bed, Math.floor((u + 3.1 * hash(bed, 7)) / (1.1 + 1.6 * hash(bed, 3)))), ledge = block * smooth(0, 0.16, f) * (1 - 0.35 * smooth(0.55, 1, f));
  return clamp(0.5 * ledge + 0.36 * noise2(u * 0.42 + 40, y * 0.38) + 0.14 * noise2(u * 1.9, y * 1.7 + 20));
}
/** Height of the natural rock over the base floor at loft coordinate s: a few metres, ragged, and only a skirting where the shelter hides. */
export function rockHeight(s: number, u: number): number {
  let bay = 0;
  for (const w of [W.transSE, W.transNW]) { const b0 = sAt(w, 3.6, Y_NOM), b1 = sAt(w, 24.4, Y_NOM); bay = Math.max(bay, smooth(b0 - 1.5, b0 + 1.8, s) * (1 - smooth(b1 - 1.8, b1 + 1.5, s))); }
  const H = 3.6 + 3.4 * noise2(u * 0.085, 3.3) + 1.1 * (noise2(u * 0.55, 8.1) - 0.5) + 0.5 * (noise2(u * 1.7, 5.5) - 0.5);
  return lerp(H, 0.28 + 0.1 * noise2(u * 0.8, 2.2), bay);
}
/** Furthest the rock may stand from the wall line: clear of the Crossing floor's edge at the ends, slim behind the vortex pool. */
const rockCap = (st: Station, x: number): number => (st.wall === W.west || st.wall === W.east ? 1.6 : st.wall < 0 && x < CAVERN.transept.xMin ? 0.4 : 6);
/** Columns of the rock skirting: points from the foot up to its ragged top edge, which dips behind the skin. `k` runs in half stations. */
export const ROCK_STEPS = 2, ROCK_ROWS = 18;
export function rockColumn(k: number): Array<{ x: number; y: number; z: number; r: number; a: number; wall: number }> {
  const n = STATIONS.length, i = Math.floor(k / ROCK_STEPS) % n, j = (i + 1) % n, f = (k / ROCK_STEPS) % 1, A = STATIONS[i]!, B = STATIONS[j]!, u = k * (PITCH / ROCK_STEPS) * 0.93;
  const s = A.s + (B.s >= A.s ? B.s - A.s : 0) * f, H = rockHeight(s, u), y0 = CAVERN.baseFloorY - 0.1, wall = A.wall === B.wall ? A.wall : -1;
  // boards within reach: the rock gives way to a walker beside the wall
  const c = A.at(y0), near = walkSamples().ground.filter((w) => Math.hypot(w.x - c.x, w.z - c.z) < 6);
  return Array.from({ length: ROCK_ROWS }, (_, q) => {
    const t = q / (ROCK_ROWS - 1), y = y0 + (H + 0.1) * t, pa = A.at(y), pb = B.at(y), skin = lerp(shellInset(i, y), shellInset(j, y), f), r = rockRelief(u, y);
    const thick = (0.16 + 0.95 * r + 0.3 * (1 - t)) * (1 - smooth(0.72, 1, t) * 0.8) * Math.min(1, H / 2.2) - 0.32 * smooth(0.8, 1, t);
    const nx = lerp(pa.nx, pb.nx, f), nz = lerp(pa.nz, pb.nz, f), l = Math.hypot(nx, nz), x = lerp(pa.x, pb.x, f), z = lerp(pa.z, pb.z, f);
    let ins = Math.min(skin + thick, Math.max(rockCap(A, x), skin - 0.1));
    while (ins > skin - 0.15 && near.some((w) => y < w.y + 2.3 && Math.hypot(x + (nx / l) * ins - w.x, z + (nz / l) * ins - w.z) < 1.35)) ins -= 0.08;
    return { x: x + (nx / l) * ins, y, z: z + (nz / l) * ins, r, a: lerp(pa.a, pb.a, f), wall };
  });
}
/** Inset of the skin at a station, flat where a leaf hides. */
export const shellInset = (station: number, y: number): number => { const st = STATIONS[station]!; return skinInset(station, y) * (st.wall >= 0 ? relief(st.wall, st.at(y).a, y) : 1); };
/** Width of the rough rock round a tunnel mouth at its k-th rim point (0..1 round the arch), ragged; it stays off the live map. */
export function collarWidth(o: Opening, f: number): number {
  const vesper = o.bore >= 4, top = Math.sin(f * Math.PI), u = f * 14 + o.bore * 5.7;
  const w = (vesper ? 1.75 : 1.5) + 0.95 * (noise2(u * 0.55, o.bore) - 0.4) + 0.4 * (noise2(u * 1.9, 4.4) - 0.5);
  return Math.max(0.6, o.wall === W.south ? Math.min(w, lerp(2.2, 0.72, smooth(0.45, 0.85, top))) : o.wall === W.north ? Math.min(w, lerp(2.2, 0.85, smooth(0.45, 0.85, top))) : w);
}

// ---- how green the shell is ------------------------------------------------------------------------------------------------------------------
/** Distance (m) from a point of a wall to the nearest opening's cut, or to a hidden leaf (negative inside; Infinity without one). */
function openDistance(wall: number, a: number, y: number): { cut: number; leaf: number } {
  let cut = Infinity, leaf = Infinity;
  for (const { o, out } of CUTS) if (o.wall === wall) {
    let inside = true, d = Infinity;
    for (let k = 0; k < out.length; k++) {
      const p = out[k]!, q = out[(k + 1) % out.length]!, ex = q[0] - p[0], ey = q[1] - p[1], l2 = ex * ex + ey * ey, t = l2 > 0 ? clamp(((a - p[0]) * ex + (y - p[1]) * ey) / l2) : 0;
      d = Math.min(d, Math.hypot(a - p[0] - ex * t, y - p[1] - ey * t));
      if (ex * (y - p[1]) - ey * (a - p[0]) < 0) inside = false;
    }
    cut = Math.min(cut, inside ? -d : d);
  }
  for (const l of LEAVES) if (l.wall === wall) leaf = Math.min(leaf, Math.hypot(Math.max(l.a0 - a, a - l.a1, 0), Math.max(l.y0 - y, y - l.y1, 0)));
  return { cut, leaf };
}
const CUTS = OPENINGS.map((o) => { const c = cutOutline(o); let s = 0; c.forEach((p, i) => { const q = c[(i + 1) % c.length]!; s += p[0] * q[1] - q[0] * p[1]; }); return { o, out: s < 0 ? [...c].reverse() : c }; });
/** Growth over the shell at a station and height, 0 bare stone .. 1 a closed curtain of leaves (about three quarters of the walls are above 0.5). */
export function greenAt(station: number, y: number): number { const st = STATIONS[station]!; return greenOf(st.wall, st.at(y).a, y, station * PITCH, sectionAt(st.s)); }
function greenOf(wall: number, a: number, y: number, u: number, p: Section): number {
  // drifts tens of metres long, ragged at arm's length; heaviest high under the rim and low over the rock
  let g = 0.86 + 1.0 * (noise2(u * 0.075 + 7, y * 0.085 + 3) - 0.5) + 0.75 * (noise2(u * 0.24 + 31, y * 0.17) - 0.5) + 0.3 * smooth(-41, -35, y) + 0.22 * (1 - smooth(-68, -61, y));
  // a light band stays a ribbon of light with a mown edge
  for (let k = 0; k < 4; k++) if (p.m[k]! > 0) g -= 1.5 * p.m[k]! * smooth(-0.9, 0.1, y - p.F[k]!) * (1 - smooth(0, 1.0, y - p.F[k]! - p.g[k]!)) * (0.55 + 0.75 * noise2(u * 0.4, 77));
  if (wall >= 0) {
    const d = openDistance(wall, a, y);
    g = Math.min(g, lerp(-0.2, 1.2, smooth(0.15, 1.7, d.cut)), lerp(0.12, 1.2, smooth(0.95, 2.3, d.leaf + 1.9 * (noise2(u * 0.55 + 90, y * 0.6) - 0.5) * smooth(0.9, 1.9, d.leaf))));
  }
  return clamp(g);
}
/** The same for a point of a straight wall that is not on a station (the hidden leaves). */
export function greenOnWall(wall: number, a: number, y: number): number {
  const run = runs[wall]!, s = sAt(wall, a, y);
  let k = 0; while (k < run.length - 2 && run[k + 1]!.s < s) k++;
  const f = clamp((s - run[k]!.s) / (run[k + 1]!.s - run[k]!.s));
  return lerp(greenAt(run[k]!.i, y), greenAt(run[k + 1]!.i, y), f);
}
