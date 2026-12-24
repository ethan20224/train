import type { ZoneBuild } from '../citadel/zones';
import { WHITE } from '../citadel/kit';
import { shellRoom } from '../citadel/shellroom';
import { S } from '../bag';
import { F } from '../greatLock/plan';
import { L, MACHINES } from './plan';

/** The Life Plant: a plain hall of the right size for now, with the footprints of its machines. */
export const PIECES: ZoneBuild['PIECES'] = { 'life.hall': { sheet: 64, build: (k) => { shellRoom(k, L, { wall: WHITE, floor: { ...S.tile, c: [0.27, 0.16, 0.09], r: 0.35 }, feet: Object.values(MACHINES), gaps: [['x1', 10.2, 11.8, F, F + 2.3]] }); k.box(21, F - 0.02, 10.2, 21.6, F, 11.8, S.galv, 0.004); for (const z of [10.2, 11.8]) k.box(21, F, z - 0.01, 21.6, F + 2.3, z + 0.01, WHITE, 0.004); k.box(21, F + 2.3, 10.2, 21.6, F + 2.32, 11.8, WHITE, 0.004); } } };
