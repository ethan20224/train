import type * as THREE from 'three';
import type { ZoneContext, ZoneLive } from '../citadel/zones';

/** What moves in this space: nothing yet. */
export const warm = (): THREE.Object3D[] => [];
export function live(_c: ZoneContext): ZoneLive { return { update: () => undefined, dispose: () => undefined }; }
