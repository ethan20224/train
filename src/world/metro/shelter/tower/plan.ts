import { PLAYER } from '../../../../layout';
import { SHELTER, TOWER as W, WINGS } from '../../../../layoutMetro';
import { boundsOf, circleShape, obbShape, rectShape, type Region, type Shape } from '../../../../player/regions';

/** Plan of the dorm tower (pure: navigation, tests and the builders read the same numbers). Heights are world, bays count from north toward +x. */
const C = PLAYER.wallClearance, R = PLAYER.radius;
export const [CX, CZ] = W.axis;
export const STEP = (2 * Math.PI) / W.bays, TAN = Math.tan(STEP / 2);
/** Half the width of a bay at distance `z` in front of its wall. */
export const halfAt = (z: number): number => (W.wall - z) * TAN;
/** Storeys: 0 is the garden, `floors` the top ring. */
export const floorY = (k: number): number => W.gardenY + k * W.floorH;
export const FLOORS: readonly number[] = Array.from({ length: W.floors }, (_, i) => i + 1);
/** Unit vector from the axis to the middle of bay `b`. */
export const bayDir = (b: number): readonly [number, number] => [Math.sin(b * STEP), Math.cos(b * STEP)];
/** Turn of a bay's own frame: origin at the foot of its wall, x along the wall, +z into the shaft. */
export const bayTurn = (b: number): number => Math.PI + b * STEP;
/** World position of (x, z) in the frame of bay `b`. */
export function bayPoint(b: number, x: number, z: number): [number, number] {
  const [px, pz] = bayDir(b), r = W.wall - z;
  return [CX + px * r - pz * x, CZ + pz * r + px * x];
}
/** The bay a floor's bridge (and the lift's door there) points at. */
export const bridgeBay = (k: number): number => (W.bridgeFrom + W.bridgeStep * (W.floors - k)) % W.bays;

export type BayKind = 'shut' | 'ajar' | 'open' | 'commons' | 'arrival' | 'stairs' | 'wash' | 'arcade' | 'siding';
/** Homes whose door stands wide open and can be walked into: two a floor. */
export const openBays = (k: number): readonly [number, number] => { const a = [26, 3, 11, 18, 24, 5, 13, 20, 27, 10, 16][k % 11]!, b = (a + 13 + (k % 3)) % W.bays, ok = (n: number): number => (n === W.stairBay || n === W.washBay || n === W.commonsBay ? n + 1 : n); return [ok(a), ok(b)]; };
export function bayKind(k: number, b: number): BayKind {
  if (b === W.stairBay) return 'stairs';
  if (k === 0) return b === WINGS.siding.bay ? 'siding' : 'arcade'; // the blast doors of the evacuation train (wings/)
  if (b === W.commonsBay) return k === W.floors ? 'arrival' : 'commons';
  if (b === W.washBay) return 'wash';
  if (openBays(k).includes(b)) return 'open';
  return (b * 7 + k * 11) % 5 === 0 ? 'ajar' : 'shut';
}
/** Number of a home on its floor, 1..homes, or 0. */
export function homeNo(b: number): number { let n = 0; for (let i = 0; i <= b; i++) if (i !== W.stairBay && i !== W.washBay && i !== W.commonsBay) n++; return b === W.stairBay || b === W.washBay || b === W.commonsBay ? 0 : n; }
export const CAPACITY = W.floors * W.homes * W.berths;

/** Door and window of a home, in the bay's frame: centre x, width, sill, head. */
export const DOOR = { x: -0.82, w: 0.94, h: 2.08, transom: 2.44 } as const;
export const WINDOW = { x: 0.72, w: 1.24, sill: 0.92, head: 2.3 } as const;
/** Inside an open home: half width, depth range behind the wall, and the clear aisle between the bunks. */
export const HOME = { half: 1.55, z0: -0.24, z1: -0.24 - W.roomDepth, aisle: 0.62, h: 2.62 } as const;
/** Stairs behind the stair bay: distance behind the shaft wall of the landing's edges, the foot of a flight and the back wall. */
export const STAIRS = { wall: 0.4, landing: 1.75, turn: 1.75 + 10 * 0.2895, back: 1.75 + 10 * 0.2895 + 1.25, half: 1.35, gap: 0.09, door: 0.72, steps: 10 } as const;

