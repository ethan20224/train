// The four train designs (spec §7.6), all on the METRO_TRAIN envelope and the same door positions. Pure geometry, no scene wiring.
//  - Meridian, the view train: pearl white, a long raked nose, glass from the sill up over the roof to a slim spine, seats facing out.
//  - Vesper, the garden train: barrel body in cream over sage, one oval front pane, rounded picture windows, timber walls and slatted vault.
//  - Halcyon, the deep night express: slab-sided near-black oxblood with a clerestory, split screen, bronze flutes, lamps and leather.
//  - Vesper classic, the original train of the Deep: satin aluminium, one domed glass front in a thin line of light, window band, jade stripe.
// Frame: +X = travel, +Y up from the rail head, Z lateral, origin at the train centre. Both ends are the same nose; only the lamps differ.
import { METRO_TRAIN } from '../layoutMetro';
import { doorOffsets, type LineId } from './tracks';
import { Builder, cross, dot, norm, sub, type P2, type Pane, type RGB, type Side, type V3 } from './trainBuilder';
import { InteriorBuilder, KIND, SIGN_RECTS, type Finish } from './trainInterior';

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

/** What a rig can show: each line's own train, and the original one that takes turns with the garden train on Vesper. */
export type DesignId = LineId | 'vesperClassic';
export const lineOf = (design: DesignId): LineId => (design === 'vesperClassic' ? 'vesper' : design);

export interface TrainParts {
  body: Builder; glass: Builder; doorFrame: Builder; doorGlass: Builder; lights: Builder; stripe: Builder;
  underframe: Builder; /** Seats, poles, floors, linings and signs. */ upholstery: InteriorBuilder; trim: Builder; card: Builder;
}

const WARM_STRIP: RGB = [1.0, 0.56, 0.27];         // ~3500 K
export const WARM = (k: number): RGB => [WARM_STRIP[0] * k, WARM_STRIP[1] * k, WARM_STRIP[2] * k];
const AMBER = (k: number): RGB => [k, 0.46 * k, 0.15 * k];
const BLACK: RGB = [0.006, 0.006, 0.007];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const superRoof = (zb: number, n: number) => (y: number): number => (y >= Y_TOP ? 0 : zb * Math.pow(1 - Math.pow((y - Y_BELT) / (Y_TOP - Y_BELT), n), 1 / n));

/** Super-ellipse exponent of the classic roof: a little squarer than the others. */
const CLASSIC_ROOF = 2.4;
// ---- body sections: outer half-width at height y ------------------------------------------------------------------------------
const SECTION: Record<DesignId, (y: number) => number> = {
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
  vesperClassic: (y) => {
    if (y < Y_SILL) { const t = clamp01((Y_SILL - y) / 0.55); return HW - 0.16 * t * t; }
    if (y <= Y_BELT) return HW - (0.07 * (y - Y_SILL)) / (Y_BELT - Y_SILL);
    return superRoof(HW - 0.07, CLASSIC_ROOF)(y);
  },
};
export const halfWidthAt = (line: DesignId, y: number): number => SECTION[line](y);

/** Right half of the roof from the springing to the crown, as (z, y). */
function roofHalf(line: DesignId): P2[] {
  const hw = SECTION[line];
  if (line === 'halcyon') {
    const shoulder = [0, 0.35, 0.6, 0.78, 0.9, 0.97, 1].map((s): P2 => [hw(Y_BELT + 0.4999 * s), Y_BELT + 0.4999 * s]);
    return [...shoulder, [0.66, 3.6], [0.63, 3.9], [0.55, 3.95], [0.38, 3.98], [0, Y_TOP]];
  }
  const n = line === 'vesper' ? 2.0 : line === 'vesperClassic' ? CLASSIC_ROOF : 2.2, zb = hw(Y_BELT), out: P2[] = [];
  for (let i = 0; i <= 14; i++) { const t = (i / 14) * (Math.PI / 2); out.push([zb * Math.pow(Math.cos(t), 2 / n), Y_BELT + (Y_TOP - Y_BELT) * Math.pow(Math.sin(t), 2 / n)]); }
  return out;
}
const mirror = (half: readonly P2[]): P2[] => [...half, ...half.slice(0, -1).reverse().map(([z, y]): P2 => [-z, y])];
const inset = (pts: readonly P2[], d: number): P2[] => pts.map(([z, y]) => [z - Math.sign(z) * d, y - d * 0.6]);
const lower = (line: DesignId, y0: number, side: Side, n = 6): P2[] => Array.from({ length: n + 1 }, (_, i) => { const y = y0 + ((Y_SILL - y0) * i) / n; return [side * SECTION[line](y), y]; });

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
const NOSE: Record<DesignId, Nose> = {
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
  // one smooth dome with blunt shoulders; classicNose() lays it out round its glass
  vesperClassic: {
    y0: 0.55,
    edge: (y) => (y <= Y_BELT ? 39.9 : 39.9 - 0.95 * Math.pow((y - Y_BELT) / 0.9, 1.7)),
    profile: (y) => NOSE.vesperClassic.edge(y) + (TIP - 39.9) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(y - 1.9) / 2.101, 3.2))),
    e: 0.66,
    rows: [],
  },
};
type NoseFn = (a: number, y: number) => V3;
const noseFn = (line: DesignId, end: Side): NoseFn => {
  const n = NOSE[line], hw = SECTION[line];
  return (a, y0) => {
    const y = Math.min(y0, Y_TOP - 1e-4), x0 = n.edge(y), c = Math.max(0, Math.cos(a));
    return [end * (x0 + (n.profile(y) - x0) * Math.pow(c, n.e)), y, Math.sin(a) * hw(y)];
  };
};
const noseOut = (end: Side) => (p: V3): V3 => [end, (p[1] - 2) * 0.3, p[2]];

/** Outward normal of the nose surface at (a, y). */
const noseNormal = (line: DesignId, end: Side): NoseFn => {
  const fn = noseFn(line, end), out = noseOut(end), e = 2e-3;
  return (a, y) => {
    const o = out(fn(a, y)), g = cross(sub(fn(a + e, y), fn(a - e, y)), sub(fn(a, y + e), fn(a, y - e)));
    const m = Math.hypot(...g) < 1e-14 ? norm(o) : norm(g);
    return dot(m, o) < 0 ? [-m[0], -m[1], -m[2]] : m;
  };
};

