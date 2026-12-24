import { CITADEL as W } from '../../../../layoutMetro';

/**
 * The Great Lock, in numbers (pure: navigation, the doors, the builders and the cameras read the same ones). Two ways in meet on its landing, the Deep
 * Way from above and the Garden Tunnel from below; six doors lead through five stages of washing to the clean concourse. x runs along the hall,
 * low z is clean, high z is dirty. Heights are world.
 */
export const F = W.rooms.landing[5];
export interface Hall { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number; readonly h: number; readonly y: number }
export type HallId = keyof typeof W.rooms;
export const HALLS = Object.fromEntries(Object.entries(W.rooms).map(([id, [x0, x1, z0, z1, h, y]]) => [id, { x0, x1, z0, z1, h, y }])) as unknown as Readonly<Record<HallId, Hall>>;
export const VAULT = W.vault, LINE = W.line, GLASS = W.glass;

// ---- the shape overhead --------------------------------------------------------------------------------------------------------------------
const AXIS = (VAULT.z0 + VAULT.z1) / 2, HALF = (VAULT.z1 - VAULT.z0) / 2, LX = (W.rooms.landing[0] + W.rooms.landing[1]) / 2, LH = (W.rooms.landing[1] - W.rooms.landing[0]) / 2;
const oval = (t: number, n: number): number => (1 - Math.min(1, Math.abs(t)) ** n) ** (1 / n);
/** Height over the floor of the long vault at z, and of the one that crosses it over the landing at x. */
export const vaultY = (z: number): number => VAULT.spring + (VAULT.crown - VAULT.spring) * oval((z - AXIS) / HALF, 2.15);
export const crossY = (x: number): number => VAULT.spring + (VAULT.cross - VAULT.spring) * oval((x - LX) / LH, 2.6);
/** z at which the two meet, for an x over the landing: the groin. */
export function groinZ(x: number): number { const h = crossY(x); let a = AXIS, b: number = VAULT.z1; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (vaultY(m) > h) a = m; else b = m; } return (a + b) / 2; }
/** Clear height at a point of the hall. */
export const ceilingY = (x: number, z: number): number => (z > AXIS && x < W.rooms.landing[1] ? Math.max(vaultY(z), crossY(x)) : vaultY(z));

// ---- doors ---------------------------------------------------------------------------------------------------------------------------------
export type DoorId = (typeof W.lockDoors)[number][0] | 'exit';
export interface LockDoor { readonly id: DoorId; readonly axis: 'x' | 'z'; readonly at: number; readonly w: number; readonly p0: number; readonly p1: number; /** clear height, seconds to open */ readonly h: number; readonly sec: number }
const HOW: Readonly<Record<DoorId, readonly [number, number]>> = { d1: [2.9, 2.6], d2: [2.35, 1.3], d3: [2.2, 1.1], d4: [2.2, 1.1], d5: [2.2, 1.1], d6: [2.2, 2.2], out: [2.3, 1.2], exit: [2.3, 1.8] };
export const DOORS: Readonly<Record<DoorId, LockDoor>> = Object.fromEntries([...W.lockDoors, ['exit', 'z', 27.37, 1.7, 44.4, 45] as const].map(([id, axis, at, w, p0, p1]) => [id, { id, axis, at, w, p0, p1, h: HOW[id][0], sec: HOW[id][1] }])) as unknown as Readonly<Record<DoorId, LockDoor>>;
/** In walking order: door k stands between stage k and stage k + 1. */
export const CHAIN = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'] as const;

// ---- what E works, and where it is: world x, height over the floor, z ------------------------------------------------------------------------
export type JobId = 'boots' | 'suit' | 'bag';
export const STATION = {
  d1: [77.36, 1.2, 47.55], boots: [80.9, 0.75, 47.0], suit: [81.4, 1.45, 52.75], bag: [85.2, 1.2, 52.95], scan: [88.6, 1.2, 51.05], air: [92.4, 1.35, 50.55], water: [96.8, 1.2, 51.5], clothes: [101.6, 1.15, 52.55], d6: [101.45, 1.2, 45.9],
  out: [73.6, 1.25, 45.3], exit: [27.37, 1.25, 44.7],
} as const satisfies Record<string, readonly [number, number, number]>;

