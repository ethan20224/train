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
/** What each district is made of, on top of the common stock above. Linear. */
export const D = {
  // Main Street: ochre lime, oak, brick, brass
  ochre: { c: [0.6, 0.365, 0.155], r: 0.9, m: 0, p: MORE.limewash },
  ochrePale: { c: [0.7, 0.52, 0.31], r: 0.9, m: 0, p: MORE.limewash },
  brick: { c: [0.4, 0.17, 0.092], r: 0.88, m: 0, p: PAT.brick },
  limestone: { c: [0.56, 0.46, 0.325], r: 0.72, m: 0, p: PAT.stone },
  // Kitchens: butter yellow, red quarry tile, copper
  butter: { c: [0.72, 0.55, 0.25], r: 0.88, m: 0, p: MORE.limewash },
  butterPale: { c: [0.78, 0.67, 0.43], r: 0.88, m: 0, p: MORE.limewash },
  butterBead: { c: [0.68, 0.5, 0.2], r: 0.42, m: 0, p: MORE.beadPaint },
  quarry: { c: [0.42, 0.135, 0.07], r: 0.5, m: 0, p: MORE.quarry },
  creamTile: { c: [0.68, 0.6, 0.44], r: 0.18, m: 0, p: MORE.glazed },
  copperDull: { c: [0.62, 0.27, 0.13], r: 0.36, m: 1, p: PAT.brushed },
  // Command: walnut, bottle green
  walnut: { c: [0.27, 0.13, 0.058], r: 0.36, m: 0, p: MORE.floor },
  walnutV: { c: [0.2, 0.094, 0.042], r: 0.36, m: 0, p: MORE.floorV },
  walnutS: { c: [0.25, 0.118, 0.053], r: 0.34, m: 0, p: PAT.wood },
  bottle: { c: [0.08, 0.17, 0.105], r: 0.88, m: 0, p: MORE.limewash },
  // Works: teal enamel, rivets, copper, white halls
  teal: { c: [0.045, 0.17, 0.18], r: 0.28, m: 0, p: MORE.enamel },
  tealPlain: { c: [0.045, 0.165, 0.175], r: 0.3, m: 0, p: PAT.paint },
  tealDark: { c: [0.024, 0.075, 0.082], r: 0.34, m: 0.1, p: PAT.paint },
  hall: { c: [0.72, 0.67, 0.565], r: 0.2, m: 0, p: MORE.glazed },
  hallLime: { c: [0.76, 0.7, 0.58], r: 0.88, m: 0, p: MORE.limewash },
  chequer: { c: [0.062, 0.135, 0.135], r: 0.36, m: 0, p: MORE.chequer },
  // Homes: oatmeal and dusty rose, honey wood
  oat: { c: [0.68, 0.57, 0.42], r: 0.92, m: 0, p: MORE.limewash },
  oatPale: { c: [0.76, 0.66, 0.51], r: 0.92, m: 0, p: MORE.limewash },
  roseLime: { c: [0.62, 0.42, 0.335], r: 0.92, m: 0, p: MORE.limewash },
  roseFelt: { c: [0.55, 0.325, 0.275], r: 0.96, m: 0, p: MORE.felt },
  oatFelt: { c: [0.58, 0.47, 0.33], r: 0.96, m: 0, p: MORE.felt },
  roseWool: { c: [0.5, 0.255, 0.21], r: 0.95, m: 0, p: PAT.velvet },
  oatWool: { c: [0.6, 0.48, 0.33], r: 0.95, m: 0, p: PAT.wool },
  plaidRose: { c: [0.44, 0.19, 0.15], r: 0.96, m: 0, p: MORE.plaid },
  plaidOat: { c: [0.5, 0.36, 0.2], r: 0.96, m: 0, p: MORE.plaid },
  honey: { c: [0.56, 0.335, 0.145], r: 0.44, m: 0, p: MORE.floor },
  honeyV: { c: [0.56, 0.335, 0.145], r: 0.44, m: 0, p: MORE.floorV },
  honeyS: { c: [0.55, 0.325, 0.14], r: 0.46, m: 0, p: PAT.wood },
  honeyBead: { c: [0.54, 0.32, 0.14], r: 0.48, m: 0, p: MORE.bead },
  // Care: pale blue-white, cedar
  pale: { c: [0.6, 0.67, 0.69], r: 0.9, m: 0, p: MORE.limewash },
  paleLid: { c: [0.72, 0.75, 0.74], r: 0.9, m: 0, p: MORE.limewash },
  cedarBead: { c: [0.44, 0.215, 0.115], r: 0.5, m: 0, p: MORE.bead },
  cedar: { c: [0.43, 0.225, 0.125], r: 0.46, m: 0, p: MORE.floor },
  cedarV: { c: [0.43, 0.225, 0.125], r: 0.46, m: 0, p: MORE.floorV },
  cedarS: { c: [0.42, 0.2, 0.105], r: 0.46, m: 0, p: PAT.wood },
  paleTile: { c: [0.5, 0.6, 0.62], r: 0.16, m: 0, p: MORE.glazed },
  // The garden: raw rock, leaf green
  rock: { c: [0.5, 0.42, 0.31], r: 0.92, m: 0, p: MORE.rock },
  leafPaint: { c: [0.07, 0.16, 0.055], r: 0.36, m: 0, p: PAT.paint },
  flags: { c: [0.4, 0.33, 0.24], r: 0.72, m: 0, p: MORE.flags },
} as const satisfies Record<string, Surf>;
export type District = 'main' | 'kitchens' | 'command' | 'works' | 'homes' | 'care' | 'garden';
/** Which district a room belongs to. */
export const DISTRICT: Partial<Record<RoomId, District>> = {
  spine: 'main', cross: 'main', canteen: 'kitchens', kitchen: 'kitchens', pantry: 'kitchens', command: 'command', radio: 'command', generator: 'works', plant: 'works', tanks: 'works', workshop: 'works',
  laneC: 'homes', laneD: 'homes', dormA: 'homes', dormB: 'homes', family: 'homes', quiet: 'homes', gym: 'homes', infirmary: 'care', wash: 'care', laundry: 'care', farm: 'garden',
};
/** 2700 K, as the eye keeps it in a room lit by nothing else. */
export const LAMP: P3 = [1, 0.71, 0.42], COOL: P3 = [0.66, 0.83, 1];

