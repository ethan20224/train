import type { Region } from '../../../../player/regions';
import { flight, floor, hole, type Flight, type Foot } from '../citadel/nav';
import { HALLS } from '../greatLock/plan';

/**
 * The Life Plant (pure): one white arched hall on an east-west line. In by the generator hall's door in the north-east corner; the turbine stands on the
 * middle line, the algae fill the west end behind it; along the south wall a nook, the cells, the scrubber towers and the board; along the north wall the
 * well, its heat exchangers and the control room, raised, up a short stair straight ahead of the door.
 */
export const L = HALLS.life;
const f = (x0: number, x1: number, z0: number, z1: number): Foot => ({ x0, x1, z0, z1 });
/** The middle line of hall, turbine and algae; and the control room's floor over the hall's. */
export const MID = (L.z0 + L.z1) / 2, UP = 1.2;
/** What stands on the floor. The rock under x > 8 is the dorm tower's dome: no pits there. The wellhead stands clear of it. */
export const MACHINES = {
  turbine: f(-1.8, 9.8, -1.05, 4.1), algae: f(-12.7, -9.7, -4.75, 9.75), well: f(-7.9, -4.5, 9.1, 13), exchangers: f(-3.3, 1.7, 10.1, 13), cells: f(-3.2, 5.6, -8, -5.2), towers: f(6.0, 15.1, -8, -4.95),
  spare: f(12.55, 13.95, 1.6, 3.4), board: f(17.0, 20.75, -8, -7.35), bench: f(-6.75, -6.2, 1.1, 3.9), control: f(2.1, 14, 9.4, 13), stair: f(14, 15.9, 9.75, 13),
} as const satisfies Record<string, Foot>;
/** The nook in the south wall (its outside), and what fills it. */
export const NOOK = { ...f(-8.45, -4.8, -7.62, -5.75), h: 2.32, wall: 0.16, seat: 0.78 } as const;
const nook: readonly Foot[] = [f(NOOK.x0, NOOK.x0 + NOOK.wall, L.z0, NOOK.z1), f(NOOK.x1 - NOOK.wall, NOOK.x1, L.z0, NOOK.z1), f(NOOK.x0, NOOK.x1, L.z0, NOOK.z0 + NOOK.seat)];
/** Control room: the stair up to it, the desk at its window, the switchboard along its back wall. */
export const STAIR: Flight = ['x', 10.6, 0.8, 16.4, 14, L.y, L.y + UP], ROOM = MACHINES.control;
export const INSIDE = { desk: f(4.4, 11.6, 9.4, 10.5), board: f(2.1, 13.2, 12.45, 13) } as const satisfies Record<string, Foot>;
export const lifeRegions = (): Region[] => [
  floor(L.x0, L.x1, L.z0, L.z1, L.y, [...Object.values(MACHINES), ...nook].map(hole)), flight(STAIR), floor(ROOM.x0, ROOM.x1, ROOM.z0, ROOM.z1, L.y + UP, Object.values(INSIDE).map(hole)),
];
export const lifePlace = (p: { x: number; y: number; z: number }): boolean => p.x > L.x0 - 0.3 && p.x < L.x1 + 0.3 && p.z > L.z0 - 0.3 && p.z < L.z1 + 0.3 && p.y > L.y - 0.5 && p.y < L.y + L.h + 0.3;
