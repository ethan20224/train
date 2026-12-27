import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { S, block, type Surf } from '../bag';
import { gauge, railing, type Citadel, type V } from '../citadel/kit';
import { MORE } from '../lodge/patterns';
import { boots, wheel } from '../rooms/props';
import { HEAT_MW, WELL } from './figures';
import { BRASS, COPPER, discUv, LAG, STEEL, TEAL, TEAL_DARK, TILE, flange, mounted, plaque, ring, saddle, sign, turned } from './parts';
import { F, HANDS, LIGHT, SIGHT, WELLHEAD } from './shape';

/** North-west corner: the head of the bore, a tree of valves standing in a warm pool, and the vessels where the spring hands over its heat. */
const Q = Math.PI / 2, RED: Surf = { ...S.enamelRed, r: 0.24 };

export function well(k: Citadel): void {
  k.mood = { ambient: [0.95, 0.84, 0.66], haze: [0.045, 0.039, 0.027, 0.0045], env: 1.15 }; k.lamps.push(LIGHT.crown, LIGHT.rowN, LIGHT.green);
  const { x, z } = WELLHEAD, R = 1.42; k.shade(x - R, x + R, z - R, z + R, 0.7, F + 0.004, 0.4);
  k.lamp(x + 0.6, F + 0.52, z - 0.95, 2.4, { reach: 3.4, color: [1, 0.72, 0.42] });
  k.at(x, F, z, 0, () => {
    // a round kerb of tile and stone, warm water standing in it, light from under
    turned(k, [[R, 0], [R, 0.42]], TILE, 0, 0, 0, { axis: 'y', seg: 56 }); turned(k, [[R + 0.05, 0], [R + 0.05, 0.12], [R, 0.14]], TEAL_DARK, 0, 0, 0, { axis: 'y', seg: 56 }); turned(k, [[R + 0.05, 0.41], [R + 0.07, 0.44], [R + 0.05, 0.5], [R - 0.27, 0.5], [R - 0.29, 0.46], [R - 0.29, 0.2]], S.slab, 0, 0, 0, { axis: 'y', seg: 56 }); k.add(discUv(R - 0.28).rotateX(-Q), { c: [0.1, 0.42, 0.4], r: 0.05, m: 0, p: MORE.water }, 0, 0.39, 0, 0, 0, 0, 'keep');
    k.add(new THREE.TorusGeometry(R - 0.3, 0.018, 6, 56).rotateX(Q), { c: [1, 0.78, 0.5], r: 0.5, m: 0, e: 2.2 }, 0, 0.43, 0);
    // casing head, master valve, cross, wing valves, crown: as every bore in the world wears it, only polished
    turned(k, [[0.42, 0.2], [0.42, 0.56], [0.5, 0.58], [0.5, 0.66], [0.36, 0.7], [0.3, 0.78], [0.3, 0.9]], TEAL, 0, 0, 0, { axis: 'y', seg: 36 }); ring(k, 14, 0.44, 0, 0.665, 0, 'y', STEEL, 0.028); flange(k, 0, 0.94, 0, 0.26, 'y', TEAL); k.add(block(-0.3, 1.0, -0.24, 0.3, 1.42, 0.24, 0.1), TEAL); flange(k, 0, 1.45, 0, 0.24, 'y', TEAL); k.add(block(-0.27, 1.54, -0.27, 0.27, 2.02, 0.27, 0.09), TEAL); flange(k, 0, 2.06, 0, 0.22, 'y', TEAL); k.add(block(-0.24, 2.14, -0.2, 0.24, 2.5, 0.2, 0.09), TEAL); flange(k, 0, 2.53, 0, 0.18, 'y', TEAL); turned(k, [[0.18, 2.6], [0.17, 2.72], [0.1, 2.8], [0.05, 2.84], [0.05, 3.0]], BRASS, 0, 0, 0, { axis: 'y', seg: 28 });
    for (const [y, r, d] of [[1.21, 0.27, -1], [2.32, 0.2, -1]] as const) k.at(0, y, 0, d < 0 ? Math.PI : 0, () => { turned(k, [[0.16, 0.2], [0.17, 0.3], [0.1, 0.34], [0.08, 0.44], [0.05, 0.46]], BRASS, 0, 0, 0, { axis: 'z', seg: 26 }); k.rod([0, 0, 0.4], [0, 0, 0.66], 0.026, STEEL, 10); wheel(k, 0, 0, 0.62, r, RED); });
    for (const s of [-1, 1]) { flange(k, s * 0.34, 1.78, 0, 0.17, 'x', TEAL); k.add(block(s * 0.42, 1.6, -0.18, s * 0.74, 1.96, 0.18, 0.08), TEAL); k.at(s * 0.58, 1.78, 0, Math.PI, () => { turned(k, [[0.11, 0.15], [0.11, 0.23], [0.05, 0.27], [0.045, 0.34]], BRASS, 0, 0, 0, { axis: 'z', seg: 22 }); k.rod([0, 0, 0.3], [0, 0, 0.48], 0.018, STEEL, 8); wheel(k, 0, 0, 0.46, 0.15, RED); }); flange(k, s * 0.8, 1.78, 0, 0.16, 'x', TEAL); }
    k.pipe([[-0.86, 1.78, 0], [-1.15, 1.78, 0], [-1.15, 0.6, 0.35], [-1.15, 0.3, 0.35]], 0.13, COPPER, 0.25, 18); // what is left goes back down
    gauge(k, 0, 1.78, -0.3, 0.001, '', 0.8); k.at(0, 0, 0, Math.PI, () => { gauge(k, 0, HANDS.head[1] - 0.0 + 0.16, 0.3, HANDS.head[3], 'bar', 0.72); });
  });
  // up through the glass and over to the vessels
  const s = SIGHT; k.pipe([[x + 0.84, F + 1.78, z], [s.x - 0.42, F + 1.78, z], [s.x - 0.42, F + 0.78, z], [s.x, F + 0.78, z], [s.x, F + s.y - 0.1, z]], 0.13, COPPER, 0.18, 18); for (const [y, d] of [[s.y, -1], [s.y + s.h, 1]] as const) { turned(k, [[0.13, d * 0.16], [0.19, d * 0.12], [0.25, d * 0.09], [0.25, -d * 0.03], [s.r + 0.004, -d * 0.04]], BRASS, s.x, F + y, z, { axis: 'y', seg: 30 }); ring(k, 8, 0.215, s.x, F + y + (d > 0 ? 0.09 : -0.12), z, 'y', STEEL, 0.02); } for (let i = 0; i < 4; i++) { const a = i * Q + 0.78; k.rod([s.x + 0.215 * Math.cos(a), F + s.y, z + 0.215 * Math.sin(a)], [s.x + 0.215 * Math.cos(a), F + s.y + s.h, z + 0.215 * Math.sin(a)], 0.013, STEEL, 8); }
  k.pipe([[s.x, F + s.y + s.h + 0.1, z], [s.x, F + 3.15, z], [-3.12, F + 3.15, 11.4], [-3.12, F + 2.52, 11.4], [-2.72, F + 2.52, 11.4]], 0.14, LAG, 0.22, 18); flange(k, -2.86, F + 2.52, 11.4, 0.14, 'x'); flange(k, s.x, F + 2.72, z, 0.14, 'y');
  const p: V[] = []; for (let i = 0; i <= 26; i++) { const a = -2.75 + (5.5 * i) / 26 - Q; p.push([x + (R - 0.13) * Math.cos(a), F + 0.5, z + (R - 0.13) * Math.sin(a)]); } railing(k, p, { h: 0.52, post: BRASS, hand: BRASS, bars: false, pitch: 0.5 });
  k.at(x - 1.02, F + 0.5, z - 1.22, Math.PI + 0.55, () => { }); k.at(x, F, z - R - 0.03, Math.PI, () => { k.at(0, 0, 0, 0, () => mounted(k, 1.05, 0.3, 480, plaque('THE BORE', [`${WELL.depthM.toLocaleString('en-GB').replace(',', ' ')} metres down.  Up at ${WELL.hotC}\u00b0, down again at ${WELL.backC}\u00b0.`]), 0, 0.25, 0.02)); }); k.at(x + 1.05, F, z - R - 0.42, 2.9, () => boots(k, 0, 0, 0, 0, S.rubber, 1.05));
}

