import * as THREE from 'three';
import { hallVersion } from '../core/hallVersion';
import { weld } from '../core/farm/weld';
import type { BuildContext, PBRMaterial } from '../core/types';
import { RAIL } from '../layout';
import {
  annulusCap,
  applyBodyHeightUV,
  bevelStripZ,
  box,
  cap,
  loft,
  merge,
  mergeWindows,
  mirrorX,
  sideShape,
  xCyl,
  yCyl,
  zCyl,
  type V2,
} from './streamlinerGeom';
import {
  buildCompartmentCubemap,
  classicGlowAtlas,
  classicLettersTexture,
  classicWindowAtlas,
  contactShadowTexture,
  grandBodyRoughnessMap,
  grandBrushNormalMap,
  grandFlutedMaps,
  grandGlowAtlas,
  grandLettersTexture,
  grandLiveryColorMap,
  makeStreamlinerWindowMaterial,
  type BandStop,
} from './streamlinerTextures';

/**
 * Art Deco streamliner (20th Century Limited spirit).
 * - `hallVersion === 'classic'`: exact restored original from 0230869 (3 liveries, 8 draw calls).
 * - `hallVersion === 'grand'`: Restored Grandeur museum-grade edition (5 liveries including two-tone
 *   Orient-Express Burgundy/Cream & Fluted Silver-Champagne/Espresso-Bronze, fluted Art Deco side skirts,
 *   real 3D parallax interior-mapped windows behind reflective glass, sculpted 3D radiator grille, parabolic
 *   glass-lensed cyclops headlamp, recessed doorway hardware + grab-handles, roof torpedo vents, and curved
 *   Car 5 observation salon glazing + illuminated drumhead — 10 lean skinned draw calls, pure shed/sky PMREM).
 *
 * Local frame: nose at z = 0, consist extends toward +z, floor at y = 0 (platform height),
 * rail top at y = RAIL.topY, roof 4.4 m above the rail. Carriage door centres stay aligned with
 * PLATFORM_SAFETY.sisterDoorOffsets ([26.1, 48.9, 52.1, 74.9, 78.1, 100.9, 104.1, 126.9, 130.1]).
 */
export const STREAMLINER_LOCO_LENGTH = 24;
export const STREAMLINER_CAR_LENGTH = 25;
export const STREAMLINER_CAR_COUNT = 5;
export const STREAMLINER_GAP = 1;
export const STREAMLINER_LENGTH =
  STREAMLINER_LOCO_LENGTH + STREAMLINER_CAR_COUNT * STREAMLINER_CAR_LENGTH + STREAMLINER_CAR_COUNT * STREAMLINER_GAP; // 154

const IS_GRAND = hallVersion === 'grand';

const CLASSIC_LIVERY_COLORS = [0x0a0a0c, 0x0b2a1d, 0x0b1430] as const;
const CLASSIC_LIVERY_NAMES = ['black-gold', 'deep-green-gold', 'midnight-blue-gold'] as const;

interface GrandLiverySpec {
  name: string;
  bands: readonly BandStop[];
  metalness: number;
  roughness: number; // scalar multiplied by grandBodyRoughnessMap (flank ≈ 0.44, roof ≈ 0.95)
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  brushed?: boolean;
}

const GRAND_LIVERIES: readonly GrandLiverySpec[] = [
  {
    name: 'obsidian-black-gold',
    bands: [
      { y: -0.6, hex: '#0d0e11' },
      { y: 2.38, hex: '#121318' },
      { y: 2.46, hex: '#1d1c1f' },
      { y: 3.3, hex: '#232124' },
    ],
    metalness: 0.16,
    roughness: 0.50,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.15,
  },
  {
    name: 'deep-emerald-gold',
    bands: [
      { y: -0.6, hex: '#0b2b1d' },
      { y: 0.0, hex: '#0e3826' },
      { y: 2.36, hex: '#0f3d2a' },
      { y: 2.46, hex: '#17221d' },
      { y: 3.3, hex: '#1c2621' },
    ],
    metalness: 0.20,
    roughness: 0.52,
    clearcoat: 0.90,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.15,
  },
  {
    name: 'midnight-navy-gold',
    bands: [
      { y: -0.6, hex: '#0b1631' },
      { y: 0.0, hex: '#0f1e42' },
      { y: 2.36, hex: '#11224a' },
      { y: 2.46, hex: '#171c28' },
      { y: 3.3, hex: '#1c212c' },
    ],
    metalness: 0.20,
    roughness: 0.52,
    clearcoat: 0.90,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.15,
  },
  {
    // Orient-Express Burgundy/Oxblood & warm ivory-cream upper window band + double gold belt pinstripe
    name: 'orient-burgundy-cream',
    bands: [
      { y: -0.6, hex: '#380e14' },
      { y: 0.0, hex: '#4d141c' },
      { y: 0.85, hex: '#4d141c' },
      { y: 0.862, hex: '#d8a644' },
      { y: 0.876, hex: '#4d141c' },
      { y: 0.888, hex: '#d8a644' },
      { y: 0.905, hex: '#dac8a4' },
      { y: 2.13, hex: '#e2d2b0' },
      { y: 2.145, hex: '#d8a644' },
      { y: 2.162, hex: '#4d141c' },
      { y: 2.40, hex: '#4d141c' },
      { y: 2.48, hex: '#281a1c' },
      { y: 3.3, hex: '#2d2022' },
    ],
    metalness: 0.12,
    roughness: 0.56,
    clearcoat: 0.88,
    clearcoatRoughness: 0.13,
    envMapIntensity: 1.12,
  },
  {
    // Fluted Silver-Champagne & Espresso-Bronze roof/trim
    name: 'silver-champagne-bronze',
    bands: [
      { y: -0.6, hex: '#2d1e15' },
      { y: -0.22, hex: '#3a261a' },
      { y: -0.195, hex: '#d9a946' },
      { y: -0.175, hex: '#c2b59c' },
      { y: 0.88, hex: '#c9bda4' },
      { y: 2.13, hex: '#cfc3ab' },
      { y: 2.155, hex: '#d9a946' },
      { y: 2.178, hex: '#3e291d' },
      { y: 2.46, hex: '#362419' },
      { y: 2.54, hex: '#2c1d15' },
      { y: 3.3, hex: '#332219' },
    ],
    metalness: 0.85,
    roughness: 0.48,
    clearcoat: 0.55,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1.22,
    brushed: true,
  },
];

export const STREAMLINER_LIVERY_COUNT = IS_GRAND ? GRAND_LIVERIES.length : CLASSIC_LIVERY_COLORS.length;
export const STREAMLINER_LIVERY_NAMES: readonly string[] = IS_GRAND
  ? GRAND_LIVERIES.map((l) => l.name)
  : CLASSIC_LIVERY_NAMES;

/** Carriage door leaf width and car-local door centres (matches PLATFORM_SAFETY.sisterDoorOffsets). */
const CAR_DOOR_WIDTH = 1.3;
const CAR_DOOR_LOCAL_Z = [1.1, 23.9] as const;

const W = 1.6; // half width (3.2 m body matching layout.ts SISTER_HALF_WIDTH)
const ROOF = RAIL.topY + 4.4; // 3.3
const KEEL = -0.6;
const WHEEL_X = RAIL.gauge / 2;

// ------------------------------------------------------------------------------------------------ locomotive math
const NOSE_LEN = 8;
const NOSE_Z0 = 0.35;
const SQ = 3.2;
const bullet = (s: number): number => Math.pow(1 - Math.pow(1 - Math.min(1, Math.max(0, s)), 2.4), 0.6);
const sgnPow = (v: number, e: number): number => Math.sign(v) * Math.pow(Math.abs(v), e);

function locoSection(z: number): { w: number; h: number; cy: number } {
  const f = bullet(z / NOSE_LEN);
  const h = ((ROOF - KEEL) / 2) * f;
  return { w: W * f, h, cy: (ROOF + KEEL) / 2 - 0.35 * (1 - f) };
}
function locoX(z: number, y: number): number {
  const { w, h, cy } = locoSection(z);
  if (h <= 1e-4) return 0;
  const r = Math.abs((y - cy) / h);
  return r >= 1 ? 0 : w * Math.pow(1 - Math.pow(r, SQ), 1 / SQ);
}
const locoTop = (z: number): number => {
  const s = locoSection(z);
  return s.cy + s.h;
};

function locoRing(z: number, n = 56): number[] {
  const { w, h, cy } = locoSection(z);
  const r: number[] = [];
  for (let j = 0; j < n; j++) {
    const a = -Math.PI / 2 + (j / n) * Math.PI * 2;
    r.push(w * sgnPow(Math.cos(a), 2 / SQ), cy + h * sgnPow(Math.sin(a), 2 / SQ), z);
  }
  return r;
}

