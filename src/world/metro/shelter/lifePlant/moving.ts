import * as THREE from 'three';
import type { Citadel } from '../citadel/kit';
import { BRASS, TEAL_DARK, turned } from './parts';
import { FAN } from './shape';

/** The big fan's wheel: seven broad blades on a brass boss, turning about z. */
export function fan(k: Citadel): void {
  const nu = 8, nv = 6; for (let q = 0; q < 7; q++) { const pos: number[] = [], id: number[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = j / nv, u = i / nu - 0.5, r = 0.2 + (FAN.r * 0.98 - 0.2) * v, a = u * (0.72 - 0.12 * v) + 0.16 * v + (q * Math.PI * 2) / 7, tw = 0.24 - 0.1 * v; pos.push(r * Math.cos(a), r * Math.sin(a), -u * tw + 0.02 * (1 - 4 * u * u)); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; id.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(id); g.computeVertexNormals(); k.add(g, { c: [0.62, 0.52, 0.34], r: 0.34, m: 0.0, p: 4 }); }
  turned(k, [[0.24, -0.14], [0.26, -0.04], [0.24, 0.06], [0.16, 0.14], [0.02, 0.18]], BRASS, 0, 0, 0, { axis: 'z', seg: 32 }); turned(k, [[0.27, -0.12], [0.27, -0.08]], TEAL_DARK, 0, 0, 0, { axis: 'z', seg: 32 });
}
