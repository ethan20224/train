import { buffersOf } from '../rooms';
import { buildZonePiece } from './make';
import type { ZoneId } from './plan';
import { BUILDERS } from './zones';

/** Builds one space of the citadel off the main thread, piece by piece (as ../worker.ts does for the refuge). */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
self.onmessage = async (e: MessageEvent<ZoneId>): Promise<void> => {
  const { PIECES } = await BUILDERS[e.data](); post(Object.keys(PIECES).length);
  for (const id of Object.keys(PIECES)) {
    const p = buildZonePiece(id, PIECES[id]!);
    if (p.sheet) p.sheet = await createImageBitmap(p.sheet as OffscreenCanvas, { imageOrientation: 'flipY' });
    post(p, [...buffersOf(p), ...(p.sheet ? [p.sheet as ImageBitmap] : [])]);
  }
  post('done');
};
