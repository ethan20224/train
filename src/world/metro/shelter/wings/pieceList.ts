import type { WingId, WingRoom } from './plan';

/** Pieces of each wing in the order they go up. `PARTS` are what moves, lit by the lamps of their `host`; `loose` ones hang free of its group. */
export const WING_PIECES: Readonly<Record<WingId, readonly string[]>> = {
  vault: ['vault.foyer', 'vault.hall', 'vault.leaf', 'vault.wheel', 'vault.bolts', 'vault.ramp'], cinema: ['cinema.lobby', 'cinema.hall'], library: ['library.hall'], armoury: ['armoury.hall'],
  siding: ['siding.passage', 'siding.hall', 'siding.train', 'siding.leafA', 'siding.leafB'],
};
export const PARTS: Readonly<Record<string, { readonly host: string; readonly loose?: true }>> = {
  'vault.leaf': { host: 'vault.foyer', loose: true }, 'vault.wheel': { host: 'vault.foyer' }, 'vault.bolts': { host: 'vault.foyer' }, 'vault.ramp': { host: 'vault.foyer', loose: true },
  'siding.leafA': { host: 'siding.passage', loose: true }, 'siding.leafB': { host: 'siding.passage', loose: true },
};
/** Rooms from which a piece is seen when they are. */
export const pieceRoom = (id: string): readonly WingRoom[] => {
  if (id === 'vault.leaf' || id === 'vault.ramp') return ['foyer', 'vault']; if (id === 'siding.leafA' || id === 'siding.leafB') return ['passage']; if (id === 'siding.train') return ['siding'];
  return [id.slice(id.indexOf('.') + 1) === 'hall' ? (id.slice(0, id.indexOf('.')) as WingRoom) : (id.slice(id.indexOf('.') + 1) as WingRoom)];
};
/** Built about a hinge or a middle of its own, not in the room. */
export const inHinge = (id: string): boolean => PARTS[id] !== undefined;
