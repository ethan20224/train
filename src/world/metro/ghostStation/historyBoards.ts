import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GHOST_STATION as G } from '../../../layoutMetro';
import { EAST_X } from './plan';

/** Where the history boards hang (no canvas here: this also runs in the worker). Size, height of their middles over the platform, places along the east wall. */
export const BOARDS = { w: 1.1, h: 1.375, y: 1.62, z: [145.06, 146.26, 147.46] as readonly number[], x: EAST_X - 0.075 } as const;
export function historyQuads(): THREE.BufferGeometry {
  return mergeGeometries(BOARDS.z.map((z, i) => { const g = new THREE.PlaneGeometry(BOARDS.w, BOARDS.h), uv = g.getAttribute('uv'); for (let q = 0; q < uv.count; q++) uv.setX(q, (i + uv.getX(q)) / 3); return g.rotateY(-Math.PI / 2).translate(BOARDS.x, G.y + BOARDS.y, z); }), false)!;
}
