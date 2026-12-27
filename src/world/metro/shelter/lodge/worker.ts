import { PIECE_IDS, buffersOf, buildPiece, light, packPiece } from '.';

/** The Restored refuge, built off the main thread piece by piece (as ../worker.ts does for Classic). */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
let started = false;
self.onmessage = async (e: MessageEvent<{ skipWay?: boolean } | null | undefined>): Promise<void> => {
  if (started) return;
  started = true;
  const ids = e.data?.skipWay ? PIECE_IDS.filter((id) => !id.startsWith('way')) : PIECE_IDS;
  for (const id of ids) {
    const p = light(packPiece(buildPiece(id)));
    if (p.sheet) p.sheet = await createImageBitmap(p.sheet as OffscreenCanvas, { imageOrientation: 'flipY' });
    post(p, [...buffersOf(p), ...(p.sheet ? [p.sheet as ImageBitmap] : [])]);
  }
  post('done');
};
