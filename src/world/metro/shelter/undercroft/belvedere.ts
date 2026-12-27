import * as THREE from 'three';
import { CITADEL as W } from '../../../../layoutMetro';
import { S } from '../bag';
import { archway, rock, type Citadel } from '../citadel/kit';
import { HALLS } from '../greatLock/plan';
import { G, LAMP } from '../lodge/finish';
import { signboard } from '../lodge/kit';
import { streetBench } from '../lodge/props';
import type { Draw } from '../rooms/kit';
import { lantern, mug } from '../rooms/props';
import { kindle, spark, strung } from './glow';
import { DRESSED, PAVED, RAW, WASHES, bush, flowers, face, lamp, paving, potted, surround, wallLantern } from './kit';
import { CAVE } from './patterns';
import { BACK, BELVEDERE, P, SPRING, T1, T2 } from './plan';
import { cafe, post } from './square';
import { SKYLAMP, course2, edge, front, mood, nookIn, row, stair } from './terraces';

/** Laid into the belvedere's floor, for whoever stops there to look. */
const inlay: Draw = (g, w) => { const c = w / 2; g.lineWidth = w * 0.008; g.strokeStyle = g.fillStyle = 'rgba(58,38,20,0.86)'; for (const r of [0.47, 0.37, 0.2]) { g.beginPath(); g.arc(c, c, w * r, 0, 7); g.stroke(); } for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, l = i % 4 === 0 ? 0.35 : i % 2 ? 0.2 : 0.28, q = 0.035; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a - 0.35) * w * q * 1.6, c + Math.sin(a - 0.35) * w * q * 1.6); g.lineTo(c + Math.cos(a) * w * l, c + Math.sin(a) * w * l); g.closePath(); g.fill(); } g.font = `600 ${w * 0.046}px "Baskerville", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; const s = 'IT IS ALWAYS DAY SOMEWHERE  \u00b7  WE KEPT A PIECE OF IT  \u00b7  '; for (const [i, ch] of [...s].entries()) { g.save(); g.translate(c, c); g.rotate((i / s.length) * Math.PI * 2); g.fillText(ch, 0, -w * 0.42); g.restore(); } };
/** The north end: the dark arch, the belvedere with a nook at either hand, the pair of stairs, and under their head the cave the spring comes out of. */
export function belvedere(k: Citadel): void {
  mood(k); const A = HALLS.arch, w = A.x1 - A.x0, cx = (A.x0 + A.x1) / 2, H = 5.4, S2 = W.stairs; k.lamps.push(SKYLAMP(0)); k.lamp(72, T2 + 2.6, 27, 3, { reach: 5.5, color: LAMP, to: [81, T2 + 2.6, 27] }); k.lamp(89, T2 + 2.6, 27, 3, { reach: 5.5, color: LAMP, to: [98, T2 + 2.6, 27] }); k.lamp(cx, P + 1.3, SPRING.z + 1.9, 7, { reach: 5.5, color: LAMP });
  front(k, 'N', BACK, T2, (lx) => {
    row(k, lx, 70.4, 77.2, H, 81, { size: 6.6 }); nookIn(k, 'backW', lx, 77.2, 82, H, WASHES[0]!); nookIn(k, 'backE', lx, 88, 92.8, H, WASHES[1]!); row(k, lx, 92.8, 99.6, H, 83, { size: 6.6 }); face(k, lx(88), lx(82), 0, H, WASHES[5]!, [{ x0: lx(cx) - w / 2, x1: lx(cx) + w / 2, y0: 0, y1: A.h }], { deep: 0.05 }); course2(k, lx(99.6), lx(70.4), H, 21);
    k.at(lx(cx), 0, 0, 0, () => { archway(k, w, A.h, 0.7, { wall: WASHES[5]!, lining: DRESSED, trim: DRESSED, trimW: 0.44, trimD: 0.1, seg: 40 }); const sp = A.h - w / 2, len = 2 * sp + (Math.PI * w) / 2, pt = (u: number): readonly [number, number, number, number] => { const s = u * len; if (s < sp) return [-w / 2, s, 1, 0]; if (s > len - sp) return [w / 2, len - s, -1, 0]; const a = Math.PI - (s - sp) / (w / 2); return [(w / 2) * Math.cos(a), sp + (w / 2) * Math.sin(a), -Math.cos(a), -Math.sin(a)]; };
      rock(k, 44, 6, (u, v) => { const [x, y] = pt(u); return [x, y, -0.68 - 1.22 * v]; }, (u) => { const [, , a, b] = pt(u); return [a, b, 0]; }, 0.4, (u, v) => [u * 11.5, v * 1.3], RAW, (_u, v) => Math.sin(Math.PI * v));
      for (let i = 0; i < 15; i++) { const a = (Math.PI * (i + 0.5)) / 15, c = Math.cos(a), s = Math.sin(a), r = w / 2; k.rod([r * c, sp + r * s, 0.104], [(r + 0.43) * c, sp + (r + 0.43) * s, 0.104], 0.007, { ...DRESSED, c: [0.2, 0.16, 0.11] }, 4); } k.print(3.2, 0.3, 260, signboard('Great Lock', 'MAIN STREET   EAST STREET', { bg: '#33402f', fg: '#ecd9a6' }), 0, A.h + 0.68, 0.075, 0, 0, 0, undefined, { r: 0.45 }); k.box(-1.68, A.h + 0.5, 0.0, 1.68, A.h + 0.86, 0.07, G.oakS, 0.008); for (const s of [-1, 1]) wallLantern(k, s * 2.86, 2.5, 4.5, 1.35); });
  });
  paving(k, 73.2, 96.8, 22.05, BACK, T2); paving(k, A.x0, A.x1, BACK, 30.05, T2); paving(k, 82, 88, SPRING.front, 22.05, T2);
  // the drop: walls under the edge, two stairs, and their head
  front(k, 'N', 22.05, T1, (lx) => { for (const [a, b] of [[73.2, 82], [88, 96.8]] as const) { face(k, lx(b), lx(a), 0, 3.4, WASHES[5]!, [], { deep: 0.12, step: 0.5 }); edge(k, lx, a, b, 3.6); } }); stair(k, S2.shoeW, 3.6, [-1]); stair(k, S2.shoeE, 3.6, [1]);
  front(k, 'N', SPRING.front, P, (lx) => {
    const c = lx(SPRING.x), aw = 3.1, ah = 3.3; face(k, lx(88), lx(82), 0, 7.0, RAW, [{ x0: c - aw / 2, x1: c + aw / 2, y0: 0, y1: ah }], { deep: 0.5, step: 0.3 }); edge(k, lx, 82, 88, 7.2); k.at(c, 0, 0, 0, () => {
      surround(k, aw, ah, 0.3, RAW, { trim: DRESSED, tw: 0.32, td: 0.12, lining: RAW }); // the spring's own cave
      rock(k, 26, 16, (u, v) => { const a = Math.PI * u, r = 1 - 0.55 * v; return [(aw / 2 + 0.45) * -Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5 * r, (ah + 0.25) * Math.sin(a) ** 0.4 * r, -0.28 - 1.75 * v]; }, (u) => [Math.cos(Math.PI * u), -Math.sin(Math.PI * u), 0.2], 0.5, (u, v) => [u * 7, v * 2], RAW, (_u, v) => Math.min(1, v * 5)); rock(k, 14, 12, (u, v) => [-0.95 + 1.9 * u, -0.1 + 1.9 * v, -1.72], () => [0, 0, 1], 0.7, (u, v) => [u * 2, v * 2], RAW);
      const sheet = new THREE.PlaneGeometry(0.62, 1.25, 6, 10), p = sheet.getAttribute('position'), uv = sheet.getAttribute('uv'); for (let i = 0; i < p.count; i++) { const v = 0.625 - p.getY(i); p.setXYZ(i, p.getX(i) * (1 + 0.5 * v), p.getY(i), 0.26 * Math.sqrt(v / 1.25)); uv.setXY(i, p.getX(i), v); } sheet.computeVertexNormals(); k.add(sheet, { c: [0.5, 0.62, 0.56], r: 0.1, m: 0, p: CAVE.fall }, 0, 0.98, -1.42, 0, 0, 0, 'keep'); k.box(-0.42, 1.56, -1.7, 0.42, 1.66, -1.36, DRESSED, 0.03);
      for (const [x, y, z] of [[-1.05, 0.62, -0.7], [1.0, 0.7, -0.8]] as const) { k.box(x - 0.16, y - 0.09, z - 0.3, x + 0.16, y, z + 0.14, DRESSED, 0.03); lantern(k, x, y, z); spark(k, x, y + 0.2, z + 0.1, 2.6, 3.4); }
      for (let i = 0; i < 9; i++) bush(k, -2.6 + i * 0.65, ah + 0.5 + 0.5 * Math.abs(Math.sin(i * 1.9)), 0.06, 1.0 + 0.4 * Math.sin(i * 3), 2, 0.2 * i); for (let i = 0; i < 6; i++) bush(k, -2.7 + i * 1.08, 0.02, 0.24, 0.7, i % 2 ? 1 : 0, i); k.print(2.0, 0.34, 260, signboard('The Spring', '1,900 METRES DOWN   IT HAS NEVER STOPPED', { bg: '#4a3320', fg: '#f0d9a0' }), 0, ah + 0.42, 0.16, 0, 0, 0, undefined, { r: 0.45 }); k.box(-1.05, ah + 0.23, 0.02, 1.05, ah + 0.61, 0.155, G.oakS, 0.008); });
  });
  front(k, 'N', 19.88, P, (lx) => { for (const x of [80.5, 89.5]) { wallLantern(k, lx(x), 2.35, 9, 1.2); potted(k, lx(x) - 0.5, 0, 0.3, 1.1, 0, x); potted(k, lx(x) + 0.35, 0, 0.26, 0.85, 1, x + 2); } });
  k.flat(3.6, 3.6, 120, inlay, 85, T2 + 0.004, 25.2, 0, undefined, { r: 0.4 });
  // the pool it falls into, half in and half out of the cave
  k.at(SPRING.x, P, SPRING.z, 0, () => { const r = SPRING.r; k.turn([[r - 0.02, 0], [r, 0.03], [r, 0.4], [r + 0.03, 0.42], [r + 0.03, 0.5], [r - 0.3, 0.5], [r - 0.32, 0.46], [r - 0.34, 0.02], [0, 0]], DRESSED, 0, 0, 0, 56); const g = new THREE.CircleGeometry(r - 0.31, 48).rotateX(-Math.PI / 2), uv = g.getAttribute('uv'), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i)); k.add(g, { c: [0.11, 0.3, 0.255], r: 0.1, m: 0, p: CAVE.water }, 0, 0.4, 0, 0, 0, 0, 'keep'); for (const [a, s] of [[2.6, 0.7], [0.5, 0.8], [3.9, 0.6]] as const) potted(k, (r - 0.12) * Math.cos(a), 0.5, -(r - 0.12) * Math.abs(Math.sin(a)), s * 0.62, 1, a * 9); });
  // the look-out: benches, lemon trees in tubs, a telescope for the clock
  for (const b of BELVEDERE.benches) k.at((b.x0 + b.x1) / 2, T2, (b.z0 + b.z1) / 2, Math.PI, () => { streetBench(k, 2.4); mug(k, 0.7, 0.462, 0.02, [0.42, 0.12, 0.06], 1); }); for (const [x, z] of BELVEDERE.tubs) k.at(x, T2, z, 0, () => { k.turn([[0.3, 0], [0.4, 0.03], [0.42, 0.5], [0.44, 0.52], [0.42, 0.56], [0.36, 0.54], [0, 0.52]], S.clay, 0, 0, 0, 24); k.rod([0, 0.5, 0], [0.03, 1.35, 0.02], 0.035, G.darkS, 8); for (let i = 0; i < 9; i++) bush(k, 0.32 * Math.cos(i * 2.4) * (i / 9 + 0.3), 1.2 + 0.09 * i, 0.32 * Math.sin(i * 2.4) * (i / 9 + 0.3), 0.75, 0, i); for (let i = 0; i < 12; i++) k.many('lemon', (b) => b.add(new THREE.SphereGeometry(0.042, 10, 8).scale(1, 1, 1.28), { c: [1, 1, 1], r: 0.5, m: 0, p: 18 }), (0.3 + 0.05 * (i % 3)) * Math.cos(i * 2.4), 1.3 + 0.115 * ((i * 5) % 7), (0.3 + 0.05 * (i % 3)) * Math.sin(i * 2.4), i, [0.74, 0.54, 0.06]); });
  { const [x, z] = BELVEDERE.scope; k.at(x, T2, z, 0, () => { k.turn([[0.16, 0], [0.16, 0.03], [0.05, 0.07], [0.035, 1.2], [0.05, 1.24]], G.iron, 0, 0, 0, 18); k.at(0, 1.36, 0, 0.12, () => { k.turn([[0.045, -0.3], [0.05, -0.28], [0.05, 0.1], [0.062, 0.12], [0.066, 0.36], [0.07, 0.38], [0.06, 0.38]], G.brass, 0, 0, 0, 20, -Math.PI / 2 - 0.12); }); k.box(-0.03, 1.22, -0.03, 0.03, 1.34, 0.03, G.brass, 0.01); }); }
  for (const [i, [x, z]] of BELVEDERE.tables.entries()) k.at(x, T2, z, 0.5 + i, () => cafe(k, i)); for (const [x, z] of BELVEDERE.posts) k.at(x, T2, z, 0, () => post(k, 6));
  for (const x of [80.6, 89.4]) k.at(x, T2 + 3.55, BACK - 1.1, 0, () => { k.rod([0, 0, 0], [0, 0.4, 0], 0.006, G.iron, 5); k.at(0, 0, 0, 0, () => lamp(k, 1.3)); k.rod([0, 0.4, 0], [0, 0.4, 1.1], 0.014, G.iron, 6); spark(k, 0, -0.25, 0, 7, 6); }); void flowers; void PAVED;
  kindle(k, strung());
}
