import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { PAT, S, block, plate, rivet, tint, type Surf } from '../bag';
import { SAGE, SAGE_DARK, STEEL, WHITE, block2, gauge, ground, globe, mould, patch, railing, steps, type Citadel, type V } from '../citadel/kit';
import { CITADEL as W } from '../../../../layoutMetro';
import { G, LAMP } from '../lodge/finish';
import { signboard } from '../lodge/kit';
import { text, wear } from '../print';
import { crayon, sheetOfPaper, type Draw } from '../rooms/kit';
import { framed } from '../rooms/entrance';
import { suitcase } from '../rooms/living';
import { bear } from '../rooms/living';
import { boots, crate, folded, lantern, wheel, wool } from '../rooms/props';
import { FLOOR, PANELS, RIB, letters } from './hall';
import { LOCK } from './patterns';
import { DOORS, F, FEET, HALLS, STATION, T } from './plan';
import { LIGHT } from './shape';

/** Where everybody arrives: down two stairs from the Deep Way's balcony, or up out of the floor from the garden tunnel. Ahead of both, the outer door. */
const L = HALLS.landing, ST = W.stairs, B = W.deepWay.balcony, M = W.deepWay.mid, WELL = W.wells.landing;
export const BLAST: Surf = { ...SAGE, c: [0.17, 0.235, 0.165], r: 0.34, m: 0.2 };
/** Dynamic glow of the scan arch: the last lamp of every piece that is near enough to see it. */
export const archGlow = (k: Citadel, x: number, y: number, z: number, power: number, reach: number): void => k.lamp(x, F + y, z, power, { reach, color: [0.9, 1, 0.88] });

