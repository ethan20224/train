import type * as THREE from 'three';
import { PLAYER } from '../../../layout';
import type { Region } from '../../../player/regions';
import { IX, type ShellContext } from '../section';
import { bar, bottleWall, pendants } from './lounge/bar';
import { domeDeck, domeFurniture, ribs } from './lounge/dome';
import { piano, pianoKeys } from './lounge/piano';
import { DOWN_RUN, LOUNGE as L, S, UP_RUN, domeFrontZ } from './lounge/plan';
import { featureWall, halo, snugWall, stairs, sunkenPit, voidFascia } from './lounge/room';
import { SERPENT, drapes, pitSeating, terrace } from './lounge/seating';
import { floorLamp } from './lounge/seating';

/**
 * The Night Lounge and the Dome (Phase 4, spec §6.3 / §6.7). lounge/plan.ts holds the layout; this file puts the room
 * together and lays its walkable regions (train-local, joined to the Promenade by the Deck-2 landing).
 */
const C = PLAYER.wallClearance;
/** Closer than a wall: beside low furniture you stand a body's radius off. */
const N = 0.32;
const F = IX.floor;

export { LOUNGE, loungePlan } from './lounge/plan';

/** Build the room into the section's parts; `extra`: meshes made outside them (the piano's moving keys). */
export function buildNightLounge(ctx: ShellContext, xEdge: number): { regions: Region[]; extra: THREE.Mesh[] } {
  sunkenPit(ctx);
  featureWall(ctx);
  voidFascia(ctx, xEdge);
  stairs(ctx);
  snugWall(ctx);
  piano(ctx);
  pitSeating(ctx);
  bar(ctx);
  bottleWall(ctx);
  pendants(ctx);
  terrace(ctx);
  for (const z of SERPENT.centres) halo(ctx, SERPENT.cx, z, 0.72);
  halo(ctx, -1.5, 332.3, 0.72);
  halo(ctx, -1.2, 327.0, 0.5);
  drapes(ctx, -1, [[318.35, 318.85], [321.1, 321.74], [324.0, 324.55], [327.3, 327.9], [330.6, 331.2], [333.6, 334.05]], F[0] + 0.48, IX.ceil[0] - 0.16, [317.9, 334.1]);
  drapes(ctx, 1, [[325.1, 325.55], [327.65, 328.1]], F[0] + 0.48, IX.ceil[0] - 0.16, [325.0, 328.12]);
  floorLamp(ctx, 2.35, F[1], 327.85, 1.5);
  domeDeck(ctx);
  ribs(ctx);
  domeFurniture(ctx);
  return { regions: loungeRegions(), extra: pianoKeys(ctx) };
}

export function loungeRegions(): Region[] {
  const out: Region[] = [];
  const sx0 = S.x0 + C, sx1 = S.x1 - C;
  // ---- Deck 2: the landing beside the void, the head of the stair down
  out.push({ xMin: -0.45 - C - 0.01, xMax: 2.8 - C, zMin: L.void.z1 + 0.1 + C, zMax: S.foot - C, y: F[1], holes: [{ kind: 'circle', cx: 2.35, cz: 327.85, r: 0.14 + N }] });
  out.push({ xMin: -0.45 - C - 0.01, xMax: sx1, zMin: S.foot + UP_RUN + C, zMax: L.landingEnd - C, y: F[1] });
  // ---- the two flights
  out.push({ xMin: sx0, xMax: sx1, zMin: S.foot - C - 0.05, zMax: L.landingEnd - C, y: F[0], ramp: { axis: 'z', from: S.foot, to: S.foot + DOWN_RUN, yFrom: F[0], yTo: F[1] } });
  out.push({ xMin: sx0, xMax: sx1, zMin: S.foot - C - 0.05, zMax: S.foot + UP_RUN + C + 0.05, y: F[1], ramp: { axis: 'z', from: S.foot, to: S.foot + UP_RUN, yFrom: F[1], yTo: L.dome.y } });
  // ---- Deck 1: the terrace at the stair foot and the snug beside the flight
  const newel = S.foot - 0.31;
  const zTop = L.steps.z0 + (L.steps.n - 1) * L.steps.going;
  out.push({
    xMin: -2.8 + C, xMax: 2.8 - C, zMin: zTop + 0.05, zMax: S.foot - C, y: F[0],
    holes: [
      { kind: 'rect', xMin: 1.78 - N, xMax: 3, zMin: 326.0 - N, zMax: 329 }, // chairs and table by the east window
      { kind: 'rect', xMin: S.x0 - L.parapet - C, xMax: sx0 - 0.01, zMin: newel - C, zMax: 329 },
    ],
  });
  out.push({
    xMin: -2.8 + C, xMax: S.x0 - L.parapet - 0.02 - C, zMin: S.foot - C - 0.05, zMax: L.snugEnd - 0.74 - N, y: F[0],
    holes: [
      { kind: 'rect', xMin: -3, xMax: -2.7 + 0.64 + N, zMin: 329.35 - 0.16 - N, zMax: 335 }, // floor lamp, banquette
      { kind: 'circle', cx: -1.52, cz: 332.55, r: 0.4 + N },
      { kind: 'circle', cx: -0.64, cz: 331.55, r: 0.4 + N },
    ],
  });
  // ---- three steps down into the pit, the aisle between the banquette and the stools
  const ramp = { axis: 'z', from: L.steps.z0 + 0.05, to: zTop + 0.15, yFrom: L.pitY, yTo: F[0] } as const;
  out.push({ xMin: -2.8 + C, xMax: 2.8 - C, zMin: L.bar.zc + L.bar.halfZ + L.bar.halfW + 0.08 + N, zMax: zTop + 0.6, y: L.pitY, ramp });
  const ax0 = SERPENT.xNose + 0.64 + N, ax1 = -0.2;
  out.push({ xMin: ax0, xMax: ax1, zMin: 324.3, zMax: zTop + 0.6, y: L.pitY, ramp });
  out.push({ xMin: ax0, xMax: ax1, zMin: L.stageEdge + L.bow + 0.04 + N, zMax: L.steps.z0 + 0.05, y: L.pitY });
  // ---- the Dome: forward overlook, the walk beside the stair well, the floor before the banquette
  const D = L.dome;
  const w = D.deckHalf - 0.03 - N;
  const zf = domeFrontZ(w) + 0.12 + C;
  out.push({ xMin: -w, xMax: w, zMin: zf, zMax: D.hole.z0 - 0.095 - C, y: D.y, holes: [{ kind: 'circle', cx: 0.98, cz: D.hole.z0 - 0.78, r: 0.3 + N }] });
  out.push({ xMin: -w, xMax: D.hole.x0 - 0.095 - C, zMin: zf, zMax: D.seatStart - N, y: D.y });
  out.push({ xMin: -0.66, xMax: 0.66, zMin: S.foot + UP_RUN + 0.25, zMax: 335.5 - 0.36 - N, y: D.y });
  return out;
}
