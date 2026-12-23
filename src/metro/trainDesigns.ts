// The three train designs (spec §7.6), all on the METRO_TRAIN envelope and the same door positions. Pure geometry, no scene wiring.
//  - Meridian, the view train: pearl white, a long raked nose, glass from the sill up over the roof to a slim spine, seats facing out.
//  - Vesper, the garden train: barrel body in cream over sage, one oval front pane, rounded picture windows, timber walls and slatted vault.
//  - Halcyon, the deep night express: slab-sided near-black oxblood with a clerestory, split screen, bronze flutes, lamps and leather.
// Frame: +X = travel, +Y up from the rail head, Z lateral, origin at the train centre. Both ends are the same nose; only the lamps differ.
import { METRO_TRAIN } from '../layoutMetro';
import { doorOffsets, type LineId } from './tracks';
import { Builder, cross, dot, norm, sub, type P2, type Pane, type RGB, type Side, type V3 } from './trainBuilder';

export const Y_SILL = 1.1;                         // floor
const Y_BELT = 3.1;                                // top of the doors, roof springing
const Y_TOP = METRO_TRAIN.height;                  // 4.0
const HW = METRO_TRAIN.width / 2;                  // 1.45
export const L_HALF = METRO_TRAIN.length / 2;      // 40.75
/** How far a nose may reach past the nominal length at each end. */
export const NOSE_OVERHANG = 0.3;
const TIP = L_HALF + NOSE_OVERHANG;
const DOOR_HALF = METRO_TRAIN.doorHalf;            // half aperture (leaf width), shared with the screen doors
const POCKET = 0.78;                               // body beyond the aperture that an open leaf slides behind
const SLIDE = 0.7;                                 // leaf travel when fully open
/** Wall thickness of the closed-pocket designs: an open leaf (40 to 80 mm in from the skin) disappears inside it. */
const WALL = 0.1;
const SIDES: readonly Side[] = [1, -1];

export interface TrainParts {
  body: Builder; glass: Builder; doorFrame: Builder; doorGlass: Builder; lights: Builder; stripe: Builder;
  underframe: Builder; upholstery: Builder; trim: Builder; card: Builder;
}

const WARM_STRIP: RGB = [1.0, 0.56, 0.27];         // ~3500 K
export const WARM = (k: number): RGB => [WARM_STRIP[0] * k, WARM_STRIP[1] * k, WARM_STRIP[2] * k];
const AMBER = (k: number): RGB => [k, 0.46 * k, 0.15 * k];
const BLACK: RGB = [0.006, 0.006, 0.007];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const superRoof = (zb: number, n: number) => (y: number): number => (y >= Y_TOP ? 0 : zb * Math.pow(1 - Math.pow((y - Y_BELT) / (Y_TOP - Y_BELT), n), 1 / n));

// ---- body sections: outer half-width at height y ------------------------------------------------------------------------------
const SECTION: Record<LineId, (y: number) => number> = {
  meridian: (y) => {
    if (y < Y_SILL) { const t = clamp01((Y_SILL - y) / 0.6); return HW - 0.2 * t * t; }
    if (y <= Y_BELT) return HW - (0.07 * (y - Y_SILL)) / (Y_BELT - Y_SILL);
    return superRoof(HW - 0.07, 2.2)(y);
  },
  vesper: (y) => {
    if (y <= Y_BELT) { const d = y - 2.0; return HW - 0.085 * d * d - (y < Y_SILL ? 0.32 * (Y_SILL - y) ** 2 : 0); }
    return superRoof(HW - 0.085 * 1.21, 2.0)(y);
  },
  halcyon: (y) => {
    if (y <= Y_BELT) return HW - (0.03 * Math.max(0, y - Y_SILL)) / 2 - (y < 0.5 ? (0.5 - y) * 0.25 : 0);
    if (y < 3.6) return 0.66 + 0.76 * Math.pow(1 - Math.pow((y - Y_BELT) / 0.5, 3), 1 / 3);
    if (y <= 3.9) return 0.66 - 0.1 * (y - 3.6);
    return y >= Y_TOP ? 0 : 0.63 * Math.sqrt(1 - ((y - 3.9) / 0.1) ** 2);
  },
};
export const halfWidthAt = (line: LineId, y: number): number => SECTION[line](y);

/** Right half of the roof from the springing to the crown, as (z, y). */
function roofHalf(line: LineId): P2[] {
  const hw = SECTION[line];
  if (line === 'halcyon') {
    const shoulder = [0, 0.35, 0.6, 0.78, 0.9, 0.97, 1].map((s): P2 => [hw(Y_BELT + 0.4999 * s), Y_BELT + 0.4999 * s]);
    return [...shoulder, [0.66, 3.6], [0.63, 3.9], [0.55, 3.95], [0.38, 3.98], [0, Y_TOP]];
  }
  const n = line === 'vesper' ? 2.0 : 2.2, zb = hw(Y_BELT), out: P2[] = [];
  for (let i = 0; i <= 14; i++) { const t = (i / 14) * (Math.PI / 2); out.push([zb * Math.pow(Math.cos(t), 2 / n), Y_BELT + (Y_TOP - Y_BELT) * Math.pow(Math.sin(t), 2 / n)]); }
  return out;
}
const mirror = (half: readonly P2[]): P2[] => [...half, ...half.slice(0, -1).reverse().map(([z, y]): P2 => [-z, y])];
const inset = (pts: readonly P2[], d: number): P2[] => pts.map(([z, y]) => [z - Math.sign(z) * d, y - d * 0.6]);
const lower = (line: LineId, y0: number, side: Side, n = 6): P2[] => Array.from({ length: n + 1 }, (_, i) => { const y = y0 + ((Y_SILL - y0) * i) / n; return [side * SECTION[line](y), y]; });

