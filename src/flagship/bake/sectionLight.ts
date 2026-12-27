import * as THREE from 'three';
import { FLAGSHIP_SECTION_IDS } from '../../layout';
import { makeSectionLit, type SectionLightMode, type SectionUniforms } from '../../lighting/bakedLight';
import { geometryHash, type LightData } from './lightFile';
import { lightUrl } from './sectionData';

/**
 * Runtime side of the baked interior light: loads each section's file (bake/data/*.light) in a worker, nearest section
 * first, and gives every mesh of that section materials lit only by it. Sections without a file keep the live station
 * light. Until a file has arrived its section is lit evenly (never black, never the live light); the swap changes
 * textures and uniforms only, so it never compiles a shader.
 */

/** Exposure of the baked light against the scene; the one knob (debug: `?litexp=`). */
const EXPOSURE = 1.15;
/** Per-tint strength of the traced reflections on top of the materials' own envMapIntensity. */
const ENV_LEVEL = 1.0;

const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
const num = (k: string, d: number): number => {
  const v = Number(params.get(k));
  return Number.isFinite(v) && v > 0 ? v : d;
};
/** `?rawlight=1`: ignore the baked light (compare against the live station light). */
const RAW = params.get('rawlight') === '1';

function dataTexture(data: ArrayBufferView<ArrayBuffer>, w: number, h: number, format: THREE.PixelFormat, type: THREE.TextureDataType): THREE.DataTexture {
  const t = new THREE.DataTexture(data as unknown as Uint8Array<ArrayBuffer>, w, h, format, type);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}
