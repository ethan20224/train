// Through the Great Lock on foot, pressing what a person would press: shared by the citadel, shelter, seal and wings tests (Restored only).
import { POOL } from '../../src/world/metro/shelter/greatLock/plan';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { PLAYER } from '../../src/layout';
import { CITADEL, SHELTER } from '../../src/layoutMetro';
import { findTarget } from '../../src/core/interaction';
import { heightAt, resolve } from '../../src/player/navigation';
import { citadelAim } from '../../src/world/metro/shelter/citadel/aim';
import { DOORS, STATION, type DoorId } from '../../src/world/metro/shelter/greatLock/plan';
import { greatLock } from '../../src/world/metro/shelter/greatLock/state';

export const F = SHELTER.quarters.y, G = CITADEL.tunnel.y, BAL = CITADEL.deepWay.balcony[4], MID = CITADEL.deepWay.mid[4];
export type Stop = readonly [number, number, number];
export type Tick = (secs: number, feet: Vector3) => void;
export const walk = (from: Vector3, to: readonly [number, number], step = 0.08): Vector3 => {
  let p = from.clone();
  for (let i = 0; i < 9000; i++) { const d = new Vector3(to[0] - p.x, 0, to[1] - p.z), len = d.length(); if (len < 1e-3) break; const r = resolve(p, p.clone().addScaledVector(d, Math.min(step, len) / len)); if (Math.hypot(r.x - p.x, r.z - p.z) < 1e-7) break; p = r; }
  return p;
};
export const at = (x: number, z: number, y: number): Vector3 => { const h = heightAt(x, z, y); assert.ok(h !== null, `(${x}, ${z}) at ${y.toFixed(2)} is not walkable`); return new Vector3(x, h, z); };
export const go = (p: Vector3, [x, z, y]: Stop, m: string): Vector3 => { const r = walk(p, [x, z]); assert.ok(Math.hypot(r.x - x, r.z - z) < 0.06 && Math.abs(r.y - y) < 0.08, `${m}: wanted (${x.toFixed(2)}, ${(y - F).toFixed(2)}, ${z.toFixed(2)}), ended at (${r.x.toFixed(2)}, ${(r.y - F).toFixed(2)}, ${r.z.toFixed(2)})`); return r; };
export const route = (p: Vector3, stops: readonly Stop[], m: string): Vector3 => { for (const s of stops) p = go(p, s, m); return p; };
export const eyeOf = (p: Vector3): Vector3 => p.clone().setY(p.y + PLAYER.eyeHeight);
export const aimed = (p: Vector3, x: number, y: number, z: number): ReturnType<typeof findTarget> => findTarget(p, eyeOf(p), new Vector3(x, y, z).sub(eyeOf(p)).normalize(), true);
/** Looks at a control and presses E. */
export const press = (p: Vector3, id: keyof typeof STATION | DoorId): boolean => {
  const s = id === 'd1' && p.x > 77.7 ? undefined : (STATION as Partial<Record<string, readonly number[]>>)[id], d = DOORS[id as DoorId], [x, h, z] = s ?? (d.axis === 'x' ? [(d.p0 + d.p1) / 2, 1.3, d.at] : [d.at, 1.3, (d.p0 + d.p1) / 2]), t = aimed(p, x!, F + h!, z!);
  assert.deepEqual(t, { kind: 'citadel', id: `lock:${id}` }, `${id} is not what E would work at (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`); return citadelAim.press(`lock:${id}`, p);
};
export const until = (tick: Tick, p: Vector3, ok: () => boolean, m: string, secs = 20): void => { for (let i = 0; i < secs * 10; i++) { if (ok()) return; tick(0.1, p); } throw new Error(`never: ${m}`); };
export const opens = (tick: Tick, p: Vector3, id: DoorId): void => until(tick, p, () => greatLock.doors[id].passable, `${id} opens`);

