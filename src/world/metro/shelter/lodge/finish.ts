import { PAT, S, type Surf } from '../bag';
import type { P3 } from '../rooms/kit';
import type { Finish, Side } from '../rooms/shell';
import type { RoomId } from '../plan';
import { MORE } from './patterns';

/** Colours and finishes of the Restored refuge: honey oak, cream plaster, forest green, rust, brass. Linear. */
export const G = {
  floor: { c: [0.47, 0.265, 0.11], r: 0.42, m: 0, p: MORE.floor },
  floorV: { c: [0.47, 0.265, 0.11], r: 0.42, m: 0, p: MORE.floorV },
  herring: { c: [0.44, 0.24, 0.1], r: 0.4, m: 0, p: MORE.herring },
  herringDark: { c: [0.25, 0.125, 0.052], r: 0.36, m: 0, p: MORE.herring },
  setts: { c: [0.42, 0.235, 0.135], r: 0.72, m: 0, p: MORE.setts },
  oakPanel: { c: [0.43, 0.25, 0.112], r: 0.46, m: 0, p: MORE.panel },
  darkPanel: { c: [0.22, 0.105, 0.045], r: 0.38, m: 0, p: MORE.panel },
  greenPanel: { c: [0.038, 0.09, 0.054], r: 0.4, m: 0, p: MORE.panelPaint },
  oakBead: { c: [0.43, 0.25, 0.112], r: 0.48, m: 0, p: MORE.bead },
  greenBead: { c: [0.038, 0.09, 0.054], r: 0.42, m: 0, p: MORE.beadPaint },
  creamBead: { c: [0.62, 0.54, 0.4], r: 0.45, m: 0, p: MORE.beadPaint },
  sageBead: { c: [0.23, 0.31, 0.215], r: 0.45, m: 0, p: MORE.beadPaint },
  plaster: { c: [0.7, 0.605, 0.455], r: 0.9, m: 0, p: MORE.plaster },
  plasterGreen: { c: [0.115, 0.19, 0.125], r: 0.88, m: 0, p: MORE.plaster },
  plasterRose: { c: [0.62, 0.43, 0.29], r: 0.9, m: 0, p: MORE.plaster },
  ceiling: { c: [0.36, 0.335, 0.295], r: 0.88, m: 0, p: PAT.board },
  oak: { c: [0.46, 0.27, 0.12], r: 0.42, m: 0, p: MORE.floor },
  oakV: { c: [0.46, 0.27, 0.12], r: 0.42, m: 0, p: MORE.floorV },
  oakS: { c: [0.45, 0.262, 0.118], r: 0.45, m: 0, p: PAT.wood },
  dark: { c: [0.19, 0.088, 0.038], r: 0.32, m: 0, p: MORE.floor },
  darkV: { c: [0.19, 0.088, 0.038], r: 0.32, m: 0, p: MORE.floorV },
  darkS: { c: [0.17, 0.08, 0.036], r: 0.34, m: 0, p: PAT.wood },
  green: { c: [0.035, 0.1, 0.057], r: 0.36, m: 0, p: PAT.paint },
  rust: { c: [0.3, 0.075, 0.034], r: 0.4, m: 0, p: PAT.paint },
  cream: { c: [0.66, 0.57, 0.42], r: 0.42, m: 0, p: PAT.paint },
  brass: { c: [0.74, 0.48, 0.19], r: 0.3, m: 1, p: PAT.brushed },
  iron: { c: [0.03, 0.036, 0.032], r: 0.42, m: 0.35, p: PAT.paint },
  leatherTan: { c: [0.25, 0.095, 0.032], r: 0.42, m: 0, p: PAT.leather },
  leatherDark: { c: [0.09, 0.034, 0.016], r: 0.38, m: 0, p: PAT.leather },
  quilt: { c: [0.4, 0.4, 0.4], r: 0.94, m: 0, p: MORE.quilt },
  plaidGreen: { c: [0.06, 0.16, 0.085], r: 0.96, m: 0, p: MORE.plaid },
  plaidRust: { c: [0.42, 0.115, 0.045], r: 0.96, m: 0, p: MORE.plaid },
  checkRust: { c: [0.34, 0.062, 0.032], r: 0.92, m: 0, p: MORE.gingham },
  checkGreen: { c: [0.05, 0.155, 0.08], r: 0.92, m: 0, p: MORE.gingham },
  knit: { c: [0.62, 0.52, 0.36], r: 0.98, m: 0, p: MORE.knit },
  velvetGreen: { c: [0.036, 0.078, 0.045], r: 0.93, m: 0, p: PAT.velvet },
  velvetRust: { c: [0.235, 0.062, 0.03], r: 0.93, m: 0, p: PAT.velvet },
  linenCloth: { c: [0.68, 0.58, 0.42], r: 0.93, m: 0, p: PAT.cloth },
  stone: { c: [0.5, 0.42, 0.31], r: 0.7, m: 0, p: PAT.stone },
  // war room
  composite: { c: [0.05, 0.055, 0.063], r: 0.52, m: 0, p: MORE.composite },
  compositeLight: { c: [0.085, 0.093, 0.105], r: 0.48, m: 0, p: MORE.composite },
  carpet: { c: [0.08, 0.09, 0.105], r: 0.95, m: 0, p: MORE.carpet },
  blackGlass: { c: [0.006, 0.007, 0.009], r: 0.09, m: 0, p: PAT.glaze },
  graphite: { c: [0.055, 0.06, 0.068], r: 0.42, m: 0.1, p: PAT.paint },
  alloy: { c: [0.5, 0.52, 0.55], r: 0.36, m: 1, p: PAT.brushed },
} as const satisfies Record<string, Surf>;
/** 2700 K, as the eye keeps it in a room lit by nothing else. */
export const LAMP: P3 = [1, 0.71, 0.42], COOL: P3 = [0.66, 0.83, 1];

