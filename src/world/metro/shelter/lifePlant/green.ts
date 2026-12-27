import * as THREE from 'three';
import { S, type Surf } from '../bag';
import { arch, block2, gauge, ground, inward, mould, patch, type Citadel, type V } from '../citadel/kit';
import { G } from '../lodge/finish';
import { pendant, sconce } from '../lodge/kit';
import { planter, streetBench } from '../lodge/props';
import { crayon, RUG_GREEN } from '../rooms/kit';
import { cushion } from '../rooms/cloth';
import { books, folded, mug, pillow } from '../rooms/props';
import { BRASS, COPPER, TEAL, TEAL_DARK, TILE, mounted, plaque, ring, turned } from './parts';
import { MID, NOOK, MACHINES } from './plan';
import { ALGAE, COLUMNS, F, LIGHT } from './shape';

/** West end: the row of algae columns on their copper manifold. The glass and what is in it are index.ts's. */
const Q = Math.PI / 2;
export function algae(k: Citadel): void {
  k.mood = { ambient: [1.0, 1.0, 0.78], haze: [0.045, 0.039, 0.027, 0.0045], env: 1.05 }; k.lamps.push(LIGHT.crown, LIGHT.green); const a = MACHINES.algae, x = ALGAE.x, x1 = a.x1 - 0.12, zz0 = a.z0 + 0.25, zz1 = a.z1 - 0.25;
  k.box(-12.7, F, zz0, x1, F + 0.42, zz1, TILE, 0.02); k.box(-12.75, F + 0.4, zz0 - 0.04, x1 + 0.05, F + 0.48, zz1 + 0.04, S.slab, 0.018); k.box(-12.7, F, zz0 - 0.03, x1 + 0.03, F + 0.1, zz1 + 0.03, TEAL_DARK, 0.012); k.shade(-12.6, x1, zz0, zz1, 0.8, F + 0.004, 0.4);
  for (const c of COLUMNS) k.at(c.x, F, c.z, 0, () => {
    const r = c.r, y1 = c.y + c.h; turned(k, [[r + 0.13, 0.48], [r + 0.13, 0.56], [r + 0.05, 0.6], [r - 0.06, 0.66], [r - 0.06, 0.78], [r + 0.06, 0.84], [r + 0.1, 0.87], [r + 0.1, c.y - 0.03], [r + 0.03, c.y + 0.015], [r + 0.004, c.y + 0.02]], TEAL, 0, 0, 0, { axis: 'y', seg: 48 }); turned(k, [[r + 0.005, c.y - 0.01], [r + 0.075, c.y], [r + 0.075, c.y + 0.045], [r + 0.005, c.y + 0.06]], BRASS, 0, 0, 0, { axis: 'y', seg: 48 }); ring(k, 14, r + 0.075, 0, c.y - 0.03 + 0.002, 0, 'y', BRASS, 0.018);
    turned(k, [[r + 0.005, y1 - 0.05], [r + 0.075, y1 - 0.04], [r + 0.08, y1 + 0.02], [r + 0.05, y1 + 0.08], [r * 0.86, y1 + 0.2], [r * 0.5, y1 + 0.31], [0.12, y1 + 0.36], [0.1, y1 + 0.42]], COPPER, 0, 0, 0, { axis: 'y', seg: 48 }); ring(k, 14, r + 0.05, 0, y1 + 0.06, 0, 'y', BRASS, 0.016); turned(k, [[0.13, y1 + 0.4], [0.15, y1 + 0.42], [0.15, y1 + 0.47], [0.13, y1 + 0.49]], BRASS, 0, 0, 0, { axis: 'y', seg: 24 });
    for (let j = 1; j < 4; j++) { const y = c.y + (c.h * j) / 4; turned(k, [[r + 0.004, -0.022], [r + 0.02, -0.02], [r + 0.02, 0.02], [r + 0.004, 0.022]], BRASS, 0, y, 0, { axis: 'y', seg: 48 }); k.rod([-r, y, 0], [-1.55, y, 0], 0.018, BRASS, 8); }
    k.pipe([[0, y1 + 0.46, 0], [0, y1 + 0.74, 0], [-0.9, y1 + 0.74, 0]], 0.07, COPPER, 0.18, 14); k.pipe([[r + 0.02, 0.72, 0.0], [r + 0.24, 0.72, 0], [r + 0.24, 0.3, 0]], 0.04, COPPER, 0.09, 12); k.turn([[0.055, -0.05], [0.07, -0.03], [0.07, 0.03], [0.055, 0.05]], BRASS, r + 0.24, 0.6, 0, 16); k.box(r + 0.25, 0.59, -0.06, r + 0.33, 0.61, 0.06, S.enamelRed, 0.004);
  });
  // the manifold along the front: gas in, low down; a hand rail of copper; the header along the back follows the row up and down
  k.rod([x + ALGAE.r + 0.24, F + 0.28, zz0 + 0.1], [x + ALGAE.r + 0.24, F + 0.28, zz1 - 0.1], 0.062, COPPER, 18); for (let i = 0; i < 9; i++) { const z = MID + (i - 4) * ALGAE.pitch; k.add(new THREE.TorusGeometry(0.066, 0.014, 6, 20), BRASS, x + ALGAE.r + 0.24, F + 0.28, Math.min(zz1 - 0.12, Math.max(zz0 + 0.12, z))); }
  k.pipe(COLUMNS.map((c): V => [x - 0.9, F + c.y + c.h + 0.74, c.z]), 0.1, COPPER, 0.5, 14);
  for (const i of [1, 6]) k.at(x1 + 0.03, F, MID + (i - 3.5) * ALGAE.pitch, Q, () => gauge(k, 0, 0.24, 0.02, 0.09, 'pH', 0.75)); k.at(x1 + 0.045, F, MID, Q, () => mounted(k, 1.5, 0.26, 460, plaque('THE GREEN WALL', ['With the garden, one breath in twenty-five. The cells do the rest.']), 0, 0.23));
  // ferns do well in this light
  for (const z of [zz0 - 1.15, zz1 + 0.95]) k.at(-12.62, F, z, Q, () => planter(k, 1.3, 0.55, 0.5, 0.95, TEAL));
}

