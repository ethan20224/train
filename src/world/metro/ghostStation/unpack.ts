import * as THREE from 'three';
import type { PackedPart } from './geometry';

/** Compact vertex layout: half the upload of plain floats. Tile uvs stay full floats (world metres); a prop's uvs are local and small. */
export type VertexKind = 'f32' | 'f16' | 'i8n';
export const vertexKind = (name: string, prop: boolean): VertexKind => (name === 'normal' ? 'i8n' : prop && name !== 'position' ? 'f16' : 'f32');
/** Stored components: normals are padded to four bytes and colours to four halves, for alignment. */
export const storedSize = (size: number, kind: VertexKind): number => (kind === 'i8n' || (kind === 'f16' && size === 3) ? 4 : size);

export const packedAttribute = (array: Float32Array | Uint16Array | Int8Array, size: number, kind: VertexKind): THREE.BufferAttribute =>
  (kind === 'f16' ? new THREE.Float16BufferAttribute(array as Uint16Array, size) : new THREE.BufferAttribute(array, size, kind === 'i8n'));
/** Geometry back from the worker's plain arrays. */
export function unpack(p: PackedPart): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(p.attributes)) g.setAttribute(name, packedAttribute(a.array, a.size, a.kind));
  return g;
}