// ---- noses ----------------------------------------------------------------------------------------------------------------------
type Fill = 'body' | 'low' | 'mask' | 'glass' | 'bronze' | 'open';
interface NoseRow { y0: number; y1: number; ny: number; /** Heights bunch toward both ends of the row (round openings). */ round?: boolean; fills: readonly Fill[]; /** Ascending limits (rad across the nose) between the fills. */ cuts?: (y: number) => readonly number[] }
interface Nose {
  y0: number;
  /** Where the car sides (y <= belt) and the roof (y > belt) end and the nose surface begins. */
  edge(y: number): number;
  /** Centre-line silhouette. */
  profile(y: number): number;
  /** Roundness in plan: 1 = ellipse, smaller = blunter. */
  e: number;
  rows: readonly NoseRow[];
  /** An elliptical front pane in a black ring, set into the rows' 'open' fill: centre height, half-height, half-width (rad), glass share. */
  oval?: { y: number; h: number; a: number; glass: number };
}
const QUARTER = Math.PI / 2;
const NOSE: Record<LineId, Nose> = {
  meridian: {
    y0: 0.42,
    edge: (y) => (y <= Y_BELT ? 38.95 : 38.95 - 3.95 * Math.pow((y - Y_BELT) / 0.9, 1.5)),
    profile: (y) => (y < 1.2 ? TIP - 0.95 * ((1.2 - y) / 0.78) ** 2 : 35 + (TIP - 35) * Math.pow(Math.max(0, 1 - Math.pow((y - 1.2) / 2.8, 2.2)), 1 / 1.6)),
    e: 0.85,
    rows: (() => {
      // the black mask opens wide at its foot and runs up into the roof glass
      const open = (y: number, a: number, foot: number): number => a * (0.5 + 0.5 * Math.pow(clamp01((y - foot) / 0.5), 0.5));
      const mask = (y: number): number => open(y, 1.24, 1.62), pane = (y: number): number => open(y, 1.08, 1.74);
      return [
        { y0: 0.42, y1: 1.2, ny: 5, fills: ['body'] }, { y0: 1.2, y1: 1.62, ny: 3, fills: ['body'] },
        { y0: 1.62, y1: 1.74, ny: 2, fills: ['body', 'mask', 'body'], cuts: (y) => [-mask(y), mask(y)] },
        { y0: 1.74, y1: 3.88, ny: 14, fills: ['body', 'mask', 'glass', 'mask', 'body'], cuts: (y) => [-mask(y), -pane(y), pane(y), mask(y)] },
        { y0: 3.88, y1: 3.999, ny: 3, fills: ['body'] },
      ] as const;
    })(),
  },
  vesper: {
    y0: 0.5,
    edge: (y) => (y <= Y_BELT ? 39.3 : 39.3 - 1.0 * Math.pow((y - Y_BELT) / 0.9, 1.6)),
    profile: (y) => NOSE.vesper.edge(y) + (TIP - 39.3) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(y - 1.9) / 2.101, 2.4))),
    e: 1,
    oval: { y: 2.4, h: 0.96, a: 1.0, glass: 0.93 },
    rows: [
      { y0: 0.5, y1: 1.3, ny: 5, fills: ['low'] }, { y0: 1.3, y1: 1.456, ny: 1, fills: ['body'] },
      { y0: 1.456, y1: 3.344, ny: 24, round: true, fills: ['body', 'open', 'body'], cuts: (y) => { const m = Math.sqrt(Math.max(0, 1 - ((y - 2.4) / 0.96) ** 2)); return [-m, m]; } },
      { y0: 3.344, y1: 3.999, ny: 5, fills: ['body'] },
    ],
  },
  halcyon: {
    y0: 0.3,
    edge: (y) => (y <= Y_BELT ? 40.2 : 40.2 - 0.3 * ((y - Y_BELT) / 0.9)),
    profile: (y) => NOSE.halcyon.edge(y) + (TIP - 0.04 - 40.2) * Math.pow(1 - 0.92 * Math.pow(clamp01((y - 1.2) / 2.8), 3), 0.5) * (y < 0.7 ? 1 - 0.25 * ((0.7 - y) / 0.4) : 1),
    e: 0.42,
    rows: [
      { y0: 0.3, y1: 0.7, ny: 2, fills: ['body'] }, { y0: 0.7, y1: 1.62, ny: 3, fills: ['body'] },
      { y0: 1.62, y1: 1.7, ny: 1, fills: ['body', 'bronze', 'body'], cuts: () => [-1.13, 1.13] },
      { y0: 1.7, y1: 2.86, ny: 6, fills: ['body', 'bronze', 'glass', 'bronze', 'glass', 'bronze', 'body'], cuts: () => [-1.13, -1.07, -0.07, 0.07, 1.07, 1.13] },
      { y0: 2.86, y1: 2.94, ny: 1, fills: ['body', 'bronze', 'body'], cuts: () => [-1.13, 1.13] },
      { y0: 2.94, y1: Y_BELT, ny: 1, fills: ['body'] }, { y0: Y_BELT, y1: 3.599, ny: 5, fills: ['body'] }, { y0: 3.601, y1: 3.9, ny: 1, fills: ['body'] }, { y0: 3.9, y1: 3.999, ny: 3, fills: ['body'] },
    ],
  },
};
type NoseFn = (a: number, y: number) => V3;
const noseFn = (line: LineId, end: Side): NoseFn => {
  const n = NOSE[line], hw = SECTION[line];
  return (a, y0) => {
    const y = Math.min(y0, Y_TOP - 1e-4), x0 = n.edge(y), c = Math.max(0, Math.cos(a));
    return [end * (x0 + (n.profile(y) - x0) * Math.pow(c, n.e)), y, Math.sin(a) * hw(y)];
  };
};
const noseOut = (end: Side) => (p: V3): V3 => [end, (p[1] - 2) * 0.3, p[2]];

/** Outward normal of the nose surface at (a, y). */
const noseNormal = (line: LineId, end: Side): NoseFn => {
  const fn = noseFn(line, end), out = noseOut(end), e = 2e-3;
  return (a, y) => {
    const o = out(fn(a, y)), g = cross(sub(fn(a + e, y), fn(a - e, y)), sub(fn(a, y + e), fn(a, y - e)));
    const m = Math.hypot(...g) < 1e-14 ? norm(o) : norm(g);
    return dot(m, o) < 0 ? [-m[0], -m[1], -m[2]] : m;
  };
};