function equirect(data: Uint16Array<ArrayBuffer>, w: number, h: number): THREE.DataTexture {
  const t = dataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

let blank: { map: THREE.DataTexture; dir: THREE.DataTexture; env: THREE.DataTexture } | null = null;
/** Neutral stand-ins until a file arrives (same formats and probe size, so nothing recompiles at the swap). */
function blanks(): NonNullable<typeof blank> {
  if (blank) return blank;
  const env = new Uint16Array(256 * 128 * 4);
  for (let i = 0; i < env.length; i += 4) env.set([14800, 14600, 14336, 15360], i); // ~ (0.9, 0.7, 0.5)
  blank = {
    map: dataTexture(new Uint32Array([0]), 1, 1, THREE.RGBFormat, THREE.UnsignedInt5999Type),
    dir: dataTexture(new Uint8Array([128, 255, 128, 0]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType),
    env: equirect(env, 256, 128),
  };
  return blank;
}

interface Section {
  id: string;
  i: number;
  url: string;
  uniforms: SectionUniforms;
  state: 'queued' | 'loading' | 'ready' | 'failed';
  data: LightData | null;
  env: THREE.DataTexture | null;
  materials: THREE.MeshStandardMaterial[];
  built: readonly THREE.Mesh[] | null;
  /** Live materials, to hand back if the file does not match the geometry. */
  raw: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
}

const MODES: Record<string, SectionLightMode> = { lightmap: 'lightmap', vertex: 'vertex', leaf: 'leaf' };
/** Meshes that keep their own look: glass has no diffuse worth lighting. */
const isGlass = (m: THREE.Mesh): boolean => (m.material as THREE.Material).transparent;

export class SectionLights {
  private readonly sections: (Section | null)[];
  private worker: Worker | null = null;
  private loading = 0;
  /** Stats for tests / the debug overlay. */
  readonly stats = { baked: 0, ready: 0, failed: [] as string[], textureMB: 0 };

  constructor() {
    if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __flagshipLight?: SectionLights }).__flagshipLight = this;
    this.sections = FLAGSHIP_SECTION_IDS.map((id, i): Section | null => {
      const url = RAW ? null : lightUrl(id);
      if (!url) return null;
      this.stats.baked++;
      const b = blanks();
      return {
        id, i, url, state: 'queued', data: null, env: null, materials: [], built: null, raw: new Map(),
        uniforms: {
          uLitMap: { value: b.map },
          uLitDir: { value: b.dir },
          uLitReady: { value: 0 },
          uLitFallback: { value: new THREE.Color().setRGB(3.2, 2.7, 2.1, THREE.LinearSRGBColorSpace) },
          uLitExposure: { value: num('litexp', EXPOSURE) },
          uLitMean: { value: 3 },
        },
      };
    });
  }

  /** Light section i's freshly built meshes (call before they are first rendered). */
  apply(i: number, meshes: readonly THREE.Mesh[]): void {
    const s = this.sections[i];
    if (!s || s.state === 'failed') return;
    s.built = meshes;
    const cache = new Map<string, THREE.MeshStandardMaterial>();
    const env = s.env ?? blanks().env;
    for (const m of meshes) {
      const src = m.material as THREE.MeshStandardMaterial;
      if (Array.isArray(m.material) || !src.isMeshStandardMaterial) continue;
      const mode = MODES[String(m.userData.bake)];
      if (!mode) continue;
      const glass = isGlass(m);
      const key = `${src.uuid}|${glass ? 'glass' : mode}`;
      let lit = cache.get(key);
      if (!lit) {
        lit = glass ? src.clone() : makeSectionLit(src, mode, s.uniforms, { translucency: m.userData.translucency as number | undefined });
        lit.name = `lit:${src.name}`;
        lit.envMap = env;
        lit.envMapIntensity = src.envMapIntensity * ENV_LEVEL * num('litexp', EXPOSURE);
        cache.set(key, lit);
        s.materials.push(lit);
      }
      s.raw.set(m, m.material);
      m.material = lit;
      m.receiveShadow = false;
    }
    if (s.data) this.fill(s);
  }

  /** Dev: fetch a section's file again after a re-bake (console: `__flagshipLight.reload('dining2')`). */
  reload(id: string): void {
    const s = this.sections.find((x) => x?.id === id);
    if (!s || s.state !== 'ready') return;
    this.stats.ready--;
    s.url = `${s.url.split('?')[0]}?t=${performance.now()}`;
    this.load(s);
  }

  /** Per frame: keeps two files in flight, nearest section to `near` first. */
  update(near: number): void {
    while (this.loading < 2) {
      let best: Section | null = null;
      for (const s of this.sections) if (s && s.state === 'queued' && (!best || Math.abs(s.i - near) < Math.abs(best.i - near))) best = s;
      if (!best) return;
      this.load(best);
    }
  }

  private load(s: Section): void {
    if (!this.worker) {
      this.worker = new Worker(new URL('./decodeWorker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; data?: LightData; error?: string }>): void => {
        this.loading--;
        const t = this.sections[e.data.id]!;
        if (!e.data.data) {
          this.fail(t, e.data.error ?? 'no data');
          return;
        }
        this.arrived(t, e.data.data);
      };
    }
    s.state = 'loading';
    this.loading++;
    this.worker.postMessage({ id: s.i, url: new URL(s.url, window.location.href).href });
  }

  private arrived(s: Section, d: LightData): void {
    s.state = 'ready';
    s.data = d;
    const { width: w, height: h, probe } = d.header;
    const map = dataTexture(d.map as Uint32Array<ArrayBuffer>, w, h, THREE.RGBFormat, THREE.UnsignedInt5999Type);
    const dir = dataTexture(d.dir as Uint8Array<ArrayBuffer>, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    for (const t of [map, dir]) {
      t.name = `flagshipLight:${s.id}`;
      // the GPU copy is the only one needed
      t.onUpdate = () => {
        (t.image as { data: unknown }).data = null;
        t.onUpdate = null;
      };
    }
    this.stats.textureMB += (w * h * 8) / 1048576;
    s.uniforms.uLitMap.value = map;
    s.uniforms.uLitDir.value = dir;
    s.uniforms.uLitMean.value = Math.max(0.2, probe.mean) * s.uniforms.uLitExposure.value;
    s.env = equirect(d.probe as Uint16Array<ArrayBuffer>, probe.width, probe.height);
    this.stats.ready++;
    if (s.built) this.fill(s);
  }

  /** Attach the per-vertex data, once both the file and the geometry are there. */
  private fill(s: Section): void {
    const d = s.data!;
    const meshes = s.built!.filter((m) => MODES[String(m.userData.bake)] && !isGlass(m) && s.raw.has(m));
    const count = (m: THREE.Mesh): number => ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : m.geometry.getAttribute('position').count);
    let ok = meshes.length === d.header.meshes.length && meshes.every((m, k) => m.name === d.header.meshes[k]!.name && count(m) === d.header.meshes[k]!.n);
    if (ok && import.meta.env.DEV) ok = geometryHash(meshes.map(hashInput)) === d.header.hash;
    if (!ok) {
      this.fail(s, 'baked for other geometry: run `npm run bake-flagship -- ' + s.id + '`');
      return;
    }
    meshes.forEach((m, k) => {
      const g = m.geometry;
      if (d.uv[k]) g.setAttribute('uvLit', new THREE.BufferAttribute(d.uv[k]!, 2, true));
      else {
        const A = (m as THREE.InstancedMesh).isInstancedMesh ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
        g.setAttribute('litIrr', new A(d.irr[k]!, 4, true));
        g.setAttribute('litDir', new A(d.vdir[k]!, 4, true));
      }
    });
    for (const m of s.materials) m.envMap = s.env;
    s.uniforms.uLitReady.value = 1;
    s.data = null;
  }

  private fail(s: Section, why: string): void {
    s.state = 'failed';
    this.stats.failed.push(s.id);
    console.warn(`flagship light ${s.id}: ${why}`);
    for (const [m, mat] of s.raw) {
      m.material = mat;
      m.receiveShadow = !(mat as THREE.Material).transparent;
    }
    s.raw.clear();
  }
}

const IDENTITY = new THREE.Matrix4();
/** What the geometry hash sees of a mesh. */
export function hashInput(m: THREE.Mesh): { name: string; bake: string; position: ArrayLike<number>; matrix?: ArrayLike<number> } {
  const inst = m as THREE.InstancedMesh;
  if (m.matrixAutoUpdate) m.updateMatrix();
  const own = m.matrix.equals(IDENTITY) ? [] : m.matrix.elements;
  const each = inst.isInstancedMesh ? inst.instanceMatrix.array.subarray(0, inst.count * 16) : [];
  return { name: m.name, bake: String(m.userData.bake), position: m.geometry.getAttribute('position').array, ...(own.length || each.length ? { matrix: [...own, ...each] } : {}) };
}
