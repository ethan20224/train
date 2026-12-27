import { PAT, S as M, type Surf } from '../bag';
import type { Lamp } from '../light';
import { LAMP } from '../lodge/finish';
import type { Draw } from '../rooms/kit';
import { text } from '../print';
import { STORE } from './patterns';
import { AISLES, ARM, S, VAULT } from './plan';

/** Materials of the Long Store: galvanised steel, kraft, a floor waxed by wheels, ochre machines, two red doors. Linear. */
export const GALV: Surf = { c: [0.42, 0.43, 0.42], r: 0.44, m: 0.7, p: PAT.zinc }, UPRIGHT: Surf = { ...GALV, p: STORE.upright }, DECK: Surf = { c: [0.4, 0.4, 0.375], r: 0.55, m: 0.35, p: STORE.deck };
export const KRAFT: Surf = { c: [0.44, 0.27, 0.13], r: 0.86, m: 0, p: STORE.carton }, PAPER_SACK: Surf = { c: [0.6, 0.43, 0.255], r: 0.85, m: 0, p: STORE.sack }, FIBRE: Surf = { c: [0.42, 0.25, 0.12], r: 0.8, m: 0, p: STORE.stave };
export const FLOOR: Surf = { c: [0.27, 0.235, 0.19], r: 0.4, m: 0, p: STORE.floor }, OCHRE: Surf = { c: [0.62, 0.31, 0.035], r: 0.34, m: 0, p: PAT.paint }, RED: Surf = { c: [0.24, 0.03, 0.018], r: 0.33, m: 0, p: PAT.paint }, COAL: Surf = { c: [0.035, 0.036, 0.036], r: 0.45, m: 0.1, p: PAT.paint };
export const BOARD_WOOD: Surf = { c: [0.42, 0.28, 0.15], r: 0.8, m: 0, p: PAT.wood }, WHITEWASH: Surf = { c: [0.56, 0.49, 0.38], r: 0.9, m: 0, p: PAT.stone };
export const RUBBER: Surf = { ...M.rubber, c: [0.022, 0.021, 0.021] };
const mid = (i: 0 | 1 | 2): number => (AISLES[i].z0 + AISLES[i].z1) / 2, row = (i: 0 | 1 | 2, power: number, reach: number): Lamp => ({ a: [113.4, S.y + ARM.y, mid(i)], b: [166.4, S.y + ARM.y, mid(i)], color: LAMP, power, reach, cut: 0.02 });
/** Lamps every part of the hall is lit by: the day along the crown, and one long row in each aisle. */
export const BASE: readonly Lamp[] = [
  { a: [110.3, S.y + VAULT.crown - 1.1, 2.4], b: [167, S.y + VAULT.crown - 1.1, 2.4], color: [1, 0.96, 0.9], power: 26, reach: 15, sky: true }, row(1, 26, 11.5), row(0, 25, 10), row(2, 14, 9),
];
export const INK = '#241c12', BUFF = '#e6d6ad';
/** Sign painter's enamel: a ground, one line round it, letters that fill it. */
export const enamel = (bg: string, fg: string, lines: ReadonlyArray<readonly [string, number, number, number?]>, border = true): Draw => (g, w, h) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h); for (let i = 0; i < 22; i++) { g.fillStyle = `rgba(${i % 2 ? '255,240,205' : '0,0,0'},0.025)`; g.fillRect(0, h * ((i * 0.377) % 1), w, h * 0.06); } const e = Math.min(w, h);
  if (border) { g.strokeStyle = fg; g.lineWidth = e * 0.018; g.strokeRect(e * 0.06, e * 0.06, w - e * 0.12, h - e * 0.12); } for (const [s, y, px, max] of lines) text(g, s, w / 2, h * y, h * px, fg, { spacing: 0.08, max: w * (max ?? 0.84), weight: 700 });
};
