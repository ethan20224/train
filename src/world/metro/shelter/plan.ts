import { PLAYER } from '../../../layout';
import { SHELTER } from '../../../layoutMetro';
import { circleShape, rectShape, type Region, type Shape } from '../../../player/regions';

/** Walkable plan and furniture footprints of the shelter (pure: navigation, tests and the builders read the same numbers). */
const C = PLAYER.wallClearance, R = PLAYER.radius;
const { way: W, gallery: G, quarters: Q, mouth: M } = SHELTER;

export interface Flight { readonly axis: 'x' | 'z'; /** fixed coordinate of the centre line */ readonly across: number; readonly from: number; readonly to: number; readonly yFrom: number; readonly yTo: number }
export interface Landing { readonly x: number; readonly z: number; readonly y: number; /** sides with an opening */ readonly open: ReadonlyArray<'n' | 's' | 'e' | 'w'> }
type Side = Landing['open'][number];
const toward = (a: readonly [number, number], b: readonly [number, number]): Side => (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? (b[0] > a[0] ? 'e' : 'w') : b[1] > a[1] ? 'n' : 's');

export const LANDINGS_OLD: readonly Landing[] = W.nodes.map((n, i): Landing => ({
  x: n[0], z: n[1], y: M[1] - W.drop * i,
  open: [i === 0 ? 's' : toward(n, W.nodes[i - 1]!), i === W.nodes.length - 1 ? 's' : toward(n, W.nodes[i + 1]!)],
}));
export const FLIGHTS_OLD: readonly Flight[] = W.nodes.slice(0, -1).map((a, i): Flight => {
  const b = W.nodes[i + 1]!, axis = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 'x' : 'z', k = axis === 'x' ? 0 : 1, sg = Math.sign(b[k]! - a[k]!);
  return { axis, across: a[1 - k]!, from: a[k]! + sg * W.landing, to: b[k]! - sg * W.landing, yFrom: M[1] - W.drop * i, yTo: M[1] - W.drop * (i + 1) };
});