/** Presses what starts a job or a wash, unless it has started by itself (it does for whoever has been through before). */
const start = (p: Vector3, id: 'boots' | 'suit' | 'bag' | 'scan' | 'air' | 'water' | 'clothes' | 'check'): void => { const r = greatLock.run[id]; if (!r.on && !r.done && !r.asked) assert.ok(press(p, id), id); };
const L = CITADEL.line;
/** From the dirty zone down into the water, under, out on the other side and to the lens. */
export const SWIM: readonly Stop[] = [[79.0, 50.2, F], [78.85, 46.6, F], [82.4, 46.6, POOL.floor], [85.8, 46.6, F], [85.8, 48.4, F], [85.05, 51.4, F]];
/** Out through the steel room to the landing. */
export const leave = (p: Vector3, tick: Tick): Vector3 => { p = go(p, [73.6, 41.8, F], 'to the way out'); tick(0.1, p); assert.ok(press(p, 'trap')); opens(tick, p, 'trap'); p = go(p, [73.6, 44.2, F], 'into the steel room'); opens(tick, p, 'out'); assert.ok(greatLock.doors.trap.shut); p = go(p, [73.6, 47.2, F], 'out on the landing'); return p; };
/** From the landing (or anywhere on it) to the concourse, all of it by hand. `tick`: runs the metro's real time with somebody standing at a point. */
export function throughLock(p: Vector3, tick: Tick): Vector3 {
  p = go(p, [75.6, L, F], 'to the outer door'); assert.ok(press(p, 'd1'), 'the wheel'); opens(tick, p, 'd1');
  p = route(p, [[79.2, 50.2, F], [81.4, 50.2, F]], 'into the dirty zone'); tick(0.1, p); start(p, 'boots'); p = go(p, [80.2, 51.2, F], 'to the coats'); tick(0.1, p); start(p, 'suit'); p = go(p, [82.05, 51.2, F], 'to the chute'); tick(0.1, p); start(p, 'bag'); tick(3.2, p);
  p = route(p, SWIM, 'through the water'); tick(0.1, p); start(p, 'check'); until(tick, p, () => greatLock.run.check.done, 'the check knows a person'); opens(tick, p, 'd2'); p = go(p, [85.7, L, F], 'to the arch');
  p = go(p, [88.6, L, F], 'under the arch'); tick(0.1, p); start(p, 'scan'); until(tick, p, () => greatLock.verdict !== 'none', 'the arch says something'); assert.equal(greatLock.verdict, 'green', greatLock.words()); opens(tick, p, 'd3');
  p = go(p, [92.4, L, F], 'into the air shower'); tick(0.1, p); start(p, 'air'); opens(tick, p, 'd4');
  p = go(p, [96.8, L, F], 'into the showers'); tick(0.1, p); start(p, 'water'); opens(tick, p, 'd5');
  p = go(p, [100.8, L, F], 'into the dressing room'); p = go(p, [101.6, 51.2, F], 'to the shelves'); tick(0.1, p); start(p, 'clothes'); until(tick, p, () => greatLock.run.clothes.done, 'dressed'); p = go(p, [101.6, 47.2, F], 'to the inner door'); until(tick, p, () => greatLock.free(5), 'the door behind is home'); if (greatLock.doors.d6.shut) assert.ok(press(p, 'd6')); opens(tick, p, 'd6');
  p = go(p, [102.6, 47.2, F], 'before it'); p = go(p, [102.6, 43.2, F], 'out on the concourse'); tick(0.1, p); return p;
}
/** From the Deep Way's level run, over the balcony and down both stairs. */
export const FROM_ABOVE: readonly Stop[] = [[66.4, 56, BAL], [76.2, 56, MID], [76.2, 53.1, MID], [68.2, 53.1, F], [68.2, 51.4, F], [72.4, 50.4, F]];
/** From inside the hidden garden door to the landing. */
export const FROM_GARDEN: readonly Stop[] = [[27.37, 50.6, F], [23.6, 50.0, F], [23.6, 48.2, F], [31.2, 48.2, G], [34.3, 48.2, G], [38.75, 49.8, G], [43, 51.4, G], [45.5, 51.4, G], [49.5, 49.8, G], [53.5, 48.2, G], [63.4, 48.2, G], [70.8, 48.2, F], [72.4, 50.4, F]];
/** From the concourse to Main Street. */
export const TO_STREET: readonly Stop[] = [[102.6, 42.4, F], [66, 42.4, F], [61, 42.4, F]];
