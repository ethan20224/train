import { PIECE_IDS, ROOM_ONLY_IDS, buffersOf, buildPiece, light, packPiece } from './rooms';

/** Builds the refuge off the main thread, piece by piece, so nobody on the way down feels it. Sheets are flipped here: an ImageBitmap is uploaded as it is. */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
let started = false;
self.onmessage = async (e: MessageEvent<{ skipWay?: boolean } | null | undefined>): Promise<void> => {
  if (started) return;
  started = true;
  const ids = e.data?.skipWay ? ROOM_ONLY_IDS : PIECE_IDS;
  for (const id of ids) {
    const p = light(packPiece(buildPiece(id)));
    if (p.sheet) p.sheet = await createImageBitmap(p.sheet as OffscreenCanvas, { imageOrientation: 'flipY' });
    post(p, [...buffersOf(p), ...(p.sheet ? [p.sheet as ImageBitmap] : [])]);
  }
  post('done');
};