export interface WindowAt { side: Side; /** world coordinate along the wall */ at: number; w: number; sill: number; h: number; cloth: Surf; /** hem or trim */ hem?: Surf; power?: number; /** short curtains end at the sill */ long?: boolean }
export interface Dress extends Omit<Finish, 'ceil' | 'vault' | 'beams' | 'open'> {
  /** Rail over the panelling, boards at the floor and ceiling, door casings. */
  trim: Surf;
  windows?: readonly WindowAt[];
}
const wains = (s: Surf, h = 1.2): readonly [number, Surf] => [h, s];
const main = { wall: D.ochre, trim: G.oakS } as const, homes = { wall: D.oat, trim: D.honeyS } as const, care = { wall: D.pale, trim: D.cedarS } as const, works = { wall: D.hall, trim: D.tealDark, floor: D.chequer } as const, kitchens = { wall: D.butter, trim: G.oakS, floor: D.quarry } as const;
/** Every room but the tunnels and the airlock: walls, lower walls, floor, woodwork and windows. Ceilings are roof.ts. */
export const DRESS: Partial<Record<RoomId, Dress>> = {
  spine: { ...main, dado: wains(G.oakPanel), floor: G.setts }, cross: { ...main, dado: wains(G.oakPanel), floor: G.setts },
  laneC: { ...homes, wall: D.roseLime, dado: wains(D.honeyBead), floor: D.honey }, laneD: { ...homes, dado: wains(D.honeyBead), floor: D.honey },
  command: { wall: D.bottle, dado: wains(G.darkPanel), floor: G.herringDark, trim: G.darkS },
  canteen: { ...kitchens, dado: wains(D.butterBead), windows: [{ side: 's', at: 34.8, w: 2.7, sill: 1.12, h: 1.3, cloth: G.checkRust }, { side: 's', at: 43.75, w: 2.7, sill: 1.12, h: 1.3, cloth: G.checkRust }] },
  kitchen: { ...kitchens }, pantry: { ...kitchens, dado: wains(D.butterBead) },
  dormA: { ...homes, dado: wains(D.honeyBead), floor: D.honey, windows: [{ side: 'w', at: 36.15, w: 2.5, sill: 1.05, h: 1.3, cloth: D.roseWool, hem: G.linenCloth, power: 1.25 }] },
  dormB: { ...homes, dado: wains(D.honeyBead), floor: D.honeyV, windows: [{ side: 'w', at: 25.1, w: 2.1, sill: 1.05, h: 1.25, cloth: D.roseWool, hem: G.linenCloth }, { side: 'e', at: 25.1, w: 2.1, sill: 1.05, h: 1.25, cloth: D.oatWool, hem: D.roseWool }] },
  family: { ...homes, dado: wains(D.honeyBead), floor: D.honey, windows: [{ side: 'n', at: 57.25, w: 2.1, sill: 1.05, h: 1.25, cloth: G.checkRust }, { side: 's', at: 56.95, w: 1.7, sill: 1.15, h: 1.15, cloth: G.checkRust, power: 0.7 }] },
  quiet: { ...homes, dado: wains(D.roseFelt, 1.35), floor: D.honeyV }, gym: { ...homes, dado: wains(D.oatFelt), floor: D.honey },
  infirmary: { ...care, dado: wains(D.cedarBead), floor: D.cedar, windows: [43.07, 45.37, 47.67].map((at): WindowAt => ({ side: 'n', at, w: 1.15, sill: 1.32, h: 1.02, cloth: G.linenCloth, hem: D.pale, power: 0.55 })) },
  wash: { ...care, dado: wains(D.paleTile, 1.5), floor: D.cedarV }, laundry: { ...care, dado: wains(D.cedarBead), floor: { ...D.chequer, c: [0.26, 0.38, 0.42] } },
  radio: { wall: G.composite, dado: wains(G.darkPanel, 0.9), floor: G.carpet, trim: G.darkS },
  generator: { ...works, dado: wains(D.teal, 1.4) }, plant: { ...works, dado: wains(D.teal, 1.4) }, tanks: { ...works, dado: wains(D.teal, 1.4) }, workshop: { ...works, wall: D.hallLime, dado: wains(D.teal, 1.4), floor: { ...G.floorV, c: [0.36, 0.2, 0.085] } },
  farm: { wall: D.rock, trim: D.leafPaint, floor: D.flags },
};
/** Bounce light: pale walls and wood give far more of it back than concrete did. */
export const MOOD = { works: { ambient: [2.1, 1.86, 1.5], haze: [0.03, 0.026, 0.02, 0.006] }, garden: { ambient: [2.1, 1.85, 1.35], haze: [0.03, 0.03, 0.016, 0.01] }, care: { ambient: [2.35, 2.05, 1.65], haze: [0.03, 0.026, 0.021, 0.005] }, home: { ambient: [2.5, 1.86, 1.24], haze: [0.03, 0.02, 0.011, 0.006] }, command: { ambient: [3.1, 2.3, 1.5], haze: [0.03, 0.02, 0.011, 0.007] }, street: { ambient: [2.3, 1.68, 1.08], haze: [0.036, 0.024, 0.013, 0.008] }, war: { ambient: [1.15, 1.42, 1.8], haze: [0.006, 0.01, 0.016, 0.01], env: 0.22 } } as const;
/** Shared builders bring chipped paint and grey steel: at home both are looked after. */
export function atHome(s: Surf): Surf {
  if (s.p === PAT.chipped) { const [a, b, c] = s.c, grey = Math.abs(a - c) < 0.12 * a && Math.abs(a - b) < 0.12 * a; const k = a / 0.21; return { ...s, p: PAT.paint, c: grey ? [0.05 * k, 0.118 * k, 0.07 * k] : s.c }; }
  if (s.p === PAT.gloss) return { ...s, p: PAT.paint };
  if (s.p === PAT.plank) return { ...s, p: MORE.floor, c: [s.c[0] * 1.12, s.c[1] * 1.06, s.c[2] * 0.96] };
  if (s.p === PAT.plankV) return { ...s, p: MORE.floorV, c: [s.c[0] * 1.12, s.c[1] * 1.06, s.c[2] * 0.96] };
  return s;
}