/** The garden, about the axis (x, z). Pool: a union of circles; trees: x, z, height, radius of the bed; benches: x, z, turn, length. */
export const GARDEN = {
  pool: [[0.6, -7.4, 2.9], [-2.6, -6.6, 1.9], [3.5, -6.0, 1.7]] as ReadonlyArray<readonly [number, number, number]>,
  curb: 0.34,
  /** Paved ways from the plaza to the promenade (azimuth from north toward +x); the second leads from the lift's door. */
  paths: [0.33, 6 * STEP, -1.93, -0.42] as readonly number[],
  trees: [[7.0, -1.6, 6.6, 1.15], [5.2, 6.4, 5.6, 1.0], [-0.4, 8.6, 6.9, 1.2], [-6.2, 6.0, 5.8, 1.0], [-8.0, 0.2, 6.4, 1.15], [-7.2, -6.6, 5.2, 0.95], [8.0, -6.2, 5.4, 0.95]] as ReadonlyArray<readonly [number, number, number, number]>,
  benches: [[0.0, 4.25, 0, 1.9], [4.3, 3.4, 0.9, 1.7], [-4.3, 3.2, -0.95, 1.7], [-4.9, 0.85, -1.4, 1.7], [4.75, -1.35, 1.85, 1.7], [0.5, -11.3, 0, 1.9], [7.2, 8.2, -2.42, 1.7], [-10.0, 4.45, 1.99, 1.7]] as ReadonlyArray<readonly [number, number, number, number]>,
  lamps: { n: 8, r: 11.4, off: 0.25 },
} as const;
export const lampPosts = (): Array<[number, number]> => Array.from({ length: GARDEN.lamps.n }, (_, i) => { const a = ((i + GARDEN.lamps.off) / GARDEN.lamps.n) * 2 * Math.PI; return [GARDEN.lamps.r * Math.sin(a), GARDEN.lamps.r * Math.cos(a)]; });

const obb = (a: readonly [number, number], b: readonly [number, number], half: number, y: number, more: Partial<Region> = {}): Region => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), s = obbShape((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / L, (b[1] - a[1]) / L, L / 2, half);
  return { ...boundsOf(s), y, obb: s, ...more };
};
/** Ring between two radii about the axis. */
const ring = (r0: number, r1: number, y: number, holes: readonly Shape[] = []): Region => { const c = circleShape(CX, CZ, r1); return { ...boundsOf(c), y, circle: c, holes: [circleShape(CX, CZ, r0), ...holes] }; };
const J = 0.3;
/** Room kept free along the galleries' walls: doormats, boots and benches stand there. */
export const GALLERY = { r0: W.rail + C, r1: W.wall - 0.66 } as const;

/** Set by the runtime: the tower exists. Without a view (tests) it always does. */
export const towerState = { built: true };

