import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { PAT, S, block, plate, rivet, tint, type Surf } from '../bag';
import { SAGE, SAGE_DARK, STEEL, block2, gauge, ground, mould, rounded, steps, type Citadel, type V } from '../citadel/kit';
import type { PieceDef } from '../citadel/zones';
import { G, LAMP } from '../lodge/finish';
import { signboard } from '../lodge/kit';
import { planter } from '../lodge/props';
import { text } from '../print';
import type { Draw } from '../rooms/kit';
import { basket, folded, plant as potted, wool } from '../rooms/props';
import { emblem, letters } from './hall';
import { LOCK } from './patterns';
import { CHECK as K, DOORS, F, LINE, POOL as P, PRIV, STATION, TRAP, type PrivId } from './plan';
import { LIGHT } from './shape';

/** The water that keeps the air out, the glass room on its far side where a kind old machine makes sure of a person, and the steel room that lets people out. */
export const BRONZE: Surf = { c: [0.3, 0.215, 0.125], r: 0.34, m: 0.95, p: LOCK.bronze }, HULL: Surf = { c: [0.31, 0.385, 0.28], r: 0.45, m: 0.05, p: LOCK.hull };
const TILE: Surf = { c: [0.74, 0.74, 0.66], r: 0.2, m: 0, p: LOCK.pool }, CREAM: Surf = { c: [0.7, 0.62, 0.46], r: 0.24, m: 0, p: PAT.paint };
const [X0, X1, X2, X3] = P.x, [Z0, Z1] = P.z, GZ = 45.4, HOOD_X1 = K.x0 - 0.12, HOOD_H = 2.05;
const LINEAR: Surf = { c: [0.72, 1, 0.88], r: 0.4, m: 0, e: 2.6, p: PAT.lit };

