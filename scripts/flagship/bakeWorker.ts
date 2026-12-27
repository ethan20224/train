// Worker thread of scripts/flagship/bakeCli.ts: runs light-transport jobs over shared arrays, chunk by chunk.
import { parentPort, workerData } from 'node:worker_threads';
import { Transport, type TransportScene, type Quality } from '../../src/flagship/bake/bakeLight';

export type Job =
  | { kind: 'direct'; n: number }
  | { kind: 'learn'; n: number }
  | { kind: 'bounce'; n: number; pass: number }
  | { kind: 'final'; n: number; pts: Float32Array; out: Float32Array; q: Quality; sphere: boolean }
  | { kind: 'probe'; n: number; p: [number, number, number]; w: number; h: number; spp: number; out: Float32Array };

const { scene, counter } = workerData as { scene: TransportScene; counter: Int32Array };
const t = new Transport(scene);
parentPort!.on('message', (job: Job) => {
  const step = job.kind === 'probe' ? 2 : job.kind === 'learn' ? 32 : 256;
  for (;;) {
    const a = Atomics.add(counter, 0, step);
    if (a >= job.n) break;
    const b = Math.min(job.n, a + step);
    if (job.kind === 'learn') t.learn(a, b);
    else if (job.kind === 'direct') t.cacheDirect(a, b);
    else if (job.kind === 'bounce') t.cacheBounce(a, b, job.pass);
    else if (job.kind === 'final') t.finalPoints(job.pts, job.out, a, b, job.q, job.sphere);
    else t.probeRows(job.p[0], job.p[1], job.p[2], job.w, job.h, a, b, job.spp, job.out);
  }
  parentPort!.postMessage('done');
});
