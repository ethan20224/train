import type { JobName } from './jobs';
import { unpack } from './pack';

/**
 * Heavy, purely numerical parts of the station (relief meshes, foliage, stone textures) worked out beside the main thread, several at a time,
 * and kept between visits (hands.ts, worker.ts, store.ts). A builder asks for its part with `farmed(name, make)`: what the workers have ready
 * is taken, anything else is made on the spot by the very same function, so nothing depends on a worker and Node needs none.
 */
interface Job { name: JobName; state: 'queued' | 'out' | 'in' | 'taken'; value?: unknown; done: Promise<void>; settle: () => void }
const jobs = new Map<JobName, Job>();
let queue: Job[] = [], hire: (() => void) | null = null;

/** Called by hands.ts, on the page only: how to put another worker on the queue. */
export function employ(fn: (() => void) | null): void { hire = fn; }
/** The next job in line, for a worker. */
export function takeJob(): JobName | null { const j = queue.shift(); if (!j) return null; j.state = 'out'; return j.name; }
export function deliver(name: JobName, value: unknown, error?: string): void {
  const j = jobs.get(name);
  if (!j) return;
  if (j.state === 'out') {
    if (error) { console.warn(`farm: ${name} failed in the worker, made on the main thread`, error); j.state = 'taken'; } else { j.state = 'in'; j.value = value; }
  }
  j.settle();
}
/** The workers cannot run here at all: everybody builds for themselves. */
export function strike(): void {
  hire = null; queue = [];
  for (const j of jobs.values()) if (j.state === 'out' || j.state === 'queued') { j.state = 'taken'; j.settle(); }
}

/** Puts jobs in line, in this order. */
export function plant(names: readonly JobName[]): void {
  if (!hire) return;
  for (const name of names) {
    if (jobs.has(name)) continue;
    let settle!: () => void;
    const done = new Promise<void>((r) => { settle = r; }), j: Job = { name, state: 'queued', done, settle };
    jobs.set(name, j); queue.push(j);
  }
  hire();
}
/** Resolves when all of these have come in (or will not come). */
export const ripe = (names: readonly JobName[]): Promise<unknown> => Promise.all(names.map((n) => jobs.get(n)?.done));
/** Resolves when nothing planted so far is still on its way. */
export const allRipe = (): Promise<unknown> => Promise.all([...jobs.values()].map((j) => j.done));
/** False while a worker still has it in hand: ask again later, or `farmed` makes it here and now. */
export const isRipe = (name: JobName): boolean => { const s = jobs.get(name)?.state; return s !== 'queued' && s !== 'out'; };

/** The result of a job: from the workers if it has come in, made here otherwise. Each result is handed out once. */
export function farmed<T>(name: JobName, make: () => T): T {
  const j = jobs.get(name);
  if (j?.state === 'in') { const v = unpack(j.value) as T; j.state = 'taken'; j.value = undefined; return v; }
  if (j) { j.state = 'taken'; queue = queue.filter((q) => q !== j); j.settle(); }
  return make();
}
/** Hands the result over when it comes, without waiting for it: at once if it is here or nobody else is making it. */
export function farmedLater<T>(name: JobName, make: () => T, use: (v: T) => void): void {
  const j = jobs.get(name);
  if (j && (j.state === 'queued' || j.state === 'out')) void j.done.then(() => use(farmed(name, make)));
  else use(farmed(name, make));
}
