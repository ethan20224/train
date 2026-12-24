import type { JobName } from './jobs';

/** One of the farm's hands: takes the result of an earlier visit if there is one, works it out (and keeps it) otherwise. */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
let made = false;
const tools = Promise.all([import('./store'), import('./pack'), import('./weld')]);
self.onmessage = async (e: MessageEvent<JobName | null>) => {
  const name = e.data;
  if (name === null) { const [store] = await tools; await Promise.all([store.written(), made && store.weed()]); self.close(); return; }
  try {
    const [store, { pack, buffers }, { weldAll }] = await tools;
    let value = await store.recall(name);
    if (value === undefined) {
      value = pack(weldAll(await (await import('./jobs')).work(name)));
      made = true;
      await store.keep(name, value);
    }
    post({ name, value }, [...buffers(value)]);
  } catch (err) {
    post({ name, error: err instanceof Error ? err.message : String(err) });
  }
};
export {};
