import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { PAT, S, block, circle, plate, rivet, tint, type Surf } from '../bag';
import { SAGE, SAGE_DARK, STEEL, WHITE, block2, gauge, globe, ground, mould, patch, type Citadel, type V } from '../citadel/kit';
import { G, LAMP } from '../lodge/finish';
import { signboard } from '../lodge/kit';
import { planter } from '../lodge/props';
import { text, wear } from '../print';
import { sheetOfPaper, type Draw } from '../rooms/kit';
import { boots, coat, wheel } from '../rooms/props';
import { FLOOR, PANELS, RIB, emblem, letters } from './hall';
import { archGlow } from './landing';
import { LOCK } from './patterns';
import { DOORS, F, FEET, HALLS, LINE, STATION, VAULT } from './plan';
import { ARCH, LIGHT } from './shape';

/** The dirty zone under the open vault, the arch it leads to, and the wash plant that stands behind the whole line: copper, enamel, steam. */
const D = HALLS.dirty, SC = HALLS.scan, ENAMEL: Surf = { c: [0.7, 0.68, 0.61], r: 0.3, m: 0, p: LOCK.panel };
export const hoop = (half: number, spring: number, crown: number, y0 = 0, seg = 30): V[] => { const p: V[] = [[0, F + y0, LINE - half]]; for (let i = 0; i <= seg; i++) { const a = Math.PI * (1 - i / seg); p.push([0, F + spring + (crown - spring) * Math.sin(a), LINE + half * Math.cos(a)]); } p.push([0, F + y0, LINE + half]); return p; };
const hoopIn = (p: readonly V[]) => (i: number): V => { const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(b[1] - a[1], b[2] - a[2]) || 1; return [0, -(b[2] - a[2]) / l, (b[1] - a[1]) / l]; };