export function exchangers(k: Citadel): void {
  k.mood = { ambient: [0.95, 0.84, 0.66], haze: [0.045, 0.039, 0.027, 0.0045], env: 1.15 }; k.lamps.push(LIGHT.crown, LIGHT.rowN); const z = 11.4, a = -2.75, b = 1.15; k.shade(a, b, z - 0.7, z + 0.7);
  const shell = (y: number, r: number, s: Surf, head: Surf): void => { turned(k, [[r, a + 0.42], [r, b - 0.42]], s, 0, F + y, z, { axis: 'x', seg: 48 }); for (const [x0, d] of [[a + 0.42, -1], [b - 0.42, 1]] as const) { turned(k, ([[r, 0], [r + 0.1, 0], [r + 0.1, 0.05], [r + 0.02, 0.055], [r + 0.02, 0.065], [r + 0.1, 0.07], [r + 0.1, 0.12], [r, 0.13], [r * 0.97, 0.2], [r * 0.8, 0.34], [r * 0.45, 0.43], [0.02, 0.45]] as P2[]).map(([q, v]): P2 => [q, d * v]), head, x0, F + y, z, { axis: 'x', seg: 48 }); ring(k, 24, r + 0.055, x0 + (d > 0 ? 0.12 : -0.15), F + y, z, 'x', STEEL, 0.02); } for (const x of [a + 1.1, (a + b) / 2, b - 1.1]) turned(k, [[r + 0.002, -0.03], [r + 0.016, -0.026], [r + 0.016, 0.026], [r + 0.002, 0.03]], BRASS, x, F + y, z, { axis: 'x', seg: 48 }); };
  shell(0.98, 0.6, LAG, TEAL); shell(2.52, 0.68, LAG, TEAL); k.at(0, F, 0, 0, () => { saddle(k, a + 0.95, z, 0.6, 0.98, 0.2, TEAL_DARK); saddle(k, b - 0.95, z, 0.6, 0.98, 0.2, TEAL_DARK); for (const x of [a + 0.95, b - 0.95]) for (const s of [-1, 1]) k.box(x - 0.09, 1.2, s * 0.5 - 0.05 + z, x + 0.09, 2.2, s * 0.5 + 0.05 + z, TEAL, 0.012); });
  // joined end to end, the steam main leaving from the top one for the turbine, a safety valve beside it
  k.pipe([[a + 0.75, F + 1.5, z - 0.32], [a + 0.75, F + 1.95, z - 0.42]], 0.1, COPPER, 0.05, 14); k.pipe([[b - 0.7, F + 1.5, z - 0.32], [b - 0.7, F + 1.95, z - 0.42]], 0.1, COPPER, 0.05, 14); k.pipe([[0.72, F + 3.1, z], [0.72, F + 4.3, z], [0.72, F + 5.45, z - 0.0], [0.72, F + 5.45, 11.0]], 0.22, LAG, 0.45, 22); flange(k, 0.72, F + 3.45, z, 0.22, 'y'); for (const x of [-1.6, -1.0]) { k.turn([[0.09, 3.16], [0.1, 3.2], [0.06, 3.24], [0.06, 3.4], [0.1, 3.44], [0.1, 3.62], [0.05, 3.7], [0.05, 3.9], [0.02, 3.94]], BRASS, x, F, z, 22); k.rod([x, F + 3.74, z], [x - 0.34, F + 3.78, z], 0.013, STEEL, 7); k.add(new THREE.SphereGeometry(0.055, 14, 10), S.enamelRed, x - 0.34, F + 3.78, z); }
  k.at(HANDS.heat[0], F, 0, Math.PI, () => { k.pipe([[0, 0.9, -z + 0.62], [0, HANDS.heat[1], -z + 0.8], [0, HANDS.heat[1], -HANDS.heat[2] - 0.0 - 0.02]], 0.02, BRASS, 0.05, 8); gauge(k, 0, HANDS.heat[1], -HANDS.heat[2], HANDS.heat[3], '\u00b0C', 0.86); k.at(0, 2.52, -z, 0, () => k.print(2.0, 0.3, 240, sign('Evaporator', `${HEAT_MW.toFixed(0)} MEGAWATTS OF HEAT GO THROUGH HERE`, { bg: '#0f3f44' }), 0.0, 0.0, 0.6955)); k.at(0, 0.98, -z, 0, () => k.print(1.4, 0.24, 240, sign('Preheater', '', { bg: '#0f3f44' }), -0.75, 0.0, 0.6155)); });
  for (const y of [0.55]) k.pipe([[a - 0.05, F + y + 0.3, z - 0.1], [a - 0.35, F + y + 0.3, z - 0.1], [a - 0.35, F + 0.05, z - 0.1]], 0.085, COPPER, 0.12, 14);
}
