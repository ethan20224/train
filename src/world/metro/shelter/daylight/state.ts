import * as THREE from 'three';
import { CITADEL_ON } from '../../../../layoutMetro';
import { dayNight } from '../../../../metro/dayNight';

/**
 * The indoor day of the Restored shelter: one colour and one strength that every ceiling panel, light-box window, cave sky and the dorm tower's sun
 * read (pure but for the uniform). It runs by itself, a day in twenty minutes, or is held at an hour (daylight/key.ts). Classic keeps the station's own
 * day and night.
 */
export type DayMode = 'auto' | 'morning' | 'noon' | 'evening';
export const HOURS: Readonly<Record<Exclude<DayMode, 'auto'>, number>> = { morning: 9, noon: 12, evening: 18 };
/** What one press of the key does. */
export const NEXT: Readonly<Record<DayMode, DayMode>> = { morning: 'noon', noon: 'evening', evening: 'auto', auto: 'morning' };
/** Hour, colour (linear), level. The first and the last are the same moment: peach at breakfast, white at noon, deep amber with the lamps lit, embers. */
const KEYS: ReadonlyArray<readonly [number, readonly [number, number, number], number]> = [
  [0, [1, 0.36, 0.09], 0.16], [4.5, [1, 0.36, 0.09], 0.16], [6.5, [1, 0.5, 0.36], 0.45], [9, [1, 0.6, 0.45], 0.84], [11.2, [1, 0.95, 0.89], 0.98], [12, [1, 0.985, 0.955], 1], [14.5, [1, 0.94, 0.84], 0.96], [18, [1, 0.265, 0.025], 0.73], [21, [1, 0.29, 0.04], 0.34], [24, [1, 0.36, 0.09], 0.16],
];
const wrap = (h: number): number => ((h % 24) + 24) % 24;
const between = (h: number): readonly [number, number, number] => { const q = wrap(h); let i = 0; while (i + 2 < KEYS.length && KEYS[i + 1]![0] <= q) i++; const t = (q - KEYS[i]![0]) / (KEYS[i + 1]![0] - KEYS[i]![0]); return [i, i + 1, t * t * (3 - 2 * t)]; };
export interface DayLight { readonly colour: [number, number, number]; level: number }
/** Colour and level of the indoor light at an hour of the day. */
export function dayAt(hour: number, out: DayLight = { colour: [1, 1, 1], level: 1 }): DayLight { const [a, b, t] = between(hour), A = KEYS[a]!, B = KEYS[b]!; for (let i = 0; i < 3; i++) out.colour[i] = A[1][i]! + (B[1][i]! - A[1][i]!) * t; out.level = A[2] + (B[2] - A[2]) * t; return out; }
const ramp = (v: number, a: number, b: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How much of golden hour and of night there is at an hour: what the painted views and the tower's sun are mixed from. Morning is half golden, evening wholly. */
export const skyAt = (hour: number): { golden: number; night: number } => { const h = wrap(hour), night = Math.max(1 - ramp(h, 4.6, 6.6), ramp(h, 19, 21.5)), dusk = ramp(h, 14.5, 18), dawn = 1 - ramp(h, 7.6, 11.6); return { night, golden: (1 - night) * Math.max(dusk, 0.75 * dawn) }; };

/** Real seconds of one indoor day, and how much faster the hours go by at night (the change of pace is gradual: 20.5 to 22.5 and 3.5 to 5.5 h). */
export const DAY_SECONDS = 1200;
const NIGHT_PACE = 7;
/** Seconds since midnight at each twentieth of an hour. */
const CLOCK: Float64Array = (() => {
  const pace = (h: number): number => 1 + (NIGHT_PACE - 1) * Math.max(ramp(h, 20.5, 22.5), 1 - ramp(h, 3.5, 5.5)), n = 480, t = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) t[i] = t[i - 1]! + 1 / pace(((i - 0.5) * 24) / n);
  const k = DAY_SECONDS / t[n]!; for (let i = 1; i <= n; i++) t[i]! *= k; return t;
})();
/** Seconds since indoor midnight at an hour. */
export function secondsAt(hour: number): number { const q = (wrap(hour) * (CLOCK.length - 1)) / 24, i = Math.min(CLOCK.length - 2, Math.floor(q)); return CLOCK[i]! + (CLOCK[i + 1]! - CLOCK[i]!) * (q - i); }
/** Hour of the day some seconds after indoor midnight; any number of days on. */
export function hourAt(seconds: number): number {
  const s = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS; let a = 0, b = CLOCK.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (CLOCK[m]! <= s) a = m; else b = m; }
  return ((a + (s - CLOCK[a]!) / (CLOCK[b]! - CLOCK[a]!)) * 24) / (CLOCK.length - 1);
}