export function pool(k: Citadel): void {
  k.mood = { ambient: [0.78, 0.7, 0.56], haze: [0.045, 0.038, 0.028, 0.0035], env: 0.95 }; k.lamps.push(LIGHT.skyN, LIGHT.skyS);
  channel(k); glassRoom(k); machine(k);
  k.lamp(80.2, P.face - 0.42, P.zc, 5.2, { reach: 3.6, color: [0.6, 1, 0.86], to: [84.8, P.face - 0.42, P.zc] }); k.lamp(80.7, F + 1.75, 46.0, 6, { reach: 3.6, color: LAMP }); k.lamp(85.5, F + 2.35, 46.3, 5.5, { reach: 3.8, color: LAMP });
  k.lamp(85.05, F + 2.55, 50.2, 9, { reach: 4.6, color: [1, 0.8, 0.56], cut: 0.05 }); k.lamp(85.05, F + 1.55, 52.3, 3.4, { reach: 2.6, color: [1, 0.72, 0.42], cut: 0.05 }); k.lamp(86.0, F + 2.6, LINE, 7, { reach: 6, color: [0.9, 1, 0.88] });
}
/** Seven steps down, a dip under the wall, seven up; small tiles, light along both sides under the water, rails to hold all the way. */
function channel(k: Citadel): void {
  const w = Z1 - Z0; for (const [x, ry] of [[X1, Math.PI], [X2, 0]] as const) k.at(x, P.floor, P.zc, ry, () => steps(k, X1 - X0, P.deep, w, 7, TILE, { c: [0.66, 0.72, 0.62], r: 0.3, m: 0, p: LOCK.pool }, null));
  ground(k, X1 - 0.02, X2 + 0.02, Z0, Z1, P.floor, TILE); k.face([X0, P.floor, Z0], [X3, P.floor, Z0], [X3, F + 0.02, Z0], [X0, F + 0.02, Z0], TILE, X0, P.floor); k.face([X3, P.floor, Z1], [X0, P.floor, Z1], [X0, F + 0.02, Z1], [X3, F + 0.02, Z1], TILE, -X3, P.floor);
  // curb on the glass side with ferns on it, a parapet on the other; rounded tile on both
  k.add(block(X0, F - 0.05, GZ + 0.05, X3, F + 0.36, Z0, 0.04), TILE); k.add(block(X0 + 0.34, F - 0.05, Z1, X3 - 0.42, F + 0.86, Z1 + 0.2, 0.05), TILE); k.box(X0 + 0.32, F + 0.86, Z1 - 0.02, X3 - 0.4, F + 0.9, Z1 + 0.22, G.oakS, 0.014);
  k.at((X0 + X1) / 2, F + 0.33, GZ + 0.2, 0, () => planter(k, 1.9, 0.24, 0.14, 0.5, TILE)); k.at(X3 - 0.75, F + 0.36, GZ + 0.2, 0, () => { basket(k, -0.42, 0, 0, 0.15, 0.17); folded(k, 0.05, 0, 0, 0.36, 0.24, 4, S.linen, 0.05); potted(k, 0.5, 0, 0, 0.42, 1, G.cream); });
  for (const z of [Z0 + 0.012, Z1 - 0.012]) { const s = z < P.zc ? 1 : -1; for (const [a, b] of [[X0 + 0.55, X1 + 0.1], [X1 + 0.16, X2 - 0.16], [X2 - 0.1, X3 - 0.55]] as const) { k.box(a, P.face - 0.3, z - s * 0.012, b, P.face - 0.255, z + s * 0.012, LINEAR, 0.004); k.box(a - 0.02, P.face - 0.318, z - s * 0.012, b + 0.02, P.face - 0.302, z + s * 0.02, G.brass, 0.003); }
    // rails: one straight brass line down, under, and up
    const q = z + s * 0.085, h = 0.94, pts: V[] = [[X0 - 0.12, F + h, q], [X0, F + h, q], [X1 - 0.18, P.face + 0.2, q], [X1 + 0.02, P.face - 0.52, q], [X2 - 0.02, P.face - 0.52, q], [X2 + 0.18, P.face + 0.2, q], [X3, F + h, q], [X3 + 0.12, F + h, q]]; k.pipe(pts, 0.021, G.brass, 0.14, 12); for (const i of [1, 3, 4, 6]) { const p = pts[i]!; k.rod([p[0], p[1], p[2]], [p[0], p[1], z], 0.009, G.brass, 8); k.turn([[0.034, 0], [0.036, 0.006], [0.018, 0.014], [0, 0.014]], G.brass, p[0], p[1], z, 14, s * Math.PI / 2); } for (const x of [X0 - 0.12, X3 + 0.12]) k.rod([x, F, q], [x, F + h, q], 0.019, G.brass, 10); }
  // the hood: a body of tile that comes down into the water; glass lenses in its belly
  const [h0, , dip] = P.hood, y0 = F - dip, y1 = F + HOOD_H; k.add(block(h0, y0, GZ + 0.03, HOOD_X1, y1, Z1 + 0.2, 0.09), TILE); k.box(h0 - 0.03, y1 - 0.02, GZ + 0.02, HOOD_X1 + 0.03, y1 + 0.05, Z1 + 0.23, BRONZE, 0.014);
  for (let i = 0; i < 3; i++) for (const z of [P.zc - 0.42, P.zc + 0.42]) k.at(h0 + 0.36 + i * 0.55, y0 + 0.004, z, 0, () => { k.add(new THREE.CircleGeometry(0.15, 26).rotateX(Math.PI / 2), { ...LINEAR, e: 1.5 }, 0, -0.012, 0); k.add(new THREE.TorusGeometry(0.16, 0.018, 8, 28).rotateX(Math.PI / 2), G.brass, 0, -0.006, 0); });
  k.box(h0 - 0.012, F + 0.16, Z0 + 0.1, h0 + 0.01, F + 0.19, Z1 - 0.1, { c: LAMP, r: 0.5, m: 0, e: 3 }, 0.003);
  k.at(h0 - 0.002, F, P.zc, -Math.PI / 2, () => { k.box(-0.82, 0.52, 0, 0.82, 1.86, 0.03, BRONZE, 0.012); k.print(1.56, 1.26, 330, seal, 0, 1.19, 0.032, 0, 0, 0, undefined, { r: 0.34 }); for (const x of [-0.76, 0.76]) for (const y of [0.58, 1.8]) k.add(rivet(0.016), G.brass, x, y, 0.03); });
  k.at(HOOD_X1 + 0.002, F, P.zc, Math.PI / 2, () => { k.print(1.3, 0.2, 330, letters('AND BREATHE', '#5a6e55'), 0, 1.35, 0.006, 0, 0, 0, undefined, { r: 0.6 }); k.print(0.34, 0.34, 330, emblem('#a8864a'), 0, 1.7, 0.006, 0, 0, 0, undefined, { r: 0.4, m: 0.3 }); });
}
/** How it works, for whoever stands at the top of the steps. */
const seal: Draw = (g, w, h) => {
  g.fillStyle = '#22362b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9a552'; g.lineWidth = h * 0.008; g.strokeRect(w * 0.025, h * 0.03, w * 0.95, h * 0.94); text(g, 'The Water Trap', w / 2, h * 0.13, h * 0.12, '#efe3c2', { weight: 600, spacing: 0.02, max: w * 0.9 });
  const X = (v: number): number => w * (0.1 + 0.8 * v), Y = (v: number): number => h * (0.3 + 0.36 * v); const u = (y: number): void => { g.beginPath(); g.moveTo(X(0), Y(y)); g.lineTo(X(0.12), Y(y)); g.bezierCurveTo(X(0.25), Y(y), X(0.27), Y(1), X(0.38), Y(1)); g.lineTo(X(0.62), Y(1)); g.bezierCurveTo(X(0.73), Y(1), X(0.75), Y(y), X(0.88), Y(y)); g.lineTo(X(1), Y(y)); };
  g.save(); u(0.24); g.lineTo(X(1), Y(1.1)); g.lineTo(X(0), Y(1.1)); g.clip(); g.restore(); g.fillStyle = '#5fa595'; g.beginPath(); g.moveTo(X(0.135), Y(0.36)); g.bezierCurveTo(X(0.25), Y(0.4), X(0.27), Y(1), X(0.38), Y(1)); g.lineTo(X(0.62), Y(1)); g.bezierCurveTo(X(0.73), Y(1), X(0.75), Y(0.4), X(0.865), Y(0.36)); g.closePath(); g.fill();
  g.fillStyle = '#22362b'; g.beginPath(); g.moveTo(X(0.4), Y(-0.1)); g.lineTo(X(0.6), Y(-0.1)); g.lineTo(X(0.6), Y(0.56)); g.quadraticCurveTo(X(0.5), Y(0.62), X(0.4), Y(0.56)); g.fill(); g.strokeStyle = '#efe3c2'; g.lineWidth = h * 0.011; u(0.24); g.stroke(); g.beginPath(); g.moveTo(X(0.4), Y(-0.08)); g.lineTo(X(0.4), Y(0.55)); g.quadraticCurveTo(X(0.5), Y(0.62), X(0.6), Y(0.55)); g.lineTo(X(0.6), Y(-0.08)); g.stroke();
  text(g, 'THEIR AIR', X(0.19), Y(0.06), h * 0.045, '#d9b36a', { spacing: 0.12 }); text(g, 'OURS', X(0.81), Y(0.06), h * 0.045, '#d9b36a', { spacing: 0.12 }); text(g, 'Water in the bend: no air can pass. You can.', w / 2, h * 0.77, h * 0.052, '#efe3c2', { weight: 500, spacing: 0.01, max: w * 0.88 }); text(g, 'HOLD THE RAIL   BREATHE IN   THREE STEPS UNDER', w / 2, h * 0.87, h * 0.048, '#d9b36a', { spacing: 0.08, max: w * 0.9 });
};
const post = (k: Citadel, x: number, z: number, y0: number, y1: number, w = 0.06): void => { k.box(x - w, F + y0, z - w, x + w, F + y1, z + w, BRONZE, 0.012); };
/** Bronze and glass between the dirty zone and the ring of the arch: one sees the ring through it from the door. */
function glassRoom(k: Citadel): void {
  const D = DOORS.dry, h = K.h, xm = 83.5, zn = K.z1, d0 = D.at - D.w / 2, d1 = D.at + D.w / 2; ground(k, D.p0 - 0.1, 86.45, K.z0 - 0.02, K.z1, F + 0.004, { c: [0.5, 0.52, 0.44], r: 0.34, m: 0, p: LOCK.pool }); ground(k, X3, 86.45, GZ, K.z0, F + 0.004, TILE); ground(k, 77.95, X0, GZ, Z1 + 0.2, F + 0.004, TILE);
  for (const [a, b] of [[K.z0, d0 - 0.09], [d1 + 0.09, zn]] as const) { k.add(block(D.p0 + 0.06, F, a, D.p1 - 0.06, F + 1.08, b, 0.03), TILE); k.box(D.p0 + 0.02, F + 1.08, a, D.p1 - 0.02, F + 1.13, b, BRONZE, 0.012); k.box(D.p0 + 0.03, F, a, D.p1 - 0.03, F + 0.14, b, SAGE_DARK, 0.01); }
  for (const z of [K.z0 + 0.02, 49.2, d0 - 0.06, d1 + 0.06, zn - 0.05]) post(k, xm, z, z > d0 - 0.1 && z < d1 + 0.1 ? 0 : 1.08, h, z > d0 - 0.1 && z < d1 + 0.1 ? 0.085 : 0.05);
  k.box(xm - 0.1, F + D.h, d0 - 0.12, xm + 0.1, F + D.h + 0.14, d1 + 0.12, BRONZE, 0.016); k.box(D.p0, F - 0.01, d0, D.p1, F + 0.014, d1, STEEL, 0.004); k.at(xm - 0.102, F, D.at, -Math.PI / 2, () => k.print(1.3, 0.11, 420, signboard('Small ones, old ones, stretchers'), 0, D.h + 0.07, 0.0)); k.at(xm + 0.102, F, D.at, Math.PI / 2, () => k.print(1.3, 0.11, 420, signboard('The dry way'), 0, D.h + 0.07, 0.0));
  // roof: ribs like the hall's, small; rails along every edge
  for (const z of [GZ + 0.06, K.z0 + 0.02, 49.2, 51.2, zn - 0.05]) k.box(xm - 0.05, F + h - 0.05, z - 0.045, 86.4, F + h + 0.05, z + 0.045, BRONZE, 0.012); for (const x of [xm, 86.34]) k.box(x - 0.055, F + h - 0.06, GZ, x + 0.055, F + h + 0.06, zn, BRONZE, 0.014); post(k, xm, GZ + 0.07, HOOD_H, h, 0.05);
  // closes the ring's shoulders behind it, and the strip over the low wall to the north
  { const s: Surf = { c: [0.7, 0.68, 0.61], r: 0.3, m: 0, p: LOCK.panel }, x = 86.44, a = LINE - DOORS.d2.w / 2, b = LINE + DOORS.d2.w / 2, q = (z0: number, z1: number, y0: number, y1: number): void => k.face([x, F + y0, z0], [x, F + y0, z1], [x, F + y1, z1], [x, F + y1, z0], s, z0, y0); q(GZ, a, 0, h); q(b, zn, 0, h); q(a, b, DOORS.d2.h, h); }
  k.box(83.4, F + 2.4, zn - 0.09, 86.44, F + 2.47, zn - 0.01, BRONZE, 0.01);
  // where the towels are, a mat, a drain
  k.at(84.0, F, 48.55, Math.PI / 2, () => { k.rod([-0.42, 0.92, 0.06], [0.42, 0.92, 0.06], 0.014, G.brass, 10); for (const x of [-0.36, 0.36]) k.rod([x, 0.92, -0.02], [x, 0.92, 0.06], 0.01, G.brass, 8); for (let i = 0; i < 2; i++) k.box(-0.33 + i * 0.36, 0.4, 0.045, -0.05 + i * 0.36, 0.93, 0.085, [S.linen, wool(1)][i]!, 0.014); }); k.box(X3 + 0.12, F + 0.004, Z0 + 0.15, X3 + 0.34, F + 0.014, Z1 - 0.1, { c: [0.42, 0.42, 0.4], r: 0.35, m: 0.8, p: LOCK.grating }, 0.003);
  k.flat(1.0, 1.0, 220, (g, w, H) => { g.strokeStyle = '#a8864a'; g.lineWidth = w * 0.02; g.beginPath(); g.arc(w / 2, H / 2, w * 0.46, 0, 7); g.stroke(); g.lineWidth = w * 0.014; for (const s of [-1, 1]) { g.save(); g.translate(w / 2 + s * w * 0.14, H * 0.5); g.beginPath(); g.ellipse(0, -H * 0.06, w * 0.065, H * 0.13, 0.12 * s, 0, 7); g.stroke(); g.beginPath(); g.ellipse(-s * w * 0.01, H * 0.15, w * 0.05, H * 0.055, 0, 0, 7); g.stroke(); g.restore(); } }, STATION.check[0], F + 0.009, 51.45, 0);
  button(k, 'check', () => { k.box(-0.11, -0.2, -0.05, 0.11, 0.2, -0.004, BRONZE, 0.012); });
}
/** A cabinet of cream enamel and brass, two metres high, with one eye. What lights up in it is index.ts's. */
function machine(k: Citadel): void {
  const x = STATION.check[0], D = 0.43; k.at(x, F, K.z1, Math.PI, () => {
    k.shade(-0.78, 0.78, 0, D + 0.05); const s = rounded(-0.76, 0, 0.76, 2.28, 0.2, 8).map(([a, b]): P2 => [a, Math.max(0, b)]); k.add(plate(s, D, 0.045), CREAM); k.box(-0.77, 0, 0, 0.77, 0.2, D + 0.02, SAGE_DARK, 0.02); for (const y of [0.98, 2.1]) k.box(-0.765, y, 0.02, 0.765, y + 0.022, D + 0.012, G.brass, 0.005);
    k.add(plate(rounded(-0.62, 0.3, 0.62, 0.92, 0.06, 5), 0.02, 0.006), SAGE, 0, 0, D); for (let i = 0; i < 9; i++) k.box(-0.42 + i * 0.105, 0.42, D + 0.018, -0.36 + i * 0.105, 0.8, D + 0.03, i % 2 ? G.brass : S.bakeliteBlack, 0.004); // where it listens for breath
    const y = STATION.check[1]; for (const [r, d, m] of [[0.3, 0.03, SAGE_DARK], [0.26, 0.065, G.brass], [0.205, 0.05, S.bakeliteBlack], [0.17, 0.085, G.brass]] as const) k.turn([[0, 0], [r, 0], [r + 0.004, d * 0.5], [r - 0.018, d], [r - 0.05, d], [r - 0.055, d * 0.6], [0, d * 0.6]], m, 0, y, D, 40, Math.PI / 2); for (let i = 0; i < 12; i++) k.add(rivet(0.009), STEEL, 0.282 * Math.cos(i * 0.5236), y + 0.282 * Math.sin(i * 0.5236), D + 0.03);
    gauge(k, -0.55, 1.94, D, 0.1, 'WARM', 0.86); gauge(k, 0.55, 1.94, D, 0.1, 'PULSE', 0.9); k.print(0.72, 0.13, 420, signboard('Human Check', 'LOOK HERE. BE YOURSELF.'), 0, 1.955, D + 0.004);
    k.add(plate(rounded(-0.5, 1.03, 0.5, 1.19, 0.03, 4), 0.02, 0.006), S.bakeliteBlack, 0, 0, D); k.add(plate(rounded(-0.53, 1.0, 0.53, 1.22, 0.04, 4), 0.012, 0.004), G.brass, 0, 0, D - 0.002); // the readout's frame
    for (const s of [-1, 1]) { k.turn([[0.05, 0], [0.052, 0.012], [0.04, 0.03], [0.036, 0.05], [0, 0.056]], s < 0 ? S.bakelite : G.brass, s * 0.52, 1.36, D, 22, Math.PI / 2); k.turn([[0.03, 0], [0.032, 0.012], [0.012, 0.03], [0, 0.03]], G.brass, s * 0.52, 1.6, D, 18, Math.PI / 2); k.add(new THREE.LatheGeometry([[0.12, 0], [0.13, 0.03], [0.1, 0.09], [0.05, 0.13], [0, 0.14]].map(([r, v]) => new THREE.Vector2(r!, v!)), 26), G.brass, s * 0.5, 2.27, D / 2); }
    k.print(0.94, 0.1, 460, letters('THIS MACHINE STANDS ALONE. IT IS CONNECTED TO NOTHING.', '#efe3c2'), 0, 0.86, D + 0.0215); k.at(0.98, 0, 0, 0, () => k.print(0.34, 0.46, 420, known, 0, 1.62, 0.006));
    k.at(-1.02, 0, 0, 0, () => { k.rod([0, 0, 0.16], [0, 1.0, 0.16], 0.012, G.brass, 8); potted(k, 0, 1.0, 0.16, 0.34, 0, G.cream); k.turn([[0.09, 0.98], [0.1, 1.0], [0, 1.0]], G.brass, 0, 0, 0.16, 18); k.turn([[0.12, 0], [0.12, 0.012], [0.02, 0.03]], G.brass, 0, 0, 0.16, 20); });
  });
}
const known: Draw = (g, w, h) => { g.fillStyle = '#ece4cd'; g.fillRect(0, 0, w, h); text(g, 'WHAT IT LOOKS FOR', w / 2, h * 0.1, h * 0.06, '#5a4a30', { spacing: 0.08, max: w * 0.88 }); g.textAlign = 'left'; ['Warm skin', 'Breath', 'A heart, from afar', 'A face', 'Pupils that shrink'].forEach((s, i) => { const y = h * (0.24 + i * 0.13); g.fillStyle = '#c98a34'; g.beginPath(); g.arc(w * 0.14, y, h * 0.018, 0, 7); g.fill(); text(g, s, w * 0.22, y, h * 0.062, '#2a251c', { align: 'left', weight: 500, spacing: 0.01, max: w * 0.7 }); }); text(g, 'It keeps nothing.', w / 2, h * 0.9, h * 0.055, '#5a4a30', { weight: 500, spacing: 0.01 }); };
/** The button beside the glass: brass ring, ivory cap, enamel plate. */
export function button(k: Citadel, id: PrivId, back?: () => void): void { const { at: [x, h, z], ry } = PRIV[id]; k.at(x, F + h, z, ry, () => { back?.(); k.add(plate(rounded(-0.085, -0.15, 0.085, 0.1, 0.025, 4), 0.012, 0.004), SAGE_DARK); k.turn([[0.052, 0.01], [0.054, 0.02], [0.046, 0.032], [0.036, 0.032], [0.034, 0.016]], G.brass, 0, 0.02, 0, 26, Math.PI / 2); k.turn([[0.031, 0.01], [0.031, 0.026], [0.024, 0.034], [0, 0.036]], S.china, 0, 0.02, 0, 22, Math.PI / 2); k.print(0.14, 0.036, 700, letters('PRIVACY', '#efe3c2'), 0, -0.095, 0.0145); }); }

