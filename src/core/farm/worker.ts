import type { JobName } from './jobs';

export interface Errand { entry: string; keep?: unknown }

/** One of the farm's hands: takes the result of an earlier visit if there is one, works it out (and keeps it) otherwise. */
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
let made = false;
const tools = Promise.all([import('./store'), import('./pack'), import('./weld')]);
/** An errand (hands.ts): read or write one entry of the store, then leave. */
const errand = async (e: Errand): Promise<void> => {
  const [store] = await tools;
  if (e.keep !== undefined) { await store.keep(e.entry, e.keep); await Promise.all([store.written(), store.weed()]); post(null); }
  else { const value = await store.recall(e.entry); post({ value }, [...(await tools)[1].buffers(value)]); }
  self.close();
};
self.onmessage = async (e: MessageEvent<JobName | Errand | null>) => {
  const name = e.data;
  if (name !== null && typeof name === 'object') { await errand(name); return; }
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