/** Seconds a press of the key takes to bring the light round. */
const EASE = 4;
/** The running day moves on in steps of this many seconds, far too small to see: in the frames between, no lamp is touched. */
const TICK = 0.1;

export class Daylight {
  mode: DayMode = 'noon'; hour = HOURS.noon;
  /** What a panel gives now, a drill's dimming included: colour, and strength (1 = noon). */
  readonly light: DayLight = dayAt(HOURS.noon);
  /** Colour times strength, for every shader. */
  readonly uniform = { value: new THREE.Vector3() };
  private amber = 0;
  /** Seconds the running day is behind. */
  private owed = 0;
  /** On the way to a held hour: where from, how far (signed hours), seconds gone. */
  private ease: { from: number; by: number; t: number } | null = null;
  constructor() { this.sync(); }
  /** Once per displayed frame. `amber`: 0 normal .. 1 a drill: the day goes out as the station's emergency light comes up. */
  update(dt: number, amber: number): void {
    const e = this.ease;
    if (e) { e.t = Math.min(EASE, e.t + dt); this.hour = e.t === EASE && this.mode !== 'auto' ? HOURS[this.mode] : wrap(e.from + e.by * ramp(e.t, 0, EASE)); if (e.t === EASE) this.ease = null; }
    else if (this.mode === 'auto' && (this.owed += dt) >= TICK) { this.hour = hourAt(secondsAt(this.hour) + this.owed); this.owed = 0; }
    this.amber = amber; this.sync();
  }
  /** Bring the light round to a mode, over a few seconds and the short way about the clock; `auto` runs on from the hour it is. */
  set(mode: DayMode): void {
    this.mode = mode; if (mode === 'auto') { this.ease = null; return; }
    const d = wrap(HOURS[mode] - this.hour); this.ease = { from: this.hour, by: d > 12 ? d - 24 : d, t: 0 };
  }
  /** The key: Morning, Noon, Evening, Auto, round again. */
  next(): DayMode { this.set(NEXT[this.mode]); return this.mode; }
  /** The day begins to run by itself, from an hour. */
  run(hour: number = HOURS.morning): void { this.stageHour(hour); this.mode = 'auto'; }
  /** At once (stills, tests). */
  stage(mode: Exclude<DayMode, 'auto'>): void { this.stageHour(HOURS[mode]); this.mode = mode; }
  /** Any hour at once, the mode left as it is: only holds while the mode is not `auto` (stills, tests). */
  stageHour(hour: number): void { this.ease = null; this.owed = 0; this.hour = wrap(hour); this.sync(); }
  private sync(): void { dayAt(this.hour, this.light); this.light.level *= 1 - 0.92 * this.amber; const { colour: c, level: k } = this.light; this.uniform.value.set(c[0] * k, c[1] * k, c[2] * k); }
}
export const daylight = new Daylight();

/** Golden hour and night, for whoever paints a sky: the indoor day's in the Restored shelter, the station's in Classic. */
export const skyWeights = (): { readonly golden: number; readonly night: number } => (CITADEL_ON ? skyAt(daylight.hour) : dayNight.state);
const DAY_TONE = [0.8, 0.92, 1] as const, GOLD_TONE = [1, 0.54, 0.25] as const, PEACH_TONE = [1, 0.62, 0.42] as const, AMBER_TONE = [1, 0.42, 0.12] as const, NIGHT_TONE = [0.36, 0.52, 1] as const;
/** Colour and strength of the light a light-box window gives now. The Restored shelter's low sun is peach in the morning, and deeper and dimmer in the evening. */
export function skyLight(out: [number, number, number]): number {
  const { golden: g, night: n } = skyWeights(), d = Math.max(0, 1 - g - n), w = d + g + n, k = [d / w, g / w, n / w] as const, early = daylight.hour < 12, low = !CITADEL_ON ? GOLD_TONE : early ? PEACH_TONE : AMBER_TONE;
  for (let i = 0; i < 3; i++) out[i] = k[0] * DAY_TONE[i]! + k[1] * low[i]! + k[2] * NIGHT_TONE[i]!;
  return k[0] * 1 + k[1] * (CITADEL_ON && !early ? 0.5 : 0.85) + k[2] * 0.16;
}
