import * as THREE from 'three';
import { keepLive } from '../../core/release';
import { excludeDirectionalLight } from '../../lighting/sunMask';

/**
 * Shared architectural frosted-glass etching atlas & curved door-leaf overlays for all three
 * Oculus Mega Lift glass door pairs:
 *  - Band 0: Grand Hall exterior doors (1910 warm champagne frost — OCULUS · 0 m · 1910)
 *  - Band 1: Car interior doors (pure crystal frost — OCULUS · SHAFT I)
 *  - Band 2: The Crossing exterior doors (2035 cool silver frost — OCULUS · −70 m · 2035)
 *
 * Each band splits cleanly across the vertical meeting seam (u = 0.5) so the 16-point Grand
 * Meridian compass crest unites seamlessly when shut and parts crisply in two as the doors open.
 */

export interface DoorEtchingAtlas {
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
  dispose(): void;
}

export interface DoorEtchingPair {
  group: THREE.Group;
  setOpen(angleRad: number): void;
}

export interface DoorEtchingPairOptions {
  radius: number;
  yBottom: number;
  yTop: number;
  gapAngle: number;
  endAngle: number;
  bandIndex: 0 | 1 | 2;
  material: THREE.Material;
  pivotCenter?: readonly [number, number];
  name?: string;
}

const ATLAS_W = 1024;
const ATLAS_H = 1024;
const BAND_H = [341, 341, 342] as const;
const BAND_Y = [0, 341, 682] as const;
const SOUTH = Math.PI * 1.5;
const MINUS = '\u2212';

const FONT_SERIF = '"Italiana", "Didot", "Bodoni 72", Georgia, serif';
const FONT_SANS = '"Gothic A1", "Helvetica Neue", Helvetica, Arial, sans-serif';

interface BandSpec {
  readonly rgb: string;
  readonly ringRgb: string;
  readonly topLeft: string;
  readonly topRight: string;
  readonly subLeft: string;
  readonly subRight: string;
  readonly serif: boolean;
}

const BANDS: readonly BandSpec[] = [
  {
    rgb: '246, 232, 198',
    ringRgb: '238, 214, 162',
    topLeft: 'OCULUS',
    topRight: '0 m',
    subLeft: 'GRAND',
    subRight: 'HALL · 1910',
    serif: true,
  },
  {
    rgb: '244, 248, 252',
    ringRgb: '226, 236, 246',
    topLeft: 'OCULUS',
    topRight: 'SHAFT I',
    subLeft: '1910',
    subRight: '2035',
    serif: false,
  },
  {
    rgb: '226, 238, 250',
    ringRgb: '200, 220, 242',
    topLeft: 'OCULUS',
    topRight: `${MINUS}70 m`,
    subLeft: 'THE',
    subRight: 'CROSSING',
    serif: false,
  },
];

function setSpacing(ctx: CanvasRenderingContext2D, px: number): void {
  (ctx as unknown as { letterSpacing?: string }).letterSpacing = `${px}px`;
}

