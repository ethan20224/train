// The Foucault pendulum as a pure function of time (no three.js): swing, slow turn of the swing plane, and the pegs it knocks over.
import { THRESHOLD_CENTREPIECES } from '../../../../layoutMetro';

const P = THRESHOLD_CENTREPIECES.pendulum;
const TAU = Math.PI * 2;
export const CABLE_L = P.pivotY - P.bobY;
/** Free swing of a 22 m pendulum, seconds. */
export const PERIOD = TAU * Math.sqrt(CABLE_L / 9.81);
/** Turn rate of the swing plane, radians a second. */
export const TURN_RATE = (P.precessionDegPerMin * Math.PI) / 180 / 60;
/** Half a turn brings the plane back onto itself and has knocked over every peg. */
export const CYCLE = Math.PI / TURN_RATE;
/** Half-width of the band (angle at the peg circle) in which the stylus touches a peg: stylus plus peg head. */
export const TOUCH = 0.034 / P.pegR;
const FALL_SEC = 0.42, RISE_SEC = 0.9;
/** The pegs are raised again in a wave over the last seconds of each half turn. */
const RISE_FROM = CYCLE - 7.4, RISE_SPAN = 5.4;

/** Bob displacement along the swing plane, metres. */
export const swingAt = (t: number): number => P.amplitude * Math.sin((TAU * t) / PERIOD);
/** Direction of the swing plane (from +x toward +z). */
export const planeAt = (t: number): number => TURN_RATE * t;
/** Height of the stylus tip above the floor at displacement `x`. */
export const tipHeight = (x: number): number => P.tipClear + CABLE_L - Math.sqrt(CABLE_L * CABLE_L - x * x);
export const pegAngle = (k: number): number => ((k + 0.5) * TAU) / P.pegs;

const mod = (a: number, b: number): number => a - b * Math.floor(a / b);
/** Time at which peg `k` is struck in half turn `cycle` (absolute seconds). */
export function strikeTime(k: number, cycle: number): number {
  const a = pegAngle(k), start = cycle * CYCLE;
  const reach = start + Math.max(0, mod(a, Math.PI) - TOUCH) / TURN_RATE;
  const near = Math.cos(a - planeAt(reach + PERIOD / 2)) > 0; // on the side the bob reaches in the first half of a period
  const phase = (Math.asin(P.pegR / P.amplitude) / TAU + (near ? 0 : 0.5)) * PERIOD;
  return phase + Math.ceil((reach - phase) / PERIOD) * PERIOD;
}

/** Lean of peg `k`: 0 standing, 1 lying outward on its hinge. */
export function pegLean(k: number, t: number): number {
  const cycle = Math.floor(t / CYCLE), local = t - cycle * CYCLE;
  const rise = RISE_FROM + (mod(pegAngle(k), Math.PI) / Math.PI) * RISE_SPAN;
  if (local >= rise) { const q = Math.min(1, (local - rise) / RISE_SEC); return 1 - q * q * (3 - 2 * q); }
  const f = (t - strikeTime(k, cycle)) / FALL_SEC;
  if (f <= 0) return 0;
  if (f < 1) return f * f;
  const b = (f - 1) * 1.6; // one small bounce on the brass ring
  return b < 1 ? 1 - 0.16 * 4 * b * (1 - b) : 1;
}
