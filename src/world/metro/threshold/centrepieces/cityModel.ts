// Plan of the city model (no three.js): where its two halves stand, the three metro lines under it and where a live train is on them.
import { OCULUS, THRESHOLD, THRESHOLD_CENTREPIECES } from '../../../../layoutMetro';
import { trackMapSpan } from '../../../../metro/mapLayout';
import { METRO_NETWORK } from '../../../../metro/network';
import type { LineId } from '../../../../metro/tracks';

const C = THRESHOLD_CENTREPIECES.city;
export type Side = 'west' | 'east';
export const SIDES: readonly Side[] = ['west', 'east'];
export const CITY_RM = (C.rIn + C.rOut) / 2;
/** Size of one half in plan: along the arc (at its middle) and across it. */
export const HALF_LEN = (C.bearing1 - C.bearing0) * CITY_RM, HALF_DEPTH = C.rOut - C.rIn;
/**
 * City coordinates: `a` runs along the arc from the half's west end, `b` across it from the inner edge (north, toward the sky hole) to the
 * outer edge. Both halves are one city: `u` = 0 at the west end of the west half, 0.5 at the gap, 1 at the east end of the east half.
 */
export function toWorld(side: Side, a: number, b: number, h: number): [number, number, number] {
  const t = a / CITY_RM, ang = side === 'west' ? -C.bearing1 + t : C.bearing0 + t, r = C.rIn + b;
  return [OCULUS.cx + r * Math.sin(ang), THRESHOLD.y + h, OCULUS.cz - r * Math.cos(ang)];
}
export const splitU = (u: number): { side: Side; a: number } => (u < 0.5 ? { side: 'west', a: u * 2 * HALF_LEN } : { side: 'east', a: (u - 0.5) * 2 * HALF_LEN });

/** The interchange under the Grand Hall. */
export const HUB = { u: 0.6, b: 0.88 } as const;
/** Height of each line's rod above the floor: the shallow Meridian, the Vesper, the deep Halcyon. */
export const LINE_H: Record<LineId, number> = { meridian: 0.755, vesper: 0.615, halcyon: 0.475 };
/** Control points (u, b) from the west terminus to the hub and on to the east terminus. */
const LINE_PTS: Record<LineId, readonly [ReadonlyArray<readonly [number, number]>, ReadonlyArray<readonly [number, number]>]> = {
  meridian: [[[0.008, 2.3], [0.09, 2.24], [0.19, 1.72], [0.3, 1.62], [0.42, 1.98], [0.52, 1.5], [HUB.u, HUB.b]], [[HUB.u, HUB.b], [0.67, 0.5], [0.78, 0.46], [0.88, 0.78], [0.992, 0.62]]],
  vesper: [[[0.008, 1.36], [0.12, 1.28], [0.24, 1.0], [0.36, 1.12], [0.48, 0.86], [HUB.u, HUB.b]], [[HUB.u, HUB.b], [0.7, 1.12], [0.8, 1.5], [0.9, 1.42], [0.992, 1.5]]],
  halcyon: [[[0.008, 0.48], [0.1, 0.56], [0.2, 0.36], [0.33, 0.44], [0.44, 0.4], [0.53, 0.58], [HUB.u, HUB.b]], [[HUB.u, HUB.b], [0.65, 1.44], [0.74, 2.14], [0.86, 2.3], [0.992, 2.22]]],
};

interface Curve { pts: Array<[number, number]>; cum: number[]; len: number }
const metric = (p: readonly [number, number], q: readonly [number, number]): number => Math.hypot((p[0] - q[0]) * 2 * HALF_LEN, p[1] - q[1]);
/** Catmull-Rom through all control points of a line, cut at the hub, each part measured in metres. */
const CURVES: Record<LineId, [Curve, Curve]> = (() => {
  const make = (line: LineId): [Curve, Curve] => {
    const [w, e] = LINE_PTS[line], all = [...w, ...e.slice(1)], hub = w.length - 1;
    const cr = (i: number, t: number): [number, number] => {
      const p = [i - 1, i, i + 1, i + 2].map((k) => all[Math.min(all.length - 1, Math.max(0, k))]!), f = (k: 0 | 1): number => {
        const [p0, p1, p2, p3] = p.map((q) => q[k]) as [number, number, number, number];
        return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      };
      return [f(0), f(1)];
    };
    const run = (i0: number, i1: number): Curve => {
      const pts: Array<[number, number]> = [];
      for (let i = i0; i < i1; i++) for (let k = 0; k < 24; k++) pts.push(cr(i, k / 24));
      pts.push([...all[i1]!]);
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + metric(pts[i - 1]!, pts[i]!));
      return { pts, cum, len: cum[cum.length - 1]! };
    };
    return [run(0, hub), run(hub, all.length - 1)];
  };
  return { meridian: make('meridian'), vesper: make('vesper'), halcyon: make('halcyon') };
})();

export interface LinePoint { readonly u: number; readonly b: number; readonly side: Side; readonly a: number; /** Unit direction of increasing t, in metres (along the arc, across it). */ readonly da: number; readonly db: number }
/** Point on a line at `t` (0 west terminus, 0.5 the hub, 1 east terminus). */
export function lineAt(line: LineId, t: number): LinePoint {
  const c = Math.min(1, Math.max(0, t)), k = c < 0.5 ? 0 : 1, curve = CURVES[line][k];
  const d = (k === 0 ? c * 2 : (c - 0.5) * 2) * curve.len;
  let i = 1;
  while (i < curve.cum.length - 1 && curve.cum[i]! < d) i++;
  const p = curve.pts[i - 1]!, q = curve.pts[i]!, seg = curve.cum[i]! - curve.cum[i - 1]! || 1, f = (d - curve.cum[i - 1]!) / seg;
  const u = p[0] + (q[0] - p[0]) * f, b = p[1] + (q[1] - p[1]) * f, s = splitU(u);
  return { u, b, side: s.side, a: s.a, da: ((q[0] - p[0]) * 2 * HALF_LEN) / seg, db: (q[1] - p[1]) / seg };
}
/** Station positions along a line, spaced as on the live map wall (src/metro/mapLayout.ts). */
export function stationT(line: LineId, i: number): number {
  const n = METRO_NETWORK[line].stations.length, mid = METRO_NETWORK[line].interchangeIndex;
  if (i === mid) return 0.5;
  const k = i < mid ? (mid - i) / mid : (i - mid) / (n - 1 - mid);
  return 0.5 + Math.sign(i - mid) * (0.14 + 0.36 * ((k - 0.25) / 0.75));
}
/** Position of a live train along its line: the map wall's rule (track 0 runs with t, track 1 against it). */
export function trainT(line: LineId, track: 0 | 1, s: number): number {
  return 0.5 + (track === 0 ? 0.5 : -0.5) * Math.max(-1, Math.min(1, s / trackMapSpan(line, track)));
}
