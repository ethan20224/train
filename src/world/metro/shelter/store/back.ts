import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { turn } from '../bag';
import { archway, block2, inward, mould, type Citadel, type V } from '../citadel/kit';
import type { ZoneBuild } from '../citadel/zones';
import { G, LAMP } from '../lodge/finish';
import { streetBench } from '../lodge/props';
import { drawEmblem, text } from '../print';
import type { Draw } from '../rooms/kit';
import { bucket, mug } from '../rooms/props';
import { STORES } from './figures';
import { BASE, BUFF, COAL, GALV, INK, OCHRE, RED, WHITEWASH, enamel } from './finish';
import { FEET, RACK, S, SEALED, SEALED_H, SEALED_W } from './plan';
import { backWall, hall } from './shell';

/** The far end: two arches in the rock with the red doors of the other stores in them, shut and sealed, and a bench between to rest on before walking back. */
const Q = Math.PI / 2, W = SEALED_W, H = SEALED_H, SPRING = 2.2, OVAL = 2.3;
/** Outline of the opening, less `e` all round, from the foot on one side to the foot on the other. */
const outline = (e: number, seg = 26): P2[] => { const w = W / 2 - e, p: P2[] = [[-w, 0]]; for (let i = 0; i <= seg; i++) { const a = Math.PI * (1 - i / seg), c = Math.cos(a), s = Math.sin(a); p.push([w * Math.sign(c) * Math.abs(c) ** (2 / OVAL), SPRING + (H - e - SPRING) * Math.abs(s) ** (2 / OVAL)]); } p.push([w, 0]); return p; };
const topAt = (x: number, e: number): number => SPRING + (H - e - SPRING) * (1 - Math.min(1, Math.abs(x) / (W / 2 - e)) ** OVAL) ** (1 / OVAL);
const paper = (n: number): Draw => (g, w, h) => { g.fillStyle = '#e7d8ae'; g.fillRect(0, 0, w, h); g.fillStyle = '#8a2413'; g.fillRect(0, h * 0.08, w, h * 0.03); g.fillRect(0, h * 0.89, w, h * 0.03); text(g, `SEALED  STORE ${n}  06.2035`, w * 0.36, h * 0.5, h * 0.34, INK, { weight: 700, max: w * 0.58, spacing: 0.05 }); g.font = `${h * 0.42}px "Snell Roundhand", "Noteworthy", Georgia, serif`; g.fillStyle = '#22264a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P. Aldane', w * 0.82, h * 0.5, w * 0.24); };
function door(k: Citadel, n: 2 | 3, z: number): void {
  k.at(S.x1, 0, z, -Q, () => {
    archway(k, W, H, 0.5, { spring: SPRING, n: OVAL, wall: WHITEWASH, lining: G.stone, trim: G.stone, trimW: 0.44, trimD: 0.16, foot: G.stone }); k.shade(-W / 2, W / 2, -0.3, 0.1, 0.8);
    const D = -0.3, e = 0.02, sh = new THREE.Shape(outline(e).map(([x, y]) => new THREE.Vector2(x, y))); k.add(new THREE.ShapeGeometry(sh, 4), RED, 0, 0, D); // two leaves of ribbed plate
    const rim = outline(e), inn = inward(rim); mould(k, rim.map(([x, y]): V => [x, y, D]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], block2(0.3, 0.075, 0.015), RED); for (const s of [-1, 1]) { k.box(s * 0.004, 0.02, D, s * 0.16, topAt(0.16, e) - 0.02, D + 0.075, RED, 0.012); for (const y of [0.1, 1.12, 2.12]) k.box(s * 0.16, y, D, s * (W / 2 - 0.12), y + 0.16, D + 0.06, RED, 0.012); }
    k.box(-0.004, 0, D, 0.004, H - 0.03, D + 0.085, COAL, 0.001); for (const s of [-1, 1]) for (const [y0, y1] of [[0.34, 1.04], [1.36, 2.04]] as const) { k.box(s * 0.24, y0, D, s * 1.6, y1, D + 0.022, { ...RED, c: [0.29, 0.038, 0.022] }, 0.016); }
    for (let i = 0; i < 14; i++) for (const s of [-1, 1]) for (const y of [0.18, 1.2, 2.2]) { k.many('doorRivet', (b) => b.add(new THREE.SphereGeometry(0.02, 9, 6).scale(1, 1, 0.55), RED), s * (0.22 + i * 0.105), y, D + 0.062); } for (let i = 3; i < rim.length - 3; i += 1) k.many('doorRivet', () => undefined, rim[i]![0] + inn[i]![0] * 0.08, rim[i]![1] + inn[i]![1] * 0.08, D + 0.078);
    // hinges, a wheel on each leaf, the bar across and what seals it
    for (const s of [-1, 1]) { for (const y of [0.62, 1.95]) { k.box(s * (W / 2 - 0.75), y - 0.06, D + 0.05, s * (W / 2 - 0.02), y + 0.06, D + 0.1, COAL, 0.012); k.rod([s * (W / 2 - 0.08), y - 0.16, D + 0.1], [s * (W / 2 - 0.08), y + 0.16, D + 0.1], 0.05, COAL, 14); } k.at(s * 0.72, 1.62, D + 0.03, 0, () => { k.turn([[0.11, 0], [0.1, 0.05], [0.04, 0.07], [0.035, 0.17]], G.brass, 0, 0, 0, 22, Q); k.add(new THREE.TorusGeometry(0.25, 0.021, 10, 36), G.brass, 0, 0, 0.17); for (let i = 0; i < 5; i++) k.rod([0, 0, 0.17], [0.245 * Math.cos(i * 1.257 + 0.3), 0.245 * Math.sin(i * 1.257 + 0.3), 0.17], 0.012, G.brass, 8); k.turn([[0.05, 0], [0.045, 0.03], [0, 0.035]], G.brass, 0, 0, 0.16, 16, Q); }); }
    k.box(-0.62, 1.02, D + 0.09, 0.62, 1.14, D + 0.14, GALV, 0.01); for (const s of [-1, 1]) k.box(s * 0.5 - 0.05, 0.96, D + 0.06, s * 0.5 + 0.05, 1.2, D + 0.16, COAL, 0.01); k.box(-0.07, 0.9, D + 0.13, 0.07, 1.04, D + 0.19, G.brass, 0.014); k.add(new THREE.TorusGeometry(0.048, 0.011, 7, 16, Math.PI), GALV, 0, 1.04, D + 0.16); k.rod([0.06, 0.92, D + 0.17], [0.12, 0.78, D + 0.16], 0.003, G.brass, 5); k.turn([[0, -0.008], [0.034, -0.008], [0.036, 0], [0.034, 0.008], [0, 0.008]], { c: [0.2, 0.2, 0.2], r: 0.5, m: 0.8, p: 60 }, 0.13, 0.75, D + 0.16, 16, Q); k.print(0.92, 0.12, 460, paper(n), 0.02, 1.3, D + 0.088, 0, 0, -0.03, undefined, { r: 0.85 });
    // letters, painted right on the plate
    k.print(2.7, 0.62, 260, (g, w, h) => { text(g, `STORE ${n}`, w / 2, h * 0.52, h * 0.86, '#f0dfb4', { weight: 700, spacing: 0.1, max: w * 0.96 }); }, 0, 2.72, D + 0.0875, 0, 0, 0, undefined, { r: 0.45 }); k.print(1.5, 0.2, 320, (g, w, h) => { text(g, n === 2 ? `GRAIN   ${STORES.store2.toLocaleString('en-US')} t` : `BLOCK STACK   ${STORES.store3.toLocaleString('en-US')} t`, w / 2, h * 0.52, h * 0.7, '#e0b861', { weight: 700, spacing: 0.08, max: w * 0.96 }); }, 0, 3.24, D + 0.0875, 0, 0, 0, undefined, { r: 0.45 });
    // lamp over the arch, on an iron bracket
    k.pipe([[0, H + 0.62, 0.02], [0, H + 0.86, 0.3], [0, H + 0.8, 0.78], [0, H + 0.62, 0.8]], 0.018, G.iron, 0.16, 8); k.add(turn([[0.03, 0.2], [0.06, 0.18], [0.1, 0.12], [0.25, 0.03], [0.26, 0]], 28), G.green, 0, H + 0.4, 0.8); k.add(turn([[0.255, 0.002], [0.1, 0.11]], 28), { c: [1, 0.78, 0.5], r: 0.6, m: 0, e: 1.5 }, 0, H + 0.4, 0.8); k.add(new THREE.SphereGeometry(0.06, 14, 10), { c: LAMP, r: 0.4, m: 0, e: 8 }, 0, H + 0.43, 0.8); k.lamp(0, H + 0.3, 1.25, 11, { reach: 7, color: LAMP, cut: 0.02 });
  });
}
export function back(k: Citadel): void {
  k.mood = { ambient: [1.4, 1.05, 0.72], haze: [0.05, 0.034, 0.018, 0.0062], env: 0.8 }; k.lamps.push(...BASE); hall(k, RACK.x1 + 0.2, S.x1); backWall(k);
  k.at(0, S.y, 0, 0, () => {
    k.box(RACK.x1 - 4.41, 0.4, 2, RACK.x1 - 4.4, 0.41, 2.01, COAL, 0.001); for (const q of SEALED) door(k, q.n, q.z);
    // between the doors: who it is all for, a bench, the end of the rails
    k.at(S.x1 - 0.1, 0, 2.5, -Q, () => { k.box(-0.98, 1.35, -0.1, 0.98, 3.05, 0.03, G.oakS, 0.02); k.print(1.84, 1.58, 330, (g, w, h) => { enamel('#22352c', '#f0e2b8', [['TEN YEARS OF BREAD', 0.52, 0.12], ['FOR EVERYONE, IN EQUAL SHARES', 0.68, 0.075], ['KEPT SINCE 2035', 0.84, 0.055]])(g, w, h); drawEmblem(g, w / 2, h * 0.24, h * 0.13, '#d9a441'); }, 0, 2.2, 0.0315, 0, 0, 0, undefined, { r: 0.4 }); k.lamp(0, 3.6, 0.9, 5, { reach: 5, color: LAMP, cut: 0.02 }); k.pipe([[0, 3.08, 0.0], [0, 3.5, 0.12], [0, 3.48, 0.42]], 0.012, G.brass, 0.1); k.rod([-0.4, 3.46, 0.44], [0.4, 3.46, 0.44], 0.045, G.brass, 14); k.rod([-0.36, 3.43, 0.45], [0.36, 3.43, 0.45], 0.03, { c: LAMP, r: 0.4, m: 0, e: 5 }, 10); k.at(0, 0, 0.42, 0, () => { streetBench(k, 1.7); mug(k, 0.55, 0.462, 0.05, [0.3, 0.08, 0.04], 1); }); });
    const b = FEET.buffer; k.at((b.x0 + b.x1) / 2, 0, 2.5, 0, () => { for (const z of [-0.5, 0.5]) { k.rod([0.22, 0.02, z], [-0.05, 0.5, z], 0.035, COAL, 8); k.box(-0.16, 0, z - 0.05, 0.28, 0.05, z + 0.05, COAL, 0.006); k.rod([-0.18, 0.4, z], [0, 0.4, z], 0.06, COAL, 14); } k.box(-0.08, 0.3, -0.68, 0.06, 0.52, 0.68, RED, 0.02); for (let i = 0; i < 5; i++) k.box(-0.084, 0.3, -0.58 + i * 0.26, -0.078, 0.52, -0.46 + i * 0.26, { ...G.cream }, 0.001); });
    k.at(169.4, 0, S.z1 - 0.2, Math.PI, () => { k.shade(-1.1, 1.1, 0, 0.6, 0.6); k.box(-1.05, 0, 0, 1.05, 0.62, 0.55, G.green, 0.014); k.box(-1.09, 0.62, -0.02, 1.09, 0.68, 0.6, G.oak, 0.012); for (const u of [-0.7, 0, 0.7]) k.box(u - 0.31, 0.08, 0.545, u + 0.31, 0.56, 0.562, { ...G.green, c: [0.05, 0.14, 0.08] }, 0.01); for (let i = 0; i < 3; i++) bucket(k, -0.7 + i * 0.42, 0.68, 0.28); k.box(0.45, 0.68, 0.1, 0.85, 0.84, 0.42, OCHRE, 0.02); k.print(1.5, 0.5, 240, enamel(BUFF, INK, [['SAND AND WATER', 0.36, 0.28], ['LAST FILLED MONDAY', 0.7, 0.17]]), 0, 1.72, 0.14, 0, 0, 0, undefined, { r: 0.6 }); k.box(-0.78, 1.44, 0.05, 0.78, 2.0, 0.138, G.oakS, 0.01); });
  });
}
export const BACK_PIECES: ZoneBuild['PIECES'] = { 'store.back': { sheet: 1024, build: back } };
