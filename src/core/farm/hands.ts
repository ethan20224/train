import { hallVersion } from '../hallVersion';
import type { JobName } from './jobs';
import { deliver, employ, strike, takeJob } from './index';
import { buffers } from './pack';
import type { Errand } from './worker';

/** The farm's workers (page only: a worker's own copy of the builders must not reach this file). They come for the queue and leave when it is empty. */
const HANDS = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 2));
let hands: Worker[] = [];

const next = (w: Worker): void => {
  const name = takeJob();
  w.postMessage(name); // null: it closes itself once what it keeps for the next visit is written
  if (name === null) hands = hands.filter((h) => h !== w);
};
const work = (): Worker => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: `farm?hall=${hallVersion}` });
/** Large entries of the store are read and written by a worker of their own: copying a hundred megabytes in and out of the database would hold up a frame. */
const errand = (e: Errand): Promise<{ value?: unknown } | null> => new Promise((done) => {
  if (typeof Worker === 'undefined') { done(null); return; }
  const w = work();
  w.onmessage = (m: MessageEvent<{ value?: unknown } | null>) => done(m.data);
  w.onerror = () => { w.terminate(); done(null); };
  w.postMessage(e, [...buffers(e.keep)]);
});
export const storeAside = {
  recall: async (entry: string): Promise<unknown> => (await errand({ entry }))?.value,
  /** `value` is given away. */
  keep: async (entry: string, value: unknown): Promise<void> => { await errand({ entry, keep: value }); },
};

export function openFarm(): void {
  if (typeof Worker === 'undefined') return;
  employ(() => {
    for (let n = hands.length; n < HANDS; n++) {
      const w = work();
      hands.push(w);
      w.onmessage = (e: MessageEvent<{ name: JobName; value?: unknown; error?: string }>) => { deliver(e.data.name, e.data.value, e.data.error); next(w); };
      w.onerror = (e) => { console.warn('farm: workers unavailable', e.message); for (const h of hands) h.terminate(); hands = []; strike(); };
      next(w);
      if (!hands.includes(w)) break; // nothing left in line
    }
  });
}
