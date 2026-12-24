import * as THREE from 'three';
import { CITADEL_ON } from '../../../../layoutMetro';
import { dayNight } from '../../../../metro/dayNight';

/**
 * The indoor day of the Restored shelter: one colour and one strength that every ceiling panel, light-box window, cave sky and the dorm tower's sun
 * read (pure but for the uniform). Stands still at noon for now; daylight/key.ts and a clock in `update` will move it. Classic keeps the station's own
 * day and night.
 */
export type DayMode = 'auto' | 'morning' | 'noon' | 'evening';
export const HOURS: Readonly<Record<Exclude<DayMode, 'auto'>, number>> = { morning: 9, noon: 12, evening: 18 };
/** Hour, colour (linear), level. The first and the last are the same moment. */
const KEYS: ReadonlyArray<readonly [number, readonly [number, number, number], number]> = [
  [0, [1, 0.6, 0.36], 0.3], [5, [1, 0.6, 0.36], 0.3], [6, [1, 0.76, 0.52], 0.5], [9, [1, 0.87, 0.7], 0.8], [12, [1, 0.96, 0.9], 1], [15, [1, 0.93, 0.83], 0.95], [18, [1, 0.62, 0.32], 0.62], [21, [1, 0.52, 0.26], 0.34], [24, [1, 0.6, 0.36], 0.3],
];
const between = (h: number): readonly [number, number, number] => { const q = ((h % 24) + 24) % 24; let i = 0; while (i + 2 < KEYS.length && KEYS[i + 1]![0] <= q) i++; const t = (q - KEYS[i]![0]) / (KEYS[i + 1]![0] - KEYS[i]![0]); return [i, i + 1, t * t * (3 - 2 * t)]; };
export interface DayLight { readonly colour: [number, number, number]; level: number }
/** Colour and level of the indoor light at an hour of the day. */
export function dayAt(hour: number, out: DayLight = { colour: [1, 1, 1], level: 1 }): DayLight { const [a, b, t] = between(hour), A = KEYS[a]!, B = KEYS[b]!; for (let i = 0; i < 3; i++) out.colour[i] = A[1][i]! + (B[1][i]! - A[1][i]!) * t; out.level = A[2] + (B[2] - A[2]) * t; return out; }
const ramp = (v: number, a: number, b: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How much of golden hour and of night there is at an hour: what the painted views and the tower's sun are mixed from. */
export const skyAt = (hour: number): { golden: number; night: number } => { const h = ((hour % 24) + 24) % 24, night = Math.max(1 - ramp(h, 4.6, 6), ramp(h, 19, 21)), dusk = ramp(h, 15.5, 18), dawn = 1 - ramp(h, 6, 9.6); return { night, golden: (1 - night) * Math.max(dusk, 0.75 * dawn) }; };

export class Daylight {
  mode: DayMode = 'noon'; hour = HOURS.noon;
  /** What a panel gives now, a drill's dimming included: colour, and strength (1 = noon). */
  readonly light: DayLight = dayAt(HOURS.noon);
  /** Colour times strength, for every shader. */
  readonly uniform = { value: new THREE.Vector3(1, 0.96, 0.9) };
  private amber = 0;
  /** Once per displayed frame. `amber`: 0 normal .. 1 a drill: the day goes out as the station's emergency light comes up. */
  update(_dt: number, amber: number): void { this.amber = amber; this.sync(); }
  /** At once (stills, tests). */
  stage(mode: Exclude<DayMode, 'auto'>): void { this.mode = mode; this.hour = HOURS[mode]; this.sync(); }
  private sync(): void { dayAt(this.hour, this.light); this.light.level *= 1 - 0.92 * this.amber; const { colour: c, level: k } = this.light; this.uniform.value.set(c[0] * k, c[1] * k, c[2] * k); }
}
export const daylight = new Daylight();

/** Golden hour and night, for whoever paints a sky: the indoor day's in the Restored shelter, the station's in Classic. */
export const skyWeights = (): { readonly golden: number; readonly night: number } => (CITADEL_ON ? skyAt(daylight.hour) : dayNight.state);
/** Colour and strength of the light a light-box window gives now. */
export function skyLight(out: [number, number, number]): number {
  const { golden: g, night: n } = skyWeights(), d = Math.max(0, 1 - g - n), w = d + g + n, k = [d / w, g / w, n / w] as const;
  for (let i = 0; i < 3; i++) out[i] = k[0] * [0.8, 0.92, 1][i]! + k[1] * [1, 0.54, 0.25][i]! + k[2] * [0.36, 0.52, 1][i]!;
  return k[0] * 1 + k[1] * 0.85 + k[2] * 0.16;
}
