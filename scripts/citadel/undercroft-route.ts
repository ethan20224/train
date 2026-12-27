// Ways through the Undercroft as [x, z, y] stops: shared by the test without a browser and the walk in one.
import { NOOKS, P, T1, T2, T3, mirror } from '../../src/world/metro/shelter/undercroft/plan';
export type Stop = readonly [number, number, number];
const side = (e: boolean) => { const X = (x: number): number => (e ? mirror(x) : x); return {
  /** From the belvedere's middle: down the horseshoe stair to terrace 1, along it, and back to where the stair to the piazza starts. */
  down: [[85, 24, T2], [85, 21, T2], [X(82.4), 21, T2], [X(75), 21, T1], [X(74.6), -15.4, T1]] as readonly Stop[],
  across: [[85, -15.4, T1]] as readonly Stop[],
  piazza: [[X(74.6), -15.4, T1], [X(74.6), 15, T1], [X(77.2), 15, T1], [X(77.2), 7.0, P], [X(79.6), 6.6, P]] as readonly Stop[],
  up: [[X(79.6), 6.6, P], [X(77.2), 7.0, P], [X(77.2), 14.8, T1], [X(74.6), 15, T1], [X(74.6), 21, T1], [X(82.4), 21, T2], [85, 21, T2], [85, 24, T2], [X(71.8), 24, T2]] as readonly Stop[],
  mid: [[X(71.8), 24, T2], [X(71.8), -5, T2], [X(71.8), -12.6, T3], [X(69.2), -12.6, T3], [X(69.2), 19.4, T3]] as readonly Stop[], back: [[X(69.2), 19.4, T3], [X(69.2), -12.6, T3], [X(71.8), -12.6, T3], [X(71.8), -4.6, T2], [X(71.8), 24, T2], [85, 24, T2]] as readonly Stop[] }; };
const W = side(false), E = side(true), nook = (id: string): readonly Stop[] => { const n = NOOKS.find((q) => q.id === id)!, dx = Math.round(Math.sin(n.ry)), dz = Math.round(Math.cos(n.ry)), out: Stop = [n.x + dx * 1.1, n.z + dz * 1.1, n.y]; return [out, [n.x - dx * 0.95, n.z - dz * 0.95, n.y], out]; };
export const ALL: ReadonlyArray<readonly [string, readonly Stop[]]> = [
  ['west stair, terrace 1', W.down], ['the nook over the market', [[74.6, -6, T1], ...nook('lowW'), [74.6, -15.4, T1]]], ['south walk', W.across], ['east side of terrace 1, down to the piazza', E.piazza], ['round the fountain to the spring', [[88.6, 7.2, P], [85.6, 9.4, P], [85.6, 16.2, P], [88.4, 18.6, P], [86.2, 15.8, P], [86.2, 9.4, P], [80.6, 6.8, P]]], ['market', [[80.6, 3, P], [80.6, -5.4, P], [82.4, -7.4, P], [81.9, -9.0, P], [82.4, -12.0, P], [84.9, -12.4, P], [87.6, -11.0, P], [89.6, -7, P], [89.4, 0, P], [92.6, 2.5, P], [89.4, 5.6, P], [80.6, 6.8, P]]],
  ['west stair up', W.up], ['west terraces 2 and 3', W.mid], ['high west nook', [[69.2, 14, T3], ...nook('highW'), [69.2, 14, T3]]], ['back', W.back], ['belvedere nooks', [[79.4, 27.0, T2], ...nook('backW'), [79.4, 26.6, T2], [90.6, 26.6, T2], ...nook('backE'), [90.6, 26.6, T2]]], ['east terraces', E.mid], ['high east nook', [[mirror(69.2), 8, T3], ...nook('highE'), [mirror(69.2), 8, T3], [mirror(69.2), -9, T3], ...nook('highS'), [mirror(69.2), -9, T3]]], ['back east', E.back],
];
export const HOME_BY_LANE_D: readonly Stop[] = [[85, 24, T2], [71.8, 24, T2], [71.8, 19.6, T2], [63.0, 19.6, T2]];
export const WHOLE_WAY: readonly Stop[] = [...ALL.flatMap(([, s]) => s), ...HOME_BY_LANE_D];
