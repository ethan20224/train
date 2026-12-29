import { FLAGSHIP, FLAGSHIP_DOORS, FOOTBRIDGE, ISLANDS, PLATFORM_END, PLATFORM_SAFETY, PLAYER, SHED, TRACKS, type IslandPlatform } from '../../layout';
import { hallVersion } from '../../core/hallVersion';
import { grandKeepClear, grandPlatformObstacles } from './grandPlatforms/grandData';

/**
 * Pure-data placement of platform furniture, shared by the renderer (furniture.ts) and
 * the collision list (obstacles.ts). No three.js here so Node scripts can import it.
 */
export interface Placed {
  readonly x: number;
  readonly z: number;
}
export interface PlacedSign extends Placed {
  /** Public platform number, or 'flagship' for the engraved FLAGSHIP panel on FW / FE. */
  readonly number: 1 | 2 | 3 | 4 | 'flagship';
}
export interface PlacedBench extends Placed {
  /** +1: faces +x (toward the east track); -1: faces -x. */
  readonly facing: 1 | -1;
}

/** Lateral offset of furniture rows from an island centre line (centre 2.5 m stays clear). */
export const LAMP_OFFSET = 3.3;
export const SIGN_OFFSET = 3.5;
export const BENCH_OFFSET = 3.95;
export const LAMP_PITCH = 24;
export const LAMP_Z0 = 120;
export const LAMP_ZN = 360;

export const SIGN_ZS = [114, 190, 270, 348] as const;
export const BENCH_ZS = [150, 270] as const;

/** Furniture rows of the 10 m sister islands (A, C): two rows, the centre 2.5 m clear. */
const FURNISHED = ISLANDS.filter((i) => i.zMax === PLATFORM_END.endZ);

// ---------------------------------------------------------------------------------------------------------------
// Flagship platforms FW / FE (6.9 m wide, z 108..545). One furniture row on the sister-track side, so the Flagship
// side is a broad promenade (~4 m) for boarding and admiring the train. The row keeps clear of the footbridge stair
// (and its side lanes) and of the boarding point at the Atrium portal, where the walkway passes WEST of the centre line.
// ---------------------------------------------------------------------------------------------------------------
export const FLAGSHIP_ISLANDS = ISLANDS.filter((i) => i.id === 'FW' || i.id === 'FE');
/** +1 when the Flagship track F lies toward +x of this platform (FW), -1 for FE. */
export const towardF = (i: IslandPlatform): 1 | -1 => (i.centerX < 0 ? 1 : -1);
/** Furniture row: this far in from the sister-side edge. */
export const FP_ROW_INSET = 1.6;
export const fpRowX = (i: IslandPlatform): number => (towardF(i) > 0 ? i.xMin + FP_ROW_INSET : i.xMax - FP_ROW_INSET);
/** z bands kept free of row furniture: the footbridge stair + piers, the boarding point. */
const ATRIUM = FLAGSHIP_DOORS.find((d) => d.id === 'atrium')!;
export const ATRIUM_Z = FLAGSHIP.noseZ + ATRIUM.offset;
const FP_KEEP_CLEAR: readonly (readonly [number, number])[] = [
  [FOOTBRIDGE.stairBottomZ - 2.5, FOOTBRIDGE.zMax + 4.2],
  [ATRIUM_Z - 9, ATRIUM_Z + 9],
];
const fpFree = (z: number): boolean => FP_KEEP_CLEAR.every(([a, b]) => z < a || z > b);
const FP_LAMP_ZS: readonly number[] = Array.from({ length: 18 }, (_, k) => LAMP_Z0 + k * LAMP_PITCH).filter((z) => z < 540 && fpFree(z));
export const FP_SIGN_ZS = [114, 200, 324, 420, 516] as const;
export const FP_BENCH_ZS = [156, 228, 348, 396, 468] as const;
/** Flagship sign: two posts this far either side of the row centre (the panel spans across the platform). */
export const FP_SIGN_POST = 0.75;