export function towerRegions(): Region[] {
  const out: Region[] = [], T = W.tunnel, F = SHELTER.quarters.y;
  // the way down: first flight under the street, landing, two flights south, passage
  const A = T.first, p1 = T.pads[0]!, p2 = T.pads[1]!;
  out.push({ xMin: A.x0 - C - 0.05, xMax: W.well.x1 + C + 0.05, zMin: A.z0 + J, zMax: A.z1 - J, y: p1[4], ramp: { axis: 'x', from: W.well.x1, to: A.x0, yFrom: F, yTo: p1[4] } });
  for (const [x, z, hx, hz, y] of T.pads) out.push({ xMin: x - hx + C, xMax: x + hx - C, zMin: z - hz + C - 0.05, zMax: z + hz - C + 0.05, y });
  T.flights.forEach(([z0, z1], i) => out.push({ xMin: CX - T.half + C, xMax: CX + T.half - C, zMin: z1 - C - 0.05, zMax: z0 + C + 0.05, y: i ? W.topY : p2[4], ramp: { axis: 'z', from: z0, to: z1, yFrom: i ? p2[4] : p1[4], yTo: i ? W.topY : p2[4] } }));
  // the passage: the shutter stands at the tower wall, so only the stretch between it and the ring waits for the tower; the stair tunnel runs up to the shutter
  out.push({ xMin: CX - T.half + C, xMax: CX + T.half - C, zMin: CZ + GALLERY.r1 - 0.3, zMax: CZ + W.wall + 0.37, y: W.topY, when: () => towerState.built, strict: true });
  out.push({ xMin: CX - T.half + C, xMax: CX + T.half - C, zMin: CZ + W.wall + 0.27, zMax: T.end + 0.05, y: W.topY });
  for (const k of FLOORS) {
    const y = floorY(k), [bx, bz] = bayDir(bridgeBay(k)), at = (r: number): [number, number] => [CX + bx * r, CZ + bz * r];
    out.push(ring(GALLERY.r0, GALLERY.r1, y), ring(W.lift.tubeR + C, W.lift.ringR - C, y), obb(at(W.lift.tubeR + C), at(GALLERY.r0 + 0.1), W.bridgeHalf - C, y));
    // a door is narrow and people arrive at a slant: two short runs lead in from either side of it
    for (const b of openBays(k)) out.push(...[-0.62, 0.62].map((q) => obb(bayPoint(b, DOOR.x + q, 0.86), bayPoint(b, DOOR.x, 0.02), 0.2, y)), obb(bayPoint(b, DOOR.x, 1.0), bayPoint(b, DOOR.x, HOME.z0 - 0.75), DOOR.w / 2 - 0.15, y), obb(bayPoint(b, DOOR.x, HOME.z0 - 0.62), bayPoint(b, 0.12, HOME.z0 - 0.62), 0.2, y), obb(bayPoint(b, 0.0, HOME.z0 - 0.42), bayPoint(b, 0.0, HOME.z1 + 0.85), HOME.aisle - 0.32, y));
  }
  // the stairs behind bay 7 (straight along x): door, landing, and a dog-leg down to the floor below
  const S = STAIRS, X = CX + W.wall, half = W.floorH / 2, z0 = S.gap + J - 0.04, z1 = S.half - J;
  for (let k = 0; k <= W.floors; k++) {
    const y = floorY(k);
    out.push({ xMin: X - 1.0, xMax: X + S.wall + C + 0.05, zMin: CZ - S.door + J + 0.05, zMax: CZ + S.door - J - 0.05, y }, { xMin: X + S.wall + J, xMax: X + S.landing, zMin: CZ - z1, zMax: CZ + z1, y });
    if (!k) continue;
    out.push(
      { xMin: X + S.landing - 0.1, xMax: X + S.turn + 0.1, zMin: CZ - z1, zMax: CZ - z0, y, ramp: { axis: 'x', from: X + S.landing, to: X + S.turn, yFrom: y, yTo: y - half } },
      { xMin: X + S.turn, xMax: X + S.back - J, zMin: CZ - z1, zMax: CZ + z1, y: y - half },
      { xMin: X + S.landing - 0.1, xMax: X + S.turn + 0.1, zMin: CZ + z0, zMax: CZ + z1, y: y - half, ramp: { axis: 'x', from: X + S.turn, to: X + S.landing, yFrom: y - half, yTo: y - 2 * half } },
    );
  }
  // the garden: all of it but the pool, the beds, the lift and what stands about
  out.push(ring(W.lift.tubeR + C, GALLERY.r1, W.gardenY, [
    ...GARDEN.pool.map(([x, z, r]) => circleShape(CX + x, CZ + z, r + GARDEN.curb + R)), ...GARDEN.trees.map(([x, z, , r]) => circleShape(CX + x, CZ + z, r + R)),
    ...GARDEN.benches.map(([x, z, a, l]) => obbShape(CX + x, CZ + z, Math.cos(a), -Math.sin(a), l / 2 + R, 0.27 + R)), ...lampPosts().map(([x, z]) => circleShape(CX + x, CZ + z, 0.12 + R)),
  ]));
  return out;
}
/** Not floor of the street any more: the stairwell and its parapet. */
export const wellHole = (): Shape => rectShape(W.well.x0 - 0.12 - R, W.well.x1, W.well.z0 - 0.06 - R, W.well.z1 + 1);
/** Where the camera is: on the way down, in the shaft (with its homes and stairs), or neither. */
export function towerPlace(p: { x: number; y: number; z: number }): 'down' | 'tower' | null {
  const T = W.tunnel, F = SHELTER.quarters.y;
  if (p.y < F - 0.5 && p.y > W.topY - 0.5 && p.z > CZ + W.wall + 0.25 && p.z < 44.8 && ((Math.abs(p.x - CX) < T.half + 0.3 && p.z < 44.8) || (p.x > CX && p.x < W.well.x1 + 0.3 && p.z > 42.6))) return 'down';
  return p.y > W.gardenY - 0.5 && p.y < W.topY + W.domeH + 0.6 && Math.hypot(p.x - CX, p.z - CZ) < W.wall + 6.6 ? 'tower' : null;
}
