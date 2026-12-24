import * as THREE from 'three';

/**
 * Once the graphics card has a mesh's vertices, the station has no further use for its own copy, and the copies come to more than half a
 * gigabyte. Every large attribute that never changes gives its array up the moment it is uploaded. Bounds are worked out first (three does that
 * on first sight, from the array). Attributes that move on the CPU say so with `setUsage(THREE.DynamicDrawUsage)` and keep theirs.
 */
const WORTH = 32 * 1024;
let told = false;
const gone = (): THREE.TypedArray => {
  if (!told) { told = true; console.error('release: the array of an uploaded static attribute was read (mark it DynamicDrawUsage if it changes)', new Error().stack); }
  return new Float32Array(0);
};
function drop(this: THREE.BufferAttribute): void {
  Object.defineProperty(this, 'array', { configurable: true, get: gone, set(this: THREE.BufferAttribute, v: THREE.TypedArray) { Object.defineProperty(this, 'array', { configurable: true, writable: true, value: v }); } });
}

/** The array is gone: the graphics card has it. */
export const isReleased = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): boolean => Object.getOwnPropertyDescriptor(a, 'array')?.get === gone;

/** Everything below `root`, except below the objects in `keep`, gives its arrays up on its first upload. Call before it is first drawn. */
export function releaseOnUpload(root: THREE.Object3D, keep: ReadonlySet<THREE.Object3D> = new Set()): void {
  const seen = new Set<THREE.BufferGeometry>();
  const walk = (o: THREE.Object3D): void => {
    if (keep.has(o)) return;
    const m = o as THREE.Mesh, g = m.geometry;
    if (m.isMesh && g && !seen.has(g)) {
      seen.add(g);
      const all = [...Object.values(g.attributes), g.index].filter((a): a is THREE.BufferAttribute => !!a && (a as THREE.BufferAttribute).isBufferAttribute === true);
      const big = all.filter((a) => a.usage === THREE.StaticDrawUsage && !(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute && a.array.byteLength >= WORTH);
      if (big.length) {
        if (!g.boundingSphere) g.computeBoundingSphere();
        if (!g.boundingBox) g.computeBoundingBox();
        for (const a of big) a.onUploadCallback = drop;
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
}

/** A texture whose canvas or data is drawn again while the station runs keeps it. */
export function keepLive<T extends THREE.Texture>(t: T): T { t.userData.live = true; return t; }

/**
 * The same for pictures: once uploaded, painted canvases, decoded photographs and large data textures are let go (some 600 MB). A texture that
 * has not been uploaded yet, or shares its picture with one that has not, keeps it.
 */
export function releasePictures(renderer: THREE.WebGLRenderer, root: THREE.Object3D, keep: ReadonlySet<THREE.Object3D> = new Set()): void {
  const users = new Map<THREE.Texture['source'], Set<THREE.Texture>>(), kept = new Set<THREE.Texture['source']>();
  const note = (t: unknown, live: boolean): void => {
    const x = t as THREE.Texture | null;
    if (!x?.isTexture || (x as THREE.CubeTexture).isCubeTexture) return;
    if (live) kept.add(x.source);
    let s = users.get(x.source); if (!s) users.set(x.source, (s = new Set())); s.add(x);
  };
  const walk = (o: THREE.Object3D, live: boolean): void => {
    live ||= keep.has(o);
    const mat = (o as THREE.Mesh).material;
    for (const m of mat ? [mat].flat() : []) {
      for (const v of Object.values(m)) note(v, live);
      const own = (m as THREE.ShaderMaterial).uniforms, seen = (renderer.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> }).uniforms;
      for (const u of [own, seen]) if (u) for (const x of Object.values(u)) note(x?.value, live);
    }
    for (const c of o.children) walk(c, live);
  };
  walk(root, false);
  for (const [source, textures] of users) {
    const d = source.data as { width: number; height: number; data?: ArrayBufferView | null } | HTMLCanvasElement | HTMLImageElement | ImageBitmap | null;
    if (!d || kept.has(source) || [...textures].some((t) => t.userData.live === true || (renderer.properties.get(t) as { __version?: number }).__version !== t.version)) continue;
    const { width, height } = d;
    if (d instanceof HTMLCanvasElement) { source.data = { width, height }; d.width = d.height = 0; }
    else if (d instanceof HTMLImageElement) source.data = { width, height };
    else if (d instanceof ImageBitmap) { source.data = { width, height }; d.close(); }
    else if ('data' in d && d.data && d.data.byteLength > 256 * 1024) source.data = { data: null, width, height };
  }
}