interface Paint { body: RGB; low: RGB; bronze: RGB }
function buildNose(p: TrainParts, line: DesignId, paint: Paint): void {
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
function roofToNose(line: DesignId, xRoof: number, ys: readonly number[], add: (end: Side, side: Side, fn: (t: number, y: number) => V3, y0: number, y1: number) => void): void {
  const n = NOSE[line], hw = SECTION[line];
  for (const end of SIDES) for (const side of SIDES) for (let i = 0; i + 1 < ys.length; i++) {
    add(end, side, (t, y0) => { const y = Math.min(y0, Y_TOP - 1e-4); return [end * (xRoof + (n.edge(y) - xRoof) * t), y, side * hw(y)]; }, ys[i]!, ys[i + 1]!);
  }
}
const roofOut = (p: V3): V3 => [0, 1, p[2]];

const lampStrip = (p: TrainParts, line: DesignId, end: Side, a0: number, a1: number, y0: number, y1: number, front: RGB, rear: RGB, nu = 6): void =>
  p.lights.surf(noseFn(line, end), a0, a1, y0, y1, nu, 1, noseOut(end), end > 0 ? front : rear, 0.01);
function lampRound(p: TrainParts, line: DesignId, end: Side, a0: number, y0: number, r: number, front: RGB, rear: RGB): void {
  const fn = noseFn(line, end), wide = SECTION[line](y0) * Math.cos(a0) + 0.35 * Math.sin(Math.abs(a0));
  const disc = (u: number, t: number): V3 => fn(a0 + (u * r * Math.cos(t)) / wide, y0 + u * r * Math.sin(t));
  p.lights.surf(disc, 0.02, 0.72, 0, Math.PI * 2, 1, 14, noseOut(end), end > 0 ? front : rear, 0.012);
  p.body.surf(disc, 0.72, 1, 0, Math.PI * 2, 1, 14, noseOut(end), [0.5, 0.5, 0.5], 0.016);
}

// ---- shared running gear, doors, gangways -----------------------------------------------------------------------------------------
interface Car { c: number; x0: number; x1: number; /** Extent of the straight sides (the end cars stop at the nose). */ s0: number; s1: number; doors: number[] }
function cars(line: DesignId): Car[] {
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

function runningGear(p: TrainParts, k: Car, o: { fairing: number; lamps: RGB; /** A deep skirt hides everything between the bogies. */ skirted?: boolean }): void {
  const u = p.underframe, [xa, xb] = [k.x0 + 3.2, k.x1 - 3.2];
  // underfloor equipment between the bogies: shallow pans with cross joints, seen from below through the bridge's slots
  if (!o.skirted) for (let x = xa + 1.6; x < xb - 1.6; x += 1.9) {
    const x1 = Math.min(x + 1.78, xb - 1.6);
    for (const s of SIDES) u.box(x, x1, 0.36 - o.fairing, 0.56, s * 0.3, s * 1.14);
    u.box(x + 0.1, x1 - 0.1, 0.42, 0.56, -0.24, 0.24);
    for (const s of SIDES) u.bar(x, x1, 0.44, s * 0.27, 0.022, 6);
  }
  u.box(k.x0 + 0.9, k.x1 - 0.9, 0.5, 0.57, -1.05, 1.05);
  for (const bx of [xa, xb]) {
    for (const s of SIDES) {
      u.box(bx - 1.3, bx + 1.3, 0.3, 0.44, s * 0.78, s * 0.92);
      for (const wx of [bx - 0.95, bx + 0.95]) { u.wheel(wx, 0.42, s * 0.62, s * 0.76, 0.42, o.skirted ? 8 : 14); u.box(wx - 0.11, wx + 0.11, 0.3, 0.52, s * 0.9, s * 1.0); }
      u.box(bx - 0.16, bx + 0.16, 0.42, 0.58, s * 0.7, s * 0.86);
    }
    u.box(bx - 0.22, bx + 0.22, 0.28, 0.5, -0.78, 0.78);
    for (const wx of [bx - 0.95, bx + 0.95]) u.wheel(wx, 0.42, -0.62, 0.62, 0.07, o.skirted ? 5 : 8);
    // inspection lamps on the bogie frames, facing down
    for (const wx of [bx - 0.45, bx + 0.45]) p.lights.quad([[wx - 0.05, 0.276, -0.26], [wx + 0.05, 0.276, -0.26], [wx + 0.05, 0.276, 0.26], [wx - 0.05, 0.276, 0.26]], [0, -1, 0], o.lamps);
  }
}
function gangway(p: TrainParts, line: DesignId, k: Car, half: number): void {
  if (k.c === METRO_TRAIN.cars - 1) return;
  const a = k.x1, b = k.x1 + METRO_TRAIN.gap, hw = SECTION[line], roof = roofHalf(line);
  p.underframe.extrude(mirror(roof).map(([z, y]): P2 => [z - Math.sign(z) * 0.04, y - 0.03]), a, b);
  for (const s of SIDES) {
    p.underframe.extrude(lower(line, 0.6, s).map(([z, y]): P2 => [z - s * 0.04, y]), a, b, s === -1);
    p.underframe.extrude([1.1, 1.6, 2.1, 2.6, 3.1].map((y): P2 => [s * (hw(y) - 0.04), y]), a, b, s === -1);
  }
  // inside: a dark hide portal between the cars
  const top = line === 'halcyon' ? 3.0 : line === 'vesper' ? 3.46 : line === 'vesperClassic' ? 3.27 : 3.6, N = 12, arch = Array.from({ length: N + 1 }, (_, i): P2 => { const t = Math.PI * (i / N), e = 2 / 5; return [half * Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** e, 2.4 + (top - 2.4) * Math.sin(t) ** e]; });
  p.upholstery.use({ k: KIND.shell, c: [0.028, 0.026, 0.025] }).extrude([[half, Y_SILL], ...arch, [-half, Y_SILL]], a - 0.03, b + 0.03, true);
}
/** Two sliding leaves per doorway: a frame round a pane from `g0` to `g1`, solid below it. */
function doorLeaves(p: TrainParts, d: number, side: Side, o: { g0: number; g1: number; stile: number; frame: RGB; panel: RGB; ny: number; metal: RGB; inset?: RGB }): void {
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
    // inside: rubber nosing, kick plate, inset panel, sunk pull
    const F = (a: number, b: number, y0: number, y1: number, off: number, c: RGB): void => p.doorFrame.face(a, b, y0, y1, side, off, c, sl), nose = leaf < 0 ? x1 - 0.02 : x0 + 0.02, pull = leaf < 0 ? x1 - w * 0.5 - 0.02 : x0 + w * 0.5 + 0.02;
    F(Math.min(nose, leaf < 0 ? x1 : x0), Math.max(nose, leaf < 0 ? x1 : x0), Y_SILL, Y_BELT, -0.0815, [0.012, 0.012, 0.013]);
    if (o.g0 - Y_SILL > 0.3) {
      F(x0 + 0.03, x1 - 0.03, Y_SILL + 0.02, Y_SILL + 0.16, -0.0815, o.metal);
      F(x0 + 0.06, x1 - 0.06, Y_SILL + 0.2, o.g0 - 0.05, -0.0812, o.metal); F(x0 + 0.066, x1 - 0.066, Y_SILL + 0.206, o.g0 - 0.056, -0.0818, o.inset ?? o.panel);
    } else F(x0 + 0.03, x1 - 0.03, Y_SILL + 0.015, o.g0 - 0.015, -0.0815, o.metal);
    if (w > 0.06) { F(pull - 0.016, pull + 0.016, 1.98, 2.3, -0.0815, o.metal); F(pull - 0.01, pull + 0.01, 1.986, 2.294, -0.082, BLACK); }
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

/** The rounded ends of the saloon floor, as quads. */
function noseDeck(line: DesignId, half: number, y: number, add: (a: V3, b: V3, c: V3, d: V3) => void): void {
  const x0 = NOSE[line].edge(Y_SILL), N = 14;
  for (const end of SIDES) {
    const fn = noseFn(line, end), at = (i: number): V3 => { const a = -QUARTER + (Math.PI * i) / N, q = fn(a, Y_SILL), k = half / SECTION[line](Y_SILL); return [end * Math.max(x0, Math.abs(q[0]) - 0.12), y, q[2] * k]; };
    for (let i = 0; i < N; i++) { const a = at(i), b = at(i + 1); add([end * x0, y, a[2]], a, b, [end * x0, y, b[2]]); }
  }
}
/** The saloon floor from the straight sides into both rounded noses. */
function noseFloor(p: TrainParts, line: DesignId, half: number, c: RGB): void {
  floor(p, NOSE[line].edge(Y_SILL), -half, half, Y_SILL, c);
  noseDeck(line, half, Y_SILL, (a, b, q, d) => p.lights.quad([a, b, q, d], [0, 1, 0], c));
}

// ---- interior fittings --------------------------------------------------------------------------------------------------------------
const UP: V3 = [0, 1, 0];
/** Unit vector to the right of someone facing a wall whose face looks along -z * side, or an end sign looking along x * dir. */
const alongWall = (side: Side): V3 => [-side, 0, 0];
const acrossCar = (dir: Side): V3 => [0, 0, -dir];
/** Seat frame: `d` back from the front edge, `h` above the floor. */
const seatAt = (x: number, dir: Side) => (d: number, h: number): P2 => [x - dir * d, Y_SILL + h];
const outline = (at: (d: number, h: number) => P2, pts: ReadonlyArray<readonly [number, number]>): P2[] => pts.map(([d, h]) => at(d, h));
/** Grab pole: floor flange, straight shaft, a gentle bend at the top into wall or ceiling. */
function grabPole(u: InteriorBuilder, x: number, z: number, top: number, end: V3, r: number, metal: Finish, grip?: Finish, steps = 4): void {
  u.use(metal);
  u.tube([[x, Y_SILL + 0.012, z], [x, top, z], end], r, 0.24, 6, steps);
  u.lathe(x, z, [[r * 2.4, Y_SILL + 0.006], [r, Y_SILL + 0.03]], 8);
  if (grip) { u.use(grip); u.lathe(x, z, [[r, 1.98], [r * 1.24, 2.0], [r * 1.24, 2.52]], 7); }
}
/** Box over a doorway with the line's route strip on its face; the dot display runs under it. */
function doorHeader(u: InteriorBuilder, line: LineId, d: number, s: Side, z: number, f: Finish): void {
  const w = 0.74, y0 = 2.905, y1 = 3.092, b = z + 0.09;
  u.use(f);
  u.quad([[d - w, y0, s * z], [d + w, y0, s * z], [d + w, y1, s * z], [d - w, y1, s * z]], [0, 0, -s]);
  u.quad([[d - w, y0, s * z], [d + w, y0, s * z], [d + w, y0, s * b], [d - w, y0, s * b]], [0, -1, 0]);
  for (const e of SIDES) u.quad([[d + e * w, y0, s * z], [d + e * w, y1, s * z], [d + e * w, y1, s * b], [d + e * w, y0, s * b]], [e, 0, 0]);
  u.sign([d, 3.038, s * (z - 0.003)], alongWall(s), UP, 1.26, SIGN_RECTS.strip[line]);
}
/** Route map in a thin frame, on a wall whose face is at `z` where the map hangs. */
function wallMap(u: InteriorBuilder, line: LineId, x: number, y: number, s: Side, z: number, w: number, frame: Finish): void {
  const r = SIGN_RECTS.map[line], h = (w * r[3]) / r[2];
  u.use(frame); u.panel([x, y, s * (z - 0.006)], alongWall(s), UP, w + 0.03, h + 0.03);
  u.sign([x, y, s * (z - 0.009)], alongWall(s), UP, w, r);
}
/** Sign hung across the aisle, read from both ends. */
function blade(u: InteriorBuilder, line: LineId, x: number, y: number, top: number, w: number, f: Finish, metal: Finish): void {
  const h = (w * 100) / 816;
  u.use(f); u.box(x - 0.014, x + 0.014, y - h / 2 - 0.014, y + h / 2 + 0.014, -w / 2 - 0.014, w / 2 + 0.014);
  for (const e of SIDES) u.sign([x + e * 0.0165, y, 0], acrossCar(e), UP, w, SIGN_RECTS.blade[line]);
  u.use(metal); for (const z of [-w * 0.36, w * 0.36]) u.tube([[x, y + h / 2, z], [x, top, z]], 0.007, 0, 5);
}
/** Floor of the saloon in the interior material, just over the plain one that stays when the interior is dropped. */
function saloonFloor(u: InteriorBuilder, line: DesignId, half: number, lay: Finish, runner?: { half: number; f: Finish }): void {
  const xe = NOSE[line].edge(Y_SILL), y = Y_SILL + 0.005;
  u.use(lay); noseDeck(line, half, y, (a, b, c, d) => u.quad([a, b, c, d], [0, 1, 0]));
  for (let i = 0; i < 4; i++) {
    const a = -xe + (i * xe) / 2, b = a + xe / 2, R = runner?.half ?? 0;
    u.use(lay); for (const [z0, z1] of runner ? [[-half, -R], [R, half]] as const : [[-half, half]] as const) u.quad([[a, y, z0], [b, y, z0], [b, y, z1], [a, y, z1]], UP);
    if (runner) { u.use(runner.f); const q = (x: number): number => Math.max(-xe + 0.5, Math.min(xe - 0.5, x)); u.quad([[q(a), y + 0.004, -R], [q(b), y + 0.004, -R], [q(b), y + 0.004, R], [q(a), y + 0.004, R]], UP); }
  }
}
/** Ribbed plate at a doorway. */
const tread = (u: InteriorBuilder, d: number, s: Side, c: RGB): void => { u.use({ k: KIND.tread, c }); u.quad([[d - DOOR_HALF, Y_SILL + 0.014, s * 1.2], [d + DOOR_HALF, Y_SILL + 0.014, s * 1.2], [d + DOOR_HALF, Y_SILL + 0.014, s * 1.385], [d - DOOR_HALF, Y_SILL + 0.014, s * 1.385]], UP); };
/** Opal diffuser along the car: a shallow lens hanging from a ceiling at height y, brightest along its middle. */
function diffuser(p: TrainParts, x0: number, x1: number, y: number, z: number, half: number, drop: number, c: RGB): void {
  const n = 4, pt = (i: number): P2 => { const a = Math.PI * (i / n); return [z - half * Math.cos(a), y - drop * Math.sin(a)]; }, k = (i: number): RGB => { const v = 0.5 + 0.5 * Math.sin(Math.PI * (i / n)); return [c[0] * v, c[1] * v, c[2] * v]; };
  for (let i = 0; i < n; i++) { const a = pt(i), b = pt(i + 1); p.lights.quad([[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]], [0, -1, 0], [k(i), k(i), k(i + 1), k(i + 1)]); }
}

// ================================================================================================================================
// MERIDIAN: the view train
// ================================================================================================================================
const MER = {
  wool: { k: KIND.wool, c: [0.022, 0.044, 0.084] }, back: { k: KIND.woolFluted, c: [0.022, 0.044, 0.084] }, shell: { k: KIND.shell, c: [0.52, 0.5, 0.465] }, arm: { k: KIND.leather, c: [0.2, 0.17, 0.135] },
  steel: { k: KIND.metal, c: [0.62, 0.61, 0.59] }, floor: { k: KIND.terrazzo, c: [0.2, 0.187, 0.166] },
} as const satisfies Record<string, Finish>;
/** Two seats side by side in one moulded shell, on a pair of legs, with an aisle armrest and a grab handle on the aisle shoulder. */
function viewPair(u: InteriorBuilder, x: number, dir: Side, s: Side): void {
  const at = seatAt(x, dir), Z = (z: number): number => s * z;
  for (const [z0, z1] of [[0.385, 0.842], [0.858, 1.315]] as const) {
    const outer = (z0 < 0.5) === s > 0, caps = [outer, !outer] as const; // the ends that touch need no closing
    u.use(MER.wool).pad({ axis: 'z', w0: Z(z0), w1: Z(z1), r: 0.04, inside: at(0.25, 0.41), lines: [2.6, 5.6], outline: outline(at, [[0.07, 0.37], [0.012, 0.392], [0, 0.43], [0.035, 0.47], [0.14, 0.487], [0.32, 0.472], [0.47, 0.468]]), caps });
    u.use(MER.back).pad({ axis: 'z', w0: Z(z0), w1: Z(z1), r: 0.04, inside: at(0.6, 0.72), lines: [0.7, 4.1], outline: outline(at, [[0.43, 0.47], [0.407, 0.55], [0.424, 0.68], [0.474, 0.86], [0.497, 0.97], [0.512, 1.05], [0.545, 1.085], [0.59, 1.088]]), caps });
  }
  u.use(MER.shell).pad({ axis: 'z', w0: Z(0.368), w1: Z(1.332), r: 0.03, inside: at(0.5, 0.75), outline: outline(at, [[0.55, 1.106], [0.6, 1.1], [0.624, 1.055], [0.61, 0.95], [0.578, 0.72], [0.548, 0.48], [0.5, 0.36], [0.44, 0.37]]) });
  const [xa] = at(0.03, 0), [xb, yp] = at(0.52, 0.366);
  u.quad([[xa, yp, Z(0.38)], [xb, yp, Z(0.38)], [xb, yp, Z(1.32)], [xa, yp, Z(1.32)]], [0, -1, 0]);
  u.use(MER.steel);
  for (const z of [0.55, 1.15]) { const [f, y] = at(0.2, 0.37), [g] = at(0.34, 0); u.tube([[f, y, Z(z)], [g, Y_SILL, Z(z)]], 0.02, 0, 5); }
  const [a0, ay] = at(0.16, 0.47), [a1, a2] = at(0.16, 0.63);
  u.tube([[a0, ay, Z(0.366)], [a1, a2, Z(0.366)]], 0.011, 0, 5);
  const [h0, hy] = at(0.603, 1.05), [h1, ht] = at(0.614, 1.15);
  u.tube([[h0, hy, Z(0.41)], [h1, ht, Z(0.41)], [h1, ht, Z(0.6)], [h0, hy, Z(0.6)]], 0.0105, 0.04, 4, 2);
  u.use(MER.arm).pad({ axis: 'z', w0: Z(0.338), w1: Z(0.392), r: 0.014, plain: true, inside: at(0.28, 0.62), outline: outline(at, [[0.12, 0.612], [0.105, 0.64], [0.14, 0.662], [0.47, 0.668]]) });
}
function meridian(p: TrainParts): void {
  const line: LineId = 'meridian', PEARL: RGB = [0.8, 0.79, 0.76], SILVER: RGB = [0.42, 0.43, 0.45], SHADE: RGB = [0.5, 0.49, 0.47];
  const roof = roofHalf(line), iSpine = roof.findIndex(([z]) => z < 0.52), pane = roof.slice(0, iSpine + 1), spine = roof.slice(iSpine);
  const xRoof = NOSE.meridian.edge(Y_TOP - 1e-6), FRAME = 0.085, yCant = 3.05, u = p.upholstery;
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
        // inside: cased jambs, a rounded sill rail over the glow, a cove under the cant rail
        u.use(MER.shell);
        for (const [x0, x1] of [[a, a + ja], [b - jb, b]] as const) {
          u.face(x0, x1, 1.3, yCant, s, -0.075);
          for (const [x, n] of [[x0, -1], [x1, 1]] as const) u.quad([[x, 1.3, s * 1.41], [x, yCant, s * 1.35], [x, yCant, s * 1.3], [x, 1.3, s * 1.37]], [n, 0, 0]);
        }
        const rail = (pts: readonly P2[]): void => u.extrude(pts.map(([z, y]): P2 => [s * z, y]), a, b, s > 0);
        rail([[1.4, 1.345], [1.345, 1.345], [1.322, 1.335], [1.313, 1.312], [1.322, 1.29], [1.35, 1.284]]);
        rail([[1.335, 3.14], [1.3, 3.1], [1.295, 3.06], [1.315, 3.03], [1.36, 3.022]]);
      }
      for (const d of k.doors) {
        doorLeaves(p, d, s, { g0: Y_SILL + 0.12, g1: Y_BELT - 0.06, stile: 0.035, frame: PEARL, panel: PEARL, ny: 1, metal: SILVER });
        doorHeader(u, line, d, s, 1.302, MER.shell); doorDisplay(p, d, s, 1.299, [0.5, 0.6, 0.75]); tread(u, d, s, [0.5, 0.5, 0.5]);
        for (const e of SIDES) grabPole(u, d + e * 0.95, s * 0.92, 2.95, [d + e * 0.95, 3.09, s * 1.33], 0.017, MER.steel);
      }
      // pairs of seats at the glass, each half of the train looking its own way out
      for (const [a, b] of bays(k, DOOR_HALF + 0.42)) {
        const n = Math.floor((b - a - 0.1) / 0.88), dir: Side = (a + b) / 2 > 0 ? 1 : -1, pad = (b - a - n * 0.88) / 2;
        for (let i = 0; i < n; i++) {
          const x = dir > 0 ? a + pad + (i + 1) * 0.88 - 0.18 : a + pad + i * 0.88 + 0.18;
          viewPair(u, x, dir, s);
        }
      }
      // sill glow on the inner wall
      p.lights.quad([[k.s0, 1.12, s * 1.37], [k.s1, 1.12, s * 1.37], [k.s1, 1.28, s * 1.365], [k.s0, 1.28, s * 1.365]], [0, 0, -s], WARM(0.16));
    }
    // spine lining: pale panel with two light lines; it also hides the opaque roof strip from below
    const wash: ReadonlyArray<readonly [number, number, number]> = [[-0.52, 3.85, 0.3], [-0.44, 3.86, 0.62], [-0.37, 3.862, 0.9], [-0.3, 3.862, 0.62], [-0.18, 3.868, 0.36], [0, 3.872, 0.26]]; // z, y, brightness beside the lamps
    const half2 = [...wash, ...wash.slice(0, -1).reverse().map(([z, y, k]) => [-z, y, k] as const)];
    for (let i = 0; i + 1 < half2.length; i++) { const [z0, ya, ka] = half2[i]!, [z1, yb, kb] = half2[i + 1]!, c = (k: number): RGB => [k, k * 0.9, k * 0.76]; p.lights.quad([[r0, ya, z0], [r1, ya, z0], [r1, yb, z1], [r0, yb, z1]], [0, -1, 0], [c(ka), c(ka), c(kb), c(kb)]); }
    // opal lamp strips in 2.4 m lengths, a dark joint and a slim air slot between them
    for (let x = r0 + 0.1; x < r1 - 0.4; x += 2.4) {
      for (const s of SIDES) diffuser(p, x, Math.min(x + 2.36, r1 - 0.1), 3.856, s * 0.37, 0.04, 0.022, WARM(3.4));
      ribbon(p.lights, x + 0.3, Math.min(x + 2.06, r1 - 0.2), [-0.035, 3.866], [0.035, 3.866], [0.018, 0.018, 0.02]);
    }
    for (const x of [k.x0 + 3.33, k.x1 - 3.33]) blade(u, line, x, 3.42, 3.87, 0.86, MER.shell, MER.steel);
    runningGear(p, k, { fairing: 0.06, lamps: [3.4, 2.5, 1.6] });
    gangway(p, line, k, 1.3);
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
    for (const s of SIDES) viewPair(u, end * 38.95, end, s);
  }
  noseFloor(p, line, 1.37, [0.17, 0.158, 0.14]);
  saloonFloor(u, line, 1.37, MER.floor);
}

