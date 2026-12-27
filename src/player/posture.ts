/**
 * How somebody has to hold themselves where they stand: slower in water, stooped and turned sideways in a narrow place, right under where a ceiling
 * dips into the water (pure). A space registers what its own floor asks for; everywhere else nothing is asked and walking is what it always was.
 */
export interface Posture {
  /** Share of the usual speed. */
  readonly pace: number;
  /** The eye may not be higher than this (world y). */
  readonly head?: number;
  /** Lean of the head, radians: a shoulder going first. */
  readonly roll?: number;
  /** z of the middle of a way that runs along x: whoever walks is eased toward it, so nobody has to aim at a narrow mouth. */
  readonly line?: number;
  /** x of the middle of a way that runs along z: whoever walks is eased toward it, so nobody has to aim at a narrow mouth. */
  readonly lineX?: number;
}
interface V3 { readonly x: number; readonly y: number; readonly z: number }
const asks: Array<(feet: V3) => Posture | null> = [];
export const addPosture = (ask: (feet: V3) => Posture | null): void => { asks.push(ask); };
export function postureAt(feet: V3): Posture | null { for (const a of asks) { const p = a(feet); if (p) return p; } return null; }
