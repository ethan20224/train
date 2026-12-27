import * as THREE from 'three';

/** Everything of a piece as plain arrays, extracted here so main-thread code never parses room builders. */
export interface PackedGeo { position: Float32Array; normal: Int8Array; uv: Float32Array; color: Float32Array; aSurf: Float32Array; index: Uint32Array }

export function unpackGeo(p: PackedGeo): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(p.color, 3)); g.setAttribute('aSurf', new THREE.BufferAttribute(p.aSurf, 4)); g.setIndex(new THREE.BufferAttribute(p.index, 1));
  return g;
}