// ================================================================================================================================
// VESPER: the garden train
// ================================================================================================================================
const VES = {
  wool: { k: KIND.wool, c: [0.022, 0.082, 0.04] }, back: { k: KIND.woolFluted, c: [0.022, 0.082, 0.04] }, brass: { k: KIND.metal, c: [0.72, 0.48, 0.2] }, grip: { k: KIND.leather, c: [0.17, 0.08, 0.032] },
  floor: { k: KIND.parquet, c: [0.135, 0.076, 0.037] }, runner: { k: KIND.runner, c: [0.011, 0.033, 0.018] }, cream: { k: KIND.shell, c: [0.6, 0.52, 0.38] },
} as const satisfies Record<string, Finish>;
/** Leather loop with a turned bar, hanging from the ceiling rail. */
function strap(u: InteriorBuilder, x: number, y: number, z: number, grip: Finish = VES.grip, metal: Finish = VES.brass): void {
  u.use(grip); u.box(x - 0.014, x + 0.014, y - 0.2, y + 0.016, z - 0.018, z + 0.018);
  u.use(metal); u.tube([[x, y - 0.19, z], [x - 0.062, y - 0.29, z], [x + 0.062, y - 0.29, z], [x, y - 0.19, z]], 0.0075, 0.03, 4, 2);
}
function vesper(p: TrainParts): void {
  const line: LineId = 'vesper', CREAM: RGB = [0.72, 0.64, 0.49], SAGE: RGB = [0.105, 0.2, 0.128], TIN: RGB = [0.45, 0.38, 0.27];
  const roof = roofHalf(line), xRoof = NOSE.vesper.edge(Y_TOP - 1e-6), Y_LOW = 1.3, u = p.upholstery;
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
          p.body.windowPanel({ x0: a, x1: b, y0: Y_LOW, y1: Y_BELT }, w, s, WALL, CREAM, p.trim, [0.006, 0.018]);
          p.body.windowRing(w, s, 0.022, 0.006, TIN);
          p.trim.windowCasing(w, s, WALL, 0.055, 0.018);
          p.glass.slab(w.x0 - 0.02, w.x1 + 0.02, w.y0 - 0.02, w.y1 + 0.02, s, -0.03, 0.014, undefined, 0, 3);
          // timber sill shelf and jamb posts inside
          bench(p, w.x0 + 0.02, w.x1 - 0.02, s);
        } else p.body.slab(a, b, Y_LOW, Y_BELT, s, 0, WALL, CREAM, 0, 3);
        // timber wall lining: boards below the sill and at the pockets
        for (let y = 1.12; y < 1.4; y += 0.095) p.trim.plank(a, b, y, y + 0.085, s, -WALL, 0.012);
        for (const [x0, x1] of [[a, a + pa - 0.055], [b - pb + 0.055, b]] as const) {
          for (let y = 1.42; y < 2.9; y += 0.12) p.trim.plank(x0 + 0.01, x1 - 0.01, y, y + 0.108, s, -WALL, 0.012);
          if (x1 - x0 > 0.6 && b - a > 2) (x0 === a) === s > 0 ? wallMap(u, line, (x0 + x1) / 2 + (x0 === a ? 0.05 : -0.05), 2.32, s, SECTION.vesper(2.6) - WALL - 0.016, 0.44, VES.brass) : u.sign([(x0 + x1) / 2, 2.5, s * (SECTION.vesper(2.5) - WALL - 0.018)], alongWall(s), UP, 0.46, SIGN_RECTS.notice[line]);
        }
      }
      for (const d of k.doors) {
        doorLeaves(p, d, s, { g0: 1.5, g1: 2.96, stile: 0.075, frame: CREAM, panel: SAGE, ny: 3, metal: TIN, inset: [0.13, 0.24, 0.155] });
        doorHeader(u, line, d, s, 1.222, VES.cream); doorDisplay(p, d, s, 1.219, [0.55, 0.4, 0.2]); tread(u, d, s, [0.6, 0.42, 0.2]);
        for (const o of [-0.86, 0.86]) grabPole(u, d + o, s * 0.84, 3.02, [d + o, 3.5, s * 0.6], 0.018, VES.brass, VES.grip);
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
    // bentwood ribs either side of every doorway, a brass strap rail between them
    const rib = (x: number): void => {
      const n = 12, w = 0.032, V = (i: number, d: number): P2 => vault(0.03 + ((Math.PI - 0.06) * i) / n, d);
      for (let i = 0; i < n; i++) {
        const a = V(i, 0.05), b = V(i + 1, 0.05), A = V(i, 0), B = V(i + 1, 0), t = (Math.PI * (i + 0.5)) / n;
        p.trim.quad([[x - w, a[1], a[0]], [x + w, a[1], a[0]], [x + w, b[1], b[0]], [x - w, b[1], b[0]]], [0, -Math.sin(t), -Math.cos(t)]);
        for (const e of SIDES) p.trim.quad([[x + e * w, a[1], a[0]], [x + e * w, b[1], b[0]], [x + e * w, B[1], B[0]], [x + e * w, A[1], A[0]]], [e, 0, 0]);
      }
    };
    for (const d of k.doors) for (const e of SIDES) rib(d + e * 1.12);
    for (const s of SIDES) k.doors.slice(0, -1).forEach((d, i) => {
      const a = d + 1.12, b = k.doors[i + 1]! - 1.12, z = s * 0.6, y = 3.24;
      u.use(VES.brass); u.tube([[a, y + 0.2, z], [a, y, z], [b, y, z], [b, y + 0.2, z]], 0.011, 0.07, 6, 3);
      for (let j = 0; j < 4; j++) strap(u, a + 0.55 + (j * (b - a - 1.1)) / 3, y, z);
    });
    blade(u, line, (k.x0 + k.x1) / 2, 3.36, 3.6, 0.7, VES.cream, VES.brass);
    for (const s of SIDES) ribbon(p.lights, v0, v1, [s * 1.24, 2.965], [s * 1.18, 2.965], WARM(1.5));
    runningGear(p, k, { fairing: 0, lamps: [1.6, 0.95, 0.45] });
    gangway(p, line, k, 1.2);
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
  noseFloor(p, line, 1.33, [0.1, 0.064, 0.036]);
  saloonFloor(u, line, 1.33, VES.floor, { half: 0.4, f: VES.runner });
}
/** Vesper's bench along the window: slatted timber box, bentwood arms, piped green wool; the back rail doubles as the window sill. */
function bench(p: TrainParts, a: number, b: number, s: Side): void {
  const Z = (d: number): number => s * (1.27 - d), y = Y_SILL, n = Math.max(2, Math.round((b - a) / 0.6)), w = (b - a - 0.1) / n, u = p.upholstery;
  for (let i = 0; i < 5; i++) { const y0 = y + 0.03 + i * 0.062, z = Z(0.4 - 0.012 * (4 - i)); p.trim.quad([[a, y0, z], [b, y0, z], [b, y0 + 0.05, z], [a, y0 + 0.05, z]], [0, 0, -s]); p.trim.quad([[a, y0 + 0.05, z], [b, y0 + 0.05, z], [b, y0 + 0.05, z + s * 0.02], [a, y0 + 0.05, z + s * 0.02]], UP); }
  p.trim.extrude([[Z(0.4), y + 0.335], [Z(0.52), y + 0.335], [Z(0.545), y + 0.35], [Z(0.545), y + 0.368], [Z(0.52), y + 0.382]], a, b, s > 0);
  p.trim.extrude([[Z(0.09), y + 0.84], [Z(0.112), y + 0.86], [Z(0.112), y + 0.885], [Z(0.095), y + 0.9], [Z(-0.09), y + 0.9]], a, b, s > 0);
  for (const [x, e] of [[a, 1], [b, -1]] as const) {
    // bentwood arm: a rounded loop standing on the floor, capped in leather
    p.trim.solid([[Z(0.02), y], [Z(0.5), y], [Z(0.53), y + 0.3], [Z(0.545), y + 0.55], [Z(0.52), y + 0.625], [Z(0.46), y + 0.655], [Z(0.2), y + 0.665], [Z(0.02), y + 0.665]], x, x + e * 0.036);
    u.use(VES.grip).pad({ axis: 'x', w0: x - 0.006, w1: x + e * 0.036 + e * 0.006, r: 0.012, plain: true, inside: [Z(0.3), y + 0.6], outline: [[Z(0.552), y + 0.56], [Z(0.526), y + 0.638], [Z(0.46), y + 0.672], [Z(0.18), y + 0.682]] });
  }
  for (let i = 0; i < n; i++) {
    const x0 = a + 0.05 + i * w + 0.004, x1 = x0 + w - 0.008;
    u.use(VES.wool).pad({ axis: 'x', w0: x0, w1: x1, r: 0.04, inside: [Z(0.3), y + 0.41], lines: [1.2, 4.4], outline: [[Z(0.1), y + 0.478], [Z(0.28), y + 0.492], [Z(0.46), y + 0.494], [Z(0.53), y + 0.47], [Z(0.545), y + 0.425], [Z(0.52), y + 0.382]], caps: [i === 0, i === n - 1] });
    u.use(VES.back).pad({ axis: 'x', w0: x0, w1: x1, r: 0.04, inside: [Z(0.02), y + 0.66], lines: [0.6, 3.6], outline: [[Z(0.15), y + 0.48], [Z(0.185), y + 0.54], [Z(0.18), y + 0.66], [Z(0.15), y + 0.78], [Z(0.125), y + 0.83], [Z(0.08), y + 0.845]], caps: [i === 0, i === n - 1] });
  }
}