/** Nook 9: an oak alcove with its back to the wall, low, lamp-lit, looking at the turbine and the green wall; and a bench in front of the columns. */
export function nook(k: Citadel): void {
  k.mood = { ambient: [0.7, 0.58, 0.42], haze: [0.045, 0.039, 0.027, 0.0045], env: 0.8 }; k.lamps.push(LIGHT.crown, LIGHT.rowS, LIGHT.green); const N = NOOK, w = N.x1 - N.x0, m = (N.x0 + N.x1) / 2, d = N.z1 - N.z0, half = w / 2 - N.wall, wool: Surf = { ...S.wool, c: [0.045, 0.15, 0.15] };
  k.at(m, F, N.z1, 0, () => {
    // front: an arch of oak boards; inside, a lined barrel
    const p = arch(half, 1.72, N.h - 0.12, 24, true, 2.4), inn = inward(p), sh = new THREE.Shape([[-w / 2, 0], ...p, [w / 2, 0], [w / 2, N.h + 0.3], [-w / 2, N.h + 0.3]].map(([x, y]) => new THREE.Vector2(x!, y!))); k.add(new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false }), G.oakV, 0, 0, -0.08, 0, 0, 0, 'keep'); mould(k, p.map(([x, y]): V => [x, y, 0]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], block2(0.12, 0.05, 0.015), G.oakS); mould(k, p.map(([x, y]): V => [x, y, 0.03]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], block2(0.03, 0.03, 0.006), COPPER);
    const run = [0]; for (let i = 1; i < p.length; i++) run.push(run[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1])); patch(k, p.length - 1, 1, (u, v) => { const q = p[Math.round(u * (p.length - 1))]!; return [q[0], q[1], -d * v]; }, G.oak, (u, v) => [v * d, run[Math.round(u * (p.length - 1))]!]); k.at(0, N.h + 0.36, -1.02, 0, () => planter(k, 3.3, 0.5, 0.34, 0.6, G.oakPanel)); k.add(new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)))), G.oakV, 0, 0, -d + 0.02, 0, 0, 0, 'keep'); for (const s of [-1, 1]) k.box(s * w / 2, 0, -d, s * (w / 2 - 0.03), N.h + 0.3, -0.02, G.oakV, 0.006); k.box(-w / 2 - 0.05, N.h + 0.28, -d, w / 2 + 0.05, N.h + 0.36, 0.06, G.oakS, 0.014);
    ground(k, -half, half, -d, -0.02, 0.008, G.floor); k.flat(1.9, 0.8, 200, RUG_GREEN, 0, 0.012, -0.55);
    // bench along the back, buttoned wool, cushions, a blanket somebody left
    k.box(-half, 0, -d, half, 0.36, -d + 0.66, G.oakPanel, 0.012); k.add(cushion(-half + 0.02, 0.36, -d + 0.02, -0.01, 0.48, -d + 0.7, 0.05, 0.02, 3), wool); k.add(cushion(0.01, 0.36, -d + 0.02, half - 0.02, 0.48, -d + 0.7, 0.05, 0.02, 7), wool); for (let i = 0; i < 4; i++) k.add(cushion(-half + 0.05 + i * (half / 2), 0.0, -0.06, -half - 0.03 + (i + 1) * (half / 2), 0.46, 0.07, 0.05, 0.03, i + 2), { ...wool, c: [0.055, 0.17, 0.168] }, 0, 0.47, -d + 0.13, 0, -0.14);
    pillow(k, -1.05, 0.62, -d + 0.36, 0.42, 0.3, { ...S.wool, c: [0.5, 0.24, 0.06] }, 0.3, -1.1); pillow(k, 1.12, 0.62, -d + 0.36, 0.44, 0.3, { ...S.linen }, -0.35, -1.1); folded(k, 0.62, 0.485, -d + 0.42, 0.42, 0.34, 3, { ...S.wool, c: [0.34, 0.12, 0.06] }, 0.1);
    k.at(0, 0, -d + 0.02, 0, () => { k.box(-0.95, 1.36, 0, 0.95, 1.39, 0.2, G.oakS, 0.006); books(k, -0.9, -0.1, 1.392, 0.17, 5); k.at(0.4, 0, 0, 0, () => k.print(0.42, 0.32, 380, crayon(3), 0, 1.6, 0.03, 0, -0.08)); for (const s of [-1, 1]) k.at(s * 1.28, 1.62, 0, 0, () => sconce(k, 0, 0)); });
    pendant(k, 0, 1.86, -0.95, N.h - 0.13, 6.5, { r: 0.17, kind: 'brass', reach: 4.2, cut: 0.02 }); mug(k, 0.2, 0.0 + 1.392, -d + 0.13, [0.5, 0.42, 0.28], 0.3); k.at(-half + 0.28, 0, -0.36, 0, () => { k.turn([[0.15, 0], [0.15, 0.02], [0.03, 0.05], [0.022, 0.42], [0.18, 0.44], [0.18, 0.46], [0, 0.465]], BRASS, 0, 0, 0, 24); mug(k, 0.05, 0.465, 0, [0.08, 0.26, 0.26], 1.1); });
  });
  k.at((MACHINES.bench.x0 + MACHINES.bench.x1) / 2, F, MID, -Q, () => streetBench(k, 2.7));
}