interface Paint { body: RGB; low: RGB; bronze: RGB }
function buildNose(p: TrainParts, line: LineId, paint: Paint): void {
  for (const end of SIDES) {
    const fn = noseFn(line, end), nrm = noseNormal(line, end), out = noseOut(end), n = NOSE[line];
    for (const r of n.rows) {
      const lim = (y: number): readonly number[] => [-QUARTER, ...(r.cuts?.(y) ?? []), QUARTER];
      const yOf = (v: number): number => (r.round ? (r.y0 + r.y1) / 2 - ((r.y1 - r.y0) / 2) * Math.cos(Math.PI * v) : r.y0 + (r.y1 - r.y0) * v);
      r.fills.forEach((fill, k) => {
        const aOf = (t: number, y: number): number => { const l = lim(y), a = l[k]!, b = l[k + 1]!; return a + (b - a) * t; };
        const at = (t: number, v: number): V3 => { const y = yOf(v); return fn(aOf(t, y), y); }, nAt = (t: number, v: number): V3 => { const y = yOf(v); return nrm(aOf(t, y), y); };
        if (fill === 'open') return;
        const mid = lim((r.y0 + r.y1) / 2), nu = Math.max(fill === 'mask' || fill === 'bronze' ? 2 : 3, Math.ceil((mid[k + 1]! - mid[k]!) / 0.16));
        if (fill === 'glass') { p.glass.surf(at, 0, 1, 0, 1, nu, r.ny, out, undefined, -0.016, false, nAt); p.glass.surf(at, 0, 1, 0, 1, nu, r.ny, out, undefined, -0.034, true, nAt); return; }
        const c = fill === 'mask' ? BLACK : fill === 'low' ? paint.low : fill === 'bronze' ? paint.bronze : paint.body;
        p.body.surf(at, 0, 1, 0, 1, nu, r.ny, out, c, fill === 'bronze' ? 0.012 : 0, false, nAt);
      });
    }
    if (n.oval) {
      const o = n.oval, h = (r: number, t: number): readonly [number, number] => [o.a * r * Math.cos(t), o.y + o.h * r * Math.sin(t)];
      const at = (r: number, t: number): V3 => fn(...h(r, t)), nAt = (r: number, t: number): V3 => nrm(...h(r, t)), TURN = Math.PI * 2, N = 48;
      p.body.surf(at, o.glass, 1, 0, TURN, 1, N, out, BLACK, 0.004, false, nAt);
      p.body.surf((d, t) => { const q = at(o.glass, t), m = nAt(o.glass, t); return [q[0] - m[0] * d, q[1] - m[1] * d, q[2] - m[2] * d]; }, 0, 0.034, 0, TURN, 1, N, (q) => [0, o.y - q[1], -q[2]], BLACK); // rebate of the pane
      p.glass.surf(at, 0.02, o.glass, 0, TURN, 5, N, out, undefined, -0.016, false, nAt); p.glass.surf(at, 0.02, o.glass, 0, TURN, 5, N, out, undefined, -0.034, true, nAt);
    }
  }
}
/** The front car's roof runs on to the curved edge where the nose takes over. `to` = the builder for a height (roof glass or paint). */
function roofToNose(line: LineId, xRoof: number, ys: readonly number[], add: (end: Side, side: Side, fn: (t: number, y: number) => V3, y0: number, y1: number) => void): void {
  const n = NOSE[line], hw = SECTION[line];
  for (const end of SIDES) for (const side of SIDES) for (let i = 0; i + 1 < ys.length; i++) {
    add(end, side, (t, y0) => { const y = Math.min(y0, Y_TOP - 1e-4); return [end * (xRoof + (n.edge(y) - xRoof) * t), y, side * hw(y)]; }, ys[i]!, ys[i + 1]!);
  }
}
const roofOut = (p: V3): V3 => [0, 1, p[2]];

const lampStrip = (p: TrainParts, line: LineId, end: Side, a0: number, a1: number, y0: number, y1: number, front: RGB, rear: RGB, nu = 6): void =>
  p.lights.surf(noseFn(line, end), a0, a1, y0, y1, nu, 1, noseOut(end), end > 0 ? front : rear, 0.01);
function lampRound(p: TrainParts, line: LineId, end: Side, a0: number, y0: number, r: number, front: RGB, rear: RGB): void {
  const fn = noseFn(line, end), wide = SECTION[line](y0) * Math.cos(a0) + 0.35 * Math.sin(Math.abs(a0));
  const disc = (u: number, t: number): V3 => fn(a0 + (u * r * Math.cos(t)) / wide, y0 + u * r * Math.sin(t));
  p.lights.surf(disc, 0.02, 0.72, 0, Math.PI * 2, 1, 14, noseOut(end), end > 0 ? front : rear, 0.012);
  p.body.surf(disc, 0.72, 1, 0, Math.PI * 2, 1, 14, noseOut(end), [0.5, 0.5, 0.5], 0.016);
}

// ---- shared running gear, doors, gangways -----------------------------------------------------------------------------------------
interface Car { c: number; x0: number; x1: number; /** Extent of the straight sides (the end cars stop at the nose). */ s0: number; s1: number; doors: number[] }
function cars(line: LineId): Car[] {
  const { cars: n, carLength, gap, doorsPerSidePerCar: nd } = METRO_TRAIN, d = doorOffsets(), e = NOSE[line].edge(Y_SILL);
  return Array.from({ length: n }, (_, c) => {
    const x0 = -L_HALF + c * (carLength + gap), x1 = x0 + carLength;
    return { c, x0, x1, s0: c === 0 ? -e : x0, s1: c === n - 1 ? e : x1, doors: d.slice(c * nd, (c + 1) * nd) };
  });
}
/** Straight stretches of a car side between the door zones (`half` either side of each door centre). */
const bays = (k: Car, half: number): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  let from = k.s0;
  for (const d of k.doors) { out.push([from, d - half]); from = d + half; }
  out.push([from, k.s1]);
  return out.filter(([a, b]) => b - a > 0.02);
};

