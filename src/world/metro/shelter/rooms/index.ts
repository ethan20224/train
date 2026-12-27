import type { RoomId } from '../plan';
import { airlock, cotParts, cross, laneC, laneD, spine, stayParts } from './entrance';
import { command, radio } from './command';
import { WAY_IDS, buildWay } from './deepWay';
import { Kit } from './kit';
import { dormA, dormB, family, gym, quiet } from './living';
import { makeKit } from '../tower/finish';
import { tunnel } from '../tower/ways';
import { eastStreet } from '../wings/street';
import { canteen, infirmary, kitchen, laundry, pantry, wash } from './services';
import { airPlant, farm, generator, rotorParts, tanks, workshop } from './systems';

export { buffersOf, light, packPiece, unpackGeo, type PackedGeo, type PackedPiece } from './pack';
export type RoomKit = readonly [RoomId, number, (k: Kit) => void];
export const ROOM_KITS: readonly RoomKit[] = [
  ['airlock', 1024, airlock], ['spine', 2048, spine], ['cross', 1024, cross], ['laneC', 1024, laneC], ['laneD', 1024, laneD], ['command', 2560, command], ['radio', 1024, radio], ['canteen', 2048, canteen], ['kitchen', 1024, kitchen], ['pantry', 1024, pantry],
  ['dormA', 1024, dormA], ['dormB', 1024, dormB], ['family', 2048, family], ['quiet', 1024, quiet], ['gym', 1024, gym], ['infirmary', 1024, infirmary], ['wash', 512, wash], ['laundry', 512, laundry],
  ['generator', 1024, generator], ['plant', 1024, airPlant], ['tanks', 1024, tanks], ['farm', 1024, farm], ['workshop', 1024, workshop],
];
/** Pieces in the order people need them: the way in first. `way*` are the Deep Way, `down` the stairs to the dorm tower (tower/ways.ts), `east` the street to the four wings (wings/), `rotor` the plant's fan, `cot` and `stay` the folding cots of the main street. */
export const WAY_PIECE_IDS: readonly string[] = WAY_IDS;
export const PIECE_IDS: readonly string[] = [...WAY_IDS, ...ROOM_KITS.map(([id]) => id), 'down', 'east', 'rotor', 'cot', 'stay'];
export const ROOM_ONLY_IDS: readonly string[] = PIECE_IDS.filter((id) => !id.startsWith('way'));

/** `kits` and `make`: the same pieces in another dress (lodge/). */
export function buildPiece(id: string, kits: readonly RoomKit[] = ROOM_KITS, make: (id: string, sheet: number, seed: number) => Kit = (n, s, q) => new Kit(n, s, q), maxLamps = 8): Kit {
  if (id.startsWith('way')) { const w = buildWay(Number(id.slice(3))); w.finish(); return w; }
  if (id === 'down') { const d = makeKit(id, 512, 97); d.prime(); tunnel(d); d.finish(); return d; }
  if (id === 'east') { const e = makeKit(id, 2048, 98); e.prime(); eastStreet(e); e.finish(); return e; }
  const r = kits.find(([n]) => n === id), k = make(id, r?.[1] ?? 64, 100 + PIECE_IDS.indexOf(id));
  if (r) { k.prime(); r[2](k); } else ({ rotor: rotorParts, cot: cotParts, stay: stayParts } as Record<string, (k: Kit) => void>)[id]!(k);
  k.finish();
  if (k.lamps.length > maxLamps) throw new Error(`shelter: ${id} has ${k.lamps.length} lamps`);
  return k;
}
