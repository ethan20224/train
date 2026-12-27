import * as THREE from 'three';
import type { Draw } from '../rooms/kit';
import { G } from './finish';
import type { Lodge } from './kit';

/** The round enamel plates at the doors: one colour and one picture for each district, no words. A child who cannot read finds home by them. */
export type Mark = 'gate' | 'main' | 'kitchens' | 'command' | 'works' | 'homes' | 'care' | 'garden' | 'undercroft' | 'store' | 'vault' | 'library' | 'pictures' | 'army' | 'tower' | 'siding';
type G2 = CanvasRenderingContext2D;
const TAU = Math.PI * 2, CREAM = '#f3e6c4';
const dot = (g: G2, x: number, y: number, r: number): void => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const ring = (g: G2, x: number, y: number, r: number, w: number, a = 0, b = TAU): void => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
const way = (g: G2, close: boolean, ...p: number[]): void => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); if (close) { g.closePath(); g.fill(); } else g.stroke(); };
/** Ground colour, and the picture in the unit circle (y down). */
const PLATES: Readonly<Record<Mark, readonly [string, (g: G2) => void]>> = {
  gate: ['#6f8160', (g) => { ring(g, 0, 0.12, 0.42, 0.13, Math.PI, TAU); g.fillRect(-0.485, 0.12, 0.13, 0.36); g.fillRect(0.355, 0.12, 0.13, 0.36); g.fillRect(-0.62, 0.48, 1.24, 0.09); for (const x of [-0.16, 0, 0.16]) g.fillRect(x - 0.025, -0.1, 0.05, 0.42); }],
  main: ['#b9812f', (g) => { way(g, true, -0.5, 0.3, 0.5, 0.3, 0.38, 0.52, -0.38, 0.52); g.fillRect(-0.05, -0.2, 0.1, 0.5); for (const s of [-1, 1]) for (const [w, h] of [[0.22, 0.32], [0.38, 0.16]] as const) { g.lineWidth = 0.055; g.beginPath(); g.moveTo(0, -0.22); g.quadraticCurveTo(s * w * 0.6, -0.42 - h * 0.6, s * w, 0.24); g.stroke(); } dot(g, 0, -0.36, 0.07); }],
  kitchens: ['#a33a1c', (g) => { g.beginPath(); g.moveTo(-0.44, 0.0); g.lineTo(0.36, 0.0); g.quadraticCurveTo(0.34, 0.46, -0.04, 0.46); g.quadraticCurveTo(-0.42, 0.46, -0.44, 0.0); g.fill(); g.fillRect(0.34, 0.03, 0.34, 0.1); g.lineWidth = 0.055; for (const x of [-0.22, -0.02, 0.18]) { g.beginPath(); g.moveTo(x, -0.12); g.bezierCurveTo(x + 0.12, -0.26, x - 0.12, -0.36, x, -0.52); g.stroke(); } }],
  command: ['#20402b', (g) => { ring(g, 0, 0, 0.5, 0.05); for (let i = 0; i < 4; i++) { g.save(); g.rotate((i * Math.PI) / 2); way(g, true, 0, -0.62, 0.12, -0.12, 0, 0, -0.12, -0.12); g.restore(); } for (let i = 0; i < 4; i++) { g.save(); g.rotate((i * Math.PI) / 2 + Math.PI / 4); way(g, true, 0, -0.36, 0.06, -0.1, -0.06, -0.1); g.restore(); } }],
  works: ['#1c5a5e', (g) => { ring(g, 0, 0, 0.36, 0.13); dot(g, 0, 0, 0.12); g.lineWidth = 0.08; for (let i = 0; i < 10; i++) { g.save(); g.rotate((i * TAU) / 10); g.fillRect(-0.065, -0.58, 0.13, 0.18); g.restore(); } for (let i = 0; i < 5; i++) { g.save(); g.rotate((i * TAU) / 5); g.fillRect(-0.03, -0.32, 0.06, 0.26); g.restore(); } }],
  homes: ['#a8635a', (g) => { way(g, true, -0.26, -0.34, 0.26, -0.34, 0.44, 0.06, -0.44, 0.06); g.fillRect(-0.035, 0.06, 0.07, 0.36); g.fillRect(-0.24, 0.42, 0.48, 0.08); g.lineWidth = 0.05; for (const a of [-0.7, 0, 0.7]) { g.save(); g.translate(0, -0.38); g.rotate(a); way(g, false, 0, -0.06, 0, -0.22); g.restore(); } }],
  care: ['#6d93a0', (g) => { g.beginPath(); g.moveTo(-0.52, -0.02); g.lineTo(0.52, -0.02); g.quadraticCurveTo(0.48, 0.4, 0.2, 0.42); g.lineTo(-0.2, 0.42); g.quadraticCurveTo(-0.48, 0.4, -0.52, -0.02); g.fill(); g.fillRect(-0.3, 0.42, 0.09, 0.12); g.fillRect(0.21, 0.42, 0.09, 0.12); g.lineWidth = 0.05; for (const x of [-0.2, 0.02, 0.24]) { g.beginPath(); g.moveTo(x, -0.14); g.bezierCurveTo(x + 0.1, -0.24, x - 0.1, -0.34, x, -0.48); g.stroke(); } }],
  garden: ['#4d7a34', (g) => { g.save(); g.rotate(-0.5); g.beginPath(); g.ellipse(-0.04, 0.12, 0.3, 0.38, 0, 0, TAU); g.fill(); way(g, true, -0.12, 0.46, 0.04, 0.46, -0.04, 0.6); g.beginPath(); g.moveTo(0, -0.24); g.quadraticCurveTo(0.1, -0.6, 0.5, -0.5); g.quadraticCurveTo(0.36, -0.2, 0, -0.24); g.fill(); g.restore(); }],
  undercroft: ['#8a7146', (g) => { g.fillRect(-0.17, -0.3, 0.34, 0.84); way(g, true, -0.24, -0.28, 0, -0.62, 0.24, -0.28); g.fillStyle = '#8a7146'; dot(g, 0, -0.1, 0.12); g.fillStyle = CREAM; for (const x of [-0.5, 0.3]) g.fillRect(x, 0.2, 0.2, 0.34); }],
  store: ['#7d7f7b', (g) => { for (const [x, y] of [[-0.42, 0.06], [0.02, 0.06], [-0.2, -0.38]] as const) g.fillRect(x, y, 0.4, 0.4); }],
  vault: ['#3b3f45', (g) => { ring(g, 0, 0, 0.46, 0.13); dot(g, 0, 0, 0.13); g.lineWidth = 0.07; for (let i = 0; i < 6; i++) { g.save(); g.rotate((i * TAU) / 6); way(g, false, 0, -0.1, 0, -0.34); dot(g, 0, -0.64, 0.05); g.restore(); } }],
  library: ['#5b2f1e', (g) => { for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.03, -0.26); g.quadraticCurveTo(s * 0.3, -0.44, s * 0.56, -0.3); g.lineTo(s * 0.56, 0.3); g.quadraticCurveTo(s * 0.3, 0.18, s * 0.03, 0.36); g.fill(); } }],
  pictures: ['#7e2f1c', (g) => { ring(g, 0, 0, 0.5, 0.09); dot(g, 0, 0, 0.09); for (let i = 0; i < 5; i++) { const a = (i * TAU) / 5 - 1.57; dot(g, 0.28 * Math.cos(a), 0.28 * Math.sin(a), 0.115); } }],
  army: ['#4a5233', (g) => { const p: number[] = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.22 : 0.58; p.push(r * Math.cos(a), r * Math.sin(a)); } way(g, true, ...p); }],
  tower: ['#2f5238', (g) => { for (const r of [0.54, 0.36]) ring(g, 0, 0, r, 0.075); g.fillRect(-0.035, 0, 0.07, 0.28); dot(g, 0, -0.06, 0.15); dot(g, -0.1, 0.03, 0.1); dot(g, 0.1, 0.03, 0.1); }],
  siding: ['#27496e', (g) => { g.beginPath(); g.moveTo(-0.32, 0.28); g.lineTo(-0.32, -0.24); g.quadraticCurveTo(-0.3, -0.46, 0, -0.46); g.quadraticCurveTo(0.3, -0.46, 0.32, -0.24); g.lineTo(0.32, 0.28); g.fill(); g.lineWidth = 0.07; way(g, false, -0.16, 0.32, -0.36, 0.56); way(g, false, 0.16, 0.32, 0.36, 0.56); g.fillStyle = '#27496e'; g.fillRect(-0.2, -0.28, 0.4, 0.22); dot(g, -0.18, 0.12, 0.06); dot(g, 0.18, 0.12, 0.06); }],
};
const plate = (m: Mark): Draw => (g, w, h) => {
  const c = w / 2, [bg, art] = PLATES[m]; g.clearRect(0, 0, w, h); g.fillStyle = bg; dot(g, c, h / 2, c); g.strokeStyle = CREAM; ring(g, c, h / 2, c * 0.86, c * 0.035);
  g.save(); g.translate(c, h / 2); g.scale(c * 0.94, c * 0.94); g.fillStyle = g.strokeStyle = CREAM; g.lineCap = g.lineJoin = 'round'; art(g); g.restore();
  const l = g.createLinearGradient(0, 0, w * 0.7, h); l.addColorStop(0, 'rgba(255,250,235,0.16)'); l.addColorStop(0.5, 'rgba(255,250,235,0)'); l.addColorStop(1, 'rgba(0,0,0,0.14)'); g.fillStyle = l; dot(g, c, h / 2, c);
};
/** One plate on the plane z = 0, `r` its radius: domed enamel in a brass rim, four screws. */
export function marker(k: Lodge, m: Mark, x: number, y: number, r = 0.19, z = 0): void {
  k.many('markRim', (b) => { b.add(new THREE.LatheGeometry([[0, 0.0], [1.1, 0.0], [1.13, 0.05], [1.12, 0.1], [1.04, 0.125], [0.98, 0.1], [0.97, 0.075], [0, 0.075]].map(([a, h]) => new THREE.Vector2(Math.max(a!, 1e-4), h!)), 40).rotateX(Math.PI / 2), G.brass); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.785; b.add(new THREE.SphereGeometry(0.045, 8, 5).scale(1, 1, 0.5).translate(1.055 * Math.cos(a), 1.055 * Math.sin(a), 0.12), G.brass); } }, x, y, z, 0, [1, 1, 1], 0, 0, [r, r, r]);
  k.print(2 * r, 2 * r, 520, plate(m), x, y, z + r * 0.085, 0, 0, 0, `mark${m}`, { r: 0.2, p: 0 });
}
/** Plates side by side, a hand's breadth apart. */
export const markers = (k: Lodge, list: readonly Mark[], x: number, y: number, r = 0.15, z = 0): void => list.forEach((m, i) => marker(k, m, x + (i - (list.length - 1) / 2) * r * 2.6, y, r, z));
