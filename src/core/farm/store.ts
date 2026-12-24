/**
 * The farm's results of earlier visits, in IndexedDB. Every entry carries the fingerprint of the source it was made from (vite.config.ts hashes
 * all of src/), so a new build never sees an old entry; entries of other builds are deleted. The dev server, where sources change under a
 * running page, keeps nothing.
 */
declare const __SOURCE_HASH__: string;
const NAME = 'grand-meridian-farm', STORE = 'results';
const build: string | null = typeof __SOURCE_HASH__ === 'string' ? __SOURCE_HASH__ : null;

const wait = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let opened: Promise<IDBDatabase | null> | null = null;
const db = (): Promise<IDBDatabase | null> => (opened ??= (async () => {
  if (!build || typeof indexedDB === 'undefined') return null;
  try { const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => { r.result.createObjectStore(STORE); }; return await wait(r); } catch { return null; }
})());
const key = (name: string): string => `${build}|${name}`;

/** Never throws: a browser without storage just has nothing stored. */
export async function recall(name: string): Promise<unknown> {
  try { const d = await db(); return d ? await wait(d.transaction(STORE).objectStore(STORE).get(key(name))) : undefined; } catch { return undefined; }
}
const writes: Promise<unknown>[] = [];
/** Resolves as soon as `value` has been copied and may be given away; the write itself goes on (see `written`). */
export async function keep(name: string, value: unknown): Promise<void> {
  try { const d = await db(); if (d) writes.push(wait(d.transaction(STORE, 'readwrite', { durability: 'relaxed' }).objectStore(STORE).put(value, key(name))).catch(() => undefined)); } catch { /* full or refused: made again next time */ }
}
export const written = (): Promise<unknown> => Promise.all(writes);
/** Deletes what other builds left. */
async function clear(): Promise<void> {
  try {
    const d = await db();
    if (!d) return;
    const s = d.transaction(STORE, 'readwrite').objectStore(STORE);
    for (const k of await wait(s.getAllKeys())) if (!String(k).startsWith(`${build}|`)) s.delete(k);
  } catch { /* nothing to tidy */ }
}
let tidy: Promise<void> | null = null;
export const weed = (): Promise<void> => (tidy ??= clear());
