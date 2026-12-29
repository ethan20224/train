import * as THREE from 'three';
import type { BuildContext } from '../../../core/types';
import { CROSS_PLATFORM, ISLANDS } from '../../../layout';
import { box, finish, mesh } from '../common';
import { GRAND_THRESHOLD } from './grandData';

/**
 * Restored Grandeur upstairs platform floor identities (zero z-fighting, zero hallEnv ray-box projection):
 * - Cross-Platform Threshold (z 102..108): cream marble + dark-verde geometric runner with brass borders
 * - FW ("The Sun Promenade"): warm cream travertine with verde & brass geometric inlays
 * - FE ("The Porter & Arrival Gallery"): honed charcoal-slate & pale-stone bands with brass guide lines
 * - Island A (Platforms 1 & 2): warm golden honey-limestone coursed paving with cream coping & brass trim
 * - Island C (Platforms 3 & 4): deeper heritage slate-grey paving with warm ashlar curbs & brass trim
 *
 * All slabs occupy y in [-0.1, 0.0] (matching classic top plane so nav, carpets, and edgeLight at y=0.012 align).
 * Brass/verde trim strips occupy non-overlapping X/Z sub-rectangles or sit at y=0.002..0.005 with polygonOffset.
 */

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('grandPlatforms/floors: 2d canvas unavailable');
  return [c, g];
}

function toTex(c: HTMLCanvasElement, srgb: boolean, aniso: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

interface StoneTexSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Tileable coursed stone / travertine / slate texture pair with subtle mineral grain,
 * gentle block-to-block tone/roughness shift, and low-contrast mortar joints (avoids bathroom-tile read).
 */
function coursedStoneSet(opts: {
  seed: number;
  aniso: number;
  rows: number;
  cols: number;
  baseRGB: readonly [number, number, number];
  altRGB: readonly [number, number, number];
  jointRGB: readonly [number, number, number];
  jointPx: number;
  jointContrast: number;
  veinStrength: number;
  roughMin: number;
  roughMax: number;
  size?: number;
}): StoneTexSet {
  const S = opts.size ?? 1024;
  const [cc, gc] = makeCanvas(S, S);
  const [cr, gr] = makeCanvas(S, S);
  const rand = rng(opts.seed);

  gc.fillStyle = `rgb(${opts.baseRGB[0]},${opts.baseRGB[1]},${opts.baseRGB[2]})`;
  gc.fillRect(0, 0, S, S);
  gr.fillStyle = `rgb(${Math.round(((opts.roughMin + opts.roughMax) / 2) * 255)},${Math.round(((opts.roughMin + opts.roughMax) / 2) * 255)},${Math.round(((opts.roughMin + opts.roughMax) / 2) * 255)})`;
  gr.fillRect(0, 0, S, S);

  const rh = S / opts.rows;
  const bw = S / opts.cols;

  for (let r = 0; r < opts.rows; r++) {
    const off = r % 2 === 0 ? 0 : bw * 0.5;
    for (let k = -1; k <= opts.cols; k++) {
      const x = k * bw + off;
      const y = r * rh;
      const t = rand();
      const tone = 0.94 + rand() * 0.12;
      const cr0 = Math.round((opts.baseRGB[0] + (opts.altRGB[0] - opts.baseRGB[0]) * t) * tone);
      const cg0 = Math.round((opts.baseRGB[1] + (opts.altRGB[1] - opts.baseRGB[1]) * t) * tone);
      const cb0 = Math.round((opts.baseRGB[2] + (opts.altRGB[2] - opts.baseRGB[2]) * t) * tone);

      gc.fillStyle = `rgb(${Math.min(255, cr0)},${Math.min(255, cg0)},${Math.min(255, cb0)})`;
      gc.fillRect(x, y, bw, rh);

      const rv = Math.round((opts.roughMin + rand() * (opts.roughMax - opts.roughMin)) * 255);
      gr.fillStyle = `rgb(${rv},${rv},${rv})`;
      gr.fillRect(x, y, bw, rh);

      // Subtle mineral bedding / veining inside each slab
      gc.save();
      gc.beginPath();
      gc.rect(x, y, bw, rh);
      gc.clip();
      for (let v = 0; v < 5; v++) {
        const vy = y + rand() * rh;
        const alpha = opts.veinStrength * (0.4 + rand() * 0.6);
        gc.strokeStyle = rand() > 0.45 ? `rgba(255,248,232,${alpha.toFixed(3)})` : `rgba(42,38,34,${(alpha * 0.75).toFixed(3)})`;
        gc.lineWidth = 1.5 + rand() * 5.0;
        gc.beginPath();
        gc.moveTo(x - 10, vy);
        gc.bezierCurveTo(
          x + bw * 0.3,
          vy + (rand() - 0.5) * rh * 0.35,
          x + bw * 0.7,
          vy + (rand() - 0.5) * rh * 0.35,
          x + bw + 10,
          vy + (rand() - 0.5) * rh * 0.25,
        );
        gc.stroke();
      }
      gc.restore();

      // Low-contrast subtle mortar joints (fades naturally with mipmaps)
      gc.strokeStyle = `rgba(${opts.jointRGB[0]},${opts.jointRGB[1]},${opts.jointRGB[2]},${opts.jointContrast.toFixed(3)})`;
      gc.lineWidth = opts.jointPx;
      gc.strokeRect(x + 0.5, y + 0.5, bw - 1, rh - 1);
    }
  }

  // Fine mineral grain & macro weathering break-up across the full tile so large stretches never repeat flatly
  const img = gc.getImageData(0, 0, S, S);
  const d = img.data;
  const rimg = gr.getImageData(0, 0, S, S);
  const rd = rimg.data;
  for (let py = 0; py < S; py++) {
    const sy = Math.sin((py / S) * Math.PI * 2);
    const cy = Math.cos((py / S) * Math.PI * 2);
    for (let px = 0; px < S; px++) {
      const sx = Math.sin((px / S) * Math.PI * 2);
      const cx = Math.cos((px / S) * Math.PI * 2);
      const macro = 1 + (sx * cy * 0.032 + cx * sy * 0.025);
      const micro = (rand() - 0.5) * 9;
      const i = (py * S + px) * 4;
      d[i] = Math.max(0, Math.min(255, d[i]! * macro + micro));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1]! * macro + micro * 0.96));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2]! * macro + micro * 0.9));
      const dr = (rand() - 0.5) * 14 + sx * cy * 12;
      const nv = Math.max(0, Math.min(255, rd[i]! + dr));
      rd[i] = rd[i + 1] = rd[i + 2] = nv;
    }
  }
  gc.putImageData(img, 0, 0);
  gr.putImageData(rimg, 0, 0);

  return { map: toTex(cc, true, opts.aniso), roughnessMap: toTex(cr, false, opts.aniso) };
}

