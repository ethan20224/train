import { craneAt } from './plan';

/** Where the crane is in its round. index.ts moves it on; sound.ts listens. It stands still in a drill. */
export const craneState = { clock: 20, x: craneAt(20).x, speed: 0 };
export function stepCrane(dt: number, amber: number): void { craneState.clock += dt * (1 - amber); const c = craneAt(craneState.clock); craneState.x = c.x; craneState.speed = c.v * (1 - amber); }
