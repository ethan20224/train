import { PIECE_IDS, buffersOf, buildPiece, light, packPiece } from '.';

/** The Restored refuge, built off the main thread piece by piece (as ../worker.ts does for Classic). */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
void (async () => {
  for (const id of PIECE_IDS) {
    const p = light(packPiece(buildPiece(id)));
    if (p.sheet) p.sheet = await createImageBitmap(p.sheet as OffscreenCanvas, { imageOrientation: 'flipY' });
    post(p, [...buffersOf(p), ...(p.sheet ? [p.sheet as ImageBitmap] : [])]);
  }
  post('done');
})();
