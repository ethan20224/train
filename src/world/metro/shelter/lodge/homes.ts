import * as THREE from 'three';
import { S, block, tint, turn } from '../bag';
import { BUNKS_A, BUNKS_B, FURN, ROOMS, ROUND, type Bunk } from '../plan';
import { F, crayon, rug, sheetOfPaper, type Draw } from '../rooms/kit';
import { GARDEN, QUIET, framed, pinboard, stand } from '../rooms/entrance';
import * as living from '../rooms/living';
import { bear, bunting, chess, fairy, lakeside, socks, suitcase } from '../rooms/living';
import { basket, boots, books, chair, coat, jar, mug, plant, table, wool } from '../rooms/props';
import { onWall, shell } from '../rooms/shell';
import { D, G, LAMP, MOOD } from './finish';
import { dress, pendant, sconce, type Lodge } from './kit';
import { curtain, hangingPlant, oakBunk, thrown } from './props';

const RUST = rug('#8a4a40', '#e0cda6', '#5b6b58', '#3a1f1a'), FOREST = rug('#b09468', '#f0e2c0', '#8a4a40', '#4a3524'), HONEY = rug('#94662c', '#ecdcb4', '#a8635a', '#5a2a20');
/** Put a bunk on its footprint, open side as planned. */
function place(k: Lodge, b: Bunk, i: number): void {
  const w = b.x1 - b.x0, d = b.z1 - b.z0, long = Math.max(w, d), deep = Math.min(w, d), [x, z, ry] = b.open === 's' ? [b.x1, b.z1, Math.PI] : b.open === 'n' ? [b.x0, b.z0, 0] : b.open === 'e' ? [b.x0, b.z1, Math.PI / 2] : [b.x1, b.z0, -Math.PI / 2];
  k.at(x, F, z, ry, () => oakBunk(k, long - 0.02, deep, i + 1, living.NAMES[i % living.NAMES.length]!, [[0.15, 0.17], [0.16, 0.6], [0.14, 0.15], [0.62, 0.16], [0.16, 0.15], [0.15, 0.2]][i % 6] as [number, number]));
}
/** Oak chest of drawers or blanket box, w x d, back at z = 0. */
function drawers(k: Lodge, w: number, d: number, h: number, rows: number): void {
  k.shade(-w / 2, w / 2, 0, d); k.box(-w / 2, 0.06, 0, w / 2, h - 0.03, d - 0.02, G.oakV, 0.01); const cols = w > 1.2 ? 2 : 1, rh = (h - 0.16) / rows, cw = w / cols;
  for (let a = 0; a < rows; a++) for (let c = 0; c < cols; c++) { const x = -w / 2 + cw * (c + 0.5); k.box(x - cw / 2 + 0.03, 0.1 + a * rh, d - 0.024, x + cw / 2 - 0.03, 0.1 + (a + 1) * rh - 0.02, d, G.oak, 0.006); for (const q of cw > 0.7 ? [-0.18, 0.18] : [0]) k.turn([[0.012, 0], [0.019, 0.018], [0, 0.025]], G.brass, x + q, 0.09 + (a + 0.5) * rh, d, 10, Math.PI / 2); }
  k.add(block(-w / 2 - 0.02, h - 0.03, 0, w / 2 + 0.02, h, d + 0.01, 0.008), G.oak);
}
/** A lamp with a linen shade on a turned oak foot. */
export function tableLamp(k: Lodge, x: number, y: number, z: number, power = 0, reach = 3): void {
  k.at(x, y, z, 0, () => { k.turn([[0, 0], [0.06, 0], [0.066, 0.012], [0.03, 0.03], [0.04, 0.08], [0.018, 0.14], [0.01, 0.2]], G.oakS, 0, 0, 0, 18); k.add(turn([[0.125, 0.17], [0.078, 0.35]], 22), { c: [1, 0.73, 0.43], r: 0.85, m: 0, e: 1.35 }); k.glow(0.8, 0.8, 0, 0.004, 0, 0.5, LAMP, -Math.PI / 2); if (power > 0) k.lamp(0, 0.26, 0.03, power, { reach, color: LAMP }); });
}
/** Round rug: braided rings. */
const braid = (a: string, b: string, c: string): Draw => (g, w, h) => { const n = 11; for (let i = 0; i < n; i++) { g.fillStyle = [a, b, a, c][i % 4]!; g.beginPath(); g.ellipse(w / 2, h / 2, (w / 2) * (1 - i / n), (h / 2) * (1 - i / n), 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = w * 0.004; for (let q = 0; q < 90; q++) { const t = (q / 90) * 6.283, r0 = 1 - i / n, r1 = 1 - (i + 1) / n; g.beginPath(); g.moveTo(w / 2 + (w / 2) * r0 * Math.cos(t), h / 2 + (h / 2) * r0 * Math.sin(t)); g.lineTo(w / 2 + (w / 2) * r1 * Math.cos(t + 0.05), h / 2 + (h / 2) * r1 * Math.sin(t + 0.05)); g.stroke(); } } };
const KIDS = (k: Lodge, sg: number, list: ReadonlyArray<readonly [number, number, number?]>, w = 0.36): void => { for (const [x, i, y] of list) { k.print(w, w * 0.73, 300, crayon(i), sg * x, (y ?? 1.62) + 0.04 * Math.sin(x * 9), 0.006, 0, 0, 0.06 * Math.sin(x * 5), `kid${i}${w}`); k.many('tack', (b) => b.add(new THREE.SphereGeometry(0.008, 8, 6), G.brass), sg * x, (y ?? 1.62) + 0.04 * Math.sin(x * 9) + w * 0.33, 0.01); } };

export function dormA(k: Lodge): void {
  const r = ROOMS.dormA, H = r.h, P = FURN.dormA; k.mood = MOOD.home;
  shell(k, 'dormA', {}); dress(k, 'dormA');
  BUNKS_A.forEach((b, i) => place(k, b, i)); k.glows.push({ a: [43.5, F + 3.1, 36.1], b: [53.5, F + 3.1, 36.1], color: LAMP, power: 12, reach: 5 });
  pendant(k, 51.25, F + 1.95, 36.1, F + H, 9.5, { r: 0.3, reach: 6.2, kind: 'dome', cut: 0.04 }); pendant(k, 45.4, F + 2.15, 36.1, F + H, 9, { r: 0.26, reach: 5.6, cut: 0.04 });
  k.lamp(43.2, F + 1.75, 38.55, 2.6, { to: [53.6, F + 1.75, 38.55], reach: 2.6, color: LAMP }); k.lamp(42.8, F + 1.75, 33.65, 2.6, { to: [53.2, F + 1.75, 33.65], reach: 2.6, color: LAMP }); // the reading lamps along both rows
  fairy(k, [42.0, F + 2.86, 38.6], [54.6, F + 2.86, 33.6], 24, 0.2); bunting(k, [42.0, F + 2.95, 33.6], [54.8, F + 2.95, 38.6], 30, 0.2);
  k.flat(3.7, 2.4, 120, RUST, 51.2, F + 0.008, 36.1, 0, 'rugA'); k.flat(2.7, 1.8, 120, FOREST, 45.3, F + 0.008, 36.1, 0.05, 'rugB'); k.flat(1.5, 1.0, 110, braid('#a8635a', '#e6d5b0', '#7b6a4c'), 48.2, F + 0.009, 33.2, 0);
  stand(k, P.table, 'c', (w, d) => { table(k, w, d, 0.72, S.timber); k.flat(0.42, 0.42, 200, chess, 0.05, 0.724, 0.02, 0.2); for (let i = 0; i < 13; i++) k.many(i % 2 ? 'manB' : 'manW', (b) => b.add(turn([[0, 0], [0.013, 0], [0.013, 0.006], [0.007, 0.012], [0.006, 0.03], [0.011, 0.034], [0.009, 0.048], [0, 0.052]], 10), i % 2 ? S.walnut : S.pine), 0.05 + ((i * 3) % 8 - 3.5) * 0.05, 0.726, 0.02 + (Math.floor((i * 5) / 8) - 3.5) * 0.05, 0.2); mug(k, -0.45, 0.72, 0.25, [0.5, 0.46, 0.38], 1); mug(k, 0.5, 0.72, -0.25, [0.45, 0.1, 0.06], 3); k.box(0.36, 0.72, 0.18, 0.56, 0.745, 0.33, wool(1), 0.004); k.at(-0.42, 0.72, -0.26, 0, () => { k.turn([[0, 0], [0.05, 0], [0.06, 0.06], [0.034, 0.12], [0.042, 0.15]], G.cream, 0, 0, 0, 18); }); });
  for (const [n, a] of [[ROUND.dormA.chair0, Math.PI / 2], [ROUND.dormA.chair1, -Math.PI / 2]] as const) k.at(n[0], F, n[1], 0, () => chair(k, 0, 0, a + 0.15, G.oakS, n[0] > 51 ? D.oatWool : D.roseWool));
  stand(k, P.lockers, 'e', (w, d) => { // wardrobes in painted oak, everybody's own thing on the door
    k.shade(-w / 2, w / 2, 0, d); const n = 6, p = w / n; k.box(-w / 2, 0, 0, w / 2, 0.1, d - 0.03, G.darkS); k.box(-w / 2 - 0.02, 1.96, 0, w / 2 + 0.02, 2.02, d + 0.03, G.oakS, 0.01);
    for (let i = 0; i < n; i++) k.at(-w / 2 + p * (i + 0.5), 0, 0, 0, () => { const c = i % 2 ? G.cream : { ...G.cream, c: [0.42, 0.215, 0.18] as const }; k.box(-p / 2 + 0.004, 0.1, 0, p / 2 - 0.004, 1.96, d - 0.02, c, 0.008); k.box(-p / 2 + 0.03, 0.16, d - 0.022, p / 2 - 0.03, 1.9, d, c, 0.008); for (const [a, b] of [[0.24, 0.92], [1.02, 1.82]] as const) k.box(-p / 2 + 0.1, a, d - 0.002, p / 2 - 0.1, b, d + 0.008, tint(c, i % 2 ? 0.92 : 1.3), 0.008); k.turn([[0.012, 0], [0.02, 0.018], [0, 0.026]], G.brass, p / 2 - 0.065, 1.0, d, 12, Math.PI / 2); if (i !== 2) k.print(0.26, 0.19, 300, crayon(i + 2), 0, 1.42, d + 0.0095, 0, 0, 0.08 * Math.sin(i * 5), `kid${i + 2}l`); });
    for (let i = 0; i < 5; i++) { if (i % 2) k.at(-1.8 + i * 0.95, 2.02, 0.27, 0.15, () => suitcase(k, i)); else basket(k, -1.8 + i * 0.95, 2.02, 0.26, 0.2, 0.22, wool(i + 1)); }
  });
  stand(k, P.chest, 'w', (w, d) => { drawers(k, w, d, 0.86, 3); tableLamp(k, -0.6, 0.86, 0.32, 2.4); books(k, -0.32, 0.08, 0.86, 0.3, 21); k.at(0.62, 0.86, 0.3, 0.3, () => bear(k, 0.95)); plant(k, 0.3, 0.86, 0.3, 0.3, 2, G.cream); });
  onWall(k, 'dormA', 'w', (sg) => { framed(k, 0.5, 0.66, 300, QUIET, sg * 33.95, 1.8); KIDS(k, sg, [[38.4, 0, 1.75]]); });
  onWall(k, 'dormA', 's', (sg) => k.at(sg * 47.0, 0, 0, 0, () => { k.at(-0.85, 2.34, 0.09, 0, () => curtain(k, 1.7, 2.24, 0.24, D.oatWool, { seed: 4, hem: G.linenCloth })); }));
  onWall(k, 'dormA', 'n', (sg) => { k.at(sg * 48.4, 0, 0, 0, () => k.at(-0.85, 2.34, 0.09, 0, () => curtain(k, 1.7, 2.24, 0.2, D.roseWool, { seed: 9, from: 'r', hem: G.linenCloth }))); k.at(sg * 46.75, 0, 0, 0, () => { k.box(-0.4, 1.72, 0, 0.5, 1.8, 0.022, G.oakS); for (let i = 0; i < 2; i++) coat(k, -0.18 + i * 0.4, 1.78, 0.0, wool(i * 5), 0.85); }); });
  boots(k, 44.7, F, 38.6, Math.PI); boots(k, 49.4, F, 38.55, 2.9, S.rubber); boots(k, 50.6, F, 33.6, 0.2, S.leather, 0.68); boots(k, 42.9, F, 33.6, -0.1);
}

export function dormB(k: Lodge): void {
  const r = ROOMS.dormB, H = r.h, P = FURN.dormB; k.mood = MOOD.home;
  shell(k, 'dormB', {}); dress(k, 'dormB');
  BUNKS_B.forEach((b, i) => place(k, b, i + 9)); k.glows.push({ a: [43.5, F + 3.1, 25.1], b: [53.5, F + 3.1, 25.1], color: LAMP, power: 12, reach: 5 });
  pendant(k, 44.1, F + 2.0, 27.0, F + H, 7.5, { reach: 5, r: 0.22, cut: 0.04 }); pendant(k, 52.5, F + 2.0, 27.0, F + H, 7.5, { reach: 5, r: 0.22, kind: 'dome', cut: 0.04 }); pendant(k, 44.1, F + 2.0, 22.9, F + H, 6.5, { reach: 5, r: 0.22, kind: 'dome', cut: 0.04 }); pendant(k, 48.5, F + 2.2, 25.1, F + H, 12, { reach: 6.4, r: 0.32, cut: 0.04 }); pendant(k, 53.0, F + 2.0, 23.0, F + H, 6, { reach: 4.6, r: 0.22, cut: 0.04 });
  k.flat(2.3, 1.8, 120, RUST, 44.1, F + 0.008, 27.35, 0, 'rug0'); k.flat(2.3, 1.8, 120, FOREST, 52.6, F + 0.008, 27.35, 0, 'rug1'); k.flat(2.3, 1.8, 120, HONEY, 44.1, F + 0.008, 22.8, 0, 'rug2'); k.flat(2.4, 2.4, 110, braid('#a8635a', '#e6d5b0', '#94662c'), 48.5, F + 0.009, 25.1);
  for (const [x0, x1, z, c, h, sh] of [[42.75, 45.45, 26.55, D.oatWool, G.linenCloth, 0.16], [50.95, 54.05, 26.55, D.roseWool, G.linenCloth, 0.2], [42.75, 45.45, 23.7, G.linenCloth, D.roseWool, 0.15]] as const) { k.rod([x0, F + 2.4, z], [x1, F + 2.4, z], 0.012, G.brass); for (const [s, a] of [[0, x0], [1, x1]] as const) k.rod([a + (s ? -0.02 : 0.02), F + 2.4, z], [a + (s ? -0.02 : 0.02), F + H, z], 0.006, G.brass); k.at(x0, F + 2.38, z, 0, () => { curtain(k, x1 - x0, 2.28, sh, c, { seed: x0, hem: h }); curtain(k, x1 - x0, 2.28, sh * 0.8, c, { seed: x0 + 3, hem: h, from: 'r' }); }); }
  for (const [n, side] of [['chest', 's'], ['chest2', 's'], ['chest3', 'n']] as const) stand(k, P[n], side, (w, d) => { drawers(k, w - 0.04, d, 0.56, 2); if (n === 'chest') { k.at(-0.28, 0.56, 0.3, 0.3, () => bear(k, 0.9)); tableLamp(k, 0.22, 0.56, 0.28, 2.2); } else if (n === 'chest2') { plant(k, -0.25, 0.56, 0.3, 0.38, 2, G.cream); tableLamp(k, 0.25, 0.56, 0.28, 2); } else { k.at(-0.2, 0.56, 0.3, 0.2, () => suitcase(k, 2)); tableLamp(k, 0.3, 0.56, 0.32, 2); } });
  onWall(k, 'dormB', 'n', (sg) => { k.at(sg * 52.0, 0, 0, 0, () => k.at(-0.75, 2.34, 0.09, 0, () => curtain(k, 1.5, 2.24, 0.2, D.oatWool, { seed: 5, hem: G.linenCloth }))); k.at(sg * 47.45, 0, 0, 0, () => { framed(k, 0.55, 0.73, 330, GARDEN, 0, 1.75); sconce(k, 0.62, 1.8); }); KIDS(k, sg, [[45.3, 4], [50.6, 6]]); });
  onWall(k, 'dormB', 's', (sg) => { k.at(sg * 48.4, 0, 0, 0, () => k.at(-0.85, 2.34, 0.09, 0, () => curtain(k, 1.7, 2.24, 0.2, D.roseWool, { seed: 2, from: 'r', hem: G.linenCloth }))); KIDS(k, sg, [[43.3, 6, 1.75], [44.1, 7, 1.7], [44.95, 3, 1.78], [51.6, 1, 1.75], [52.5, 5, 1.72], [53.4, 0, 1.78]], 0.4); });
  onWall(k, 'dormB', 'e', (sg) => k.at(sg * 25.1, 0, 0, 0, () => { plant(k, -0.75, 1.05, 0.02, 0.26, 1, G.cream); jar(k, 0.7, 1.05, 0.0, [0.3, 0.42, 0.4]); }));
  onWall(k, 'dormB', 'w', (sg) => { k.at(sg * 25.1, 0, 0, 0, () => { plant(k, 0.74, 1.05, 0.0, 0.24, 2, G.cream); k.at(-0.7, 1.05, 0.02, 0.4, () => bear(k, 0.6, [0.36, 0.3, 0.2])); boots(k, -0.5, 0, 0.3, 0.1); boots(k, -0.2, 0, 0.3, -0.1, S.leather, 0.66); boots(k, 0.05, 0, 0.3, 0.2, S.rubber, 0.55); }); });
  k.at(47.2, F, 26.2, 0, () => { for (let i = 0; i < 9; i++) { const c = wool(i).c; k.many('blk', (b) => b.add(block(-0.035, 0, -0.035, 0.035, 0.07, 0.035, 0.006), { c: [1, 1, 1], r: 0.6, m: 0 }), i > 5 ? 0.02 * (i - 6) : -0.3 + 0.12 * i, i > 5 ? (i - 6) * 0.07 : 0, i > 5 ? 0.2 : 0.1 * Math.sin(i * 3), i * 1.3, [c[0] * 1.5, c[1] * 1.5, c[2] * 1.5]); } }); // left where somebody was called to supper
  k.rod([45.5, F + 2.5, 25.5], [50.0, F + 2.5, 25.5], 0.004, S.linen, 4); socks(k, [46.2, F + 2.5, 25.5], [49.8, F + 2.5, 25.5], 12); fairy(k, [42, F + 2.8, 24.6], [54.9, F + 2.8, 24.6], 22, 0.16);
}

export function family(k: Lodge): void {
  k.mood = MOOD.home; k.with('north wall', 'south wall'); living.family(k); dress(k, 'family');
  k.at(59.6, F, 32.4, 0, () => k.at(-0.8, 2.36, 0.09, 0, () => curtain(k, 1.6, 2.26, 0.17, D.oatWool, { seed: 3, hem: G.linenCloth })));
  onWall(k, 'family', 'n', (sg) => { k.at(sg * 57.25, 0, 0, 0, () => { plant(k, -0.75, 1.05, 0.02, 0.26, 2, G.cream); jar(k, 0.55, 1.05, 0.0, [0.3, 0.42, 0.4]); jar(k, 0.7, 1.05, 0.02, [0.5, 0.33, 0.08]); }); k.at(sg * 60.75, 0, 0, 0, () => { k.box(-0.3, 1.24, 0, 0.6, 1.31, 0.022, G.oakS); for (let i = 0; i < 2; i++) coat(k, -0.05 + i * 0.36, 1.3, 0, wool(i * 2), 0.5, 0.3); }); });
  onWall(k, 'family', 's', (sg) => { k.at(sg * 61.95, 0, 0, 0, () => { framed(k, 0.9, 0.6, 280, lakeside, 0, 1.85); sconce(k, -0.72, 1.8, 3.2, 4); sconce(k, 0.72, 1.8); }); });
  onWall(k, 'family', 'e', (sg) => { k.at(sg * 38.5, 0, 0, 0, () => pinboard(k, 1.5, 0.8, 1.75, [[crayon(3), 0.36, 0.26], [crayon(5), 0.34, 0.25], [crayon(7), 0.34, 0.25], [sheetOfPaper('SPELLING', ['Because', 'Tunnel', 'Weather', 'Harbour', 'Tomorrow'], { hand: true }), 0.24, 0.3]], 8)); });
  onWall(k, 'family', 'w', (sg) => KIDS(k, sg, [[33.1, 1, 1.75], [33.55, 6, 1.7], [37.05, 2, 1.76]], 0.34));
  bunting(k, [55.8, F + 2.95, 39.5], [63.4, F + 2.95, 32.7], 22, 0.2); k.at(59.0, F + ROOMS.family.h, 33.2, 0, () => hangingPlant(k, 1.0));
}
export function quiet(k: Lodge): void {
  k.mood = MOOD.home; living.quiet(k); dress(k, 'quiet'); const P = FURN.quiet;
  for (const [n, b] of Object.entries(P)) if (n !== 'table') stand(k, b, 'c', (w, d) => { const s = [D.oatWool, D.roseWool][n.charCodeAt(1) % 2]!; k.add(block(-w / 2 + 0.04, 0.44, -d / 2 + 0.04, w / 2 - 0.04, 0.485, d / 2 - 0.07, 0.02), s); if (n === 'l0' || n === 'r2') k.at(-0.2, 0.862, d / 2 - 0.02, 0, () => thrown(k, 0.55, 0.32, n === 'l0' ? D.plaidRose : D.plaidOat)); });
}
export function gym(k: Lodge): void {
  k.mood = MOOD.home; living.gym(k); dress(k, 'gym');
  onWall(k, 'gym', 'e', (sg) => { k.at(sg * 25.0, 0, 0, 0, () => { sconce(k, 0, 1.85, 4, 4.5); }); k.at(sg * 21.3, 0, 0, 0, () => sconce(k, 0, 1.85, 4, 4.5)); }); onWall(k, 'gym', 'w', (sg) => k.at(sg * 24.0, 0, 0, 0, () => sconce(k, 0, 1.85, 3, 4)));
  k.at(37.55, F, 20.8, 0, () => plant(k, 0, 0, 0.1, 1.2, 0, G.cream));
}
