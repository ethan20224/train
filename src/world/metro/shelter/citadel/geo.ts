import type { P2 } from '../../../concourse/geo';

/** Small shapes both the builders (in the worker) and what moves at runtime need. */
/** Rounded rectangle, counter-clockwise from the lower right corner. */
export function rounded(x0: number, y0: number, x1: number, y1: number, r: number, seg = 6): P2[] { const p: P2[] = []; for (const [cx, cy, a0] of [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]] as const) for (let i = 0; i <= seg; i++) { const a = a0 + (Math.PI / 2) * (i / seg); p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return p; }
/** Hand of a gauge at `v` (0..1): radians to turn it about +z from pointing right. */
export const handAt = (v: number): number => -Math.PI * (0.8 + 1.4 * v);
