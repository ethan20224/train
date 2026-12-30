import * as THREE from 'three';
import type { BuildContext } from '../../../core/types';
import { weld } from '../../../core/farm/weld';
import { CROSS_PLATFORM, ISLANDS } from '../../../layout';
import { box, finish, mesh } from '../common';
import { GRAND_THRESHOLD } from './grandData';

/**
 * Restored Grandeur upstairs platform floor identities (Round 2 PBR overhaul):
 * Genuine procedural albedo + roughnessMap + tangent-space normalMap (bevelled slab joints +
 * multi-scale mineral grain/veining) with tightened block-to-block contrast so golden sunlight
 * grazes real honed stone instead of flat painted rectangles. Zero `hallEnv` ray-box projection.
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
  normalMap: THREE.CanvasTexture;
}

/**
 * Tileable coursed stone / travertine / slate PBR set with real OpenGL normalMap (bevelled slab
 * joints + mineral bedding relief), calibrated honed roughnessMap, and subtle low-contrast slabs.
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
  normalStrength: number;
  pitting?: number;
  size?: number;
  sharedNormalMap?: THREE.CanvasTexture;
}): StoneTexSet {
  const S = opts.size ?? 1024;
  // Roughness & bevel normals at 512px (7.8 mm/texel on 4 m slabs) are visually identical to 1024px
  // while cutting floor texture VRAM by ~36 MB and main-thread pixel loops by ~4x.
  const RS = Math.min(512, S);
  const [cc, gc] = makeCanvas(S, S);
  const [cr, gr] = makeCanvas(RS, RS);
  const rand = rng(opts.seed);

  gc.fillStyle = `rgb(${opts.baseRGB[0]},${opts.baseRGB[1]},${opts.baseRGB[2]})`;
  gc.fillRect(0, 0, S, S);
  const rMid = Math.round(((opts.roughMin + opts.roughMax) / 2) * 255);
  gr.fillStyle = `rgb(${rMid},${rMid},${rMid})`;
  gr.fillRect(0, 0, RS, RS);

  const rh = S / opts.rows;
  const bw = S / opts.cols;
  const rRh = RS / opts.rows;
  const rBw = RS / opts.cols;

  // Deterministic slab heights & subtle value tint (tightened ~60% for monolithic stone read)
  for (let r = 0; r < opts.rows; r++) {
    const off = r % 2 === 0 ? 0 : bw * 0.5;
    const rOff = r % 2 === 0 ? 0 : rBw * 0.5;
    for (let k = -1; k <= opts.cols; k++) {
      const x = k * bw + off;
      const y = r * rh;
      const t = rand();
      const tone = 0.972 + rand() * 0.056; // subtle +-2.8% block-to-block variation
      const warm = (rand() - 0.5) * 6;
      const cr0 = Math.round((opts.baseRGB[0] + (opts.altRGB[0] - opts.baseRGB[0]) * t) * tone + warm);
      const cg0 = Math.round((opts.baseRGB[1] + (opts.altRGB[1] - opts.baseRGB[1]) * t) * tone + warm * 0.5);
      const cb0 = Math.round((opts.baseRGB[2] + (opts.altRGB[2] - opts.baseRGB[2]) * t) * tone - warm * 0.4);

      gc.fillStyle = `rgb(${Math.max(0, Math.min(255, cr0))},${Math.max(0, Math.min(255, cg0))},${Math.max(0, Math.min(255, cb0))})`;
      gc.fillRect(x, y, bw, rh);

      const rv = Math.round((opts.roughMin + rand() * (opts.roughMax - opts.roughMin)) * 255);
      gr.fillStyle = `rgb(${rv},${rv},${rv})`;
      gr.fillRect(k * rBw + rOff, r * rRh, rBw, rRh);

      // Subtle mineral bedding / sedimentary veining inside each slab
      gc.save();
      gc.beginPath();
      gc.rect(x, y, bw, rh);
      gc.clip();
      for (let v = 0; v < 7; v++) {
        const vy = y + rand() * rh;
        const alpha = opts.veinStrength * (0.35 + rand() * 0.65);
        gc.strokeStyle = rand() > 0.45 ? `rgba(255,248,234,${alpha.toFixed(3)})` : `rgba(38,34,30,${(alpha * 0.72).toFixed(3)})`;
        gc.lineWidth = 1.2 + rand() * 6.0;
        gc.beginPath();
        gc.moveTo(x - 10, vy);
        gc.bezierCurveTo(
          x + bw * 0.3,
          vy + (rand() - 0.5) * rh * 0.28,
          x + bw * 0.7,
          vy + (rand() - 0.5) * rh * 0.28,
          x + bw + 10,
          vy + (rand() - 0.5) * rh * 0.22,
        );
        gc.stroke();
      }
      // Faint natural clouding patch inside slab
      const gx = x + rand() * bw;
      const gy = y + rand() * rh;
      const rad = bw * (0.35 + rand() * 0.45);
      const rg = gc.createRadialGradient(gx, gy, rad * 0.05, gx, gy, rad);
      const bright = rand() > 0.5;
      rg.addColorStop(0, bright ? 'rgba(255,250,240,0.045)' : 'rgba(28,26,24,0.045)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      gc.fillStyle = rg;
      gc.fillRect(x, y, bw, rh);
      gc.restore();

      // Low-contrast subtle mortar line (bevel normal does the heavy lifting)
      gc.strokeStyle = `rgba(${opts.jointRGB[0]},${opts.jointRGB[1]},${opts.jointRGB[2]},${opts.jointContrast.toFixed(3)})`;
      gc.lineWidth = opts.jointPx;
      gc.strokeRect(x + 0.5, y + 0.5, bw - 1, rh - 1);
    }
  }

  // Fast macro-tone & mineral grain pass on full-res albedo (precomputed 1D sin/cos LUTs avoid 4M trig calls)
  const img = gc.getImageData(0, 0, S, S);
  const d = img.data;
  const sinX = new Float32Array(S);
  const cosX = new Float32Array(S);
  for (let px = 0; px < S; px++) {
    const a = (px / S) * Math.PI * 2;
    sinX[px] = Math.sin(a) * 0.018;
    cosX[px] = Math.cos(a) * 0.015;
  }
  for (let py = 0; py < S; py++) {
    const a = (py / S) * Math.PI * 2;
    const sy = Math.sin(a);
    const cy = Math.cos(a);
    const rowOff = py * S;
    for (let px = 0; px < S; px++) {
      const macro = 1 + sinX[px]! * cy + cosX[px]! * sy;
      const grain = (rand() - 0.5) * 9.0;
      const i = (rowOff + px) * 4;
      d[i] = Math.max(0, Math.min(255, d[i]! * macro + grain));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1]! * macro + grain * 0.96));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2]! * macro + grain * 0.92));
    }
  }
  gc.putImageData(img, 0, 0);

  // Build 512px heightfield + roughness relief (and normal map unless shared across matching slab layouts)
  const needNormal = !opts.sharedNormalMap;
  const height = needNormal ? new Float32Array(RS * RS) : null;
  const rimg = gr.getImageData(0, 0, RS, RS);
  const rd = rimg.data;
  const pitAmp = opts.pitting ?? 0.22;
  const bevelPx = 5.5 * (RS / 1024);

  for (let py = 0; py < RS; py++) {
    const v = py / RS;
    const row = Math.floor(v * opts.rows);
    const fy = (v * opts.rows - row) * rRh;
    const dyEdge = Math.min(fy, rRh - fy);
    const offU = row % 2 === 0 ? 0 : 0.5 / opts.cols;

    for (let px = 0; px < RS; px++) {
      const u = px / RS;
      const uu = (u + offU) % 1;
      const col = Math.floor(uu * opts.cols);
      const fx = (uu * opts.cols - col) * rBw;
      const dxEdge = Math.min(fx, rBw - fx);
      const dEdge = Math.min(dxEdge, dyEdge);

      const bevel = Math.min(1, dEdge / bevelPx);
      const w1 = Math.sin(u * Math.PI * 6 + v * Math.PI * 4) * Math.cos(v * Math.PI * 6 - u * Math.PI * 2);
      const micro = (rand() - 0.5) * 2.0;

      if (height) {
        const w2 = Math.sin(u * Math.PI * 14 - v * Math.PI * 10) * 0.5;
        height[py * RS + px] = bevel * 0.72 + (w1 * 0.08 + w2 * 0.05) + micro * pitAmp * 0.08;
      }

      const dr = (1 - bevel) * 58 + micro * 10 + w1 * 12;
      const i = (py * RS + px) * 4;
      const nv = Math.max(24, Math.min(248, rd[i]! + dr));
      rd[i] = rd[i + 1] = rd[i + 2] = nv;
    }
  }
  gr.putImageData(rimg, 0, 0);

  let normalMap: THREE.CanvasTexture;
  if (opts.sharedNormalMap) {
    normalMap = opts.sharedNormalMap;
  } else {
    const [cn, gn] = makeCanvas(RS, RS);
    const nimg = gn.createImageData(RS, RS);
    const nd = nimg.data;
    const ns = opts.normalStrength;
    for (let py = 0; py < RS; py++) {
      const py0 = (py - 1 + RS) % RS;
      const py1 = (py + 1) % RS;
      for (let px = 0; px < RS; px++) {
        const px0 = (px - 1 + RS) % RS;
        const px1 = (px + 1) % RS;
        const dhx = (height![py * RS + px0]! - height![py * RS + px1]!) * ns;
        const dhy = (height![py0 * RS + px]! - height![py1 * RS + px]!) * ns;
        const inv = 1 / Math.hypot(dhx, dhy, 1);
        const i = (py * RS + px) * 4;
        nd[i] = Math.round((dhx * inv * 0.5 + 0.5) * 255);
        nd[i + 1] = Math.round((dhy * inv * 0.5 + 0.5) * 255);
        nd[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        nd[i + 3] = 255;
      }
    }
    gn.putImageData(nimg, 0, 0);
    normalMap = toTex(cn, false, opts.aniso);
  }

  return {
    map: toTex(cc, true, opts.aniso),
    roughnessMap: toTex(cr, false, opts.aniso),
    normalMap,
  };
}

/** Add anti-tiling macro modulation (two incommensurate noise frequencies) so 400 m runs read naturally. */
function applyMacroBreakup(mat: THREE.MeshStandardMaterial, tintAmp = 0.06, roughAmp = 0.18): void {
  const uTintAmp = { value: tintAmp };
  const uRoughAmp = { value: roughAmp };
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uGpTintAmp = uTintAmp;
    shader.uniforms.uGpRoughAmp = uRoughAmp;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform float uGpTintAmp;
uniform float uGpRoughAmp;
float gpHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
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
    float n1 = gpNoise(vMapUv * 0.21 + vec2(1.7, 4.3));
    float n2 = gpNoise(vMapUv * 0.67 + vec2(8.1, 2.5));
    float k = ((n1 * 0.62 + n2 * 0.38) - 0.5) * uGpTintAmp;
    diffuseColor.rgb *= vec3(1.0 + k, 1.0 + k * 0.94, 1.0 + k * 0.85);
  }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor * (1.0 + (gpNoise(vMapUv * 0.59 + vec2(3.3, 9.1)) - 0.5) * uGpRoughAmp), 0.14, 0.94);`,
      );
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|gpBreakup2`;
}

