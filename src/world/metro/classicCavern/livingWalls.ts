import * as THREE from 'three';
import { CAVERN } from '../../../layoutMetro';
import { CELL, Mesher, card, type Cell, type RGB } from '../forest';

const TAU = Math.PI * 2;

/**
 * Living walls: tall vertical gardens on the cavern walls that face the forest beds, centred between the 12 m light slots
 * (slots sit at wall centre + k * 12 m, so bands centre at +-6 and +-18 m), each a dark moss backing panel plus dense leaf
 * and frond cards standing proud of it. Merged into the forest floor and foliage meshes: no extra draw calls.
 */
const LIVING_WALLS: ReadonlyArray<{ along: 'x' | 'z'; at: number; n: 1 | -1; from: number; to: number }> = [
  { along: 'x', at: CAVERN.transept.zMin, n: 1, from: CAVERN.transept.xMin, to: CAVERN.nave.xMin },
  { along: 'x', at: CAVERN.transept.zMin, n: 1, from: CAVERN.nave.xMax, to: CAVERN.transept.xMax },
  { along: 'x', at: CAVERN.transept.zMax, n: -1, from: CAVERN.transept.xMin, to: CAVERN.nave.xMin },
  { along: 'x', at: CAVERN.transept.zMax, n: -1, from: CAVERN.nave.xMax, to: CAVERN.transept.xMax },
  { along: 'z', at: CAVERN.nave.xMin, n: 1, from: CAVERN.nave.zMin, to: CAVERN.transept.zMin },
  { along: 'z', at: CAVERN.nave.xMax, n: -1, from: CAVERN.nave.zMin, to: CAVERN.transept.zMin },
  { along: 'z', at: CAVERN.nave.xMin, n: 1, from: CAVERN.transept.zMax, to: CAVERN.nave.zMax },
  { along: 'z', at: CAVERN.nave.xMax, n: -1, from: CAVERN.transept.zMax, to: CAVERN.nave.zMax },
];
const LW = { bandW: 8.0, endClear: 2.6, yBase: CAVERN.baseFloorY + 0.45, height: [15, 29] as const, density: 4.2, proud: 0.05 } as const;

export function buildLivingWalls(fol: Mesher, ground: Mesher, rnd: () => number): void {
  for (const w of LIVING_WALLS) {
    const mid = (w.from + w.to) / 2;
    const P = (u: number, y: number, off: number): THREE.Vector3 => w.along === 'x'
      ? new THREE.Vector3(u, y, w.at + w.n * (LW.proud + off))
      : new THREE.Vector3(w.at + w.n * (LW.proud + off), y, u);
    const N = w.along === 'x' ? new THREE.Vector3(0, 0, w.n) : new THREE.Vector3(w.n, 0, 0);
    const T = w.along === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    for (const c of [-18, -6, 6, 18]) {
      const u0 = Math.max(w.from + LW.endClear, mid + c - LW.bandW / 2), u1 = Math.min(w.to - LW.endClear, mid + c + LW.bandW / 2);
      if (u1 - u0 < 4) continue;
      const H = LW.height[0] + rnd() * (LW.height[1] - LW.height[0]);
      const y0 = LW.yBase, y1 = y0 + H;
      // backing: dark moss panel
      const moss: RGB = [0.07, 0.11, 0.035];
      const b0 = ground.vert(P(u0, y0, 0.02), u0 / 2, y0 / 2, moss), b1 = ground.vert(P(u1, y0, 0.02), u1 / 2, y0 / 2, moss);
      const b2 = ground.vert(P(u1, y1 - 1.2, 0.02), u1 / 2, y1 / 2, moss), b3 = ground.vert(P(u0, y1 - 1.2, 0.02), u0 / 2, y1 / 2, moss);
      // CCW seen from the cavern side: (T x up) is +z for walls along x and -x for walls along z
      if (w.n * (w.along === 'x' ? 1 : -1) > 0) ground.quad(b0, b1, b2, b3); else ground.quad(b0, b3, b2, b1);
      const count = Math.round((u1 - u0) * H * LW.density);
      for (let k = 0; k < count; k++) {
        const u = u0 + rnd() * (u1 - u0);
        // ragged top: density thins over the last 2.5 m, trailing fronds hang below it
        const yy = y0 + Math.pow(rnd(), 0.85) * H;
        if (yy > y1 - 2.5 && rnd() < (yy - (y1 - 2.5)) / 2.5) continue;
        const frondy = rnd() < 0.32;
        const size = frondy ? 0.9 + rnd() * 0.7 : 0.55 + rnd() * 0.5;
        const off = 0.12 + rnd() * 0.4;
        const c3 = P(u, yy, off);
        const tilt = 0.5 + rnd() * 0.7; // card leans out from the wall
        const roll = (rnd() - 0.5) * 1.6;
        const a = T.clone().multiplyScalar(Math.cos(roll)).add(new THREE.Vector3(0, Math.sin(roll), 0)).multiplyScalar(size / 2);
        const b = new THREE.Vector3(0, Math.cos(tilt), 0).addScaledVector(N, Math.sin(tilt)).multiplyScalar(size / 2);
        if (frondy) b.y = -Math.abs(b.y); // fronds droop
        const tone = 0.75 + rnd() * 0.35;
        const tint: RGB = [tone * 0.92, tone, tone * 0.85];
        const nrm = N.clone().multiplyScalar(0.7).add(new THREE.Vector3(0, 0.45, 0)).normalize();
        const cell: Cell = frondy ? (rnd() < 0.5 ? CELL.frondA : CELL.frondB) : (rnd() < 0.5 ? CELL.leafA : CELL.leafB);
        card(fol, c3, a, b, cell, tint, () => nrm, 0.05, 0.25, rnd() * TAU);
      }
    }
  }
}