const isGrand = hallVersion === 'grand';
const freeAt = (i: IslandPlatform, z: number): boolean => !isGrand || !grandKeepClear(i.id, z);

export const LAMPS: readonly Placed[] = [
  ...FURNISHED.flatMap((i) => {
    const out: Placed[] = [];
    for (let z = LAMP_Z0; z <= LAMP_ZN + 0.1; z += LAMP_PITCH) {
      if (!freeAt(i, z)) continue;
      out.push({ x: i.centerX - LAMP_OFFSET, z }, { x: i.centerX + LAMP_OFFSET, z });
    }
    return out;
  }),
  ...FLAGSHIP_ISLANDS.flatMap((i) => FP_LAMP_ZS.filter((z) => freeAt(i, z)).map((z) => ({ x: fpRowX(i), z }))),
];

const SISTER_SIGNS: readonly PlacedSign[] = FURNISHED.flatMap((i) => {
  const serving = (side: 'west' | 'east') => TRACKS.find((t) => t.serves.some((s) => s.island === i.id && s.side === side));
  const west = serving('west')?.platformNumber;
  const east = serving('east')?.platformNumber;
  const out: PlacedSign[] = [];
  if (!west || !east) return out;
  for (const z of SIGN_ZS) {
    if (!freeAt(i, z)) continue;
    out.push({ x: i.centerX - SIGN_OFFSET, z, number: west }, { x: i.centerX + SIGN_OFFSET, z, number: east });
  }
  return out;
});
export const SIGNS: readonly PlacedSign[] = [
  ...SISTER_SIGNS,
  ...(isGrand ? [] : FLAGSHIP_ISLANDS.flatMap((i) => FP_SIGN_ZS.map((z) => ({ x: fpRowX(i), z, number: 'flagship' as const })))),
];

export const BENCHES: readonly PlacedBench[] = [
  ...FURNISHED.flatMap((i) =>
    BENCH_ZS.filter((z) => freeAt(i, z)).flatMap((z) => [
      { x: i.centerX - BENCH_OFFSET, z, facing: -1 as const },
      { x: i.centerX + BENCH_OFFSET, z, facing: 1 as const },
    ]),
  ),
  // Flagship platforms: backs to the sister track, facing the train
  ...FLAGSHIP_ISLANDS.flatMap((i) => FP_BENCH_ZS.filter((z) => freeAt(i, z)).map((z) => ({ x: fpRowX(i), z, facing: towardF(i) }))),
];