// ================================================================================================================================
// HALCYON: the deep night express
// ================================================================================================================================
const HAL = {
  hide: { k: KIND.leather, c: [0.062, 0.0085, 0.0085] }, back: { k: KIND.leatherFluted, c: [0.062, 0.0085, 0.0085] }, bronze: { k: KIND.metal, c: [0.55, 0.32, 0.14] }, veneer: { k: KIND.veneer, c: [0.055, 0.0235, 0.0135] },
  floor: { k: KIND.parquet, c: [0.062, 0.03, 0.017] }, runner: { k: KIND.runner, c: [0.04, 0.0055, 0.0065] }, black: { k: KIND.shell, c: [0.012, 0.009, 0.009] }, grip: { k: KIND.leather, c: [0.05, 0.02, 0.012] },
} as const satisfies Record<string, Finish>;
/** Wing chair: piped seat, fluted back, wings and rolled arms in oxblood leather on a bronze-toed plinth. The arm at the wall is left plain. */
function wingChair(u: InteriorBuilder, x: number, dir: Side, s: Side): void {
  const at = seatAt(x, dir), Z = (z: number): number => s * z, z0 = 0.6, z1 = 1.3;
  u.use(HAL.hide).pad({ axis: 'z', w0: Z(z0 + 0.08), w1: Z(z1 - 0.07), r: 0.045, inside: at(0.25, 0.4), lines: [2.5, 5.6], outline: outline(at, [[0.05, 0.33], [0.005, 0.37], [0, 0.43], [0.04, 0.485], [0.15, 0.508], [0.32, 0.495], [0.5, 0.48]]), caps: [false, false] });
  u.use(HAL.back).pad({ axis: 'z', w0: Z(z0 + 0.05), w1: Z(z1 - 0.05), r: 0.05, inside: at(0.62, 0.8), lines: [0.6, 3.6], outline: outline(at, [[0.44, 0.48], [0.415, 0.57], [0.432, 0.74], [0.475, 0.94], [0.505, 1.1], [0.54, 1.19], [0.62, 1.21]]), caps: [false, false] });
  for (const [a, b, caps] of [[z0, z0 + 0.085, [true, true]], [z1 - 0.075, z1, [s > 0, s < 0]]] as const) u.use(HAL.hide).pad({ axis: 'z', w0: Z(a), w1: Z(b), r: 0.034, rolls: 0, caps, inside: at(0.55, 0.92), outline: outline(at, [[0.46, 0.66], [0.375, 0.74], [0.33, 0.87], [0.335, 1.01], [0.395, 1.13], [0.49, 1.195], [0.62, 1.205]]) });
  u.pad({ axis: 'z', w0: Z(z0), w1: Z(z0 + 0.085), r: 0.034, rolls: 0, inside: at(0.3, 0.45), outline: outline(at, [[0.57, 0.1], [0.03, 0.1], [0.03, 0.5], [0, 0.585], [0.03, 0.645], [0.12, 0.66], [0.5, 0.665]]) });
  const [w0, wy] = at(0.02, 0.655), [w1, wb] = at(0.5, 0.42), zi = Z(z1 - 0.075), zo = Z(z1 + 0.03);
  u.quad([[w0, wy, zi], [w1, wy, zi], [w1, wy, zo], [w0, wy, zo]], UP); u.quad([[w0, wb, zi], [w1, wb, zi], [w1, wy, zi], [w0, wy, zi]], [0, 0, -s]); u.quad([[w0, wb, zi], [w0, wb, zo], [w0, wy, zo], [w0, wy, zi]], [dir, 0, 0]);
  // back of the chair, and a bronze toe rail
  u.use(HAL.hide).pad({ axis: 'z', w0: Z(z0 + 0.012), w1: Z(z1 - 0.012), r: 0.03, inside: at(0.5, 0.7), lines: [0.9, 2.8], outline: outline(at, [[0.57, 1.213], [0.645, 1.18], [0.655, 1.1], [0.57, 0.1]]), caps: [false, false] });
  const [f] = at(0.045, 0), [g] = at(0.57, 0), y = Y_SILL + 0.1;
  u.use(HAL.bronze); u.quad([[f, Y_SILL, Z(z0 + 0.02)], [g, Y_SILL, Z(z0 + 0.02)], [g, y, Z(z0 + 0.02)], [f, y, Z(z0 + 0.02)]], [0, 0, -s]); u.quad([[f, Y_SILL, Z(z0 + 0.02)], [f, Y_SILL, Z(z1)], [f, y, Z(z1)], [f, y, Z(z0 + 0.02)]], [dir, 0, 0]);
  u.use(HAL.hide); u.quad([[f, y, Z(z0 + 0.02)], [f, y, Z(z1)], [f, y + 0.27, Z(z1)], [f, y + 0.27, Z(z0 + 0.02)]], [dir, 0, 0]);
}
function halcyon(p: TrainParts): void {
  const line: LineId = 'halcyon', DARK: RGB = [0.021, 0.0095, 0.0105], ROOF: RGB = [0.012, 0.011, 0.012], BRONZE: RGB = [0.44, 0.235, 0.095];
  const roof = roofHalf(line), xRoof = NOSE.halcyon.edge(Y_TOP - 1e-6), u = p.upholstery, IN = HW - WALL - 0.032;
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
        for (const y of [1.262, 1.342, 2.985]) p.body.bead(a, b, y, y + 0.014, s, 0.012, BRONZE);
        // pocket walls: framed veneer, a route map on one, an amber wall lamp on the other
        for (const [x0, x1] of free < 0.6 ? [[a, b]] as const : [[a, a + pa], [b - pb, b]] as const) {
          const w = x1 - x0, m = (x0 + x1) / 2;
          u.use(HAL.veneer); if (w > 0.1) u.panel([m, 2.07, s * IN], alongWall(s), UP, w, 1.92);
          if (w < 0.6) continue;
          if ((x0 === a) === s > 0) wallMap(u, line, m, 2.28, s, IN - 0.004, 0.42, HAL.bronze); else wallLamp(p, m, 2.32, s, IN - 0.004);
        }
        if (free < 0.6) p.body.slab(a, b, Y_SILL, Y_BELT, s, 0, WALL, DARK);
        else {
          const n = Math.max(1, Math.round(free / 1.85)), w = free / n;
          p.body.slab(a, a + pa, Y_SILL, Y_BELT, s, 0, WALL, DARK); p.body.slab(b - pb, b, Y_SILL, Y_BELT, s, 0, WALL, DARK);
          for (let i = 0; i < n; i++) {
            const x0 = a + pa + i * w, q: Pane = { x0: x0 + 0.17, x1: x0 + w - 0.17, y0: 1.72, y1: 2.72, r: 0.17, v: 1 };
            p.body.windowPanel({ x0, x1: x0 + w, y0: Y_SILL, y1: Y_BELT }, q, s, WALL, DARK, u.use(HAL.veneer), [0.014, 0.016]);
            p.body.windowRing(q, s, 0.032, 0.014, BRONZE);
            u.use(HAL.bronze).windowCasing(q, s, WALL, 0.036, 0.016);
            u.use(HAL.veneer).panel([(q.x0 + q.x1) / 2, 1.39, s * (IN - 0.006)], alongWall(s), UP, w - 0.06, 0.5);
            p.glass.slab(q.x0 - 0.02, q.x1 + 0.02, q.y0 - 0.02, q.y1 + 0.02, s, -0.03, 0.014);
            // compartment: two wing seats, a small table and its lamp
            const m = (q.x0 + q.x1) / 2, zt = s * 1.02;
            for (const dir of SIDES) wingChair(u, m - dir * 0.24, dir, s);
            // table: veneered top with eased corners in a bronze edge, turned stem, a shaded lamp
            const T0 = 0.72, T1 = 1.34, y = Y_SILL + 0.7, top: P2[] = [[m - 0.21, s * T1], [m - 0.21, s * (T0 + 0.05)], [m - 0.16, s * T0], [m + 0.16, s * T0], [m + 0.21, s * (T0 + 0.05)], [m + 0.21, s * T1]];
            u.use(HAL.veneer); for (let j = 1; j + 1 < top.length; j++) u.quad([[top[0]![0], y + 0.026, top[0]![1]], [top[j]![0], y + 0.026, top[j]![1]], [top[j + 1]![0], y + 0.026, top[j + 1]![1]], [top[j + 1]![0], y + 0.026, top[j + 1]![1]]], UP);
            u.use(HAL.bronze); for (let j = 0; j + 1 < top.length; j++) { const A = top[j]!, B = top[j + 1]!; u.quad([[A[0], y, A[1]], [B[0], y, B[1]], [B[0], y + 0.027, B[1]], [A[0], y + 0.027, A[1]]], [(A[0] + B[0]) / 2 - m, 0, (A[1] + B[1]) / 2 - zt]); }
            u.lathe(m, zt, [[0.13, Y_SILL + 0.006], [0.026, Y_SILL + 0.05], [0.02, y]], 6);
            u.lathe(m, s * 0.95, [[0.052, y + 0.03], [0.011, y + 0.055], [0.009, y + 0.2]], 6);
            const shade = (r0: number, y0: number, r1: number, y1: number, c0: RGB, c1: RGB): void => { for (let j = 0; j < 9; j++) { const A = (j / 9) * Math.PI * 2, B = ((j + 1) / 9) * Math.PI * 2, P = (a2: number, r: number, yy: number): V3 => [m + Math.cos(a2) * r, yy, s * 0.95 + Math.sin(a2) * r]; p.lights.quad([P(A, r0, y0), P(B, r0, y0), P(B, r1, y1), P(A, r1, y1)], [Math.cos((A + B) / 2), 0, Math.sin((A + B) / 2)], [c0, c0, c1, c1]); } };
            shade(0.088, y + 0.19, 0.075, y + 0.25, AMBER(1.5), AMBER(3.1)); shade(0.075, y + 0.25, 0.052, y + 0.33, AMBER(3.1), AMBER(1.7));
          }
        }
      }
      for (const d of k.doors) {
        doorLeaves(p, d, s, { g0: 1.72, g1: 2.72, stile: 0.14, frame: DARK, panel: DARK, ny: 1, metal: BRONZE, inset: [0.05, 0.02, 0.014] });
        doorHeader(u, line, d, s, 1.302, HAL.black); doorDisplay(p, d, s, 1.299, [0.6, 0.28, 0.08]); tread(u, d, s, [0.5, 0.3, 0.14]);
        for (const o of [-0.92, 0.92]) grabPole(u, d + o, s * 0.66, 2.86, [d + o, 3.05, s * 0.5], 0.018, HAL.bronze, HAL.grip, 3);
        // bronze door surround
        for (const x of [d - DOOR_HALF - 0.03, d + DOOR_HALF]) p.body.slab(x, x + 0.03, Y_SILL, Y_BELT, s, 0.012, 0.02, BRONZE);
      }
    }
    // coffered ceiling: dark panels between bronze ribs, amber lines along both edges
    const c0 = Math.max(k.x0, -40.1), c1 = Math.min(k.x1, 40.1);
    ribbon(p.lights, c0, c1, [-1.36, 3.075], [1.36, 3.075], [0.02, 0.009, 0.007]);
    const down = (x0: number, x1: number, y: number, z0: number, z1: number): void => { u.quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0]); };
    let bay = 0;
    for (let x = c0 + 0.5; x < c1 - 0.05; x += 1.2, bay++) {
      const x1 = Math.min(x + 1.2, c1), m = (x + 0.05 + x1) / 2;
      u.use(HAL.bronze); down(x, x + 0.05, 3.0, -1.34, 1.34); for (const [q, e] of [[x, -1], [x + 0.05, 1]] as const) u.quad([[q, 3.0, -1.34], [q, 3.0, 1.34], [q, 3.07, 1.34], [q, 3.07, -1.34]], [e, 0, 0]);
      if (x1 - x < 0.8) continue;
      u.use(HAL.veneer); u.panel([m, 3.068, 0], [1, 0, 0], [0, 0, 1], x1 - x - 0.07, 0.94);
      for (const s of SIDES) u.panel([m, 3.068, s * 0.88], [1, 0, 0], [0, 0, 1], x1 - x - 0.07, 0.5);
      if (bay % 3 === 1) ceilingLamp(p, m);
    }
    for (const s of SIDES) {
      u.use(HAL.bronze); down(c0, c1, 2.992, s * 0.56, s * 0.6); for (const [z, e] of [[0.56, -1], [0.6, 1]] as const) u.quad([[c0, 2.992, s * z], [c1, 2.992, s * z], [c1, 3.07, s * z], [c0, 3.07, s * z]], [0, 0, s * e]);
      diffuser(p, c0, c1, 3.05, s * 1.23, 0.035, 0.018, AMBER(2.6)); diffuser(p, c0, c1, 3.062, s * 0.525, 0.028, 0.012, AMBER(1.4));
    }
    runningGear(p, k, { fairing: 0, lamps: AMBER(1.4), skirted: true });
    gangway(p, line, k, 1.3);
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
    u.use(HAL.veneer).box(end * (xE - 0.06), end * xE, Y_SILL, Y_SILL + 0.58, -1.25, 1.25);
  }
  noseFloor(p, line, 1.36, [0.022, 0.012, 0.01]);
  saloonFloor(u, line, 1.36, HAL.floor, { half: 0.4, f: HAL.runner });
}
/** Bronze-ringed bowl lamp in a ceiling coffer. */
function ceilingLamp(p: TrainParts, x: number): void {
  const N = 12, P = (i: number, r: number, y: number): V3 => [x + Math.cos((i / N) * Math.PI * 2) * r, y, Math.sin((i / N) * Math.PI * 2) * r];
  for (let i = 0; i < N; i++) {
    const m: V3 = [Math.cos(((i + 0.5) / N) * Math.PI * 2), -0.6, Math.sin(((i + 0.5) / N) * Math.PI * 2)];
    p.lights.quad([P(i, 0.13, 3.045), P(i + 1, 0.13, 3.045), P(i + 1, 0.08, 3.015), P(i, 0.08, 3.015)], m, [AMBER(1.4), AMBER(1.4), AMBER(2.7), AMBER(2.7)]);
    p.lights.quad([P(i, 0.08, 3.015), P(i + 1, 0.08, 3.015), [x, 3.006, 0], [x, 3.006, 0]], [0, -1, 0], [AMBER(2.7), AMBER(2.7), AMBER(3.4), AMBER(3.4)]);
  }
  p.upholstery.use(HAL.bronze).lathe(x, 0, [[0.12, 3.035], [0.145, 3.03], [0.165, 3.066]], N);
}
/** Half-round amber shade on a bronze plate. */
function wallLamp(p: TrainParts, x: number, y: number, s: Side, z: number): void {
  const N = 7, P = (i: number, r: number, h: number): V3 => { const a = (i / N) * Math.PI; return [x + Math.cos(a) * r, y + h, s * (z - 0.01 - Math.sin(a) * r)]; };
  for (let i = 0; i < N; i++) { const a = ((i + 0.5) / N) * Math.PI, n: V3 = [Math.cos(a), 0, -s * Math.sin(a)]; p.lights.quad([P(i, 0.075, -0.09), P(i + 1, 0.075, -0.09), P(i + 1, 0.06, 0.0), P(i, 0.06, 0.0)], n, [AMBER(1.1), AMBER(1.1), AMBER(2.8), AMBER(2.8)]); p.lights.quad([P(i, 0.06, 0.0), P(i + 1, 0.06, 0.0), P(i + 1, 0.075, 0.09), P(i, 0.075, 0.09)], n, [AMBER(2.8), AMBER(2.8), AMBER(1.1), AMBER(1.1)]); }
  p.upholstery.use(HAL.bronze).panel([x, y, s * (z - 0.006)], alongWall(s), UP, 0.1, 0.3);
}
/** Vertical lit ribbon on the outside of a clerestory, facing outward. */
const ribbonOut = (b: Builder, x0: number, x1: number, s: Side, z: number, y0: number, y1: number, c: RGB): void =>
  b.quad([[x0, y0, s * z], [x1, y0, s * z], [x1, y1, s * z], [x0, y1, s * z]], [0, 0, s], c);