/** Solid things on the floors: [x0, x1, z0, z1]. */
export interface Foot { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
export const CABINETS: Foot = { x0: 0.2, x1: 7.4, z0: G.zMax - 0.5, z1: G.zMax };
export const CHART_DESK: Foot = { x0: -2.6, x1: -0.9, z0: G.zMax - 0.75, z1: G.zMax };
export const TABLES: readonly Foot[] = [0, 1].map((i) => ({ x0: 23.6, x1: 30.4, z0: 44.75 + i * 2.35, z1: 46.35 + i * 2.35 }));
export const COUNTER: Foot = { x0: 30.9, x1: Q.mess.xMax, z0: Q.mess.zMin, z1: Q.mess.zMin + 2.3 };
/** Cots: hinge line on both long walls, `n` per tier, pitch along x, folded depth and width when down. */
export const COTS = { n: 5, pitch: 2.14, x0: 34.82, tiers: [0.46, 1.52] as readonly number[], width: 0.82, length: 1.96 } as const;
/** Bench down the middle of the sleeping room, and the steel lockers across its end. */
export const REST_BENCH: Foot = { x0: Q.sleeping.xMin + 2.2, x1: Q.sleeping.xMax - 1.6, z0: 48.42, z1: 48.78 };
export const BUNK_LOCKERS: Foot = { x0: Q.sleeping.xMax - 0.42, x1: Q.sleeping.xMax, z0: Q.sleeping.zMin + 1.35, z1: Q.sleeping.zMin + 5.45 };
/** Stools at the slot (x, z). */
export const STOOLS: ReadonlyArray<readonly [number, number]> = [[-2.9, G.zMin + 0.75], [1.6, G.zMin + 0.8]];
/** Filter drums along the plant's east wall; the fan at its south end, facing the way in. */
export const FILTERS: readonly Foot[] = [36.9, 38.9, 40.9].map((z) => ({ x0: Q.plant.xMax - 1.75, x1: Q.plant.xMax, z0: z - 0.75, z1: z + 0.75 }));
export const FAN: Foot = { x0: Q.plant.xMin + 0.35, x1: Q.plant.xMin + 2.45, z0: Q.plant.zMin, z1: Q.plant.zMin + 2.3 };

const hole = (f: Foot): Shape => rectShape(f.x0 - R, f.x1 + R, f.z0 - R, f.z1 + R);
const room = (r: { xMin: number; xMax: number; zMin: number; zMax: number }, holes: readonly Shape[] = []): Region => ({ xMin: r.xMin + C, xMax: r.xMax - C, zMin: r.zMin + C, zMax: r.zMax - C, y: Q.y, holes });

/** Always walkable once reached: the tunnel, the gallery and the rooms (their doors are dynamic regions in control.ts). */
export function shelterRegions(): Region[] {
  const out: Region[] = [];
  const h = W.half - C, L = W.landing - C;
  out.push({ xMin: M[0] - (SHELTER.mouthHalf - C), xMax: M[0] + (SHELTER.mouthHalf - C), zMin: M[2] + 0.4, zMax: M[2] + 1.0 + C + 0.05, y: M[1] });
  out.push({ xMin: M[0] - h, xMax: M[0] + h, zMin: M[2] + 1.0 + C, zMax: W.nodes[0]![1] - L, y: M[1] });
  for (const l of LANDINGS_OLD) out.push({ xMin: l.x - L, xMax: l.x + L, zMin: l.z - L, zMax: l.z + L, y: l.y });
  for (const f of FLIGHTS_OLD) {
    const lo = Math.min(f.from, f.to) - C - 0.05, hi = Math.max(f.from, f.to) + C + 0.05;
    out.push({
      ...(f.axis === 'x' ? { xMin: lo, xMax: hi, zMin: f.across - h, zMax: f.across + h } : { xMin: f.across - h, xMax: f.across + h, zMin: lo, zMax: hi }),
      y: f.yTo, ramp: { axis: f.axis, from: f.from, to: f.to, yFrom: f.yFrom, yTo: f.yTo },
    });
  }
  const d = G.door;
  out.push({ xMin: d.x - 0.25, xMax: d.x + 0.25, zMin: G.zMax - C - 0.05, zMax: W.nodes[W.nodes.length - 1]![1] - L + 0.05, y: G.y });
  out.push({
    xMin: G.xMin + C, xMax: G.boardX - 0.35 - C, zMin: G.zMin + 0.32, zMax: G.zMax - C, y: G.y,
    holes: [rectShape(G.lever.x - G.lever.r - R, G.lever.x + G.lever.r + R, G.zMin, G.lever.z + G.lever.r + 0.12), hole(CABINETS), hole(CHART_DESK), ...STOOLS.map(([x, z]) => circleShape(x, z, 0.17 + R))],
  });
  const wall = (x0: number, x1: number): Region => ({ xMin: x0 - C - 0.05, xMax: x1 + C + 0.05, zMin: Q.archZ - Q.archHalf + C, zMax: Q.archZ + Q.archHalf - C, y: Q.y });
  out.push(
    room(Q.mess, [...TABLES, COUNTER].map(hole)), room(Q.sleeping, [
      // both cot rows keep their floor whether folded or not, so a cot never comes down on anybody
      rectShape(Q.sleeping.xMin, Q.sleeping.xMax, Q.sleeping.zMin, Q.sleeping.zMin + COTS.width + 0.32), rectShape(Q.sleeping.xMin, Q.sleeping.xMax, Q.sleeping.zMax - COTS.width - 0.32, Q.sleeping.zMax),
      hole(REST_BENCH), hole(BUNK_LOCKERS),
    ]),
    room(Q.plant, [...FILTERS, FAN].map(hole)),
    { xMin: Q.lobby.xMin + C, xMax: Q.lobby.xMax - C, zMin: Q.mess.zMax - C - 0.05, zMax: Q.lobby.zMax, y: Q.y },
    wall(Q.mess.xMax, Q.sleeping.xMin),
    { xMin: Q.archX - Q.archHalf + C, xMax: Q.archX + Q.archHalf - C, zMin: Q.plant.zMax - C - 0.05, zMax: Q.mess.zMin + C + 0.05, y: Q.y },
  );
  return out;
}
