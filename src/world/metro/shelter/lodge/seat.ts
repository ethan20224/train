import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { S, block, plate, tint, turn } from '../bag';
import { arch, inward, mould, patch, type V } from '../citadel/kit';
import { cushion } from '../rooms/cloth';
import { openBook } from '../rooms/command';
import { framed } from '../rooms/entrance';
import { sheetOfPaper, type P3 } from '../rooms/kit';
import { books, mug, pillow, plant, wool } from '../rooms/props';
import { D, G, LAMP } from './finish';
import { lightWindow, sconce, type Lodge } from './kit';
import { SEAT } from './plan';
import { curtain, thrown } from './props';

/** A cat asleep, tail over nose, about 0.36 m across. */
function cat(k: Lodge, c: P3): void {
  const f = { c, r: 0.97, m: 0, p: 19 } as const, ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, s: typeof f = f): void => k.add(new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz), s, x, y, z);
  ball(0.13, 0, 0.075, 0, 1.18, 0.66, 0.96); ball(0.1, -0.075, 0.085, 0.02, 1, 0.8, 1.05); ball(0.066, 0.125, 0.082, 0.085, 1.05, 0.88, 0.98); for (const q of [-1, 1]) k.add(new THREE.ConeGeometry(0.026, 0.05, 6), f, 0.122 + q * 0.024, 0.148, 0.08 - q * 0.03, 0, 0, 0); ball(0.03, 0.172, 0.068, 0.112, 1, 0.75, 1, { ...f, c: [c[0] * 1.9 + 0.08, c[1] * 2.6 + 0.08, c[2] * 4 + 0.08] } as unknown as typeof f); for (let i = 0; i < 6; i++) k.add(new THREE.TorusGeometry(0.128 - 0.004 * Math.abs(i - 2), 0.0055, 5, 18, 2.4).rotateZ(0.37), tint(f, 0.45), -0.09 + i * 0.034, 0.03, 0, Math.PI / 2);
  const pts: P3[] = []; for (let i = 0; i <= 8; i++) { const a = 2.7 - i * 0.29; pts.push([0.165 * Math.cos(a) * 1.05, 0.035 + 0.006 * Math.sin(i), 0.15 * Math.sin(a)]); } k.pipe(pts, 0.02, tint(f, 0.8), 0.05, 8); ball(0.012, 0.128, 0.066, 0.14, 1.2, 0.8, 0.8, { ...f, c: [0.3, 0.13, 0.1] } as unknown as typeof f);
}
/**
 * The window seat on the main street: a nook of oak let into the wall, arched toward the street, 2.2 m under its boards, a lit window at its back and
 * the fountain and the tree in view from the cushions. In the wall's frame: x along it, +z into the street, centred on the origin.
 */
