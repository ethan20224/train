import type { RoomId } from '../plan';
import { CITADEL } from '../../../../layoutMetro';
import { PIECE_IDS as ALL, ROOM_KITS, buildPiece as build, packPiece as pack, type PackedPiece, type RoomKit } from '../rooms';
import { S, type Surf } from '../bag';
import { Kit } from '../rooms/kit';
import { G } from './finish';
import { dormA, dormB, family, gym, quiet } from './homes';
import { Lodge } from './kit';
import { command, warRoom } from './operations';
import { LODGE } from './patterns';
import { cross, laneC, laneD, spine } from './street';
import { canteen, infirmary, kitchen, laundry, pantry, wash } from './table';
import { WING_SHIFT } from '../wings/plan';
import { shiftPiece } from '../wings/shift';

/**
 * The refuge of the Restored station (`?hall=grand`): the same rooms and doors as Classic's (rooms/), done up as a home. Rooms that are not listed
 * here (machines, tunnels, the airlock, the garden) are Classic's own, unchanged.
 */
const HOME: Partial<Record<RoomId, readonly [number, (k: Lodge) => void]>> = {
  spine: [3072, spine], cross: [2048, cross], laneC: [1024, laneC], laneD: [1024, laneD], command: [3072, command], radio: [2048, warRoom], canteen: [2048, canteen], kitchen: [1024, kitchen], pantry: [1024, pantry],
  dormA: [1536, dormA], dormB: [1536, dormB], family: [2048, family], quiet: [1024, quiet], gym: [1024, gym], infirmary: [1024, infirmary], wash: [1024, wash], laundry: [1024, laundry],
};
/** The folding cots of the main street, shut, are the panelling of the welcome hall: oak backs in an oak frame. */
const stowed = (s: Surf): Surf => (s === S.canvas ? { ...G.oak, r: 0.5 } : s === S.satin ? G.oakS : s === S.leather ? G.brass : s === S.blanket ? G.plaidGreen : s);
const KITS: readonly RoomKit[] = ROOM_KITS.map(([id, size, fn]): RoomKit => { const h = HOME[id]; return h ? [id, h[0], h[1] as (k: Kit) => void] : [id, size, fn]; });
export { buffersOf, light, unpackGeo, type PackedGeo, type PackedPiece } from '../rooms';
/** The airlock is the head of the garden tunnel here, and part of the citadel (greatLock/tunnel.ts). */
export const PIECE_IDS: readonly string[] = ALL.filter((id) => id !== 'airlock');
/** The generator hall is Classic's own, but for a door in its west wall to the Life Plant. */
const engineHall = (n: string, s: number, q: number): Kit => { const k = new Kit(n, s, q), [, , , at, w, , , h] = CITADEL.links[2]; k.dressing = (_id, o, extra) => [o, { ...extra, w: [...(extra.w ?? []), { u: -at, w, h, sill: 0, kind: 'steel', depth: 0.3 }] }]; return k; };
export const buildPiece = (id: string): Kit => build(id, KITS, HOME[id as RoomId] ? (n, s, q) => new Lodge(n, s, q) : id === 'generator' ? engineHall : id === 'cot' ? (n, s, q) => { const k = new Kit(n, s, q); k.bag.finish = stowed; return k; } : undefined, HOME[id as RoomId] ? LODGE.lamps : undefined);
/** Small groups of repeated things go into the room's mesh: about half the draws. */
export const packPiece = (k: Kit): PackedPiece => { const p = pack(k, 4400); return p.id === 'east' ? shiftPiece(p, WING_SHIFT) : p; }; // East Street is built where Classic has it
