import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { S, plate, turn, type Surf } from '../bag';
import { block2, gauge, mould, type Citadel, type V } from '../citadel/kit';
import { G } from '../lodge/finish';
import { planter } from '../lodge/props';
import { text } from '../print';
import type { Draw } from '../rooms/kit';
import { bucket, wheel } from '../rooms/props';
import { LOOP, STORE } from './figures';
import { BRASS, COPPER, CREAM, DECK, discUv, LAG, STEEL, TEAL, TEAL_DARK, TILE, flange, mounted, plaque, ring, sign, turned } from './parts';
import { LIFE } from './patterns';
import { L, MACHINES } from './plan';
import { BOARD, BOSCH, CELL, F, HANDS, LIGHT, SCRUB, SEPARATORS } from './shape';

/** Everything along the south wall that has to do with breath: the cells and their bottles, the reactor, four scrubber towers, the board. */
const Q = Math.PI / 2, MOOD = { ambient: [0.95, 0.84, 0.66], haze: [0.045, 0.039, 0.027, 0.0045], env: 1.1 } as const;

export function cells(k: Citadel): void {
  k.mood = MOOD; k.lamps.push(LIGHT.crown, LIGHT.rowS); const z = CELL.z, c = MACHINES.cells;
  k.box(c.x0 + 0.1, F, c.z0 + 0.4, c.x1 - 0.1, F + 0.14, c.z1 - 0.12, TILE, 0.02); k.box(c.x0 + 0.06, F + 0.12, c.z0 + 0.4, c.x1 - 0.06, F + 0.17, c.z1 - 0.08, S.slab, 0.016); k.shade(c.x0 + 0.1, c.x1 - 0.1, c.z0 + 0.4, c.z1 - 0.1, 0.8, F + 0.004, 0.35);
  for (const [i, x] of CELL.x.entries()) k.at(x, F + 0.17, z, 0, () => { // a stack: forty nickel plates squeezed between two iron ones
    const y = CELL.y - 0.17, l = CELL.len / 2, r = CELL.r; for (let j = 0; j < 38; j++) { const q = -l + 0.24 + (j * (CELL.len - 0.48)) / 37, rim = j % 2; turned(k, [[0.05, -0.013], [r - (rim ? 0.0 : 0.045), -0.013], [r - (rim ? 0 : 0.045), 0.013], [0.05, 0.013]], rim ? STEEL : j % 4 ? { ...S.china, c: [0.62, 0.56, 0.44] } : COPPER, q, y, 0, { axis: 'x', seg: 40 }); }
    for (const s of [-1, 1]) { turned(k, [[0.02, -0.07], [r + 0.02, -0.07], [r + 0.09, -0.04], [r + 0.09, 0.05], [r + 0.03, 0.07], [0.3, 0.075], [0.26, 0.12], [0.02, 0.13]].map(([a, b]): P2 => [a!, s * b!]), TEAL, s * (l - 0.1), y, 0, { axis: 'x', seg: 40 }); k.add(plate([[-0.42, 0], [0.42, 0], [0.42, 0.05], [0.3, 0.09], [0.24, y - r * 0.7], [-0.24, y - r * 0.7], [-0.3, 0.09], [-0.42, 0.05]], 0.13, 0.014).rotateY(Q), TEAL, s * (l - 0.1) - 0.065, 0, 0); }
    for (let j = 0; j < 8; j++) { const a = (j * Math.PI) / 4 + 0.39, p = [y + (r + 0.045) * Math.sin(a), (r + 0.045) * Math.cos(a)] as const; k.rod([-l - 0.1, p[0], p[1]], [l + 0.1, p[0], p[1]], 0.014, STEEL, 8); for (const s of [-1, 1]) k.many('tieNut', (b) => b.add(turn([[0.034, 0], [0.034, 0.03], [0.02, 0.036], [0.018, 0.06], [0, 0.062]], 6).rotateZ(-Q), BRASS), s * (l - 0.03), p[0], p[1], s > 0 ? 0 : Math.PI); }
    k.pipe([[-l + 0.05, y - r - 0.06, 0.18], [-l + 0.05, 0.04, 0.3], [l - 0.05, 0.04, 0.3], [l - 0.05, y - r - 0.06, 0.18]], 0.026, COPPER, 0.08, 10); // spring water in
    for (const s of [-1, 1]) { k.box(s * (l - 0.32) - 0.05, y + r + 0.0, -0.05, s * (l - 0.32) + 0.05, y + r + 0.05, 0.05, COPPER, 0.006); k.pipe([[s * (l - 0.32), y + r + 0.04, 0], [s * (l - 0.32), y + r + 0.12, -0.2], [s * (l - 0.32), y + r + 0.12, -1.0]], 0.03, COPPER, 0.06, 8); }
    k.at(0, 0, r + 0.1, 0, () => k.print(1.15, 0.24, 330, sign(i ? 'Cell stack 2' : 'Cell stack 1', 'WATER IN, OXYGEN AND HYDROGEN OUT'), 0, 0.25, 0.16, 0, -0.25));
  });
  // separators: glass between brass caps, oxygen left, hydrogen right, a manifold over them
  for (const t of SEPARATORS) k.at(t.x, F, t.z, 0, () => { const h2 = t.kind === 2; k.rod([0, CELL.y + CELL.r, 0], [0, t.y - 0.12, 0], 0.035, COPPER, 12); for (const [y, s] of [[t.y, -1], [t.y + t.h, 1]] as const) { turned(k, [[0.03, s * 0.16], [0.1, s * 0.14], [0.19, s * 0.075], [0.21, s * 0.06], [0.21, -s * 0.02], [t.r + 0.004, -s * 0.03]], BRASS, 0, y, 0, { axis: 'y', seg: 28 }); ring(k, 6, 0.235, 0, y + s * 0.02, 0, 'y', STEEL, 0.016); } for (let j = 0; j < 3; j++) { const a = j * 2.094 + 0.5; k.rod([0.225 * Math.cos(a), t.y, 0.225 * Math.sin(a)], [0.225 * Math.cos(a), t.y + t.h, 0.225 * Math.sin(a)], 0.009, STEEL, 6); }
    k.pipe([[0, t.y + t.h + 0.12, 0], [0, h2 ? 3.92 : 3.68, 0], [0, h2 ? 3.92 : 3.68, -0.55]], 0.036, h2 ? { ...S.enamelRed, c: [0.45, 0.06, 0.025] } : CREAM, 0.12, 12); k.print(0.2, 0.2, 520, dot(h2 ? 'H\u2082' : 'O\u2082', h2 ? '#a5351b' : '#e9dfc2', h2 ? '#f5e8cc' : '#1b3f42'), 0, t.y + t.h + 0.02, 0.216, 0, 0, 0, `gas${t.kind}`, { r: 0.3 }); });
  gauge(k, HANDS.cells[0], F + HANDS.cells[1], HANDS.cells[2], HANDS.cells[3], 'kA', 0.85); k.pipe([[HANDS.cells[0], F + 0.17, HANDS.cells[2] - 0.03], [HANDS.cells[0], F + 1.5, HANDS.cells[2] - 0.03]], 0.022, BRASS, 0.05, 8);
  // three bottles of oxygen on a gallery over it all, and the hydrogen's line to the reactor
  k.at(0, F, 0, 0, () => { const zz = -7.12, y = 4.62; for (const x of [-2.7, 0.5, 3.7]) { k.box(x - 0.07, 0.17, zz - 0.4, x + 0.07, 4.0, zz - 0.28, TEAL, 0.01); k.box(x - 0.07, 0.17, zz + 0.4, x + 0.07, 4.0, zz + 0.52, TEAL, 0.01); k.box(x - 0.06, 3.8, zz - 0.45, x + 0.06, 4.0, zz + 0.62, TEAL, 0.01); } k.box(-3.1, 4.0, zz - 0.5, 5.4, 4.06, zz + 0.66, DECK, 0.006); k.box(-3.12, 3.94, zz + 0.62, 5.42, 4.1, zz + 0.67, TEAL, 0.006);
    for (const x0 of [-2.95, -0.1, 2.75]) { turned(k, [[0.02, -0.06], [0.2, -0.02], [0.34, 0.08], [0.41, 0.24], [0.42, 0.34], [0.42, 2.2], [0.41, 2.3], [0.34, 2.46], [0.2, 2.56], [0.02, 2.6]], CREAM, x0, y, zz + 0.08, { axis: 'x', seg: 40 }); for (const q of [0.55, 2.0]) { turned(k, [[0.424, -0.03], [0.434, -0.025], [0.434, 0.025], [0.424, 0.03]], COPPER, x0 + q, y, zz + 0.08, { axis: 'x', seg: 40 }); k.box(x0 + q - 0.06, 4.06, zz - 0.24, x0 + q + 0.06, y - 0.32, zz + 0.4, TEAL, 0.014); } k.at(x0 + 1.27, y + 0.02, zz + 0.08, 0, () => k.print(1.15, 0.3, 300, letters('OXYGEN', '#1d5a60'), 0, 0, 0.4225, 0, 0, 0, 'oxygenName', { r: 0.4 })); }
    k.pipe([[-2.3, 3.68, z - 0.55], [2.6, 3.68, z - 0.55], [2.62, 3.68, z - 0.62], [2.62, 4.1, z - 0.62]], 0.045, CREAM, 0.1, 12); k.pipe([[-1.2, 3.92, z - 0.55], [BOSCH.x - 0.3, 3.92, z - 0.55], [BOSCH.x - 0.3, 3.92, z - 0.1], [BOSCH.x - 0.3, 3.3, z - 0.1]], 0.045, { ...S.enamelRed, c: [0.45, 0.06, 0.025] }, 0.12, 12); });
  bosch(k); k.at(c.x0 + 1.6, F + 0.17, c.z1 - 0.18, 0, () => { mounted(k, 0.92, 0.42, 520, plaque('THE CELLS', [`${Math.round(LOOP.waterSplit).toLocaleString('en-GB').replace(',', ' ')} litres of spring water a day, pulled in two.`, `Oxygen to breathe. ${Math.round(STORE.hours)} hours of it are kept in the bottles.`]), 0, 0.2, 0.0); });
}
/** Copper-clad, always hot, with an eye to look in by; the carbon comes out at its foot. */
function bosch(k: Citadel): void {
  const { x, z } = BOSCH; k.at(x, F + 0.17, z, 0, () => {
    const r = 0.58; for (let i = 0; i < 4; i++) { const a = i * Q + Math.PI / 4; k.box(0.46 * Math.cos(a) - 0.05, 0, 0.46 * Math.sin(a) - 0.05, 0.46 * Math.cos(a) + 0.05, 0.75, 0.46 * Math.sin(a) + 0.05, TEAL_DARK, 0.012); }
    turned(k, [[0.1, 0.38], [0.16, 0.42], [0.5, 0.72], [r, 0.84], [r, 2.55], [0.5, 2.8], [0.3, 2.92], [0.16, 2.96], [0.14, 3.15]], LAG, 0, 0, 0, { axis: 'y', seg: 44 }); for (const y of [0.88, 1.35, 2.5]) turned(k, [[r + 0.002, -0.035], [r + 0.022, -0.03], [r + 0.022, 0.03], [r + 0.002, 0.035]], BRASS, 0, y, 0, { axis: 'y', seg: 44 }); flange(k, 0, 3.14, 0, 0.14, 'y'); k.pipe([[0, 3.18, 0], [0, 3.45, 0], [0.9, 3.45, 0.1], [2.2, 3.45, 0.1]], 0.1, LAG, 0.2, 16);
    k.at(0, 1.72, 0, 0, () => { turned(k, [[0.17, r - 0.06], [0.29, r - 0.05], [0.3, r + 0.05], [0.27, r + 0.085], [0.2, r + 0.09], [0.165, r + 0.06]], TEAL, 0, 0, 0, { axis: 'z', seg: 36 }); ring(k, 8, 0.243, 0, 0, r + 0.09, 'z', BRASS, 0.018); k.add(discUv(0.17), { c: [1, 1, 1], r: 0.1, m: 0, p: LIFE.fire }, 0, 0, r + 0.05, 0, 0, 0, 'keep'); k.glow(0.9, 0.9, 0, 0, r + 0.1, 0.8, [1, 0.42, 0.1]); });
    k.lamp(0, 1.7, r + 0.45, 1.5, { reach: 2.6, color: [1, 0.46, 0.14] }); gauge(k, 0, HANDS.bosch[1] - 0.17, HANDS.bosch[2] - z, 0.12, '\u00b0C', 0.8); k.rod([0, HANDS.bosch[1] - 0.17, r - 0.1], [0, HANDS.bosch[1] - 0.17, r + 0.13], 0.03, BRASS, 10);
    // carbon: a valve, a glass jar filling under it, a scuttle, and what became of the last lot
    k.turn([[0.09, 0.26], [0.1, 0.3], [0.09, 0.4]], BRASS, 0, 0, 0, 18); wheel(k, 0.2, 0.34, 0, 0.07, G.brass, Q); k.turn([[0.0, 0.0], [0.15, 0], [0.16, 0.02], [0.16, 0.13], [0.1, 0.16], [0, 0.17]], { c: [0.012, 0.011, 0.012], r: 0.95, m: 0, p: 61 }, 0, 0.01, 0, 22);
  });
  k.at(x + 0.6, F + 0.17, z + 0.98, 0, () => bucket(k, 0, 0, 0, COPPER, false)); k.turn([[0, 0.2], [0.08, 0.27], [0.128, 0.215]], { c: [0.012, 0.011, 0.012], r: 0.95, m: 0, p: 61 }, x + 0.6, F + 0.17, z + 0.98, 18); k.at(x - 0.35, F + 0.17, z + 1.06, 0, () => mounted(k, 0.62, 0.4, 560, plaque('CARBON', ['All that is left of a breath.', 'For the school: help yourselves.']), 0, 0.24));
}
const dot = (s: string, bg: string, fg: string): Draw => (g, w, h) => { g.fillStyle = bg; g.beginPath(); g.arc(w / 2, h / 2, w * 0.48, 0, 7); g.fill(); g.strokeStyle = fg; g.lineWidth = w * 0.03; g.beginPath(); g.arc(w / 2, h / 2, w * 0.42, 0, 7); g.stroke(); text(g, s, w / 2, h * 0.53, h * 0.42, fg, { spacing: 0, weight: 700 }); };
const letters = (s: string, c: string): Draw => (g, w, h) => text(g, s, w / 2, h * 0.54, h * 0.72, c, { spacing: 0.14, max: w * 0.96 });