// ---- what people walk round ------------------------------------------------------------------------------------------------------------------
export interface Foot { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });
export const FEET = {
  landing: { bench: f(64.2, 64.8, 50.2, 53.6), store: f(64.9, 69.4, 56.5, 57.4), stretcher: f(75.0, 77.1, 45.55, 46.3) },
  dirty: { trough: f(79.5, 82.3, 45.9, 47.9), suits: f(78.5, 83.7, 52.5, 53.2), chute: f(84.55, 85.85, 52.6, 53.2) },
  scan: { post: f(88.3, 88.9, 50.9, 51.4) },
  air: {},
  shower: { bench: f(97.9, 99, 47.2, 47.6) },
  dress: { shelves: f(99.6, 103.6, 52.45, 53.2), lockers: f(105, 105.6, 46.6, 51.4), bench: f(102.5, 103.1, 48.2, 50.9), stool: f(99.6, 100.15, 46.0, 46.9) },
  concourse: { islandW: f(74.4, 78.6, 37.3, 38.5), islandE: f(91.4, 95.6, 37.3, 38.5), welcome: f(103.7, 105.7, 44.2, 45.2) },
  arch: {},
} as const satisfies Partial<Record<HallId, Readonly<Record<string, Foot>>>>;
export type LockRoom = keyof typeof FEET;
/** Two alcoves in the concourse's south wall: middle, width, depth, height. A place to sit with the rock behind you and the whole hall in front. */
export const NOOKS = { x: [71.6, 97], w: 3.2, depth: 1.55, h: 2.3 } as const;

// ---- the garden tunnel ------------------------------------------------------------------------------------------------------------------------
export const T = W.tunnel;
const ease = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
/** Middle line of the tunnel. */
export const tunnelZ = (x: number): number => { const [a, b, c, d] = T.bends; return T.z[0] + (T.z[1] - T.z[0]) * (ease((x - a) / (b - a)) - ease((x - c) / (d - c))); };
/** Points along it, close enough together that no wall is cut. */
export const tunnelPath = (step = 0.42): Array<readonly [number, number]> => { const n = Math.ceil((T.x1 - T.x0) / step); return Array.from({ length: n + 1 }, (_, i) => { const x = T.x0 + ((T.x1 - T.x0) * i) / n; return [x, tunnelZ(x)] as const; }); };
/** The bench half way: middle x, length; it stands in a niche of the outer wall. */
export const REST = { x: 47.25, len: 2.0, depth: 0.55 } as const;
/** Three lights beside every door, on both faces of its wall: red, amber, green from the top. World position of the middle one, and the way it faces (x, z). */
export type Side = 'lo' | 'hi';
export function signalAt(id: DoorId, side: Side): { readonly x: number; readonly y: number; readonly z: number; readonly nx: number; readonly nz: number } {
  const d = DOORS[id], s = side === 'lo' ? -1 : 1, face = side === 'lo' ? d.p0 : d.p1, u = d.at + (id === 'd1' ? (side === 'lo' ? 1.86 : -1.86) : id === 'd2' ? (side === 'lo' ? -1.32 : 1.25) : id === 'exit' ? -1.2 : id === 'out' ? 0.98 : d.w / 2 + 0.26), y = F + (id === 'd1' ? 1.95 : 1.72);
  return d.axis === 'x' ? { x: face, y, z: u, nx: s, nz: 0 } : { x: u, y, z: id === 'd6' && side === 'lo' ? 45.13 : id === 'out' ? face + s * 0.06 : face, nx: 0, nz: s };
}
/** Hands that move: where a gauge stands (middle of its face, world), its radius, the way it faces (turn about y). */
export const HANDS = {
  d1out: [77.4 - 0.115, 1.76, 47.42, 0.1, -Math.PI / 2], d1in: [77.4 - 0.115, 1.76, 47.68, 0.1, -Math.PI / 2], air: [92.4, 1.71, 50.6 - 0.12, 0.21, Math.PI], water: [96.25, 1.45, 51.6 - 0.015, 0.1, Math.PI], d6: [101.45, 1.49, 45.8 + 0.105, 0.1, 0], scan: [88.6, 1.34, 51.28 - 0.035, 0.085, Math.PI],
} as const satisfies Record<string, readonly [number, number, number, number, number]>;