function runningGear(p: TrainParts, k: Car, o: { fairing: number; lamps: RGB }): void {
  const u = p.underframe, [xa, xb] = [k.x0 + 3.2, k.x1 - 3.2];
  // underfloor equipment between the bogies: shallow pans with cross joints, seen from below through the bridge's slots
  for (let x = xa + 1.6; x < xb - 1.6; x += 1.9) {
    const x1 = Math.min(x + 1.78, xb - 1.6);
    for (const s of SIDES) u.box(x, x1, 0.36 - o.fairing, 0.56, s * 0.3, s * 1.14);
    u.box(x + 0.1, x1 - 0.1, 0.42, 0.56, -0.24, 0.24);
    for (const s of SIDES) u.bar(x, x1, 0.44, s * 0.27, 0.022, 6);
  }
  u.box(k.x0 + 0.9, k.x1 - 0.9, 0.5, 0.57, -1.05, 1.05);
  for (const bx of [xa, xb]) {
    for (const s of SIDES) {
      u.box(bx - 1.3, bx + 1.3, 0.3, 0.44, s * 0.78, s * 0.92);
      for (const wx of [bx - 0.95, bx + 0.95]) { u.wheel(wx, 0.42, s * 0.62, s * 0.76, 0.42, 14); u.box(wx - 0.11, wx + 0.11, 0.3, 0.52, s * 0.9, s * 1.0); }
      u.box(bx - 0.16, bx + 0.16, 0.42, 0.58, s * 0.7, s * 0.86);
    }
    u.box(bx - 0.22, bx + 0.22, 0.28, 0.5, -0.78, 0.78);
    for (const wx of [bx - 0.95, bx + 0.95]) u.wheel(wx, 0.42, -0.62, 0.62, 0.07, 8);
    // inspection lamps on the bogie frames, facing down
    for (const wx of [bx - 0.45, bx + 0.45]) p.lights.quad([[wx - 0.05, 0.276, -0.26], [wx + 0.05, 0.276, -0.26], [wx + 0.05, 0.276, 0.26], [wx - 0.05, 0.276, 0.26]], [0, -1, 0], o.lamps);
  }
}
function gangway(p: TrainParts, line: LineId, k: Car): void {
  if (k.c === METRO_TRAIN.cars - 1) return;
  const a = k.x1, b = k.x1 + METRO_TRAIN.gap, hw = SECTION[line], roof = roofHalf(line);
  p.underframe.extrude(mirror(roof).map(([z, y]): P2 => [z - Math.sign(z) * 0.04, y - 0.03]), a, b);
  for (const s of SIDES) {
    p.underframe.extrude(lower(line, 0.6, s).map(([z, y]): P2 => [z - s * 0.04, y]), a, b, s === -1);
    p.underframe.extrude([1.1, 1.6, 2.1, 2.6, 3.1].map((y): P2 => [s * (hw(y) - 0.04), y]), a, b, s === -1);
  }
}
/** Two sliding leaves per doorway: a frame round a pane from `g0` to `g1`, solid below it. */
function doorLeaves(p: TrainParts, d: number, side: Side, o: { g0: number; g1: number; stile: number; frame: RGB; panel: RGB; ny: number }): void {
  for (const leaf of [-1, 1] as const) {
    const x0 = leaf < 0 ? d - DOOR_HALF : d + 0.003, x1 = leaf < 0 ? d - 0.003 : d + DOOR_HALF, sl = leaf * SLIDE, w = o.stile;
    p.doorGlass.slab(x0 + w, x1 - w, o.g0, o.g1, side, -0.05, 0.016, undefined, sl, o.ny);
    p.doorFrame.slab(x0, x1, Y_SILL, o.g0, side, -0.04, 0.04, o.panel, sl, o.g0 - Y_SILL > 0.3 ? 2 : 1);
    p.doorFrame.slab(x0, x1, o.g1, Y_BELT, side, -0.04, 0.04, o.frame, sl);
    p.doorFrame.slab(x0, x0 + w, o.g0, o.g1, side, -0.04, 0.04, o.frame, sl, o.ny);
    p.doorFrame.slab(x1 - w, x1, o.g0, o.g1, side, -0.04, 0.04, o.frame, sl, o.ny);
    // pull edge at the meeting stile
    const px = leaf < 0 ? x1 - 0.012 : x0;
    p.doorFrame.slab(px, px + 0.012, Y_SILL + 0.1, Y_BELT - 0.1, side, -0.032, 0.012, [0.3, 0.3, 0.3], sl);
  }
  p.trim.box(d - DOOR_HALF, d + DOOR_HALF, Y_SILL, Y_SILL + 0.012, side * 1.24, side * (SECTION_DOOR - 0.03));
}
const SECTION_DOOR = 1.42;
/** Hairline line display above a door, facing the saloon: two short words of lit blocks. */
function doorDisplay(p: TrainParts, d: number, side: Side, z: number, c: RGB): void {
  const q = (x0: number, x1: number, y0: number, y1: number, zz: number, col: RGB): void => p.lights.quad([[x0, y0, zz], [x1, y0, zz], [x1, y1, zz], [x0, y1, zz]], [0, 0, -side], col);
  q(d - 0.5, d + 0.5, 2.92, 2.985, side * z, [0.012, 0.012, 0.014]);
  let x = d - 0.42;
  for (let k = 1; x < d + 0.4; k++) {
    const w = 0.025 + 0.02 * ((k * 7 + 3) % 4);
    if (k % 6 === 0 || k % 6 === 3) { x += 0.05; continue; }
    q(x, x + w, 2.941, 2.963, side * (z - 0.002), c);
    x += w + 0.014;
  }
}
/** Lamp or slat strip on a ceiling or vault: a lit ribbon along X facing the point below. */
const ribbon = (b: Builder, x0: number, x1: number, a: P2, c: P2, col: RGB): void => {
  const n: V3 = [0, -Math.abs(c[0] - a[0]) - 1e-3, Math.sign(-(a[0] + c[0])) * Math.abs(c[1] - a[1])];
  b.quad([[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, c[1], c[0]], [x0, c[1], c[0]]], n, col);
};
const floor = (p: TrainParts, xEnd: number, z0: number, z1: number, y: number, c: RGB): void =>
  p.lights.quad([[-xEnd, y, z0], [xEnd, y, z0], [xEnd, y, z1], [-xEnd, y, z1]], [0, 1, 0], c);

/** The saloon floor from the straight sides into both rounded noses. */
function noseFloor(p: TrainParts, line: LineId, half: number, c: RGB): void {
  const x0 = NOSE[line].edge(Y_SILL), N = 14;
  floor(p, x0, -half, half, Y_SILL, c);
  for (const end of SIDES) {
    const fn = noseFn(line, end), at = (i: number): V3 => { const a = -QUARTER + (Math.PI * i) / N, q = fn(a, Y_SILL), k = half / SECTION[line](Y_SILL); return [end * Math.max(x0, Math.abs(q[0]) - 0.12), Y_SILL, q[2] * k]; };
    for (let i = 0; i < N; i++) { const a = at(i), b = at(i + 1); p.lights.quad([[end * x0, Y_SILL, a[2]], a, b, [end * x0, Y_SILL, b[2]]], [0, 1, 0], c); }
  }
}

/** Seat facing `dir` along the train, front edge at x, between z0 and z1. `h`: back height above the floor. */
function seat(p: TrainParts, x: number, dir: Side, z0: number, z1: number, o: { h: number; shell: Builder; shellC: RGB; arm?: boolean }): void {
  const X = (d: number): number => x - dir * d, y = Y_SILL, u = p.upholstery;
  const P = (pts: ReadonlyArray<readonly [number, number]>): P2[] => pts.map(([d, h]) => [X(d), y + h]);
  u.solid(P([[0, 0.4], [0.03, 0.46], [0.09, 0.485], [0.44, 0.465], [0.48, 0.4], [0.46, 0.37], [0.04, 0.37]]), z0 + 0.012, z1 - 0.012, undefined, 'z');
  u.solid(P([[0.42, 0.47], [0.4, 0.55], [0.52, o.h - 0.05], [0.56, o.h], [0.62, o.h - 0.01], [0.6, o.h - 0.1], [0.52, 0.46]]), z0 + 0.012, z1 - 0.012, undefined, 'z');
  o.shell.solid(P([[0.52, 0.34], [0.625, o.h - 0.03], [0.655, o.h - 0.04], [0.565, 0.33]]), z0, z1, o.shellC, 'z');
  o.shell.solid(P([[0.02, 0.33], [0.02, 0.37], [0.56, 0.37], [0.56, 0.33]]), z0, z1, o.shellC, 'z');
  p.trim.box(X(0.2), X(0.32), y, y + 0.335, (z0 + z1) / 2 - 0.05, (z0 + z1) / 2 + 0.05);
  if (o.arm) for (const z of [z0 - 0.03, z1 - 0.02]) { u.box(X(0.06), X(0.5), y + 0.37, y + 0.66, z, z + 0.05); p.trim.box(X(0.05), X(0.51), y + 0.66, y + 0.68, z - 0.005, z + 0.055); }
}

