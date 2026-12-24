import * as THREE from 'three';

/**
 * Stores a vertex that several triangles share once. Corners are the same only if every bit of every attribute is, and the triangles keep
 * their order and first corner, so what is drawn does not change; the graphics card just has two to four times less to hold and to shade.
 */
export function weld(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const all = Object.values(g.attributes) as THREE.BufferAttribute[], n = g.attributes.position?.count ?? 0;
  if (n < 64 || all.some((a) => !a.isBufferAttribute || (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute || a.count !== n) || Object.keys(g.morphAttributes).length) return g;
  // every attribute as 32-bit words; anything narrower is left alone
  if (all.some((a) => a.array.BYTES_PER_ELEMENT !== 4)) return g;
  const words = all.map((a) => new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length)), sizes = all.map((a) => a.itemSize), K = all.length;
  const size = 2 ** Math.ceil(Math.log2(n * 1.6)), mask = size - 1, table = new Int32Array(size).fill(-1), first = new Uint32Array(n), to = new Uint32Array(n);
  let unique = 0;
  for (let i = 0; i < n; i++) {
    let h = 0x9e3779b9;
    for (let k = 0; k < K; k++) { const w = words[k]!, s = sizes[k]!; for (let c = i * s, e = c + s; c < e; c++) { h = Math.imul(h ^ w[c]!, 0x85ebca6b); h ^= h >>> 15; } }
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
    let slot = h & mask, id = -1;
    while ((id = table[slot]!) >= 0) {
      const j = first[id]!;
      let same = true;
      for (let k = 0; same && k < K; k++) { const w = words[k]!, s = sizes[k]!; for (let c = 0; c < s; c++) if (w[i * s + c] !== w[j * s + c]) { same = false; break; } }
      if (same) break;
      slot = (slot + 1) & mask;
    }
    if (id < 0) { id = unique++; table[slot] = id; first[id] = i; }
    to[i] = id;
  }
  const old = g.index, count = old ? old.count : n, index = unique < 65536 ? new Uint16Array(count) : new Uint32Array(count);
  const stride = all.reduce((s, a) => s + a.itemSize * 4, 0);
  if (unique * stride + index.byteLength >= n * stride + (old ? old.array.byteLength : 0)) return g; // nothing gained
  for (let i = 0; i < count; i++) index[i] = to[old ? old.getX(i) : i]!;
  const out = new THREE.BufferGeometry();
  out.name = g.name;
  for (const [name, a] of Object.entries(g.attributes) as Array<[string, THREE.BufferAttribute]>) {
    const s = a.itemSize, src = a.array, dst = new (src.constructor as Float32ArrayConstructor)(unique * s);
    for (let id = 0; id < unique; id++) { const j = first[id]! * s; for (let c = 0; c < s; c++) dst[id * s + c] = src[j + c]!; }
    out.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  for (const r of g.groups) out.addGroup(r.start, r.count, r.materialIndex);
  // bounds as they were made: a sphere is centred on the box, but its radius is measured vertex by vertex, which welding does not change
  if (g.boundingSphere) out.boundingSphere = g.boundingSphere.clone();
  if (g.boundingBox) out.boundingBox = g.boundingBox.clone();
  return out;
}
/** Welds every geometry in a job's result. */
export function weldAll(v: unknown): unknown {
  if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  if ((v as THREE.BufferGeometry).isBufferGeometry) return weld(v as THREE.BufferGeometry);
  if ((v as THREE.Vector3).isVector3) return v;
  if (Array.isArray(v)) return v.map(weldAll);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, weldAll(x)]));
}