function worldBox(ctx: BuildContext, gs: THREE.BufferGeometry[], tile: number): THREE.BufferGeometry {
  const merged = finish(ctx, gs, 'platformStone');
  const out = ctx.materials.applyWorldUVs(merged, tile);
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

const inlayBox = (x0: number, x1: number, z0: number, z1: number, h = 0.004): THREE.BufferGeometry =>
  box(x0, x1, -0.02, h, z0, z1);

export function buildGrandFloors(ctx: BuildContext, shedXMin: number, shedXMax: number): THREE.Group {
  const root = new THREE.Group();
  root.name = 'grandPlatformFloors';
  const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());

  // --------------------------------------------------------------------------- Procedural PBR stone sets
  const travertineSet = coursedStoneSet({
    seed: 101,
    aniso,
    rows: 4,
    cols: 2,
    baseRGB: [224, 209, 182],
    altRGB: [215, 199, 171],
    jointRGB: [158, 142, 118],
    jointPx: 2.0,
    jointContrast: 0.16,
    veinStrength: 0.06,
    roughMin: 0.34,
    roughMax: 0.48,
    normalStrength: 2.4,
    pitting: 0.25,
  });
  const travertineMat = new THREE.MeshStandardMaterial({
    name: 'grandTravertine',
    map: travertineSet.map,
    roughnessMap: travertineSet.roughnessMap,
    normalMap: travertineSet.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.88,
  });
  applyMacroBreakup(travertineMat, 0.06, 0.22);

  const honeySet = coursedStoneSet({
    seed: 202,
    aniso,
    rows: 6,
    cols: 3,
    baseRGB: [210, 184, 138],
    altRGB: [200, 174, 128],
    jointRGB: [138, 118, 86],
    jointPx: 2.0,
    jointContrast: 0.18,
    veinStrength: 0.055,
    roughMin: 0.42,
    roughMax: 0.56,
    normalStrength: 2.6,
    pitting: 0.28,
  });
  const honeyMat = new THREE.MeshStandardMaterial({
    name: 'grandHoneyLimestone',
    map: honeySet.map,
    roughnessMap: honeySet.roughnessMap,
    normalMap: honeySet.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.80,
  });
  applyMacroBreakup(honeyMat, 0.065, 0.20);

  const slateDarkSet = coursedStoneSet({
    seed: 303,
    aniso,
    rows: 4,
    cols: 2,
    baseRGB: [72, 79, 85],
    altRGB: [80, 87, 93],
    jointRGB: [40, 44, 48],
    jointPx: 2.0,
    jointContrast: 0.18,
    veinStrength: 0.075,
    roughMin: 0.24,
    roughMax: 0.38,
    normalStrength: 3.1,
    pitting: 0.34,
    sharedNormalMap: travertineSet.normalMap,
  });
  const feSlateMat = new THREE.MeshStandardMaterial({
    name: 'grandCharcoalSlate',
    map: slateDarkSet.map,
    roughnessMap: slateDarkSet.roughnessMap,
    normalMap: slateDarkSet.normalMap,
    normalScale: new THREE.Vector2(0.84, 0.84),
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 1.18,
  });
  applyMacroBreakup(feSlateMat, 0.08, 0.24);

  const slateGreySet = coursedStoneSet({
    seed: 404,
    aniso,
    rows: 6,
    cols: 3,
    baseRGB: [98, 105, 111],
    altRGB: [108, 115, 121],
    jointRGB: [56, 61, 66],
    jointPx: 2.0,
    jointContrast: 0.18,
    veinStrength: 0.06,
    roughMin: 0.32,
    roughMax: 0.48,
    normalStrength: 2.9,
    pitting: 0.34,
    sharedNormalMap: honeySet.normalMap,
  });
  const cSlateMat = new THREE.MeshStandardMaterial({
    name: 'grandHeritageSlate',
    map: slateGreySet.map,
    roughnessMap: slateGreySet.roughnessMap,
    normalMap: slateGreySet.normalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 1.0,
  });
  applyMacroBreakup(cSlateMat, 0.075, 0.22);

  const verdeSet = coursedStoneSet({
    seed: 505,
    aniso,
    rows: 2,
    cols: 2,
    baseRGB: [22, 42, 34],
    altRGB: [28, 50, 40],
    jointRGB: [14, 24, 20],
    jointPx: 1.2,
    jointContrast: 0.12,
    veinStrength: 0.06,
    roughMin: 0.14,
    roughMax: 0.22,
    normalStrength: 1.2,
    pitting: 0.08,
    size: 512,
  });
  const verdeMat = new THREE.MeshStandardMaterial({
    name: 'grandFloorVerde',
    map: verdeSet.map,
    roughnessMap: verdeSet.roughnessMap,
    normalMap: verdeSet.normalMap,
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 1.12,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const copingCreamMat = new THREE.MeshStandardMaterial({
    name: 'grandCopingCream',
    map: travertineSet.map,
    normalMap: travertineSet.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.48,
    metalness: 0.0,
    color: new THREE.Color(0xf0e6d2),
    envMapIntensity: 0.78,
  });

  // Calmer neutral honed ashlar curb for Island C & FE (eliminates bright orange bar!)
  const copingAshlarMat = new THREE.MeshStandardMaterial({
    name: 'grandCopingAshlar',
    map: travertineSet.map,
    normalMap: travertineSet.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.46,
    metalness: 0.0,
    color: new THREE.Color(0xc2bbb0),
    envMapIntensity: 0.80,
  });

  const brassInlayMat = new THREE.MeshStandardMaterial({
    name: 'grandBrassInlay',
    color: new THREE.Color(0xc8a458),
    metalness: 0.94,
    roughness: 0.26,
    envMapIntensity: 1.45,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const paleBandMat = new THREE.MeshStandardMaterial({
    name: 'grandPaleBand',
    map: travertineSet.map,
    normalMap: travertineSet.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.40,
    metalness: 0.0,
    color: new THREE.Color(0xd8d2c6),
    envMapIntensity: 0.84,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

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
  let cursor = shedXMin;
  for (const isl of ISLANDS) {
    copingCreamG.push(box(cursor, isl.xMin, -0.25, 0.001, edgeZ - COPING, edgeZ + 0.04));
    brassG.push(inlayBox(cursor, isl.xMin, edgeZ - COPING - 0.08, edgeZ - COPING - 0.02, 0.004));
    cursor = isl.xMax;
  }
  copingCreamG.push(box(cursor, shedXMax, -0.25, 0.001, edgeZ - COPING, edgeZ + 0.04));
  brassG.push(inlayBox(cursor, shedXMax, edgeZ - COPING - 0.08, edgeZ - COPING - 0.02, 0.004));

  verdeG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 102.6, 103.05, 0.003));
  verdeG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 106.5, 106.95, 0.003));
  brassG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 102.50, 102.56, 0.0045));
  brassG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 103.09, 103.15, 0.0045));
  brassG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 106.40, 106.46, 0.0045));
  brassG.push(inlayBox(shedXMin + 0.5, shedXMax - 0.5, 106.99, 107.05, 0.0045));
  for (const ax of GRAND_THRESHOLD.archCentersX) {
    verdeG.push(inlayBox(ax - 3.6, ax + 3.6, 103.35, 106.2, 0.0025));
    brassG.push(inlayBox(ax - 3.68, ax - 3.60, 103.3, 106.25, 0.0045));
    brassG.push(inlayBox(ax + 3.60, ax + 3.68, 103.3, 106.25, 0.0045));
    paleBandG.push(inlayBox(ax - 2.2, ax + 2.2, 103.95, 105.6, 0.0038));
    brassG.push(inlayBox(ax - 2.26, ax + 2.26, 103.90, 103.95, 0.0048));
    brassG.push(inlayBox(ax - 2.26, ax + 2.26, 105.60, 105.65, 0.0048));
  }

  // --------------------------------------------------------------------------- 2. Four Distinct Island Treatments
  for (const isl of ISLANDS) {
    const { id, xMin, xMax, zMin, zMax } = isl;
    if (id === 'A') {
      honeyG.push(box(xMin + COPING, xMax - COPING, -0.1, 0, zMin, zMax - COPING));
      copingCreamG.push(box(xMin - 0.04, xMin + COPING, -0.25, 0.001, zMin, zMax + 0.04));
      copingCreamG.push(box(xMax - COPING, xMax + 0.04, -0.25, 0.001, zMin, zMax + 0.04));
      copingCreamG.push(box(xMin - 0.04, xMax + 0.04, -0.25, 0.001, zMax - COPING, zMax + 0.04));
      brassG.push(inlayBox(xMin + COPING + 0.02, xMin + COPING + 0.09, zMin, zMax - COPING, 0.004));
      brassG.push(inlayBox(xMax - COPING - 0.09, xMax - COPING - 0.02, zMin, zMax - COPING, 0.004));
      brassG.push(inlayBox(xMin + COPING, xMax - COPING, zMax - COPING - 0.09, zMax - COPING - 0.02, 0.004));
      brassG.push(inlayBox(isl.centerX - 1.55, isl.centerX - 1.49, zMin + 1.0, zMax - 1.5, 0.0038));
      brassG.push(inlayBox(isl.centerX + 1.49, isl.centerX + 1.55, zMin + 1.0, zMax - 1.5, 0.0038));
      for (let z = zMin + 18; z < zMax - 10; z += 24) {
        brassG.push(inlayBox(xMin + COPING + 0.15, xMax - COPING - 0.15, z - 0.03, z + 0.03, 0.0038));
      }
    } else if (id === 'C') {
      cSlateG.push(box(xMin + COPING, xMax - COPING, -0.1, 0, zMin, zMax - COPING));
      copingAshlarG.push(box(xMin - 0.04, xMin + COPING, -0.25, 0.001, zMin, zMax + 0.04));
      copingAshlarG.push(box(xMax - COPING, xMax + 0.04, -0.25, 0.001, zMin, zMax + 0.04));
      copingAshlarG.push(box(xMin - 0.04, xMax + 0.04, -0.25, 0.001, zMax - COPING, zMax + 0.04));
      brassG.push(inlayBox(xMin + COPING + 0.02, xMin + COPING + 0.08, zMin, zMax - COPING, 0.004));
      brassG.push(inlayBox(xMax - COPING - 0.08, xMax - COPING - 0.02, zMin, zMax - COPING, 0.004));
      brassG.push(inlayBox(xMin + COPING, xMax - COPING, zMax - COPING - 0.08, zMax - COPING - 0.02, 0.004));
      // Refined recessed double brushed-brass threshold strips (replaces loud flat orange bar at sleeperC z=292!)
      for (let z = zMin + 16; z < zMax - 10; z += 24) {
        if (z >= 290 && z <= 316) continue;
        paleBandG.push(inlayBox(xMin + COPING + 0.14, xMax - COPING - 0.14, z - 0.09, z + 0.09, 0.003));
        brassG.push(inlayBox(xMin + COPING + 0.14, xMax - COPING - 0.14, z - 0.115, z - 0.09, 0.0042));
        brassG.push(inlayBox(xMin + COPING + 0.14, xMax - COPING - 0.14, z + 0.09, z + 0.115, 0.0042));
      }
      // Subtle recessed brushed-brass entrance thresholds at Sleeper Waiting Room portals (z = 292 & 314)
      for (const ez of [292.0, 314.0] as const) {
        brassG.push(inlayBox(xMin + COPING + 0.14, xMax - COPING - 0.14, ez - 0.04, ez + 0.04, 0.0046));
      }
    } else if (id === 'FW') {
      travertineG.push(box(xMin + 0.5, xMax - 0.44, -0.1, 0, zMin, zMax - 0.5));
      copingCreamG.push(box(xMin - 0.04, xMin + 0.5, -0.25, 0.001, zMin, zMax + 0.04));
      copingCreamG.push(box(xMax - 0.44, xMax + 0.04, -0.25, 0.001, zMin, zMax + 0.04));
      copingCreamG.push(box(xMin - 0.04, xMax + 0.04, -0.25, 0.001, zMax - 0.5, zMax + 0.04));
      brassG.push(inlayBox(xMin + 0.50, xMin + 0.55, zMin, zMax - 0.5, 0.0045));
      brassG.push(inlayBox(xMax - 0.49, xMax - 0.44, zMin, zMax - 0.5, 0.0045));
      verdeG.push(inlayBox(-9.18, -8.92, zMin + 0.5, zMax - 19.0, 0.003));
      verdeG.push(inlayBox(-4.52, -4.26, zMin + 0.5, zMax - 19.0, 0.003));
      brassG.push(inlayBox(-8.92, -8.87, zMin + 0.5, zMax - 19.0, 0.0045));
      brassG.push(inlayBox(-4.57, -4.52, zMin + 0.5, zMax - 19.0, 0.0045));
      for (let z = 111 + 14.3; z < 525.0; z += 14.3) {
        verdeG.push(inlayBox(-8.92, -4.52, z - 0.14, z + 0.14, 0.0028));
        brassG.push(inlayBox(-8.92, -4.52, z - 0.17, z - 0.14, 0.0042));
        brassG.push(inlayBox(-8.92, -4.52, z + 0.14, z + 0.17, 0.0042));
      }
      verdeG.push(inlayBox(-9.18, -4.26, 525.6, 526.0, 0.0032));
      brassG.push(inlayBox(-9.18, -4.26, 525.54, 525.60, 0.0046));
      brassG.push(inlayBox(-9.18, -4.26, 526.00, 526.06, 0.0046));
    } else if (id === 'FE') {
      feSlateG.push(box(xMin + 0.44, xMax - 0.5, -0.1, 0, zMin, zMax - 0.5));
      copingAshlarG.push(box(xMin - 0.04, xMin + 0.44, -0.25, 0.001, zMin, zMax + 0.04));
      copingAshlarG.push(box(xMax - 0.5, xMax + 0.04, -0.25, 0.001, zMin, zMax + 0.04));
      copingAshlarG.push(box(xMin - 0.04, xMax + 0.04, -0.25, 0.001, zMax - 0.5, zMax + 0.04));
      brassG.push(inlayBox(4.24, 4.30, zMin + 0.4, zMax - 19.0, 0.0046));
      brassG.push(inlayBox(7.24, 7.30, zMin + 0.4, zMax - 19.0, 0.0046));
      brassG.push(inlayBox(xMax - 0.55, xMax - 0.50, zMin, zMax - 0.5, 0.0045));
      brassG.push(inlayBox(xMin + 0.44, xMin + 0.49, zMin, zMax - 0.5, 0.0045));
      for (let z = 111 + 14.3; z < 525.0; z += 14.3) {
        paleBandG.push(inlayBox(4.15, 9.35, z - 0.22, z + 0.22, 0.003));
        brassG.push(inlayBox(4.15, 9.35, z - 0.25, z - 0.22, 0.0044));
        brassG.push(inlayBox(4.15, 9.35, z + 0.22, z + 0.25, 0.0044));
      }
      paleBandG.push(inlayBox(4.15, 9.35, 525.55, 526.05, 0.0032));
      brassG.push(inlayBox(4.15, 9.35, 525.50, 525.55, 0.0046));
      brassG.push(inlayBox(4.15, 9.35, 526.05, 526.10, 0.0046));
    }
  }

  const emit = (gs: THREE.BufferGeometry[], mat: THREE.Material, tile: number, name: string): void => {
    if (gs.length === 0) return;
    const m = mesh(weld(worldBox(ctx, gs, tile)), mat, false, true);
    m.name = name;
    m.userData.noShadow = true;
    root.add(m);
  };
  emit(travertineG, travertineMat, 4.2, 'grandFloorTravertine');
  emit(honeyG, honeyMat, 3.8, 'grandFloorHoney');
  emit(feSlateG, feSlateMat, 4.4, 'grandFloorCharcoalSlate');
  emit(cSlateG, cSlateMat, 3.8, 'grandFloorHeritageSlate');
  emit(verdeG, verdeMat, 3.2, 'grandFloorVerdeInlay');
  emit(copingCreamG, copingCreamMat, 4.0, 'grandFloorCopingCream');
  emit(copingAshlarG, copingAshlarMat, 3.6, 'grandFloorCopingAshlar');
  emit(paleBandG, paleBandMat, 3.8, 'grandFloorPaleBand');
  emit(brassG, brassInlayMat, 2.0, 'grandFloorBrassInlay');

  return root;
}