// ================================================================================================================================
// MERIDIAN: the view train
// ================================================================================================================================
function meridian(p: TrainParts): void {
  const line: LineId = 'meridian', PEARL: RGB = [0.8, 0.79, 0.76], SILVER: RGB = [0.42, 0.43, 0.45], SHADE: RGB = [0.5, 0.49, 0.47];
  const roof = roofHalf(line), iSpine = roof.findIndex(([z]) => z < 0.52), pane = roof.slice(0, iSpine + 1), spine = roof.slice(iSpine);
  const xRoof = NOSE.meridian.edge(Y_TOP - 1e-6), FRAME = 0.085, yCant = 3.05;
  for (const k of cars(line)) {
    const r0 = k.c === 0 ? -xRoof : k.x0, r1 = k.c === METRO_TRAIN.cars - 1 ? xRoof : k.x1;
    p.body.extrude(mirror(spine), r0, r1, false, PEARL);
    for (const s of SIDES) {
      p.body.extrude(lower(line, 0.42, s), k.s0, k.s1, s === -1, PEARL);
      // roof glazing between slim bows
      const bows = [r0, ...k.doors.flatMap((d) => [d - DOOR_HALF - FRAME, d + DOOR_HALF]), ...k.doors.slice(1).map((d) => d - METRO_TRAIN.carLength / 6 - FRAME / 2), r1 - FRAME].filter((x) => x >= r0 && x <= r1 - FRAME + 1e-6).sort((a, b) => a - b);
      const side = pane.map(([z, y]): P2 => [s * z, y]);
      bows.forEach((x, i) => {
        p.body.extrude(side, x, x + FRAME, s === -1, PEARL);
        p.body.extrude(inset(side, 0.03), x, x + FRAME, s === 1, SHADE);
        const to = bows[i + 1];
        if (to === undefined || to - x - FRAME < 0.02) return;
        p.glass.extrude(side.map(([z, y]): P2 => [z * 0.994, y - 0.008]), x + FRAME, to, s === -1);
        p.glass.extrude(side.map(([z, y]): P2 => [z * 0.982, y - 0.022]), x + FRAME, to, s === 1);
      });
      // side glazing runs over the door pockets: only slim jambs stand at the doorways
      p.body.slab(k.s0, k.s1, yCant, Y_BELT, s, 0.004, 0.05, PEARL);
      for (const [a, b] of bays(k, DOOR_HALF)) {
        const ja = a === k.s0 ? (k.c === 0 ? 0.12 : 0.08) : FRAME, jb = b === k.s1 ? (k.c === METRO_TRAIN.cars - 1 ? 0.12 : 0.08) : FRAME;
        p.body.slab(a, b, Y_SILL, 1.3, s, 0, 0.05, PEARL);
        p.body.slab(a, a + ja, 1.3, yCant, s, 0, 0.034, PEARL); p.body.slab(b - jb, b, 1.3, yCant, s, 0, 0.034, PEARL);
        if (b - a > ja + jb + 0.05) p.glass.slab(a + ja, b - jb, 1.3, yCant, s, -0.006, 0.014);
        p.stripe.slab(a, b, 1.2, 1.235, s, 0.005, 0.005);
      }
      for (const d of k.doors) {
        doorLeaves(p, d, s, { g0: Y_SILL + 0.12, g1: Y_BELT - 0.06, stile: 0.035, frame: PEARL, panel: PEARL, ny: 1 });
        doorDisplay(p, d, s, 1.3, [0.5, 0.6, 0.75]);
        p.body.pole(d - 0.95, s * 0.92, Y_SILL, 3.3, 0.016, 8, SILVER); p.body.pole(d + 0.95, s * 0.92, Y_SILL, 3.3, 0.016, 8, SILVER);
      }
      // pairs of seats at the glass, each half of the train looking its own way out
      for (const [a, b] of bays(k, DOOR_HALF + 0.42)) {
        const n = Math.floor((b - a - 0.1) / 0.88), dir: Side = (a + b) / 2 > 0 ? 1 : -1, pad = (b - a - n * 0.88) / 2;
        for (let i = 0; i < n; i++) {
          const x = dir > 0 ? a + pad + (i + 1) * 0.88 - 0.18 : a + pad + i * 0.88 + 0.18;
          for (const [z0, z1] of [[0.38, 0.84], [0.86, 1.32]] as const) seat(p, x, dir, s > 0 ? z0 : -z1, s > 0 ? z1 : -z0, { h: 1.08, shell: p.body, shellC: PEARL });
        }
      }
      // sill glow on the inner wall
      p.lights.quad([[k.s0, 1.12, s * 1.37], [k.s1, 1.12, s * 1.37], [k.s1, 1.28, s * 1.365], [k.s0, 1.28, s * 1.365]], [0, 0, -s], WARM(0.16));
    }
    // spine lining: pale panel with two light lines; it also hides the opaque roof strip from below
    ribbon(p.lights, r0, r1, [-0.5, 3.86], [0.5, 3.86], [0.34, 0.31, 0.27]);
    for (const s of SIDES) ribbon(p.lights, r0, r1, [s * 0.34, 3.855], [s * 0.4, 3.855], WARM(3.0));
    runningGear(p, k, { fairing: 0.06, lamps: [3.4, 2.5, 1.6] });
    gangway(p, line, k);
  }
  roofToNose(line, xRoof, [Y_BELT, 3.16, 3.88, 3.999], (_e, _s, fn, y0, y1) => {
    const glazed = y0 > 3.1 && y1 < 3.9, ny = glazed ? 8 : 2;
    if (glazed) { p.glass.surf(fn, 0, 1, y0, y1, 6, ny, roofOut, undefined, -0.008); p.glass.surf(fn, 0, 1, y0, y1, 6, ny, roofOut, undefined, -0.024, true); }
    else p.body.surf(fn, 0, 1, y0, y1, 5, ny, roofOut, PEARL);
  });
  buildNose(p, line, { body: PEARL, low: PEARL, bronze: SILVER });
  for (const end of SIDES) {
    // the line colour sweeps round the chin as one fine line; a light blade over it on each side
    p.stripe.surf(noseFn(line, end), -QUARTER, QUARTER, 1.2, 1.235, 26, 1, noseOut(end), undefined, 0.006);
    for (const s of SIDES) lampStrip(p, line, end, s > 0 ? 0.5 : -1.2, s > 0 ? 1.2 : -0.5, 1.4, 1.436, [3.6, 3.5, 3.2], [1.5, 0.03, 0.02], 8);
    // lounge at the windscreen: a low curved console and a bench facing out
    const x = end * 39.55;
    p.body.box(x - 0.04, x + 0.04, Y_SILL, Y_SILL + 0.5, -1.05, 1.05, PEARL);
    p.trim.box(x - 0.16, x + 0.1, Y_SILL + 0.5, Y_SILL + 0.53, -1.08, 1.08);
    for (const s of SIDES) seat(p, end * 38.95, end, s > 0 ? 0.3 : -1.1, s > 0 ? 1.1 : -0.3, { h: 0.95, shell: p.body, shellC: PEARL });
  }
  noseFloor(p, line, 1.37, [0.17, 0.158, 0.14]);
  floor(p, 38.4, -0.34, 0.34, Y_SILL + 0.004, [0.24, 0.225, 0.2]);
}

