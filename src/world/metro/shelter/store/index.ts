import type * as THREE from 'three';
import type { ZoneContext, ZoneLive } from '../citadel/zones';
import { daylight } from '../daylight/state';
import { dealOut, depthWarm } from './lod';
import { CLOCK_AT, CRANE, S } from './plan';
import { craneState, stepCrane } from './state';

/** What moves in the Long Store: the crane on its round with a pallet swinging a little under it, the clock over the racks, the fire in the stove. */
export const warm = (): THREE.Object3D[] => [depthWarm()];
export function live(c: ZoneContext): ZoneLive {
  const crane = c.piece('store.crane')!.group, load = c.piece('store.load')!.group, hour = c.piece('store.hour')!.group, minute = c.piece('store.minute')!.group, front = c.piece('store.front')!, fire = front.data.lamps.findIndex((l) => l.color[2] < 0.2), deal = dealOut(c.piece('store.racks')!); let t = 0, sway = 0;
  for (const h of [hour, minute]) { h.position.set(CLOCK_AT.x, S.y + CLOCK_AT.y, CLOCK_AT.z); h.rotation.order = 'YXZ'; }
  return {
    update(dt, camera, seen, amber) {
      stepCrane(dt, amber); if (!seen) return; deal(camera); t += dt; crane.position.set(craneState.x, S.y, 0); sway += (craneState.speed * 0.012 - sway) * (1 - Math.exp(-dt / 1.5)); const pivot = CRANE.rail + 1.1, a = sway * Math.sin(t * 1.1) + 0.002 * Math.sin(t * 0.7); load.rotation.z = a; load.position.set(craneState.x - Math.sin(a) * -pivot, S.y + pivot * (1 - Math.cos(a)), CRANE.z);
      const h = daylight.hour; hour.rotation.set(0, -Math.PI / 2, (-h / 12) * Math.PI * 2); minute.rotation.set(0, -Math.PI / 2, -(h % 1) * Math.PI * 2);
      front.rig.set(fire, 0.86 + 0.1 * Math.sin(t * 7.3) + 0.08 * Math.sin(t * 12.7 + 1.3) + 0.05 * Math.sin(t * 23.1));
    },
    dispose() { /* everything here belongs to the pieces */ },
  };
}
