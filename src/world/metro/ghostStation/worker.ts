import { ghostGeometry, pack } from './geometry';

/** Builds the station's geometry off the main thread, so the ride down never stalls. */
const parts = ghostGeometry().map(pack);
(self as unknown as { postMessage(m: unknown, transfer: Transferable[]): void }).postMessage(parts, parts.flatMap((p) => Object.values(p.attributes).map((a) => a.array.buffer as ArrayBuffer)));
