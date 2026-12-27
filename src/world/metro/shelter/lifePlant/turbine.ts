import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { S, block, circle, plate, turn, type Surf } from '../bag';
import { gauge, railing, type Citadel } from '../citadel/kit';
import { kettle, mug, wheel } from '../rooms/props';
import { POWER, TURBINE } from './figures';
import { BRASS, COPPER, DECK, LAG, STEEL, TEAL, TEAL_DARK, TILE, flange, mounted, plaque, ring, saddle, sign, turned } from './parts';
import { MACHINES } from './plan';
import { F, HANDS, LIGHT, SET } from './shape';

/**
 * Clara: turbine, glazed coupling, generator and exciter on one shaft, along x on a tiled plinth. The casing is split at the shaft's height and bolted, as
 * they are; the hood between turbine and generator is glass, so the last wheel, the coupling and the shaft can be seen going round (index.ts turns them).
 */
const Z = SET.z, Y = SET.y - SET.deck, Q = Math.PI / 2, EN: Surf = TEAL;

export function turbine(k: Citadel): void {
  k.mood = { ambient: [0.95, 0.84, 0.66], haze: [0.045, 0.039, 0.027, 0.0045], env: 1.15 };
  k.lamps.push(LIGHT.crown, LIGHT.rowS, LIGHT.rowN, LIGHT.green);
  const { x0, x1, deck } = SET, zs = 1.25; k.shade(x0 - 0.1, x1 + 0.1, Z - zs - 0.1, Z + zs + 0.1, 0.85, F + 0.004, 0.4);
  k.box(x0, F, Z - zs, x1, F + deck - 0.07, Z + zs, TILE, 0.02); k.box(x0 - 0.05, F, Z - zs - 0.05, x1 + 0.05, F + 0.1, Z + zs + 0.05, TEAL_DARK, 0.02); k.box(x0 - 0.05, F + deck - 0.08, Z - zs - 0.05, x1 + 0.05, F + deck, Z + zs + 0.05, S.slab, 0.02); k.box(x0 + 0.1, F + deck - 0.01, Z - zs + 0.1, x1 - 0.1, F + deck + 0.012, Z + zs - 0.1, DECK, 0.004);
  k.at(0, F + deck, Z, 0, () => {
    k.lamp(3.35, Y + 0.86, 0, 0.55, { reach: 3.2, color: [1, 0.8, 0.55] }); // under the hood
    casing(k); hood(k); generator(k); exciter(k); governor(k);
    railing(k, [[x0 + 0.06, 0, zs - 0.02], [x1 - 0.06, 0, zs - 0.02]], { h: 0.62, post: BRASS, hand: BRASS, bars: false, pitch: 1.85 }); railing(k, [[x0 + 0.06, 0, -zs + 0.02], [x1 - 0.06, 0, -zs + 0.02]], { h: 0.62, post: BRASS, hand: BRASS, bars: false, pitch: 1.85 });
  });
  condenser(k); panel(k);
}
/** Bed under the shaft from a to b: two cast beams and what stands between. */
const bed = (k: Citadel, a: number, b: number, w: number, h: number, s = EN): void => { for (const q of [-1, 1]) { k.box(a, 0, q * w - 0.09, b, 0.05, q * w + 0.17 * q + 0.09, s, 0.012); k.box(a + 0.02, 0.04, q * w - 0.06, b - 0.02, h, q * w + 0.06, s, 0.02); for (let x = a + 0.16; x < b; x += 0.42) { k.add(plate([[0, 0], [0.16, 0], [0, h * 0.7]], 0.03, 0.004).rotateY(q > 0 ? -Q : Q), s, x + (q > 0 ? 0.015 : -0.015), 0.05, q * (w + 0.055)); k.many('bedBolt', (g) => { g.add(turn([[0.036, 0], [0.036, 0.006], [0.026, 0.008], [0.026, 0.034], [0.02, 0.038], [0, 0.038]], 6), STEEL); g.add(turn([[0.013, 0.03], [0.013, 0.07], [0, 0.074]], 8), STEEL); }, x + 0.18, 0.05, q * (w + 0.17)); } } };
function bearing(k: Citadel, x: number, r = 0.27, w = 0.42): void {
  k.add(block(x - w / 2, 0, -0.42, x + w / 2, Y - 0.05, 0.42, 0.05), EN); k.box(x - w / 2 - 0.04, Y - 0.06, -0.48, x + w / 2 + 0.04, Y + 0.0, 0.48, EN, 0.014); turned(k, [[0.13, -w / 2 - 0.02], [r * 0.86, -w / 2 - 0.02], [r, -w / 2 + 0.03], [r, w / 2 - 0.03], [r * 0.86, w / 2 + 0.02], [0.13, w / 2 + 0.02]], EN, x, Y, 0, { axis: 'x', seg: 36 }); turned(k, [[0.11, -w / 2 - 0.05], [0.18, -w / 2 - 0.05], [0.185, -w / 2 - 0.02], [0.185, w / 2 + 0.02], [0.18, w / 2 + 0.05], [0.11, w / 2 + 0.05]], BRASS, x, Y, 0, { axis: 'x', seg: 30 });
  for (const s of [-1, 1]) k.many('capNut', (b) => b.add(turn([[0.034, 0], [0.034, 0.04], [0.02, 0.05], [0.02, 0.07], [0, 0.08]], 6), STEEL), x, Y, s * 0.4); // an oil cup of glass on a brass stem, half full
  k.turn([[0.03, 0], [0.018, 0.02], [0.016, 0.09], [0.05, 0.11], [0.052, 0.125]], BRASS, x, Y + r - 0.01, 0, 16); k.turn([[0.046, 0], [0.048, 0.01], [0.048, 0.1]], { c: [0.5, 0.24, 0.04], r: 0.06, m: 0, e: 0.12 }, x, Y + r + 0.11, 0, 18); k.turn([[0.052, 0], [0.052, 0.018], [0.02, 0.034], [0.012, 0.06], [0, 0.064]], BRASS, x, Y + r + 0.21, 0, 16);
}
function casing(k: Citadel): void {
  const a = -0.9, b = 2.28; bed(k, a + 0.15, b - 0.1, 0.72, 0.62); bearing(k, a - 0.12, 0.24, 0.34);
  const prof: P2[] = [[0.16, a + 0.12], [0.42, a + 0.13], [0.52, a + 0.2], [0.55, a + 0.3], [0.55, a + 0.44], [0.66, a + 0.5], [0.72, a + 0.58], [0.73, a + 1.0], [0.82, a + 1.08], [0.84, a + 1.42], [0.93, a + 1.52], [0.95, a + 1.7], [1.1, a + 2.05], [1.2, a + 2.35], [1.22, a + 2.55], [1.22, b - 0.24], [1.18, b - 0.12], [1.06, b - 0.02], [0.94, b]]; turned(k, prof, EN, 0, Y, 0, { axis: 'x', seg: 64 });
  // the split, and its bolts
  const rim = prof.filter((_, i) => i > 1 && i < 17), out: P2[] = [...rim.map(([r, x]): P2 => [x, r + 0.13]), ...[...rim].reverse().map(([r, x]): P2 => [x, -r - 0.13])]; k.add(plate(out, 0.13, 0.014).rotateX(Q), EN, 0, Y + 0.065, 0);
  for (let i = 0; i + 1 < rim.length; i++) { const [r0, xa] = rim[i]!, [r1, xb] = rim[i + 1]!, n = Math.max(1, Math.round(Math.hypot(r1 - r0, xb - xa) / 0.15)); for (let j = 0; j < n; j++) for (const s of [-1, 1]) k.many('capNut', () => undefined, xa + ((xb - xa) * j) / n, Y + 0.055, s * (r0 + ((r1 - r0) * j) / n + 0.075)); }
  for (const [x, r] of [[a + 0.79, 0.74], [a + 1.25, 0.845], [a + 2.45, 1.225], [b - 0.3, 1.225]] as const) k.add(new THREE.TorusGeometry(r, 0.026, 8, 64).rotateY(Q), EN, x, Y, 0);
  for (const x of [a + 1.02, a + 1.48]) k.add(new THREE.TorusGeometry(x < a + 1.2 ? 0.76 : 0.87, 0.016, 8, 60).rotateY(Q), BRASS, x, Y, 0); ring(k, 26, 1.08, b - 0.03, Y, 0, 'x', BRASS, 0.02);
  // steam chest on top: three valves on spindles, the main coming down into it
  k.add(block(a + 0.52, Y + 0.6, -0.52, a + 1.12, Y + 1.06, 0.52, 0.09), EN); for (const q of [-0.33, 0, 0.33]) { k.turn([[0.1, 0], [0.1, 0.03], [0.055, 0.05], [0.05, 0.12], [0.075, 0.14], [0.075, 0.17], [0, 0.18]], BRASS, a + 0.82, Y + 1.05, q, 22); k.rod([a + 0.82, Y + 1.2, q], [a + 0.82, Y + 1.42, q], 0.014, STEEL, 8); k.turn([[0.03, 0], [0.036, 0.02], [0.03, 0.05]], BRASS, a + 0.82, Y + 1.32, q, 12); } k.rod([a + 0.82, Y + 1.41, -0.42], [a + 0.82, Y + 1.41, 0.62], 0.02, STEEL, 10);
  const mx = a + 1.62; turned(k, [[0.24, 0.76], [0.24, 1.2]], COPPER, mx, Y, 0, { axis: 'y', seg: 28 }); flange(k, mx, Y + 1.2, 0, 0.23, 'y'); k.pipe([[mx, Y + 1.2, 0], [mx, 4.95, 0], [mx, 4.95, 8.6], [mx, 4.95, 8.62]], 0.22, LAG, 0.5, 22); flange(k, mx, 4.95, 3.4, 0.225, 'z'); flange(k, mx, 4.95, 0.75, 0.225, 'z'); // the main: from the exchangers, over people's heads
  k.at(mx, Y + 1.75, 0, 0, () => { k.add(new THREE.SphereGeometry(0.3, 24, 16), EN); k.rod([0, 0, 0.2], [0, 0, 0.5], 0.03, BRASS, 10); wheel(k, 0, 0, 0.52, 0.25, S.enamelRed); });
  // the exhaust: a wide elbow under the last wheel, out to the condenser
  k.add(block(b - 1.25, 0.02, -0.95, b - 0.16, Y - 0.62, 0.95, 0.07), EN); for (const s of [-1, 1]) for (const x of [b - 0.98, b - 0.7, b - 0.42]) k.box(x - 0.015, 0.06, s * 0.94, x + 0.015, Y - 0.66, s * 1.02, EN, 0.004);
  k.at(b - 0.72, Y, 0, 0, () => { for (const s of [1, -1]) k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => k.tilt(new THREE.Matrix4().makeRotationX(-0.42), () => { k.print(0.78, 0.36, 420, (g, w, h) => { g.fillStyle = '#e8d49a'; g.font = `italic 600 ${h * 0.78}px "Snell Roundhand", "Apple Chancery", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(TURBINE.name, w / 2, h * 0.52); }, 0, 0, 1.2215, 0, 0, 0, 'clara', { r: 0.35, m: 0.4 }); })); });
}
/** Brass hoops for the glass (index.ts puts it in), the still halves of what is inside. */
function hood(k: Citadel): void {
  const [a, b] = SET.hood, r = 1.0; for (const x of [a, (a + b) / 2, b]) { const p: Array<[number, number, number]> = [[x, 0.42, r]]; for (let i = 0; i <= 20; i++) p.push([x, Y + r * Math.sin((Math.PI * i) / 20) * 0.98, r * Math.cos((Math.PI * i) / 20)]); p.push([x, 0.42, -r]); k.pipe(p, x === a || x === b ? 0.036 : 0.02, BRASS, 0.03, 10); }
  for (const s of [-1, 1]) { k.box(a, 0, s * r - 0.05, b, 0.42, s * r + 0.05, EN, 0.02); k.rod([a, 0.44, s * r], [b, 0.44, s * r], 0.022, BRASS, 8); for (const x of [a + 0.35, b - 0.35]) k.add(block(x - 0.09, 0.12, s * (r + 0.05) - 0.012, x + 0.09, 0.28, s * (r + 0.05) + 0.012, 0.01), BRASS); } k.rod([a, Y + r * 0.98, 0], [b, Y + r * 0.98, 0], 0.018, BRASS, 8);
  k.box(a, 0, -r, b, 0.02, r, { ...TEAL_DARK, r: 0.2 }, 0.004); for (const x of [a + 0.55, b - 0.35]) k.rod([x, Y + 0.86, 0], [x, Y + 0.96, 0], 0.01, BRASS, 6); for (const x of [a + 0.55, b - 0.35]) { k.turn([[0.09, 0], [0.07, 0.05], [0.02, 0.07]], BRASS, x, Y + 0.82, 0, 18); k.add(new THREE.SphereGeometry(0.045, 14, 10), { c: [1, 0.8, 0.52], r: 0.4, m: 0, e: 4 }, x, Y + 0.82, 0); }
}
function generator(k: Citadel): void {
  const [a, b] = SET.gen, m = (a + b) / 2, r = 1.16; bed(k, a - 0.05, b + 0.05, 0.86, 0.5); k.add(block(a + 0.2, 0.05, -0.95, b - 0.2, Y * 0.62, 0.95, 0.06), EN);
  turned(k, [[0.75, a], [1.02, a + 0.01], [1.09, a + 0.05], [1.09, a + 0.2], [r, a + 0.25], [r, b - 0.25], [1.09, b - 0.2], [1.09, b - 0.05], [1.02, b - 0.01], [0.75, b]], EN, 0, Y, 0, { axis: 'x', seg: 64 });
  for (let i = 0; i < 9; i++) { const x = a + 0.42 + (i * (b - a - 0.84)) / 8; turned(k, [[r - 0.01, x - 0.028], [r + 0.075, x - 0.022], [r + 0.082, x], [r + 0.075, x + 0.022], [r - 0.01, x + 0.028]], EN, 0, Y, 0, { axis: 'x', seg: 56 }); } // cooling fins
  k.add(block(a + 0.7, Y + r - 0.12, -0.46, b - 0.7, Y + r + 0.3, 0.46, 0.09), EN); k.box(a + 0.78, Y + r + 0.28, -0.4, b - 0.78, Y + r + 0.31, 0.4, DECK, 0.006); for (const s of [-1, 1]) { k.box(a + 0.8, Y + r - 0.02, s * 0.46, b - 0.8, Y + r + 0.2, s * 0.475, { ...EN, p: 86 }, 0.004); k.add(new THREE.TorusGeometry(0.09, 0.022, 8, 20), STEEL, m + s * 0.5, Y + r + 0.36, 0); }
  // end bells: open between their spokes, copper windings behind
  for (const [x, d] of [[a, -1], [b, 1]] as const) { k.add(new THREE.TorusGeometry(0.62, 0.11, 12, 48).scale(1, 1, 0.8).rotateY(Q), { ...COPPER, r: 0.42, c: [0.5, 0.2, 0.09] }, x - d * 0.06, Y, 0); for (let i = 0; i < 36; i++) { const t = (i * Math.PI) / 18; k.many('winding', (g) => g.add(new THREE.TorusGeometry(0.125, 0.017, 6, 12), { ...COPPER, r: 0.36 }), x - d * 0.06, Y + 0.62 * Math.sin(t), 0.62 * Math.cos(t), 0, [1, 1, 1], -t); } for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4 + 0.39; k.rod([x + d * 0.05, Y + 0.2 * Math.sin(t), 0.2 * Math.cos(t)], [x + d * 0.02, Y + 1.0 * Math.sin(t), 1.0 * Math.cos(t)], 0.042, EN, 10); } turned(k, [[0.13, -0.06], [0.27, -0.05], [0.3, 0], [0.27, 0.05], [0.13, 0.06]], EN, x + d * 0.05, Y, 0, { axis: 'x', seg: 30 }); turned(k, [[0.96, -0.02], [1.06, -0.02], [1.08, 0.03], [1.04, 0.07], [0.96, 0.06]], d > 0 ? BRASS : EN, x, Y, 0, { axis: 'x', seg: 56 }); ring(k, 20, 1.02, x + (d > 0 ? 0.06 : -0.0), Y, 0, 'x', STEEL, 0.02); }
  bearing(k, a - 0.14, 0.25, 0.2); bearing(k, b + 0.36, 0.26, 0.36);
  for (const s of [1, -1]) k.at(m, Y - 0.1, 0, s > 0 ? 0 : Math.PI, () => { k.at(0, -0.36, 0, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(0.28), () => mounted(k, 1.0, 0.42, 420, plaque('MERIDIAN WORKS, 2035', [`${POWER.springMW} megawatts   ${TURBINE.rpm} turns a minute   ${TURBINE.hz} cycles`, 'She runs on what the spring leaves behind.']), 0, 0, 1.15))); });
}
function exciter(k: Citadel): void {
  const x = SET.exciter; bed(k, x - 0.5, x + 0.75, 0.34, 0.42); turned(k, [[0.3, -0.08], [0.46, -0.08], [0.48, -0.04], [0.48, 0.18], [0.46, 0.22], [0.3, 0.22]], EN, x - 0.38, Y, 0, { axis: 'x', seg: 40 }); for (const t of [0.52, 2.62, 3.66, 5.76]) k.add(block(-0.02, 0.36, -0.07, 0.3, 0.47, 0.07, 0.02).rotateX(t), EN, x - 0.36, Y, 0);
  for (const t of [0.8, -0.8]) k.at(x + 0.12, Y, 0, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(t), () => { for (const q of [-0.1, 0.05, 0.2]) { k.add(block(q - 0.045, 0.265, -0.045, q + 0.045, 0.43, 0.045, 0.01), BRASS); k.box(q - 0.03, 0.235, -0.03, q + 0.03, 0.28, 0.03, S.rubber, 0.004); k.pipe([[q, 0.42, 0], [q, 0.5, 0], [q - 0.1, 0.52, 0.02]], 0.009, COPPER, 0.04, 6); } k.rod([-0.3, 0.47, 0], [0.28, 0.47, 0], 0.016, STEEL, 8); }));
  bearing(k, x + 0.58, 0.17, 0.2);
  // what the day shift leaves on the steps
  k.at(x + 0.62, 0.005, 1.08, 0.4, () => { kettle(k, 0, 0, 0, COPPER, 0.9, 0.4); mug(k, -0.24, 0, 0.05, [0.5, 0.42, 0.28], 1); });
}
/** The column of the flyball governor; the balls are index.ts's. */
function governor(k: Citadel): void { const [x, y] = SET.governor, y0 = Y + 0.2; k.turn([[0.13, y0], [0.13, y0 + 0.05], [0.08, y0 + 0.1], [0.055, y0 + 0.28], [0.05, y - SET.deck - 0.12], [0.08, y - SET.deck - 0.08], [0.08, y - SET.deck - 0.03], [0.03, y - SET.deck]], EN, x, 0, 0, 22); k.pipe([[x, y - SET.deck - 0.16, 0], [x + 0.35, y - SET.deck - 0.16, 0.2], [x + 0.82, Y + 1.41, 0.62]], 0.013, STEEL, 0.1, 8); }
/** Along the plinth's south side: where the working gas turns back to liquid, and cold water carries off its heat. */
function condenser(k: Citadel): void {
  const z = -0.18, y = 1.02, r = 0.62, a = -0.7, b = 4.9; k.at(0, F, 0, 0, () => {
    k.shade(a, b, z - r, z + r * 0.7); turned(k, [[0.02, a - 0.3], [r * 0.5, a - 0.27], [r * 0.86, a - 0.17], [r, a - 0.02], [r, a], [r + 0.11, a], [r + 0.11, a + 0.05], [r + 0.11, a + 0.1], [r, a + 0.1], [r, b - 0.1], [r + 0.11, b - 0.1], [r + 0.11, b - 0.05], [r + 0.11, b], [r, b], [r, b + 0.02], [r * 0.86, b + 0.17], [r * 0.5, b + 0.27], [0.02, b + 0.3]], TEAL, 0, y, z, { axis: 'x', seg: 48 }); for (const x of [a + 0.105, b - 0.105]) ring(k, 24, r + 0.065, x, y, z, 'x', STEEL, 0.02); for (const x of [0.4, 2.1, 3.8]) k.add(new THREE.TorusGeometry(r + 0.004, 0.018, 8, 48).rotateY(Q), BRASS, x, y, z); saddle(k, 0.1, z, r, y); saddle(k, 4.0, z, r, y);
    k.pipe([[1.55, 1.0, 1.7], [1.55, 1.35, 0.9], [1.55, y + 0.35, z + 0.2]], 0.36, TEAL, 0.3, 22); // from the turbine's exhaust
    for (const [x, s, l] of [[b - 0.6, { ...COPPER }, 0.14], [b - 1.15, { ...TEAL_DARK, c: [0.02, 0.07, 0.15] as const }, 0.14]] as const) { k.pipe([[x, y - 0.3, z - r + 0.12], [x, y - 0.3, z - r - 0.12], [x, 0.05, z - r - 0.12]], l * 0.9, s, 0.1, 16); flange(k, x, 0.16, z - r - 0.12, l * 0.9, 'y'); }
    k.at(2.1, y, z, Math.PI, () => { k.print(2.3, 0.28, 240, sign('Condenser', '', { bg: '#0b3438' }), 0, 0.06, r + 0.003); gauge(k, -1.6, 0.05, r - 0.02, 0.12, '\u00b0C', 0.8); wheel(k, 1.62, 0.02, r + 0.16, 0.14, S.enamelRed); k.rod([1.62, 0.02, r - 0.04], [1.62, 0.02, r + 0.16], 0.02, BRASS, 8); });
  });
}
/** Instruments on the north side, where people pass. */
function panel(k: Citadel): void {
  const [x0, y, z] = HANDS.rpm, x1 = HANDS.bearing[0], m = (x0 + x1) / 2; k.at(m, F, z - 0.06, 0, () => {
    for (const s of [-0.72, 0.72]) { k.turn([[0.12, 0], [0.12, 0.03], [0.05, 0.07], [0.04, 0.2], [0.04, 1.2]], TEAL_DARK, s, 0, -0.06, 18); } k.add(plate([[-0.95, 1.18], [0.95, 1.18], [0.95, 1.86], ...Array.from({ length: 13 }, (_, i): P2 => [0.95 * Math.cos((Math.PI * i) / 12), 1.86 + 0.2 * Math.sin((Math.PI * i) / 12)]), [-0.95, 1.86]], 0.07, 0.014), TEAL, 0, 0, -0.03);
    for (const [i, id] of (['rpm', 'load', 'oil', 'bearing'] as const).entries()) gauge(k, HANDS[id][0] - m, y, 0.04, HANDS[id][3], ['RPM x100', 'MW', 'OIL bar', 'BEARING \u00b0C'][i]!, [0.86, 0.9, 0.8, 0.7][i]!); k.print(1.3, 0.15, 360, sign('Clara', '', { bg: '#0f3f44' }), 0, 1.92, 0.042, 0, 0, 0, undefined, { r: 0.3 }); k.at(0, 0, 0.04, 0, () => mounted(k, 1.6, 0.18, 460, plaque('THE LAMP UNDER THE HOOD BLINKS WITH HER', ['much too fast to see, and so she seems to turn slowly']), 0, 1.31));
  });
}

// ---- what goes round (built about the shaft; index.ts places and turns it) -------------------------------------------------------------------
export function rotor(k: Citadel): void {
  const X = SET.wheel, at = (x: number): number => x - X, [a, b] = SET.hood; turned(k, [[0.085, at(a - 0.4)], [0.085, at(b + 0.5)]], STEEL, 0, 0, 0, { axis: 'x', seg: 30 });
  disc(k);
  // the coupling: two discs, eight bolts, and a stripe that winds along the shaft
  for (const x of [3.62, 3.82]) turned(k, [[0.08, at(x) - 0.12 * (x < 3.7 ? 1 : -0.0)], [0.15, at(x) - 0.1 * (x < 3.7 ? 1 : 0)], [0.17, at(x) - 0.03], [0.37, at(x) - 0.025], [0.385, at(x)], [0.385, at(x) + 0.05], [0.37, at(x) + 0.07], [0.17, at(x) + 0.075], [0.15, at(x) + 0.16], [0.08, at(x) + 0.18]], x < 3.7 ? COPPER : { ...S.enamelRed, r: 0.22 }, 0, 0, 0, { axis: 'x', seg: 48 }); for (const s of [-0.05, 0.28]) ring(k, 8, 0.29, at(3.62) + s, 0, 0, 'x', STEEL, 0.03);
  const stripe = (x0: number, x1: number, r: number, turns: number, w: number, s: Surf): void => { const n = Math.round(60 * turns), pos: number[] = [], nor: number[] = []; for (let i = 0; i < n; i++) { const P = (t: number, d: number): number[] => { const q = t * turns * Math.PI * 2; return [x0 + (x1 - x0) * t + d, r * Math.cos(q), r * Math.sin(q)]; }, p = [P(i / n, -w), P((i + 1) / n, -w), P((i + 1) / n, w), P(i / n, w)]; for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...p[j]!); nor.push(0, p[j]![1]! / r, p[j]![2]! / r); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); k.add(g, s); };
  stripe(at(2.95), at(3.48), 0.087, 1.6, 0.045, { ...S.enamelRed }); stripe(at(4.02), at(4.42), 0.087, 1.2, 0.045, { ...S.enamelRed });
  // generator end: spider and field poles, seen between the spokes; then slip rings and commutator
  for (const x of SET.gen) { turned(k, [[0.1, -0.05], [0.44, -0.04], [0.46, 0], [0.44, 0.04], [0.1, 0.05]], TEAL_DARK, at(x + (x < 5 ? 0.12 : -0.12)), 0, 0, { axis: 'x', seg: 36 }); for (let i = 0; i < 6; i++) k.add(block(-0.09, 0.3, -0.1, 0.09, 0.47, 0.1, 0.02).rotateX((i * Math.PI) / 3), COPPER, at(x + (x < 5 ? 0.1 : -0.1)), 0, 0); } turned(k, [[0.085, at(SET.gen[1] - 0.2)], [0.085, at(SET.exciter + 0.6)]], STEEL, 0, 0, 0, { axis: 'x', seg: 28 });
  const c = SET.exciter; turned(k, [[0.09, at(c) - 0.44], [0.27, at(c) - 0.43], [0.28, at(c) - 0.2], [0.09, at(c) - 0.19]], { ...COPPER, c: [0.45, 0.18, 0.08] }, 0, 0, 0, { axis: 'x', seg: 36 }); turned(k, [[0.1, at(c) - 0.09], [0.225, at(c) - 0.08], [0.23, at(c) - 0.07], [0.23, at(c) + 0.36], [0.225, at(c) + 0.37], [0.1, at(c) + 0.38]], COPPER, 0, 0, 0, { axis: 'x', seg: 48 }); for (let i = 0; i < 30; i++) k.many('segment', (g) => g.add(block(0, 0.224, -0.0035, 0.43, 0.2325, 0.0035, 0.001), S.bakeliteBlack), at(c) - 0.075, 0, 0, 0, [1, 1, 1], (i * Math.PI) / 15);
}
/** The wheel itself: hub, forty-eight blades twisted from root to tip, a shroud of brass. About x. */
function disc(k: Citadel): void {
  turned(k, [[0.09, -0.13], [0.2, -0.12], [0.34, -0.06], [0.4, -0.07], [0.4, 0.07], [0.34, 0.06], [0.2, 0.12], [0.09, 0.13]], STEEL, 0, 0, 0, { axis: 'x', seg: 44 }); ring(k, 12, 0.27, 0.075, 0, 0, 'x', BRASS, 0.018); for (let i = 0; i < 48; i++) k.many('blade', (g) => g.add(blade(), { c: [0.4, 0.41, 0.41], r: 0.34, m: 1, p: 60 }), 0, 0, 0, 0, [1, 1, 1], (i * Math.PI) / 24); turned(k, [[0.835, -0.07], [0.855, -0.075], [0.855, 0.075], [0.835, 0.07]], BRASS, 0, 0, 0, { axis: 'x', seg: 64 });
}
/** One blade standing along +y from the hub, a curved vane that turns as it rises. */
function blade(): THREE.BufferGeometry { const pos: number[] = [], id: number[] = [], nu = 5, nv = 7; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = j / nv, u = i / nu - 0.5, a = 0.35 + 0.75 * v, c = 0.125 - 0.02 * v, w = 0.02 * (1 - 4 * u * u); pos.push(u * c * Math.cos(a) + w * Math.sin(a), 0.39 + 0.45 * v, u * c * Math.sin(a) - w * Math.cos(a)); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; id.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(id); g.computeVertexNormals(); return g; }
/** The wheel she wore before this one, standing on a cradle where people come in: they may touch it. */
export function spare(k: Citadel): void {
  k.mood = { ambient: [0.95, 0.84, 0.66], haze: [0.045, 0.039, 0.027, 0.0045], env: 1.15 }; k.lamps.push(LIGHT.crown, LIGHT.rowS, LIGHT.rowN); const f = MACHINES.spare, x = (f.x0 + f.x1) / 2, z = (f.z0 + f.z1) / 2, y = 1.36; k.shade(f.x0, f.x1, f.z0, f.z1);
  k.box(f.x0 + 0.05, F, f.z0 + 0.05, f.x1 - 0.05, F + 0.24, f.z1 - 0.05, TILE, 0.02); k.box(f.x0, F + 0.22, f.z0, f.x1, F + 0.3, f.z1, S.slab, 0.02); k.at(x, F, z, 0, () => {
    for (const s of [-1, 1]) k.add(plate([[-0.62, 0.3], [0.62, 0.3], [0.62, 0.36], [0.42, 0.44], [0.13, y - 0.12], [0.1, y], [-0.1, y], [-0.13, y - 0.12], [-0.42, 0.44], [-0.62, 0.36]], 0.09, 0.014, [circle(0, 0.72, 0.13, 20)]).rotateY(Q), TEAL, s * 0.27 - 0.045, 0, 0); for (const q of [-0.5, 0.5]) k.rod([-0.3, 0.42, q], [0.3, 0.42, q], 0.025, BRASS, 10); k.at(0, y, 0, 0, () => { turned(k, [[0.07, -0.4], [0.075, -0.39], [0.075, 0.39], [0.07, 0.4], [0, 0.4]], STEEL, 0, 0, 0, { axis: 'x', seg: 28 }); disc(k); });
    for (const s of [1, -1]) k.at(0, 0, 0, s > 0 ? Q : -Q, () => k.at(0, 0.44, f.x1 - x - 0.12, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(-0.6), () => mounted(k, 0.84, 0.28, 520, plaque('HER FIRST WHEEL', ['Eight years, six thousand million turns. Do touch it.']), 0, 0))));
  });
}
/** Two brass balls on jointed arms, about the governor's own spindle. */
export function balls(k: Citadel): void {
  k.rod([0, 0, 0], [0, 0.62, 0], 0.016, STEEL, 12); k.turn([[0.05, 0.5], [0.055, 0.52], [0.05, 0.56], [0.02, 0.6], [0.026, 0.64], [0, 0.67]], BRASS, 0, 0, 0, 20); k.turn([[0.045, 0.1], [0.06, 0.12], [0.06, 0.16], [0.045, 0.18]], BRASS, 0, 0, 0, 20);
  for (const s of [-1, 1]) { k.rod([s * 0.04, 0.53, 0], [s * 0.3, 0.29, 0], 0.011, STEEL, 8); k.rod([s * 0.05, 0.14, 0], [s * 0.2, 0.385, 0], 0.009, STEEL, 8); k.add(new THREE.SphereGeometry(0.095, 28, 20), BRASS, s * 0.32, 0.27, 0); k.turn([[0.03, 0], [0.034, 0.012], [0.02, 0.03]], STEEL, s * 0.32, 0.355, 0, 12); }
}
