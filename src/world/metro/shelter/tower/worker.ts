import { buffersOf } from '../rooms';
import { TOWER_PIECES, buildTowerPiece } from './pieces';

/** Builds the dorm tower off the main thread, piece by piece (as ../worker.ts does for the refuge). Classic's goes by its name: plan.ts. */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
void (async () => {
  for (const id of TOWER_PIECES) {
    const p = buildTowerPiece(id);
    if (p.sheet) p.sheet = await createImageBitmap(p.sheet as OffscreenCanvas, { imageOrientation: 'flipY' });
    post(p, [...buffersOf(p), ...(p.sheet ? [p.sheet as ImageBitmap] : [])]);
  }
  post('done');
})();
