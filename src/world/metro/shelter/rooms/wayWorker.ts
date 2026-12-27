import { VILLAGE } from '../plan';
import { WAY_IDS, buildWay } from './deepWay';
import { buffersOf, light, packPiece } from './pack';

/** Builds only the Deep Way tunnel off the main thread so Meridian Deep can warm it without pulling in the 28 bunker rooms. */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
void (async () => {
  const bake = VILLAGE ? 4400 : 0;
  for (const id of WAY_IDS) {
    const w = buildWay(Number(id.slice(3)));
    w.finish();
    const p = light(packPiece(w, bake));
    if (p.sheet) p.sheet = await createImageBitmap(p.sheet as OffscreenCanvas, { imageOrientation: 'flipY' });
    post(p, [...buffersOf(p), ...(p.sheet ? [p.sheet as ImageBitmap] : [])]);
  }
  post('done');
})();