// ---- scrubber towers ---------------------------------------------------------------------------------------------------------------------------
export function towers(k: Citadel): void {
  k.mood = MOOD; k.lamps.push(LIGHT.crown, LIGHT.rowS); const c = MACHINES.towers, { z, r, h } = SCRUB;
  k.box(c.x0 + 0.1, F, c.z0 + 0.4, c.x1 - 0.1, F + 0.14, c.z1 - 0.1, TILE, 0.02); k.box(c.x0 + 0.06, F + 0.12, c.z0 + 0.4, c.x1 - 0.06, F + 0.17, c.z1 - 0.06, S.slab, 0.016); k.shade(c.x0 + 0.1, c.x1 - 0.1, c.z0 + 0.4, c.z1 - 0.1, 0.8, F + 0.004, 0.35);
  for (const [i, x] of SCRUB.x.entries()) k.at(x, F + 0.17, z, 0, () => {
    turned(k, [[r * 0.84, 0], [r * 0.84, 0.06], [r * 0.72, 0.1], [r * 0.72, 0.5], [r * 0.9, 0.56], [r, 0.7], [r, h - 0.55], [r * 0.97, h - 0.36], [r * 0.82, h - 0.14], [r * 0.5, h + 0.02], [0.27, h + 0.08], [0.25, h + 0.22]], TEAL, 0, 0, 0, { axis: 'y', seg: 52 });
    for (const y of [0.76, 3.95]) { turned(k, [[r, -0.075], [r + 0.075, -0.07], [r + 0.075, -0.006], [r + 0.02, 0], [r + 0.075, 0.006], [r + 0.075, 0.07], [r, 0.075]], TEAL, 0, y, 0, { axis: 'y', seg: 52 }); ring(k, 28, r + 0.045, 0, y + 0.068, 0, 'y', STEEL, 0.02); } for (const y of [1.0, 3.72]) turned(k, [[r, -0.045], [r + 0.02, -0.04], [r + 0.02, 0.04], [r, 0.045]], COPPER, 0, y, 0, { axis: 'y', seg: 52 });
    // the window into the bed: a tall stadium of glass in a bolted brass frame
    const w = 0.17, y0 = 1.22, y1 = 3.18, zf = r + 0.045, o: V[] = []; for (let j = 0; j <= 12; j++) { const a = Math.PI * (1 - j / 12); o.push([w * Math.cos(a), y1 - w + w * Math.sin(a), zf]); } for (let j = 0; j <= 12; j++) { const a = -(Math.PI * j) / 12; o.push([w * Math.cos(a), y0 + w + w * Math.sin(a), zf]); } o.push(o[0]!); const cy = (y0 + y1) / 2;
    k.add(new THREE.ExtrudeGeometry(stadium(w + 0.1, y0 - 0.1, y1 + 0.1), { depth: 0.1, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 14 }), TEAL, 0, 0, r - 0.08); const g = new THREE.ShapeGeometry(stadium(w, y0, y1), 12), uv = g.getAttribute('uv'); for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j), (uv.getY(j) - y0) / (y1 - y0)); k.add(g, { c: [i / 10 + 0.01, 1, 1], r: 0.2, m: 0, p: LIFE.bed }, 0, 0, zf - 0.005, 0, 0, 0, 'keep');
    mould(k, o, () => [0, 0, 1], (j) => { const [px, py] = o[j]!, my = py > cy ? y1 - w : y0 + w, dx = px, dy = Math.abs(py - cy) < (y1 - y0) / 2 - w ? 0 : py - my, l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l, 0]; }, block2(0.05, 0.03, 0.008), BRASS); for (let j = 0; j < 14; j++) { const s = j % 2 ? 1 : -1, y = y0 + 0.12 + Math.floor(j / 2) * ((y1 - y0 - 0.24) / 6); k.many('sightNut', (b) => b.add(turn([[0.018, 0], [0.018, 0.016], [0.008, 0.02], [0, 0.03]], 6).rotateX(Q), BRASS), s * (w + 0.062), y, zf + 0.005); }
    k.print(0.34, 0.34, 420, numeral(i + 1), 0, 4.32, 0.0 + r * 0.985, 0, -0.18, 0, undefined, { r: 0.35 }); gauge(k, 0, HANDS.t0[1] - 0.17, HANDS.t0[2] - z, HANDS.t0[3], 'CO\u2082', 0.8); k.rod([0, HANDS.t0[1] - 0.17, r - 0.05], [0, HANDS.t0[1] - 0.17, r + 0.05], 0.05, BRASS, 12);
    // two hand valves at the foot, spring water in and out: the heat that drives the bed clean
    for (const s of [-1, 1]) { const col = s < 0 ? LAG : { ...COPPER }; k.pipe([[s * 0.5, 0.3, 0.2], [s * 0.5, 0.3, r + 0.16], [s * 0.5, 0.02, r + 0.16]], 0.055, col, 0.1, 14); k.turn([[0.09, -0.08], [0.1, -0.05], [0.1, 0.05], [0.09, 0.08]], BRASS, s * 0.5, 0.3, r + 0.02, 20, Q); k.rod([s * 0.5, 0.3, r + 0.0], [s * 0.5, 0.62, r + 0.06], 0.016, STEEL, 8); }
    // the lamps: taking in, giving back (index.ts lights one)
    k.at(0, 0, 0, 0, () => { k.box(-0.2, 0.86, r + 0.0, 0.2, 1.06, r + 0.09, TEAL_DARK, 0.014); for (const [s, t] of [[-1, 'IN'], [1, 'OUT']] as const) k.print(0.14, 0.05, 700, (gg, W, H) => text(gg, t, W / 2, H * 0.55, H * 0.95, '#e6d9b4', { spacing: 0.08 }), s * 0.1, 0.89, r + 0.0915, 0, 0, 0, `inout${t}`); });
    k.pipe([[0, h + 0.2, 0], [0, 6.2, 0], [0, 7.0, -0.3]], 0.2, CREAM, 0.3, 20); flange(k, 0, h + 0.36, 0, 0.21, 'y'); k.pipe([[0, h - 0.0, 0], [0, h + 0.0, 0]], 0.05, TEAL, 0.01, 6);
    if (i < 3) { k.pipe([[r * 0.7, h - 0.3, 0.25], [1.05, h - 0.18, 0.3], [2.1 - r * 0.7, h - 0.3, 0.25]], 0.05, COPPER, 0.12, 12); }
  });
  // a rail to keep small hands off, and what one is looking at
  k.pipe([[c.x0 + 0.3, F + 0.44, c.z1 - 0.16], [c.x1 - 0.3, F + 0.44, c.z1 - 0.16]], 0.035, LAG, 0.1, 14); for (const x of [8.4, 12.6]) k.at(x, F + 0.17, c.z1 - 0.2, 0, () => { k.rod([0, 0, 0], [0, 0.86, 0], 0.018, BRASS, 8); k.at(0, 0.98, 0, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(-0.45), () => mounted(k, 0.86, 0.46, 520, plaque(x < 9 ? 'THE TOWERS' : 'WHITE TO VIOLET', x < 9 ? ['Air goes up through white grains and leaves its', `carbon dioxide there: ${Math.round(LOOP.co2 / 100) / 10} tonnes a day, all of us together.`] : ['Violet grains are full. Three towers take in while the', 'fourth is warmed with spring water and gives it back.']), 0, 0))); });
}
const stadium = (w: number, y0: number, y1: number): THREE.Shape => { const s = new THREE.Shape(); s.absarc(0, y1 - w, w, 0, Math.PI, false); s.absarc(0, y0 + w, w, Math.PI, Math.PI * 2, false); s.closePath(); return s; };
const numeral = (n: number): Draw => (g, w, h) => { g.fillStyle = '#efe3c2'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.48, 0, 7); g.fill(); text(g, String(n), w / 2, h * 0.54, h * 0.72, '#134349', { spacing: 0, weight: 700 }); };

