import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Placeholder for the shelter emblem: a ring holding a roof chevron over two wave lines, radius `r`, in the xy plane facing +z. Same
 * signature as `emblemGeometry` in ghostStation/emblem.ts: at the merge, re-export that one from here and delete the rest of this file.
 */
export function emblemGeometry(r: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.RingGeometry(0.88, 1, 48).toNonIndexed()];
  const stroke = (pts: ReadonlyArray<readonly [number, number]>, w: number): void => {
    const off = pts.map(([x, y], k) => {
      const a = pts[Math.max(0, k - 1)]!, b = pts[Math.min(pts.length - 1, k + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [x, y, -(b[1] - a[1]) / l, (b[0] - a[0]) / l] as const;
    });
    const pos: number[] = [];
    for (let k = 0; k + 1 < off.length; k++) {
      const [p, q] = [off[k]!, off[k + 1]!], c = (o: typeof p, s: number): number[] => [o[0] + (o[2] * s * w) / 2, o[1] + (o[3] * s * w) / 2, 0];
      pos.push(...c(p, 1), ...c(p, -1), ...c(q, -1), ...c(p, 1), ...c(q, -1), ...c(q, 1));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    parts.push(g);
  };
  stroke([[-0.58, 0.04], [0, 0.52], [0.58, 0.04]], 0.13);
  for (const [y, h] of [[-0.2, 0.56], [-0.47, 0.4]] as const) stroke(Array.from({ length: 25 }, (_, k): [number, number] => { const x = -h + (2 * h * k) / 24; return [x, y + 0.065 * Math.sin((x / 0.56) * Math.PI * 1.5)]; }), 0.1);
  return mergeGeometries(parts, false)!.scale(r, r, 1);
}
