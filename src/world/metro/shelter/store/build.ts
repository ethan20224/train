import type { ZoneBuild } from '../citadel/zones';
import { WHITE, ground } from '../citadel/kit';
import { shellRoom } from '../citadel/shellroom';
import { S as M } from '../bag';
import { HALLS } from '../greatLock/plan';
import { DESK, RACKS, S } from './plan';

/** The Long Store: a plain hall of the right size for now, with the racks' footprints and the passage from the goods gate. */
export const PIECES: ZoneBuild['PIECES'] = { 'store.hall': { sheet: 64, build: (k) => { const G = HALLS.goods, x0 = 102; shellRoom(k, S, { wall: WHITE, floor: M.screed, feet: [...RACKS, DESK], gaps: [['x0', G.z0 + 0.45, G.z1 - 0.45, S.y, S.y + G.h]] }); ground(k, x0, G.x1, G.z0 + 0.45, G.z1 - 0.45, S.y, M.screed); for (const z of [G.z0 + 0.45, G.z1 - 0.45]) k.face([x0, S.y, z], [G.x1, S.y, z], [G.x1, S.y + G.h, z], [x0, S.y + G.h, z], WHITE); k.face([x0, S.y + G.h, G.z0 + 0.45], [G.x1, S.y + G.h, G.z0 + 0.45], [G.x1, S.y + G.h, G.z1 - 0.45], [x0, S.y + G.h, G.z1 - 0.45], WHITE); } } };