// ---------------------------------------------------------------------------------------------------------------
// Boarding point at the Atrium portal (spec §8): carpet runner from the walkway edge to the platform edge at the 4.0 m portal
// opening, two rows of brass stanchions with rope flanking it, a walnut concierge lectern at the head of the runner.
// ---------------------------------------------------------------------------------------------------------------
export interface BoardingPoint {
  readonly island: IslandPlatform['id'];
  /** +1: the door lies toward +x (FW). */
  readonly dir: 1 | -1;
  readonly doorZ: number;
  /** Runner x extent: from the walkway's edge to the platform edge at the portal sill. */
  readonly runnerX0: number;
  readonly runnerX1: number;
  readonly runnerHalfW: number;
  /** Stanchion rows (z = doorZ +- rowDz), posts at these x. */
  readonly rowDz: number;
  readonly postXs: readonly number[];
  /** Lectern centre and yaw (front = local -z, toward the south; yawed toward the walkway the guest arrives on). */
  readonly lectern: { readonly x: number; readonly z: number; readonly yaw: number };
}
export const RUNNER_HALF_W = 1.2;
export const STANCHION_ROW_DZ = 1.55;
export const STANCHION_R = 0.17;
/** Clear walkway kept between the sister-side walkable limit and the boarding point's stanchion heads (m). */
const BOARDING_WALKWAY = 2.5;
export const BOARDING_POINTS: readonly BoardingPoint[] = FLAGSHIP_ISLANDS.map((i) => {
  const dir = towardF(i);
  const c = i.centerX;
  const barrierX = dir > 0 ? i.xMax - PLATFORM_SAFETY.barrierInset : i.xMin + PLATFORM_SAFETY.barrierInset;
  // the runner is laid from the walkway's edge right across to the platform edge at the portal sill (over the glowing
  // edge strip and under the platform doors' leaves, which ride 0.12 m up), so it reads as a runner, not a mat
  const edgeX = dir > 0 ? i.xMax : i.xMin;
  const runnerX1 = edgeX - dir * 0.02;
  // the stanchion rows start at the walkway's edge: the walkable sister-side limit plus the clear walkway and a post
  const outer = dir > 0 ? i.xMin + PLAYER.platformEdgeInset : i.xMax - PLAYER.platformEdgeInset;
  const p0 = outer + dir * (BOARDING_WALKWAY + STANCHION_R + 0.06);
  const p1 = barrierX - dir * 0.52;
  const n = Math.max(2, Math.round(Math.abs(p1 - p0) / 1.15) + 1);
  const postXs = Array.from({ length: n }, (_, k) => p0 + ((p1 - p0) * k) / (n - 1));
  return {
    island: i.id,
    dir,
    doorZ: ATRIUM_Z,
    runnerX0: p0 - dir * 0.18,
    runnerX1,
    runnerHalfW: RUNNER_HALF_W,
    rowDz: STANCHION_ROW_DZ,
    postXs,
    // at the head of the runner, just south of the first stanchion, turned toward the walkway: the concierge greets
    // guests arriving from the concourse before they step onto the carpet
    lectern: { x: c + dir * 0.5, z: ATRIUM_Z - STANCHION_ROW_DZ - 0.72, yaw: dir * 0.75 },
  };
});

const boardingObstacles = (): Circle[] => {
  const out: Circle[] = [];
  for (const b of BOARDING_POINTS) {
    for (const s of [-1, 1]) {
      const z = b.doorZ + s * b.rowDz;
      for (const x of b.postXs) out.push({ x, z, r: STANCHION_R });
      // the rope between posts: circles no further apart than their radius
      const x0 = b.postXs[0]!;
      const x1 = b.postXs[b.postXs.length - 1]!;
      const n = Math.ceil(Math.abs(x1 - x0) / 0.12);
      for (let k = 1; k < n; k++) out.push({ x: x0 + ((x1 - x0) * k) / n, z, r: 0.12 });
    }
    out.push({ x: b.lectern.x, z: b.lectern.z, r: 0.42 });
  }
  return out;
};

export const CLOCK_XS = [-10, 10] as const;
export const CLOCK_Z = 104.4;

/** Old straight-track gantries are parked out of sight (z 1500, in the haze): the throat network (src/tracks) owns the real gantry stations. */
export const SIGNAL_GANTRY_ZS = [1500] as const;
export const TRUSS_ZS: readonly number[] = Array.from({ length: Math.round((SHED.zMax - 108) / SHED.trussSpacing) + 1 }, (_, k) => 108 + k * SHED.trussSpacing);

export interface Circle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

export const shedObstacles = (): Circle[] => {
  const out: Circle[] = [];
  for (const l of LAMPS) out.push({ x: l.x, z: l.z, r: 0.25 });
  for (const s of SIGNS) {
    if (s.number === 'flagship') for (const d of [-1, 1]) out.push({ x: s.x + d * FP_SIGN_POST, z: s.z, r: 0.15 });
    else out.push({ x: s.x, z: s.z, r: 0.15 });
  }
  for (const b of BENCHES) for (const dz of [-0.75, -0.25, 0.25, 0.75]) out.push({ x: b.x, z: b.z + dz, r: 0.5 });
  out.push(...boardingObstacles());
  if (isGrand) out.push(...grandPlatformObstacles());
  return out;
};
