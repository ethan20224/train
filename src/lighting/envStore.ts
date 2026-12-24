import * as THREE from 'three';
import { hallVersion } from '../core/hallVersion';

/**
 * The station's reflection captures and light probes of an earlier visit (some seventy renders of the whole scene). They depend only on the
 * source, the hall and the graphics card, which key them (core/farm/store.ts), and are kept as the exact half floats the card produced. Only an
 * ordinary visit reads or writes them: any look-dev or still parameter in the address captures afresh.
 */
export type EnvName = 'hall' | 'scene' | 'lounge' | 'flagship' | 'deep' | 'void' | 'threshold';
type Sh = number[];
interface Flat { w: number; h: number; px: Uint16Array<ArrayBuffer> }
interface Kept { envs: Partial<Record<EnvName, Flat>>; cube: Flat[] | null; sh: Record<string, Sh>; numbers: Record<string, number> }

const ORDINARY = new Set(['hall', 'q', 'rung', 'debug', 'timescale', 'autostart']);
const ordinary = typeof location !== 'undefined' && [...new URLSearchParams(location.search).keys()].every((k) => ORDINARY.has(k));

/** Where they are kept: set by the page (core/startup.ts), so that the farm's workers, which know this module too, never reach for a worker of their own. */
export interface EnvShelf { recall(entry: string): Promise<unknown>; keep(entry: string, value: unknown): Promise<void> }
let shelf: EnvShelf | null = null;
export function setEnvShelf(s: EnvShelf): void { shelf = s; }

let kept: Kept | null = null, name = '';
/** What this visit has captured, until it is written down. */
const fresh: { envs: Map<EnvName, THREE.WebGLRenderTarget>; cube: THREE.WebGLCubeRenderTarget | null; sh: Record<string, Sh>; numbers: Record<string, number> } = { envs: new Map(), cube: null, sh: {}, numbers: {} };

let opened: Promise<void> | null = null;
/** Starts reading them, or waits for that. */
export const openEnvs = (renderer: THREE.WebGLRenderer): Promise<void> => (opened ??= open(renderer));
async function open(renderer: THREE.WebGLRenderer): Promise<void> {
  if (!ordinary || !shelf) return;
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  name = `env/${hallVersion}/${info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'gpu'}`;
  kept = ((await shelf.recall(name)) as Kept | undefined) ?? null;
}
/** Every capture is there (they are only ever kept together). */
export const envsKept = (): boolean => kept !== null;

const textures = new Map<EnvName, THREE.Texture>();
/** A kept capture, as the filtered environment it was. */
export function keptEnv(n: EnvName): THREE.Texture | null {
  const f = kept?.envs[n];
  if (!f) return null;
  let t = textures.get(n);
  if (!t) {
    const d = new THREE.DataTexture(f.px, f.w, f.h, THREE.RGBAFormat, THREE.HalfFloatType, THREE.CubeUVReflectionMapping as unknown as THREE.Mapping, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter);
    d.name = `${n}Env`;
    d.unpackAlignment = 8;
    d.needsUpdate = true;
    d.onUpdate = () => { (d.image as { data: unknown }).data = null; }; // the card has it now
    textures.set(n, (t = d));
  }
  return t;
}
export function keptCube(): THREE.CubeTexture | null {
  if (!kept?.cube) return null;
  const c = new THREE.CubeTexture(kept.cube.map((f) => { const d = new THREE.DataTexture(f.px, f.w, f.h, THREE.RGBAFormat, THREE.HalfFloatType); d.needsUpdate = true; return d; }) as unknown as HTMLImageElement[]);
  c.format = THREE.RGBAFormat; c.type = THREE.HalfFloatType; c.colorSpace = THREE.NoColorSpace;
  c.generateMipmaps = true; c.minFilter = THREE.LinearMipmapLinearFilter; c.magFilter = THREE.LinearFilter;
  c.needsUpdate = true;
  return c;
}
export const keptSh = (n: string): THREE.SphericalHarmonics3 | null => { const a = kept?.sh[n]; return a ? new THREE.SphericalHarmonics3().fromArray(a) : null; };
export const keptNumber = (n: string): number | null => kept?.numbers[n] ?? null;

export function noteEnv(n: EnvName, rt: THREE.WebGLRenderTarget): void { if (ordinary) fresh.envs.set(n, rt); }
export function noteCube(rt: THREE.WebGLCubeRenderTarget): void { if (ordinary) fresh.cube = rt; }
export function noteSh(n: string, sh: THREE.SphericalHarmonics3): void { fresh.sh[n] = sh.toArray(); }
export function noteNumber(n: string, v: number): void { fresh.numbers[n] = v; }

/** Reads this visit's captures back from the card, one at a time and without ever waiting for it, and writes them down for the next visit. */
export async function keepEnvs(renderer: THREE.WebGLRenderer): Promise<void> {
  if (!ordinary || !shelf || kept || fresh.envs.size === 0) return;
  const read = async (rt: THREE.WebGLRenderTarget, face?: number): Promise<Flat> => {
    const px = new Uint16Array(rt.width * rt.height * 4);
    await renderer.readRenderTargetPixelsAsync(rt, 0, 0, rt.width, rt.height, px, face);
    return { w: rt.width, h: rt.height, px };
  };
  const out: Kept = { envs: {}, cube: null, sh: fresh.sh, numbers: fresh.numbers };
  for (const [n, rt] of fresh.envs) out.envs[n] = await read(rt);
  if (fresh.cube) { out.cube = []; for (let f = 0; f < 6; f++) out.cube.push(await read(fresh.cube, f)); }
  fresh.envs.clear(); fresh.cube = null;
  await shelf.keep(name, out);
}