// ================================================================================================================================
// VESPER: the garden train
// ================================================================================================================================
function vesper(p: TrainParts): void {
  const line: LineId = 'vesper', CREAM: RGB = [0.72, 0.64, 0.49], SAGE: RGB = [0.105, 0.2, 0.128], TIN: RGB = [0.45, 0.38, 0.27], LINING: RGB = [0.42, 0.27, 0.14];
  const roof = roofHalf(line), xRoof = NOSE.vesper.edge(Y_TOP - 1e-6), Y_LOW = 1.3;
  const vault = (t: number, d = 0): P2 => [(1.27 - d) * Math.cos(t), 2.98 + (0.62 - d) * Math.sin(t)];
  for (const k of cars(line)) {
    const r0 = k.c === 0 ? -xRoof : k.x0, r1 = k.c === METRO_TRAIN.cars - 1 ? xRoof : k.x1;
    const iC = 5; // sage crown over a cream shoulder
    for (const s of SIDES) p.body.extrude(roof.slice(0, iC + 1).map(([z, y]): P2 => [s * z, y]), r0, r1, s === -1, CREAM);
    p.body.extrude(mirror(roof.slice(iC)), r0, r1, false, SAGE);
    for (const s of SIDES) {
      p.body.extrude(lower(line, 0.5, s), k.s0, k.s1, s === -1, SAGE);
      for (const [a, b] of bays(k, DOOR_HALF)) {
        p.body.slab(a, b, Y_SILL, Y_LOW, s, 0, 0.03, SAGE);
        p.stripe.slab(a, b, Y_LOW - 0.035, Y_LOW + 0.045, s, 0.007, 0.007);
        // one picture window per bay, as wide as the door pockets allow
        const pa = a === k.s0 ? 0.14 : POCKET, pb = b === k.s1 ? 0.14 : POCKET;
        if (b - a - pa - pb > 0.7) {
          const w: Pane = { x0: a + pa, x1: b - pb, y0: 1.46, y1: 2.98, r: 0.24 };
          p.body.windowPanel({ x0: a, x1: b, y0: Y_LOW, y1: Y_BELT }, w, s, WALL, CREAM, LINING);
          p.body.windowRing(w, s, 0.022, 0.006, TIN);
          p.glass.slab(w.x0 - 0.02, w.x1 + 0.02, w.y0 - 0.02, w.y1 + 0.02, s, -0.03, 0.014, undefined, 0, 3);
          // timber sill shelf and jamb posts inside
          p.trim.box(w.x0 - 0.05, w.x1 + 0.05, 1.42, 1.45, s * 1.18, s * 1.34);
          bench(p, w.x0 + 0.02, w.x1 - 0.02, s);
        } else p.body.slab(a, b, Y_LOW, Y_BELT, s, 0, WALL, CREAM, 0, 3);
        // timber wall lining: boards below the sill and at the pockets
        for (let y = 1.12; y < 1.4; y += 0.095) p.trim.slab(a, b, y, y + 0.085, s, -WALL, 0.012);
        for (const [x0, x1] of [[a, a + pa], [b - pb, b]] as const) for (let y = 1.46; y < 2.9; y += 0.12) p.trim.slab(x0 + 0.01, x1 - 0.01, y, y + 0.108, s, -WALL, 0.012);
      }
      for (const d of k.doors) {
        doorLeaves(p, d, s, { g0: 1.5, g1: 2.96, stile: 0.075, frame: CREAM, panel: SAGE, ny: 3 });
        doorDisplay(p, d, s, 1.22, [0.55, 0.4, 0.2]);
        for (const o of [-0.86, 0.86]) p.trim.pole(d + o, s * 0.86, Y_SILL, 3.32, 0.024, 10);
      }
    }
    // slatted timber vault: boards along the car with dark gaps; two of the gaps carry light
    const v0 = Math.max(k.x0 + 0.04, -39.1), v1 = Math.min(k.x1 - 0.04, 39.1);
    const N = 15, step = Math.PI / N;
    for (let i = 0; i < N; i++) {
      const t0 = i * step + 0.012, t1 = (i + 1) * step - 0.03;
      ribbon(p.trim, v0, v1, vault(t0), vault(t1), [1, 1, 1]);
      const lit = i === 3 || i === N - 5;
      if (i < N - 1) ribbon(p.lights, v0, v1, vault(t1 - 0.002, -0.006), vault((i + 1) * step + 0.016, -0.006), lit ? WARM(3.2) : WARM(0.03));
    }
    for (const s of SIDES) ribbon(p.lights, v0, v1, [s * 1.24, 2.965], [s * 1.18, 2.965], WARM(1.5));
    runningGear(p, k, { fairing: 0, lamps: [1.6, 0.95, 0.45] });
    gangway(p, line, k);
  }
  const yC = roof[5]![1];
  roofToNose(line, xRoof, [Y_BELT, yC, 3.999], (_e, _s, fn, y0, y1) => p.body.surf(fn, 0, 1, y0, y1, 4, 5, roofOut, y0 < yC - 1e-6 ? CREAM : SAGE));
  buildNose(p, line, { body: CREAM, low: SAGE, bronze: TIN });
  for (const end of SIDES) {
    p.stripe.surf(noseFn(line, end), -QUARTER, QUARTER, Y_LOW - 0.035, Y_LOW + 0.045, 24, 1, noseOut(end), undefined, 0.008);
    for (const s of SIDES) lampRound(p, line, end, s * 0.72, 1.0, 0.12, [3.6, 3.0, 2.1], [1.5, 0.03, 0.02]);
    // half-height timber screen behind the pane, with a shelf
    for (let i = 0; i < 9; i++) p.trim.box(end * 39.5, end * 39.53, Y_SILL + 0.02, 1.62, -0.98 + i * 0.22, -0.78 + i * 0.22);
    p.trim.box(end * 39.36, end * 39.6, 1.62, 1.65, -1.02, 1.02);
  }
  noseFloor(p, line, 1.27, [0.1, 0.064, 0.036]);
  floor(p, 39.2, -0.42, 0.42, Y_SILL + 0.004, [0.026, 0.06, 0.034]);
  for (const s of SIDES) floor(p, 39.2, s > 0 ? 0.42 : -0.445, s > 0 ? 0.445 : -0.42, Y_SILL + 0.005, [0.2, 0.13, 0.06]);
}
/** Vesper's bench along the window: slatted timber seat box and back rail with green cushions. */
function bench(p: TrainParts, a: number, b: number, s: Side): void {
  const Z = (d: number): number => s * (1.27 - d), y = Y_SILL, n = Math.max(2, Math.round((b - a) / 0.6)), w = (b - a) / n;
  for (let i = 0; i < 4; i++) p.trim.box(a, b, y + 0.04 + i * 0.075, y + 0.105 + i * 0.075, Z(0.36), Z(0.385));
  p.trim.box(a, b, y + 0.34, y + 0.37, Z(0.02), Z(0.53));
  p.trim.box(a, b, y + 0.86, y + 0.905, Z(0.03), Z(0.085));
  for (const x of [a, b - 0.035]) p.trim.box(x, x + 0.035, y, y + 0.62, Z(0), Z(0.5));
  for (let i = 0; i < n; i++) {
    const x0 = a + i * w + 0.01, x1 = x0 + w - 0.02;
    p.upholstery.solid([[Z(0.06), y + 0.37], [Z(0.5), y + 0.37], [Z(0.535), y + 0.4], [Z(0.53), y + 0.455], [Z(0.47), y + 0.485], [Z(0.08), y + 0.47]], x0, x1);
    p.upholstery.solid([[Z(0.04), y + 0.5], [Z(0.15), y + 0.5], [Z(0.13), y + 0.8], [Z(0.09), y + 0.85], [Z(0.03), y + 0.85]], x0, x1);
  }
}