export function windowSeat(k: Lodge): void {
  const w = SEAT.x1 - SEAT.x0, x = w / 2, i = x - 0.09, out = 44.4 - SEAT.z, back = -SEAT.deep, h = SEAT.h, top = h + 0.36, o = G.oakS;
  k.shade(-x, x, 0, out, 0.7);
  // back wall round the window, cheeks, boards overhead bent to the arch
  const ww = 1.75, sill = 0.98, wh = 1.0, q = ww / 2, face = (a: number, b: number, c: number, d: number, s = D.roseLime as typeof D.roseLime | typeof G.oakBead): void => k.face([a, c, back], [b, c, back], [b, d, back], [a, d, back], s, a + 9, c);
  face(-i, i, 0.4, sill, G.oakBead); face(-i, -q, sill, h); face(q, i, sill, h); face(-q, q, sill + wh, h);
  const before = k.lamps.length; k.at(0, 0, back, 0, () => lightWindow(k, { side: 's', at: 0, w: ww, sill, h: wh, cloth: G.checkRust, hem: G.linenCloth, power: 0.8 }, 52.4)); for (const l of k.lamps.splice(before)) k.glows.push(l); // the street has as many lamps as its light can take: this one only warms the boards
  for (const s of [-1, 1]) { k.box(s * i, 0, back, s * x, top - 0.06, out, G.oakV, 0.012); k.box(s * (i - 0.012), 0.62, back + 0.1, s * i, 1.9, out - 0.1, tint(G.oakV, 1.12), 0.01); k.box(s * (i - 0.02), 1.9, back, s * i, 1.96, out, o, 0.006); }
  const line = arch(i, h - 0.62, h - 0.02, 26, false, 2.3), inn = inward(line); patch(k, line.length - 1, 1, (u, v) => { const [a, b] = line[Math.round(u * (line.length - 1))]!; return [a, b, back + (out - back - 0.03) * v]; }, G.oakBead, (u, v) => [u * 3.9, v]);
  // the front: an oak arch with a moulding, a cornice you could put a plant on
  const front: P2[] = [[-x, h - 0.62], ...line.map(([a, b]): P2 => [a, b]), [x, h - 0.62], [x, top - 0.06], [-x, top - 0.06]]; k.add(plate(front, 0.05, 0.006), o, 0, 0, out - 0.05); mould(k, line.map(([a, b]): V => [a, b, out]), () => [0, 0, 1], (n) => [-inn[n]![0], -inn[n]![1], 0], [[-0.02, -0.01], [-0.02, 0.012], [0.01, 0.026], [0.05, 0.03], [0.075, 0.012], [0.08, -0.01]], G.oakS);
  k.box(-x - 0.05, top - 0.06, back, x + 0.05, top - 0.015, out + 0.06, o, 0.01); k.box(-x - 0.02, top - 0.1, back, x + 0.02, top - 0.055, out + 0.03, o, 0.01); k.add(turn([[0, -0.02], [0.06, -0.02], [0.075, 0.0], [0.06, 0.02], [0.02, 0.03], [0, 0.035]], 18).rotateX(Math.PI / 2), G.brass, 0, h + 0.13, out + 0.005);
  for (const s of [-1, 1]) { k.box(s * (x - 0.1), 0, out - 0.02, s * (x + 0.02), 0.2, out + 0.025, o, 0.008); k.box(s * (x - 0.085), 0.2, out - 0.02, s * (x + 0.005), h - 0.6, out + 0.014, o, 0.008); }
  for (const [px, t, n] of [[-1.35, 0.34, 0], [-1.05, 0.26, 2], [1.28, 0.38, 1]] as const) plant(k, px, top - 0.015, 0.1, t, n, n ? G.cream : S.clay); books(k, 0.5, 1.02, top - 0.015, 0.2, 31);
  // the bench: drawers under it, a wool mattress, a great many cushions
  k.box(-i, 0.0, back, i, 0.08, out - 0.09, G.darkS); k.box(-i, 0.08, back, i, 0.41, out - 0.05, G.oak, 0.006); k.add(block(-i, 0.41, back, i, 0.445, out, 0.012), G.oak); for (const a of [-1, 0, 1]) { k.box(a * (i * 0.66) - 0.46, 0.12, out - 0.052, a * (i * 0.66) + 0.46, 0.38, out - 0.036, tint(G.oak, 1.1), 0.01); for (const e of [-0.2, 0.2]) k.turn([[0.012, 0], [0.02, 0.018], [0, 0.026]], G.brass, a * (i * 0.66) + e, 0.25, out - 0.036, 12, Math.PI / 2); }
  const mat = { ...D.roseWool, c: [0.27, 0.085, 0.04] as const }; for (const [a, b, n] of [[-i + 0.01, -0.02, 1], [0.02, i - 0.01, 4]] as const) { k.add(cushion(a, 0.445, back + 0.02, b, 0.565, out - 0.02, 0.05, 0.014, n), mat); }
  for (const [px, pz, s, ry, rx] of [[-1.28, back + 0.17, D.oatWool, 0.42, -1.12], [-0.86, back + 0.12, G.checkRust, 0.12, -1.2], [-1.4, back + 0.42, G.velvetGreen, 0.95, -1.15], [1.3, back + 0.18, D.roseWool, -0.4, -1.12], [0.9, back + 0.12, G.knit, -0.08, -1.2]] as const) pillow(k, px, 0.72, pz, 0.44, 0.4, s, ry, rx);
  k.at(0.62, 0.572, out - 0.035, 0, () => thrown(k, 0.62, 0.3, G.plaidRust, 6)); k.at(1.14, 0.575, 0.2, -2.3, () => cat(k, [0.33, 0.15, 0.06]));
  // what somebody will be back for: a book on its face, cocoa, half a sleeve on two needles
  openBook(k, -0.32, 0.578, 0.2, 0.35, ['Page 211.', 'It rained on the last chapter', 'and nobody minded.', '(back in five minutes)']); mug(k, 0.18, sill + 0.002, back + 0.02, [0.5, 0.46, 0.38], 1); k.at(-0.78, 0.585, 0.3, 0.5, () => { k.add(cushion(-0.11, 0, -0.09, 0.11, 0.03, 0.09, 0.012, 0.004, 2), wool(1)); k.add(new THREE.SphereGeometry(0.052, 14, 10), wool(1), 0.19, 0.045, 0.03); for (const e of [0, 1]) { k.rod([-0.14 + e * 0.02, 0.035, 0.1 - e * 0.03], [0.16, 0.05 + e * 0.012, 0.055 + e * 0.045], 0.0045, G.oakS, 6); k.add(new THREE.SphereGeometry(0.009, 8, 6), G.brass, -0.14 + e * 0.02, 0.035, 0.1 - e * 0.03); } });
  // reading lamp on the cheek, curtains on a brass rail, drawn back
  k.at(-i, 0, 0.12, Math.PI / 2, () => sconce(k, 0, 1.42, 2.6, 3.6)); k.at(i, 0, 0.12, -Math.PI / 2, () => sconce(k, 0, 1.42, 0)); k.glows.push({ a: k.world(1.3, 1.45, 0.15), color: LAMP, power: 3, reach: 3 });
  for (const s of [-1, 1] as const) k.at(s < 0 ? -i + 0.01 : i - 0.33, 1.9, out - 0.1, 0, () => { curtain(k, 0.32, 1.42, 1, { ...G.velvetRust, c: [0.42, 0.17, 0.045] }, { seed: 7 + s, hem: G.linenCloth }); k.box(-0.004, -0.95, -0.05, 0.324, -0.905, 0.05, G.brass, 0.01); });
  k.rod([-i, 1.92, out - 0.1], [i, 1.92, out - 0.1], 0.011, G.brass, 10);
  // the outsides of the cheeks are framed like a cupboard's, one with the week's programme on it
  for (const s of [-1, 1]) k.at(s * x, 0, out / 2, (s * Math.PI) / 2, () => { const a = out / 2; k.box(-a, 0, 0, a, 0.16, 0.022, o, 0.006); for (const y of [1.02, top - 0.2]) k.box(-a, y, 0, a, y + 0.09, 0.016, o, 0.006); for (const e of [-1, 1]) k.box(e * a, 0.16, 0, e * (a - 0.085), top - 0.11, 0.016, o, 0.006); k.box(-a + 0.13, 0.22, 0, a - 0.13, 0.97, 0.01, tint(G.oakV, 1.15), 0.008); if (s < 0) framed(k, 0.38, 0.52, 420, sheetOfPaper('THE SEAT', ['Mornings|Granny Hale', 'Noon|whoever', 'Evenings|two at a time', 'The cat|always'], { hand: true }), 0, 1.62, 0.016); });
}