export function line(k: Citadel): void {
  k.mood = { ambient: [0.7, 0.62, 0.5], haze: [0.045, 0.038, 0.028, 0.0035], env: 0.9 }; k.lamps.push(LIGHT.skyN, LIGHT.skyS);
  dirty(k); arch(k);
  k.lamp(80.4, F + 3.2, LINE + 0.6, 17, { reach: 8, color: LAMP, to: [83.6, F + 3.2, LINE + 0.6] }); k.lamp(80.9, F + 1.5, 46.4, 4, { reach: 3, color: LAMP });
  archGlow(k, 88.6, 2.6, LINE, 7, 6); archGlow(k, 84.0, 3.4, LINE, 15, 13);
}
function dirty(k: Citadel): void {
  const studs: Surf = { c: [0.155, 0.2, 0.15], r: 0.6, m: 0, p: LOCK.studs }, t = FEET.dirty.trough, su = FEET.dirty.suits, ch = FEET.dirty.chute;
  ground(k, 78, 86.4, D.z0 - 0.05, VAULT.z1, F, FLOOR, [[78.3, 86.1, 48.3, 50.5]]); k.box(78.28, F - 0.01, 48.28, 86.12, F + 0.012, 50.52, STEEL, 0.004); ground(k, 78.32, 86.08, 48.32, 50.48, F + 0.0135, studs); // the mat people walk in on
  // boot trough: shallow, wide, steel; brushes stand up in it (index.ts turns them), a rail to hold
  k.at((t.x0 + t.x1) / 2, F, (t.z0 + t.z1) / 2, 0, () => {
    const w = t.x1 - t.x0, d = t.z1 - t.z0, h = 0.34, x = w / 2, z = d / 2; k.shade(-x, x, -z, z); for (const s of [-1, 1]) { k.box(-x, 0, s * z, x, h, s * (z - 0.07), STEEL, 0.025); k.box(s * x, 0, -z, s * (x - 0.07), h, z, STEEL, 0.025); } k.face([-x + 0.05, 0.05, z - 0.05], [x - 0.05, 0.05, z - 0.05], [x - 0.05, 0.05, -z + 0.05], [-x + 0.05, 0.05, -z + 0.05], tint(STEEL, 0.5)); k.face([-x + 0.06, 0.2, z - 0.06], [x - 0.06, 0.2, z - 0.06], [x - 0.06, 0.2, -z + 0.06], [-x + 0.06, 0.2, -z + 0.06], { c: [0.23, 0.33, 0.3], r: 0.08, m: 0, p: LOCK.water });
    k.box(-x + 0.1, 0.21, -0.32, x - 0.1, 0.24, 0.32, { c: [0.4, 0.4, 0.38], r: 0.4, m: 0.8, p: LOCK.grating }, 0.004); for (const s of [-1, 1]) { k.pipe([[s * (x - 0.15), 0.3, z - 0.04], [s * (x - 0.15), 1.0, z - 0.04], [s * (x - 0.15), 1.0, -z + 0.12], [s * (x - 0.15), 0.3, -z + 0.12]], 0.02, G.brass, 0.12, 10); k.pipe([[s * 0.55, 0.02, -z - 0.05], [s * 0.55, 0.75, -z - 0.05], [s * 0.55, 0.78, -z + 0.18], [s * 0.55, 0.62, -z + 0.24]], 0.019, S.copper, 0.09); wheel(k, s * 0.55, 0.5, -z + 0.0, 0.06, G.brass); }
    k.box(-0.36, 0.62, -z - 0.1, 0.36, 1.15, -z - 0.04, SAGE_DARK, 0.02); k.print(0.6, 0.42, 330, signboard('Boots', 'STEP IN, HOLD THE RAIL'), 0, 0.89, -z - 0.037); boots(k, x - 0.35, 0, z + 0.22, 0.3, S.leather, 1);
  });
  // a low wall behind: coats on the running rail, boots under them, the hatch the bags go down
  k.at((78 + 86.4) / 2, F, D.z1, Math.PI, () => {
    const w = 8.4, X = (x: number): number => -(x - 82.2), h = 2.35; k.box(-w / 2, 0, -0.14, w / 2, h, 0, ENAMEL, 0.02); k.box(-w / 2, h, -0.18, w / 2, h + 0.09, 0.04, RIB, 0.03); k.box(-w / 2, 0, 0, w / 2, 0.16, 0.03, SAGE_DARK, 0.006); k.box(-w / 2, 1.32, 0, w / 2, 1.38, 0.03, STEEL, 0.006);
    k.rod([X(su.x1), 1.98, 0.32], [X(su.x0), 1.98, 0.32], 0.026, STEEL, 12); for (let i = 0; i <= 4; i++) { const x = X(su.x0) + ((X(su.x1) - X(su.x0)) * i) / 4; k.pipe([[x, 2.2, 0], [x, 2.2, 0.32], [x, 2.0, 0.32]], 0.012, SAGE_DARK, 0.06); } for (let i = 0; i < 9; i++) { if (i === 5) continue; const x = X(su.x1) + 0.28 + i * 0.56; k.pipe([[x, 2.02, 0.32], [x + 0.02, 2.05, 0.32], [x + 0.03, 1.97, 0.32], [x, 1.9, 0.32]], 0.005, STEEL, 0.02, 6); k.at(x, 1.89, 0.3, 0.12 * Math.sin(i * 5), () => coat(k, 0, 0, 0, i % 3 === 1 ? { c: [0.62, 0.58, 0.47], r: 0.8, m: 0 } : i % 3 ? { c: [0.24, 0.3, 0.2], r: 0.75, m: 0 } : { c: [0.46, 0.3, 0.1], r: 0.7, m: 0 }, 1.05, 0.46)); if (i % 2) boots(k, x, 0.13, 0.3, 0.05 * i, i % 4 === 1 ? S.rubber : S.leather, 1); }
    k.box(X(su.x1), 0.08, 0.05, X(su.x0), 0.12, 0.56, STEEL, 0.006); for (let i = 0; i < 24; i++) k.box(X(su.x1) + 0.06 + i * 0.215, 0.12, 0.07, X(su.x1) + 0.1 + i * 0.215, 0.128, 0.54, tint(STEEL, 0.6), 0.002);
    k.at(X((ch.x0 + ch.x1) / 2), 0, 0, 0, () => { k.add(block(-0.62, 0, 0, 0.62, 1.95, 0.5, 0.09), SAGE); k.add(plate([[-0.42, 0.78], [0.42, 0.78], [0.42, 1.52], [-0.42, 1.52]], 0.03, 0.012), STEEL, 0, 0, 0.49); k.box(-0.36, 0.84, 0.505, 0.36, 1.46, 0.525, S.bakeliteBlack, 0.01); k.print(0.86, 0.18, 330, signboard('Bags'), 0, 1.7, 0.503); k.print(0.7, 0.24, 330, (g, W, H) => { text(g, 'THEY GO ON A LITTLE TRAIN', W / 2, H * 0.35, H * 0.26, '#e6dcba', { spacing: 0.04, max: W }); text(g, 'AND WAIT FOR YOU INSIDE', W / 2, H * 0.72, H * 0.26, '#e6dcba', { spacing: 0.04, max: W }); }, 0, 0.52, 0.503); });
    k.at(X(84.12), 1.62, 0.02, 0, () => clipboard(k)); for (const x of [X(79.4), X(82.2)]) { k.print(1.2, 0.16, 300, letters(x < 0 ? 'HANG IT HERE' : 'COATS', '#4e614a'), x, 1.6, 0.004, 0, 0, 0, undefined, { r: 0.6 }); }
  });
  for (const x of [80.4, 83.6]) globe(k, x, F + 3.35, LINE + 0.6, 0.19, F + 8.9, 0);
  // ferns along the glass, where nobody walks
  k.at(84.3, F, D.z0 + 0.08, 0, () => planter(k, 3.2, 0.5, 0.42, 0.75, SAGE)); k.at(88.6, F, D.z0 + 0.08, 0, () => planter(k, 3.0, 0.5, 0.42, 0.62, SAGE));
}
/** Checklist on a string, two things ticked. */
export function clipboard(k: Citadel): void { k.rod([0, 0.3, 0.01], [0.02, 0.17, 0.02], 0.002, S.linen, 4); k.box(-0.12, -0.17, 0, 0.12, 0.17, 0.012, G.oakS, 0.006); k.box(-0.045, 0.14, 0.01, 0.045, 0.175, 0.026, STEEL, 0.004); k.print(0.21, 0.29, 700, checklist, 0, -0.012, 0.0135, 0, 0, 0.01, undefined, { r: 0.8 }); k.rod([0.07, 0.16, 0.022], [0.115, -0.03, 0.03], 0.0035, S.enamelRed, 6); }
const checklist: Draw = (g, w, h) => { sheetOfPaper('MORNING ROUND', ['Brushes turn|', 'Water 41\u00b0|', 'Arch reads green|', 'Towels, thirty|', 'Tea on|', 'Glove returned?|'], { hand: true })(g, w, h); g.strokeStyle = '#a33a1c'; g.lineWidth = h * 0.011; g.lineCap = 'round'; for (let i = 0; i < 5; i++) { const y = h * (0.24 + i * 0.09), x = w * 0.84; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.03, y + h * 0.018); g.lineTo(x + w * 0.09, y - h * 0.026); g.stroke(); } };

