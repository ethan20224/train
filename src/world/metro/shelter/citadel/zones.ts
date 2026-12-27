import type * as THREE from 'three';
import type { Lamp, Rig } from '../light';
import type { PackedPiece } from '../rooms';
import type { Citadel } from './kit';
import type { Neighbour, ZoneId } from './plan';

/**
 * The five spaces of the citadel and who builds them. A space is a folder with the same files in each:
 *   plan.ts      its ground (pure)                      views.ts   its fixed cameras (pure)
 *   build.ts     its pieces, built in the worker        index.ts   what moves in it, and stand-ins for the shader warm-up
 *   patterns.ts  its surfaces                           sound.ts   what is heard in it
 */
export interface PieceDef {
  /** Size of the printed sheet (pixels), and the builder. */
  sheet: number; build: (k: Citadel) => void;
  /** A part that moves: lit by the lamps of this piece, built about its own origin, placed by the space's index.ts. */
  host?: string;
  /** Rooms outside the space (or neighbouring citadel zones) from which this piece is seen as well. */
  from?: readonly (ZoneId | Neighbour)[];
  /** Repeated things of fewer triangles than this in all go into the piece's own mesh. */
  bake?: number;
}
export interface ZoneBuild { readonly PIECES: Readonly<Record<string, PieceDef>> }
/** A piece on the card. */
export interface LivePiece { group: THREE.Group; rig: Rig; data: PackedPiece }
export interface ZoneContext { readonly renderer: THREE.WebGLRenderer; readonly env: THREE.Texture; /** Put what is made at runtime in here. */ readonly group: THREE.Group; piece(id: string): LivePiece | undefined }
export interface ZoneLive {
  /** Once per displayed frame while the space stands. `seen`: it is in view. `amber`: 0 normal .. 1 a drill. */
  update(dt: number, camera: THREE.PerspectiveCamera, seen: boolean, amber: number): void;
  dispose(): void;
}
export interface ZoneModule { /** Hidden stand-ins for every program of its own, drawn once at boot. */ warm(): THREE.Object3D[]; live(c: ZoneContext): ZoneLive }
/** Builders are only fetched when a space is about to be built (in the worker, or here where there is none). */
export const BUILDERS: Readonly<Record<ZoneId, () => Promise<ZoneBuild>>> = {
  deepStart: () => import('../deepSec/startBuild'), deepEnd: () => import('../deepSec/endBuild'), tunnel: () => import('../greatLock/tunnel'), lock: () => import('../greatLock/build'), life: () => import('../lifePlant/build'), cave: () => import('../undercroft/build'), store: () => import('../store/build'),
};
export type { Lamp };