export function landing(k: Citadel): void {
  k.mood = { ambient: [0.7, 0.62, 0.5], haze: [0.045, 0.038, 0.028, 0.0035], env: 0.85 }; k.lamps.push(LIGHT.skyL, LIGHT.skyS);
  ground(k, L.x0, L.x1, L.z0 - 0.05, L.z1, F, FLOOR, [WELL]);
  well(k); stairs(k); outer(k); things(k);
  k.lamp(67.2, F + 5.6, 53.6, 11, { reach: 8, color: LAMP }); k.lamp(66.4, F + 8.75, 56.8, 6, { reach: 5, color: LAMP }); k.lamp(66.2, F - 1.2, 48.2, 7, { reach: 5, color: LAMP }); k.lamp(76.7, F + 3.0, 47.2, 5, { reach: 7.5, color: LAMP, to: [76.9, F + 3.0, 51.6] }); k.lamp(67.0, F + 2.6, 55.4, 6, { reach: 5, color: LAMP });
  archGlow(k, 85.6, 4.6, 49.4, 26, 14);
}
/** The stair up from the garden tunnel: a white-tiled cutting in the floor with a rail round it. */
function well(k: Citadel): void {
  const [x0, x1, z0, z1] = WELL, G0 = T.y, [, zc, , a, b] = ST.gardenUp, tile: Surf = { c: [0.66, 0.64, 0.57], r: 0.26, m: 0, p: LOCK.tunnel };
  k.at(a, G0, zc, 0, () => steps(k, b - a, F - G0, z1 - z0 - 0.02, 20, { ...S.slab, c: [0.5, 0.47, 0.4], r: 0.45 }, STEEL, null));
  for (const [z, n] of [[z0, 1], [z1, -1]] as const) { patch(k, 6, 2, (u, v) => { const x = a + (b + 0.02 - a) * u, y = G0 + ((F - G0) * (x - a)) / (b - a) - 0.1; return [x, y + (F - y) * v, z]; }, tile, (u, v) => [(b - a) * u, 3.4 * v]); k.rod([a, G0 + 0.95, z + n * 0.07], [b - 0.1, F + 0.9, z + n * 0.07], 0.021, G.brass, 10); for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6, x = a + (b - a) * t, y = G0 + (F - G0) * t + 0.94; k.rod([x, y, z + n * 0.07], [x, y - 0.05, z], 0.008, STEEL, 6); }
    k.box(x0, F, z - n * 0.12, x1 + 0.02, F + 0.16, z, RIB, 0.02); railing(k, [[x0 + 0.1, F + 0.14, z - n * 0.06], [x1 - 0.02, F + 0.14, z - n * 0.06]], { h: 0.92 }); k.turn([[0.05, 0], [0.05, 0.02], [0.032, 0.04], [0.034, 0.9], [0.052, 0.94], [0.05, 1.0], [0.07, 1.06], [0.075, 1.13], [0.055, 1.2], [0, 1.225]], G.brass, x1 + 0.04, F + 0.1, z - n * 0.06, 32); }
  k.face([a, F - 0.3, z0], [a, F - 0.3, z1], [x0, F - 0.3, z1], [x0, F - 0.3, z0], WHITE); k.box(x0 - 0.05, F - 0.34, z0, x0 + 0.02, F + 0.02, z1, RIB, 0.01); k.box(x1 - 0.05, F - 0.03, z0, x1 + 0.07, F + 0.006, z1, STEEL, 0.003);
  for (const x of [65.4, 67.6]) k.at(x, G0 + ((F - G0) * (x - a)) / (b - a) + 1.75, z1 - 0.01, Math.PI, () => { k.add(new THREE.SphereGeometry(0.1, 18, 12).scale(1, 1, 0.55), { c: [1, 0.8, 0.55], r: 0.3, m: 0, e: 2.3, p: PAT.lit }, 0, 0, 0.03); k.add(new THREE.TorusGeometry(0.105, 0.016, 8, 26), G.brass, 0, 0, 0.012); });
}
function stairs(k: Citadel): void {
  const y0 = B[4], y1 = M[4], tread: Surf = { ...S.slab, c: [0.52, 0.48, 0.41], r: 0.42 }, under = SAGE;
  // balcony on two columns
  k.box(L.x0, y0 - 0.26, B[2], B[1], y0, L.z1, RIB, 0.02); ground(k, L.x0, B[1], B[2] + 0.01, L.z1, y0 + 0.004, FLOOR); k.box(L.x0, y0 - 0.32, B[2] - 0.03, B[1] + 0.02, y0 + 0.03, B[2] + 0.1, SAGE, 0.015); for (let i = 1; i < 5; i++) k.box(L.x0 + i * 1.04 - 0.06, y0 - 0.46, B[2] + 0.05, L.x0 + i * 1.04 + 0.06, y0 - 0.25, L.z1, SAGE, 0.012);
  for (const [x, z] of [[65.1, 54.7], [69.2, 54.7]] as const) k.turn([[0.16, 0], [0.16, 0.08], [0.11, 0.14], [0.085, 0.3], [0.075, 5.6], [0.09, 5.8], [0.17, 6.05], [0.18, 6.24]], SAGE, x, F, z, 20);
  railing(k, [[L.x0 + 0.05, y0, B[2] + 0.05], [B[1] - 0.05, y0, B[2] + 0.05], [B[1] - 0.05, y0, 54.8]]);
  // two flights and the landing between them
  const [, za, ha, xa, xb] = ST.deep1, [, zb, hb, xc, xd] = ST.deep2;
  k.at(xb, y1, za, Math.PI, () => steps(k, xb - xa, y0 - y1, 2 * ha, 19, tread, STEEL, under)); k.at(xd, F, zb, 0, () => steps(k, xc - xd, y1 - F, 2 * hb, 20, tread, STEEL, under));
  k.box(M[0], y1 - 0.24, M[2], M[1] + 0.02, y1, L.z1, RIB, 0.02); ground(k, M[0], M[1], M[2] + 0.01, L.z1, y1 + 0.004, FLOOR); k.box(M[0] - 0.02, y1 - 0.3, M[2] - 0.03, M[1], y1 + 0.03, M[2] + 0.09, SAGE, 0.015); k.box(M[0] - 0.03, y1 - 0.3, M[2], M[0] + 0.08, y1 - 0.02, L.z1, SAGE, 0.012);
  for (const z of [M[2] + 0.12, 54.55]) k.turn([[0.13, 0], [0.13, 0.06], [0.08, 0.12], [0.062, 0.3], [0.058, 2.7], [0.075, 2.86], [0.13, 3.08]], SAGE, M[0] + 0.12, F, z, 18);
  const r = (a: V, b: V): void => railing(k, [a, b]); r([xa, y0, za - ha + 0.05], [xb, y1, za - ha + 0.05]); k.rod([xa, y0 + 0.95, za + ha - 0.02 + 0.06], [xb, y1 + 0.95, za + ha - 0.02 + 0.06], 0.02, G.oakS, 8); r([xc, y1, zb - hb + 0.05], [xd, F, zb - hb + 0.05]); r([xc, y1, zb + hb - 0.05], [xd, F, zb + hb - 0.05]); railing(k, [[M[0] + 0.04, y1, zb + hb - 0.05], [M[0] + 0.04, y1, za - ha + 0.05]]); railing(k, [[M[0] + 0.02, y1, M[2] + 0.05], [M[1] - 0.05, y1, M[2] + 0.05]]);
  for (const z of [zb - hb + 0.05, zb + hb - 0.05]) k.turn([[0.055, 0], [0.055, 0.03], [0.034, 0.05], [0.036, 0.95], [0.055, 0.99], [0.05, 1.06], [0.075, 1.12], [0.06, 1.2], [0, 1.23]], G.brass, xd - 0.06, F, z, 18);
}
const step1: Draw = (g, w, h) => { text(g, '1', w / 2, h * 0.54, h * 0.96, '#d8ceae', { weight: 600, spacing: 0 }); wear(g, w, h, 0.25, 3); };
/** The blast wall across the hall and the frame of the outer door in it. The leaf itself runs in the wall (doors.ts). */
function outer(k: Citadel): void {
  const D = DOORS.d1, x0 = D.p0, x1 = D.p1, H = 4.4, hw = D.w / 2;
  for (const [x, ry] of [[x0, -Math.PI / 2], [x1, Math.PI / 2]] as const) k.at(x, F, D.at, ry, () => {
    const s = ry < 0 ? 1 : -1, a = s > 0 ? L.z0 - D.at : -(L.z1 - D.at), b = s > 0 ? L.z1 - D.at : -(L.z0 - D.at), o: P2[] = [[a, 0], [-hw, 0], [-hw, D.h - 0.35], ...arc(-hw + 0.35, D.h - 0.35, 0.35, Math.PI, Math.PI / 2), ...arc(hw - 0.35, D.h - 0.35, 0.35, Math.PI / 2, 0), [hw, 0], [b, 0], [b, H], [a, H]]; k.add(new THREE.ShapeGeometry(new THREE.Shape(o.map(([p, q]) => new THREE.Vector2(p, q)))), { ...PANELS, c: [0.62, 0.6, 0.53] }, 0, 0, 0, 0, 0, 0, 'keep');
    for (const [p, q] of [[a, -hw - 0.42], [hw + 0.42, b]] as const) { k.box(p, 0, 0, q, 1.35, 0.035, PANELS, 0.01); k.box(p, 1.33, 0, q, 1.385, 0.055, STEEL, 0.006); k.box(p, 0, 0, q, 0.16, 0.06, SAGE_DARK, 0.008); }
    // portal: a heavy cast frame with rounded shoulders, bolted, and a slim light line inside it
    const pts: P2[] = [[-hw, 0], [-hw, D.h - 0.35], ...arc(-hw + 0.35, D.h - 0.35, 0.35, Math.PI, Math.PI / 2, 6), ...arc(hw - 0.35, D.h - 0.35, 0.35, Math.PI / 2, 0, 6), [hw, 0]], n = pts.map((_, i): P2 => { const c = pts[Math.max(0, i - 1)]!, d = pts[Math.min(pts.length - 1, i + 1)]!, l = Math.hypot(d[0] - c[0], d[1] - c[1]); return [(d[1] - c[1]) / l, -(d[0] - c[0]) / l]; });
    const band = (off: number, w: number, d: number, e: number, m: Surf): void => mould(k, pts.map(([p, q], i): V => [p - n[i]![0] * off, Math.max(0, q - n[i]![1] * off), 0]), () => [0, 0, 1], (i) => [n[i]![0], n[i]![1], 0], block2(w, d, e), m); band(0.2, 0.4, 0.13, 0.03, BLAST); band(0.05, 0.08, 0.165, 0.012, STEEL);
    for (let i = 0; i < pts.length - 1; i++) { const [p, q] = pts[i]!, [u, v] = pts[i + 1]!, l = Math.hypot(u - p, v - q), m = Math.max(1, Math.round(l / 0.34)); for (let j = 0; j < m; j++) { const t = (j + 0.5) / m; k.many('bolt', (bg) => bg.add(rivet(0.032), STEEL), p + (u - p) * t - n[i]![0] * 0.27, q + (v - q) * t - n[i]![1] * 0.27, 0.13); } }
    k.print(0.62, 0.72, 200, step1, -hw - 1.2, 2.25, 0.006, 0, 0, 0, 'one', { r: 0.6 }); if (s > 0) { k.print(5.4, 0.52, 200, letters('The Great Lock', '#4e614a'), 0, 3.98, 0.012, 0, 0, 0, undefined, { r: 0.55 }); k.print(5.2, 0.2, 260, letters('THROUGH THE WATER, THROUGH THE LIGHT, HOME', '#7b6b48'), 0, 3.58, 0.012, 0, 0, 0, undefined, { r: 0.55 }); }
  });
  for (const s of [-1, 1]) patch(k, 1, 1, (u, v) => [x0 + (x1 - x0) * u, F + (D.h - 0.3) * v, D.at + s * hw], BLAST, (u, v) => [u * 0.6, v * 2.6]); k.face([x0, F + D.h, D.at + hw - 0.3], [x0, F + D.h, D.at - hw + 0.3], [x1, F + D.h, D.at - hw + 0.3], [x1, F + D.h, D.at + hw - 0.3], BLAST); k.box(x0, F - 0.02, D.at - hw, x1, F + 0.008, D.at + hw, STEEL, 0.002); for (const x of [x0 + 0.14, x1 - 0.14]) k.box(x - 0.02, F + 0.006, D.at - hw, x + 0.02, F + 0.013, D.at + hw, tint(STEEL, 0.3), 0.001);
  k.box(x0 - 0.05, F + H, L.z0, x1 + 0.05, F + H + 0.14, L.z1, RIB, 0.05);
  // the wheel, its gauges and the plate that says how
  k.at(x0, F, STATION.d1[2], -Math.PI / 2, () => { const y = STATION.d1[1]; k.box(-0.3, y - 0.42, 0, 0.3, y + 0.86, 0.1, SAGE_DARK, 0.03); k.turn([[0.09, 0], [0.09, 0.03], [0.05, 0.05], [0.045, 0.14], [0, 0.14]], STEEL, 0, y, 0.1, 22, Math.PI / 2); wheel(k, 0, y, 0.25, 0.235, G.brass); gauge(k, -0.13, y + 0.56, 0.1, 0.1, 'OUTSIDE'); gauge(k, 0.13, y + 0.56, 0.1, 0.1, 'INSIDE'); k.print(0.44, 0.1, 420, signboard('Turn, then stand back'), 0, y - 0.33, 0.102); });
  // three globes over the wall's head, and what the wall is for
  for (const z of [47.2, 51.6]) k.at(x0, F + 3.05, z, -Math.PI / 2, () => { k.pipe([[0, -0.1, 0.0], [0, -0.16, 0.16], [0, -0.05, 0.24], [0, 0.02, 0.24]], 0.014, G.brass, 0.06); k.turn([[0.075, 0], [0.08, 0.016], [0.04, 0.03], [0, 0.03]], G.brass, 0, -0.1, 0, 18, Math.PI / 2); k.add(new THREE.SphereGeometry(0.15, 22, 16), { c: [1, 0.8, 0.55], r: 0.3, m: 0, e: 2.2, p: PAT.lit }, 0, 0.16, 0.24); k.turn([[0.07, -0.0], [0.082, 0.02], [0.06, 0.03]], G.brass, 0, 0.01, 0.24, 16); k.glow(1.9, 1.9, 0, 0.1, 0.01, 0.4); });
}
export const arc = (cx: number, cy: number, r: number, a: number, b: number, n = 7): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => [cx + r * Math.cos(a + ((b - a) * i) / n), cy + r * Math.sin(a + ((b - a) * i) / n)]);