function arch(k: Citadel): void {
  const A = ARCH, d2 = DOORS.d2, d3 = DOORS.d3, hw = d2.w / 2, z = (v: number): number => v - LINE;
  // the great ring: a white disc set on the line, door in its middle; light runs round it (index.ts)
  k.at(d2.p0, F, LINE, -Math.PI / 2, () => {
    const R = A.ring.out, cy = A.ring.y, low = (r: number): number => (r > cy ? Math.asin(-cy / r) : -Math.acos(1.16 / r)), a0 = low(R), o: P2[] = [[R, 0]]; for (let i = 0; i <= 44; i++) { const a = a0 + ((Math.PI - 2 * a0) * i) / 44; o.push([R * Math.cos(a), Math.max(0, cy + R * Math.sin(a))]); } o[0] = [o[1]![0], 0];
    const door: P2[] = [[-hw, 0], [-hw, d2.h - 0.3], ...rnd(-hw + 0.3, d2.h - 0.3, 0.3, Math.PI, Math.PI / 2), ...rnd(hw - 0.3, d2.h - 0.3, 0.3, Math.PI / 2, 0), [hw, 0]], outline = [...o.slice(1), ...door];
    for (const [q, s] of [[0, ENAMEL], [-(d2.p1 - d2.p0), WHITE]] as const) k.add(new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), 4), s, 0, 0, q, 0, 0, 0, 'keep');
    patch(k, 44, 1, (u, v) => { const [x, y] = o[1 + Math.round(u * 44)]!; return [x, y, -(d2.p1 - d2.p0) * v]; }, RIB, (u, v) => [u * 14, v * 0.6]); patch(k, door.length - 1, 1, (u, v) => { const [x, y] = door[Math.round(u * (door.length - 1))]!; return [x, y, -(d2.p1 - d2.p0) * v]; }, STEEL, (u, v) => [u * 5, v * 0.6]);
    const loop = (r: number, w: number, d: number, e: number, s: Surf): void => { const n = 64, a0 = low(r), p = Array.from({ length: n + 1 }, (_, i): V => { const a = a0 + ((Math.PI - 2 * a0) * i) / n; return [r * Math.cos(a), Math.max(0.01, cy + r * Math.sin(a)), 0]; }); mould(k, p, () => [0, 0, 1], (i) => { const a = a0 + ((Math.PI - 2 * a0) * i) / n; return [Math.cos(a), Math.sin(a), 0]; }, block2(w, d, e), s); };
    loop(R - 0.09, 0.24, 0.1, 0.035, RIB); loop(A.ring.r + 0.17, 0.1, 0.15, 0.02, STEEL); loop(A.ring.r - 0.17, 0.1, 0.15, 0.02, STEEL); loop(A.ring.r, 0.26, 0.02, 0.005, SAGE_DARK); loop(2.3, 0.045, 0.03, 0.008, G.brass);
    for (let i = 0; i < 36; i++) { const a = a0 + ((Math.PI - 2 * a0) * (i + 0.5)) / 36, y = cy + (A.ring.r + 0.42) * Math.sin(a); if (y > 0.15) k.many('ringBolt', (b) => b.add(rivet(0.03), STEEL), (A.ring.r + 0.42) * Math.cos(a), y, 0.0); }
    const fr = door.map(([x, y]): V => [x, y, 0]); mould(k, fr, () => [0, 0, 1], (i) => { const a = door[Math.max(0, i - 1)]!, b = door[Math.min(door.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, 0]; }, block2(0.2, 0.07, 0.02), SAGE); k.print(0.34, 0.34, 330, emblem('#a8864a'), 0, d2.h + 0.42, 0.006, 0, 0, 0, undefined, { r: 0.4, m: 0.3 }); k.print(1.7, 0.15, 330, letters('STAND, AND BE STILL', '#7b6b48'), 0, d2.h + 0.17, 0.006, 0, 0, 0, undefined, { r: 0.6 });
    // the board: what the arch still wants to see
    k.at(1.36, 1.55, 0, 0, () => { k.add(block(-0.27, -0.42, 0, 0.27, 0.42, 0.06, 0.03), SAGE_DARK); for (const [i, s] of ['BOOTS', 'COAT', 'BAG'].entries()) { const y = 0.24 - i * 0.24; k.print(0.26, 0.075, 420, (g, w, h) => text(g, s, 2, h * 0.55, h * 0.72, '#efe3c2', { align: 'left', spacing: 0.08, max: w * 0.95 }), 0.09, y, 0.0615); k.add(new THREE.TorusGeometry(0.036, 0.008, 6, 20), G.brass, -0.14, y, 0.061); } });
  });
  // glass barrel on five ribs of sage steel, each with its line of light inside
  ground(k, SC.x0 - 0.6, SC.x1 + 0.6, SC.z0 - 0.5, SC.z1 + 0.5, F + 0.002, FLOOR); for (const x of [...A.x.slice(0, -1).map((x, i) => (x + A.x[i + 1]!) / 2)]) void x;
  for (const x of A.x) { const p = hoop(A.half, A.spring, A.crown).map(([, y, q]): V => [x, y, q]), n = hoopIn(p); mould(k, p, (i) => { const v = n(i); return [0, -v[1], -v[2]]; }, () => [1, 0, 0], block2(0.13, 0.16, 0.02, -0.02), SAGE); mould(k, p, n, () => [1, 0, 0], [[-0.075, -0.02], [-0.075, 0.035], [-0.045, 0.045], [-0.045, 0.0], [0.045, 0.0], [0.045, 0.045], [0.075, 0.035], [0.075, -0.02]], STEEL); for (const s of [-1, 1]) k.box(x - 0.12, F, LINE + s * (A.half - 0.05), x + 0.12, F + 0.3, LINE + s * (A.half + 0.22), SAGE_DARK, 0.02); }
  for (const s of [-1, 1]) { k.box(SC.x0, F, LINE + s * A.half, SC.x1, F + 0.24, LINE + s * (A.half + 0.14), RIB, 0.02); k.box(SC.x0, F + 0.24, LINE + s * (A.half + 0.02), SC.x1, F + 0.27, LINE + s * (A.half + 0.12), STEEL, 0.005); for (const a of [0.5, 1.05]) { const c = LINE + s * (A.half + 0.05) * Math.cos(a), y = F + A.spring + (A.crown - A.spring + 0.05) * Math.sin(a); k.rod([SC.x0, y, c], [SC.x1, y, c], 0.02, SAGE, 8); } } k.rod([SC.x0, F + A.crown + 0.06, LINE], [SC.x1, F + A.crown + 0.06, LINE], 0.03, SAGE, 8);
  // far end: the wall the next door is in
  k.at(d3.p0, F, LINE, -Math.PI / 2, () => { const h = d3.w / 2, half = A.half + 0.2, o: P2[] = [[half, 0]]; for (let i = 0; i <= 30; i++) { const a = (Math.PI * i) / 30; o.push([half * Math.cos(a), A.spring + (A.crown + 0.18 - A.spring) * Math.sin(a)]); } o.push([-half, 0], [-h, 0], [-h, d3.h - 0.25], ...rnd(-h + 0.25, d3.h - 0.25, 0.25, Math.PI, Math.PI / 2), ...rnd(h - 0.25, d3.h - 0.25, 0.25, Math.PI / 2, 0), [h, 0]); k.add(new THREE.ShapeGeometry(new THREE.Shape(o.map(([x, y]) => new THREE.Vector2(x, y))), 4), ENAMEL, 0, 0, 0, 0, 0, 0, 'keep'); k.print(0.34, 0.4, 300, digit('3'), 1.28, 2.35, 0.005, 0, 0, 0, undefined, { r: 0.6 }); k.print(0.9, 0.12, 330, letters('AIR', '#7b6b48'), 0, d3.h + 0.22, 0.005, 0, 0, 0, undefined, { r: 0.6 }); });
  // where to put a hand
  k.at(STATION.scan[0], F, SC.z1 - 0.12, Math.PI, () => { k.shade(-0.2, 0.2, -0.05, 0.3); k.turn([[0.17, 0], [0.17, 0.03], [0.08, 0.06], [0.055, 0.12], [0.05, 0.96], [0.09, 1.02]], SAGE, 0, 0, 0.12, 22); k.tilt(new THREE.Matrix4().makeRotationX(0.0), () => { k.add(block(-0.17, 1.0, -0.02, 0.17, 1.05, 0.28, 0.02), SAGE_DARK); k.print(0.2, 0.2, 420, palm, 0, 1.053, 0.13, 0, -Math.PI / 2, 0, undefined, { r: 0.3, m: 0.4 }); }); gauge(k, 0, 1.34, 0.02, 0.085, '\u00b5Sv/h', 0.5); k.rod([0, 1.04, 0.02], [0, 1.28, 0.0], 0.012, G.brass, 8); });
  k.flat(2.0, 0.5, 200, (g, w, h) => { g.strokeStyle = '#a8864a'; g.lineWidth = h * 0.05; for (const s of [-1, 1]) { g.save(); g.translate(w / 2 + s * w * 0.12, h * 0.52); g.scale(s, 1); g.beginPath(); g.ellipse(0, -h * 0.12, h * 0.1, h * 0.2, 0.1, 0, 7); g.stroke(); g.beginPath(); g.ellipse(0, h * 0.24, h * 0.07, h * 0.09, 0, 0, 7); g.stroke(); g.restore(); } }, STATION.scan[0], F + 0.006, LINE, Math.PI / 2);
  void z; void circle; void PANELS;
}
const rnd = (cx: number, cy: number, r: number, a: number, b: number, n = 7): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => [cx + r * Math.cos(a + ((b - a) * i) / n), cy + r * Math.sin(a + ((b - a) * i) / n)]);
export const digit = (s: string): Draw => (g, w, h) => { text(g, s, w / 2, h * 0.54, h * 0.94, '#8fa184', { weight: 600, spacing: 0 }); wear(g, w, h, 0.1, 3); };
const palm: Draw = (g, w, h) => { g.fillStyle = '#c9a552'; g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, 7); g.fill(); g.fillStyle = '#5a4318'; g.beginPath(); g.ellipse(w * 0.5, h * 0.62, w * 0.15, h * 0.17, 0, 0, 7); g.fill(); g.lineCap = 'round'; g.strokeStyle = '#5a4318'; g.lineWidth = w * 0.065; for (const [x, y] of [[0.36, 0.28], [0.45, 0.2], [0.55, 0.2], [0.64, 0.28]] as const) { g.beginPath(); g.moveTo(w * (0.5 + (x - 0.5) * 0.7), h * 0.55); g.lineTo(w * x, h * y); g.stroke(); } g.beginPath(); g.moveTo(w * 0.4, h * 0.68); g.lineTo(w * 0.24, h * 0.52); g.stroke(); };

