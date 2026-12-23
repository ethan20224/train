import { PLAYER } from '../../../layout';
import { GHOST_STATION as G, OCULUS, VOID } from '../../../layoutMetro';
import { boundsOf, circleShape, obbShape, rectShape, type Region, type Shape } from '../../../player/regions';

/** Plan of the Ghost Station: passage line, furniture footprints and walkable regions. Pure (no three.js); the visuals read the same numbers. */

const C = PLAYER.wallClearance;
const D = G.door, P = G.passage;
export const EAST_X = G.axisX + G.halfSpan;
export const WEST_X = G.axisX - G.halfSpan;

/** Unit vector from the void axis through the door, and the horizontal tangent toward the leaf's pocket (south). */
export const DOOR_DIR = { x: Math.cos(D.azimuth), z: Math.sin(D.azimuth) } as const;
export const DOOR_SLIDE_DIR = { x: DOOR_DIR.z, z: -DOOR_DIR.x } as const;
export const doorPoint = (r: number): [number, number] => [OCULUS.cx + r * DOOR_DIR.x, OCULUS.cz + r * DOOR_DIR.z];
/** Centre of the opening in the wall face. */
export const DOOR_AT = doorPoint(VOID.rWide);

/** Centre line of the passage from the door chamber to just inside the platform's east wall. */
export const PASSAGE_LINE: ReadonlyArray<readonly [number, number]> = [doorPoint(P.rIn), doorPoint(P.rBend), P.bend, [EAST_X, P.bend[1]]];

export interface Footprint { readonly id: string; readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
const E = EAST_X - 0.04;
const wall = (id: string, depth: number, z0: number, z1: number): Footprint => ({ id, x0: E - depth, x1: E, z0, z1 });
export const BUNK = { length: 1.95, depth: 0.74, height: 1.98, groups: [104.3, 114.7] as readonly number[], perGroup: 4 } as const;
/** Everything solid on the platform. */
export const FURNITURE: readonly Footprint[] = [
  wall('desk', 0.75, 99.3, 100.8),
  { id: 'chair', x0: 11.76, x1: 12.26, z0: 99.86, z1: 100.36 },
  ...BUNK.groups.map((z, i) => wall(`bunks${i}`, BUNK.depth, z, z + BUNK.perGroup * BUNK.length)),
  { id: 'table', x0: 11.45, x1: 12.15, z0: 126.2, z1: 129.4 },
  { id: 'form0', x0: 10.98, x1: 11.26, z0: 126.4, z1: 129.2 },
  { id: 'form1', x0: 12.36, x1: 12.64, z0: 126.4, z1: 129.2 },
  wall('counter', 0.7, 131.0, 133.6),
  wall('bench0', 0.55, 136.0, 138.6),
  wall('bench1', 0.55, 141.2, 143.8),
  wall('stretchers', 0.55, 146.4, 148.6),
  wall('crates', 1.25, 150.2, 152.0),
  ...G.posts.map(([x, z], i): Footprint => ({ id: `post${i}`, x0: x - 0.12, x1: x + 0.12, z0: z - 0.12, z1: z + 0.12 })),
  { id: 'sandbags', x0: 11.3, x1: E, z0: 153.7, z1: G.zMax },
];

/** Car interior: walkable aisle, and what stands on its floor. */
export const CAR_IN = { xMin: G.car.xMin + 0.13, xMax: G.car.xMax - 0.13, zMin: G.car.zMin + 0.14, zMax: G.car.zMax - 0.14, bench: 0.46, cot: 0.62 } as const;

const obb = (a: readonly [number, number], b: readonly [number, number], half: number, ext = 0): Region => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const s = obbShape((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / L, (b[1] - a[1]) / L, L / 2 + ext, half);
  return { ...boundsOf(s), y: G.y, obb: s };
};
const disc = (c: readonly [number, number], r: number): Region => { const s = circleShape(c[0], c[1], r); return { ...boundsOf(s), y: G.y, circle: s }; };
/** Player half-width of the passage and of the doorway. */
const PASS_HALF = P.half - C;
export const DOORWAY_HALF = VOID.rWide * D.halfAngle - 0.31; // tighter than a wall: the jambs are passed, not leaned on

/** Walkable the moment the door lets anyone through. The tunnel mouth has no region. */
export function ghostStationRegions(): Region[] {
  const holes: Shape[] = FURNITURE.map((f) => rectShape(f.x0 - PLAYER.radius, f.x1 + PLAYER.radius, f.z0 - PLAYER.radius, f.z1 + PLAYER.radius));
  const apron = circleShape(OCULUS.cx, OCULUS.cz, 19.25); // clear of the string course at the foot of the wall
  const car = G.car;
  return [
    // landing L1 from its old east screen to the wall
    { xMin: 16.55, xMax: 19.2, zMin: 79.8 + C, zMax: 83.8 - C, y: G.y, circle: apron },
    obb(doorPoint(20.5), doorPoint(P.rBend), PASS_HALF), // the door chamber opens out at once, so nobody catches on a jamb from inside
    disc(doorPoint(P.rBend), PASS_HALF),
    obb(doorPoint(P.rBend), P.bend, PASS_HALF),
    disc(P.bend, PASS_HALF),
    { xMin: EAST_X - C - 0.2, xMax: P.bend[0], zMin: P.bend[1] - PASS_HALF, zMax: P.bend[1] + PASS_HALF, y: G.y },
    { xMin: G.edgeX + PLAYER.platformEdgeInset, xMax: EAST_X - C, zMin: G.zMin + C, zMax: G.zMax - C, y: G.y, holes },
    // the wooden car: its two doorways and the aisle between the west bench and the cots
    ...car.doorZ.map((z): Region => ({ xMin: car.xMax - 0.9, xMax: G.edgeX + PLAYER.platformEdgeInset + 0.02, zMin: z - (car.doorHalf - C), zMax: z + (car.doorHalf - C), y: G.y })),
    { xMin: CAR_IN.xMin + CAR_IN.bench + 0.36, xMax: CAR_IN.xMax - CAR_IN.cot - 0.36, zMin: car.doorZ[0]! - 0.35, zMax: car.doorZ[1]! + 0.35, y: G.y },
    ...car.doorZ.map((z): Region => ({ xMin: CAR_IN.xMin + CAR_IN.bench + 0.36, xMax: car.xMax - 0.6, zMin: z - 0.3, zMax: z + 0.3, y: G.y })),
  ];
}

/** The doorway in the wall: walkable only while `open()`. Strict, so nobody on the landing keeps a shut door walkable. */
export function doorwayRegion(open: () => boolean): Region {
  return { ...obb(doorPoint(19.0), doorPoint(20.8), DOORWAY_HALF), when: open, strict: true };
}