/** Half-round bar lying across the nose at height y. */
function flute(b: Builder, line: DesignId, end: Side, a0: number, a1: number, y: number, h: number, depth: number, c: RGB): void {
  const fn = noseFn(line, end), full = noseNormal(line, end), flat = (a: number): V3 => { const n = full(a, y); return norm([n[0], 0, n[2]]); };
  b.surf((a, t) => { const p = fn(a, y), n = flat(a), r = depth * Math.sin(t); return [p[0] + n[0] * r, y - (h / 2) * Math.cos(t), p[2] + n[2] * r]; }, a0, a1, 0, Math.PI, 10, 3, noseOut(end), c, 0, false,
    (a, t) => { const n = flat(a); return norm([(n[0] * Math.sin(t) * h) / 2, -Math.cos(t) * depth, (n[2] * Math.sin(t) * h) / 2]); });
}

// ================================================================================================================================
// VESPER CLASSIC: the original train of the Deep
// ================================================================================================================================
const CLA = {
  wool: { k: KIND.wool, c: [0.03, 0.036, 0.047] }, back: { k: KIND.woolFluted, c: [0.03, 0.036, 0.047] }, shell: { k: KIND.shell, c: [0.5, 0.485, 0.45] }, champagne: { k: KIND.metal, c: [0.58, 0.5, 0.385] },
  hull: { k: KIND.shell, c: [0.042, 0.046, 0.054] }, steel: { k: KIND.metal, c: [0.62, 0.62, 0.61] }, grip: { k: KIND.leather, c: [0.035, 0.036, 0.04] }, floor: { k: KIND.terrazzo, c: [0.07, 0.069, 0.067] }, dark: { k: KIND.shell, c: [0.02, 0.021, 0.024] },
} as const satisfies Record<string, Finish>;
/** The front glass: a rounded rectangle on the nose surface, `a` half its width (rad), `r` its corners (rad across, metres up). */
const CLA_GLASS = { a: 1.2, y0: 1.0, y1: 3.7, r: 0.36 } as const;
/** Height along the nose measured round the roof's curve, so even steps stay even up to the crown. */
const arcOf = (y: number): number => (y <= Y_BELT ? y : Y_BELT + 1.5 * (Math.asin(Math.min(1, Math.pow((y - Y_BELT) / (Y_TOP - Y_BELT), CLASSIC_ROOF / 2))) / QUARTER));
const arcY = (v: number): number => (v <= Y_BELT ? v : Y_BELT + (Y_TOP - Y_BELT) * Math.pow(Math.sin(Math.min(1, (v - Y_BELT) / 1.5) * QUARTER), 2 / CLASSIC_ROOF));