export interface WindowAt { side: Side; /** world coordinate along the wall */ at: number; w: number; sill: number; h: number; cloth: Surf; /** hem or trim */ hem?: Surf; power?: number; /** short curtains end at the sill */ long?: boolean }
export interface Dress extends Finish {
  /** Rail over the panelling, boards at the floor and ceiling, door casings. */
  trim: Surf;
  windows?: readonly WindowAt[];
}
const wains = (s: Surf, h = 1.2): readonly [number, Surf] => [h, s];
const base = { wall: G.plaster, ceil: G.ceiling, trim: G.oakS } as const;
/** Every room that is lived in. The generator hall, air plant, tanks, workshop, garden, airlock and tunnels stay concrete: they are not here. */
export const DRESS: Partial<Record<RoomId, Dress>> = {
  spine: { ...base, dado: wains(G.greenPanel), floor: G.setts, open: true },
  cross: { ...base, dado: wains(G.greenPanel), floor: G.setts },
  laneC: { ...base, dado: wains(G.oakBead), floor: G.floor },
  laneD: { ...base, dado: wains(G.sageBead), floor: G.floor },
  command: { ...base, wall: G.plasterGreen, dado: wains(G.darkPanel), floor: G.herringDark, trim: G.darkS },
  canteen: { ...base, dado: wains(G.oakPanel), floor: G.herring, windows: [{ side: 's', at: 34.8, w: 2.7, sill: 1.12, h: 1.3, cloth: G.checkRust }, { side: 's', at: 43.75, w: 2.7, sill: 1.12, h: 1.3, cloth: G.checkRust }] },
  kitchen: { ...base, floor: G.floor },
  pantry: { ...base, dado: wains(G.oakBead), floor: G.floorV },
  dormA: { ...base, dado: wains(G.oakPanel), floor: G.floor, windows: [{ side: 'w', at: 36.15, w: 2.5, sill: 1.05, h: 1.3, cloth: G.velvetGreen, hem: G.linenCloth, power: 1.25 }] },
  dormB: { ...base, dado: wains(G.oakPanel), floor: G.floorV, windows: [{ side: 'w', at: 25.1, w: 2.1, sill: 1.05, h: 1.25, cloth: G.velvetRust, hem: G.linenCloth }, { side: 'e', at: 25.1, w: 2.1, sill: 1.05, h: 1.25, cloth: G.velvetGreen, hem: G.linenCloth }] },
  family: { ...base, dado: wains(G.sageBead), floor: G.floor, windows: [{ side: 'n', at: 57.25, w: 2.1, sill: 1.05, h: 1.25, cloth: G.checkGreen }, { side: 's', at: 56.95, w: 1.7, sill: 1.15, h: 1.15, cloth: G.checkGreen, power: 0.7 }] },
  quiet: { wall: G.plaster, ceil: G.ceiling, trim: G.oakS, dado: wains(G.oakPanel), floor: G.floorV },
  gym: { ...base, dado: wains(G.greenBead), floor: G.floor },
  infirmary: { ...base, dado: wains(G.creamBead), floor: G.floor, windows: [43.07, 45.37, 47.67].map((at): WindowAt => ({ side: 'n', at, w: 1.15, sill: 1.32, h: 1.02, cloth: G.linenCloth, hem: G.green, power: 0.55 })) },
  wash: { ...base, floor: { ...S.tile, c: [0.27, 0.16, 0.09], r: 0.35 } },
  laundry: { ...base, floor: { ...S.tile, c: [0.27, 0.16, 0.09], r: 0.35 } },
  radio: { wall: G.composite, floor: G.carpet, ceil: { ...S.concrete, c: [0.14, 0.145, 0.155] }, trim: G.graphite, open: false },
};
/** Bounce light: pale walls and wood give far more of it back than concrete did. */
export const MOOD = { home: { ambient: [2.5, 1.86, 1.24], haze: [0.03, 0.02, 0.011, 0.006] }, command: { ambient: [2.6, 1.9, 1.2], haze: [0.03, 0.02, 0.011, 0.007] }, street: { ambient: [2.3, 1.68, 1.08], haze: [0.036, 0.024, 0.013, 0.008] }, war: { ambient: [1.15, 1.42, 1.8], haze: [0.006, 0.01, 0.016, 0.01], env: 0.22 } } as const;
/** Shared builders bring chipped paint and grey steel: at home both are looked after. */
export function atHome(s: Surf): Surf {
  if (s.p === PAT.chipped) { const [a, b, c] = s.c, grey = Math.abs(a - c) < 0.12 * a && Math.abs(a - b) < 0.12 * a; const k = a / 0.21; return { ...s, p: PAT.paint, c: grey ? [0.05 * k, 0.118 * k, 0.07 * k] : s.c }; }
  if (s.p === PAT.gloss) return { ...s, p: PAT.paint };
  if (s.p === PAT.plank) return { ...s, p: MORE.floor, c: [s.c[0] * 1.12, s.c[1] * 1.06, s.c[2] * 0.96] };
  if (s.p === PAT.plankV) return { ...s, p: MORE.floorV, c: [s.c[0] * 1.12, s.c[1] * 1.06, s.c[2] * 0.96] };
  return s;
}
