import { buffersOf, light } from '../rooms';
import { buildWingPiece } from './build';
import { WING_PIECES } from './pieceList';
import type { WingId } from './plan';

/** Builds one wing off the main thread, piece by piece (as ../worker.ts does for the refuge). Classic's goes by its name: ../plan.ts. */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
self.onmessage = async (e: MessageEvent<WingId>): Promise<void> => {
  for (const id of WING_PIECES[e.data]) {
    const p = light(buildWingPiece(id));
    if (p.sheet) p.sheet = await createImageBitmap(p.sheet as OffscreenCanvas, { imageOrientation: 'flipY' });
    post(p, [...buffersOf(p), ...(p.sheet ? [p.sheet as ImageBitmap] : [])]);
  }
  post('done');
};
