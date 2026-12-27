import { buffersOf, type PackedPiece } from '../rooms/pack';
import { buildZonePiece } from './make';
import type { Neighbour, ZoneId } from './plan';
import { BUILDERS } from './zones';

/** Piece payload posted back from the worker with host/from metadata so the main thread never imports room builders. */
export interface CitadelPieceMsg {
  piece: PackedPiece;
  host?: string;
  from?: readonly (ZoneId | Neighbour)[];
}

/** Builds one space of the citadel off the main thread, piece by piece (as ../worker.ts does for the refuge). */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
self.onmessage = async (e: MessageEvent<ZoneId>): Promise<void> => {
  const { PIECES } = await BUILDERS[e.data](); post(Object.keys(PIECES).length);
  for (const id of Object.keys(PIECES)) {
    const def = PIECES[id]!;
    const p = buildZonePiece(id, def);
    if (p.sheet) p.sheet = await createImageBitmap(p.sheet as OffscreenCanvas, { imageOrientation: 'flipY' });
    const msg: CitadelPieceMsg = { piece: p, ...(def.host !== undefined ? { host: def.host } : {}), ...(def.from !== undefined ? { from: def.from } : {}) };
    post(msg, [...buffersOf(p), ...(p.sheet ? [p.sheet as ImageBitmap] : [])]);
  }
  post('done');
};