// ================================================================================================================================
// HALCYON: the deep night express
// ================================================================================================================================
function halcyon(p: TrainParts): void {
  const line: LineId = 'halcyon', DARK: RGB = [0.021, 0.0095, 0.0105], ROOF: RGB = [0.012, 0.011, 0.012], BRONZE: RGB = [0.44, 0.235, 0.095], PANEL: RGB = [0.05, 0.02, 0.018];
  const roof = roofHalf(line), xRoof = NOSE.halcyon.edge(Y_TOP - 1e-6);
  const xE = NOSE.halcyon.edge(Y_SILL);
  for (const k of cars(line)) {
    const r0 = k.c === 0 ? -xRoof : k.x0, r1 = k.c === METRO_TRAIN.cars - 1 ? xRoof : k.x1;
    p.body.extrude(mirror(roof.slice(7)), r0, r1, false, ROOF);
    for (const s of SIDES) {
      p.body.extrude(roof.slice(0, 8).map(([z, y]): P2 => [s * z, y]), r0, r1, s === -1, ROOF);
      // clerestory: a low warm glow behind bronze rails
      ribbonOut(p.lights, r0 + 0.2, r1 - 0.2, s, 0.656, 3.68, 3.8, AMBER(0.85));
      for (const y of [3.655, 3.805]) p.body.box(r0, r1, y, y + 0.022, s * 0.64, s * 0.672, BRONZE);
      for (let x = r0 + 0.2; x < r1; x += 0.62) p.body.quad([[x, 3.67, s * 0.668], [x + 0.03, 3.67, s * 0.668], [x + 0.03, 3.81, s * 0.668], [x, 3.81, s * 0.668]], [0, 0, s], BRONZE);
      // deep skirt hides the bogies
      p.body.extrude(lower(line, 0.3, s, 4), k.s0, k.s1, s === -1, DARK);
      p.body.slab(k.s0, k.s1, 0.62, 0.65, s, 0.01, 0.012, BRONZE);
      for (const [a, b] of bays(k, DOOR_HALF)) {
        const pa = a === k.s0 ? 0.24 : POCKET, pb = b === k.s1 ? 0.24 : POCKET, free = b - a - pa - pb;
        p.stripe.slab(a, b, 1.285, 1.335, s, 0.008, 0.008);
        for (const y of [1.262, 1.342, 2.985]) p.body.slab(a, b, y, y + 0.014, s, 0.012, 0.012, BRONZE);
        if (free < 0.6) p.body.slab(a, b, Y_SILL, Y_BELT, s, 0, WALL, DARK, 0, 2);
        else {
          const n = Math.max(1, Math.round(free / 1.85)), w = free / n;
          p.body.slab(a, a + pa, Y_SILL, Y_BELT, s, 0, WALL, DARK, 0, 2); p.body.slab(b - pb, b, Y_SILL, Y_BELT, s, 0, WALL, DARK, 0, 2);
          for (let i = 0; i < n; i++) {
            const x0 = a + pa + i * w, q: Pane = { x0: x0 + 0.17, x1: x0 + w - 0.17, y0: 1.72, y1: 2.72, r: 0.17 };
            p.body.windowPanel({ x0, x1: x0 + w, y0: Y_SILL, y1: Y_BELT }, q, s, WALL, DARK, PANEL);
            p.body.windowRing(q, s, 0.032, 0.014, BRONZE);
            p.glass.slab(q.x0 - 0.02, q.x1 + 0.02, q.y0 - 0.02, q.y1 + 0.02, s, -0.03, 0.014);
            // compartment: two wing seats, a small table and its lamp
            const m = (q.x0 + q.x1) / 2, zt = s * 1.02;
            for (const dir of SIDES) seat(p, m - dir * 0.24, dir, s > 0 ? 0.6 : -1.3, s > 0 ? 1.3 : -0.6, { h: 1.22, shell: p.upholstery, shellC: [1, 1, 1], arm: true });
            p.trim.box(m - 0.2, m + 0.2, Y_SILL + 0.7, Y_SILL + 0.725, s * 0.74, s * 1.36);
            p.trim.box(m - 0.02, m + 0.02, Y_SILL, Y_SILL + 0.7, zt - 0.02, zt + 0.02);
            p.trim.pole(m, s * 0.95, Y_SILL + 0.725, Y_SILL + 0.93, 0.012, 6);
            p.lights.pole(m, s * 0.95, Y_SILL + 0.93, Y_SILL + 1.07, 0.07, 12, AMBER(2.7));
            p.lights.quad([[m - 0.18, Y_SILL + 0.727, s * 0.78], [m + 0.18, Y_SILL + 0.727, s * 0.78], [m + 0.18, Y_SILL + 0.727, s * 1.34], [m - 0.18, Y_SILL + 0.727, s * 1.34]], [0, 1, 0], AMBER(0.2));
            p.lights.quad([[q.x0, 1.18, s * 1.34], [q.x1, 1.18, s * 1.34], [q.x1, 1.66, s * 1.335], [q.x0, 1.66, s * 1.335]], [0, 0, -s], [0.05, 0.016, 0.009]);
          }
        }
      }
      for (const d of k.doors) {
        doorLeaves(p, d, s, { g0: 1.72, g1: 2.72, stile: 0.14, frame: DARK, panel: DARK, ny: 1 });
        doorDisplay(p, d, s, 1.3, [0.6, 0.28, 0.08]);
        for (const o of [-0.92, 0.92]) p.trim.pole(d + o, s * 0.62, Y_SILL, 3.04, 0.022, 10);
        // bronze door surround
        for (const x of [d - DOOR_HALF - 0.03, d + DOOR_HALF]) p.body.slab(x, x + 0.03, Y_SILL, Y_BELT, s, 0.012, 0.02, BRONZE);
      }
    }
    // coffered ceiling: dark panels between bronze ribs, amber lines along both edges
    const c0 = Math.max(k.x0, -40.1), c1 = Math.min(k.x1, 40.1);
    ribbon(p.lights, c0, c1, [-1.36, 3.06], [1.36, 3.06], [0.034, 0.014, 0.011]);
    for (let x = c0 + 0.5; x < c1 - 0.05; x += 1.2) p.trim.box(x, x + 0.05, 3.0, 3.055, -1.34, 1.34);
    for (const s of SIDES) { p.trim.box(c0, c1, 2.99, 3.055, s * 0.56, s * 0.6); ribbon(p.lights, c0, c1, [s * 1.2, 3.04], [s * 1.26, 3.04], AMBER(2.3)); ribbon(p.lights, c0, c1, [s * 0.5, 3.05], [s * 0.55, 3.05], AMBER(1.2)); }
    runningGear(p, k, { fairing: 0, lamps: AMBER(1.4) });
    gangway(p, line, k);
  }
  roofToNose(line, xRoof, [Y_BELT, 3.599], (_e, _s, fn, y0, y1) => p.body.surf(fn, 0, 1, y0, y1, 2, 6, roofOut, ROOF));
  roofToNose(line, xRoof, [3.601, 3.9, 3.999], (_e, _s, fn, y0, y1) => p.body.surf(fn, 0, 1, y0, y1, 2, 3, roofOut, ROOF));
  buildNose(p, line, { body: DARK, low: DARK, bronze: BRONZE });
  for (const end of SIDES) {
    const fn = noseFn(line, end), out = noseOut(end);
    // bronze flutes across the front, the line colour between two of them
    for (const y of [0.78, 0.87, 0.96, 1.05]) flute(p.body, line, end, -1.02, 1.02, y, 0.036, 0.03, BRONZE);
    for (const y of [1.255, 1.342]) flute(p.body, line, end, -QUARTER, QUARTER, y, 0.018, 0.016, BRONZE);
    p.stripe.surf(fn, -QUARTER, QUARTER, 1.285, 1.335, 22, 1, out, undefined, 0.009);
    for (const s of SIDES) lampRound(p, line, end, s * 1.0, 1.47, 0.1, [3.4, 2.3, 1.2], [1.6, 0.03, 0.015]);
    lampRound(p, line, end, 0, 3.3, 0.12, [3.4, 2.3, 1.2], [0.9, 0.02, 0.01]);
    // dark console and bulkhead behind the screens
    p.trim.box(end * (xE - 0.1), end * (xE + 0.35), Y_SILL + 0.58, Y_SILL + 0.62, -1.2, 1.2);
    p.upholstery.box(end * (xE - 0.06), end * xE, Y_SILL, Y_SILL + 0.58, -1.25, 1.25);
  }
  noseFloor(p, line, 1.36, [0.022, 0.012, 0.01]);
  floor(p, xE - 0.6, -0.4, 0.4, Y_SILL + 0.004, [0.075, 0.009, 0.01]);
  for (const s of SIDES) floor(p, xE - 0.6, s > 0 ? 0.4 : -0.425, s > 0 ? 0.425 : -0.4, Y_SILL + 0.005, [0.13, 0.065, 0.024]);
}
/** Vertical lit ribbon on the outside of a clerestory, facing outward. */
const ribbonOut = (b: Builder, x0: number, x1: number, s: Side, z: number, y0: number, y1: number, c: RGB): void =>
  b.quad([[x0, y0, s * z], [x1, y0, s * z], [x1, y1, s * z], [x0, y1, s * z]], [0, 0, s], c);
