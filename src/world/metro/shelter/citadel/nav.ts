import { PLAYER } from '../../../../layout';
import { boundsOf, circleShape, obbShape, rectShape, type Region, type Shape } from '../../../../player/regions';

/** Walkable ground of the citadel's spaces, put together from a few shapes (pure). Every space's plan.ts uses these. */
export const C = PLAYER.wallClearance, R = PLAYER.radius, J = 0.3;
export interface Foot { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
type More = Partial<Pick<Region, 'when' | 'strict' | 'holes'>>;
/** A thing people walk round. */
export const hole = (k: Foot): Shape => rectShape(k.x0 - R, k.x1 + R, k.z0 - R, k.z1 + R);
export const round = (x: number, z: number, r: number): Shape => circleShape(x, z, r + R);
/** Floor of a room, its walls kept off. */
export const floor = (x0: number, x1: number, z0: number, z1: number, y: number, holes: readonly Shape[] = [], more: More = {}): Region => ({ xMin: x0 + C, xMax: x1 - C, zMin: z0 + C, zMax: z1 - C, y, holes, ...more });
export const strip = (xMin: number, xMax: number, zMin: number, zMax: number, y: number, more: More = {}): Region => ({ xMin, xMax, zMin, zMax, y, ...more });
/** Way through a wall `p0`..`p1` thick, walked along `axis`. */
export const doorway = (axis: 'x' | 'z', at: number, w: number, p0: number, p1: number, y: number, more: More = {}): Region => (axis === 'x' ? strip(p0 - C - 0.05, p1 + C + 0.05, at - w / 2 + J, at + w / 2 - J, y, more) : strip(at - w / 2 + J, at + w / 2 - J, p0 - C - 0.05, p1 + C + 0.05, y, more));
/** [axis, across, half width, from, to, y from, y to] as in CITADEL.stairs. */
export type Flight = readonly ['x' | 'z', number, number, number, number, number, number];
export function flight([axis, across, half, from, to, y0, y1]: Flight, more: More = {}): Region {
  const lo = Math.min(from, to) - C - 0.05, hi = Math.max(from, to) + C + 0.05, h = half - C, ramp = { axis, from, to, yFrom: y0, yTo: y1 };
  return axis === 'x' ? { ...strip(lo, hi, across - h, across + h, y1, more), ramp } : { ...strip(across - h, across + h, lo, hi, y1, more), ramp };
}
/** A path of level boxes along points, each a little longer than its own stretch. */
export const path = (pts: ReadonlyArray<readonly [number, number]>, half: number, y: number, more: More = {}): Region[] => pts.slice(0, -1).map((a, i): Region => { const b = pts[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), s = obbShape((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / L, (b[1] - a[1]) / L, L / 2 + 0.35, half); return { ...boundsOf(s), y, obb: s, ...more }; });
