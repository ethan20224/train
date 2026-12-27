import * as THREE from 'three';
import { rng } from '../../../concourse/geo';
import { PAT, S, block, plate, tint, type Surf } from '../bag';
import { ROCK, SAGE, SAGE_DARK, STEEL, WHITE, archway, ground, mould, patch, rock, rounded, block2, type Citadel, type V } from '../citadel/kit';
import { G, LAMP } from '../lodge/finish';
import { banker, sconce, signboard } from '../lodge/kit';
import { blooms, corkboard, thrown } from '../lodge/props';
import { tree } from '../lodge/street';
import { text } from '../print';
import { openBook } from '../rooms/command';
import { crayon, rug, sheetOfPaper, type Draw, type P3 } from '../rooms/kit';
import { framed } from '../rooms/entrance';
import { basket, books, boots, folded, lantern, mug, plant, wool } from '../rooms/props';
import { loaf } from '../rooms/services';
import { cushion } from '../rooms/cloth';
import { RIB, emblem, letters, sideWall } from './hall';
import { BOARD } from './board';
import { LOCK } from './patterns';
import { FEET, F, HALLS, NOOKS, VAULT } from './plan';
import { LIGHT } from './shape';

/** The clean side: forty metres of polished floor from Main Street to East Street, two trees, two alcoves to sit in, and the warm mouth of the Undercroft opposite the glass. */
const R = HALLS.concourse, A = HALLS.arch;
export const OPAL = (e = 2.2): Surf => ({ c: [1, 0.8, 0.55], r: 0.3, m: 0, e, p: 68 });
/** Lamp standard with three opal globes; its foot is the origin. */
export function standard(k: Citadel, h = 3.1): void {
  k.turn([[0.17, 0], [0.17, 0.05], [0.12, 0.08], [0.09, 0.32], [0.055, 0.4], [0.034, 0.5], [0.028, h - 0.55], [0.045, h - 0.5], [0.028, h - 0.44], [0.026, h]], SAGE_DARK, 0, 0, 0, 20); k.turn([[0.05, 0], [0.056, 0.02], [0.05, 0.04]], G.brass, 0, h - 0.5, 0, 18); k.turn([[0.095, 0], [0.1, 0.02], [0.093, 0.04]], G.brass, 0, 0.33, 0, 18);
  const ball = (x: number, y: number, z: number, r: number): void => { k.add(new THREE.SphereGeometry(r, 22, 16), OPAL(), x, y, z); k.turn([[r * 0.5, -r * 0.92], [r * 0.56, -r * 0.8], [r * 0.4, -r * 1.1], [0.03, -r * 1.3]], G.brass, x, y, z, 18); }; ball(0, h + 0.17, 0, 0.17); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, c = Math.cos(a), s = Math.sin(a); k.pipe([[0, h - 0.48, 0], [0.24 * c, h - 0.56, 0.24 * s], [0.38 * c, h - 0.42, 0.38 * s], [0.38 * c, h - 0.3, 0.38 * s]], 0.013, SAGE_DARK, 0.1); ball(0.38 * c, h - 0.13, 0.38 * s, 0.135); }
}
/** Raised bed with a tree in it and a seat all round. */
function island(k: Citadel, f: { x0: number; x1: number; z0: number; z1: number }, seed: number): void {
  const x = (f.x0 + f.x1) / 2, z = (f.z0 + f.z1) / 2, w = f.x1 - f.x0, d = f.z1 - f.z0, r = d / 2 - 0.02;
  k.at(x, F, z, 0, () => {
    k.shade(-w / 2, w / 2, -d / 2, d / 2, 0.8, 0.004, 0.3); const ring = (g: number): V[] => { const p = rounded(-w / 2 + g, -d / 2 + g, w / 2 - g, d / 2 - g, r - g, 9); return [...p, p[0]!].map(([a, b]) => [a, 0, b] as const); }, c = ring(0), out = (i: number): V => { const a = c[Math.max(0, i - 1)]!, b = c[Math.min(c.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[2] - a[2]) / l, 0, -(b[0] - a[0]) / l]; };
    mould(k, c, out, () => [0, 1, 0], [[0, -0.07], [0.05, -0.07], [0.06, 0], [0.34, 0.0], [0.36, -0.02], [0.37, -0.05]], { c: [0.68, 0.64, 0.56], r: 0.34, m: 0, p: 71 }); mould(k, c, out, () => [0, 1, 0], [[0.37, -0.4], [0.4, 0.02], [0.445, 0.03], [0.455, 0.0], [0.455, -0.4]], G.oakS); for (let i = 0; i < c.length - 1; i += 2) { const p = c[i]!, o = out(i); k.rod([p[0] + o[0] * 0.02, 0.446, p[2] + o[2] * 0.02], [p[0] - o[0] * 0.38, 0.458, p[2] - o[2] * 0.38], 0.0035, G.darkS, 4); }
    k.add(new THREE.ShapeGeometry(new THREE.Shape(rounded(-w / 2 + 0.36, -d / 2 + 0.36, w / 2 - 0.36, d / 2 - 0.36, r - 0.36 > 0.02 ? r - 0.36 : 0.02, 6).map(([a, b]) => new THREE.Vector2(a, b)))).rotateX(-Math.PI / 2), S.soil, 0, 0.42, 0);
    k.at(0.15, 0.04, 0, seed, () => tree(k)); const q = rng(seed * 31); for (let i = 0; i < 11; i++) { const a = -w / 2 + 0.55 + ((w - 1.1) * i) / 10; if (Math.abs(a - 0.15) < 0.24) continue; k.at(a, 0.28, (q() - 0.5) * 0.22, i * 2.2, () => plant(k, 0, 0, 0, 0.42 + 0.3 * q(), i % 3, S.soil)); } blooms(k, -w / 2 + 0.5, w / 2 - 0.5, 0.52, 0.12, 26, seed); blooms(k, -w / 2 + 0.5, w / 2 - 0.5, 0.52, -0.14, 26, seed + 3);
    for (const s of [-1, 1]) k.at(s * (w / 2 - 0.62), 0.42, 0, s, () => standard(k, 2.55)); k.at(0.9, 0.455, d / 2 - 0.18, 0.1, () => { if (seed > 5) { books(k, -0.12, 0.02, 0, 0.12, 4); mug(k, 0.14, 0, 0.02, [0.42, 0.12, 0.06], 1); } else folded(k, 0, 0, 0, 0.36, 0.26, 2, G.plaidGreen, 0.2); });
  });
  k.lamp(x, F + 2.75, z, 21, { reach: 9.5, color: LAMP, to: [x + 0.01, F + 2.75, z] });
}
/** Alcove in the south wall: oak and wool, low, with a lamp; the hall is what one looks at. */
function nook(k: Citadel, x: number, i: number): void {
  const w = NOOKS.w, h = NOOKS.h, d = NOOKS.depth, sp = 1.45, half = w / 2;
  k.at(x, F, R.z0, 0, () => {
    archway(k, w, h, d, { spring: sp, n: 2.6, wall: WHITE, lining: { ...G.plaster, c: [0.66, 0.55, 0.39] }, trim: G.oakS, trimW: 0.16, trimD: 0.06, floor: G.floor }); k.face([-half, 0, -d], [half, 0, -d], [half, 1.2, -d], [-half, 1.2, -d], G.oakPanel, 0.2); k.face([-half, 1.2, -d], [half, 1.2, -d], [half, h, -d], [-half, h, -d], { ...G.plaster, c: [0.66, 0.55, 0.39] }, 0.2, 1.2); k.box(-half, 1.19, -d, half, 1.235, -d + 0.05, G.oakS, 0.006);
    // the seat goes round three sides
    const wool1: Surf = { ...S.wool, c: i ? [0.42, 0.21, 0.075] : [0.16, 0.235, 0.15] }, y = 0.4; k.box(-half, 0, -d, half, y, -d + 0.62, G.oakV, 0.008); for (const s of [-1, 1]) k.box(s * half, 0, -d + 0.6, s * (half - 0.56), y, -0.24, G.oakV, 0.008); k.box(-half + 0.55, 0.02, -d + 0.6, half - 0.55, 0.1, -d + 0.632, G.darkS);
    const n = 3; for (let q = 0; q < n; q++) { const a = -half + 0.04 + ((w - 0.08) * q) / n; k.add(cushion(a + 0.01, y, -d + 0.02, a + (w - 0.08) / n - 0.01, y + 0.13, -d + 0.61, 0.045, 0.02, q + i), wool1); k.add(cushion(a + 0.03, 0, -0.07, a + (w - 0.08) / n - 0.03, 0.44, 0.06, 0.055, 0.03, q * 3 + i), tint(wool1, 1.15), 0, y + 0.12, -d + 0.11, 0, -0.16); } for (const s of [-1, 1]) k.add(cushion(s > 0 ? half - 0.55 : -half + 0.02, y, -d + 0.62, s > 0 ? half - 0.02 : -half + 0.55, y + 0.13, -0.26, 0.045, 0.02, 7 + s), wool1);
    k.add(cushion(-0.2, 0, -0.06, 0.2, 0.36, 0.07, 0.055, 0.035, 9 + i), i ? G.plaidRust : G.checkGreen, -half + 0.34, y + 0.13, -d + 0.27, 0.5, -0.2); k.add(cushion(-0.19, 0, -0.06, 0.19, 0.34, 0.07, 0.055, 0.035, 12 + i), G.knit, half - 0.36, y + 0.13, -d + 0.26, -0.45, -0.2); k.at(half - 0.3, y + 0.135, -0.26, 0, () => thrown(k, 0.24, 0.32, i ? G.plaidGreen : G.plaidRust, i + 2));
    // round table, shelf, lamp
    k.at(0.15, 0, -d + 0.98, 0, () => { k.turn([[0.17, 0], [0.17, 0.02], [0.03, 0.05], [0.025, 0.5], [0.06, 0.53]], G.iron, 0, 0, 0, 20); k.turn([[0, 0.53], [0.27, 0.53], [0.285, 0.545], [0.28, 0.565], [0, 0.565]], G.oakS, 0, 0, 0, 32); mug(k, -0.1, 0.565, 0.06, [0.62, 0.55, 0.42], 2); if (i) { k.many('ball', (b) => b.add(new THREE.SphereGeometry(0.052, 14, 10), S.wool), 0.08, 0.61, -0.04, 0, [1.1, 0.5, 0.35]); for (const s of [-1, 1]) k.rod([0.02, 0.63, 0.02 * s], [0.26, 0.6, 0.1 * s], 0.004, G.brass, 6); k.add(cushion(0.02, 0.566, 0.03, 0.22, 0.584, 0.2, 0.008, 0.002, 2), G.knit); } else { openBook(k, 0.05, 0.566, -0.02, 0.4, ['A quiet afternoon.', 'Four came in by the Deep Way.', 'The small one waved.', 'Lamps at six.']); } });
    k.box(-0.95, 1.52, -d, 0.95, 1.545, -d + 0.17, G.oakS, 0.004); books(k, -0.9, -0.1, 1.545, -d + 0.155, 5 + i * 9); plant(k, 0.72, 1.545, -d + 0.09, 0.26, i, G.cream); lantern(k, 0.25, 1.545, -d + 0.09); k.rod([0, h, -0.75], [0, 2.02, -0.75], 0.005, G.brass, 6); k.turn([[0.03, 0.17], [0.07, 0.15], [0.17, 0.04], [0.19, 0]], G.brass, 0, 1.86, -0.75, 26); k.turn([[0.185, 0.002], [0.16, 0.04], [0.06, 0.14]], { c: [1, 0.78, 0.5], r: 0.6, m: 0, e: 0.9 }, 0, 1.86, -0.75, 26); k.add(new THREE.SphereGeometry(0.036, 12, 8), { c: LAMP, r: 0.4, m: 0, e: 8 }, 0, 1.885, -0.75);
    k.flat(1.7, 0.9, 120, rug(i ? '#6d2a1c' : '#2a4531', '#d6c193', '#8a5a22', '#17201a'), 0.0, 0.012, 0.3, 0); k.lamp(0, 1.8, -0.72, 6.5, { reach: 4.6, color: LAMP });
  });
}
const COURT: Surf = { c: [0.6, 0.5, 0.37], r: 0.27, m: 0, p: LOCK.court };
/** Where the all-safe board hangs: its enamel, brass and lamps. The words on it are index.ts's, because they change. */
function board(k: Citadel): void {
  const B = BOARD; k.at(B.x, F, R.z0, 0, () => { k.add(plate(rounded(-B.w / 2 - 0.14, B.y - B.h / 2 - 0.14, B.w / 2 + 0.14, B.y + B.h / 2 + 0.14, 0.16, 6), 0.09, 0.03), G.oakS); k.add(plate(rounded(-B.w / 2 - 0.04, B.y - B.h / 2 - 0.04, B.w / 2 + 0.04, B.y + B.h / 2 + 0.04, 0.1, 6), 0.03, 0.01), G.brass, 0, 0, 0.09); k.box(-B.w / 2, B.y - B.h / 2, 0.1, B.w / 2, B.y + B.h / 2, 0.125, { c: [0.035, 0.06, 0.045], r: 0.24, m: 0, p: PAT.glaze }, 0.01);
    for (const s of [-1, 0, 1]) { k.pipe([[s * 1.45, B.y + B.h / 2 + 0.1, 0.05], [s * 1.45, B.y + B.h / 2 + 0.42, 0.1], [s * 1.45, B.y + B.h / 2 + 0.44, 0.4], [s * 1.45, B.y + B.h / 2 + 0.36, 0.5]], 0.012, G.brass, 0.12); k.turn([[0.03, 0.09], [0.06, 0.07], [0.1, 0], [0.095, 0.002], [0.05, 0.06]], G.brass, s * 1.45, B.y + B.h / 2 + 0.27, 0.5, 22); k.add(new THREE.SphereGeometry(0.035, 12, 8), { c: LAMP, r: 0.4, m: 0, e: 6 }, s * 1.45, B.y + B.h / 2 + 0.3, 0.5); } k.glow(4.6, 0.9, 0, B.y + B.h / 2 + 0.12, 0.13, 0.3); });
}
/** Two long seats along the glass, and what people have left on them for a minute. */
function seats(k: Citadel): void {
  for (const [i, f] of [FEET.concourse.seatW, FEET.concourse.seatE].entries()) { const w = f.x1 - f.x0, wool1: Surf = { ...S.wool, c: i ? [0.4, 0.2, 0.08] : [0.16, 0.235, 0.15] }; k.at((f.x0 + f.x1) / 2, F, f.z1, Math.PI, () => {
    k.shade(-w / 2, w / 2, 0.05, 0.66); for (const s of [-1, 0, 1]) { const x = s * (w / 2 - 0.09); k.box(x - 0.04, 0, 0.08, x + 0.04, 0.4, 0.62, G.oakS, 0.014); k.box(x - 0.035, 0.36, 0.06, x + 0.035, 0.96, 0.13, G.oakS, 0.012); } k.add(block(-w / 2, 0.36, 0.08, w / 2, 0.41, 0.66, 0.016), G.oak); for (const y of [0.56, 0.72, 0.88]) k.box(-w / 2 + 0.02, y - 0.05, 0.1, w / 2 - 0.02, y + 0.05, 0.13, G.oakS, 0.012); for (const s of [-1, 1]) { k.box(s * (w / 2 - 0.13), 0.6, 0.08, s * (w / 2 - 0.03), 0.64, 0.64, G.oakS, 0.012); k.box(s * (w / 2 - 0.1), 0.4, 0.56, s * (w / 2 - 0.05), 0.61, 0.62, G.oakS, 0.01); }
    for (let q = 0; q < 3; q++) { const a = -w / 2 + 0.14 + ((w - 0.28) * q) / 3; k.add(cushion(a + 0.01, 0.41, 0.14, a + (w - 0.28) / 3 - 0.01, 0.51, 0.65, 0.04, 0.014, q + i), wool1); } k.add(cushion(-0.2, 0, -0.06, 0.2, 0.34, 0.06, 0.05, 0.03, 4 + i), i ? G.checkGreen : G.plaidRust, w / 2 - 0.42, 0.52, 0.25, 0.3, -0.2); k.at(-w / 2 + 0.55, 0.52, 0.62, 0, () => thrown(k, 0.44, 0.3, i ? G.plaidGreen : G.knit, i + 6));
    if (i) { books(k, 0.1, 0.34, 0.515, 0.42, 6); mug(k, 0.52, 0.515, 0.4, [0.5, 0.16, 0.07], 1); boots(k, -0.3, 0, 0.84, 0.2, G.leatherTan, 0.62); } else { basket(k, 0.2, 0.515, 0.38, 0.19, 0.16, wool(4)); k.at(-0.32, 0.515, 0.38, 0.3, () => folded(k, 0, 0, 0, 0.34, 0.26, 2, G.plaidRust, 0.1)); k.rod([w / 2 + 0.06, 0.02, 0.2], [w / 2 - 0.02, 0.86, 0.1], 0.013, S.bakelite, 8); k.pipe([[w / 2 - 0.02, 0.84, 0.1], [w / 2 - 0.03, 0.95, 0.09], [w / 2 - 0.03, 0.96, 0.2]], 0.013, G.oakS, 0.05); }
  }); k.at((f.x0 + f.x1) / 2, F, f.z0 - 0.62, 0, () => k.flat(2.0, 0.95, 120, rug(i ? '#6d2a1c' : '#2a4531', '#d6c193', '#8a5a22', '#17201a'), 0, 0.007, 0, 0)); }
  // a child's scooter against the tree's seat, a ball that got away
  k.at(79.2, F, 38.9, 0.5, () => { k.box(-0.26, 0.09, -0.05, 0.26, 0.115, 0.05, S.enamelRed, 0.01); for (const x of [-0.31, 0.31]) k.add(new THREE.TorusGeometry(0.065, 0.02, 8, 20), S.rubber, x, 0.085, 0); k.rod([0.29, 0.09, 0], [0.22, 0.68, 0], 0.013, S.enamelRed, 8); k.rod([0.22, 0.68, -0.15], [0.22, 0.68, 0.15], 0.013, G.brass, 8); }); k.add(new THREE.SphereGeometry(0.11, 22, 16), S.enamelRed, 90.3, F + 0.11, 37.2);
}
/** The six steps, for whoever is waiting for somebody: drawn as a line with a stop for each. */
const how: Draw = (g, w, h) => {
  g.fillStyle = '#ece4cd'; g.fillRect(0, 0, w, h); g.fillStyle = '#2c3d2e'; g.fillRect(0, 0, w, h * 0.2); text(g, 'HOW WE COME HOME', w / 2, h * 0.105, h * 0.1, '#efe3c2', { spacing: 0.2, max: w * 0.9 }); const n = [['1', 'BOOTS, COAT, BAG'], ['2', 'WATER, CHECK, ARCH'], ['3', 'AIR'], ['4', 'WARM WATER'], ['5', 'CLEAN CLOTHES'], ['6', 'HOME']] as const, y = h * 0.5; g.strokeStyle = '#6f8a66'; g.lineWidth = h * 0.03; g.beginPath(); g.moveTo(w * 0.09, y); g.lineTo(w * 0.91, y); g.stroke();
  n.forEach(([d, s], i) => { const x = w * (0.09 + i * 0.164), r = h * 0.13; g.fillStyle = i === 5 ? '#c98a34' : '#3f5a40'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#ece4cd'; g.lineWidth = r * 0.12; g.beginPath(); g.arc(x, y, r * 0.84, 0, 7); g.stroke(); text(g, d, x, y + r * 0.04, r * 1.1, '#fff6dc', { spacing: 0 }); text(g, s, x, h * 0.74, h * 0.052, '#2a251c', { spacing: 0.04, max: w * 0.155 }); }); text(g, 'It takes about a minute. The water is from the hot spring. Nobody is ever sent away.', w / 2, h * 0.9, h * 0.052, '#5a4a30', { weight: 500, spacing: 0.02, max: w * 0.92 });
};

export function concourse(k: Citadel): void {
  k.mood = { ambient: [0.7, 0.62, 0.5], haze: [0.045, 0.038, 0.028, 0.0035], env: 0.85 }; k.lamps.push(LIGHT.skyS, LIGHT.skyN, LIGHT.coveS);
  ground(k, R.x0, R.x1, R.z0, R.z1 + 0.05, F, COURT); const nk = NOOKS.x.map((x) => [x - NOOKS.w / 2, x + NOOKS.w / 2, NOOKS.h] as const); sideWall(k, R.z0, 1, R.x0, R.x1, [nk[0]!, [A.x0, A.x1, A.h], nk[1]!]); NOOKS.x.forEach((x, i) => nook(k, x, i)); island(k, FEET.concourse.islandW, 2); island(k, FEET.concourse.islandE, 8);

  // the arch to the Undercroft: white stone that turns to raw rock on the way, and warm light beyond
  k.at((A.x0 + A.x1) / 2, F, R.z0, 0, () => {
    const w = A.x1 - A.x0, h = A.h, st: Surf = { ...G.stone, c: [0.56, 0.49, 0.38] }; archway(k, w, h, 0.5, { wall: WHITE, lining: st, trim: st, trimW: 0.5, trimD: 0.12, foot: { ...st, c: [0.42, 0.36, 0.27] }, seg: 36 }); for (let i = 0; i < 17; i++) { const a = Math.PI * ((i + 0.5) / 17), c = Math.cos(a), s = Math.sin(a), sp = h - w / 2; k.rod([(w / 2 + 0.02) * c, sp + (w / 2 + 0.02) * s, 0.122], [(w / 2 + 0.49) * c, sp + (w / 2 + 0.49) * s, 0.122], 0.006, tint(st, 0.45), 4); }
    const D = A.z1 - A.z0, pt = (u: number): readonly [number, number, number, number] => { const sp = h - w / 2, l = 2 * sp + (Math.PI * w) / 2, s = u * l; if (s < sp) return [-w / 2, s, 1, 0]; if (s > l - sp) return [w / 2, l - s, -1, 0]; const a = Math.PI - (s - sp) / (w / 2); return [(w / 2) * Math.cos(a), sp + (w / 2) * Math.sin(a), -Math.cos(a), -Math.sin(a)]; };
    rock(k, 46, 16, (u, v) => { const [x, y] = pt(u); return [x, y, -0.48 - (D - 0.48) * v]; }, (u) => { const [, , a, b] = pt(u); return [a, b, 0]; }, 0.7, (u, v) => [u * 11.5, v * D], ROCK, (u, v) => Math.min(1, v * 2.4) * Math.min(1, 0.25 + 5 * Math.min(u, 1 - u)));
    k.face([-w / 2 - 0.3, 0.002, 0], [w / 2 + 0.3, 0.002, 0], [w / 2 + 0.3, 0.002, -D], [-w / 2 - 0.3, 0.002, -D], { ...S.slab, c: [0.5, 0.42, 0.31], r: 0.5 }); k.box(-w / 2, 0.0, -0.06, w / 2, 0.006, 0.06, G.brass, 0.001);
    for (const s of [-1, 1]) k.at(s * (w / 2 + 1.05), 0, 0, 0, () => sconce(k, 0, 2.25, 0)); k.print(4.4, 0.46, 240, signboard('The Undercroft', 'THE SQUARE BELOW   MARKET   FOUNTAIN   HOMES ON THE TERRACES', { bg: '#4a3320', fg: '#f0d9a0' }), 0, 5.02, 0.14, 0, 0, 0, undefined, { r: 0.45 }); k.box(-2.28, 4.76, 0, 2.28, 5.28, 0.135, { c: [0.13, 0.08, 0.045], r: 0.4, m: 0, p: 4 }, 0.01); k.glow(5.4, 1.6, 0, 5.05, 0.16, 0.3); for (const s of [-1, 1]) k.at(s * 1.9, 3.35, -1.7, s, () => { k.rod([0, 0.05, 0], [0, 0.75, 0], 0.006, G.iron, 5); lantern(k, 0, -0.24, 0); });
    k.lamp(0, 3.0, -2.2, 30, { reach: 8.5, color: [1, 0.62, 0.3] });
  });
  // what hangs on the wall between them
  k.at(78.4, F, R.z0, 0, () => { framed(k, 3.0, 1.35, 300, how, 0, 2.25); for (const s of [-1, 1]) sconce(k, s * 2.0, 2.3, 0); });
  k.at(91.6, F, R.z0, 0, () => { corkboard(k, 2.9, 1.35, 2.2, [[crayon(2), 0.44, 0.32, -1.1, 0.3], [crayon(0), 0.44, 0.32, -0.55, 0.22], [crayon(7), 0.42, 0.31, 0.98, 0.32], [crayon(3), 0.42, 0.3, -1.05, -0.32], [crayon(6), 0.42, 0.3, 1.02, -0.22], [sheetOfPaper('CAME IN THIS WEEK', ['Mon|3, and a dog', 'Tue|nobody', 'Wed|the Hales', 'Thu|11 from Low Tide', 'Fri|one, singing']), 0.42, 0.52, 0.02, 0.2], [sheetOfPaper('PLEASE', ['Whoever found', 'a brown glove on the', 'landing: it is Mr. Osei\u2019s.', 'The left one.'], { hand: true, paper: '#e3d9b8' }), 0.34, 0.26, 0.5, 0.18], [sheetOfPaper('ON THE DOOR', ['Early|Ines', 'Late|Otto', 'Night|E. Marsh']), 0.32, 0.3, -0.45, -0.3], [crayon(4), 0.4, 0.29, 0.4, -0.32]], [[0, 1], [5, 6]]); k.print(2.4, 0.2, 260, letters('Look who came home', '#5a6e55'), 0, 3.05, 0.006); for (const s of [-1, 1]) sconce(k, s * 2.0, 2.3, 0); });
  for (const x of [66.6]) k.at(x, F, R.z0, 0, () => { sconce(k, 0, 2.3, 0); });
  board(k); seats(k);
  // welcome table by the last door: tea, blankets, bread, a book to write one's name in
  k.at((FEET.concourse.welcome.x0 + FEET.concourse.welcome.x1) / 2, F, R.z1 - 0.03, Math.PI, () => {
    const w = 1.96, d = 0.72, y = 0.86; k.shade(-w / 2, w / 2, 0.1, d + 0.1); k.add(block(-w / 2, y - 0.045, 0.1, w / 2, y, d + 0.12, 0.014), G.oak); for (const s of [-1, 1]) for (const z of [0.18, d + 0.04]) k.turn([[0.026, 0], [0.032, 0.05], [0.024, 0.12], [0.034, 0.55], [0.028, 0.8]], G.oakS, s * (w / 2 - 0.09), 0, z, 12); k.box(-w / 2 + 0.08, y - 0.15, d + 0.02, w / 2 - 0.08, y - 0.045, d + 0.05, G.oakS); k.box(-w / 2 + 0.1, 0.2, 0.18, w / 2 - 0.1, 0.225, d, G.oak); for (let i = 0; i < 4; i++) folded(k, -0.68 + i * 0.45, 0.225, 0.44, 0.38, 0.4, 3 + (i % 2), [G.plaidGreen, G.knit, G.plaidRust, wool(1)][i]!);
    k.at(0.62, y, 0.38, 0, () => { k.turn([[0.12, 0], [0.13, 0.03], [0.1, 0.06], [0.13, 0.1], [0.15, 0.2], [0.15, 0.36], [0.13, 0.42], [0.05, 0.46], [0.04, 0.49], [0, 0.5]], S.copper, 0, 0, 0, 28); k.turn([[0.022, 0], [0.028, 0.02], [0, 0.045]], G.oakS, 0, 0.5, 0, 12); k.pipe([[0, 0.1, 0.13], [0, 0.1, 0.21], [0, 0.06, 0.22]], 0.011, G.brass, 0.02); for (const s of [-1, 1]) k.pipe([[s * 0.14, 0.34, 0], [s * 0.2, 0.32, 0], [s * 0.2, 0.24, 0], [s * 0.15, 0.22, 0]], 0.008, G.brass, 0.03); }); for (let i = 0; i < 7; i++) mug(k, 0.18 + 0.1 * (i % 3), y, 0.3 + 0.12 * Math.floor(i / 3), ([[0.62, 0.55, 0.42], [0.2, 0.28, 0.18], [0.5, 0.16, 0.07]] as const)[i % 3]!, i);
    openBook(k, -0.12, y + 0.002, 0.6, 0.05, ['Welcome. Write your name:', 'Ilse and Tomas', 'Berg, from the ferry', 'Two Okoros, one cello', 'The twins (both)', 'Rosa, again']); basket(k, -0.62, y, 0.42, 0.21, 0.14); for (let i = 0; i < 4; i++) loaf(k, -0.7 + 0.08 * (i % 2), y + 0.1 + 0.045 * i, 0.4, i * 1.2); banker(k, -0.28, y, 0.28, 0.1, 0); k.print(1.5, 0.15, 300, signboard('Tea is hot. Sit where you like.'), 0, y - 0.098, d + 0.052);
  });
  // laid into the floor: the emblem in brass, and a word at the arch
  k.flat(3.4, 3.4, 130, (g, w, h) => { const c = w / 2; g.strokeStyle = '#a8864a'; g.lineWidth = w * 0.012; for (const r of [0.47, 0.38]) { g.beginPath(); g.arc(c, c, w * r, 0, 7); g.stroke(); } g.fillStyle = 'rgba(66,92,64,0.92)'; g.beginPath(); g.arc(c, c, w * 0.462, 0, 7); g.arc(c, c, w * 0.388, 0, 7, true); g.fill(); g.font = `600 ${w * 0.052}px "Gill Sans", "Helvetica Neue", sans-serif`; g.fillStyle = '#efe0b8'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [i, ch] of [...'THERE IS ROOM FOR EVERYONE  \u00b7  THERE IS ROOM FOR EVERYONE  \u00b7  '].entries()) { g.save(); g.translate(c, c); g.rotate((i / 62) * Math.PI * 2); g.fillText(ch, 0, -w * 0.425); g.restore(); } g.save(); g.translate(w * 0.2, h * 0.2); emblem('#a8864a')(g, w * 0.6, h * 0.6); g.restore(); }, 85, F + 0.004, 39.6, 0, undefined, { r: 0.3, m: 0.25 });
  // four hoops of opal light hung low over the floor: the hall has its day above, and this under it
  for (const x of [69.45, 80.0, 90.0, 100.95]) k.at(x, F + 4.7, 39.6, 0, () => { k.add(new THREE.TorusGeometry(1.15, 0.075, 12, 72).rotateX(Math.PI / 2), OPAL(1.9)); k.add(new THREE.TorusGeometry(1.15, 0.05, 8, 72).scale(1, 1, 1).rotateX(Math.PI / 2), G.brass, 0, 0.062, 0); for (let i = 0; i < 3; i++) { const a = i * 2.094; k.rod([1.15 * Math.cos(a), 0.08, 1.15 * Math.sin(a)], [0, 2.3, 0], 0.008, G.brass, 6); k.turn([[0.03, -0.02], [0.045, 0.03], [0.02, 0.09]], G.brass, 1.15 * Math.cos(a), 0.05, 1.15 * Math.sin(a), 12); } k.turn([[0.02, -0.06], [0.06, 0], [0.05, 0.05], [0.02, 0.1]], G.brass, 0, 2.3, 0, 16); k.rod([0, 2.3, 0], [0, 6.2, 0], 0.01, G.brass, 7); });
  k.lamp(69.5, F + 4.4, 39.6, 17, { reach: 9, color: LAMP, to: [101, F + 4.4, 39.6] });
  for (const [x, s] of [[65.3, 1]] as const) k.lamp(x, F + 2.7, 42.4, 7, { reach: 5.5, color: LAMP, to: [x + s * 0.6, F + 2.7, 42.4] });
  k.lamp(101.7, F + 3.7, 34.4, 7, { reach: 4.6, color: LAMP });
  k.lamp(87.6, F + 3.4, 47.2, 6, { reach: 8, color: [0.86, 1, 0.86] }); // the arch's glow through the glass: index.ts gives it its colour
}
/** Which lamp of a piece is the scan arch's. */
export const ARCH_LAMP = 'last';
export type { P3 }; void STEEL; void SAGE; void RIB; void VAULT; void patch; void block2;
