import { makeKit } from '../tower/finish';
import { LODGE } from '../lodge/patterns';
import { VILLAGE } from '../plan';
import { packPiece, type PackedPiece } from '../rooms';
import type { Kit } from '../rooms/kit';
import { armoury } from './armoury';
import { auditorium, lobby } from './cinema';
import { library } from './library';
import { WING_PIECES, inHinge } from './pieceList';
import { WING_SHIFT } from './plan';
import { shiftPiece } from './shift';
import { blastLeaf, passage, siding, train } from './siding';
import { bolts, foyer, gangway, leaf, vaultHall, wheel } from './vault';

/** Every piece of the wings as plain arrays, for the worker: size of its printed sheet, and who builds it. */
const BUILD: Readonly<Record<string, readonly [number, (k: Kit) => void]>> = {
  'vault.foyer': [2048, foyer], 'vault.hall': [3072, vaultHall], 'vault.leaf': [512, leaf], 'vault.wheel': [128, wheel], 'vault.bolts': [128, bolts], 'vault.ramp': [128, gangway],
  'cinema.lobby': [1536, lobby], 'cinema.hall': [1536, auditorium], 'library.hall': [2048, library], 'armoury.hall': [3072, armoury],
  'siding.passage': [1536, passage], 'siding.hall': [2560, siding], 'siding.train': [1536, train], 'siding.leafA': [512, (k) => blastLeaf(k, -1)], 'siding.leafB': [512, (k) => blastLeaf(k, 1)],
};
const ORDER = Object.values(WING_PIECES).flat();
/** In the builders' own frame (WINGS): the same numbers in both stations. */
export function buildLocalPiece(id: string): PackedPiece {
  const [size, fn] = BUILD[id]!, k = makeKit(id, size, 900 + ORDER.indexOf(id)); k.prime(); fn(k); k.finish();
  const max = VILLAGE ? LODGE.lamps : 8; if (k.lamps.length > max) throw new Error(`wings: ${id} has ${k.lamps.length} lamps`);
  // what is switched on and off keeps a mesh of its own; other small groups go into the piece's
  return packPiece(k, [...k.insts.keys()].some((n) => n.startsWith('lit')) ? 0 : 2600);
}
/** Where it stands in this station. The siding stays; the parts of the vault's door hang on its hinge (index.ts). */
export const buildWingPiece = (id: string): PackedPiece => { const p = buildLocalPiece(id); return WING_SHIFT && !id.startsWith('siding') && !inHinge(id) ? shiftPiece(p, WING_SHIFT) : p; };