function things(k: Citadel): void {
  const b = FEET.landing.bench, st = FEET.landing.store, sr = FEET.landing.stretcher;
  // long bench on the west wall: pegs, a case, somebody's bear, and one brown glove on the floor
  k.at(b.x0, F, (b.z0 + b.z1) / 2, Math.PI / 2, () => {
    const w = b.z1 - b.z0; k.shade(-w / 2, w / 2, 0.02, 0.52); k.add(block(-w / 2, 0.42, 0.04, w / 2, 0.465, 0.52, 0.014), G.oak); for (let i = 0; i < 4; i++) { const x = -w / 2 + 0.2 + ((w - 0.4) * i) / 3; k.add(plate([[0.06, 0], [0.12, 0], [0.16, 0.38], [0.44, 0.38], [0.44, 0], [0.5, 0], [0.5, 0.42], [0.06, 0.42]], 0.05, 0.006).rotateY(-Math.PI / 2), SAGE_DARK, x + 0.025, 0, 0); } k.box(-w / 2, 0.75, 0, w / 2, 0.93, 0.03, G.oakS, 0.008); for (let i = 0; i < 8; i++) { const x = -w / 2 + 0.22 + ((w - 0.44) * i) / 7; k.turn([[0.024, 0], [0.012, 0.012], [0.01, 0.06], [0.02, 0.068], [0.018, 0.08], [0, 0.084]], G.brass, x, 1.72, 0.025, 12, Math.PI / 2 - 0.2); } k.box(-w / 2, 1.66, 0, w / 2, 1.78, 0.026, G.oakS, 0.008);
    k.at(0.9, 0.465, 0.26, 0.12, () => suitcase(k, 0)); k.at(-0.95, 0.46, 0.24, 0.3, () => bear(k, 0.75)); folded(k, -0.3, 0.465, 0.26, 0.38, 0.3, 2, G.plaidGreen, 0.15); k.at(0.1, 0, 0.72, 0.5, () => suitcase(k, 2)); boots(k, 1.45, 0, 0.28, 0.1, S.leather, 1);
    framed(k, 1.5, 0.62, 300, notice, 0, 2.35); k.glow(2.6, 1.4, 0, 2.4, 0.04, 0.2);
  });
  k.at(66.35, F, 51.55, 0.9, () => glove(k));
  // under the balcony: what is wanted in a hurry
  k.at((st.x0 + st.x1) / 2, F, st.z1, Math.PI, () => {
    const w = st.x1 - st.x0, d = 0.6; k.shade(-w / 2, w / 2, 0, d); for (let i = 0; i <= 3; i++) for (const z of [0.03, d - 0.03]) k.box(-w / 2 + (w * i) / 3 - 0.02, 0, z - 0.02, -w / 2 + (w * i) / 3 + 0.02, 2.1, z + 0.02, SAGE, 0.006); for (const y of [0.18, 0.85, 1.5, 2.08]) k.box(-w / 2, y - 0.03, 0, w / 2, y, d, y > 2 ? SAGE : G.oak, 0.005); k.at(0, 0, 0, 0, () => { for (let i = 0; i < 6; i++) lantern(k, -w / 2 + 0.3 + i * 0.27, 0.85, 0.32, i === 2); for (let i = 0; i < 9; i++) folded(k, -w / 2 + 0.36 + (i % 3) * 0.5, 1.5 + 0.12 * Math.floor(i / 3), 0.3, 0.42, 0.34, 3, wool(i * 3 + 1)); for (let i = 0; i < 3; i++) crate(k, -w / 2 + 0.45 + i * 0.75, 0.18, 0.3, 0.62, 0.4, 0.44); for (let i = 0; i < 7; i++) folded(k, 0.35 + (i % 4) * 0.44, 0.18 + 0.2 * Math.floor(i / 4), 0.3, 0.38, 0.3, 4, S.linen); for (let i = 0; i < 4; i++) k.add(new THREE.CylinderGeometry(0.075, 0.075, 1.0, 16).rotateZ(Math.PI / 2), wool(i + 2), 1.1, 0.93 + (i > 2 ? 0.13 : 0), 0.14 + 0.16 * (i % 3)); for (let i = 0; i < 4; i++) crate(k, 0.4 + i * 0.46, 1.5, 0.3, 0.4, 0.24, 0.34); }); k.print(1.6, 0.16, 300, signboard('For whoever needs it'), 0, 2.2, d + 0.012);
  });
  globe(k, 66.9, F + 5.0, 53.4, 0.17, F + 6.3, 0); globe(k, 67.0, F + 2.9, 55.3, 0.13, F + 6.28, 0);
  // stretcher on wheels by the glass, made up
  k.at((sr.x0 + sr.x1) / 2, F, (sr.z0 + sr.z1) / 2, 0, () => { k.shade(-1, 1, -0.3, 0.3); for (const x of [-0.75, 0.75]) for (const z of [-0.26, 0.26]) { k.add(new THREE.TorusGeometry(0.085, 0.018, 8, 20), S.rubber, x, 0.1, z); k.rod([x, 0.1, z], [x * 0.94, 0.68, z], 0.014, STEEL, 8); } k.pipe([[-1.0, 0.7, -0.27], [1.0, 0.7, -0.27]], 0.016, STEEL); k.pipe([[-1.0, 0.7, 0.27], [1.0, 0.7, 0.27]], 0.016, STEEL); k.add(block(-0.95, 0.69, -0.27, 0.95, 0.78, 0.27, 0.035), S.linen); k.add(block(-0.45, 0.76, -0.285, 0.96, 0.81, 0.285, 0.03), G.plaidRust); k.add(block(-0.9, 0.77, -0.18, -0.56, 0.86, 0.18, 0.04), tint(S.linen, 1.1)); });
}
const notice: Draw = (g, w, h) => { g.fillStyle = '#ece4cd'; g.fillRect(0, 0, w, h); text(g, 'YOU MADE IT', w / 2, h * 0.24, h * 0.22, '#7a2c18', { spacing: 0.1, max: w * 0.9 }); text(g, 'Sit down for a moment if you like.', w / 2, h * 0.52, h * 0.105, '#2a251c', { weight: 500, spacing: 0.02, max: w * 0.9 }); text(g, 'Then through the big green door: boots, coat and bag first.', w / 2, h * 0.68, h * 0.09, '#2a251c', { weight: 500, spacing: 0.02, max: w * 0.92 }); text(g, 'Everything you brought comes with you, only cleaner.', w / 2, h * 0.82, h * 0.09, '#5a6e55', { weight: 500, spacing: 0.02, max: w * 0.92 }); };
/** A left glove, lying as it fell: palm, four fingers a little curled, a thumb. */
export function glove(k: Citadel): void {
  const s: Surf = { ...S.leather, c: [0.2, 0.095, 0.04] }; k.add(new THREE.SphereGeometry(1, 16, 10).scale(0.052, 0.019, 0.066), s, 0, 0.018, 0); for (let i = 0; i < 4; i++) { const x = -0.036 + i * 0.024, l = [0.05, 0.064, 0.06, 0.044][i]!; k.pipe([[x, 0.018, 0.045], [x * 1.25, 0.03, 0.06 + l * 0.6], [x * 1.35, 0.014, 0.06 + l * 1.3]], 0.0115, s, 0.03, 8); k.add(new THREE.SphereGeometry(0.0115, 8, 6), s, x * 1.35, 0.014, 0.06 + l * 1.3); } k.pipe([[0.04, 0.018, -0.02], [0.07, 0.024, 0.01], [0.082, 0.014, 0.045]], 0.0125, s, 0.03, 8); k.add(new THREE.SphereGeometry(0.0125, 8, 6), s, 0.082, 0.014, 0.045); k.turn([[0.046, 0], [0.05, 0.05], [0.053, 0.056], [0.046, 0.052]], s, 0, 0.0, -0.05, 18, -Math.PI / 2); k.shade(-0.07, 0.08, -0.08, 0.13, 0.45, 0.003, 0.05);
}
export { crayon, sheetOfPaper };