/** Both ends: one shell from the car's edge to the glass, a black rebate, a hairline of light round it, the pane and its black border. */
function classicNose(p: TrainParts, paint: RGB, roofYs: readonly number[]): void {
  const line: DesignId = 'vesperClassic', G = CLA_GLASS, u = p.upholstery, yMid = (G.y0 + G.y1) / 2;
  // the shell's edge from the middle of the chin up the right side to the crown, meeting the car side and the roof point for point
  const even = (a: number, b: number, n: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / n);
  const rim: P2[] = [...even(0, QUARTER, 9).map((a): P2 => [a, NOSE[line].y0]), ...[...even(NOSE[line].y0, Y_SILL, 6), ...even(Y_SILL, Y_BELT, 12), ...roofYs].map((y): P2 => [QUARTER, y])];
  const half = rim.length - 1, N = half * 2;
  /** The glass outline grown by `d`, walked from the chin (t = 0) to the top (t = 1): the chin takes the rim's first nine steps. */
  const outlineAt = (d: number, t: number): P2 => {
    const A = G.a + d, y0 = G.y0 - d, y1 = G.y1 + d, r = G.r + d, q = (Math.PI / 4) * r, chin = 9 / half;
    const legs = [A - r + q, q + (y1 - y0 - 2 * r) + 2 * q + A - r];
    let w = t < chin ? (t / chin) * legs[0]! : legs[0]! + ((t - chin) / (1 - chin)) * legs[1]!;
    if (w < A - r) return [w, y0];
    w -= A - r;
    if (w < 2 * q) return [A - r + r * Math.sin(w / r), y0 + r - r * Math.cos(w / r)];
    w -= 2 * q;
    if (w < y1 - y0 - 2 * r) return [A, y0 + r + w];
    w -= y1 - y0 - 2 * r;
    if (w < 2 * q) return [A - r + r * Math.cos(w / r), y1 - r + r * Math.sin(w / r)];
    return [Math.max(0, A - r - (w - 2 * q)), y1];
  };
  /** Whole loop: t from 0 to 2, up the right side and down the left. */
  const loop = (d: number, t: number): P2 => { const s = t < 0 ? -t : t, [a, y] = outlineAt(d, s <= 1 ? s : 2 - s); return [s === t && s <= 1 ? a : -a, y]; };
  const rimAt = (t: number): P2 => { const s = t <= 1 ? t : 2 - t, i = Math.min(half - 1, Math.floor(s * half + 1e-6)), k = s * half - i, A = rim[i]!, B = rim[i + 1]!; return [(t <= 1 ? 1 : -1) * (A[0] + (B[0] - A[0]) * k), arcY(arcOf(A[1]) + (arcOf(B[1]) - arcOf(A[1])) * k)]; };
  for (const end of SIDES) {
    const fn = noseFn(line, end), nrm = noseNormal(line, end), out = noseOut(end);
    type On = (r: number, t: number) => P2;
    const lay = (b: Builder, on: On, r0: number, r1: number, nr: number, c: RGB | undefined, off: number, back = false): void =>
      b.surf((r, t) => fn(...on(r, t)), r0, r1, 0, 2, nr, N, out, c, off, back, (r, t) => nrm(...on(r, t)));
    const shell: On = (r, t) => { const A = loop(0.026, t), B = rimAt(t); return [A[0] + (B[0] - A[0]) * r, arcY(arcOf(A[1]) + (arcOf(B[1]) - arcOf(A[1])) * r)]; };
    const band = (d0: number, d1: number): On => (r, t) => loop(d0 + (d1 - d0) * r, t);
    const pane: On = (r, t) => { const [a, y] = loop(0, t); return [a * r, yMid + (y - yMid) * r]; };
    lay(p.body, shell, 0, 1, 7, paint, 0);
    lay(p.lights, band(0.006, 0.026), 0, 1, 1, end > 0 ? [1.5, 1.5, 1.42] : [0.95, 0.95, 0.9], 0.001);
    lay(p.body, band(0, 0.006), 0, 1, 1, BLACK, 0);
    // rebate, then the pane 16 mm in and its black border behind it
    p.body.surf((d, t) => { const [a, y] = loop(0, t), q = fn(a, y), m = nrm(a, y); return [q[0] - m[0] * d, q[1] - m[1] * d, q[2] - m[2] * d]; }, 0, 0.05, 0, 2, 1, N, (q) => [0, yMid - q[1], -q[2]], BLACK);
    lay(p.glass, pane, 0.02, 1, 4, undefined, -0.016); lay(p.glass, pane, 0.02, 1, 4, undefined, -0.032, true);
    lay(p.body, band(-0.085, 0), 0, 1, 1, BLACK, -0.045);
    // inside: charcoal lining round the glass, a rail to lean on
    lay(u.use(CLA.hull), (r, t) => shell(r, t), 0, 1, 2, undefined, -0.07, true);
    lay(u.use(CLA.dark), band(-0.085, 0), 0, 1, 1, undefined, -0.05, true);
    const rail: V3[] = Array.from({ length: 9 }, (_, i) => { const a = -1.12 + (2.24 * i) / 8, q = fn(a, 2.02), m = nrm(a, 2.02); return [q[0] - m[0] * 0.17, 2.02, q[2] - m[2] * 0.17]; });
    u.use(CLA.steel).tube(rail, 0.019, 0.05, 7, 1);
    for (const i of [1, 4, 7]) { const q = rail[i]!; u.tube([[q[0], Y_SILL, q[2]], [q[0], 2.02, q[2]]], 0.013, 0, 6); }
    // the line's stripe runs on round the shoulder to the light, a slim lamp set low in the skirt on each side
    for (const s of SIDES) {
      p.stripe.surf(fn, s > 0 ? 1.225 : -QUARTER, s > 0 ? QUARTER : -1.225, 1.175, 1.235, 5, 1, out, undefined, 0.008);
      const a0 = s > 0 ? 0.3 : -0.62;
      p.body.surf(fn, a0 - 0.02, a0 + 0.34, 0.676, 0.744, 6, 1, out, BLACK, 0.004);
      lampStrip(p, line, end, a0, a0 + 0.32, 0.692, 0.728, [3.4, 3.4, 3.15], [1.5, 0.03, 0.02], 6);
    }
  }
}
/** Bench along the window, carried off the wall: piped charcoal wool on a champagne rail, light under it, an open screen at each end. */
function classicBench(p: TrainParts, a: number, b: number, s: Side): void {
  const Z = (d: number): number => s * (1.31 - d), y = Y_SILL, n = Math.max(2, Math.round((b - a) / 0.58)), w = (b - a) / n, u = p.upholstery;
  // pan, and a charcoal back that reads as part of the dark window band from the platform; a champagne nosing under the front edge
  u.use(CLA.shell).extrude([[Z(0.0), y + 0.27], [Z(0.2), y + 0.3], [Z(0.47), y + 0.352], [Z(0.52), y + 0.372]], a, b, s > 0);
  u.use(CLA.hull).extrude([[Z(0.0), y + 0.275], [Z(0.085), y + 0.3], [Z(0.055), y + 0.62], [Z(0.02), y + 0.955], [Z(0.03), y + 0.985], [Z(0.07), y + 0.985]], a, b, s < 0);
  u.extrude([[Z(0.53), y + 0.386], [Z(0.13), y + 0.386], [Z(0.075), y + 0.95]], a, b, s > 0); // seen between the cushions
  u.use(CLA.champagne).extrude([[Z(0.44), y + 0.34], [Z(0.53), y + 0.345], [Z(0.552), y + 0.362], [Z(0.552), y + 0.382], [Z(0.53), y + 0.392]], a, b, s > 0);
  for (const x of [a + 0.35, b - 0.35]) u.solid([[Z(0), y + 0.1], [Z(0.03), y + 0.09], [Z(0.45), y + 0.32], [Z(0.45), y + 0.345], [Z(0), y + 0.3]], x - 0.012, x + 0.012);
  p.lights.quad([[a, y + 0.02, s * 1.335], [b, y + 0.02, s * 1.335], [b, y + 0.27, s * 1.33], [a, y + 0.27, s * 1.33]], [0, 0, -s], [WARM(0.16), WARM(0.16), WARM(0.95), WARM(0.95)]);
  for (let i = 0; i < n; i++) {
    const x0 = a + i * w + 0.004, x1 = x0 + w - 0.008, caps = [i === 0, i === n - 1] as const;
    u.use(CLA.wool).pad({ axis: 'x', w0: x0, w1: x1, r: 0.03, inside: [Z(0.3), y + 0.42], lines: [1.2, 4.5], outline: [[Z(0.11), y + 0.482], [Z(0.28), y + 0.488], [Z(0.44), y + 0.498], [Z(0.52), y + 0.485], [Z(0.552), y + 0.44], [Z(0.53), y + 0.392]], caps });
    // raked back in two cushions, a low bolster and a fluted upper one
    u.pad({ axis: 'x', w0: x0, w1: x1, r: 0.028, inside: [Z(0.05), y + 0.58], lines: [0.6, 3.4], outline: [[Z(0.17), y + 0.48], [Z(0.212), y + 0.52], [Z(0.21), y + 0.61], [Z(0.186), y + 0.66], [Z(0.12), y + 0.672]], caps });
    u.use(CLA.back).pad({ axis: 'x', w0: x0, w1: x1, r: 0.03, inside: [Z(0.03), y + 0.8], lines: [0.6, 3.6], outline: [[Z(0.12), y + 0.678], [Z(0.18), y + 0.7], [Z(0.172), y + 0.82], [Z(0.142), y + 0.93], [Z(0.11), y + 0.978], [Z(0.06), y + 0.985]], caps });
  }
  for (const [x, e] of [[a - 0.03, -1], [b + 0.03, 1]] as const) {
    // bent frame from the floor over to the wall, a sheet of glass in its upper half
    const zf = Z(0.56), top = 2.3, r = 0.16;
    u.use(CLA.champagne).tube([[x, y, zf], [x, top, zf], [x, top, s * 1.31]], 0.015, r, 6, 3);
    u.tube([[x, y + 0.5, zf], [x, y + 0.5, Z(0.0)]], 0.009, 0, 5);
    const edge: P2[] = [[Z(0.0), y + 0.51], [zf - s * -0.012, y + 0.51], ...[0, 0.5, 1].map((t): P2 => [zf + s * (0.012 + r * (1 - Math.cos((t * Math.PI) / 2))), top - r + (r - 0.012) * Math.sin((t * Math.PI) / 2)]), [Z(0.0), top - 0.012]];
    p.glass.solid(edge, x - 0.004, x + 0.004);
    u.use(CLA.shell).solid([[Z(0.0), y + 0.27], [zf + s * 0.012, y + 0.36], [zf + s * 0.012, y + 0.49], [Z(0.0), y + 0.49]], x - 0.008 * e, x + 0.008 * e);
  }
}
function vesperClassic(p: TrainParts): void {
  const design: DesignId = 'vesperClassic', line: LineId = lineOf(design), ALU: RGB = [0.66, 0.68, 0.7];
  const roof = roofHalf(design), xRoof = NOSE[design].edge(Y_TOP - 1e-6), u = p.upholstery, roofYs = roof.map(([, y]) => Math.min(y, 3.9995));
  // ceiling: a shallow vault; brightness beside the two lamp lines baked in, as on the Meridian
  const vault: ReadonlyArray<readonly [number, number, number]> = [[-1.29, 3.085, 0.13], [-1.24, 3.15, 0.2], [-1.12, 3.215, 0.3], [-0.92, 3.262, 0.46], [-0.74, 3.29, 0.78], [-0.62, 3.302, 0.95], [-0.5, 3.313, 0.74], [-0.3, 3.326, 0.44], [-0.14, 3.332, 0.36], [0, 3.334, 0.345]];
  const arch = [...vault, ...vault.slice(0, -1).reverse().map(([z, y, k]) => [-z, y, k] as const)], xIn = 39.35;
  for (const k of cars(design)) {
    const first = k.c === 0, last = k.c === METRO_TRAIN.cars - 1, r0 = first ? -xRoof : k.x0, r1 = last ? xRoof : k.x1;
    p.body.extrude(mirror(roof), r0, r1, false, ALU);
    for (const s of SIDES) {
      p.body.extrude(lower(design, 0.55, s), k.s0, k.s1, s === -1, ALU);
      for (const [a, b] of bays(k, DOOR_HALF)) {
        const pa = a === k.s0 ? (first ? 0.3 : 0.12) : POCKET, pb = b === k.s1 ? (last ? 0.3 : 0.12) : POCKET;
        const w: Pane = { x0: a + pa, x1: b - pb, y0: 1.34, y1: 3.0, r: 0.11, v: 1 };
        p.body.windowPanel({ x0: a, x1: b, y0: Y_SILL, y1: Y_BELT }, w, s, WALL, ALU, u.use(CLA.shell), [0.003, 0.014]);
        p.body.windowRing(w, s, 0.03, 0.003, BLACK);
        u.use(CLA.champagne).windowCasing(w, s, WALL, 0.03, 0.014);
        p.glass.slab(w.x0 - 0.02, w.x1 + 0.02, w.y0 - 0.02, w.y1 + 0.02, s, -0.012, 0.014);
        p.stripe.slab(a, b, Y_SILL + 0.075, Y_SILL + 0.135, s, 0.008, 0.008);
        // jambs: the slot a leaf slides into stays open between two closed edges
        for (const [x, x1] of [[a, a + 0.02], [b - 0.02, b]] as const) if (x > k.s0 && x1 < k.s1) { p.body.slab(x, x1, Y_SILL, Y_BELT, s, -0.001, 0.034, ALU); p.body.slab(x, x1, Y_SILL, Y_BELT, s, -0.084, 0.015, ALU); }
        if (w.x1 - w.x0 > 1) classicBench(p, w.x0 + (pa < POCKET ? 0.1 : 0), w.x1 - (pb < POCKET ? 0.1 : 0), s);
        for (const [x0, x1] of [[a, a + pa], [b - pb, b]] as const) {
          if (x1 - x0 < 0.6) continue;
          const m = (x0 + x1) / 2;
          if ((x0 === a) === s > 0) wallMap(u, line, m, 2.3, s, SECTION[design](2.6) - WALL - 0.006, 0.42, CLA.champagne); else u.sign([m, 2.45, s * (SECTION[design](2.5) - WALL - 0.006)], alongWall(s), UP, 0.46, SIGN_RECTS.notice[line]);
        }
      }
      for (const d of k.doors) {
        doorLeaves(p, d, s, { g0: Y_SILL + 0.12, g1: Y_BELT - 0.08, stile: 0.045, frame: ALU, panel: ALU, ny: 1, metal: [0.42, 0.43, 0.44] });
        doorHeader(u, line, d, s, 1.272, CLA.shell); doorDisplay(p, d, s, 1.269, [0.2, 0.62, 0.42]); tread(u, d, s, [0.5, 0.45, 0.36]);
        for (const e of SIDES) grabPole(u, d + e * 0.93, s * 0.95, 3.02, [d + e * 0.93, 3.284, s * 0.78], 0.017, CLA.steel, undefined, 3);
        u.tube([[d, Y_SILL, s * 0.44], [d, 3.32, s * 0.44]], 0.017, 0, 7); u.lathe(d, s * 0.44, [[0.041, Y_SILL + 0.006], [0.017, Y_SILL + 0.03]], 8); u.lathe(d, s * 0.44, [[0.017, 3.285], [0.036, 3.312]], 8);
      }
      // hanging rail between the doorways, with loops
      k.doors.slice(0, -1).forEach((d, i) => {
        const a = d + 1.05, b = k.doors[i + 1]! - 1.05, z = s * 0.74, y = 3.03;
        u.use(CLA.steel).tube([[a, 3.28, z], [a, y, z], [b, y, z], [b, 3.28, z]], 0.013, 0.09, 6, 3);
        for (let j = 0; j < 4; j++) strap(u, a + 0.55 + (j * (b - a - 1.1)) / 3, y, z, CLA.grip, CLA.steel);
      });
      p.lights.quad([[first ? -xIn : k.x0, 3.09, s * 1.295], [last ? xIn : k.x1, 3.09, s * 1.295], [last ? xIn : k.x1, 3.1, s * 1.24], [first ? -xIn : k.x0, 3.1, s * 1.24]], [0, -1, 0], WARM(1.2));
    }
    const c0 = first ? -xIn : k.x0, c1 = last ? xIn : k.x1 + METRO_TRAIN.gap, C = (v: number): RGB => [v, v * 0.84, v * 0.66];
    for (let i = 0; i + 1 < arch.length; i++) { const [z0, ya, ka] = arch[i]!, [z1, yb, kb] = arch[i + 1]!; p.lights.quad([[c0, ya, z0], [c1, ya, z0], [c1, yb, z1], [c0, yb, z1]], [0, -1, 0], [C(ka), C(ka), C(kb), C(kb)]); }
    for (const s of SIDES) diffuser(p, c0 + 0.12, (last ? xIn : k.x1) - 0.12, 3.303, s * 0.62, 0.055, 0.026, WARM(3.2));
    blade(u, line, (k.x0 + k.x1) / 2 + 1.6, 3.12, 3.32, 0.72, CLA.shell, CLA.steel);
    runningGear(p, k, { fairing: 0.05, lamps: [2.6, 2.2, 1.7] });
    gangway(p, design, k, 1.27);
  }
  // a hairline of light down the middle of the floor
  p.lights.quad([[-xIn, Y_SILL + 0.011, -0.011], [xIn, Y_SILL + 0.011, -0.011], [xIn, Y_SILL + 0.011, 0.011], [-xIn, Y_SILL + 0.011, 0.011]], [0, 1, 0], WARM(0.9));
  // behind the domes: a dark lining over the ceiling, closed by a champagne-edged bulkhead
  for (const end of SIDES) {
    for (let i = 0; i + 1 < arch.length; i++) { const [z0, ya] = arch[i]!, [z1, yb] = arch[i + 1]!, hi = (z: number): number => { let y = Y_TOP - 0.05; while (y > Y_BELT && SECTION[design](y) < Math.abs(z) + 0.05) y -= 0.02; return y; }; u.use(CLA.dark).quad([[end * xIn, ya, z0], [end * xIn, yb, z1], [end * xIn, hi(z1), z1], [end * xIn, hi(z0), z0]], [end, 0, 0]); }
    u.use(CLA.champagne); for (let i = 0; i + 1 < arch.length; i++) { const [z0, ya] = arch[i]!, [z1, yb] = arch[i + 1]!, x = end * (xIn + 0.004); u.quad([[x, ya - 0.004, z0], [x, yb - 0.004, z1], [x, yb + 0.028, z1], [x, ya + 0.028, z0]], [end, 0, 0]); }
  }
  roofToNose(design, xRoof, roofYs, (_e, _s, fn, y0, y1) => { p.body.surf(fn, 0, 1, y0, y1, 4, 1, roofOut, ALU); p.lights.surf(fn, 0, 1, y0, y1, 2, 1, roofOut, [0.03, 0.022, 0.016], -0.05, true); });
  classicNose(p, ALU, roofYs);
  noseFloor(p, design, 1.35, [0.06, 0.057, 0.052]);
  saloonFloor(u, design, 1.35, CLA.floor);
}

/** Two backing planes and a ceiling: the lit saloon seen through the windows from far away. */
function farCard(p: TrainParts, line: DesignId): void {
  const L = NOSE[line].edge(Y_SILL) - 0.1, z = 1.24;
  for (const s of SIDES) p.card.quad([[-L, Y_SILL + 0.05, s * z], [L, Y_SILL + 0.05, s * z], [L, 2.95, s * z], [-L, 2.95, s * z]], [0, 0, s]);
}

export function buildDesign(line: DesignId): TrainParts {
  const hw = SECTION[line], B = (o?: ConstructorParameters<typeof Builder>[1]): Builder => new Builder(hw, o);
  const p: TrainParts = {
    body: B({ color: true }), glass: B(), doorFrame: B({ color: true, slide: true }), doorGlass: B({ slide: true }), lights: B({ color: true }), stripe: B(),
    underframe: B(), upholstery: new InteriorBuilder(hw), trim: B({ uv: true }), card: B(),
  };
  ({ meridian, vesper, halcyon, vesperClassic })[line](p);
  farCard(p, line);
  return p;
}
