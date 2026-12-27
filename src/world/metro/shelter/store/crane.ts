import * as THREE from 'three';
import { turn } from '../bag';
import type { Citadel } from '../citadel/kit';
import type { ZoneBuild } from '../citadel/zones';
import { G, LAMP } from '../lodge/finish';
import { BUFF, COAL, GALV, OCHRE, enamel } from './finish';
import { stack } from './goods';
import { CRANE, S, pallets } from './plan';

/** The crane over the racks, built about x = 0 on the floor: two riveted girders from wall to wall, a crab on rails between them, a glazed cab, and what hangs from the hook. */
const Z0 = S.z0 + 0.45, Z1 = S.z1 - 0.45, R = CRANE.rail;
export function crane(k: Citadel): void {
  for (const z of [Z0, Z1]) { k.box(-1.35, R + 0.06, z - 0.13, 1.35, R + 0.34, z + 0.13, OCHRE, 0.02); for (const x of [-1, 1]) k.add(turn([[0.03, -0.05], [0.13, -0.045], [0.15, -0.04], [0.15, -0.03], [0.12, -0.025], [0.12, 0.03], [0.15, 0.035], [0.15, 0.045], [0.03, 0.05]], 22).rotateX(Math.PI / 2), COAL, x, R + 0.12, z); for (const x of [-1.42, 1.42]) k.box(x - 0.07, R + 0.12, z - 0.08, x + 0.07, R + 0.28, z + 0.08, COAL, 0.03); }
  for (const s of [-1, 1]) {
    // plate girder, deeper in the middle; flanges, stiffeners, a line of rivets
    const x = s * 0.72, n = 12, bot = (z: number): number => { const t = Math.abs((z - (Z0 + Z1) / 2) / ((Z1 - Z0) / 2)); return R + 0.3 - 0.13 * Math.min(1, (1 - t) * 5) + 0; }, top = R + 0.78, sh = new THREE.Shape([[Z0, bot(Z0)], [Z0 + 1.9, bot(Z0 + 1.9)], [Z1 - 1.9, bot(Z1 - 1.9)], [Z1, bot(Z1)], [Z1, top], [Z0, top]].map(([a, b]) => new THREE.Vector2(-a!, b!)));
    k.add(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false }).rotateY(Math.PI / 2), OCHRE, x - 0.01); k.box(x - 0.13, top, Z0, x + 0.13, top + 0.03, Z1, OCHRE, 0.004); k.box(x - 0.13, R + 0.14, Z0 + 1.9, x + 0.13, R + 0.17, Z1 - 1.9, OCHRE, 0.004); k.box(x - 0.025, top + 0.03, Z0 + 0.3, x + 0.025, top + 0.075, Z1 - 0.3, GALV, 0.004);
    for (let i = 0; i <= n; i++) { const z = Z0 + 0.35 + ((Z1 - Z0 - 0.7) * i) / n; k.box(x - 0.1, bot(z) + 0.02, z - 0.012, x + 0.1, top, z + 0.012, OCHRE, 0.003); } for (let i = 0; i < 74; i++) for (const y of [R + 0.235, top - 0.05]) { const z = Z0 + 0.4 + i * 0.247; if (y < R + 0.3 && (z < Z0 + 2 || z > Z1 - 2)) continue; k.many('craneRivet', (b) => b.add(new THREE.SphereGeometry(0.016, 6, 4).scale(0.5, 1, 1), OCHRE), x + s * 0.012, y, z); }
    k.print(4.6, 0.32, 200, (g, w, h) => { g.fillStyle = '#241c12'; g.font = `700 ${h * 0.86}px "Gill Sans", "Futura", Arial, sans-serif`; g.letterSpacing = `${h * 0.12}px`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('LONG STORE   5 t', w / 2, h * 0.54); }, x + s * 0.013, R + 0.5, 2.5, (s * Math.PI) / 2, 0, 0, 'craneName', { r: 0.4 });
  }
  k.box(1.0, R + 0.62, Z0 + 0.3, 1.42, R + 0.65, Z1 - 0.3, GALV, 0.003); for (let i = 0; i <= 9; i++) { const z = Z0 + 0.4 + ((Z1 - Z0 - 0.8) * i) / 9; k.rod([1.4, R + 0.64, z], [1.4, R + 1.42, z], 0.012, OCHRE, 6); } for (const y of [1.05, 1.42]) k.rod([1.4, R + y, Z0 + 0.4], [1.4, R + y, Z1 - 0.4], 0.013, OCHRE, 6);
  // crab: motor, drum with its rope, gear case
  k.at(0, R + 0.88, CRANE.z, 0, () => { for (const z of [-0.55, 0.55]) k.box(-0.86, 0, z - 0.06, 0.86, 0.12, z + 0.06, G.green, 0.01); for (const x of [-0.72, 0.72]) k.box(x - 0.05, 0.02, -0.75, x + 0.05, 0.14, 0.75, G.green, 0.01); k.rod([0, 0.36, -0.5], [0, 0.36, 0.32], 0.17, GALV, 20); for (let i = 0; i < 12; i++) k.add(new THREE.TorusGeometry(0.175, 0.011, 5, 20), COAL, 0, 0.36, -0.4 + i * 0.05); k.box(-0.24, 0.1, 0.32, 0.24, 0.62, 0.52, G.green, 0.05); k.rod([-0.52, 0.34, 0.1], [-0.52, 0.34, 0.52], 0.15, G.green, 18); for (const z of [-0.5, 0.33]) k.box(-0.07, 0.1, z - 0.03, 0.07, 0.4, z + 0.03, G.green, 0.01); });
  // the driver's cab under the girders, a lamp in it
  k.at(0, R - 1.75, -3.6 + 1.2, 0, () => { const w = 0.62, d = 0.6, h = 1.8; k.box(-w, 0, -d, w, 0.07, d, OCHRE, 0.015); k.box(-w, h, -d, w, h + 0.07, d, OCHRE, 0.02); for (const x of [-w, w]) for (const z of [-d, d]) k.box(x - 0.03, 0, z - 0.03, x + 0.03, h + 0.1, z + 0.03, OCHRE, 0.008); for (const z of [-d, d]) { k.box(-w, 0.05, z - 0.012, w, 0.72, z + 0.012, OCHRE, 0.004); k.box(-w, 0.72, z - 0.025, w, 0.76, z + 0.025, G.oakS, 0.004); } for (const x of [-w, w]) { k.box(x - 0.012, 0.05, -d, x + 0.012, 0.72, d, OCHRE, 0.004); k.box(x - 0.025, 0.72, -d, x + 0.025, 0.76, d, G.oakS, 0.004); }
    k.box(-0.2, 0.42, -0.42, 0.2, 0.5, -0.05, G.leatherTan, 0.03); k.box(-0.2, 0.5, -0.46, 0.2, 0.98, -0.4, G.leatherTan, 0.03); k.box(-0.3, 0.7, 0.25, 0.3, 0.86, 0.5, G.green, 0.02); for (const x of [-0.18, 0, 0.18]) { k.rod([x, 0.84, 0.36], [x, 1.0, 0.33], 0.008, GALV, 6); k.add(new THREE.SphereGeometry(0.022, 10, 8), COAL, x, 1.0, 0.33); } k.add(new THREE.SphereGeometry(0.07, 14, 10), { c: LAMP, r: 0.5, m: 0, e: 4 }, 0, h - 0.1, 0); k.print(0.6, 0.26, 300, enamel(BUFF, '#241c12', [['MIND THE LOAD', 0.5, 0.42]]), 0, 0.4, d + 0.014, 0, 0, 0, undefined, { r: 0.5 }); });
}
/** Under the hook, about the point where the ropes leave the drum: block, hook, four chains, a pallet. */
export function load(k: Citadel): void {
  const y = CRANE.load, top = R + 1.1, blk = y + 2.62; for (const [x, z] of [[-0.1, -0.05], [0.1, -0.05], [-0.1, 0.05], [0.1, 0.05]] as const) k.rod([x, blk + 0.3, z], [x * 0.9, top, z * 4], 0.0075, COAL, 5);
  k.box(-0.15, blk, -0.1, 0.15, blk + 0.4, 0.1, OCHRE, 0.03); for (const z of [-0.03, 0.03]) k.add(turn([[0.02, -0.02], [0.13, -0.02], [0.115, 0], [0.13, 0.02], [0.02, 0.02]], 20).rotateX(Math.PI / 2), COAL, 0, blk + 0.3, z * 3.4);
  k.add(new THREE.TorusGeometry(0.09, 0.024, 8, 20, Math.PI * 1.45).rotateZ(-Math.PI * 0.95), GALV, 0, blk - 0.16, 0); k.rod([0, blk + 0.02, 0], [0, blk - 0.08, 0], 0.024, GALV, 10); k.add(new THREE.TorusGeometry(0.055, 0.012, 6, 16), GALV, 0, blk - 0.27, 0, Math.PI / 2);
  for (const x of [-0.46, 0.46]) { for (const z of [-0.5, 0.5]) k.rod([0, blk - 0.3, 0], [x, y + 1.36, z], 0.009, GALV, 5); k.box(x - 0.025, y + 1.33, -0.62, x + 0.025, y + 1.38, 0.62, OCHRE, 0.006); for (const z of [-0.5, 0.5]) k.box(x - 0.012, y - 0.04, z - 0.03, x + 0.012, y + 1.34, z + 0.03, OCHRE, 0.004); } for (const z of [-0.5, 0.5]) k.box(-0.47, y - 0.05, z - 0.04, 0.47, y - 0.005, z + 0.04, OCHRE, 0.006);
  const p = pallets(), i = p.findIndex((q) => q.on === 'crane'); stack(k, { ...p[i]!, ry: -Math.PI / 2 }, i, '_c', 0, y, 0);
}
export const CRANE_PIECES: ZoneBuild['PIECES'] = { 'store.crane': { sheet: 1024, host: 'store.racks', bake: 1e6, build: crane }, 'store.load': { sheet: 512, host: 'store.racks', bake: 1e6, build: load } };