/** Draw the crisp 16-point split compass crest matching the marble floor medallion + waist micro-dot horizon. */
function paintBand(ctx: CanvasRenderingContext2D, bandIndex: 0 | 1 | 2): void {
  const y0 = BAND_Y[bandIndex];
  const h = BAND_H[bandIndex];
  const spec = BANDS[bandIndex]!;
  const cx = ATLAS_W / 2;
  const crestY = y0 + h * 0.41;
  const dotY = y0 + h * 0.65;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y0, ATLAS_W, h);
  ctx.clip();

  // Outer & inner frosted concentric compass rings
  ctx.strokeStyle = `rgba(${spec.ringRgb}, 0.56)`;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(cx, crestY, 96, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = `rgba(${spec.rgb}, 0.34)`;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(cx, crestY, 85, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = `rgba(${spec.ringRgb}, 0.48)`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, crestY, 26, 0, Math.PI * 2);
  ctx.stroke();

  // Delicate compass tick marks around outer ring
  ctx.strokeStyle = `rgba(${spec.rgb}, 0.42)`;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const major = i % 4 === 0;
    const r0 = major ? 98 : 96;
    const r1 = major ? 109 : 103;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, crestY + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, crestY + Math.sin(a) * r1);
    ctx.stroke();
  }

  // 16-point compass star etched cleanly into the frosted glass
  const pts = 16;
  ctx.fillStyle = `rgba(${spec.rgb}, 0.52)`;
  ctx.beginPath();
  for (let i = 0; i < pts * 2; i++) {
    const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
    const isTip = i % 2 === 0;
    const isCardinal = i % 8 === 0;
    const isInter = i % 4 === 0;
    const r = isTip ? (isCardinal ? 80 : isInter ? 64 : 46) : 29;
    const px = cx + Math.cos(a) * r;
    const py = crestY + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // Crisp hollow center eye so the glass reads transparent right through the crest
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0, 0, 0, 1)';
  ctx.beginPath();
  ctx.arc(cx, crestY, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  ctx.strokeStyle = `rgba(${spec.rgb}, 0.65)`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, crestY, 21, 0, Math.PI * 2);
  ctx.stroke();

  // Graduated horizontal micro-dot horizon band at waist height fading outward toward the stiles
  const countPerSide = 22;
  for (const s of [-1, 1] as const) {
    for (let i = 1; i <= countPerSide; i++) {
      const t = (i - 1) / (countPerSide - 1);
      const dx = s * (16 + i * 21.5);
      const rad = 3.4 - t * 2.1;
      const alpha = 0.54 * (1 - t * 0.72);
      ctx.fillStyle = `rgba(${spec.rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx + dx, dotY, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    // Delicate thin hairline bridging right beside the central split
    const g = ctx.createLinearGradient(cx + s * 16, 0, cx + s * 220, 0);
    g.addColorStop(0, `rgba(${spec.ringRgb}, 0.45)`);
    g.addColorStop(1, `rgba(${spec.ringRgb}, 0.0)`);
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + s * 16, crestY);
    ctx.lineTo(cx + s * 220, crestY);
    ctx.stroke();
  }

  // Subtle etched era labels flanking the seam just above the micro-dot band
  ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(${spec.rgb}, 0.66)`;
  const labelY = dotY - 26;
  const subY = dotY + 26;
  const fontFam = spec.serif ? FONT_SERIF : FONT_SANS;

  setSpacing(ctx, 3.2);
  ctx.font = `${spec.serif ? 400 : 500} 18px ${fontFam}`;
  ctx.textAlign = 'right';
  ctx.fillText(spec.topLeft, cx - 22, labelY);
  ctx.textAlign = 'left';
  ctx.fillText(spec.topRight, cx + 22, labelY);

  setSpacing(ctx, 2.8);
  ctx.fillStyle = `rgba(${spec.ringRgb}, 0.44)`;
  ctx.font = `400 12px ${FONT_SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(spec.subLeft, cx - 22, subY);
  ctx.textAlign = 'left';
  ctx.fillText(spec.subRight, cx + 22, subY);
  setSpacing(ctx, 0);

  // Clean 8 px transparent seam split right down x = 512 so left & right leaves part cleanly
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0, 0, 0, 1)';
  ctx.fillRect(cx - 4, y0, 8, h);
  ctx.globalCompositeOperation = 'source-over';

  ctx.restore();
}

export function createDoorEtchingAtlas(renderer: THREE.WebGLRenderer): DoorEtchingAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d')!;

  const texture = keepLive(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const drawAll = (): void => {
    ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
    paintBand(ctx, 0);
    paintBand(ctx, 1);
    paintBand(ctx, 2);
    texture.needsUpdate = true;
  };
  drawAll();

  if (typeof document !== 'undefined' && document.fonts) {
    void Promise.allSettled([
      document.fonts.load(`400 18px "Italiana"`),
      document.fonts.load(`500 18px "Gothic A1"`),
      document.fonts.load(`400 12px "Gothic A1"`),
    ]).then(() => drawAll());
  }

  const material = new THREE.MeshStandardMaterial({
    name: 'oculusDoorEtching',
    color: 0xffffff,
    map: texture,
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: 0.28,
    transparent: true,
    opacity: 1,
    roughness: 0.32,
    metalness: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  excludeDirectionalLight(material);

  return {
    texture,
    material,
    dispose(): void {
      texture.dispose();
      material.dispose();
    },
  };
}

function buildCurvedEtchLeaf(
  r: number,
  yBottom: number,
  yTop: number,
  a0: number,
  a1: number,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  segs = 14,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = a0 + (a1 - a0) * t;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const u = u0 + (u1 - u0) * t;

    // Bottom vertex
    pos.push(r * c, yBottom, r * s);
    norm.push(c, 0, s);
    uv.push(u, v0);
    // Top vertex
    pos.push(r * c, yTop, r * s);
    norm.push(c, 0, s);
    uv.push(u, v1);

    if (i < segs) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * Curved split glass etching overlay pair pivoting identically to the host doors:
 *  - West leaf (-X, a < SOUTH) swings +angleRad toward WEST
 *  - East leaf (+X, a > SOUTH) swings -angleRad toward EAST
 */
export function buildDoorEtchingPair(opts: DoorEtchingPairOptions): DoorEtchingPair {
  const { radius, yBottom, yTop, gapAngle, endAngle, bandIndex, material, pivotCenter, name } = opts;
  const group = new THREE.Group();
  group.name = name ?? `doorEtchingBand${bandIndex}`;
  if (pivotCenter) group.position.set(pivotCenter[0], 0, pivotCenter[1]);

  const by = BAND_Y[bandIndex];
  const bh = BAND_H[bandIndex];
  // CanvasTexture flipY = true: y = 0 -> v = 1 (top), y = ATLAS_H -> v = 0 (bottom).
  const vTop = 1 - by / ATLAS_H;
  const vBot = 1 - (by + bh) / ATLAS_H;

  // Standing south looking north (+Z): west (-X) is left (u: 0..0.5), east (+X) is right (u: 0.5..1).
  const westGeo = buildCurvedEtchLeaf(radius, yBottom, yTop, SOUTH - endAngle, SOUTH - gapAngle, 0.0, 0.5, vBot, vTop);
  const eastGeo = buildCurvedEtchLeaf(radius, yBottom, yTop, SOUTH + gapAngle, SOUTH + endAngle, 0.5, 1.0, vBot, vTop);

  const westLeaf = new THREE.Mesh(westGeo, material);
  westLeaf.name = `${group.name}West`;
  westLeaf.renderOrder = 3;
  westLeaf.userData.noShadow = true;

  const eastLeaf = new THREE.Mesh(eastGeo, material);
  eastLeaf.name = `${group.name}East`;
  eastLeaf.renderOrder = 3;
  eastLeaf.userData.noShadow = true;

  // Slightly generous bounding spheres so leaves never frustum-cull while sliding open
  const sphere = new THREE.Sphere(new THREE.Vector3(0, (yBottom + yTop) / 2, 0), radius + 1.0);
  westLeaf.geometry.boundingSphere = sphere.clone();
  eastLeaf.geometry.boundingSphere = sphere.clone();

  group.add(westLeaf, eastLeaf);

  return {
    group,
    setOpen(angleRad: number): void {
      westLeaf.rotation.y = angleRad;
      eastLeaf.rotation.y = -angleRad;
    },
  };
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (v: number): number => {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
};

/**
 * Shared calm recessed seam edge-light color (HDR linear) across all three glass door pairs.
 *  - sealed: quiet steady muted amber
 *  - paused (secret K hold): gentle pulsing warm amber
 *  - active (countdown / closing / opening / moving): smooth breathing era accent
 *  - idle: whisper-quiet warm ivory (1910) or crisp platinum (2035), cross-blending smoothly across -32 m for the car doors
 */
export function computeDoorSeamGlow(
  out: THREE.Vector3,
  opts: {
    era: '1910' | '2035' | 'auto';
    discY: number;
    active: boolean;
    paused: boolean;
    sealed: boolean;
    exhibition?: boolean;
    realClock: number;
  },
): THREE.Vector3 {
  if (opts.sealed) {
    return out.set(0.85 * 0.55, 0.54 * 0.55, 0.20 * 0.55);
  }
  if (opts.paused) {
    const k = 0.72 + 0.52 * (0.5 + 0.5 * Math.sin(opts.realClock * 3.0));
    return out.set(1.0 * k, 0.68 * k, 0.26 * k);
  }
  if (opts.exhibition) {
    const k = 0.62 + 0.28 * (0.5 + 0.5 * Math.sin(opts.realClock * 1.6));
    return out.set(0.68 * k, 0.85 * k, 1.0 * k);
  }
  const t = opts.era === '1910' ? 0 : opts.era === '2035' ? 1 : smooth01((-30.5 - opts.discY) / 3.0);
  const r = 1.0 + (0.84 - 1.0) * t;
  const g = 0.87 + (0.93 - 0.87) * t;
  const b = 0.64 + (1.0 - 0.64) * t;
  const amp = opts.active ? 0.68 + 0.78 * (0.5 + 0.5 * Math.sin(opts.realClock * 3.8)) : 0.42;
  return out.set(r * amp, g * amp, b * amp);
}