/** Half-round bar lying across the nose at height y. */
function flute(b: Builder, line: LineId, end: Side, a0: number, a1: number, y: number, h: number, depth: number, c: RGB): void {
  const fn = noseFn(line, end), full = noseNormal(line, end), flat = (a: number): V3 => { const n = full(a, y); return norm([n[0], 0, n[2]]); };
  b.surf((a, t) => { const p = fn(a, y), n = flat(a), r = depth * Math.sin(t); return [p[0] + n[0] * r, y - (h / 2) * Math.cos(t), p[2] + n[2] * r]; }, a0, a1, 0, Math.PI, 14, 3, noseOut(end), c, 0, false,
    (a, t) => { const n = flat(a); return norm([(n[0] * Math.sin(t) * h) / 2, -Math.cos(t) * depth, (n[2] * Math.sin(t) * h) / 2]); });
}

/** Two backing planes and a ceiling: the lit saloon seen through the windows from far away. */
function farCard(p: TrainParts, line: LineId): void {
  const L = NOSE[line].edge(Y_SILL) - 0.1, z = 1.24;
  for (const s of SIDES) p.card.quad([[-L, Y_SILL + 0.05, s * z], [L, Y_SILL + 0.05, s * z], [L, 2.95, s * z], [-L, 2.95, s * z]], [0, 0, s]);
}

export function buildDesign(line: LineId): TrainParts {
  const hw = SECTION[line], B = (o?: ConstructorParameters<typeof Builder>[1]): Builder => new Builder(hw, o);
  const p: TrainParts = {
    body: B({ color: true }), glass: B(), doorFrame: B({ color: true, slide: true }), doorGlass: B({ slide: true }), lights: B({ color: true }), stripe: B(),
    underframe: B(), upholstery: B(), trim: B({ uv: true }), card: B(),
  };
  (line === 'meridian' ? meridian : line === 'vesper' ? vesper : halcyon)(p);
  farCard(p, line);
  return p;
}