/** Add anti-tiling macro modulation (two incommensurate noise frequencies) so 400 m runs read naturally. */
function applyMacroBreakup(mat: THREE.MeshStandardMaterial, tintAmp = 0.08, roughAmp = 0.14): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `float gpHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gpNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gpHash(i), gpHash(i + vec2(1.0, 0.0)), f.x), mix(gpHash(i + vec2(0.0, 1.0)), gpHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    float n1 = gpNoise(vMapUv * 0.23 + vec2(1.7, 4.3));
    float n2 = gpNoise(vMapUv * 0.71 + vec2(8.1, 2.5));
    float k = ((n1 * 0.65 + n2 * 0.35) - 0.5) * ${tintAmp.toFixed(3)};
    diffuseColor.rgb *= vec3(1.0 + k, 1.0 + k * 0.92, 1.0 + k * 0.8);
  }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor * (1.0 + (gpNoise(vMapUv * 0.63 + vec2(3.3, 9.1)) - 0.5) * ${roughAmp.toFixed(3)}), 0.14, 0.95);`,
      );
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|gpBreakup${tintAmp}`;
}

function worldBox(ctx: BuildContext, gs: THREE.BufferGeometry[], tile: number): THREE.BufferGeometry {
  // Reuse shed's finish helper for non-indexed merge, then override world UV tile size directly.
  const merged = finish(ctx, gs, 'platformStone');
  const out = ctx.materials.applyWorldUVs(merged, tile);
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/** Add a flat inlay slab sitting cleanly above y = 0 with polygonOffset to avoid z-fighting. */
const inlayBox = (x0: number, x1: number, z0: number, z1: number, h = 0.004): THREE.BufferGeometry =>
  box(x0, x1, -0.02, h, z0, z1);

export interface GrandFloorMeshes {
  group: THREE.Group;
}

/**
 * Builds the 4 distinct platform surfaces + Cross-Platform Threshold for Restored Grandeur.
 * Returns a group ready to be added inside `shedPlatforms`.
 */
export function buildGrandFloors(ctx: BuildContext, shedXMin: number, shedXMax: number): THREE.Group {
  const root = new THREE.Group();
  root.name = 'grandPlatformFloors';
  const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());

  // --------------------------------------------------------------------------- Procedural PBR materials
  const travertineSet = coursedStoneSet({
    seed: 101,
    aniso,
    rows: 4,
    cols: 2,
    baseRGB: [228, 212, 182],
    altRGB: [212, 194, 162],
    jointRGB: [152, 134, 106],
    jointPx: 2.5,
    jointContrast: 0.24,
    veinStrength: 0.08,
    roughMin: 0.42,
    roughMax: 0.58,
  });
  const travertineMat = new THREE.MeshStandardMaterial({
    name: 'grandTravertine',
    map: travertineSet.map,
    roughnessMap: travertineSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.72,
  });
  applyMacroBreakup(travertineMat, 0.09, 0.18);

  const honeySet = coursedStoneSet({
    seed: 202,
    aniso,
    rows: 6,
    cols: 3,
    baseRGB: [214, 186, 136],
    altRGB: [198, 168, 118],
    jointRGB: [130, 108, 76],
    jointPx: 2.8,
    jointContrast: 0.28,
    veinStrength: 0.06,
    roughMin: 0.56,
    roughMax: 0.74,
  });
  const honeyMat = new THREE.MeshStandardMaterial({
    name: 'grandHoneyLimestone',
    map: honeySet.map,
    roughnessMap: honeySet.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.65,
  });
  applyMacroBreakup(honeyMat, 0.10, 0.16);

  const slateDarkSet = coursedStoneSet({
    seed: 303,
    aniso,
    rows: 4,
    cols: 2,
    baseRGB: [72, 78, 84],
    altRGB: [88, 94, 98],
    jointRGB: [38, 42, 46],
    jointPx: 2.4,
    jointContrast: 0.26,
    veinStrength: 0.09,
    roughMin: 0.34,
    roughMax: 0.52,
  });
  const feSlateMat = new THREE.MeshStandardMaterial({
    name: 'grandCharcoalSlate',
    map: slateDarkSet.map,
    roughnessMap: slateDarkSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.85,
  });
  applyMacroBreakup(feSlateMat, 0.12, 0.20);

  const slateGreySet = coursedStoneSet({
    seed: 404,
    aniso,
    rows: 6,
    cols: 3,
    baseRGB: [98, 105, 112],
    altRGB: [118, 124, 128],
    jointRGB: [54, 58, 62],
    jointPx: 2.5,
    jointContrast: 0.26,
    veinStrength: 0.06,
    roughMin: 0.52,
    roughMax: 0.68,
  });
  const cSlateMat = new THREE.MeshStandardMaterial({
    name: 'grandHeritageSlate',
    map: slateGreySet.map,
    roughnessMap: slateGreySet.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.72,
  });
  applyMacroBreakup(cSlateMat, 0.11, 0.18);

  const verdeSet = coursedStoneSet({
    seed: 505,
    aniso,
    rows: 2,
    cols: 2,
    baseRGB: [24, 46, 36],
    altRGB: [36, 62, 48],
    jointRGB: [12, 22, 18],
    jointPx: 1.5,
    jointContrast: 0.15,
    veinStrength: 0.16,
    roughMin: 0.16,
    roughMax: 0.28,
    size: 512,
  });
  const verdeMat = new THREE.MeshStandardMaterial({
    name: 'grandFloorVerde',
    map: verdeSet.map,
    roughnessMap: verdeSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 1.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const copingCreamMat = new THREE.MeshStandardMaterial({
    name: 'grandCopingCream',
    map: travertineSet.map,
    roughness: 0.54,
    metalness: 0.0,
    color: new THREE.Color(0xf4ead6),
    envMapIntensity: 0.68,
  });

  const copingWarmAshlarMat = new THREE.MeshStandardMaterial({
    name: 'grandCopingAshlar',
    map: honeySet.map,
    roughness: 0.62,
    metalness: 0.0,
    color: new THREE.Color(0xdcc8a4),
    envMapIntensity: 0.62,
  });

  const brassInlayMat = new THREE.MeshStandardMaterial({
    name: 'grandBrassInlay',
    color: new THREE.Color(0xcfa34e),
    metalness: 0.94,
    roughness: 0.30,
    envMapIntensity: 1.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const paleBandMat = new THREE.MeshStandardMaterial({
    name: 'grandPaleBand',
    map: travertineSet.map,
    roughness: 0.48,
    metalness: 0.0,
    color: new THREE.Color(0xe6dfd2),
    envMapIntensity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Geometry bags
  const travertineG: THREE.BufferGeometry[] = [];
  const honeyG: THREE.BufferGeometry[] = [];
  const feSlateG: THREE.BufferGeometry[] = [];
  const cSlateG: THREE.BufferGeometry[] = [];
  const verdeG: THREE.BufferGeometry[] = [];
  const copingCreamG: THREE.BufferGeometry[] = [];
  const copingAshlarG: THREE.BufferGeometry[] = [];
  const brassG: THREE.BufferGeometry[] = [];
  const paleBandG: THREE.BufferGeometry[] = [];

  const COPING = 0.56;
  const edgeZ = CROSS_PLATFORM.zMax; // 108

  // --------------------------------------------------------------------------- 1. Cross-Platform Threshold (z 102..108)
  travertineG.push(box(shedXMin, shedXMax, -0.1, 0, GRAND_THRESHOLD.zMin, edgeZ));
  // Coping along the north edge gaps facing buffer stops
  let cursor = shedXMin;
  for (const isl of ISLANDS) {
    copingCreamG.push(box(cursor, isl.xMin, -0.25, 0.001, edgeZ - COPING, edgeZ + 0.04));
    brassG.push(inlayBox(cursor, isl.xMin, edgeZ - COPING - 0.08, edgeZ - COPING - 0.02, 0.004));
    cursor = isl.xMax;
  }
  copingCreamG.push(box(cursor, shedXMax, -0.25, 0.001, edgeZ - COPING, edgeZ + 0.04));
  brassG.push(inlayBox(cursor, shedXMax, edgeZ - COPING - 0.08, edgeZ - COPING - 0.02, 0.004));

  // Transverse dark-verde runner spanning across the three Grand Hall arches with double brass border strips
  verdeG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 102.6, 103.05, 0.003));
  verdeG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 106.5, 106.95, 0.003));
  brassG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 102.50, 102.56, 0.0045));
  brassG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 103.09, 103.15, 0.0045));
  brassG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 106.40, 106.46, 0.0045));
  brassG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 106.99, 107.05, 0.0045));
  // Longitudinal verde threshold medallions bridging each arch centre into the train shed
  for (const ax of GRAND_THRESHOLD.archCentersX) {
    verdeG.push(inlayBox(ax - 3.6, ax + 3.6, 103.35, 106.2, 0.0025));
    brassG.push(inlayBox(ax - 3.68, ax - 3.60, 103.3, 106.25, 0.0045));
    brassG.push(inlayBox(ax + 3.60, ax + 3.68, 103.3, 106.25, 0.0045));
    // Central inset diamond band (avoid cross-platform kiosk x 7.5..12.5; arches are -20, 0, +20 so clean!)
    paleBandG.push(inlayBox(ax - 2.2, ax + 2.2, 103.95, 105.6, 0.0038));
    brassG.push(inlayBox(ax - 2.26, ax + 2.26, 103.90, 103.95, 0.0048));
    brassG.push(inlayBox(ax - 2.26, ax + 2.26, 105.60, 105.65, 0.0048));
  }

  // --------------------------------------------------------------------------- 2. Four Distinct Island Treatments
  for (const isl of ISLANDS) {
    const { id, xMin, xMax, zMin, zMax } = isl;
    if (id === 'A') {
      // Sunlit Continental Express: golden honey-limestone paving + cream coping + brass edge inlays
      honeyG.push(box(xMin + COPING, xMax - COPING, -0.1, 0, zMin, zMax - COPING));
      copingCreamG.push(box(xMin - 0.04, xMin + COPING, -0.25, 0.001, zMin, zMax + 0.04));
      copingCreamG.push(box(xMax - COPING, xMax + 0.04, -0.25, 0.001, zMin, zMax + 0.04));
      copingCreamG.push(box(xMin - 0.04, xMax + 0.04, -0.25, 0.001, zMax - COPING, zMax + 0.04));
      // Recessed brass safety/border inlays inside coping (clear of edgeLight at +-24.3, +-15.7)
      brassG.push(inlayBox(xMin + COPING + 0.02, xMin + COPING + 0.09, zMin, zMax - COPING, 0.004));
      brassG.push(inlayBox(xMax - COPING - 0.09, xMax - COPING - 0.02, zMin, zMax - COPING, 0.004));
      brassG.push(inlayBox(xMin + COPING, xMax - COPING, zMax - COPING - 0.09, zMax - COPING - 0.02, 0.004));
      // Subtle centre runner brass hairline framing the pavilion aisle and planter walk
      brassG.push(inlayBox(isl.centerX - 1.55, isl.centerX - 1.49, zMin + 1.0, zMax - 1.5, 0.0038));
      brassG.push(inlayBox(isl.centerX + 1.49, isl.centerX + 1.55, zMin + 1.0, zMax - 1.5, 0.0038));
      for (let z = zMin + 18; z < zMax - 10; z += 24) {
        brassG.push(inlayBox(xMin + COPING + 0.15, xMax - COPING - 0.15, z - 0.03, z + 0.03, 0.0038));
      }
    } else if (id === 'C') {
      // Overnight Sleeper & Mail: deeper heritage slate-grey paving + warm ashlar curbs + brass edge inlays
      cSlateG.push(box(xMin + COPING, xMax - COPING, -0.1, 0, zMin, zMax - COPING));
      copingAshlarG.push(box(xMin - 0.04, xMin + COPING, -0.25, 0.001, zMin, zMax + 0.04));
      copingAshlarG.push(box(xMax - COPING, xMax + 0.04, -0.25, 0.001, zMin, zMax + 0.04));
      copingAshlarG.push(box(xMin - 0.04, xMax + 0.04, -0.25, 0.001, zMax - COPING, zMax + 0.04));
      brassG.push(inlayBox(xMin + COPING + 0.02, xMin + COPING + 0.09, zMin, zMax - COPING, 0.004));
      brassG.push(inlayBox(xMax - COPING - 0.09, xMax - COPING - 0.02, zMin, zMax - COPING, 0.004));
      brassG.push(inlayBox(xMin + COPING, xMax - COPING, zMax - COPING - 0.09, zMax - COPING - 0.02, 0.004));
      // Warm ashlar cross-bands every 24 m giving C a disciplined heritage railway rhythm
      for (let z = zMin + 16; z < zMax - 10; z += 24) {
        copingAshlarG.push(inlayBox(xMin + COPING + 0.12, xMax - COPING - 0.12, z - 0.22, z + 0.22, 0.0032));
        brassG.push(inlayBox(xMin + COPING + 0.12, xMax - COPING - 0.12, z - 0.26, z - 0.22, 0.0042));
        brassG.push(inlayBox(xMin + COPING + 0.12, xMax - COPING - 0.12, z + 0.22, z + 0.26, 0.0042));
      }
    } else if (id === 'FW') {
      // Flagship West ("The Sun Promenade"): bright cream travertine + dark-verde & brass geometric border inlays
      // Keep edgeLight channel at x = -3.80 (+-0.25 -> -4.05..-3.55) flush & unobstructed!
      travertineG.push(box(xMin + 0.5, xMax - 0.44, -0.1, 0, zMin, zMax - 0.5));
      copingCreamG.push(box(xMin - 0.04, xMin + 0.5, -0.25, 0.001, zMin, zMax + 0.04));
      copingCreamG.push(box(xMax - 0.44, xMax + 0.04, -0.25, 0.001, zMin, zMax + 0.04));
      copingCreamG.push(box(xMin - 0.04, xMax + 0.04, -0.25, 0.001, zMax - 0.5, zMax + 0.04));
      // Fine brass coping edge inlay on both long sides (outside edgeLight channel)
      brassG.push(inlayBox(xMin + 0.50, xMin + 0.55, zMin, zMax - 0.5, 0.0045));
      brassG.push(inlayBox(xMax - 0.49, xMax - 0.44, zMin, zMax - 0.5, 0.0045));
      // Beaux-Arts dark-verde promenade borders framing the sunlit travertine field
      verdeG.push(inlayBox(-9.18, -8.92, zMin + 0.5, zMax - 19.0, 0.003));
      verdeG.push(inlayBox(-4.52, -4.26, zMin + 0.5, zMax - 19.0, 0.003));
      brassG.push(inlayBox(-8.92, -8.87, zMin + 0.5, zMax - 19.0, 0.0045));
      brassG.push(inlayBox(-4.57, -4.52, zMin + 0.5, zMax - 19.0, 0.0045));
      // Transverse bay bars every 14.3 m (half Flagship section pitch = 28.6 / 2)
      for (let z = 111 + 14.3; z < 525.0; z += 14.3) {
        verdeG.push(inlayBox(-8.92, -4.52, z - 0.14, z + 0.14, 0.0028));
        brassG.push(inlayBox(-8.92, -4.52, z - 0.18, z - 0.14, 0.0042));
        brassG.push(inlayBox(-8.92, -4.52, z + 0.14, z + 0.18, 0.0042));
      }
      // Subtle Belvedere warm travertine apron band (z 526..544.5)
      verdeG.push(inlayBox(-9.18, -4.26, 525.6, 526.0, 0.0032));
      brassG.push(inlayBox(-9.18, -4.26, 525.54, 525.60, 0.0046));
      brassG.push(inlayBox(-9.18, -4.26, 526.00, 526.06, 0.0046));
    } else if (id === 'FE') {
      // Flagship East ("The Porter & Arrival Gallery"): honed charcoal-slate & pale-stone bands + brass guide lines
      feSlateG.push(box(xMin + 0.44, xMax - 0.5, -0.1, 0, zMin, zMax - 0.5));
      copingAshlarG.push(box(xMin - 0.04, xMin + 0.44, -0.25, 0.001, zMin, zMax + 0.04));
      copingAshlarG.push(box(xMax - 0.5, xMax + 0.04, -0.25, 0.001, zMin, zMax + 0.04));
      copingAshlarG.push(box(xMin - 0.04, xMax + 0.04, -0.25, 0.001, zMax - 0.5, zMax + 0.04));
      // Warm brass longitudinal guide lines gleaming softly in the Flagship's shadow (outside edgeLight at 3.80!)
      brassG.push(inlayBox(4.24, 4.31, zMin + 0.4, zMax - 19.0, 0.0046));
      brassG.push(inlayBox(7.24, 7.31, zMin + 0.4, zMax - 19.0, 0.0046));
      brassG.push(inlayBox(xMax - 0.55, xMax - 0.50, zMin, zMax - 0.5, 0.0045));
      brassG.push(inlayBox(xMin + 0.44, xMin + 0.49, zMin, zMax - 0.5, 0.0045));
      // Pale-stone architectural cross-bands every 14.3 m echoing the Flagship rhythm
      for (let z = 111 + 14.3; z < 525.0; z += 14.3) {
        paleBandG.push(inlayBox(4.15, 9.35, z - 0.28, z + 0.28, 0.003));
        brassG.push(inlayBox(4.15, 9.35, z - 0.32, z - 0.28, 0.0044));
        brassG.push(inlayBox(4.15, 9.35, z + 0.28, z + 0.32, 0.0044));
      }
      // Belvedere transition threshold band at z = 526
      paleBandG.push(inlayBox(4.15, 9.35, 525.55, 526.05, 0.0032));
      brassG.push(inlayBox(4.15, 9.35, 525.50, 525.55, 0.0046));
      brassG.push(inlayBox(4.15, 9.35, 526.05, 526.10, 0.0046));
    }
  }

  // Emit one draw call per material
  const emit = (gs: THREE.BufferGeometry[], mat: THREE.Material, tile: number, name: string): void => {
    if (gs.length === 0) return;
    const m = mesh(worldBox(ctx, gs, tile), mat, false, true);
    m.name = name;
    root.add(m);
  };
  emit(travertineG, travertineMat, 4.2, 'grandFloorTravertine');
  emit(honeyG, honeyMat, 3.8, 'grandFloorHoney');
  emit(feSlateG, feSlateMat, 4.4, 'grandFloorCharcoalSlate');
  emit(cSlateG, cSlateMat, 3.8, 'grandFloorHeritageSlate');
  emit(verdeG, verdeMat, 3.2, 'grandFloorVerdeInlay');
  emit(copingCreamG, copingCreamMat, 4.0, 'grandFloorCopingCream');
  emit(copingAshlarG, copingWarmAshlarMat, 3.6, 'grandFloorCopingAshlar');
  emit(paleBandG, paleBandMat, 3.8, 'grandFloorPaleBand');
  emit(brassG, brassInlayMat, 2.0, 'grandFloorBrassInlay');

  return root;
}
