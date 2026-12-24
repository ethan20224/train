import * as THREE from 'three';
import { S, block, circle, plate, rivet, tint, type Surf } from '../bag';
import { SAGE, SAGE_DARK, STEEL, block2, mould, rounded, type Citadel, type V } from '../citadel/kit';
import type { PieceDef } from '../citadel/zones';
import { G } from '../lodge/finish';
import { signboard } from '../lodge/kit';
import { text, wear } from '../print';
import type { Draw } from '../rooms/kit';
import { coat, wheel } from '../rooms/props';
import { emblem } from './hall';
import { LOCK } from './patterns';
import { LEAF } from './shape';
import { DOORS, signalAt, type DoorId, type Side } from './plan';

/** What moves in the Great Lock, each part about its own origin (index.ts puts it where it is): leaves, brushes, the flap of the chute, one coat. */
const HEAVY: Surf = { ...SAGE, c: [0.185, 0.26, 0.18], r: 0.33, m: 0.2 }, PALE: Surf = { c: [0.71, 0.69, 0.62], r: 0.25, m: 0, p: 4 };
/** Housing of the three lights beside a door. */
export function signal(k: Citadel, id: DoorId, side: Side): void {
  const p = signalAt(id, side); k.at(p.x, p.y, p.z, Math.atan2(p.nx, p.nz), () => { k.add(block(-0.075, -0.23, 0, 0.075, 0.23, 0.045, 0.03), SAGE_DARK); for (const y of [0.14, 0, -0.14]) { k.add(new THREE.TorusGeometry(0.043, 0.009, 7, 22), STEEL, 0, y, 0.046); k.add(new THREE.LatheGeometry([[0.043, 0], [0.047, 0.03]].map(([r, v]) => new THREE.Vector2(r!, v!)), 14, Math.PI * 0.5, Math.PI).rotateX(Math.PI / 2), SAGE_DARK, 0, y, 0.044); } });
}
/** Outer blast door: 2.7 m of cast steel, ribbed like a bridge, riding on rollers. Its middle at floor level; x is its thickness, z its width. */
function blast(k: Citadel): void {
  const w = 2.72, h = 2.98, t = 0.17; k.at(0, 0, 0, -Math.PI / 2, () => {
    k.add(plate([[-w / 2, 0.06], [w / 2, 0.06], [w / 2, h - 0.35], [w / 2 - 0.35, h], [-w / 2 + 0.35, h], [-w / 2, h - 0.35]], 2 * t, 0.03).translate(0, 0, -t), HEAVY);
    for (const s of [0, Math.PI]) k.at(0, 0, 0, s, () => {
      for (const y of [0.42, h - 0.42]) k.box(-w / 2 + 0.1, y - 0.1, t, w / 2 - 0.1, y + 0.1, t + 0.075, HEAVY, 0.02); for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) k.box(x - 0.1, 0.2, t, x + 0.1, h - 0.5, t + 0.075, HEAVY, 0.02); const c = 1.5;
      k.add(plate(circle(0, c, 0.86, 48), 0.09, 0.02, [circle(0, c, 0.66, 48)]), HEAVY, 0, 0, t); k.add(plate(circle(0, c, 0.63, 48), 0.03, 0.008, [circle(0, c, 0.3, 40)]), PALE, 0, 0, t); k.add(plate(circle(0, c, 0.31, 40), 0.12, 0.014, [circle(0, c, 0.235, 40)]), STEEL, 0, 0, t); k.add(new THREE.CircleGeometry(0.24, 32), { c: [0.55, 0.62, 0.5], r: 0.08, m: 0, e: 0.5 }, 0, c, t + 0.03);
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 + Math.PI / 8; k.rod([0.84 * Math.cos(a), c + 0.84 * Math.sin(a), t + 0.05], [Math.max(-1.12, Math.min(1.12, 1.7 * Math.cos(a))), c + Math.max(-1.02, Math.min(1.02, 1.7 * Math.sin(a))), t + 0.05], 0.042, HEAVY, 10); } for (let i = 0; i < 20; i++) { const a = (i * Math.PI) / 10; k.many('blastRivet', (b) => b.add(rivet(0.022), STEEL), 0.76 * Math.cos(a), c + 0.76 * Math.sin(a), t + 0.09); }
      for (let i = 0; i < 11; i++) for (const y of [0.42, h - 0.42]) k.many('blastRivet', (b) => b.add(rivet(0.022), STEEL), -w / 2 + 0.3 + i * 0.212, y, t + 0.075); k.print(1.0, 0.15, 260, words('MERIDIAN DEEP', '#d8ceae'), 0, h - 0.42, t + 0.077, 0, 0, 0, 'mdeep', { r: 0.6 }); k.print(0.92, 0.92, 260, ringText, 0, c, t + 0.032, 0, 0, 0, 'ring', { r: 0.6 });
    });
    for (const x of [-0.95, 0.95]) k.add(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 18).rotateX(Math.PI / 2), STEEL, x, 0.075, 0); k.box(w / 2 - 0.004, 0.1, -t + 0.03, w / 2 + 0.02, h - 0.4, t - 0.03, S.rubber, 0.006);
  });
}
const words = (s: string, c: string): Draw => (g, w, h) => { text(g, s, w / 2, h * 0.55, h * 0.8, c, { spacing: 0.2, max: w * 0.96 }); wear(g, w, h, 0.12, 9); };
const ringText: Draw = (g, w) => { const c = w / 2; g.translate(c, c); const s = 'ONE DOOR AT A TIME \u00b7 ONE DOOR AT A TIME \u00b7 '; for (const [i, ch] of [...s].entries()) { g.save(); g.rotate((i / s.length) * Math.PI * 2); g.font = `600 ${w * 0.075}px "Gill Sans", "Helvetica Neue", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#4e614a'; g.fillText(ch, 0, -c * 0.8); g.restore(); } };
function half(k: Citadel): void {
  const { w, h, pane: p } = LEAF; k.at(0, 0, 0, -Math.PI / 2, () => {
    k.add(plate([[0, 0.012], [w + 0.05, 0.012], [w + 0.05, h + 0.02], [0, h + 0.02]], 0.07, 0.008, [rounded(p.z0, p.y0, p.z1, p.y1, 0.1, 5)]).translate(0, 0, -0.035), PALE); for (const s of [0, Math.PI]) k.at(0, 0, 0, s, () => { const f = s ? -1 : 1, c = rounded(p.z0, p.y0, p.z1, p.y1, 0.1, 5), q = [...c, c[0]!]; mould(k, q.map(([x, y]): V => [f * x, y, 0.035]), () => [0, 0, 1], (i) => { const a = q[Math.max(0, i - 1)]!, b = q[Math.min(q.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(f * (b[1] - a[1])) / l, -(b[0] - a[0]) / l, 0]; }, block2(0.05, 0.014, 0.004), STEEL); k.box(f * 0.0, 0.03, 0.03, f * (w + 0.04), 0.4, 0.044, SAGE, 0.006); k.box(f * 0.035, 0.95, 0.035, f * 0.062, 1.35, 0.07, G.brass, 0.008); });
    k.box(-0.004, 0.012, -0.033, 0.014, h + 0.01, 0.033, S.rubber, 0.003); k.box(0.012, 0.012, -0.038, 0.03, h + 0.01, 0.038, STEEL, 0.002);
  });
}
/** Inner pressure door: a rounded plug that hangs from a rail on the clean face. Its middle at floor level; the clean side is -z. */
function plug(k: Citadel): void {
  const w = 1.64, h = 2.36; k.at(0, 0, 0, Math.PI, () => { const o = rounded(-w / 2, 0.03, w / 2, h, 0.3, 8); k.add(plate(o, 0.1, 0.03), HEAVY); k.add(plate(rounded(-w / 2 + 0.15, 0.2, w / 2 - 0.15, h - 0.16, 0.2, 7), 0.03, 0.01, [circle(0, 1.55, 0.27, 40)]), PALE, 0, 0, 0.09); k.add(plate(circle(0, 1.55, 0.32, 44), 0.06, 0.012, [circle(0, 1.55, 0.245, 44)]), G.brass, 0, 0, 0.09); k.add(new THREE.CircleGeometry(0.25, 36), { c: [0.6, 0.42, 0.24], r: 0.06, m: 0, e: 0.9 }, 0, 1.55, 0.075); for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; k.add(rivet(0.012), STEEL, 0.283 * Math.cos(a), 1.55 + 0.283 * Math.sin(a), 0.15); }
    wheel(k, 0, 0.92, 0.2, 0.17, G.brass); k.rod([0, 0.92, 0.1], [0, 0.92, 0.2], 0.022, STEEL, 10); k.print(0.9, 0.12, 330, signboard('From within only'), 0, 0.5, 0.124); for (const x of [-0.5, 0.5]) { k.box(x - 0.05, h - 0.03, 0.02, x + 0.05, h + 0.14, 0.05, STEEL, 0.008); k.add(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 20).rotateX(Math.PI / 2), STEEL, x, h + 0.14, 0.035); } });
  k.at(0, 0, 0, 0, () => { k.add(plate(rounded(-w / 2 + 0.12, 0.05, w / 2 - 0.12, h - 0.12, 0.2, 7), 0.05, 0.02), PALE, 0, 0, 0.0); k.print(0.36, 0.36, 300, emblem('#8fa184'), 0, 1.1, 0.055, 0, 0, 0, undefined, { r: 0.5 }); });
}
/** Glazed leaf in the glass wall, out only. */
function outLeaf(k: Citadel): void {
  const w = 1.5, h = 2.42; k.add(plate(rounded(-w / 2, 0.03, w / 2, h, 0.06, 4), 0.05, 0.008, [rounded(-w / 2 + 0.1, 0.62, w / 2 - 0.1, h - 0.12, 0.07, 4)]).translate(0, 0, -0.025), SAGE); k.box(-w / 2 + 0.1, 0.16, -0.03, w / 2 - 0.1, 0.54, 0.03, SAGE_DARK, 0.008); for (const z of [-0.075, 0.075]) k.rod([-w / 2 + 0.16, 0.9, z], [-w / 2 + 0.16, 1.5, z], 0.014, G.brass, 10); for (const z of [-0.07, 0.07]) for (const y of [0.95, 1.45]) k.rod([-w / 2 + 0.16, y, 0], [-w / 2 + 0.16, y, z], 0.01, G.brass, 8);
  k.at(0, 0, -0.031, Math.PI, () => k.print(1.0, 0.24, 330, signboard('Out only', 'TO THE DEEP WAY AND THE GARDEN'), 0, 0.35, 0)); k.at(0, 0, 0.031, 0, () => k.print(1.0, 0.24, 330, signboard('Not this way', 'THROUGH THE WASH, PLEASE', { bg: '#7a2c18' }), 0, 0.35, 0));
}
/** Brush of the boot trough: a roller of bristle, axis along x. */
function brush(k: Citadel): void {
  k.rod([-1.15, 0, 0], [1.15, 0, 0], 0.03, STEEL, 12); const r: Surf = { c: [0.34, 0.24, 0.12], r: 0.95, m: 0, p: 61 }; for (let i = 0; i < 46; i++) { const x = -1.08 + (i * 2.16) / 45, a = i * 1.1; for (let q = 0; q < 7; q++) { const b = a + (q * Math.PI * 2) / 7; k.rod([x, 0.02 * Math.cos(b), 0.02 * Math.sin(b)], [x + 0.012, 0.125 * Math.cos(b), 0.125 * Math.sin(b)], 0.011, r, 4); } }
}
function flap(k: Citadel): void { k.at(0, 0, 0, Math.PI, () => { k.add(plate([[-0.35, -0.6], [0.35, -0.6], [0.35, 0], [-0.35, 0]], 0.025, 0.008), tint(STEEL, 1.05)); k.box(-0.14, -0.5, 0.025, 0.14, -0.47, 0.06, G.brass, 0.008); k.print(0.4, 0.13, 330, words('PUSH', '#4e614a'), 0, -0.24, 0.0262); }); }
function visitor(k: Citadel): void { k.at(0, 0, 0, Math.PI, () => { k.pipe([[0, 0.13, 0], [0.02, 0.16, 0], [0.03, 0.08, 0], [0, 0.01, 0]], 0.005, STEEL, 0.02, 6); coat(k, 0, 0, -0.02, { c: [0.3, 0.12, 0.06], r: 0.85, m: 0, p: 19 }, 1.05, 0.46); }); }

export const DOOR_PARTS: Readonly<Record<string, PieceDef>> = {
  'lock.d1': { sheet: 512, build: blast, host: 'lock.landing', bake: 20000 }, 'lock.half': { sheet: 64, build: half, host: 'lock.line' }, 'lock.d6': { sheet: 512, build: plug, host: 'lock.concourse' }, 'lock.out': { sheet: 512, build: outLeaf, host: 'lock.concourse' },
  'lock.brush': { sheet: 64, build: brush, host: 'lock.line' }, 'lock.flap': { sheet: 128, build: flap, host: 'lock.line' }, 'lock.coat': { sheet: 64, build: visitor, host: 'lock.line' },
};
void DOORS; void LOCK;
