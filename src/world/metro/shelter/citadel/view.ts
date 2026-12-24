import { PLAYER } from '../../../../layout';

/** A fixed camera of the citadel: where it stands, what it looks at (world), how wide, and what it is there to show. */
export interface View { readonly position: [number, number, number]; readonly target: [number, number, number]; readonly fov: number; readonly intent: string }
export const EYE = PLAYER.eyeHeight;
export const view = (position: [number, number, number], target: [number, number, number], fov: number, intent: string): View => ({ position, target, fov, intent });
