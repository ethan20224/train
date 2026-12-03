// Prints the Flagship boarding / Promenade walk waypoints (world x, z) as JSON for scripts/walk-test.mjs.
import * as THREE from 'three';
import type { MaterialLibrary } from '../src/core/types';
import { FLAGSHIP } from '../src/layout';
import { PROMENADE, buildPromenadeSection } from '../src/flagship/interior/promenade';
import { IX } from '../src/flagship/interior/section';

const stubLib: MaterialLibrary = {
  get: () => new THREE.MeshStandardMaterial(),
  tileSize: () => 1,
  applyWorldUVs: (g) => {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
    return geo;
  },
  ready: Promise.resolve(),
  estimatedTextureMB: () => 0,
};
const atr = buildPromenadeSection('atrium', stubLib);
const ramp = atr.regions.find((r) => r.ramp)!;
const OZ = FLAGSHIP.noseZ;
const cx = PROMENADE.centreX;
const l1 = atr.layout.z0 - 0.3 + 1.6 + OZ;
const l2 = atr.layout.z1 - 0.85 - 1.0 + OZ;
const rx = (ramp.xMin + ramp.xMax) / 2;
console.log(JSON.stringify({
  portalZ: OZ + 185.6,
  stair: [[rx, ramp.ramp!.from + OZ - 0.4], [rx, ramp.ramp!.to + OZ + 0.4]],
  deck2Y: FLAGSHIP.deckFloorAboveRail[1] - FLAGSHIP.deckFloorAboveRail[0],
  toNose: [[rx, l2], [cx, l2], [0, l2], [0, l1], [cx, l1], [cx, 11.2 + OZ]],
  toTail: [[cx, l1], [0, l1], [0, l2], [cx, l2], [cx, IX.sternEndZ - 0.45 + OZ]],
}));
