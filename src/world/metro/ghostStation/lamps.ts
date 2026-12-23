import * as THREE from 'three';
import { GHOST_STATION as G } from '../../../layoutMetro';
import { PropBag, SURF, T, block, pipe, rod, turn, type Surf } from './bag';
import { BRACKETS, BRACKET_LEVEL, CAR_LAMPS, PASSAGE_LAMPS, PASSAGE_LAMP_WALL, PENDANTS } from './light';
import { PASSAGE_LINE } from './plan';

/** Bronze gas fittings: opal globes on scrolled wall brackets, five-light pendants down the vault, plain globes in the passage and the car. */
const GLOBE: ReadonlyArray<readonly [number, number]> = [[0.045, -0.105], [0.075, -0.092], [0.108, -0.055], [0.12, -0.005], [0.112, 0.045], [0.084, 0.086], [0.05, 0.106], [0.046, 0.125]];
/** Globe round the origin with its gallery below and smoke bell above. */
function globe(b: PropBag, m: THREE.Matrix4, lit: Surf, bell = true): void {
  b.add(turn(GLOBE, 36), lit, m);
  b.add(turn([[0.0, -0.165], [0.018, -0.16], [0.03, -0.135], [0.062, -0.118], [0.066, -0.1], [0.05, -0.095]], 16), SURF.bronze, m);
  if (bell) b.add(turn([[0.052, 0.12], [0.056, 0.135], [0.03, 0.15], [0.012, 0.175], [0.0, 0.18]], 16), SURF.bronze, m);
}
/** Wall bracket, wall at x = -0.42 behind the globe (globe at the origin, arm toward -x). */
function bracket(b: PropBag, lit: Surf): void {
  globe(b, T(0, 0, 0), lit);
  b.add(turn([[0, -0.02], [0.085, -0.02], [0.095, -0.008], [0.07, 0.012], [0.045, 0.02], [0.03, 0.045], [0, 0.05]], 24), SURF.bronze, T(-0.415, -0.2, 0, 0, 0, -Math.PI / 2));
  b.add(pipe([[-0.38, -0.2, 0], [-0.24, -0.27, 0], [-0.08, -0.28, 0], [0, -0.22, 0], [0, -0.15, 0]], 0.012, 8), SURF.bronze);
  b.add(pipe([[-0.36, -0.13, 0], [-0.26, -0.13, 0], [-0.2, -0.19, 0], [-0.24, -0.23, 0], [-0.275, -0.195, 0], [-0.25, -0.175, 0]], 0.007, 6), SURF.bronze);
  b.add(rod(0.004, 0.05, 6), SURF.brass, T(-0.08, -0.31, 0, 0, Math.PI / 2)); // tap key
  b.add(turn([[0, -0.028], [0.014, -0.02], [0.018, 0], [0.012, 0.02], [0, 0.026]], 10), SURF.brass, T(-0.08, -0.283, 0));
}
/** Pendant: stem from the crown at `top` above the ring of globes at y 0. */
function pendant(b: PropBag, top: number): void {
  b.add(turn([[0, 0.02], [0.16, 0.0], [0.17, -0.02], [0.12, -0.045], [0.05, -0.07], [0.025, -0.12], [0, -0.12]], 24), SURF.bronze, T(0, top, 0));
  b.add(rod(0.013, top - 0.1, 10), SURF.bronze, T(0, top / 2 + 0.02, 0));
  b.add(turn([[0, -0.36], [0.02, -0.34], [0.035, -0.3], [0.015, -0.27], [0.05, -0.22], [0.075, -0.15], [0.06, -0.08], [0.02, -0.04], [0.032, 0.0], [0.02, 0.05], [0.012, 0.1]], 20), SURF.bronze, T(0, 0, 0));
  b.add(turn([[0.34, -0.03], [0.352, -0.02], [0.352, 0.01], [0.34, 0.02], [0.332, 0.01], [0.332, -0.02], [0.34, -0.03]], 40), SURF.bronze, T(0, -0.1, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3, m = T(0, 0, 0, a);
    b.add(pipe([[0.05, -0.16, 0], [0.18, -0.24, 0], [0.33, -0.25, 0], [0.42, -0.2, 0], [0.42, -0.15, 0]], 0.011, 8), SURF.bronze, m);
    b.add(pipe([[0.03, 0.09, 0], [0.14, 0.04, 0], [0.26, -0.02, 0], [0.342, -0.09, 0]], 0.006, 6), SURF.bronze, m);
    globe(b, m.clone().multiply(T(0.42, 0, 0)), i === 3 ? SURF.flameLow : SURF.flame);
  }
}

/** Platform gas standard: fluted iron column on a stone block, ladder bar, a large globe under a bronze crown. Foot at the origin. */
function standard(b: PropBag, h: number): void {
  b.add(block(-0.16, 0, -0.16, 0.16, 0.1, 0.16, 0.015), SURF.stone);
  b.add(turn([[0.14, 0.1], [0.14, 0.14], [0.115, 0.17], [0.1, 0.24], [0.075, 0.3], [0.07, 0.62], [0.085, 0.64], [0.085, 0.68], [0.05, 0.72]], 24), SURF.ironGreen);
  const flute = new THREE.CylinderGeometry(0.032, 0.047, h - 1.0, 32, 1), p = flute.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.09 * Math.cos(a * 8); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  flute.computeVertexNormals();
  b.add(flute, SURF.ironGreen, T(0, 0.72 + (h - 1.0) / 2, 0));
  b.add(turn([[0.034, 0], [0.06, 0.02], [0.06, 0.04], [0.036, 0.06], [0.03, 0.1]], 20), SURF.bronze, T(0, h - 0.32, 0));
  b.add(rod(0.009, 0.62, 8).rotateX(Math.PI / 2), SURF.ironGreen, T(0, h - 0.4, 0));
  for (const s of [-1, 1]) b.add(turn([[0, -0.016], [0.016, 0], [0, 0.016]], 10), SURF.bronze, T(0, h - 0.4, s * 0.31));
  b.stamp([T(0, h, 0).multiply(new THREE.Matrix4().makeScale(1.45, 1.45, 1.45))], (q) => globe(q, T(0, 0, 0), SURF.flame));
}

export function hallLamps(b: PropBag): void {
  b.stamp(G.posts.map(([x, z]) => T(x, G.y, z)), (q) => standard(q, G.postLampY - G.y));
  const lit: THREE.Matrix4[] = [], out: THREE.Matrix4[] = [];
  for (const k of BRACKETS.ribs) for (const e of [0, 1] as const) {
    const m = T(BRACKETS.x[e]!, BRACKETS.y, G.zMin + k * G.bay, e === 0 ? 0 : Math.PI);
    (BRACKET_LEVEL[e][k]! > 0 ? lit : out).push(m);
  }
  b.stamp(lit, (q) => bracket(q, SURF.flame));
  if (out.length) b.stamp(out, (q) => bracket(q, SURF.opal));
  const crown = G.springY + G.rise - 0.02 - PENDANTS.y;
  b.stamp(Array.from({ length: PENDANTS.count }, (_, i) => T(G.axisX, PENDANTS.y, PENDANTS.z0 + i * PENDANTS.pitch)), (q) => pendant(q, crown));
}
export function passageLamps(b: PropBag): void {
  const [p, q] = [PASSAGE_LINE[1]!, PASSAGE_LINE[2]!];
  const ry = Math.atan2(q[0] - p[0], q[1] - p[1]) + Math.PI; // arm toward the passage's east wall
  for (const [i, [x, y, z]] of PASSAGE_LAMPS.entries()) {
    const m = T(x, y, z, i === PASSAGE_LAMP_WALL.index ? Math.atan2(PASSAGE_LAMP_WALL.dir.z, -PASSAGE_LAMP_WALL.dir.x) : ry).multiply(new THREE.Matrix4().makeScale(0.62, 0.8, 0.8));
    b.stamp([m], (o) => bracket(o, SURF.flameLow));
  }
}
export function carLamps(b: PropBag): void {
  for (const [x, y, z] of CAR_LAMPS) {
    globe(b, T(x, y, z).multiply(new THREE.Matrix4().makeScale(0.8, 0.8, 0.8)), SURF.flameLow);
    b.add(rod(0.01, 0.32, 8), SURF.brass, T(x, y + 0.3, z));
    b.add(block(-0.03, 0, -0.03, 0.03, 0.02, 0.03), SURF.brass, T(x, y + 0.44, z));
  }
}