/** Quad grid that hugs the right (+x) loco flank; outward winding (+Y x +Z = +X). */
function locoFlankGrid(
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  off: number,
  nz: number,
  ny: number,
  uvFn: (iz: number, iy: number, z: number, y: number) => [number, number],
  room?: { seed: number; depth: number },
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const aRoom: number[] = [];
  const aRoom2: number[] = [];
  const aRoomTan: number[] = [];
  const w = z1 - z0;
  const h = y1 - y0;
  for (let i = 0; i <= nz; i++) {
    const iz = i / nz;
    const z = z0 + w * iz;
    for (let j = 0; j <= ny; j++) {
      const iy = j / ny;
      const y = y0 + h * iy;
      pos.push(locoX(z, y) + off, y, z);
      const [u, v] = uvFn(iz, iy, z, y);
      uv.push(u, v);
      if (room) {
        aRoom.push(w * iz, h * iy, w, h);
        aRoom2.push(room.seed, room.depth);
        aRoomTan.push(0, 0, 1); // u increases along +z
      }
    }
  }
  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < ny; j++) {
      const a = i * (ny + 1) + j;
      const b = a + 1;
      const c = a + ny + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (room) {
    g.setAttribute('aRoom', new THREE.Float32BufferAttribute(aRoom, 4));
    g.setAttribute('aRoom2', new THREE.Float32BufferAttribute(aRoom2, 2));
    g.setAttribute('aRoomTan', new THREE.Float32BufferAttribute(aRoomTan, 3));
  }
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Solid contoured slab hugging the right (+x) loco flank from `offIn` to `offOut` (front face + 4 bevelled side walls). */
function locoFlankSlab(
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  offIn: number,
  offOut: number,
  nz = 4,
  ny = 1,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // Outer face (same winding as locoFlankGrid: +Y x +Z = +X)
  for (let i = 0; i <= nz; i++) {
    const iz = i / nz;
    const z = z0 + (z1 - z0) * iz;
    for (let j = 0; j <= ny; j++) {
      const iy = j / ny;
      const y = y0 + (y1 - y0) * iy;
      pos.push(locoX(z, y) + offOut, y, z);
      uv.push(z * 0.75, iy);
    }
  }
  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < ny; j++) {
      const a = i * (ny + 1) + j;
      const b = a + 1;
      const c = a + ny + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const addWall = (pts: [number, number][], uvAlong: number[], flip: boolean): void => {
    const base = pos.length / 3;
    for (let k = 0; k < pts.length; k++) {
      const [z, y] = pts[k]!;
      const xBase = locoX(z, y);
      pos.push(xBase + offIn, y, z, xBase + offOut, y, z);
      uv.push(uvAlong[k]!, 0, uvAlong[k]!, 1);
    }
    for (let k = 0; k < pts.length - 1; k++) {
      const a = base + k * 2;
      if (!flip) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  };
  const zPts = Array.from({ length: nz + 1 }, (_, i) => i / nz);
  const yPts = Array.from({ length: ny + 1 }, (_, j) => j / ny);
  addWall(zPts.map((t) => [z0 + (z1 - z0) * t, y0]), zPts, false); // bottom edge (-y)
  addWall(zPts.map((t) => [z0 + (z1 - z0) * t, y1]), zPts, true); // top edge (+y)
  addWall(yPts.map((t) => [z0, y0 + (y1 - y0) * t]), yPts, true); // front edge (-z)
  addWall(yPts.map((t) => [z1, y0 + (y1 - y0) * t]), yPts, false); // rear edge (+z)
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Thin gold ribbon along the flank at constant height, converging with the nose (starts at `zStart`). */
function speedLine(y: number, thick: number, off = 0.022, zStart = 0.55): THREE.BufferGeometry {
  const zs: number[] = [];
  if (zStart < 4.5) {
    for (let i = 0; i <= 16; i++) zs.push(zStart + Math.max(0.0, 5.2 - zStart) * Math.pow(i / 16, 1.35));
  } else {
    zs.push(zStart);
  }
  for (let z = Math.max(5.6, zStart + 1.0); z < 23.799; z += 1.4) zs.push(z);
  if (zs[zs.length - 1]! < 23.799) zs.push(23.8);
  const pos: number[] = [];
  const idx: number[] = [];
  zs.forEach((z, k) => {
    for (const dy of [-thick / 2, thick / 2]) pos.push(locoX(z, y + dy) + off, y + dy, z);
    if (k > 0) {
      const a = (k - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function bandPoly(p0: V2, p1: V2, w: number): V2[] {
  const dz = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const l = Math.hypot(dz, dy);
  const nz = (-dy / l) * (w / 2);
  const ny = (dz / l) * (w / 2);
  return [
    [p0[0] + nz, p0[1] + ny],
    [p1[0] + nz, p1[1] + ny],
    [p1[0] - nz, p1[1] - ny],
    [p0[0] - nz, p0[1] - ny],
  ];
}

// ------------------------------------------------------------------------------------------------ carriage profiles
function halfProfile(): V2[] {
  const h: V2[] = [[0, KEEL], [1.25, KEEL], [1.25, KEEL], [1.42, -0.55], [1.54, -0.4], [1.6, -0.18], [1.6, 0.1], [1.6, 2.3]];
  for (let i = 1; i <= 14; i++) {
    const a = (i / 14) * (Math.PI / 2);
    h.push([1.6 * Math.cos(a), 2.3 + (ROOF - 2.3) * Math.sin(a)]);
  }
  return h;
}
const HALF = halfProfile();
const CAR_CY = (ROOF + KEEL) / 2;

function carRing(z: number, scale = 1): number[] {
  const r: number[] = [];
  const put = (x: number, y: number): void => {
    r.push(x * scale, CAR_CY + (y - CAR_CY) * scale, z);
  };
  for (const [x, y] of HALF) put(x, y);
  for (let i = HALF.length - 2; i >= 1; i--) put(-HALF[i]![0], HALF[i]![1]);
  return r;
}

function pleatedBellows(z0: number, z1: number): THREE.BufferGeometry {
  const rings: number[][] = [];
  const n = 40;
  const steps = IS_GRAND ? 16 : 12;
  for (let i = 0; i <= steps; i++) {
    const z = z0 - 0.06 + ((z1 - z0 + 0.12) * i) / steps;
    const s = i === 0 || i === steps ? 1 : i % 2 ? 0.91 : 1;
    const r: number[] = [];
    for (let j = 0; j < n; j++) {
      const a = -Math.PI / 2 + (j / n) * Math.PI * 2;
      r.push(1.18 * s * sgnPow(Math.cos(a), 0.5), 1.15 + 1.5 * s * sgnPow(Math.sin(a), 0.5), z);
    }
    rings.push(r);
  }
  return loft(rings);
}

/** Classic atlas window quad (exact 0230869 layout). */
function classicWindowQuad(side: number, zc: number, cell: number, wd = 1.4, ht = 1.18, yc = 1.52): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(wd, ht);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (cell + uv.getX(i)) / 4);
  g.rotateY((side * Math.PI) / 2);
  g.translate(side * (W + 0.012), yc, zc);
  return g;
}

/** Grand interior-mapped window quad with exact side-aware tangent (`rotateY(side*PI/2)` maps +X -> -side*Z). */
function grandWindowQuad(
  side: number,
  zc: number,
  wd: number,
  ht: number,
  yc: number,
  seed: number,
  depth = 2.4,
  xOff = 0.014,
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(wd, ht);
  const uv = g.getAttribute('uv');
  const count = uv.count;
  const aRoom = new Float32Array(count * 4);
  const aRoom2 = new Float32Array(count * 2);
  const aRoomTan = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    aRoom[i * 4] = u * wd;
    aRoom[i * 4 + 1] = v * ht;
    aRoom[i * 4 + 2] = wd;
    aRoom[i * 4 + 3] = ht;
    aRoom2[i * 2] = seed;
    aRoom2[i * 2 + 1] = depth;
    aRoomTan[i * 3 + 2] = -side;
  }
  g.setAttribute('aRoom', new THREE.BufferAttribute(aRoom, 4));
  g.setAttribute('aRoom2', new THREE.BufferAttribute(aRoom2, 2));
  g.setAttribute('aRoomTan', new THREE.BufferAttribute(aRoomTan, 3));
  g.rotateY((side * Math.PI) / 2);
  g.translate(side * (W + xOff), yc, zc);
  return g;
}

/** Curved wrap-around observation salon window hugging the Car 5 tapered rear shell. */
function tailCurvedWindow(
  side: number,
  zA: number,
  zB: number,
  seed: number,
  nz = 5,
  ny = 3,
): { glass: THREE.BufferGeometry; frame: THREE.BufferGeometry[] } {
  const scaleAt = (z: number): number => {
    const s = Math.max(0, Math.min(0.85, ((z - 20.5) / 4.5) * 0.85));
    return Math.pow(1 - Math.pow(s, 2.2), 0.55);
  };
  const ptAt = (z: number, ty: number, push = 0.016): [number, number, number] => {
    const sc = scaleAt(z);
    const yBase = 0.96 + (2.06 - 0.96) * ty;
    const x = side * (W * sc + push);
    const y = CAR_CY + (yBase - CAR_CY) * sc;
    return [x, y, z];
  };
  const pos: number[] = [];
  const uv: number[] = [];
  const aRoom: number[] = [];
  const aRoom2: number[] = [];
  const aRoomTan: number[] = [];
  const idx: number[] = [];
  const wd = Math.max(0.4, zB - zA);
  const ht = 1.1;

  for (let i = 0; i <= nz; i++) {
    const iz = i / nz;
    const z = zA + (zB - zA) * iz;
    const [p0x, , p0z] = ptAt(Math.max(20.5, z - 0.05), 0.5, 0);
    const [p1x, , p1z] = ptAt(Math.min(25.0, z + 0.05), 0.5, 0);
    const dx = p1x - p0x;
    const dz = p1z - p0z;
    const len = Math.max(1e-4, Math.hypot(dx, dz));
    const tx = dx / len;
    const tz = dz / len;
    for (let j = 0; j <= ny; j++) {
      const iy = j / ny;
      const [x, y, zp] = ptAt(z, iy);
      pos.push(x, y, zp);
      uv.push(iz, iy);
      aRoom.push(iz * wd, iy * ht, wd, ht);
      aRoom2.push(seed, 2.4);
      aRoomTan.push(tx, 0, tz);
    }
  }
  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < ny; j++) {
      const a = i * (ny + 1) + j;
      const b = a + 1;
      const c = a + ny + 1;
      const d = c + 1;
      if (side > 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const glass = new THREE.BufferGeometry();
  glass.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  glass.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  glass.setAttribute('aRoom', new THREE.Float32BufferAttribute(aRoom, 4));
  glass.setAttribute('aRoom2', new THREE.Float32BufferAttribute(aRoom2, 2));
  glass.setAttribute('aRoomTan', new THREE.Float32BufferAttribute(aRoomTan, 3));
  glass.setIndex(idx);
  glass.computeVertexNormals();

  // Curved brass sill, header & vertical end mullions
  const frame: THREE.BufferGeometry[] = [];
  const bar = (z0: number, z1: number, t0: number, t1: number, push = 0.022): THREE.BufferGeometry => {
    const pA = ptAt(z0, t0, push);
    const pB = ptAt(z1, t1, push);
    const mx = (pA[0] + pB[0]) / 2;
    const my = (pA[1] + pB[1]) / 2;
    const mz = (pA[2] + pB[2]) / 2;
    const g = new THREE.BoxGeometry(0.042, Math.max(0.04, Math.abs(pB[1] - pA[1]) + 0.045), Math.max(0.04, Math.hypot(pB[0] - pA[0], pB[2] - pA[2]) + 0.02));
    const yaw = Math.atan2(pB[0] - pA[0], pB[2] - pA[2]);
    g.rotateY(yaw);
    g.translate(mx, my, mz);
    return g;
  };
  for (let i = 0; i < nz; i++) {
    const za = zA + ((zB - zA) * i) / nz;
    const zb = zA + ((zB - zA) * (i + 1)) / nz;
    frame.push(bar(za, zb, 0, 0), bar(za, zb, 1, 1));
  }
  frame.push(bar(zA, zA, 0, 1, 0.026), bar(zB, zB, 0, 1, 0.026));
  return { glass, frame };
}

// ------------------------------------------------------------------------------------------------ part buckets
interface Parts {
  paint: THREE.BufferGeometry[];
  fluted: THREE.BufferGeometry[];
  gold: THREE.BufferGeometry[];
  iron: THREE.BufferGeometry[];
  bellows: THREE.BufferGeometry[];
  windows: THREE.BufferGeometry[];
  letters: THREE.BufferGeometry[];
  glow: THREE.BufferGeometry[];
  lens: THREE.BufferGeometry[];
}

function emptyParts(): Parts {
  return { paint: [], fluted: [], gold: [], iron: [], bellows: [], windows: [], letters: [], glow: [], lens: [] };
}

// ------------------------------------------------------------------------------------------------ CLASSIC builder (exact 0230869)
function buildClassicLoco(p: Parts): void {
  const rings: number[][] = [];
  for (let i = 0; i <= 22; i++) rings.push(locoRing(NOSE_Z0 + (NOSE_LEN - NOSE_Z0) * Math.pow(i / 22, 1.8)));
  for (const z of [10.5, 13, 16, 19, 21.5, 24]) rings.push(locoRing(z));
  p.paint.push(loft(rings), cap(rings[0]!, false), cap(rings[rings.length - 1]!, true));

  const zsFin: number[] = [];
  for (let i = 0; i <= 28; i++) zsFin.push(2 + (16 * i) / 28);
  const fh = (z: number): number => 0.64 * Math.pow(Math.max(0, Math.sin((Math.PI * (z - 2)) / 16)), 0.8);
  const topPts: V2[] = zsFin.map((z): V2 => [z, locoTop(z) + fh(z)]);
  const botPts: V2[] = zsFin.map((z): V2 => [z, locoTop(z) - 0.25]).reverse();
  p.paint.push(sideShape([...topPts, ...botPts], 0.07));
  const edgeIn: V2[] = [...topPts].reverse().map(([z, y]) => [z, y - 0.045] as V2);
  p.gold.push(sideShape([...topPts, ...edgeIn], 0.09));
  for (const zc of [5.0, 7.3, 9.6]) {
    const ya = locoTop(zc) + 0.19;
    p.gold.push(sideShape(bandPoly([zc, ya], [zc + 0.75, ya + 0.17], 0.07), 0.085));
    p.gold.push(sideShape(bandPoly([zc, ya], [zc + 0.75, ya - 0.17], 0.07), 0.085));
  }

  const bezel = new THREE.TorusGeometry(0.4, 0.07, 10, 36);
  bezel.translate(0, locoSection(NOSE_Z0).cy, NOSE_Z0 - 0.02);
  p.gold.push(bezel);
  const lens = new THREE.SphereGeometry(0.37, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  lens.rotateX(-Math.PI / 2);
  lens.scale(1, 1, 0.45);
  lens.translate(0, locoSection(NOSE_Z0).cy, NOSE_Z0 + 0.02);
  const lu = lens.getAttribute('uv');
  for (let i = 0; i < lu.count; i++) lu.setXY(i, 0.75, 0.5);
  p.glow.push(lens);

  for (const y of [0.78, 1.04, 1.3]) {
    const r = speedLine(y, 0.045);
    p.gold.push(r, mirrorX(r));
  }
  for (const [a, b] of [[14.8, 17.3], [17.8, 20.3]] as const) {
    const w = locoFlankGrid(a, b, 1.75, 2.55, 0.02, 8, 3, (iz, iy) => [(2 + 0.2 + iz * 0.55) / 4, 0.62 + iy * 0.3]);
    p.windows.push(w, mirrorX(w));
  }

  for (const s of [-1, 1]) {
    const x = s * WHEEL_X;
    for (const z of [13.5, 17, 20.5]) {
      p.iron.push(xCyl(0.95, 0.12, x, RAIL.topY + 0.95, z, 40));
      p.gold.push(xCyl(0.2, 0.2, x + s * 0.02, RAIL.topY + 0.95, z, 16));
    }
    p.gold.push(box(x + s * 0.1 - 0.03, x + s * 0.1 + 0.03, RAIL.topY + 0.95 - 0.52, RAIL.topY + 0.95 - 0.42, 13.5, 20.5));
    for (const z of [3.4, 5.1]) p.iron.push(xCyl(0.5, 0.11, x, RAIL.topY + 0.5, z, 28));
  }
  p.iron.push(xCyl(0.05, 1.5, 0, RAIL.topY + 0.5, 3.4, 8), xCyl(0.05, 1.5, 0, RAIL.topY + 0.5, 5.1, 8));
  for (const z of [13.5, 17, 20.5]) p.iron.push(xCyl(0.07, 1.5, 0, RAIL.topY + 0.95, z, 8));
  p.iron.push(box(-0.8, 0.8, -0.72, -0.62, 2.8, 5.7));
}

function buildClassicCar(p: Parts, z0: number, tail: boolean, index: number): void {
  const L = STREAMLINER_CAR_LENGTH;
  const g = emptyParts();
  const rings: number[][] = [carRing(0), carRing(tail ? 20.5 : L)];
  if (tail) {
    for (let i = 1; i <= 8; i++) {
      const s = (i / 8) * 0.85;
      rings.push(carRing(20.5 + 4.5 * (s / 0.85), Math.pow(1 - Math.pow(s, 2.2), 0.55)));
    }
  }
  g.paint.push(loft(rings), cap(rings[0]!, false), cap(rings[rings.length - 1]!, true));
  const zEnd = tail ? 20.4 : 24.8;
  const windowCount = tail ? 8 : 9;

  for (const s of [-1, 1]) {
    const gx = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    g.gold.push(box(...gx(W - 0.02, W + 0.03), 0.4, 0.47, 0.2, zEnd));
    g.gold.push(box(...gx(W - 0.02, W + 0.025), 0.5, 0.53, 0.2, zEnd));
    g.gold.push(box(...gx(W - 0.02, W + 0.025), 0.9, 0.93, 0.2, zEnd));
    g.gold.push(box(...gx(W - 0.02, W + 0.025), 2.14, 2.17, 0.2, zEnd));
    for (let i = 0; i < windowCount; i++) {
      const zc = 2.9 + i * 2.35;
      const cell = (i * 3 + index * 5 + (s > 0 ? 0 : 1)) % 4;
      g.windows.push(classicWindowQuad(s, zc, cell));
      const y0 = 0.93;
      const y1 = 2.11;
      const t = 0.055;
      const zl = zc - 0.7;
      const zr = zc + 0.7;
      g.gold.push(box(...gx(W - 0.01, W + 0.03), y0 - t, y0, zl - t, zr + t));
      g.gold.push(box(...gx(W - 0.01, W + 0.03), y1, y1 + t, zl - t, zr + t));
      g.gold.push(box(...gx(W - 0.01, W + 0.03), y0, y1, zl - t, zl));
      g.gold.push(box(...gx(W - 0.01, W + 0.03), y0, y1, zr, zr + t));
    }
    const half = CAR_DOOR_WIDTH / 2;
    const doorCs = tail ? [CAR_DOOR_LOCAL_Z[0]] : CAR_DOOR_LOCAL_Z;
    for (const c of doorCs) {
      const a = c - half;
      const b = c + half;
      g.gold.push(box(...gx(W - 0.01, W + 0.025), 0.05, 0.09, a, b));
      g.gold.push(box(...gx(W - 0.01, W + 0.025), 2.1, 2.14, a, b));
      g.gold.push(box(...gx(W - 0.01, W + 0.025), 0.05, 2.14, a, a + 0.04));
      g.gold.push(box(...gx(W - 0.01, W + 0.025), 0.05, 2.14, b - 0.04, b));
      g.gold.push(box(...gx(W - 0.01, W + 0.02), 0.09, 2.1, c - 0.012, c + 0.012));
      const hl = (y0: number, y1: number, za: number, zb: number): void => {
        const t = 0.011;
        g.gold.push(box(...gx(W - 0.01, W + 0.017), y0, y0 + t, za, zb));
        g.gold.push(box(...gx(W - 0.01, W + 0.017), y1 - t, y1, za, zb));
        g.gold.push(box(...gx(W - 0.01, W + 0.017), y0, y1, za, za + t));
        g.gold.push(box(...gx(W - 0.01, W + 0.017), y0, y1, zb - t, zb));
      };
      for (const [za, zb] of [[a + 0.1, c - 0.05], [c + 0.05, b - 0.1]] as const) {
        hl(0.16, 0.36, za, zb);
        hl(0.6, 0.86, za, zb);
        g.windows.push(classicWindowQuad(s, (za + zb) / 2, (index + (s > 0 ? 0 : 1)) % 4, zb - za - 0.04, 0.9, 1.55));
        hl(1.08, 2.02, za, zb);
      }
      for (const sz of [-1, 1]) {
        g.gold.push(box(...gx(W + 0.01, W + 0.05), 1.0, 1.16, c + sz * 0.09 - 0.012, c + sz * 0.09 + 0.012));
      }
    }
    const lw = 7.4;
    const lq = new THREE.PlaneGeometry(lw, lw * (96 / 2048));
    lq.rotateY((s * Math.PI) / 2);
    lq.translate(s * (W + 0.012), 0.715, tail ? 10.2 : 12.5);
    g.letters.push(lq);
  }

  const bz: [number, number][] = tail ? [[3.6, 5.0], [15.2, 16.6]] : [[3.6, 5.0], [20.0, 21.4]];
  for (const pair of bz) {
    for (const s of [-1, 1]) for (const z of pair) g.iron.push(xCyl(0.46, 0.12, s * WHEEL_X, RAIL.topY + 0.46, z, 24));
    for (const z of pair) g.iron.push(xCyl(0.05, 1.5, 0, RAIL.topY + 0.46, z, 8));
    g.iron.push(box(-0.95, 0.95, -0.76, -0.64, pair[0] - 0.2, pair[1] + 0.2));
    g.iron.push(box(-0.9, -0.82, -0.86, -0.6, pair[0], pair[1]), box(0.82, 0.9, -0.86, -0.6, pair[0], pair[1]));
  }

  if (tail) {
    const cy = CAR_CY;
    const zT = 25.0;
    const dh = new THREE.CircleGeometry(0.46, 40);
    const u = dh.getAttribute('uv');
    for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * 0.5);
    dh.translate(0, cy + 0.05, zT + 0.12);
    g.glow.push(dh);
    const rim = new THREE.TorusGeometry(0.48, 0.045, 8, 40);
    rim.translate(0, cy + 0.05, zT + 0.1);
    g.gold.push(rim);
    g.gold.push(box(-0.03, 0.03, cy - 0.5, cy - 0.4, zT - 0.1, zT + 0.12));
    g.gold.push(box(-0.82, 0.82, 0.52, 0.56, zT - 0.05, zT + 0.45));
    g.gold.push(box(-0.82, -0.78, 0.0, 0.56, zT + 0.4, zT + 0.45), box(0.78, 0.82, 0.0, 0.56, zT + 0.4, zT + 0.45));
    g.gold.push(box(-0.82, 0.82, 0.52, 0.56, zT + 0.4, zT + 0.45));
  }

  for (const k of Object.keys(g) as (keyof Parts)[]) {
    for (const geo of g[k]) {
      geo.translate(0, 0, z0);
      p[k].push(geo);
    }
  }
}

// ------------------------------------------------------------------------------------------------ GRAND builder (Restored Grandeur)
function pushPaint(p: Parts, g: THREE.BufferGeometry): void {
  p.paint.push(applyBodyHeightUV(g, KEEL, ROOF));
}

function buildGrandLoco(p: Parts): void {
  // Smooth bullet shroud with front circular aperture for the recessed cyclops headlamp
  const rings: number[][] = [];
  for (let i = 0; i <= 26; i++) rings.push(locoRing(NOSE_Z0 + (NOSE_LEN - NOSE_Z0) * Math.pow(i / 26, 1.75), 64));
  for (const z of [10.0, 12.5, 15.0, 17.5, 20.0, 22.0, 24.0]) rings.push(locoRing(z, 64));
  const noseCy = locoSection(NOSE_Z0).cy; // ≈ 1.089
  pushPaint(p, loft(rings));
  pushPaint(p, annulusCap(rings[0]!, 0, noseCy, 0.32, false));
  pushPaint(p, cap(rings[rings.length - 1]!, true));

  // Sweeping dorsal Art Deco speed fin + raised brass crown + nested nose chevrons
  const zsFin: number[] = [];
  for (let i = 0; i <= 32; i++) zsFin.push(1.8 + (16.8 * i) / 32);
  const fh = (z: number): number => 0.68 * Math.pow(Math.max(0, Math.sin((Math.PI * (z - 1.8)) / 16.8)), 0.78);
  const topPts: V2[] = zsFin.map((z): V2 => [z, locoTop(z) + fh(z)]);
  const botPts: V2[] = zsFin.map((z): V2 => [z, locoTop(z) - 0.25]).reverse();
  pushPaint(p, sideShape([...topPts, ...botPts], 0.085));
  const edgeIn: V2[] = [...topPts].reverse().map(([z, y]) => [z, y - 0.055] as V2);
  p.gold.push(sideShape([...topPts, ...edgeIn], 0.105));
  // Lower secondary brass spine trim along fin base
  const midPts: V2[] = zsFin.map((z): V2 => [z, locoTop(z) + fh(z) * 0.42]);
  const midIn: V2[] = [...midPts].reverse().map(([z, y]) => [z, y - 0.032] as V2);
  p.gold.push(sideShape([...midPts, ...midIn], 0.098));
  for (const zc of [4.6, 6.9, 9.2, 11.5]) {
    const ya = locoTop(zc) + 0.18;
    p.gold.push(sideShape(bandPoly([zc, ya], [zc + 0.78, ya + 0.18], 0.068), 0.10));
    p.gold.push(sideShape(bandPoly([zc, ya], [zc + 0.78, ya - 0.18], 0.068), 0.10));
  }

  // Sculpted recessed cyclops headlamp: dark housing barrel + parabolic glowing dish + stepped brass bezel + domed glass lens
  p.iron.push(zCyl(0.33, 0.33, 0.30, 0, noseCy, NOSE_Z0 + 0.14, 32, true));
  p.iron.push(zCyl(0.33, 0.33, 0.04, 0, noseCy, NOSE_Z0 + 0.29, 32, false));
  // Concave parabolic reflector bowl curving backward INTO the housing, interior facing -z
  const refl = new THREE.SphereGeometry(0.32, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.48);
  refl.rotateX(Math.PI / 2); // pole faces +z (into the nose)
  refl.scale(1, 1, 0.52);
  refl.translate(0, noseCy, NOSE_Z0 + 0.03);
  // Flip triangle winding so concave interior faces -z toward the viewer
  const ri = refl.getIndex();
  if (ri) {
    for (let i = 0; i < ri.count; i += 3) {
      const t = ri.getX(i + 1);
      ri.setX(i + 1, ri.getX(i + 2));
      ri.setX(i + 2, t);
    }
  }
  const rp = refl.getAttribute('position');
  const ruv = refl.getAttribute('uv');
  for (let i = 0; i < rp.count; i++) {
    const dx = rp.getX(i) / 0.32;
    const dy = (rp.getY(i) - noseCy) / 0.32;
    // Map into top-right headlamp reflector quadrant of grandGlowAtlas: u 0.5..1.0, v 0.5..1.0
    ruv.setXY(i, 0.75 + dx * 0.12, 0.75 + dy * 0.24);
  }
  refl.computeVertexNormals();
  p.glow.push(refl);

  // Stepped brass bezel collars hugging the truncated nose
  const bezelOuter = new THREE.TorusGeometry(0.38, 0.052, 14, 42);
  bezelOuter.translate(0, noseCy, NOSE_Z0 - 0.03);
  p.gold.push(bezelOuter);
  const bezelInner = new THREE.TorusGeometry(0.335, 0.025, 10, 36);
  bezelInner.translate(0, noseCy, NOSE_Z0 - 0.055);
  p.gold.push(bezelInner);
  const hood = zCyl(0.415, 0.435, 0.22, 0, noseCy, NOSE_Z0 + 0.08, 36, true);
  p.gold.push(hood);

  // Clear domed glass lens OVER the recessed parabolic reflector
  const dome = new THREE.SphereGeometry(0.33, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.46);
  dome.rotateX(-Math.PI / 2);
  dome.scale(1, 1, 0.38);
  dome.translate(0, noseCy, NOSE_Z0 - 0.03);
  p.lens.push(dome);

  // Twin brow classification marker lamps (brass pods + glowing amber discs)
  for (const s of [-1, 1]) {
    const mx = s * 0.88;
    const mz = 3.15;
    const my = locoTop(mz) - 0.36;
    p.gold.push(zCyl(0.085, 0.10, 0.48, mx, my, mz + 0.2, 14));
    const md = new THREE.CircleGeometry(0.068, 16);
    md.rotateY(Math.PI);
    const mu = md.getAttribute('uv');
    for (let i = 0; i < mu.count; i++) {
      // bottom-right left quadrant: u 0.5..0.75, v 0..0.5
      mu.setXY(i, 0.52 + mu.getX(i) * 0.21, 0.04 + mu.getY(i) * 0.42);
    }
    md.translate(mx, my, mz - 0.045);
    p.glow.push(md);
  }

  // Sculpted 3D Bullet-Nose Vertical Radiator Grille Ribs + Recessed Iron Cavity + Slotted Cowcatcher Pilot!
  // Prow drops from just below the headlamp (z=0.38, y=0.62) down toward pilot edge (z=0.58, y=-0.76)
  const prowZ = (y: number): number => {
    const t = Math.max(0, Math.min(1, (0.62 - y) / 1.42));
    return 0.40 + 0.24 * Math.pow(t, 1.35);
  };
  const prowW = (y: number): number => {
    const t = Math.max(0, Math.min(1, (0.62 - y) / 1.42));
    return 0.34 + 0.58 * Math.sin(t * Math.PI * 0.78);
  };
  // Dark iron radiator backing shell behind brass ribs (seals the prow down to the cowcatcher!)
  {
    const ny = 10;
    const nx = 10;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let iy = 0; iy <= ny; iy++) {
      const ty = iy / ny;
      const y = 0.62 - ty * 1.42;
      const hw = prowW(y);
      const zc = prowZ(y);
      for (let ix = 0; ix <= nx; ix++) {
        const tx = (ix / nx) * 2 - 1;
        const x = tx * hw;
        const z = zc + Math.pow(Math.abs(tx), 1.6) * (0.48 + ty * 1.45);
        pos.push(x, y, z);
      }
    }
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iy * (nx + 1) + ix;
        const b = a + 1;
        const c = a + nx + 1;
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const cavity = new THREE.BufferGeometry();
    cavity.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cavity.setIndex(idx);
    cavity.computeVertexNormals();
    p.iron.push(cavity);
    // Solid steel under-skirt bridging cavity to loco body behind
    p.iron.push(box(-0.78, 0.78, -0.78, -0.35, 1.5, 4.2));
  }
  // 11 sculpted vertical brass Art Deco radiator grille blades curving smoothly down the prow
  for (let r = -5; r <= 5; r++) {
    const frac = r / 5;
    const segs = 9;
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs;
      const t1 = (k + 1) / segs;
      const y0 = 0.60 - t0 * 1.32;
      const y1 = 0.60 - t1 * 1.32;
      const x0 = frac * prowW(y0) * 0.90;
      const x1 = frac * prowW(y1) * 0.90;
      const z0 = prowZ(y0) + Math.pow(Math.abs(frac), 1.6) * (0.48 + t0 * 1.38) - 0.032;
      const z1 = prowZ(y1) + Math.pow(Math.abs(frac), 1.6) * (0.48 + t1 * 1.38) - 0.032;
      const thick = r === 0 ? 0.044 : 0.022;
      const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
      const blade = new THREE.BoxGeometry(thick, len + 0.015, r === 0 ? 0.095 : 0.068);
      const dir = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      blade.applyQuaternion(quat);
      blade.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      p.gold.push(blade);
    }
  }
  // Sculpted slotted lower cowcatcher / pilot apron hovering 0.24 m over the rail top (-1.1)
  p.iron.push(bevelStripZ(-0.92, 0.92, -0.86, -0.70, 0.56, 2.2, 0.04, 0.5));
  p.gold.push(box(-0.95, 0.95, -0.72, -0.685, 0.52, 0.68)); // crisp prow bumper lip
  for (let b = -4; b <= 4; b++) {
    const xb = b * 0.20;
    p.iron.push(box(xb - 0.02, xb + 0.02, -0.88, -0.60, 0.54 + Math.abs(b) * 0.14, 0.70 + Math.abs(b) * 0.14));
  }
  // Brass coupler knuckle recess
  p.iron.push(box(-0.14, 0.14, -0.78, -0.58, 0.36, 0.62));

  // Brushed Fluted Art Deco Lower Side Skirts wrapping locomotive flank (starts where shroud reaches y = -0.26)
  {
    const fSkirt = locoFlankGrid(3.5, 23.95, -0.26, 0.42, 0.032, 20, 2, (_iz, iy, z) => [z * 0.75, iy]);
    p.fluted.push(fSkirt, mirrorX(fSkirt));
    // Crisp chamfered brass trim rails bounding the fluted loco skirt
    const topLip = speedLine(0.435, 0.04, 0.038, 3.5);
    const botLip = speedLine(-0.26, 0.04, 0.036, 3.5);
    p.gold.push(topLip, mirrorX(topLip), botLip, mirrorX(botLip));
  }

  // Upper gold speed lines converging with the nose + side cooling louver slats hugging the curved shroud
  for (const y of [0.78, 1.04, 1.3]) {
    const r = speedLine(y, 0.048, 0.026, 0.55);
    p.gold.push(r, mirrorX(r));
  }
  // Contoured recessed dark backing panel & solid 3D brass slats (follow locoX superellipse flush!)
  {
    const back = locoFlankSlab(8.9, 13.5, 1.56, 2.30, 0.0, 0.015, 4, 4);
    p.iron.push(back, mirrorX(back));
    for (const y of [1.62, 1.74, 1.86, 1.98, 2.10, 2.22]) {
      const slat = locoFlankSlab(9.0, 13.4, y, y + 0.026, 0.008, 0.036, 4, 1);
      p.gold.push(slat, mirrorX(slat));
    }
  }

  // Parallax interior-mapped cab windows + solid 3D contoured brass frames flush with the curved shroud
  const cabPairs: readonly (readonly [number, number])[] = [[14.8, 17.3], [17.8, 20.3]];
  cabPairs.forEach(([a, b], idx) => {
    const wR = locoFlankGrid(a, b, 1.76, 2.54, 0.016, 6, 3, (iz, iy) => [iz, iy], { seed: 100 + idx * 7, depth: 2.0 });
    const wL = locoFlankGrid(a, b, 1.76, 2.54, 0.016, 6, 3, (iz, iy) => [iz, iy], { seed: 130 + idx * 7, depth: 2.0 });
    p.windows.push(wR, mirrorX(wL));
    const bot = locoFlankSlab(a - 0.055, b + 0.055, 1.705, 1.76, 0.0, 0.042, 4, 1);
    const top = locoFlankSlab(a - 0.055, b + 0.055, 2.54, 2.595, 0.0, 0.042, 4, 1);
    const fr = locoFlankSlab(a - 0.055, a, 1.705, 2.595, 0.0, 0.042, 1, 4);
    const bk = locoFlankSlab(b, b + 0.055, 1.705, 2.595, 0.0, 0.042, 1, 4);
    p.gold.push(bot, mirrorX(bot), top, mirrorX(top), fr, mirrorX(fr), bk, mirrorX(bk));
  });

  // Recessed locomotive exhaust stack shroud & roof cooling hatches
  p.iron.push(bevelStripZ(-0.46, 0.46, ROOF - 0.08, ROOF + 0.14, 9.5, 13.6, 0.04, 0.5));
  p.iron.push(bevelStripZ(-0.34, 0.34, ROOF - 0.05, ROOF + 0.18, 10.1, 11.4, 0.05, 0.5));
  p.iron.push(bevelStripZ(-0.34, 0.34, ROOF - 0.05, ROOF + 0.18, 11.9, 13.1, 0.05, 0.5));

  // Driving wheels (flanged rim + brass hub + counterweight boss), coupling rods, leading bogie
  for (const s of [-1, 1]) {
    const x = s * WHEEL_X;
    for (const z of [13.5, 17, 20.5]) {
      p.iron.push(xCyl(0.95, 0.12, x, RAIL.topY + 0.95, z, 40));
      p.iron.push(xCyl(0.99, 0.035, x - s * 0.05, RAIL.topY + 0.95, z, 36)); // flange
      p.gold.push(xCyl(0.22, 0.20, x + s * 0.03, RAIL.topY + 0.95, z, 18));
      p.gold.push(xCyl(0.84, 0.025, x + s * 0.06, RAIL.topY + 0.95, z, 32)); // polished rim highlight
    }
    p.gold.push(box(x + s * 0.11 - 0.035, x + s * 0.11 + 0.035, RAIL.topY + 0.95 - 0.54, RAIL.topY + 0.95 - 0.42, 13.4, 20.6));
    for (const z of [3.4, 5.1]) {
      p.iron.push(xCyl(0.5, 0.11, x, RAIL.topY + 0.5, z, 28));
      p.iron.push(xCyl(0.535, 0.03, x - s * 0.045, RAIL.topY + 0.5, z, 24));
    }
  }
  p.iron.push(xCyl(0.06, 1.5, 0, RAIL.topY + 0.5, 3.4, 10), xCyl(0.06, 1.5, 0, RAIL.topY + 0.5, 5.1, 10));
  for (const z of [13.5, 17, 20.5]) p.iron.push(xCyl(0.08, 1.5, 0, RAIL.topY + 0.95, z, 10));
  p.iron.push(bevelStripZ(-0.88, 0.88, -0.78, -0.58, 2.75, 5.8, 0.03, 0.5));
  p.iron.push(bevelStripZ(-0.82, 0.82, -0.82, -0.52, 8.2, 12.2, 0.04, 0.5));
}

function buildGrandCar(p: Parts, z0: number, tail: boolean, index: number): void {
  const L = STREAMLINER_CAR_LENGTH;
  const g = emptyParts();
  const rings: number[][] = [carRing(0), carRing(tail ? 20.5 : L)];
  if (tail) {
    for (let i = 1; i <= 10; i++) {
      const s = (i / 10) * 0.85;
      rings.push(carRing(20.5 + 4.5 * (s / 0.85), Math.pow(1 - Math.pow(s, 2.2), 0.55)));
    }
  }
  pushPaint(g, loft(rings));
  pushPaint(g, cap(rings[0]!, false));
  pushPaint(g, cap(rings[rings.length - 1]!, true));

  const zEnd = tail ? 20.4 : 24.85;
  const windowCount = tail ? 8 : 9;
  const doorCs = tail ? [CAR_DOOR_LOCAL_Z[0]] : CAR_DOOR_LOCAL_Z;

  for (const s of [-1, 1]) {
    const gx = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
    const dirSign = s;

    // Sculpted Brushed Fluted Art Deco Lower Side Skirts (split cleanly around vestibule doorways!)
    const skirtCut: [number, number][] = [];
    let cur = 0.08;
    for (const c of [...doorCs].sort((a, b) => a - b)) {
      const a = c - CAR_DOOR_WIDTH / 2 - 0.08;
      const b = c + CAR_DOOR_WIDTH / 2 + 0.08;
      if (a - cur > 0.12) skirtCut.push([cur, a]);
      cur = b;
    }
    if (zEnd - cur > 0.12) skirtCut.push([cur, zEnd]);
    for (const [sa, sb] of skirtCut) {
      const xIn = dirSign > 0 ? W - 0.01 : -(W + 0.046);
      const xOut = dirSign > 0 ? W + 0.046 : -(W - 0.01);
      if (dirSign > 0) g.fluted.push(bevelStripZ(xIn, xOut, -0.26, 0.39, sa, sb, 0.014, 0.72));
      else g.fluted.push(mirrorX(bevelStripZ(W - 0.01, W + 0.046, -0.26, 0.39, sa, sb, 0.014, 0.72)));
      // Bottom skirt brass lip rail
      g.gold.push(box(...gx(W - 0.01, W + 0.042), -0.285, -0.25, sa, sb));
    }

    // Double belt brass mouldings, sill line & upper roofline drip rail
    g.gold.push(box(...gx(W - 0.01, W + 0.046), 0.39, 0.445, 0.12, zEnd));
    g.gold.push(box(...gx(W - 0.01, W + 0.036), 0.485, 0.525, 0.12, zEnd));
    g.gold.push(box(...gx(W - 0.01, W + 0.034), 0.875, 0.91, 0.12, zEnd));
    g.gold.push(box(...gx(W - 0.01, W + 0.034), 2.135, 2.175, 0.12, zEnd));
    g.gold.push(box(...gx(W - 0.01, W + 0.030), 2.34, 2.38, 0.08, zEnd)); // cant-rail rain gutter

    // Real 3D parallax interior-mapped carriage windows inside stepped brass frames & dark gasket reveals
    for (let i = 0; i < windowCount; i++) {
      const zc = 2.9 + i * 2.35;
      const seed = index * 37 + i * 11 + (s > 0 ? 1 : 213);
      g.windows.push(grandWindowQuad(s, zc, 1.4, 1.18, 1.52, seed, 2.6, 0.014));
      const y0 = 0.93;
      const y1 = 2.11;
      const t = 0.056;
      const zl = zc - 0.7;
      const zr = zc + 0.7;
      // Dark inner gasket reveal behind glass frame edge for crisp depth separation
      g.iron.push(
        box(...gx(W - 0.005, W + 0.024), y0 - 0.018, y0 + 0.012, zl - 0.018, zr + 0.018),
        box(...gx(W - 0.005, W + 0.024), y1 - 0.012, y1 + 0.018, zl - 0.018, zr + 0.018),
        box(...gx(W - 0.005, W + 0.024), y0, y1, zl - 0.018, zl + 0.012),
        box(...gx(W - 0.005, W + 0.024), y0, y1, zr - 0.012, zr + 0.018),
      );
      // Outer stepped Art Deco brass window surround with projecting sill drip ledge
      g.gold.push(
        box(...gx(W - 0.01, W + 0.052), y0 - t, y0 - 0.008, zl - t - 0.015, zr + t + 0.015),
        box(...gx(W - 0.01, W + 0.044), y1 + 0.008, y1 + t, zl - t - 0.01, zr + t + 0.01),
        box(...gx(W - 0.01, W + 0.040), y0 - 0.008, y1 + 0.008, zl - t, zl - 0.004),
        box(...gx(W - 0.01, W + 0.040), y0 - 0.008, y1 + 0.008, zr + 0.004, zr + t),
      );
    }

    // Real sculpted vestibule passenger doorways aligned EXACTLY to PLATFORM_SAFETY.sisterDoorOffsets!
    const half = CAR_DOOR_WIDTH / 2;
    for (const c of doorCs) {
      const a = c - half;
      const b = c + half;
      // Dark iron recessed doorway pocket border & ribbed brass boarding threshold sill
      g.iron.push(
        box(...gx(W - 0.01, W + 0.020), -0.02, 2.18, a - 0.055, a - 0.005),
        box(...gx(W - 0.01, W + 0.020), -0.02, 2.18, b + 0.005, b + 0.055),
        box(...gx(W - 0.01, W + 0.022), 2.14, 2.22, a - 0.055, b + 0.055),
        box(...gx(W - 0.01, W + 0.028), -0.26, 0.02, a - 0.06, b + 0.06), // lower steel boarding step apron
      );
      // Warm threshold step light recessed beneath doorway sill
      const stepGlow = new THREE.PlaneGeometry(CAR_DOOR_WIDTH * 0.72, 0.05);
      const su = stepGlow.getAttribute('uv');
      for (let i = 0; i < su.count; i++) su.setXY(i, 0.8 + su.getX(i) * 0.16, 0.1 + su.getY(i) * 0.3);
      stepGlow.rotateY((s * Math.PI) / 2);
      stepGlow.translate(s * (W + 0.032), -0.01, c);
      g.glow.push(stepGlow);

      // Outer chamfered brass doorway frame & header lintel + raised brass kick threshold
      g.gold.push(
        box(...gx(W - 0.01, W + 0.048), 0.02, 0.085, a - 0.05, b + 0.05),
        box(...gx(W - 0.01, W + 0.050), 2.13, 2.21, a - 0.065, b + 0.065),
        box(...gx(W - 0.01, W + 0.044), 0.02, 2.14, a - 0.05, a),
        box(...gx(W - 0.01, W + 0.044), 0.02, 2.14, b, b + 0.05),
        box(...gx(W - 0.01, W + 0.032), 0.085, 2.13, c - 0.016, c + 0.016), // center split weather-strip
      );
      // Double-leaf recessed kick-plates + lit vestibule interior-mapped narrow windows
      for (const [za, zb] of [[a + 0.08, c - 0.04], [c + 0.04, b - 0.08]] as const) {
        g.gold.push(
          box(...gx(W - 0.008, W + 0.024), 0.14, 0.42, za, zb), // polished lower brass kick-plate
          box(...gx(W - 0.008, W + 0.022), 0.56, 0.90, za + 0.02, zb - 0.02),
          // Window bezel around narrow door pane
          box(...gx(W - 0.008, W + 0.030), 1.07, 1.11, za - 0.02, zb + 0.02),
          box(...gx(W - 0.008, W + 0.030), 1.99, 2.03, za - 0.02, zb + 0.02),
          box(...gx(W - 0.008, W + 0.030), 1.07, 2.03, za - 0.02, za + 0.012),
          box(...gx(W - 0.008, W + 0.030), 1.07, 2.03, zb - 0.012, zb + 0.02),
        );
        // Negative seed => glowing warm open-vestibule depth inside door window!
        g.windows.push(grandWindowQuad(s, (za + zb) / 2, zb - za - 0.03, 0.88, 1.55, -(index * 13 + 7 + (s > 0 ? 0 : 100)), 1.6, 0.014));
      }
      // Sculpted tubular exterior vertical brushed-brass grab-handles mounted on standoffs beside BOTH sides of door!
      for (const sz of [-1, 1]) {
        const hz = sz < 0 ? a - 0.09 : b + 0.09;
        g.gold.push(
          yCyl(0.016, 0.016, 0.98, s * (W + 0.088), 1.24, hz, 12),
          box(...gx(W + 0.01, W + 0.092), 0.76, 0.79, hz - 0.02, hz + 0.02),
          box(...gx(W + 0.01, W + 0.092), 1.70, 1.73, hz - 0.02, hz + 0.02),
          // Inner leaf brass pull-bars
          yCyl(0.013, 0.013, 0.24, s * (W + 0.056), 1.06, c + sz * 0.095, 10),
        );
      }
    }

    // Crisp embossed brass GRAND MERIDIAN LIMITED letterboard
    const lw = 8.4;
    const lq = new THREE.PlaneGeometry(lw, lw * (128 / 2048));
    lq.rotateY((s * Math.PI) / 2);
    lq.translate(s * (W + 0.022), 0.70, tail ? 10.6 : 12.5);
    g.letters.push(lq);
  }

  // Sculpted Roof Clerestory Spine, Hatches & Torpedo Ventilators
  g.iron.push(bevelStripZ(-0.42, 0.42, ROOF - 0.06, ROOF + 0.075, 0.9, tail ? 19.6 : L - 0.9, 0.04, 0.5));
  const ventZs = tail ? [3.8, 7.6, 11.4, 15.2, 18.4] : [3.8, 7.6, 11.4, 15.2, 19.0, 22.0];
  for (const vz of ventZs) {
    // Centerline streamlined torpedo ventilator
    const vt = new THREE.SphereGeometry(0.16, 12, 8);
    vt.scale(0.85, 0.65, 2.2);
    vt.translate(0, ROOF + 0.14, vz);
    g.iron.push(vt);
    g.iron.push(yCyl(0.08, 0.11, 0.12, 0, ROOF + 0.07, vz, 10));
    // Twin outboard mushroom cowl vents
    for (const sx of [-0.78, 0.78]) {
      g.iron.push(yCyl(0.13, 0.06, 0.07, sx, ROOF - 0.02, vz + 0.9, 12));
      g.iron.push(yCyl(0.10, 0.13, 0.045, sx, ROOF + 0.03, vz + 0.9, 12));
    }
  }

  // Detailed Commonwealth-style 4-wheel bogies (flanged wheels, coil springs, bolsters, brake beams) + underbelly equipment boxes
  const bz: [number, number][] = tail ? [[3.6, 5.0], [15.2, 16.6]] : [[3.6, 5.0], [20.0, 21.4]];
  for (const pair of bz) {
    for (const s of [-1, 1]) {
      for (const z of pair) {
        g.iron.push(xCyl(0.46, 0.12, s * WHEEL_X, RAIL.topY + 0.46, z, 28));
        g.iron.push(xCyl(0.495, 0.03, s * (WHEEL_X - 0.05), RAIL.topY + 0.46, z, 24));
      }
      // Sideframe casting + axle-box caps + helical coil spring cylinders
      const xF = s * 0.88;
      g.iron.push(box(xF - 0.045, xF + 0.045, -0.86, -0.58, pair[0] - 0.25, pair[1] + 0.25));
      for (const z of pair) g.iron.push(box(xF - 0.07, xF + 0.07, -0.74, -0.56, z - 0.14, z + 0.14));
      const midZ = (pair[0] + pair[1]) / 2;
      for (const oz of [-0.14, 0.14]) g.iron.push(yCyl(0.085, 0.085, 0.24, xF, -0.70, midZ + oz, 10));
    }
    for (const z of pair) g.iron.push(xCyl(0.055, 1.5, 0, RAIL.topY + 0.46, z, 10));
    g.iron.push(bevelStripZ(-0.96, 0.96, -0.78, -0.60, pair[0] - 0.24, pair[1] + 0.24, 0.03, 0.5));
  }
  // Underbody battery/HVAC boxes keeping the undercarriage solid between bogies
  const midLo = tail ? 7.2 : 8.2;
  const midHi = tail ? 13.0 : 16.8;
  g.iron.push(bevelStripZ(-1.05, 1.05, -0.86, -0.55, midLo, midHi, 0.04, 0.4));
  // Inter-car knuckle coupler stubs
  g.iron.push(box(-0.14, 0.14, -0.74, -0.56, -0.42, 0.05));
  if (!tail) g.iron.push(box(-0.14, 0.14, -0.74, -0.56, L - 0.05, L + 0.42));

  // Observation Tail (Car 5): curved wrap-around rear glazing + rear platform apron + illuminated drumhead
  if (tail) {
    for (const s of [-1, 1]) {
      const bayA = tailCurvedWindow(s, 20.65, 22.05, 901 + index + (s > 0 ? 0 : 10));
      const bayB = tailCurvedWindow(s, 22.25, 23.60, 911 + index + (s > 0 ? 0 : 10));
      const bayC = tailCurvedWindow(s, 23.80, 24.72, 921 + index + (s > 0 ? 0 : 10));
      g.windows.push(bayA.glass, bayB.glass, bayC.glass);
      g.gold.push(...bayA.frame, ...bayB.frame, ...bayC.frame);
    }

    const cy = CAR_CY;
    const zT = 25.0;
    // Solid steel observation end deck apron supporting the brass railing (zero floating!)
    g.iron.push(bevelStripZ(-0.90, 0.90, -0.30, 0.04, 24.65, zT + 0.50, 0.03, 0.5));
    g.gold.push(box(-0.92, 0.92, 0.02, 0.055, zT + 0.46, zT + 0.52)); // brass deck nosing

    // Backlit circular Art Deco brass tail drumhead emblem + stepped mounting bezel + struts
    const dh = new THREE.CircleGeometry(0.49, 48);
    const u = dh.getAttribute('uv');
    for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * 0.5);
    dh.translate(0, cy + 0.06, zT + 0.16);
    g.glow.push(dh);

    const rimOut = new THREE.TorusGeometry(0.515, 0.048, 12, 48);
    rimOut.translate(0, cy + 0.06, zT + 0.13);
    const rimIn = new THREE.TorusGeometry(0.48, 0.022, 10, 44);
    rimIn.translate(0, cy + 0.06, zT + 0.175);
    g.gold.push(rimOut, rimIn);
    g.iron.push(zCyl(0.51, 0.51, 0.14, 0, cy + 0.06, zT + 0.06, 36));
    g.gold.push(
      box(-0.04, 0.04, cy - 0.52, cy - 0.40, zT - 0.08, zT + 0.14),
      box(-0.24, -0.18, cy - 0.36, cy - 0.28, zT - 0.08, zT + 0.14),
      box(0.18, 0.24, cy - 0.36, cy - 0.28, zT - 0.08, zT + 0.14),
    );

    // Art Deco observation deck brass railing with turned vertical stanchions
    const rTop = 0.72;
    const rMid = 0.38;
    const zR = zT + 0.46;
    g.gold.push(
      box(-0.84, 0.84, rTop - 0.028, rTop + 0.028, zR - 0.028, zR + 0.028),
      box(-0.84, 0.84, rMid - 0.018, rMid + 0.018, zR - 0.018, zR + 0.018),
      box(-0.84, -0.80, rTop - 0.028, rTop + 0.028, zT - 0.08, zR + 0.02),
      box(0.80, 0.84, rTop - 0.028, rTop + 0.028, zT - 0.08, zR + 0.02),
      box(-0.84, -0.80, rMid - 0.018, rMid + 0.018, zT - 0.08, zR),
      box(0.80, 0.84, rMid - 0.018, rMid + 0.018, zT - 0.08, zR),
    );
    for (const sx of [-0.82, -0.54, -0.27, 0, 0.27, 0.54, 0.82]) {
      g.gold.push(yCyl(0.02, 0.024, rTop, sx, rTop / 2, zR, 10));
    }
    // Exposed rear knuckle coupler
    g.iron.push(box(-0.14, 0.14, -0.45, -0.26, zT + 0.32, zT + 0.66));
  }

  for (const k of Object.keys(g) as (keyof Parts)[]) {
    for (const geo of g[k]) {
      geo.translate(0, 0, z0);
      p[k].push(geo);
    }
  }
}

// ------------------------------------------------------------------------------------------------ articulation rig (exact 6-bone match to 0230869)
export interface VehicleDef {
  readonly start: number;
  readonly end: number;
  readonly centre: number;
  readonly bogieA: number;
  readonly bogieB: number;
}

export const STREAMLINER_VEHICLES: readonly VehicleDef[] = (() => {
  const v: VehicleDef[] = [{ start: 0, end: STREAMLINER_LOCO_LENGTH, centre: STREAMLINER_LOCO_LENGTH / 2, bogieA: 4.25, bogieB: 17 }];
  for (let i = 0; i < STREAMLINER_CAR_COUNT; i++) {
    const s0 = STREAMLINER_LOCO_LENGTH + STREAMLINER_GAP + i * (STREAMLINER_CAR_LENGTH + STREAMLINER_GAP);
    const tail = i === STREAMLINER_CAR_COUNT - 1;
    v.push({
      start: s0,
      end: s0 + STREAMLINER_CAR_LENGTH,
      centre: s0 + STREAMLINER_CAR_LENGTH / 2,
      bogieA: s0 + 4.3,
      bogieB: tail ? s0 + 15.9 : s0 + 20.7,
    });
  }
  return v;
})();
const NBONES = STREAMLINER_VEHICLES.length;

function addSkin(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position');
  const idx = new Uint16Array(pos.count * 4);
  const wgt = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    let b0 = 0;
    let b1 = 0;
    let w1 = 0;
    let found = -1;
    for (let k = 0; k < NBONES; k++) {
      const v = STREAMLINER_VEHICLES[k]!;
      if (z >= v.start - 1e-6 && z <= v.end + 1e-6) {
        found = k;
        break;
      }
    }
    if (found >= 0) b0 = found;
    else if (z < 0) b0 = 0;
    else if (z > STREAMLINER_VEHICLES[NBONES - 1]!.end) b0 = NBONES - 1;
    else {
      for (let k = 0; k + 1 < NBONES; k++) {
        const a = STREAMLINER_VEHICLES[k]!;
        const c = STREAMLINER_VEHICLES[k + 1]!;
        if (z > a.end && z < c.start) {
          b0 = k;
          b1 = k + 1;
          w1 = (z - a.end) / (c.start - a.end);
          break;
        }
      }
    }
    idx[i * 4] = b0;
    idx[i * 4 + 1] = b1;
    wgt[i * 4] = 1 - w1;
    wgt[i * 4 + 1] = w1;
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(wgt, 4));
}

export interface RigPoint {
  x: number;
  y: number;
  z: number;
}
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _off = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _pa: RigPoint = { x: 0, y: 0, z: 0 };
const _pb: RigPoint = { x: 0, y: 0, z: 0 };

/**
 * Pose every vehicle from its two bogie points on the track. `sample(d, out)` writes the rail-top point of the track at
 * distance d from the NOSE (world). Vehicle position = bogie midpoint-consistent, yaw / pitch from the bogie chord.
 */
export function poseStreamliner(g: THREE.Group, sample: (d: number, out: RigPoint) => void): void {
  const bones = g.userData.bones as THREE.Bone[];
  for (let k = 0; k < NBONES; k++) {
    const v = STREAMLINER_VEHICLES[k]!;
    sample(v.bogieA, _pa);
    sample(v.bogieB, _pb);
    _a.set(_pa.x, _pa.y, _pa.z);
    _b.set(_pb.x, _pb.y, _pb.z);
    _b.sub(_a);
    const len = _b.length();
    if (len < 1e-6) continue;
    _b.divideScalar(len);
    const yaw = Math.atan2(_b.x, _b.z);
    const pitch = Math.asin(Math.max(-1, Math.min(1, _b.y)));
    _e.set(-pitch, yaw, 0);
    _q.setFromEuler(_e);
    _off.set(0, RAIL.topY, v.bogieA - v.centre).applyQuaternion(_q);
    const bone = bones[k]!;
    bone.position.set(_pa.x - _off.x, _pa.y - _off.y, _pa.z - _off.z);
    bone.quaternion.copy(_q);
  }
}

// ------------------------------------------------------------------------------------------------ kit cache & builders
interface StreamlinerKit {
  geos: Record<string, THREE.BufferGeometry>;
  paint: THREE.MeshPhysicalMaterial[];
  mats: Record<string, THREE.Material>;
  drawOrder: { key: string; order: number }[];
}
let kitCache: StreamlinerKit | null = null;

function safeLibMat(ctx: BuildContext, name: 'trainPaint' | 'trainGold'): PBRMaterial | null {
  try {
    return ctx.materials.get(name);
  } catch {
    return null;
  }
}

function getClassicKit(ctx: BuildContext): StreamlinerKit {
  const p = emptyParts();
  buildClassicLoco(p);
  p.bellows.push(pleatedBellows(STREAMLINER_LOCO_LENGTH, STREAMLINER_LOCO_LENGTH + STREAMLINER_GAP));
  for (let i = 0; i < STREAMLINER_CAR_COUNT; i++) {
    const z0 = STREAMLINER_LOCO_LENGTH + STREAMLINER_GAP + i * (STREAMLINER_CAR_LENGTH + STREAMLINER_GAP);
    buildClassicCar(p, z0, i === STREAMLINER_CAR_COUNT - 1, i);
    if (i < STREAMLINER_CAR_COUNT - 1) p.bellows.push(pleatedBellows(z0 + STREAMLINER_CAR_LENGTH, z0 + STREAMLINER_CAR_LENGTH + STREAMLINER_GAP));
  }
  const shadowQuad = new THREE.PlaneGeometry(4.9, STREAMLINER_LENGTH + 4, 1, STREAMLINER_LENGTH + 4);
  shadowQuad.rotateX(-Math.PI / 2);
  shadowQuad.translate(0, RAIL.topY + 0.05, STREAMLINER_LENGTH / 2);

  const geos: Record<string, THREE.BufferGeometry> = {
    paint: weld(merge(p.paint)),
    gold: weld(merge(p.gold)),
    iron: weld(merge(p.iron)),
    bellows: weld(merge(p.bellows)),
    windows: weld(merge(p.windows)),
    letters: weld(merge(p.letters)),
    glow: weld(merge(p.glow)),
    shadow: shadowQuad,
  };
  for (const g of Object.values(geos)) addSkin(g);

  const libPaint = safeLibMat(ctx, 'trainPaint') as THREE.MeshPhysicalMaterial | null;
  const paintBase = libPaint
    ? libPaint.clone()
    : new THREE.MeshPhysicalMaterial({ color: 0x0a0a0c, metalness: 0.15, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.04 });
  const paint = CLASSIC_LIVERY_COLORS.map((c, i) => {
    const m = paintBase.clone();
    m.name = `trainPaint-${CLASSIC_LIVERY_NAMES[i]}`;
    m.color.set(c);
    return m;
  });
  paintBase.dispose();

  const libGold = safeLibMat(ctx, 'trainGold');
  const gold = libGold
    ? libGold
    : new THREE.MeshStandardMaterial({ name: 'trainGold', color: 0xd9a93a, metalness: 1, roughness: 0.24 });

  const decal = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const;
  return {
    geos,
    paint,
    mats: {
      gold,
      iron: new THREE.MeshStandardMaterial({ name: 'trainIron', color: 0x1b1a19, metalness: 0.75, roughness: 0.5 }),
      bellows: new THREE.MeshStandardMaterial({ name: 'trainBellows', color: 0x181513, roughness: 0.92, metalness: 0 }),
      windows: new THREE.MeshStandardMaterial({
        name: 'trainWindows',
        color: 0x0a0604,
        roughness: 0.25,
        metalness: 0,
        emissive: 0xffffff,
        emissiveMap: classicWindowAtlas(),
        emissiveIntensity: 1.55,
        ...decal,
      }),
      glow: new THREE.MeshStandardMaterial({
        name: 'trainGlow',
        color: 0x050403,
        emissive: 0xffffff,
        emissiveMap: classicGlowAtlas(),
        emissiveIntensity: 2.6,
      }),
      letters: Object.assign(
        new THREE.MeshStandardMaterial({
          name: 'trainLetters',
          map: classicLettersTexture('GRAND MERIDIAN LIMITED'),
          transparent: true,
          depthWrite: false,
          metalness: 0.6,
          roughness: 0.35,
          ...decal,
          polygonOffsetFactor: -4,
        }),
        { userData: { noGlassMask: true } },
      ),
      shadow: Object.assign(
        new THREE.MeshBasicMaterial({
          name: 'trainContactShadow',
          map: contactShadowTexture(),
          color: 0x000000,
          transparent: true,
          depthWrite: false,
          opacity: 1,
        }),
        { userData: { noGlassMask: true } },
      ),
    },
    drawOrder: [
      { key: 'paint', order: 0 },
      { key: 'gold', order: 0 },
      { key: 'iron', order: 0 },
      { key: 'bellows', order: 0 },
      { key: 'windows', order: 0 },
      { key: 'glow', order: 0 },
      { key: 'letters', order: 1 },
      { key: 'shadow', order: 0 },
    ],
  };
}

function getGrandKit(ctx: BuildContext): StreamlinerKit {
  const p = emptyParts();
  buildGrandLoco(p);
  p.bellows.push(pleatedBellows(STREAMLINER_LOCO_LENGTH, STREAMLINER_LOCO_LENGTH + STREAMLINER_GAP));
  for (let i = 0; i < STREAMLINER_CAR_COUNT; i++) {
    const z0 = STREAMLINER_LOCO_LENGTH + STREAMLINER_GAP + i * (STREAMLINER_CAR_LENGTH + STREAMLINER_GAP);
    buildGrandCar(p, z0, i === STREAMLINER_CAR_COUNT - 1, i);
    if (i < STREAMLINER_CAR_COUNT - 1) p.bellows.push(pleatedBellows(z0 + STREAMLINER_CAR_LENGTH, z0 + STREAMLINER_CAR_LENGTH + STREAMLINER_GAP));
  }
  const shadowQuad = new THREE.PlaneGeometry(5.1, STREAMLINER_LENGTH + 4, 1, STREAMLINER_LENGTH + 4);
  shadowQuad.rotateX(-Math.PI / 2);
  shadowQuad.translate(0, RAIL.topY + 0.05, STREAMLINER_LENGTH / 2);

  const geos: Record<string, THREE.BufferGeometry> = {
    paint: weld(merge(p.paint)),
    fluted: weld(merge(p.fluted)),
    gold: weld(merge(p.gold)),
    iron: weld(merge(p.iron)),
    bellows: weld(merge(p.bellows)),
    windows: weld(mergeWindows(p.windows)),
    lens: weld(merge(p.lens)),
    glow: weld(merge(p.glow)),
    letters: weld(merge(p.letters)),
    shadow: shadowQuad,
  };
  for (const g of Object.values(geos)) addSkin(g);

  // Pure shed/sky PMREM reflections — zero tagHallEnv on exterior train materials!
  const bodyRough = grandBodyRoughnessMap(KEEL, ROOF);
  const brushNorm = grandBrushNormalMap(128);
  const paint = GRAND_LIVERIES.map(
    (spec) =>
      new THREE.MeshPhysicalMaterial({
        name: `streamlinerPaint-${spec.name}`,
        map: grandLiveryColorMap(KEEL, ROOF, spec.bands, Boolean(spec.brushed)),
        roughnessMap: bodyRough,
        normalMap: spec.brushed ? brushNorm : null,
        normalScale: new THREE.Vector2(spec.brushed ? 0.35 : 0, spec.brushed ? 0.35 : 0),
        color: 0xffffff,
        metalness: spec.metalness,
        roughness: spec.roughness,
        clearcoat: spec.clearcoat,
        clearcoatRoughness: spec.clearcoatRoughness,
        envMapIntensity: spec.envMapIntensity,
      }),
  );

  const flutedMaps = grandFlutedMaps();
  const fluted = new THREE.MeshPhysicalMaterial({
    name: 'streamlinerFlutedTrim',
    map: flutedMaps.color,
    normalMap: flutedMaps.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: flutedMaps.roughness,
    color: 0xffffff,
    metalness: 0.94,
    roughness: 0.32,
    clearcoat: 0.25,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.18,
  });

  const gold = new THREE.MeshPhysicalMaterial({
    name: 'streamlinerBrassTrim',
    color: 0xdfb155,
    metalness: 1.0,
    roughness: 0.21,
    clearcoat: 0.35,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.2,
  });

  const iron = new THREE.MeshStandardMaterial({
    name: 'streamlinerForgedIron',
    color: 0x2a2726,
    metalness: 0.72,
    roughness: 0.46,
    envMapIntensity: 0.9,
  });

  const bellows = new THREE.MeshStandardMaterial({
    name: 'streamlinerBellows',
    color: 0x1c1816,
    roughness: 0.88,
    metalness: 0,
  });

  const roomCube = buildCompartmentCubemap(ctx.renderer);
  const windows = makeStreamlinerWindowMaterial(roomCube, 0.78);

  const lens = new THREE.MeshPhysicalMaterial({
    name: 'streamlinerHeadlampLens',
    color: 0xeef2f4,
    metalness: 0,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    ior: 1.52,
    envMapIntensity: 1.75,
  });

  const glow = new THREE.MeshStandardMaterial({
    name: 'streamlinerGlowEmblems',
    color: 0x050403,
    emissive: 0xffffff,
    emissiveMap: grandGlowAtlas(),
    emissiveIntensity: 2.35,
    roughness: 0.32,
    metalness: 0.1,
  });

  const decal = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 } as const;
  const letters = new THREE.MeshStandardMaterial({
    name: 'streamlinerBrassLetters',
    map: grandLettersTexture('GRAND MERIDIAN LIMITED'),
    transparent: true,
    depthWrite: false,
    metalness: 0.85,
    roughness: 0.24,
    envMapIntensity: 1.15,
    ...decal,
  });
  letters.userData.noGlassMask = true;

  const shadow = new THREE.MeshBasicMaterial({
    name: 'streamlinerContactShadow',
    map: contactShadowTexture(),
    color: 0x000000,
    transparent: true,
    depthWrite: false,
    opacity: 1,
  });
  shadow.userData.noGlassMask = true;

  return {
    geos,
    paint,
    mats: { fluted, gold, iron, bellows, windows, lens, glow, letters, shadow },
    drawOrder: [
      { key: 'paint', order: 0 },
      { key: 'fluted', order: 0 },
      { key: 'gold', order: 0 },
      { key: 'iron', order: 0 },
      { key: 'bellows', order: 0 },
      { key: 'windows', order: 0 },
      { key: 'glow', order: 0 },
      { key: 'lens', order: 1 },
      { key: 'letters', order: 1 },
      { key: 'shadow', order: 0 },
    ],
  };
}

function getKit(ctx: BuildContext): StreamlinerKit {
  if (!kitCache) kitCache = IS_GRAND ? getGrandKit(ctx) : getClassicKit(ctx);
  return kitCache;
}

/** Build one articulated streamliner sharing one 6-bone skeleton. Keep the returned group at the world origin. */
export function buildStreamliner(ctx: BuildContext, livery = 0): THREE.Group {
  const kit = getKit(ctx);
  const g = new THREE.Group();
  g.name = IS_GRAND ? 'streamlinerGrand' : 'streamlinerClassic';
  const bones: THREE.Bone[] = [];
  for (let k = 0; k < NBONES; k++) {
    const b = new THREE.Bone();
    b.name = `vehicle${k}`;
    g.add(b);
    bones.push(b);
  }
  const inverses = STREAMLINER_VEHICLES.map((v) => new THREE.Matrix4().makeTranslation(0, 0, -v.centre));
  const skeleton = new THREE.Skeleton(bones, inverses);

  let paintMesh: THREE.SkinnedMesh | null = null;
  for (const { key, order } of kit.drawOrder) {
    const mat =
      key === 'paint'
        ? kit.paint[((livery % STREAMLINER_LIVERY_COUNT) + STREAMLINER_LIVERY_COUNT) % STREAMLINER_LIVERY_COUNT]!
        : kit.mats[key]!;
    const m = new THREE.SkinnedMesh(kit.geos[key]!, mat);
    m.bind(skeleton, new THREE.Matrix4());
    m.frustumCulled = false; // rest-pose bounds do not track posed bone positions
    m.castShadow = false; // moving trains never bake into the static sun shadow map
    m.userData.noShadow = true; // lighting.finalize catch-all must not re-enable shadows
    m.receiveShadow = key !== 'shadow' && key !== 'lens';
    m.renderOrder = order;
    g.add(m);
    if (key === 'paint') paintMesh = m;
  }

  g.userData.paintMesh = paintMesh;
  g.userData.kit = kit;
  g.userData.bones = bones;
  return g;
}

export function setStreamlinerLivery(g: THREE.Group, livery: number): void {
  const kit = g.userData.kit as StreamlinerKit;
  const idx = ((Math.floor(livery) % STREAMLINER_LIVERY_COUNT) + STREAMLINER_LIVERY_COUNT) % STREAMLINER_LIVERY_COUNT;
  (g.userData.paintMesh as THREE.SkinnedMesh).material = kit.paint[idx]!;
}
