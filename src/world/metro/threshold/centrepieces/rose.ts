// The compass rose under the pendulum: stone and brass pieces that share their edges, cut out of the marble floor (no overlaps, no three.js).
import { THRESHOLD_CENTREPIECES } from '../../../../layoutMetro';

const P = THRESHOLD_CENTREPIECES.pendulum;
const TAU = Math.PI * 2, N = 96, STEP = N / 16;
type Pt = [number, number];
export interface RosePiece { readonly outer: Pt[]; readonly holes: Pt[][] }

/** Radii of the rings, from the star out. Pegs stand on the first dark ring, the guard rail on the outer one. */
export const ROSE_R = { boss: 0.13, valley: 0.215, tips: [0.93, 0.5, 0.74, 0.5] as const, star: 0.955, r1: 0.975, r2: 1.235, r3: 1.25, r4: 1.5, r5: 1.515, r6: 1.715, out: P.roseR } as const;

const at = (r: number, a: number): Pt => [P.x + r * Math.cos(a), P.z + r * Math.sin(a)];
export const roseCircle = (r: number): Pt[] => Array.from({ length: N }, (_, i) => at(r, (i * TAU) / N));
const ring = (r0: number, r1: number): RosePiece => ({ outer: roseCircle(r1), holes: [roseCircle(r0)] });

export function rosePieces(): { pale: RosePiece[]; dark: RosePiece[]; brass: RosePiece[] } {
  const R = ROSE_R, pale: RosePiece[] = [], dark: RosePiece[] = [], brass: RosePiece[] = [];
  const ang = (k: number): number => (k * TAU) / 16, tip = (k: number): Pt => at(R.tips[((k % 4) + 4) % 4]!, ang(k)), valley = (k: number): Pt => at(R.valley, ang(k + 0.5));
  // the boss circle carries a vertex on every tip and valley line (96 = 16 * 6)
  const boss = (k0: number, k1: number): Pt[] => Array.from({ length: Math.round((k1 - k0) * STEP) + 1 }, (_, i) => at(R.boss, ang(k0) + (i * TAU) / N));
  for (let k = 0; k < 16; k++) {
    // each point is split down its middle: dark stone on one side, brass on the other
    dark.push({ outer: [tip(k), valley(k), ...boss(k, k + 0.5).reverse()], holes: [] });
    brass.push({ outer: [valley(k - 1), tip(k), ...boss(k - 0.5, k).reverse()], holes: [] });
    const arc = Array.from({ length: STEP + 1 }, (_, i) => at(R.star, ang(k) + (i * TAU) / N));
    pale.push({ outer: [tip(k), ...arc, tip(k + 1), valley(k)], holes: [] });
  }
  brass.push({ outer: roseCircle(R.boss), holes: [] }, ring(R.star, R.r1), ring(R.r2, R.r3), ring(R.r4, R.r5), ring(R.r6, R.out));
  dark.push(ring(R.r1, R.r2), ring(R.r5, R.r6));
  pale.push(ring(R.r3, R.r4));
  return { pale, dark, brass };
}
