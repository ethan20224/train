import * as THREE from 'three';

/**
 * Plain, transferable form of what the farm's jobs return: numbers, strings, typed arrays, lists and plain objects as they are, geometries and
 * vectors by their contents. Nothing is rounded or re-ordered: what comes out is bit for bit what went in.
 */
type Attr = { a: ArrayLike<number> & ArrayBufferView; s: number; n: boolean; i: boolean };
interface PackedGeometry { $: 'g'; t: Record<string, Attr>; x: Attr | null; r: THREE.GeometryGroup[]; b: number[] | null; o: number[] | null; m: string }

const attr = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Attr => {
  if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) throw new Error('farm: interleaved geometry cannot be packed');
  const b = a as THREE.BufferAttribute;
  return { a: b.array as Attr['a'], s: b.itemSize, n: b.normalized, i: (b as THREE.InstancedBufferAttribute).isInstancedBufferAttribute === true };
};
const back = (p: Attr): THREE.BufferAttribute => new (p.i ? THREE.InstancedBufferAttribute : THREE.BufferAttribute)(p.a as unknown as THREE.TypedArray, p.s, p.n);

export function pack(v: unknown): unknown {
  if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v)) { if (typeof v === 'function') throw new Error('farm: a job returned a function'); return v; }
  if (Array.isArray(v)) return v.map(pack);
  const g = v as THREE.BufferGeometry;
  if (g.isBufferGeometry) {
    const s = g.boundingSphere, x = g.boundingBox;
    return {
      $: 'g', t: Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, attr(a)])), x: g.index ? attr(g.index) : null, r: g.groups, m: g.name,
      b: s ? [...s.center.toArray(), s.radius] : null, o: x ? [...x.min.toArray(), ...x.max.toArray()] : null,
    } satisfies PackedGeometry;
  }
  if ((v as THREE.Vector3).isVector3) return { $: '3', v: (v as THREE.Vector3).toArray() };
  if (Object.getPrototypeOf(v) !== Object.prototype) throw new Error(`farm: a job returned a ${(v as object).constructor?.name}`);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)]));
}

export function unpack(v: unknown): unknown {
  if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  if (Array.isArray(v)) return v.map(unpack);
  const p = v as PackedGeometry | { $: '3'; v: [number, number, number] };
  if (p.$ === '3') return new THREE.Vector3(...p.v);
  if (p.$ === 'g') {
    const g = new THREE.BufferGeometry();
    g.name = p.m;
    for (const [k, a] of Object.entries(p.t)) g.setAttribute(k, back(a));
    if (p.x) g.setIndex(back(p.x));
    for (const r of p.r) g.addGroup(r.start, r.count, r.materialIndex);
    if (p.b) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(p.b[0], p.b[1], p.b[2]), p.b[3]);
    if (p.o) g.boundingBox = new THREE.Box3(new THREE.Vector3(p.o[0], p.o[1], p.o[2]), new THREE.Vector3(p.o[3], p.o[4], p.o[5]));
    return g;
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)]));
}

/** Every array buffer inside a packed value (to hand over instead of copying). A view of part of a larger buffer is left to be copied. */
export function buffers(v: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (v === null || typeof v !== 'object') return out;
  if (ArrayBuffer.isView(v)) { if (v.byteLength === v.buffer.byteLength) out.add(v.buffer as ArrayBuffer); return out; }
  for (const x of Array.isArray(v) ? v : Object.values(v)) buffers(x, out);
  return out;
}