/** `s` as a brighter or darker coat of `of`: how much, or 0 when it is something else. */
const coat = (s: Surf, of: Surf): number => { if (s.p !== of.p || s.m !== of.m) return 0; const k = s.c[0] / of.c[0]; return Math.abs(s.c[1] / of.c[1] - k) < 0.04 * k && Math.abs(s.c[2] / of.c[2] - k) < 0.04 * k ? k : 0; };
type Swap = ReadonlyArray<readonly [Surf, Surf]>;
/** What the shared builders bring, and what it is painted here. The first that fits is taken; anything else goes the way of `atHome`. */
const SWAP: Readonly<Record<District, Swap>> = {
  main: [[S.orange, G.rust], [S.screed, D.limestone], [S.concrete, D.limestone]], homes: [[S.orange, G.rust], [S.screed, D.honey], [S.concrete, D.limestone]],
  kitchens: [[S.screed, D.quarry], [S.concrete, D.limestone], [S.galv, D.copperDull], [S.greyPaint, D.butterBead], [S.glossCream, G.cream], [S.tile, D.creamTile]],
  command: [[S.screed, G.dark], [S.concrete, D.walnutS], [S.orange, G.brass], [S.machine, { ...G.green, c: [0.045, 0.125, 0.075] }], [S.greyPaint, G.darkS]],
  works: [[S.screed, D.limestone], [S.machine, D.tealPlain], [S.greyPaint, D.tealDark], [S.orange, { c: [0.46, 0.105, 0.04], r: 0.3, m: 0, p: PAT.paint }], [S.olive, D.tealDark], [S.glossGreen, S.copper], [S.glossBlue, D.tealPlain], [S.glossOchre, D.tealPlain], [S.concrete, { ...D.hallLime, p: PAT.stone, c: [0.44, 0.4, 0.33] }], [S.enamelGreen, D.tealPlain]],
  care: [[S.screed, D.cedar], [S.tile, D.paleTile], [S.greyPaint, G.cream], [S.glossGreen, D.cedarS], [S.concrete, G.stone]],
  garden: [[S.screed, D.flags], [S.greyPaint, D.leafPaint], [S.concrete, D.rock], [S.enamelGreen, D.leafPaint], [S.galv, D.copperDull]],
};
/** The coat a district gives to whatever is put up in it. */
export const wearing = (d: District | undefined) => (s: Surf): Surf => { if (d) for (const [was, is] of SWAP[d]) { const k = coat(s, was); if (k) return k === 1 ? is : { ...is, c: [is.c[0] * k, is.c[1] * k, is.c[2] * k] }; } return atHome(s); };