// ---- the board -----------------------------------------------------------------------------------------------------------------------------------
export function board(k: Citadel): void {
  k.mood = MOOD; k.lamps.push(LIGHT.crown, LIGHT.rowS); const { x, y, z, cols, rows, w, h } = BOARD, W = cols * w, H = rows * h, hw = W / 2 + 0.2, y0 = -H / 2 - 1.02, y1 = H / 2 + 0.2;
  k.lamp(x, F + y + 1.75, z + 1.15, 4, { reach: 4.5, color: [1, 0.76, 0.48], to: [x + 0.01, F + y + 1.75, z + 1.15] });
  k.at(x, F + y, z, 0, () => {
    const arc: P2[] = [[-hw, y0]]; for (let i = 0; i <= 20; i++) { const a = Math.PI * (1 - i / 20); arc.push([hw * Math.cos(a), y1 + 0.62 * Math.sin(a)]); } arc.push([hw, y0]); k.add(plate(arc, 0.2, 0.025), TEAL, 0, 0, -0.16); mould(k, arc.slice(1, -1).map(([a, b]): V => [a, b, 0.03]), () => [0, 0, 1], (i) => { const a = Math.PI * (1 - i / 20), l = Math.hypot(Math.cos(a) * 0.62, Math.sin(a) * hw); return [(Math.cos(a) * 0.62) / l, (Math.sin(a) * hw) / l, 0]; }, block2(0.09, 0.05, 0.015), COPPER); for (const s of [-1, 1]) k.box(s * hw - 0.045, y0, 0.0, s * hw + 0.045, y1, 0.08, COPPER, 0.012); k.box(-hw - 0.05, y0 - 0.05, -0.14, hw + 0.05, y0 + 0.03, 0.12, COPPER, 0.014);
    k.box(-W / 2 - 0.05, -H / 2 - 0.05, 0.02, W / 2 + 0.05, H / 2 + 0.05, 0.034, S.bakeliteBlack, 0.004); for (let i = 0; i <= rows; i++) k.box(-W / 2 - 0.05, H / 2 - i * h - 0.018, 0.03, W / 2 + 0.05, H / 2 - i * h + 0.018, 0.075, TEAL_DARK, 0.005); for (const s of [-1, 1]) k.box(s * (W / 2 + 0.035) - 0.02, -H / 2 - 0.05, 0.03, s * (W / 2 + 0.035) + 0.02, H / 2 + 0.05, 0.078, TEAL_DARK, 0.005);
    k.print(2.2, 0.36, 330, letters('THE AIR TODAY', '#f0e2ba'), 0, y1 + 0.24, 0.0425, 0, 0, 0, undefined, { r: 0.35 });
    // the line that matters, lit from behind
    k.box(-W / 2 - 0.05, y0 + 0.14, 0.02, W / 2 + 0.05, y0 + 0.72, 0.07, BRASS, 0.01); k.screen(W, 0.48, 330, surface, 0, y0 + 0.43, 0.0715, 0, 1.0); k.glow(4.2, 1.5, 0, y0 + 0.4, 0.09, 0.45, [0.5, 1, 0.42]);
  });
  for (const s of [-1, 1]) { k.pipe([[x + s * 1.2, F + y + 2.1, z + 0.02], [x + s * 1.2, F + y + 2.25, z + 0.6], [x + s * 1.2, F + y + 2.0, z + 0.85]], 0.014, BRASS, 0.12, 8); k.add(turn([[0.03, 0.12], [0.06, 0.1], [0.14, 0.02], [0.15, 0]], 22), TEAL, x + s * 1.2, F + y + 1.9, z + 0.87, 0, 0.5); k.add(new THREE.SphereGeometry(0.04, 12, 8), { c: [1, 0.76, 0.46], r: 0.4, m: 0, e: 7 }, x + s * 1.2, F + y + 1.9, z + 0.86); }
  k.at(x, F, L.z0 + 0.12, 0, () => planter(k, 3.4, 0.5, 0.5, 0.62, TEAL));
}
const surface: Draw = (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#12301a'); l.addColorStop(0.5, '#1c4a27'); l.addColorStop(1, '#12301a'); g.fillStyle = l; g.fillRect(0, 0, w, h); const t = (s: string, x: number, c: string, a: CanvasTextAlign): void => { g.font = `600 ${h * 0.4}px "Gill Sans", "Avenir Next", "Helvetica Neue", sans-serif`; g.letterSpacing = `${h * 0.05}px`; g.textAlign = a; g.textBaseline = 'middle'; g.fillStyle = c; g.shadowColor = c; g.shadowBlur = h * 0.16; g.fillText(s, x, h * 0.54, w * 0.46); g.shadowBlur = 0; g.letterSpacing = '0px'; }; t('SURFACE AIR', w * 0.04, '#cfe8c0', 'left'); t('NOT NEEDED', w * 0.965, '#a9ff8e', 'right'); };
export type { Surf };
/** A tower's hand wheel, about its own spindle along z (index.ts places eight and turns those of the tower that changes over). */
export function handwheel(k: Citadel): void { wheel(k, 0, 0, 0, 0.15, S.enamelRed); }
