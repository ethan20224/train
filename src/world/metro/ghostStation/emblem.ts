import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The shelter emblem: a ring holding a roof chevron over two wave lines (refuge, and the hot spring that keeps it alive). It marks every
 * hidden part of the shelter, 1940s and 2035 alike. Unit radius, in the xy plane, facing +z.
 */
export const EMBLEM = {
  ring: [0.88, 1] as const,
  /** Chevron: apex height, eave height, half width, stroke. */
  roof: { apex: 0.52, eave: 0.04, half: 0.58, stroke: 0.13 },
  waves: { ys: [-0.2, -0.47] as readonly number[], half: [0.56, 0.4] as readonly number[], amp: 0.065, stroke: 0.1 },
} as const;

/** Polylines of the emblem (for canvases and signs) in unit coordinates, y up. */
export function emblemStrokes(): Array<{ points: Array<[number, number]>; width: number }> {
  const { roof, waves } = EMBLEM;
  const out: Array<{ points: Array<[number, number]>; width: number }> = [{ points: [[-roof.half, roof.eave], [0, roof.apex], [roof.half, roof.eave]], width: roof.stroke }];
  waves.ys.forEach((y, i) => {
    const h = waves.half[i]!;
    out.push({ points: Array.from({ length: 25 }, (_, k): [number, number] => { const x = -h + (2 * h * k) / 24; return [x, y + waves.amp * Math.sin((x / 0.56) * Math.PI * 1.5)]; }), width: waves.stroke });
  });
  return out;
}

/** Flat geometry (position, normal, uv), radius `r`. */
export function emblemGeometry(r: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.RingGeometry(EMBLEM.ring[0], EMBLEM.ring[1], 48).toNonIndexed()];
  for (const { points, width } of emblemStrokes()) {
    const side = (k: number, s: number): THREE.Vector2 => { // mitred offset
      const p = points[k]!, a = points[Math.max(0, k - 1)]!, b = points[Math.min(points.length - 1, k + 1)]!;
      const u = new THREE.Vector2(p[0] - a[0], p[1] - a[1]).normalize(), v = new THREE.Vector2(b[0] - p[0], b[1] - p[1]).normalize();
      const t = u.clone().add(v).normalize(), n = new THREE.Vector2(-t.y, t.x), m = u.lengthSq() && v.lengthSq() ? n.dot(new THREE.Vector2(-u.y, u.x)) : 1;
      return new THREE.Vector2(p[0], p[1]).addScaledVector(n, (s * width) / 2 / Math.max(0.4, m));
    };
    const pos: number[] = [];
    for (let k = 0; k + 1 < points.length; k++) {
      const a = side(k, 1), b = side(k, -1), c = side(k + 1, -1), d = side(k + 1, 1);
      for (const q of [a, b, c, a, c, d]) pos.push(q.x, q.y, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts, false)!.scale(r, r, 1);
}
