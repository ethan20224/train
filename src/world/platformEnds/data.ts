import { FLAGSHIP_PLATFORM, ISLANDS, PLATFORM_END, RAIL, TRACKS, platformEdges } from '../../layout';
import { hallVersion } from '../../core/hallVersion';

/**
 * Pure-data placement for the Phase 5A platform-end module, shared by the renderer and the collision list
 * (obstacles.ts). No three.js here so Node scripts can import it.
 */
export interface Barrow {
  readonly x: number;
  readonly z: number;
  /** Rotation about Y (three.js convention); 0 = handles toward +z. */
  readonly yaw: number;
  readonly load: 'tall' | 'sacks' | 'trunk' | 'lonely';
}
export interface Pile {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

/**
 * The sister islands (A, C) keep their z = 380 platform ends (staff ramp, locked gate, signals, mirrors). The Flagship
 * platforms FW / FE run on to z 545 and end in a plain full-width railing with a pair of end lamps (no staff ramp: the
 * sister throats run close alongside there); the F line carries no starter signal or STOP board (network: no signals on F).
 */
export const END_ISLANDS = ISLANDS.filter((i) => i.zMax === PLATFORM_END.endZ);
export const FLAGSHIP_END_ISLANDS = ISLANDS.filter((i) => i.zMax === FLAGSHIP_PLATFORM.zMax);
const SISTER_TRACKS = TRACKS.map((t, i) => ({ t, i })).filter(({ t }) => t.gauge === RAIL.gauge);
const SISTER_EDGES = platformEdges().filter((e) => TRACKS[e.track]!.gauge === RAIL.gauge);
const island = (id: string) => ISLANDS.find((i) => i.id === id)!;
const ax = island('A').centerX;
const cx = island('C').centerX;
const fe = island('FE');

/** Walkways stay >= 2.5 m: barrows hug one lamp row (|dx| ~ 2.3 from the island centre), clear of benches / signs / stairs. */
export const BARROWS: readonly Barrow[] =
  hallVersion === 'grand'
    ? [
        // De-conflicted for Restored Grandeur pavilions, Coffee Cart, Planter Islands, Porter's Booth, Luggage Staging Bay
        { x: ax + 2.6, z: 200, yaw: 0.12, load: 'tall' },
        { x: cx - 2.5, z: 224, yaw: -0.08, load: 'sacks' },
        { x: ax - 2.6, z: 121, yaw: 0.2, load: 'trunk' },
        { x: cx + 2.3, z: 364, yaw: Math.PI - 0.5, load: 'lonely' },
      ]
    : [
        // island A, a little south of the footbridge stair foot
        { x: ax + 2.35, z: 206, yaw: 0.12, load: 'tall' },
        // island C, south of the footbridge stair foot (z ~242): mail waiting for a train that left
        { x: cx - 2.3, z: 234, yaw: -0.08, load: 'sacks' },
        // near the cross platform, island A
        { x: ax - 2.4, z: 130, yaw: 0.2, load: 'trunk' },
        // the lonely one, near the platform end of island C
        { x: cx + 2.2, z: 366, yaw: Math.PI - 0.5, load: 'lonely' },
        // rehomed from the old island B: a porter's barrow of steamer trunks waiting on FE, in its furniture row (sister side)
        { x: fe.xMax - 1.55, z: 208.6, yaw: 0.1, load: 'trunk' },
      ];

/** Luggage left on the ground with no barrow. */
export const PILES: readonly Pile[] = hallVersion === 'grand' ? [{ x: ax - 2.6, z: 294, yaw: 0.4 }] : [{ x: ax - 2.4, z: 298, yaw: 0.4 }];

/** Platform-end lamp standards, one each side of every island centre (sister islands at 380; FW/FE at 545 in classic only). */
export const END_LAMPS: readonly { x: number; z: number }[] = [
  ...END_ISLANDS.flatMap((i) => [
    { x: i.centerX - 3.9, z: 377.4 },
    { x: i.centerX + 3.9, z: 377.4 },
  ]),
  // FW / FE: a pair framing the centre pier of the end railing (Restored Grandeur builds Belvedere lamps instead)
  ...(hallVersion === 'grand'
    ? []
    : FLAGSHIP_END_ISLANDS.flatMap((i) => [
        { x: i.centerX - 0.95, z: i.zMax - 1.3 },
        { x: i.centerX + 0.95, z: i.zMax - 1.3 },
      ])),
];

/** Starter signal per track, on the driver's left (+x when facing +z), clear of the 3.2 m train envelope. */
export const SIGNAL_OFFSET = 2.2;
export const SIGNALS: readonly { x: number; z: number; track: number }[] = SISTER_TRACKS.map(({ t, i }) => ({ x: t.centerX + SIGNAL_OFFSET, z: PLATFORM_END.signalZ, track: i }));

/** Dispatch mirrors: post on the island, near the served edge; `dir` points toward its track (-1 west, +1 east). */
export const MIRRORS: readonly { x: number; z: number; dir: -1 | 1; track: number }[] = SISTER_EDGES.map(({ track, island: isl, side }) => {
  const west = side === 'west';
  return { x: west ? isl.xMin + PLATFORM_END.mirrorEdgeInset : isl.xMax - PLATFORM_END.mirrorEdgeInset, z: PLATFORM_END.mirrorZ, dir: west ? -1 : 1, track };
});

/** STOP boards: on the platform-face side of each track, between the train and the face. */
export const STOP_BOARDS: readonly { x: number; z: number; track: number }[] = SISTER_EDGES.map(({ track, island: isl, side }) => {
  const west = side === 'west';
  return { x: west ? isl.xMin - 0.3 : isl.xMax + 0.3, z: PLATFORM_END.stopBoardZ, track };
});

/** Barrow footprint along its local z axis (handles at +z). */
export const BARROW_CIRCLES: readonly (readonly [number, number])[] = [[-0.45, 0.45], [0.2, 0.45], [0.85, 0.45], [1.4, 0.4]];

export const platformObstacles = (): { x: number; z: number; r: number; level: number }[] => {
  const out: { x: number; z: number; r: number; level: number }[] = [];
  for (const b of BARROWS) {
    const s = Math.sin(b.yaw);
    const c = Math.cos(b.yaw);
    for (const [lz, r] of BARROW_CIRCLES) out.push({ x: b.x + lz * s, z: b.z + lz * c, r, level: 0 });
  }
  for (const p of PILES) {
    const s = Math.sin(p.yaw);
    const c = Math.cos(p.yaw);
    for (const [lx, lz] of [[-0.35, 0], [0.4, 0.1]] as const) out.push({ x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, r: 0.55, level: 0 });
  }
  for (const m of MIRRORS) out.push({ x: m.x, z: m.z, r: 0.2, level: 0 });
  for (const l of END_LAMPS) out.push({ x: l.x, z: l.z, r: 0.25, level: 0 });
  return out;
};
