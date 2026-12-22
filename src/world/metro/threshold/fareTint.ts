import * as THREE from 'three';

/** Tint helpers shared by the ticket hall and the fare barriers (vertex-tinted stainless, merged into one geometry). */

export type RGB = readonly [number, number, number];
export interface TintedPart { geo: THREE.BufferGeometry; rgb: RGB }

/** Cabinet body colours (linear, multiplied into the satin stainless): the void ring light adds `albedo * light`, so the tint is kept
 *  below 1 to let the metal read as dark reflective steel instead of a pale painted slab. */
export const FARE_TINT = { body: [0.80, 0.76, 0.70], bodyLow: [0.15, 0.135, 0.12], plinth: [0.05, 0.05, 0.055], smoked: [0.012, 0.013, 0.016], post: [0.95, 0.94, 0.92] } as const satisfies Record<string, RGB>;
/** LED line: idle and peak HDR (any channel above 1.2 renders as an unlit emitter, see vertexGlow). */
export const LED = { idle: 1.3, peak: 3.4 } as const;

/** Non-indexed copy with only position and normal, tinted. */
export function tinted(g: THREE.BufferGeometry, rgb: RGB): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g.clone();
  for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal') n.deleteAttribute(name);
  if (!n.getAttribute('normal')) n.computeVertexNormals();
  const count = n.getAttribute('position').count;
  const c = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { c[i * 3] = rgb[0]; c[i * 3 + 1] = rgb[1]; c[i * 3 + 2] = rgb[2]; }
  n.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return n;
}
/** Profile heights (above the floor) that carry the reflection ramp on the flat faces of a stainless block. */
export const RAMP_STOPS: readonly number[] = [0.3, 0.42, 0.52, 0.58, 0.62, 0.66, 0.72, 0.8, 0.9];
/**
 * Warm satin-steel reflection on a flat face: dark floor reflection below, bright wall above with a soft horizon between, a faint darker
 * horizontal band at 0.62 m (the ring light's edge) and a +-4 % vertical brushed variation along x (needs vertices every 0.1 m along x).
 * Needs vertices at RAMP_STOPS, see the body profile. `h` = height above the floor.
 */
export function rampTint(h: number, x: number, lo: RGB = FARE_TINT.bodyLow, hi: RGB = FARE_TINT.body): RGB {
  const t = Math.min(1, Math.max(0, (h - 0.2) / 0.6)), e = t * t * (3 - 2 * t);
  const band = 1 - 0.2 * Math.exp(-((h - 0.62) * (h - 0.62)) / (2 * 0.035 * 0.035));
  const k = 1 + 0.04 * Math.sin(x * 61.0) * Math.sin(x * 17.3 + 1.1);
  return [(lo[0] + (hi[0] - lo[0]) * e) * band * k, (lo[1] + (hi[1] - lo[1]) * e) * band * k, (lo[2] + (hi[2] - lo[2]) * e) * band * k];
}
export function ramped(g: THREE.BufferGeometry, floorY: number): THREE.BufferGeometry {
  const n = tinted(g, FARE_TINT.body);
  const p = n.getAttribute('position'), c = n.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const r = rampTint(p.getY(i) - floorY, p.getX(i)); c.setXYZ(i, r[0], r[1], r[2]); }
  return n;
}

