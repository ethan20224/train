import * as THREE from 'three';
import { S, block, plate, rod, turn, type Surf } from '../bag';
import { arch, block2, inward, mould, type V } from '../citadel/kit';
import { FURN, ROOMS } from '../plan';
import { clock } from '../rooms/command';
import { GARDEN, HORN, WATER, framed, pinboard, stand } from '../rooms/entrance';
import { F, crayon, rug, sheetOfPaper, type Draw, type P3 } from '../rooms/kit';
import { bottle, bowlAt, coat, drape, jar, kettle, mug, plant, plateAt, pot, stool, table, tin, label, wool, books, bench } from '../rooms/props';
import * as services from '../rooms/services';
import { flag, ledge, loaf, longTable, radiogram } from '../rooms/services';
import { onWall, shell } from '../rooms/shell';
import { FLAG_RATIO, NYLON, drawNato, drawUnitedStates } from '../../ghostStation/flagArt';
import { SEA } from './care';
import { D, G, LAMP, MOOD } from './finish';
import { dress, pendant, sconce, type Lodge } from './kit';
import { blooms, hangingPlant, thrown } from './props';
import { tableLamp } from './homes';

const CUPS: readonly P3[] = [[0.5, 0.46, 0.38], [0.05, 0.15, 0.085], [0.45, 0.1, 0.045], [0.48, 0.3, 0.09]];
/** Checked cloth over a table: top, and a skirt that hangs in soft folds. */
function tablecloth(k: Lodge, w: number, d: number, h: number, s: Surf = G.checkRust): void {
  k.add(block(-w / 2 - 0.012, h - 0.001, -d / 2 - 0.012, w / 2 + 0.012, h + 0.004, d / 2 + 0.012, 0.002), s); const n = Math.round((w + d) * 9), pos: number[] = [], uv: number[] = [], id: number[] = [], per = 2 * (w + d) + 0.096;
  const edge = (t: number): [number, number, number, number] => { const W = w + 0.024, D = d + 0.024; let q = ((t % 1) + 1) % 1 * per; if (q < W) return [-W / 2 + q, D / 2, 0, 1]; q -= W; if (q < D) return [W / 2, D / 2 - q, 1, 0]; q -= D; if (q < W) return [W / 2 - q, -D / 2, 0, -1]; q -= W; return [-W / 2, -D / 2 + q, -1, 0]; };
  for (let j = 0; j < 4; j++) for (let i = 0; i <= n * 2; i++) { const t = i / (n * 2), v = j / 3, [x, z, nx, nz] = edge(t), f = v * (0.012 + 0.014 * Math.sin(t * per * 21) + 0.008 * Math.sin(t * per * 47)); pos.push(x + nx * f, h + 0.003 - v * (0.21 + 0.012 * Math.sin(t * per * 9)), z + nz * f); uv.push(t * per, v * 0.21); }
  for (let j = 0; j < 3; j++) for (let i = 0; i < n * 2; i++) { const a = j * (n * 2 + 1) + i; id.push(a, a + n * 2 + 1, a + 1, a + 1, a + n * 2 + 1, a + n * 2 + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); k.add(g, s, 0, 0, 0, 0, 0, 0, 'keep');
}
const board: Draw = (g, w, h) => {
  g.fillStyle = '#1b2420'; g.fillRect(0, 0, w, h); for (let i = 0; i < 24; i++) { g.fillStyle = 'rgba(225,230,215,0.022)'; g.beginPath(); g.ellipse(w * Math.abs(Math.sin(i * 7)), h * Math.abs(Math.sin(i * 3)), w * 0.16, h * 0.09, i, 0, 7); g.fill(); }
  const c = (s: string, x: number, y: number, p: number, q = '#efeada', a: CanvasTextAlign = 'left'): void => { g.font = `${p * h}px "Chalkboard SE", "Noteworthy", "Bradley Hand", cursive`; g.fillStyle = q; g.textAlign = a; g.textBaseline = 'middle'; g.fillText(s, w * x, h * y); };
  c('Today in the canteen', 0.5, 0.12, 0.13, '#f0c66a', 'center'); g.strokeStyle = '#f0c66a'; g.lineWidth = h * 0.008; g.beginPath(); g.moveTo(w * 0.2, h * 0.215); for (let i = 0; i <= 20; i++) g.lineTo(w * (0.2 + i * 0.03), h * (0.215 + 0.008 * Math.sin(i * 1.6))); g.stroke();
  [['Barley soup, garden greens', 'all day'], ['Bread, still warm', '7.00'], ['Potato pie, brown butter', '12.30'], ['Stewed apples and cream', 'till gone'], ['Tea. Cocoa for the night shift', 'always']].forEach(([a, b], i) => { c(a!, 0.06, 0.32 + i * 0.118, 0.092); c(b!, 0.94, 0.32 + i * 0.118, 0.082, '#a9d0c0', 'right'); });
  c('Pim is five today: there is cake', 0.5, 0.925, 0.085, '#f0a184', 'center'); g.strokeStyle = '#efeada'; g.lineWidth = h * 0.009; for (const x of [0.13, 0.87]) { g.beginPath(); g.arc(w * x, h * 0.13, h * 0.045, 0, Math.PI); g.lineTo(w * x - h * 0.045, h * 0.13); g.moveTo(w * x + h * 0.045, h * 0.14); g.arc(w * x + h * 0.055, h * 0.15, h * 0.02, -1.4, 1.6); for (const q of [-0.018, 0.012]) { g.moveTo(w * x + h * q, h * 0.11); g.quadraticCurveTo(w * x + h * (q + 0.02), h * 0.085, w * x + h * q, h * 0.06); } g.stroke(); }
};
export function canteen(k: Lodge): void {
  const r = ROOMS.canteen, H = r.h, P = FURN.canteen; k.mood = MOOD.home;
  shell(k, 'canteen', {}); dress(k, 'canteen');
  for (const [n, seed] of [['t0', 1], ['t1', 2], ['t2', 3], ['t3', 4]] as const) stand(k, P[n], 'c', (w, d) => {
    table(k, w, 0.78, 0.74, S.timber); tablecloth(k, w, 0.78, 0.742, seed % 2 ? G.checkRust : G.checkGreen); for (const s of [-1, 1]) k.at(0, 0, s * (d / 2 - 0.16), 0, () => { bench(k, w - 0.1, 0.3, 0.45, S.timber); k.add(block(-w / 2 + 0.3, 0.45, -0.13, w / 2 - 0.3, 0.482, 0.13, 0.014), s > 0 ? G.velvetGreen : G.velvetRust); });
    const y = 0.748; pendant(k, -w * 0.25, 1.86, 0, H, 9, { r: 0.24, kind: 'dome', reach: 5.6, to: [w * 0.25, 1.78, 0], cut: 0.02 });
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const x = -w / 2 + 0.34 + (i * (w - 0.68)) / 5, v = (i * 5 + s * 3 + seed * 7 + 30) % 7; if (v < 5) { if (v % 2) bowlAt(k, x, y, s * 0.25); else plateAt(k, x, y, s * 0.25); k.rod([x + 0.14, y + 0.004, s * 0.18], [x + 0.14, y + 0.004, s * 0.34], 0.004, S.brass, 5); k.box(x - 0.2, y, s * 0.2, x - 0.13, y + 0.006, s * 0.34, G.linenCloth, 0.002); } mug(k, x - 0.16, y, s * 0.13, CUPS[(i + seed + (s > 0 ? 1 : 0)) % 4]!, i * 2.2 + s); }
    k.box(-0.42, y, -0.1, -0.02, y + 0.02, 0.1, G.oakS); loaf(k, -0.22, y + 0.02, 0, 0.3); kettle(k, 0.34, y, 0.02, seed % 2 ? S.enamelCream : G.green, 1, seed); jar(k, 0.62, y, -0.05, [0.4, 0.1, 0.03]); jar(k, 0.72, y, 0.04, [0.5, 0.33, 0.08]);
    for (const x of [-w * 0.34, w * 0.34]) { k.many('jug', (b) => b.add(turn([[0, 0], [0.05, 0], [0.06, 0.05], [0.036, 0.12], [0.046, 0.15]], 16), G.cream), x, y, 0); blooms(k, x - 0.03, x + 0.03, y + 0.17, 0, 9, seed + x); }
    if (seed === 2) { k.flat(0.3, 0.22, 330, crayon(1), 1.35, y + 0.003, 0.24, 0.2); k.box(1.2, y, -0.3, 1.42, y + 0.03, -0.14, wool(1), 0.004); }
  });
  ledge(k, CUPS); for (const x of [34.1, 39.2, 44.3]) k.glows.push({ a: [x, F + 3.1, 48.6], color: LAMP, power: 7, reach: 4.5 });
  onWall(k, 'canteen', 'e', (sg) => { k.at(sg * 47.6, 0, 0, 0, () => { k.print(2.1, 0.78, 330, board, 0, 2.86, 0.03, 0, 0, 0, undefined, { r: 0.85 }); for (const q of [-1, 1]) { k.box(-1.1, 2.86 + q * 0.41 - 0.025, 0, 1.1, 2.86 + q * 0.41 + 0.025, 0.045, G.oakS); k.box(q * 1.075 - 0.025, 2.45, 0, q * 1.075 + 0.025, 3.27, 0.045, G.oakS); } k.glow(2.8, 1.3, 0, 2.9, 0.034, 0.22); }); });
  radiogram(k); stand(k, P.radiogram, 'w', () => { tableLamp(k, 0.55, 0.862, 0.2, 2.6, 3.4); });
  onWall(k, 'canteen', 's', (sg) => {
    flag(k, sg * 38.15, 2.62, 0.95, FLAG_RATIO.us, 2.3, (g, w, h) => drawUnitedStates(g, w, h, 50, NYLON)); flag(k, sg * 40.85, 2.62, 0.95, FLAG_RATIO.nato, 5.2, drawNato); clock(k, sg * 39.62, 2.2, 0.24, 6, 52, 'SUPPER AT SEVEN');
    for (const [x, q] of [[34.8, 1], [43.75, 2]] as const) k.at(sg * x, 0, 0, 0, () => { plant(k, -0.95, 1.12, 0.02, 0.3, q, G.cream); plant(k, 1.0, 1.12, 0.02, 0.26, 2, G.rust); jar(k, 0.7, 1.12, 0.0, [0.42, 0.2, 0.05]); });
    k.at(sg * 32.35, 0, 0, 0, () => sconce(k, 0, 1.9)); k.at(sg * 46.1, 0, 0, 0, () => sconce(k, 0, 1.9));
  });
  onWall(k, 'canteen', 'w', (sg) => { framed(k, 0.6, 0.8, 330, WATER, sg * 46.4, 1.95); k.at(sg * 50.9, 0, 0, 0, () => { for (let i = 0; i < 3; i++) coat(k, -0.4 + i * 0.4, 1.8, 0, wool(i * 3 + 1), 0.85); k.box(-0.62, 1.78, 0, 0.62, 1.85, 0.025, G.oakS); }); k.at(sg * 48.6, 0, 0, 0, () => { framed(k, 1.0, 0.66, 300, longTable, 0, 1.95); for (const s of [-1, 1]) sconce(k, s * 0.9, 1.95); }); });
  onWall(k, 'canteen', 'n', (sg) => {
    k.at(sg * 34.6, 0, 0, 0, () => pinboard(k, 1.9, 1.0, 1.95, [[sheetOfPaper('SATURDAY', ['Dance|20.00', 'Piano|Mrs. Hale', 'Shoes|optional']), 0.3, 0.34], [crayon(2), 0.38, 0.27], [crayon(3), 0.36, 0.27], [sheetOfPaper('RATIONS', ['Bread|2 slices', 'Tea|as you like', 'Jam|Sundays', 'Peaches|birthdays']), 0.3, 0.36], [crayon(6), 0.36, 0.26], [sheetOfPaper('RECIPES WANTED', ['For forty turnips.', 'Kind ones only.', 'Kitchen'], { hand: true }), 0.32, 0.24]], 4));
    framed(k, 0.6, 0.8, 330, GARDEN, sg * 42.6, 1.95); framed(k, 0.6, 0.8, 330, HORN, sg * 44.9, 1.95); for (const x of [32.6, 36.9, 43.75]) k.at(sg * x, 0, 0, 0, () => sconce(k, 0, 1.95));
  });
  for (const [x, z] of [[37.7, 48.7], [40.7, 48.7], [32.6, 48.7], [45.4, 47.9]] as const) k.at(x, F + H, z, x, () => hangingPlant(k, 1.05));
  for (const z of [46.7, 50.4]) for (let b = 0; b < 4; b++) for (let i = 0; i < 26; i++) { const t = i / 26, x = r.x0 + 0.4 + (b + t) * 3.6, y = F + H - 0.3 - 1.15 * t * (1 - t), c = [wool(0), wool(2), wool(3), wool(6)][(i + b) % 4]!.c; k.many('chain', (g) => g.add(new THREE.TorusGeometry(0.052, 0.0035, 3, 10).scale(1, 1, 5), { c: [1.4, 1.4, 1.4], r: 0.9, m: 0 }), x, y, z, i % 2 ? 0 : Math.PI / 2, [c[0], c[1], c[2]]); }
  for (const [x, z] of [[37.6, 49.6], [40.6, 47.0]] as const) k.at(x, F, z, 0, () => stool(k, 0, 0, 0.46, G.oakS));
  k.lamp(39.2, F + 2.5, 45.5, 3.5, { reach: 3.6, color: LAMP });
}
/** Open oak shelf on brass brackets, back at z = 0. */
function shelf(k: Lodge, w: number, y: number, d = 0.24): void { k.box(-w / 2, y, 0, w / 2, y + 0.034, d, G.oak, 0.006); for (let i = 0, n = Math.max(2, Math.round(w / 0.9) + 1); i < n; i++) { const x = -w / 2 + 0.1 + ((w - 0.2) * i) / (n - 1); k.pipe([[x, y - 0.16, 0.008], [x, y - 0.012, 0.03], [x, y - 0.006, d - 0.04]], 0.007, G.brass, 0.06, 6); } }
export function kitchen(k: Lodge): void {
  const r = ROOMS.kitchen, P = FURN.kitchen; k.mood = MOOD.home; services.kitchen(k); dress(k, 'kitchen');
  // the range stands in a brick hearth, its copper flue going up through the arch
  onWall(k, 'kitchen', 's', (sg) => k.at((sg * (P.range.x0 + P.range.x1)) / 2, 0, 0, 0, () => {
    const line = arch(2.12, 1.86, 3.22, 34, true, 2.3), inn = inward(line); k.add(new THREE.ShapeGeometry(new THREE.Shape(line.filter((p) => p[1] > 1.7 || p[1] === 0).map(([x, y]) => new THREE.Vector2(x, Math.max(1.7, y))))), D.brick, 0, 0, 0.012, 0, 0, 0, 'keep'); mould(k, line.map(([x, y]): V => [x, y, 0]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], block2(0.3, 0.16, 0.02, 0), { ...D.brick, c: [0.47, 0.21, 0.115] });
    for (const s of [-1, 1]) k.box(s * 1.98, 1.72, 0, s * 2.28, 1.9, 0.21, D.limestone, 0.014); k.add(plate([[-0.1, 3.05], [0.1, 3.05], [0.15, 3.42], [-0.15, 3.42]], 0.2, 0.014), D.limestone); k.rod([0.6, 2.5, 0.35], [0.6, k.over(0.6, 0.35, 3.2), 0.35], 0.175, D.copperDull, 22); for (const y of [2.62, 3.05, 3.5]) k.turn([[0.175, 0], [0.196, 0.006], [0.196, 0.04], [0.175, 0.046]], G.brass, 0.6, y, 0.35, 24);
    k.lamp(0, 1.7, 0.75, 4.2, { to: [0.01, 1.7, 0.75], reach: 3, color: LAMP }); k.glow(3.6, 1.0, 0, 1.45, 0.02, 0.4); }));
  k.glows.push({ a: [50.7, F + 3.0, 48.6], color: LAMP, power: 9, reach: 4.5 }); for (const z of [46.4, 50.6]) k.glows.push({ a: [48.4, F + 2.5, z], color: LAMP, power: 4, reach: 3 }, { a: [53, F + 2.5, z], color: LAMP, power: 4, reach: 3 });
  onWall(k, 'kitchen', 'n', (sg) => k.at(sg * 50.7, 0, 0, 0, () => { shelf(k, 3.3, 1.96); for (let i = 0; i < 6; i++) k.many('copperPan', (b) => { b.add(turn([[0, 0], [0.1, 0], [0.108, 0.07], [0.104, 0.07], [0.096, 0.006], [0, 0.006]], 22).rotateX(Math.PI / 2), S.copper); b.add(rod([0, 0.1, 0.03], [0, 0.29, 0.012], 0.008, 6), G.iron); }, -1.2 + i * 0.46, 1.72 - 0.3 + 0.18, 0.07, 0, [1, 1, 1], 0, 0, [1 - 0.07 * (i % 3), 1 - 0.07 * (i % 3), 1]); for (let i = 0; i < 9; i++) (i % 3 === 0 ? pot : jar)(k, -1.45 + i * 0.36, 1.994, 0.12, ...(i % 3 === 0 ? [0.085, 0.13, [S.copper, G.cream, G.green][(i / 3) % 3]!] : [[[0.42, 0.09, 0.025], [0.5, 0.33, 0.08], [0.17, 0.24, 0.07]][i % 3] as unknown as P3, 1.15]) as [never, never]); }));
  onWall(k, 'kitchen', 'w', (sg) => { k.at(sg * 47.6, 0, 0, 0, () => { shelf(k, 3.0, 2.42, 0.22); for (let i = 0; i < 12; i++) if (i % 4 === 3) plant(k, -1.3 + i * 0.235, 2.454, 0.11, 0.24, i % 3, G.cream); else tin(k, -1.3 + i * 0.235, 2.454, 0.11, label(i), 1.4); }); });
  onWall(k, 'kitchen', 'e', (sg) => { k.at(sg * 46.6, 0, 0, 0, () => { for (const y of [1.3, 1.68, 2.06]) shelf(k, 1.7, y); for (let i = 0; i < 7; i++) { plateAt(k, -0.68 + (i % 2) * 0.27, 1.334 + Math.floor(i / 2) * 0.012, 0.13); bowlAt(k, 0.0, 1.334 + i * 0.018, 0.13); mug(k, 0.22 + (i % 4) * 0.13, 1.714, 0.12, CUPS[i % 4]!, i); jar(k, -0.7 + i * 0.13, 1.714 * (i < 5 ? 1 : 1.22), 0.12, [[0.5, 0.33, 0.08], [0.38, 0.16, 0.05], [0.62, 0.55, 0.4]][i % 3] as unknown as P3, 1.05); } kettle(k, 0.5, 1.334, 0.13, G.rust, 1.1, 0.5); plant(k, -0.5, 2.094, 0.12, 0.34, 0, G.cream); plant(k, 0.5, 2.094, 0.12, 0.3, 2, G.rust); for (let i = 0; i < 4; i++) bottle(k, -0.12 + i * 0.1, 2.094, 0.12, [[0.2, 0.26, 0.08], [0.3, 0.14, 0.03]][i % 2] as unknown as P3, 1); }); });
  stand(k, P.table, 'c', (w, d) => { k.at(-w / 2 + 0.3, 0.884, d / 2 - 0.005, 0, () => thrown(k, 0.5, 0.2, G.checkRust, 4)); }); k.flat(2.4, 1.0, 110, rug('#94662c', '#e2d2a4', '#2c4632', '#6e2a18'), 50.3, F + 0.008, 50.2); void r;
}
export function pantry(k: Lodge): void {
  k.mood = MOOD.home; services.pantry(k); dress(k, 'pantry'); k.glows.push({ a: [58, F + 3, 48.6], color: LAMP, power: 9, reach: 4.5 });
  onWall(k, 'pantry', 'w', (sg) => k.at(sg * 47.45, 0, 0, 0, () => sconce(k, 0, 1.95))); onWall(k, 'pantry', 'n', (sg) => k.at(sg * 57.0, 0, 0, 0, () => sconce(k, 0, 1.95))); k.at(57.9, F + ROOMS.pantry.h, 46.1, 0, () => hangingPlant(k, 0.9));
}
export function infirmary(k: Lodge): void {
  const r = ROOMS.infirmary, P = FURN.infirmary; k.mood = MOOD.care; k.with('bed curtains'); services.infirmary(k); dress(k, 'infirmary');
  for (const [x, i] of [[44.23, 1], [46.52, 2], [48.8, 3]] as const) { k.at(x, F + 2.2, 10.62, -Math.PI / 2, () => drape(k, 0.34, 1.95, 5, 0.04, G.linenCloth, { seed: i, hem: D.cedarS })); k.rod([x, F + 2.215, 10.42], [x, F + 2.215, 12.7], 0.01, G.brass, 8); k.rod([x, F + 2.215, 12.68], [x, F + r.h, 12.68], 0.006, G.brass, 5); }
  (['bed0', 'bed1', 'bed2'] as const).forEach((n, i) => stand(k, P[n], 'n', (w, d) => { k.add(block(-w / 2 + 0.026, 0.52, d - 0.84, w / 2 - 0.026, 0.69, d - 0.075, 0.05), { ...G.quilt, c: [0.1 + 0.11 * i, 0.3, 0.12 + 0.06 * i] }); k.at(w / 2 + 0.28, 0.66, 0.2, 0, () => { if (i !== 1) k.many('nightLamp', (b) => { b.add(turn([[0, 0], [0.05, 0], [0.055, 0.01], [0.012, 0.03], [0.01, 0.15]], 14), G.brass); b.add(turn([[0.085, 0.12], [0.055, 0.25]], 18), { c: [1, 0.74, 0.45], r: 0.85, m: 0, e: 1.2 }); }, -0.05, 0, -0.08); }); }));
  k.lamp(43.6, F + 1.5, 10.95, 3, { to: [48.2, F + 1.5, 10.95], reach: 2.6, color: LAMP });
  k.flat(3.4, 1.9, 110, SEA, 45.9, F + 0.009, 15.2);
  onWall(k, 'infirmary', 'w', (sg) => { k.at(sg * 11.9, 0, 0, 0, () => { framed(k, 0.62, 0.46, 300, crayon(3), 0, 1.85); }); k.at(sg * 14.1, 0, 0, 0, () => sconce(k, 0, 1.95, 3.4, 4)); k.at(sg * 17.0, 0, 0, 0, () => sconce(k, 0, 1.95)); });
  onWall(k, 'infirmary', 's', (sg) => { k.at(sg * 48.4, 0, 0, 0, () => { shelf(k, 0.9, 1.85, 0.2); books(k, -0.4, 0.1, 1.884, 0.18, 11); plant(k, 0.28, 1.884, 0.1, 0.26, 2, G.cream); }); });
  k.at(51.2, F, 10.85, 0, () => plant(k, 0, 0, 0, 1.35, 0, G.cream)); k.at(42.2, F, 17.4, 0, () => plant(k, 0, 0, 0, 1.2, 1, G.green)); k.at(43.95, F, 12.75, -2.4, () => k.at(0, 0.84, -0.24, Math.PI, () => k.at(-0.2, 0, 0, 0, () => thrown(k, 0.36, 0.3, D.plaidOat))));
}
export function laundry(k: Lodge): void {
  k.mood = MOOD.care; services.laundry(k); dress(k, 'laundry'); k.glows.push({ a: [60.9, F + 2.9, 12.4], b: [60.9, F + 2.9, 16], color: LAMP, power: 10, reach: 4.5 }); onWall(k, 'laundry', 'w', (sg) => { k.at(sg * 14.6, 0, 0, 0, () => { sconce(k, 0, 1.95, 3.2, 4); }); }); k.flat(1.6, 0.9, 110, SEA, 60.0, F + 0.008, 15.2);
}