/** Behind the line, over everybody's head: calorifiers in copper, filters in enamel, the pipes between, and a floor nobody visits. */
export function plant(k: Citadel): void {
  k.mood = { ambient: [0.7, 0.62, 0.5], haze: [0.045, 0.038, 0.028, 0.0035], env: 1.15 }; k.lamps.push(LIGHT.skyN, LIGHT.coveN); const z = 55.35;
  ground(k, 86.4, VAULT.x1, HALLS.concourse.z1 + 0.05, VAULT.z1, F, FLOOR); // floor round the pavilions
  k.lamp(80, F + 4.9, 54.2, 15, { reach: 7, color: LAMP, to: [104, F + 4.9, 54.2] }); archGlow(k, 88.6, 4.9, 50.4, 9, 7);
  const cop: Surf = { ...S.copper, r: 0.24 };
  for (const [i, x] of [79.95, 83.45, 86.95, 90.45, 93.95].entries()) k.at(x, F, z, 0, () => {
    const r = 0.86, h = 4.0; k.shade(-r, r, -r, r); k.turn([[r * 0.8, 0], [r * 0.8, 0.12], [r * 0.6, 0.2], [r * 0.6, 0.4]], SAGE_DARK, 0, 0, 0, 30); k.turn([[0, 0.42], [r * 0.5, 0.46], [r * 0.86, 0.62], [r, 0.86], [r, h - 0.42], [r * 0.9, h - 0.2], [r * 0.62, h - 0.05], [r * 0.2, h + 0.02], [0.14, h + 0.03]], cop, 0, 0, 0, 40); for (const y of [0.95, 1.95, 2.95]) { k.turn([[r + 0.004, y], [r + 0.028, y + 0.012], [r + 0.028, y + 0.078], [r + 0.004, y + 0.09]], G.brass, 0, 0, 0, 40); for (let q = 0; q < 20; q++) k.many('bandRivet', (b) => b.add(rivet(0.016), G.brass), (r + 0.026) * Math.sin(q * 0.314), y + 0.045, (r + 0.026) * Math.cos(q * 0.314), q * 0.314); }
    k.pipe([[0, h, 0], [0, h + 0.5, 0], [0, h + 0.5, -0.95]], 0.085, cop, 0.25, 14); k.turn([[0.13, 0], [0.15, 0.02], [0.15, 0.06], [0.13, 0.08]], G.brass, 0, h + 0.12, 0, 20); k.at(0, 0, 0, Math.PI + 0.35 - 0.12 * i, () => { gauge(k, -0.0, 2.45, r + 0.005, 0.13, '\u00b0C', 0.75); wheel(k, 0.0, 1.45, r + 0.12, 0.13, S.enamelRed); k.rod([0, 1.45, r - 0.05], [0, 1.45, r + 0.12], 0.02, G.brass, 10); });
  });
  // filters: enamel drums on their sides, two high
  for (const [i, x] of [98.0, 100.7, 103.4].entries()) for (const y of [0.95, 2.75]) k.at(x, F + y, z + 0.1, 0, () => { const r = 0.78, l = 0.95; k.add(new THREE.LatheGeometry([[0, -l - 0.2], [r * 0.5, -l - 0.17], [r * 0.9, -l - 0.06], [r, -l + 0.05], [r, l - 0.05], [r * 0.9, l + 0.06], [r * 0.5, l + 0.17], [0, l + 0.2]].map(([q, v]) => new THREE.Vector2(Math.max(q!, 1e-4), v!)), 32).rotateZ(Math.PI / 2), i % 2 ? SAGE : { ...SAGE, c: [0.5, 0.52, 0.42] }); for (const s of [-0.6, 0, 0.6]) k.add(new THREE.TorusGeometry(r + 0.008, 0.024, 8, 36).rotateY(Math.PI / 2), STEEL, s, 0, 0); k.at(0, 0, 0, Math.PI, () => { k.turn([[0.24, 0], [0.24, 0.05], [0.2, 0.07], [0, 0.075]], STEEL, 0, 0, r - 0.03, 24, Math.PI / 2); gauge(k, 0.5, 0.25, r * 0.78, 0.09, 'FLOW', 0.85); }); for (const s of [-0.7, 0.7]) k.box(s - 0.07, -r - 0.12, -0.5, s + 0.07, -r * 0.62, 0.5, SAGE_DARK, 0.02); });
  // mains along the wall and over the tanks
  for (const [y, q, r, s] of [[4.55, 56.35, 0.13, cop], [4.92, 56.6, 0.09, SAGE], [4.2, 56.7, 0.06, STEEL], [3.8, 56.85, 0.045, G.brass]] as const) { k.rod([78.3, F + y, q], [105.9, F + y, q], r, s, 16); for (let i = 0; i < 9; i++) { const x = 79.8 + i * 3.2; k.add(new THREE.TorusGeometry(r + 0.02, 0.022, 8, 22).rotateY(Math.PI / 2), G.brass, x, F + y, q); k.box(x - 0.03, F + y - 0.03, q, x + 0.03, F + y + 0.03, VAULT.z1, SAGE_DARK, 0.006); } }
  for (const x of [98, 100.7, 103.4]) k.pipe([[x - 0.95, F + 3.4, z + 0.1], [x - 0.95, F + 4.92, z + 0.4], [x - 0.95, F + 4.92, 56.6]], 0.07, SAGE, 0.2, 12); for (let i = 0; i < 4; i++) k.pipe([[81.7 + i * 3.5, F + 0.6, 56.9], [81.7 + i * 3.5, F + 3.8, 56.85]], 0.045, G.brass, 0.1, 10);
  // north wall between floor and cornice, lamps on it, and what it says to whoever looks through the glass
  k.at(0, 0, 0, 0, () => { const w: Surf = WHITE; k.face([VAULT.x1, F, VAULT.z1], [77.4, F, VAULT.z1], [77.4, F + 5.4, VAULT.z1], [VAULT.x1, F + 5.4, VAULT.z1], w, -VAULT.x1); k.face([VAULT.x1, F, VAULT.z1 - 0.004], [77.4, F, VAULT.z1 - 0.004], [77.4, F + 1.35, VAULT.z1 - 0.004], [VAULT.x1, F + 1.35, VAULT.z1 - 0.004], PANELS, -VAULT.x1); k.box(77.4, F + 1.33, VAULT.z1 - 0.045, VAULT.x1, F + 1.385, VAULT.z1, STEEL, 0.006); });
  for (const x of [81.7, 88.7, 95.9, 105.2]) k.at(x, F + 4.65, 53.75, 0, () => { k.rod([0, 0.2, 0], [0, 4.2, 0], 0.008, G.brass, 6); k.turn([[0.03, 0.2], [0.07, 0.17], [0.22, 0.05], [0.25, 0]], SAGE, 0, 0, 0, 28); k.turn([[0.245, 0.002], [0.2, 0.05], [0.06, 0.15]], { c: [1, 0.78, 0.5], r: 0.6, m: 0, e: 0.9 }, 0, 0, 0, 28); k.add(new THREE.SphereGeometry(0.05, 14, 10), { c: LAMP, r: 0.4, m: 0, e: 8 }, 0, 0.03, 0); });
  void PAT;
}
