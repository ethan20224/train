import { PAT, S, tint, type Surf } from '../bag';
import { G } from '../lodge/finish';
import { Lodge } from '../lodge/kit';
import { VILLAGE } from '../plan';
import { Kit } from '../rooms/kit';

/** The tower in both stations: board-formed concrete, chipped paint and cage lamps in Classic; oak, plaster and forest green in the Restored one. */
export const HOME_STYLE = VILLAGE;
const ochre: Surf = { c: [0.4, 0.22, 0.05], r: 0.44, m: 0, p: PAT.chipped };
export const FIN: Readonly<Record<'wall' | 'dado' | 'floor' | 'ceil' | 'edge' | 'line' | 'trim' | 'rail' | 'bar' | 'post' | 'metal' | 'rib' | 'deck' | 'mullion' | 'path' | 'plaza' | 'stone', Surf>> = HOME_STYLE
  ? { wall: G.plaster, dado: G.greenPanel, floor: { ...G.floor, c: [0.27, 0.142, 0.058] }, ceil: { ...G.creamBead, r: 0.7 }, edge: G.oak, line: G.brass, trim: G.oakS, rail: G.oakS, bar: G.green, post: G.green, metal: G.brass, rib: G.oakS, deck: { ...G.floorV, c: [0.33, 0.18, 0.075] }, mullion: G.green, path: G.setts, plaza: { ...S.slab, c: [0.46, 0.4, 0.31], r: 0.55 }, stone: G.stone }
  : { wall: S.concrete, dado: S.glossGreen, floor: S.screed, ceil: tint(S.concrete, 0.86), edge: tint(S.concrete, 1.14), line: ochre, trim: S.greyPaint, rail: ochre, bar: ochre, post: ochre, metal: S.galv, rib: tint(S.concrete, 1.05), deck: S.screed, mullion: S.greyPaint, path: tint(S.screed, 1.15), plaza: tint(S.screed, 1.3), stone: tint(S.concrete, 1.25) };
export const DADO = HOME_STYLE ? 1.2 : 1.12;
export const makeKit = (id: string, sheet: number, seed: number): Kit => (HOME_STYLE ? new Lodge(id, sheet, seed) : new Kit(id, sheet, seed));
/** 2700 K glass, and how strongly it burns. */
export const GLOW: Surf = { c: [1, 0.72, 0.42], r: 0.5, m: 0, e: 3.6 };
