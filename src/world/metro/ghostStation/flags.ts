import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GHOST_STATION as G } from '../../../layoutMetro';
import { PropBag, SURF, T, pipe, rod, turn } from './bag';
import { BUNTING, FLAG_RATIO, drawArmy, drawUnitedStates, finishCloth } from './flagArt';
import { EAST_X } from './plan';

/**
 * Two flags on wooden poles along the bare tiles beside the canteen table: the forty-eight stars, and the Army's seal. No canvas in the
 * geometry half: it also runs in the worker. (Over the warden's desk the vault springs too low, and a gas bracket burns there.)
 */
const HOIST = 0.92, POLE_Y = G.y + 2.4;
/** Atlas of the two flags, side by side. */
const SHEET = { w: 2048, h: 640 } as const;
const HUNG = [
  { z: 127.02, w: HOIST * FLAG_RATIO.us, u: [0, (640 * FLAG_RATIO.us) / SHEET.w], seed: 1.3 },
  { z: 128.98, w: HOIST * FLAG_RATIO.army, u: [(640 * FLAG_RATIO.us + 8) / SHEET.w, (640 * FLAG_RATIO.us + 8 + 640 * FLAG_RATIO.army) / SHEET.w], seed: 4.1 },
] as const;

export interface ClothOptions { w: number; h: number; /** Points along the top edge where it is tied. */ ties: number; /** Depth of the folds at the hem (m). */ depth: number; /** Drop of the top edge between ties (m). */ sag: number; seed: number }
/**
 * Cloth hung by its top edge, facing +z, top centre at the origin: it sags between its ties, gathers into folds that deepen and wander
 * toward the hem, and its free corners swing a little. uv 0..1 over the flag.
 */
export function hungCloth(o: ClothOptions): THREE.BufferGeometry {
  const nx = Math.round(o.w * 52), ny = Math.round(o.h * 26), g = new THREE.PlaneGeometry(o.w, o.h, nx, ny), p = g.getAttribute('position'), uv = g.getAttribute('uv'), s = o.seed;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), t = 1 - uv.getY(i), tie = Math.sin(Math.PI * u * (o.ties - 1)) ** 2, x = (u - 0.5) * o.w;
    const wander = 0.5 * Math.sin(2.1 * t + s) + 0.35 * t * Math.sin(5 * u + s * 2), n = o.w * 2.6;
    const fold = 0.62 * Math.sin(2 * Math.PI * (n * u) + wander + s) + 0.28 * Math.sin(2 * Math.PI * (n * 1.83 * u) - 1.6 * wander + s * 3) + 0.1 * Math.sin(2 * Math.PI * n * 3.1 * u + s * 5 + 3 * t);
    const free = (Math.abs(u - 0.5) * 2) ** 6 * t * t, grow = 0.16 + 0.84 * t ** 0.8;
    p.setXYZ(i, x * (1 - 0.022 * t) + 0.35 * o.depth * grow * Math.cos(2 * Math.PI * n * u + wander + s), -t * o.h * (1 - 0.006 * Math.sin(7 * u + s)) - o.sag * tie * (1 - t) ** 1.5 + 0.012 * free, o.depth * (1 + grow * fold) + 0.02 * free * Math.sin(s * 9 + 3 * u));
  }
  g.computeVertexNormals();
  return g;
}

const onWall = (z: number): THREE.Matrix4 => T(EAST_X - 0.02, POLE_Y, z, -Math.PI / 2);
/** The cloth itself (material 'flags'). */
export function flagCloth(): THREE.BufferGeometry {
  return mergeGeometries(HUNG.map((f) => {
    const g = hungCloth({ w: f.w, h: HOIST, ties: f.w > 1.4 ? 7 : 5, depth: 0.044, sag: 0.012, seed: f.seed }), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, f.u[0] + (f.u[1] - f.u[0]) * uv.getX(i));
    return g.applyMatrix4(onWall(f.z).multiply(T(0, -0.028, 0)));
  }))!;
}
/** Varnished poles with turned brass finials, hung on cords from two hooks; the heading is laced on with string. */
export function flagPoles(b: PropBag): void {
  for (const f of HUNG) {
    const m = onWall(f.z), half = f.w / 2 + 0.09, at = (x: number, y: number, z: number, ...r: number[]): THREE.Matrix4 => m.clone().multiply(T(x, y, z, r[0] ?? 0, r[1] ?? 0, r[2] ?? 0)), d = 0.034;
    b.add(rod(0.0135, half * 2, 14).rotateZ(Math.PI / 2), SURF.varnish, at(0, 0, d));
    for (const s of [-1, 1]) {
      b.add(turn([[0.0135, 0], [0.019, 0.003], [0.019, 0.012], [0.011, 0.018], [0.013, 0.024], [0.025, 0.042], [0.0265, 0.056], [0.02, 0.076], [0.008, 0.1], [0, 0.112]], 20).rotateZ((-s * Math.PI) / 2), SURF.brass, at(s * half, 0, d));
      b.add(pipe([[0, 0.052, 0], [0, 0.012, 0.012], [0, -0.012, 0.03], [0, -0.006, 0.05], [0, 0.012, 0.052]], 0.0045, 6), SURF.brass, at(s * half * 0.72, 0, 0));
      b.add(turn([[0, 0], [0.017, 0], [0.013, 0.006], [0, 0.008]], 14).rotateX(Math.PI / 2), SURF.brass, at(s * half * 0.72, 0.045, 0));
    }
    const ties = f.w > 1.4 ? 7 : 5;
    for (let i = 0; i < ties; i++) b.add(new THREE.TorusGeometry(0.0185, 0.0024, 5, 14).rotateY(Math.PI / 2), SURF.string, at((i / (ties - 1) - 0.5) * (f.w - 0.03), -0.004, d));
  }
}

/** The two flags drawn side by side, one step each (to spread over frames). Upload it after the last. */
export function flagSheet(renderer: THREE.WebGLRenderer): { texture: THREE.CanvasTexture; steps: Array<() => void> } {
  const c = document.createElement('canvas');
  c.width = SHEET.w; c.height = SHEET.h;
  const g = c.getContext('2d')!;
  const draw = [(w: number, h: number) => drawUnitedStates(g, w, h, 48, BUNTING), (w: number, h: number) => drawArmy(g, w, h)] as const;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return {
    texture,
    steps: HUNG.map((f, i) => (): void => { const x = f.u[0] * SHEET.w, w = (f.u[1] - f.u[0]) * SHEET.w; g.save(); g.beginPath(); g.rect(x, 0, w, SHEET.h); g.clip(); g.translate(x, 0); draw[i]!(w, SHEET.h); finishCloth(g, w, SHEET.h, 0.8, 31 + i); g.restore(); }),
  };
}