/** Two by two metres of riveted plate round the door that only lets people out. */
export function trap(k: Citadel): void {
  k.mood = { ambient: [0.7, 0.62, 0.5], haze: [0.045, 0.038, 0.028, 0.0035], env: 0.95 }; k.lamps.push(LIGHT.skyS, LIGHT.skyN); const T = TRAP, D = DOORS.trap, t = T.wall, h = T.h, x0 = T.x0 - t, x1 = T.x1 + t, z0 = D.p0, z1 = 45.02, xc = D.at, w = D.w / 2;
  for (const [a, b] of [[x0, T.x0], [T.x1, x1]] as const) { k.box(a, F, z0, b, F + h, z1, HULL, 0.02); const o = a === x0 ? a : b, s = a === x0 ? -1 : 1; for (let i = 0; i < 4; i++) { const z = z0 + 0.16 + (i * (z1 - z0 - 0.32)) / 3; k.add(block(o, F, z - 0.055, o + s * 0.1, F + h + 0.1, z + 0.055, 0.02), HULL); k.box(o + s * 0.095, F + 0.02, z - 0.03, o + s * 0.112, F + h, z + 0.03, BRONZE, 0.005); for (let q = 0; q < 9; q++) for (const e of [-0.1, 0.1]) k.many('trapRivet', (r) => r.add(rivet(0.018), STEEL), o + s * 0.002, F + 0.14 + q * 0.27, z + e, s * Math.PI / 2); } }
  for (const [a, b] of [[x0, xc - w], [xc + w, x1]] as const) k.box(a, F, z0, b, F + h, D.p1, HULL, 0.015); k.box(xc - w - 0.02, F + D.h, z0, xc + w + 0.02, F + h, D.p1, HULL, 0.015); k.add(block(x0 - 0.06, F + h, z0 - 0.05, x1 + 0.06, F + h + 0.16, z1, 0.05), HULL); for (let i = 0; i < 9; i++) k.add(rivet(0.022), STEEL, x0 + 0.14 + (i * (x1 - x0 - 0.28)) / 8, F + h + 0.08, z0 - 0.05, Math.PI);
  // its mouth: a bronze collar, a rail for the leaf, the name over it
  k.at(xc, F, z0, Math.PI, () => { const p: V[] = [[-w, 0, 0], [-w, D.h, 0], [w, D.h, 0], [w, 0, 0]]; mould(k, p.map(([a, b]): V => [a + Math.sign(a) * 0.05, b ? b + 0.05 : 0, 0]), () => [0, 0, 1], (i) => (i === 0 ? [-1, 0, 0] : i === 3 ? [1, 0, 0] : i === 1 ? [-0.707, 0.707, 0] : [0.707, 0.707, 0]), block2(0.1, 0.05, 0.014), BRONZE); k.box(-w - 0.2, D.h + 0.115, 0.02, w + 1.36, D.h + 0.165, 0.11, STEEL, 0.008); k.print(1.5, 0.2, 330, signboard('Out Only', 'ONE DOOR AT A TIME'), 0, D.h + 0.33, 0.056); });
  // inside: pale enamel, a bench rail to hold, a strip of warm light round the head, another eye
  const IN: Surf = { c: [0.66, 0.62, 0.51], r: 0.3, m: 0, p: LOCK.panel }; k.face([T.x0 + 0.004, F, T.z1], [T.x0 + 0.004, F, T.z0], [T.x0 + 0.004, F + h, T.z0], [T.x0 + 0.004, F + h, T.z1], IN, 0); k.face([T.x1 - 0.004, F, T.z0], [T.x1 - 0.004, F, T.z1], [T.x1 - 0.004, F + h, T.z1], [T.x1 - 0.004, F + h, T.z0], IN, 0); k.face([T.x0, F + h - 0.004, T.z0], [T.x1, F + h - 0.004, T.z0], [T.x1, F + h - 0.004, T.z1], [T.x0, F + h - 0.004, T.z1], IN); ground(k, T.x0, T.x1, z0, T.z1, F + 0.006, { c: [0.155, 0.2, 0.15], r: 0.6, m: 0, p: LOCK.studs });
  for (const x of [T.x0 + 0.02, T.x1 - 0.02]) { const s = x < xc ? 1 : -1; k.box(x, F + h - 0.2, T.z0 + 0.1, x + s * 0.03, F + h - 0.165, T.z1 - 0.12, { c: LAMP, r: 0.5, m: 0, e: 3.4 }, 0.004); k.rod([x + s * 0.06, F + 0.95, T.z0 + 0.2], [x + s * 0.06, F + 0.95, T.z1 - 0.3], 0.018, G.brass, 10); for (const z of [T.z0 + 0.3, T.z1 - 0.4]) k.rod([x, F + 0.95, z], [x + s * 0.06, F + 0.95, z], 0.01, G.brass, 8); }
  k.at(T.x1, F, 44.3, -Math.PI / 2, () => { k.add(plate(rounded(-0.3, 1.18, 0.3, 1.98, 0.08, 5), 0.07, 0.02), CREAM); for (const [r, d, m] of [[0.17, 0.02, SAGE_DARK], [0.145, 0.05, G.brass], [0.11, 0.04, S.bakeliteBlack]] as const) k.turn([[0, 0], [r, 0], [r, d], [r - 0.03, d], [r - 0.034, d * 0.5], [0, d * 0.5]], m, 0, 1.68, 0.07, 32, Math.PI / 2); k.print(0.5, 0.1, 420, signboard('Stand still'), 0, 1.3, 0.074); });
  k.lamp(xc, F + 2.2, 44.1, 5, { reach: 2.7, color: LAMP, cut: 0.05 }); k.lamp(xc, F + 2.9, 42.2, 5, { reach: 3.6, color: LAMP });
}
/** Leaf of the steel room, ribbed plate with a round light in it; middle at floor level, concourse side -z. */
export function trapLeaf(k: Citadel): void {
  const w = 0.7, h = DOORS.trap.h + 0.04; k.add(block(-w, 0.015, -0.04, w, h, 0.04, 0.015), HULL); for (const s of [0, Math.PI]) k.at(0, 0, 0, s, () => { for (const y of [0.24, 0.98, 1.98]) k.box(-w + 0.03, y - 0.05, 0.035, w - 0.03, y + 0.05, 0.066, HULL, 0.012); for (const x of [-w + 0.07, w - 0.07]) k.box(x - 0.045, 0.05, 0.035, x + 0.045, h - 0.05, 0.062, BRONZE, 0.01); for (let i = 0; i < 6; i++) for (const y of [0.24, 0.98, 1.98]) k.many('leafRivet', (b) => b.add(rivet(0.013), STEEL), -0.5 + i * 0.2, y, 0.066); k.turn([[0.21, 0], [0.22, 0.02], [0.19, 0.04], [0.16, 0.04], [0.155, 0.01]], BRONZE, 0, 1.5, 0.035, 34, Math.PI / 2); k.add(new THREE.CircleGeometry(0.158, 28), { c: [1, 0.82, 0.58], r: 0.25, m: 0, e: 0.8, p: PAT.lit }, 0, 1.5, 0.045); k.rod([0.46, 0.62, 0.11], [0.46, 1.24, 0.11], 0.016, G.brass, 10); for (const y of [0.67, 1.19]) k.rod([0.46, y, 0.05], [0.46, y, 0.11], 0.011, G.brass, 8); });
}
/** Leaf of the dry door: sage steel with a pane, wide enough for four people and a stretcher. Its thickness along x. */
export function dryLeaf(k: Citadel): void {
  const w = DOORS.dry.w / 2 + 0.05, h = DOORS.dry.h; k.at(0, 0, 0, -Math.PI / 2, () => { k.add(block(-w, 0.02, -0.035, w, h, 0.035, 0.015), SAGE); for (const s of [0, Math.PI]) k.at(0, 0, 0, s, () => { k.box(-w + 0.04, 0.05, 0.03, w - 0.04, 0.3, 0.045, G.brass, 0.006); k.box(-w + 0.05, 0.36, 0.03, w - 0.05, 0.92, 0.046, tint(SAGE, 1.25), 0.012); k.box(-w + 0.05, 0.98, 0.03, w - 0.05, 2.08, 0.046, tint(SAGE, 1.1), 0.012); k.print(0.9, 0.42, 360, stretcher, 0, 1.62, 0.0475); k.print(1.1, 0.14, 420, signboard(s ? 'After the check' : 'Opens from the other side'), 0, 1.2, 0.0475); k.rod([0.55, 0.85, 0.1], [0.55, 1.35, 0.1], 0.016, G.brass, 10); for (const y of [0.9, 1.3]) k.rod([0.55, y, 0.04], [0.55, y, 0.1], 0.01, G.brass, 8); }); });
}
const stretcher: Draw = (g, w, h) => { g.strokeStyle = '#efe3c2'; g.fillStyle = '#efe3c2'; g.lineWidth = h * 0.05; g.lineCap = 'round'; const m = (x: number, s: number): void => { g.beginPath(); g.arc(x, h * (0.96 - 0.78 * s), h * 0.075 * s, 0, 7); g.fill(); g.beginPath(); g.moveTo(x, h * (0.96 - 0.62 * s)); g.lineTo(x, h * (0.96 - 0.3 * s)); g.moveTo(x, h * (0.96 - 0.3 * s)); g.lineTo(x - h * 0.08 * s, h * 0.95); g.moveTo(x, h * (0.96 - 0.3 * s)); g.lineTo(x + h * 0.08 * s, h * 0.95); g.stroke(); }; m(w * 0.12, 1); m(w * 0.66, 1); g.beginPath(); g.moveTo(w * 0.14, h * 0.6); g.lineTo(w * 0.64, h * 0.6); g.stroke(); g.beginPath(); g.arc(w * 0.22, h * 0.5, h * 0.06, 0, 7); g.fill(); g.lineWidth = h * 0.1; g.beginPath(); g.moveTo(w * 0.3, h * 0.52); g.lineTo(w * 0.56, h * 0.53); g.stroke(); g.lineWidth = h * 0.05; m(w * 0.82, 0.62); m(w * 0.94, 0.94); g.beginPath(); g.moveTo(w * 0.85, h * 0.66); g.lineTo(w * 0.91, h * 0.62); g.stroke(); };
export const POOL_PIECES: Record<string, PieceDef> = {
  'lock.pool': { sheet: 1536, build: pool }, 'lock.trap': { sheet: 768, build: trap }, 'lock.trapdoor': { sheet: 128, build: trapLeaf, host: 'lock.trap' }, 'lock.dry': { sheet: 768, build: dryLeaf, host: 'lock.pool' },
};
