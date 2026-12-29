import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLAGSHIP, FLAGSHIP_DOORS, PLATFORM_SAFETY as PS } from '../../layout';
import { box, plain } from '../shed/common';
import type { DoorSpec } from './parts';

/**
 * Restored Grandeur upstairs platform barrier families (`hallVersion === 'grand'` only).
 * Pure geometry builders (no DOM, safe inside the farm worker) produce local-frame runs along +z
 * (x = 0 is the barrier line, y = 0 is platform floor top, `trackSide` is +1 when the track lies on +x
 * and -1 when it lies on -x). Classic (`?hall=classic`) never imports or executes this module.
 *
 * Three architectural tiers:
 *  - 'F': Ocean-liner low pier curb & bronze yacht rail (0.78 m) with monumental ceremonial portals at the 3 doors.
 *  - 'A': Classical sunlit heritage glass barrier (1.25 m) — cream marble plinth, urn finials, walnut & gilt rail, brass studs.
 *  - 'C': Tall protective windbreak glass barrier (1.85 m) — verde-marble, riveted cast iron, glowing timetable totems.
 */
export type BarrierTier = 'F' | 'A' | 'C';

export interface GrandParts {
  limestone: THREE.BufferGeometry[];
  cream: THREE.BufferGeometry[];
  verde: THREE.BufferGeometry[];
  bronze: THREE.BufferGeometry[];
  gilt: THREE.BufferGeometry[];
  iron: THREE.BufferGeometry[];
  walnut: THREE.BufferGeometry[];
  opal: THREE.BufferGeometry[];
  timetable: THREE.BufferGeometry[];
  glassClear: THREE.BufferGeometry[];
  glassTint: THREE.BufferGeometry[];
}

export const GRAND_PART_KEYS = [
  'limestone', 'cream', 'verde', 'bronze', 'gilt', 'iron', 'walnut', 'opal', 'timetable', 'glassClear', 'glassTint',
] as const;

export const emptyGrandParts = (): GrandParts => ({
  limestone: [], cream: [], verde: [], bronze: [], gilt: [], iron: [], walnut: [], opal: [], timetable: [], glassClear: [], glassTint: [],
});

/** Height of each tier's horizontal rail/cornice (m). */
export const TIER_HEIGHT: Record<BarrierTier, number> = {
  F: 0.78,
  A: 1.25,
  C: 1.85,
};

/** Exact Atrium portico crown chandelier mounting offset from `edgeX` toward the platform (m). */
export const ATRIUM_PORTICO = {
  depthTrack: 0.22,   // |x| = 3.23 (0.23 m clear of Flagship hull at |x| = 3.00)
  depthPlat: 1.10,    // |x| = 4.55 (clear of lectern at |x| = 6.05 and stanchions at |dz| = 1.55)
  springY: 3.00,
  archR: 2.00,        // inner soffit crown y = 5.00
  bossBottomY: 4.95,  // exact anchor Y for plat:atrium_chandelier top mounting rosette
  chandelierOffset: 0.60, // platform-side offset from edgeX -> |x| = 4.05 (0.30 m clear of hull for 1.5 m wide fixture)
} as const;

/** Box along z with end caps removed (buried inside adjacent posts). */
function railZ(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  const g = box(lo, hi, y0, y1, z0, z1);
  g.setIndex(Array.from(g.getIndex()!.array).slice(0, 24));
  g.clearGroups();
  return g;
}

/** Signed x-axis box helper (`a`, `b` can be in either order). */
function sbox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  return box(Math.min(x0, x1), Math.max(x0, x1), y0, y1, Math.min(z0, z1), Math.max(z0, z1));
}

function lathe(pts: readonly (readonly [number, number])[], x: number, y0: number, z: number, seg = 12): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.translate(x, y0, z);
  return g;
}

function glassPane(x: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(z1 - z0, y1 - y0);
  g.rotateY(Math.PI / 2);
  g.translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** Semicircular arch ring extruded along x in [xLo, xHi], springing from `cy` centred at `cz`. */
function archRing(x0: number, x1: number, cy: number, cz: number, rIn: number, rOut: number, seg = 28): THREE.BufferGeometry {
  const xLo = Math.min(x0, x1);
  const xHi = Math.max(x0, x1);
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, Math.PI, false);
  s.lineTo(-rIn, 0);
  s.absarc(0, 0, rIn, Math.PI, 0, true);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: xHi - xLo, bevelEnabled: false, curveSegments: seg });
  g.rotateY(Math.PI / 2); // local (x, y, z) -> (z, y, -x), depth spans world +x
  g.translate(xLo, cy, cz);
  return g;
}

/** Semicircular solid disc/tympanum extruded along x (for glazed fanlights). */
function fanlightDisc(x: number, cy: number, cz: number, r: number, seg = 24): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, Math.PI, false);
  s.closePath();
  const g = new THREE.ShapeGeometry(s, seg);
  g.rotateY(Math.PI / 2);
  g.translate(x, cy, cz);
  return g;
}

/** Radial bar from radius r0 to r1 at angle theta (0 = +z, pi/2 = +y, pi = -z), spanning x0..x1. */
function archSpoke(x0: number, x1: number, cy: number, cz: number, r0: number, r1: number, theta: number, thick: number): THREE.BufferGeometry {
  const xLo = Math.min(x0, x1);
  const xHi = Math.max(x0, x1);
  const len = r1 - r0;
  const g = new THREE.BoxGeometry(xHi - xLo, thick, len);
  const rm = (r0 + r1) / 2;
  g.rotateX(-theta);
  g.translate((xLo + xHi) / 2, cy + Math.sin(theta) * rm, cz + Math.cos(theta) * rm);
  return g;
}

/** Box rotated around X in YZ plane, centred at radius `r`, angle `theta` (0 = +z, pi/2 = +y). */
function archTangentBlock(x0: number, x1: number, cy: number, cz: number, r: number, theta: number, radThick: number, arcLen: number): THREE.BufferGeometry {
  const xLo = Math.min(x0, x1);
  const xHi = Math.max(x0, x1);
  const g = new THREE.BoxGeometry(xHi - xLo, radThick, arcLen);
  g.rotateX(Math.PI / 2 - theta);
  g.translate((xLo + xHi) / 2, cy + Math.sin(theta) * r, cz + Math.cos(theta) * r);
  return g;
}

/** Timetable plate with UVs mapped directly onto one quadrant of the 2x2 atlas (`tile` 0..3). */
function timetablePlate(x: number, y0: number, y1: number, z0: number, z1: number, faceSign: 1 | -1, tile: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(z1 - z0, y1 - y0);
  g.rotateY(faceSign > 0 ? Math.PI / 2 : -Math.PI / 2);
  g.translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
  const col = tile % 2;
  const row = Math.floor(tile / 2); // 0 = top row of canvas -> v in [0.5, 1.0]
  const u0 = col * 0.5;
  const v0 = row === 0 ? 0.5 : 0.0;
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
  return g;
}

// =================================================================================================
// TIER F: Ocean-liner low pier curb, yacht bronze rail, recessed edge channel & ceremonial portals
// =================================================================================================
const F_H = TIER_HEIGHT.F; // 0.78
const F_CURB = 0.32;
const F_RAIL_Y = 0.725;
const F_STANCHION_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0], [0.044, 0], [0.036, 0.028], [0.024, 0.06], [0.021, 0.21],
  [0.017, 0.36], [0.024, 0.382], [0.016, 0.405], [0.03, 0.445], [0.001, 0.49],
];

function fStanchion(p: GrandParts, t: 1 | -1, z: number, endPost: boolean): void {
  const cx = -0.03 * t; // sits cleanly over the curb centre, leaving track leaf plane +0.115 clear
  p.bronze.push(sbox(cx - 0.046, cx + 0.046, F_CURB, F_CURB + 0.028, z - 0.046, z + 0.046));
  p.bronze.push(lathe(F_STANCHION_PROFILE, cx, F_CURB + 0.022, z, endPost ? 10 : 7));
  p.gilt.push(sbox(cx - 0.028, cx + 0.028, F_CURB + 0.38, F_CURB + 0.40, z - 0.028, z + 0.028));
  if (endPost) p.gilt.push(lathe([[0.028, 0], [0.036, 0.022], [0.026, 0.05], [0.001, 0.065]], cx, F_H + 0.002, z, 8));
}

function fBay(p: GrandParts, t: 1 | -1, z0: number, z1: number, skipStartPost = false, skipEndPost = false): void {
  const a = skipStartPost ? z0 : z0 + 0.028;
  const b = skipEndPost ? z1 : z1 - 0.028;
  if (b - a < 0.08) return;
  const cx = -0.03 * t;
  // Honed limestone/travertine pier curb, recessed toward platform so sliding leaf clears track face (+0.070 max)
  p.limestone.push(railZ(-0.135 * t, 0.07 * t, -0.02, F_CURB - 0.05, z0, z1));
  // Bevelled projecting cap
  p.limestone.push(railZ(-0.155 * t, 0.076 * t, F_CURB - 0.05, F_CURB, z0, z1));
  // Warm gilt brass base flashing and shadow-reveal trim beneath the cap
  p.gilt.push(railZ(-0.141 * t, 0.073 * t, 0.0, 0.026, z0, z1));
  p.gilt.push(railZ(-0.144 * t, 0.074 * t, F_CURB - 0.062, F_CURB - 0.049, z0, z1));
  // Slim bronze yacht handrail + gilt top crown bead
  p.bronze.push(railZ(cx - 0.032, cx + 0.032, F_RAIL_Y, F_H - 0.008, z0, z1));
  p.gilt.push(railZ(cx - 0.026, cx + 0.026, F_H - 0.008, F_H + 0.004, z0, z1));
  // Bottom glass channel & clear bevelled safety pane
  p.gilt.push(railZ(cx - 0.015, cx + 0.015, F_CURB, F_CURB + 0.022, a, b));
  p.glassClear.push(glassPane(cx, F_CURB + 0.024, F_RAIL_Y - 0.016, a + (skipStartPost ? 0 : 0.006), b - (skipEndPost ? 0 : 0.006)));
  // Yacht-style gilt glass clamps near corners
  const clampZ = b - a > 0.6 ? [a + 0.14, b - 0.14] : [(a + b) / 2];
  for (const cz of clampZ) {
    p.gilt.push(sbox(cx - 0.019, cx + 0.019, F_CURB + 0.04, F_CURB + 0.085, cz - 0.022, cz + 0.022));
    p.gilt.push(sbox(cx - 0.019, cx + 0.019, F_RAIL_Y - 0.062, F_RAIL_Y - 0.018, cz - 0.022, cz + 0.022));
  }
}

function fFixedSegment(p: GrandParts, t: 1 | -1, s0: number, s1: number, skipStartPost = false, skipEndPost = false): void {
  const len = s1 - s0;
  if (len < 0.25) return;
  const n = Math.max(1, Math.round(len / 2.2));
  for (let i = 0; i <= n; i++) {
    if ((i === 0 && skipStartPost) || (i === n && skipEndPost)) continue;
    fStanchion(p, t, s0 + (len * i) / n, i === 0 || i === n);
  }
  for (let i = 0; i < n; i++) fBay(p, t, s0 + (len * i) / n, s0 + (len * (i + 1)) / n, i === 0 && skipStartPost, i === n - 1 && skipEndPost);
}

/** Low honed limestone threshold sill + bronze sliding guide track across a Flagship door opening. */
function fOpeningSill(p: GrandParts, t: 1 | -1, zc: number, half: number): void {
  const a = zc - half;
  const b = zc + half;
  p.limestone.push(sbox(-0.14 * t, 0.15 * t, -0.02, 0.042, a, b));
  p.gilt.push(sbox(-0.146 * t, 0.156 * t, 0.036, 0.045, a, b));
  // Slim sliding track guide centred under the leaf plane at t * 0.115
  p.bronze.push(sbox(t * 0.095, t * 0.135, 0.045, 0.056, a, b));
}

/** Fluted vertical bronze pilaster shaft on a stone pedestal (leaves leaf pocket [t*0.085, t*0.155] clear below y=0.84!). */
function addFlutedPier(p: GrandParts, x0: number, x1: number, z0: number, z1: number, yBase: number, yCap: number, platSign: 1 | -1, flutedFaceZ = false): void {
  const xLo = Math.min(x0, x1);
  const xHi = Math.max(x0, x1);
  const zLo = Math.min(z0, z1);
  const zHi = Math.max(z0, z1);
  const zm = (zLo + zHi) / 2;
  const zw = zHi - zLo;
  // Limestone pedestal base + bevelled plinth cap
  p.limestone.push(box(xLo, xHi, -0.02, yBase - 0.06, zLo, zHi));
  p.limestone.push(box(xLo - 0.025, xHi + 0.025, yBase - 0.06, yBase, zLo - 0.025, zHi + 0.025));
  p.gilt.push(box(xLo - 0.028, xHi + 0.028, 0.0, 0.035, zLo - 0.028, zHi + 0.028));
  p.gilt.push(box(xLo - 0.03, xHi + 0.03, yBase, yBase + 0.028, zLo - 0.03, zHi + 0.03));
  // Core bronze shaft
  p.bronze.push(box(xLo + 0.015, xHi - 0.015, yBase + 0.028, yCap - 0.16, zLo + 0.015, zHi - 0.015));
  // Three proud flutes along platform-facing X face
  const fx = platSign > 0 ? xHi - 0.015 : xLo + 0.015;
  const fOut = fx + platSign * 0.024;
  for (let k = -1; k <= 1; k++) {
    const fz = zm + k * (zw * 0.27);
    p.bronze.push(sbox(fx, fOut, yBase + 0.08, yCap - 0.22, fz - 0.038, fz + 0.038));
  }
  if (flutedFaceZ) {
    for (const s of [-1, 1]) {
      const faceZ = s > 0 ? zHi - 0.015 : zLo + 0.015;
      p.bronze.push(sbox(xLo + 0.06, xHi - 0.06, yBase + 0.08, yCap - 0.22, faceZ, faceZ + s * 0.022));
    }
  }
  // Gilt necking collar + stepped Beaux-Arts capital
  p.gilt.push(box(xLo - 0.015, xHi + 0.015, yCap - 0.18, yCap - 0.145, zLo - 0.015, zHi + 0.015));
  p.bronze.push(box(xLo - 0.025, xHi + 0.025, yCap - 0.145, yCap - 0.055, zLo - 0.025, zHi + 0.025));
  p.gilt.push(box(xLo - 0.04, xHi + 0.04, yCap - 0.055, yCap, zLo - 0.04, zHi + 0.04));
}

/** Wall-mounted warm opal sconce globe on scrolled bronze bracket (zero real light). */
function addSconce(p: GrandParts, xMount: number, y: number, z: number, dirX: 1 | -1, r: number): void {
  const reach = r * 1.45;
  const cx = xMount + dirX * reach;
  // Backplate + collar
  p.gilt.push(sbox(xMount, xMount + dirX * 0.022, y - 0.14, y + 0.14, z - 0.065, z + 0.065));
  // Arm + lower cup
  p.bronze.push(sbox(xMount, cx, y - 0.09, y - 0.06, z - 0.016, z + 0.016));
  p.bronze.push(sbox(cx - 0.018, cx + 0.018, y - 0.09, y - r * 0.65, z - 0.018, z + 0.018));
  p.gilt.push(lathe([[0.016, 0], [r * 0.72, 0.022], [r * 0.78, 0.04], [r * 0.62, 0.048]], cx, y - r * 0.92, z, 12));
  // Opal globe + finial tip
  const globe = new THREE.SphereGeometry(r, 12, 10);
  globe.translate(cx, y + 0.015, z);
  p.opal.push(globe);
  p.gilt.push(lathe([[r * 0.25, 0], [r * 0.1, 0.032], [0.001, 0.048]], cx, y + r + 0.008, z, 8));
}

/** Monumental Grand Atrium coffered barrel-vaulted Beaux-Arts boarding portal (~5.4 m tall + crest). */
function buildAtriumPortal(p: GrandParts, t: 1 | -1, zc: number, half: number): void {
  const plat = -t as 1 | -1;
  const xTrack = t * ATRIUM_PORTICO.depthTrack; // 0.22 (0.23 m clear of hull)
  const xPlat = plat * ATRIUM_PORTICO.depthPlat; // -1.10 * t (|x| = 4.55)
  const xLo = Math.min(xTrack, xPlat);
  const xHi = Math.max(xTrack, xPlat);
  const springY = ATRIUM_PORTICO.springY; // 3.00
  const rIn = ATRIUM_PORTICO.archR; // 2.00

  fOpeningSill(p, t, zc, half);

  for (const s of [-1, 1] as const) {
    const zIn = zc + s * half;         // inner clear face at +-2.00
    const zOut = zc + s * (half + 0.74); // outer face at +-2.74
    const zLo = Math.min(zIn, zOut);
    const zHi = Math.max(zIn, zOut);

    // 1. Barrier-line pilaster (platform side of sliding leaf plane: stops at t * 0.080!)
    addFlutedPier(p, t * 0.075, plat * 0.34, zIn, zOut, 0.76, springY, plat, true);
    // 2. Slim track-side outer fascia cheek (starts at t * 0.160, leaving [0.080..0.160] leaf pocket open!)
    p.bronze.push(sbox(t * 0.162, t * 0.222, -0.02, springY, zLo, zHi));
    p.gilt.push(sbox(t * 0.16, t * 0.228, 0.0, 0.032, zLo - 0.015, zHi + 0.015));
    // Bridge header sealing above the leaf pocket (y >= 0.86 — well above 0.78 m sliding leaves!)
    p.bronze.push(sbox(t * 0.075, t * 0.165, 0.86, springY, zLo + 0.01, zHi - 0.01));

    // 3. Outer platform-edge pilaster forming the projecting 1.32 m portico
    addFlutedPier(p, plat * 0.72, xPlat, zIn, zOut, 0.76, springY, plat, true);

    // 4. Airy side-wall infill between inner & outer pilasters: limestone dado + glazed lancet window + bronze cornice
    const midX0 = plat * 0.34;
    const midX1 = plat * 0.72;
    p.limestone.push(sbox(midX0, midX1, -0.02, 0.70, zLo + 0.08, zHi - 0.08));
    p.gilt.push(sbox(midX0, midX1, 0.70, 0.74, zLo + 0.06, zHi - 0.06));
    p.bronze.push(sbox(midX0, midX1, 2.74, springY, zLo + 0.04, zHi - 0.04));
    // Side glazing + slim bronze mullion cross
    const gz = (zLo + zHi) / 2;
    const gSide = new THREE.PlaneGeometry(Math.abs(midX1 - midX0) - 0.06, 1.94);
    gSide.translate((midX0 + midX1) / 2, 1.74, gz);
    p.glassClear.push(gSide);
    p.bronze.push(sbox(midX0, midX1, 1.72, 1.76, gz - 0.018, gz + 0.018));
    const midXM = (midX0 + midX1) / 2;
    p.bronze.push(sbox(midXM - 0.02, midXM + 0.02, 0.74, 2.74, gz - 0.02, gz + 0.02));

    // 5. Flanking entablature cornice & attic parapet shoulder wrapping the portico piers
    p.bronze.push(sbox(xLo - 0.04, xHi + 0.04, springY, springY + 0.28, zLo - 0.05, zHi + 0.05));
    p.gilt.push(sbox(xLo - 0.06, xHi + 0.06, springY + 0.28, springY + 0.34, zLo - 0.07, zHi + 0.07));
    p.limestone.push(sbox(xLo + 0.02, xHi - 0.02, springY + 0.34, springY + 0.50, zLo + 0.06, zHi - 0.06));
    // Pier urn finial atop outer corners
    const fx = plat * 0.92;
    const fz = zc + s * (half + 0.42);
    p.gilt.push(lathe([
      [0.001, 0], [0.09, 0], [0.095, 0.04], [0.055, 0.09], [0.11, 0.18], [0.125, 0.26], [0.09, 0.35], [0.105, 0.38], [0.06, 0.42], [0.025, 0.48], [0.001, 0.52],
    ], fx, springY + 0.50, fz, 12));

    // 6. Warm opal sconce globes on the platform face of the outer piers + bronze rosette boss on inner jamb
    addSconce(p, xPlat, 2.25, zc + s * (half + 0.37), plat, 0.115);
    p.gilt.push(sbox(plat * 0.50, plat * 0.56, 2.15, 2.25, zIn - s * 0.022, zIn));
  }

  // Semicircular barrel vault shell (r = 2.13..2.40) + crisp coffered ribs underneath (r = 2.00..2.14)
  p.bronze.push(archRing(xLo, xHi, springY, zc, rIn + 0.13, rIn + 0.40, 32));
  // 5 transverse bronze arch ribs dividing the soffit into 4 coffered bays
  const nTrans = 5;
  for (let i = 0; i < nTrans; i++) {
    const rx = xLo + ((xHi - xLo - 0.09) * i) / (nTrans - 1);
    p.bronze.push(archRing(rx, rx + 0.09, springY, zc, rIn, rIn + 0.14, 32));
  }
  // Longitudinal ribs dividing the arch arc into 8 coffers
  for (let j = 1; j < 8; j++) {
    const th = (Math.PI * j) / 8;
    p.bronze.push(archTangentBlock(xLo + 0.02, xHi - 0.02, springY, zc, rIn + 0.068, th, 0.136, 0.07));
  }
  // Gilt coffer rosette bosses inside each bay
  for (let i = 0; i < nTrans - 1; i++) {
    const bx = xLo + ((xHi - xLo) * (i + 0.5)) / (nTrans - 1);
    for (let j = 0; j < 8; j++) {
      const th = (Math.PI * (j + 0.5)) / 8;
      p.gilt.push(archTangentBlock(bx - 0.045, bx + 0.045, springY, zc, rIn + 0.115, th, 0.028, 0.09));
    }
  }

  // Moulded gilt archivolt bands + radial voussoir crown trims on both platform-side and track-side faces
  for (const fx of [xPlat, xTrack]) {
    const dir = fx === xPlat ? plat : t;
    p.gilt.push(archRing(fx, fx + dir * 0.032, springY, zc, rIn - 0.01, rIn + 0.065, 32));
    p.gilt.push(archRing(fx, fx + dir * 0.045, springY, zc, rIn + 0.35, rIn + 0.44, 32));
    // Projecting gilded keystone & meridian crest cartouche (crown y = 5.00..5.72)
    p.gilt.push(box(Math.min(fx, fx + dir * 0.095), Math.max(fx, fx + dir * 0.095), springY + rIn - 0.04, springY + rIn + 0.56, zc - 0.22, zc + 0.22));
    p.bronze.push(box(Math.min(fx, fx + dir * 0.075), Math.max(fx, fx + dir * 0.075), springY + rIn + 0.02, springY + rIn + 0.50, zc - 0.17, zc + 0.17));
    p.gilt.push(lathe([[0.001, 0], [0.14, 0.03], [0.16, 0.08], [0.11, 0.15], [0.05, 0.20], [0.001, 0.24]], fx + dir * 0.05, springY + rIn + 0.48, zc, 10));
    // Gilded side accent medallions flanking the keystone
    for (const s of [-1, 1]) {
      for (const ang of [Math.PI * 0.36, Math.PI * 0.22]) {
        const th = s > 0 ? ang : Math.PI - ang;
        p.gilt.push(archTangentBlock(fx, fx + dir * 0.055, springY, zc, rIn + 0.21, th, 0.07, 0.07));
      }
    }
  }
  // Subtle curved gilt crest cap unifying the crown spine along X
  p.gilt.push(sbox(xLo, xHi, springY + rIn + 0.39, springY + rIn + 0.46, zc - 0.08, zc + 0.08));

  // Exact chandelier hanger boss at crown (x = plat * 0.60, y = 4.95, z = zc -> FW [-4.05, 4.95, 296.60], FE [+4.05, 4.95, 296.60])
  const chanX = plat * ATRIUM_PORTICO.chandelierOffset;
  p.gilt.push(sbox(chanX - 0.045, chanX + 0.045, ATRIUM_PORTICO.bossBottomY, springY + rIn + 0.04, zc - 0.045, zc + 0.045));
  p.bronze.push(lathe([[0.001, 0], [0.15, 0.01], [0.17, 0.035], [0.12, 0.06], [0.08, 0.08]], chanX, ATRIUM_PORTICO.bossBottomY, zc, 16));
  p.gilt.push(lathe([[0.001, 0], [0.10, 0.005], [0.115, 0.022], [0.07, 0.032]], chanX, ATRIUM_PORTICO.bossBottomY, zc, 14));
}

/** Guest ceremonial boarding portal (~3.62 m tall + crest, glazed arched transom fanlight). */
function buildGuestPortal(p: GrandParts, t: 1 | -1, zc: number, half: number): void {
  const plat = -t as 1 | -1;
  const xTrack = t * 0.21;
  const xPlat = plat * 0.30;
  const xLo = Math.min(xTrack, xPlat);
  const xHi = Math.max(xTrack, xPlat);
  const entY = 2.52;
  const springY = 2.74;

  fOpeningSill(p, t, zc, half);

  for (const s of [-1, 1] as const) {
    const zIn = zc + s * half;
    const zOut = zc + s * (half + 0.38);
    const zLo = Math.min(zIn, zOut);
    const zHi = Math.max(zIn, zOut);
    // Main platform-side pilaster (stops at t * 0.078 so sliding leaf clears pocket!)
    addFlutedPier(p, t * 0.075, xPlat, zIn, zOut, 0.62, entY, plat, false);
    // Track-side outer cheek clearing pocket [0.08..0.16]
    p.bronze.push(sbox(t * 0.162, xTrack, -0.02, entY, zLo, zHi));
    p.gilt.push(sbox(t * 0.16, xTrack + t * 0.008, 0.0, 0.03, zLo - 0.012, zHi + 0.012));
    p.bronze.push(sbox(t * 0.075, t * 0.165, 0.86, entY, zLo + 0.01, zHi - 0.01));
    // Warm opal sconce globe on platform face
    addSconce(p, xPlat, 2.02, (zLo + zHi) / 2, plat, 0.085);
  }

  // Moulded entablature beam spanning across opening
  const zMinAll = zc - half - 0.42;
  const zMaxAll = zc + half + 0.42;
  p.bronze.push(sbox(xLo - 0.02, xHi + 0.02, entY, springY - 0.05, zMinAll, zMaxAll));
  p.gilt.push(sbox(xLo - 0.04, xHi + 0.04, springY - 0.05, springY, zMinAll - 0.03, zMaxAll + 0.03));

  // Arched glazed transom fanlight (inner r = 0.72, outer ring r = 0.88 -> crown y = 3.62 m!)
  const rIn = half - 0.08;
  const rOut = half + 0.08;
  p.bronze.push(archRing(xLo + 0.03, xHi - 0.03, springY, zc, rIn, rOut, 24));
  p.gilt.push(archRing(xPlat, xPlat + plat * 0.025, springY, zc, rOut - 0.04, rOut + 0.03, 24));
  p.gilt.push(archRing(xTrack, xTrack + t * 0.025, springY, zc, rOut - 0.04, rOut + 0.03, 24));
  p.glassClear.push(fanlightDisc((xLo + xHi) / 2, springY, zc, rIn + 0.01, 20));
  // Radial fanlight spokes & inner ring
  p.bronze.push(archRing((xLo + xHi) / 2 - 0.018, (xLo + xHi) / 2 + 0.018, springY, zc, rIn * 0.36, rIn * 0.43, 18));
  for (let k = 1; k <= 5; k++) {
    const th = (Math.PI * k) / 6;
    p.bronze.push(archSpoke((xLo + xHi) / 2 - 0.016, (xLo + xHi) / 2 + 0.016, springY, zc, rIn * 0.36, rIn, th, 0.024));
  }
  // Gilded keystone crest
  p.gilt.push(sbox(xLo - 0.02, xHi + 0.02, springY + rIn + 0.01, springY + rOut + 0.16, zc - 0.09, zc + 0.09));
}

/** Flush chamfered gilt-brass channel bezels flanking the Flagship edge light strip at local x = -0.35 * t. */
function addFlagshipEdgeChannel(p: GrandParts, t: 1 | -1, zStart: number, zEnd: number, doors: readonly DoorSpec[]): void {
  const cx = -0.35 * t;
  // Break cleanly across the Atrium carpet runner (atriumZ +- 1.24) so oxblood wool lies flat over the slot
  const atrium = doors.find((d) => d.half >= 1.5);
  const segs: [number, number][] = atrium
    ? [[zStart, atrium.z - 1.24], [atrium.z + 1.24, zEnd]]
    : [[zStart, zEnd]];
  for (const [z0, z1] of segs) {
    if (z1 - z0 < 0.1) continue;
    // Recessed dark bronze well bed beneath the light strip (edgeLight shader sits at y = 0.0115)
    p.bronze.push(sbox(cx - 0.08, cx + 0.08, -0.002, 0.005, z0, z1));
    // Twin slim gilt-brass side flanges framing the 0.16 m luminous slot
    p.gilt.push(sbox(cx - 0.104, cx - 0.078, 0.0, 0.013, z0, z1));
    p.gilt.push(sbox(cx + 0.078, cx + 0.104, 0.0, 0.013, z0, z1));
  }
}

function buildRunF(p: GrandParts, a: number, b: number, doors: readonly DoorSpec[], t: 1 | -1): void {
  let cursor = a;
  let prevPortalEnd = false;
  for (const d of doors) {
    const isAtrium = d.half >= 1.5;
    const pierW = isAtrium ? 0.74 : 0.38;
    const segEnd = d.z - d.half - pierW;
    fFixedSegment(p, t, cursor, segEnd, prevPortalEnd, true);
    if (isAtrium) buildAtriumPortal(p, t, d.z, d.half);
    else buildGuestPortal(p, t, d.z, d.half);
    cursor = d.z + d.half + pierW;
    prevPortalEnd = true;
  }
  fFixedSegment(p, t, cursor, b, prevPortalEnd, false);
  if (doors.length > 0) addFlagshipEdgeChannel(p, t, Math.max(a, 108), Math.min(b, PS.flagshipZMax - 0.25), doors);
}

// =================================================================================================
// TIER A: Classical Sunlit Heritage Beaux-Arts Glass Barrier (1.25 m, cream marble, urns, walnut)
// =================================================================================================
const A_H = TIER_HEIGHT.A; // 1.25
const A_PLINTH = 0.36;
const A_RAIL_Y = 1.15;
const A_URN_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0], [0.046, 0], [0.026, 0.03], [0.06, 0.082],
  [0.042, 0.128], [0.048, 0.14], [0.018, 0.155], [0.001, 0.168],
];

function aPost(p: GrandParts, z: number, jamb: boolean): void {
  const w = jamb ? 0.064 : 0.05;
  p.cream.push(box(-w - 0.028, w + 0.028, -0.02, 0.08, z - w - 0.028, z + w + 0.028));
  p.gilt.push(box(-w - 0.032, w + 0.032, 0.08, 0.102, z - w - 0.032, z + w + 0.032));
  p.cream.push(box(-w - 0.018, w + 0.018, 0.102, A_PLINTH + 0.02, z - w - 0.018, z + w + 0.018));
  p.bronze.push(box(-w * 0.85, w * 0.85, A_PLINTH + 0.02, A_RAIL_Y, z - w * 0.85, z + w * 0.85));
  // Subtle flute ribs on both faces
  for (const s of [-1, 1]) {
    p.gilt.push(box(-w * 0.92, w * 0.92, A_PLINTH + 0.08, A_RAIL_Y - 0.08, z + s * (w * 0.45) - 0.008, z + s * (w * 0.45) + 0.008));
  }
  p.gilt.push(box(-w - 0.012, w + 0.012, A_PLINTH + 0.01, A_PLINTH + 0.04, z - w - 0.012, z + w + 0.012));
  p.gilt.push(box(-w - 0.016, w + 0.016, A_RAIL_Y - 0.02, A_H, z - w - 0.016, z + w + 0.016));
  p.gilt.push(lathe(A_URN_PROFILE, 0, A_H, z, 8));
}

function aCornerSpandrel(p: GrandParts, y: number, z: number, dy: 1 | -1, dz: 1 | -1): void {
  // Diagonal gilt filigree bracket + tiny corner rosette
  const bar = new THREE.BoxGeometry(0.016, 0.014, 0.14);
  bar.rotateX(dy * dz * (Math.PI / 4));
  bar.translate(0, y + dy * 0.055, z + dz * 0.055);
  p.gilt.push(bar);
  p.gilt.push(box(-0.012, 0.012, y + dy * 0.022 - 0.012, y + dy * 0.022 + 0.012, z + dz * 0.022 - 0.012, z + dz * 0.022 + 0.012));
}

function aBay(p: GrandParts, z0: number, z1: number): void {
  const a = z0 + 0.038;
  const b = z1 - 0.038;
  if (b - a < 0.08) return;
  const gy0 = A_PLINTH + 0.022;
  const gy1 = A_RAIL_Y - 0.022;
  // Cream marble plinth + stepped foot + gilt trim + moulded cap
  p.cream.push(railZ(-0.084, 0.084, -0.02, 0.08, a, b));
  p.gilt.push(railZ(-0.09, 0.09, 0.08, 0.10, a, b));
  p.cream.push(railZ(-0.068, 0.068, 0.10, A_PLINTH - 0.04, a, b));
  p.cream.push(railZ(-0.082, 0.082, A_PLINTH - 0.04, A_PLINTH, a, b));
  p.gilt.push(railZ(-0.086, 0.086, A_PLINTH, A_PLINTH + 0.018, a, b));
  // Warm walnut & gilt moulded top rail
  p.gilt.push(railZ(-0.048, 0.048, A_RAIL_Y - 0.02, A_RAIL_Y + 0.012, a, b));
  p.walnut.push(railZ(-0.056, 0.056, A_RAIL_Y + 0.012, A_H - 0.014, a, b));
  p.gilt.push(railZ(-0.044, 0.044, A_H - 0.014, A_H, a, b));
  // Clear bevelled glass + centre slim gilt glazing bar + hairline frame + 4 gilt corner spandrel brackets
  p.glassClear.push(glassPane(0, gy0, gy1, a, b));
  const zm = (a + b) / 2;
  p.gilt.push(box(-0.012, 0.012, gy0, gy1, zm - 0.01, zm + 0.01));
  const ins = 0.055;
  const th = 0.009;
  p.gilt.push(railZ(-0.011, 0.011, gy0 + ins, gy0 + ins + th, a + ins, b - ins));
  p.gilt.push(railZ(-0.011, 0.011, gy1 - ins - th, gy1 - ins, a + ins, b - ins));
  p.gilt.push(box(-0.011, 0.011, gy0 + ins, gy1 - ins, a + ins, a + ins + th));
  p.gilt.push(box(-0.011, 0.011, gy0 + ins, gy1 - ins, b - ins - th, b - ins));
  if (b - a > 0.55) {
    aCornerSpandrel(p, gy0, a, 1, 1);
    aCornerSpandrel(p, gy0, b, 1, -1);
    aCornerSpandrel(p, gy1, a, -1, 1);
    aCornerSpandrel(p, gy1, b, -1, -1);
  }
}

/** Stepped brass warning-stud strip laid flush along the platform side of Island A barriers. */
function addWarningStudStrip(p: GrandParts, t: 1 | -1, z0: number, z1: number): void {
  const sx = -0.22 * t;
  p.gilt.push(sbox(sx - 0.032, sx + 0.032, 0.0, 0.007, z0, z1));
  for (let z = z0 + 0.2; z < z1 - 0.1; z += 0.42) {
    p.gilt.push(sbox(sx - 0.018, sx + 0.018, 0.007, 0.016, z - 0.018, z + 0.018));
  }
}

function buildRunA(p: GrandParts, a: number, b: number, doors: readonly DoorSpec[], t: 1 | -1): void {
  let cursor = a;
  let prevJamb = false;
  for (const d of doors) {
    const segLen = d.z - d.half - cursor;
    if (segLen >= 0.3) {
      const n = Math.max(1, Math.round(segLen / 2.35));
      for (let i = 0; i <= n; i++) aPost(p, cursor + (segLen * i) / n, (i === 0 && prevJamb) || i === n);
      for (let i = 0; i < n; i++) aBay(p, cursor + (segLen * i) / n, cursor + (segLen * (i + 1)) / n);
    }
    p.cream.push(box(-0.075, 0.075, -0.02, 0.095, d.z - d.half, d.z + d.half));
    p.gilt.push(box(-0.08, 0.08, 0.095, 0.11, d.z - d.half, d.z + d.half));
    cursor = d.z + d.half;
    prevJamb = true;
  }
  const rem = b - cursor;
  if (rem >= 0.3) {
    const n = Math.max(1, Math.round(rem / 2.35));
    for (let i = 0; i <= n; i++) aPost(p, cursor + (rem * i) / n, i === 0 && prevJamb);
    for (let i = 0; i < n; i++) aBay(p, cursor + (rem * i) / n, cursor + (rem * (i + 1)) / n);
  }
  if (doors.length > 0) addWarningStudStrip(p, t, Math.max(a, 108), b);
}

// =================================================================================================
// TIER C: Tall Overnight Sleeper Windbreak Barrier (1.85 m) + Glowing Timetable Indicator Piers
// =================================================================================================
const C_H = TIER_HEIGHT.C; // 1.85
const C_PLINTH = 0.42;
const C_TRANSOM_Y = 1.38;

function cPost(p: GrandParts, z: number, jamb: boolean): void {
  const w = jamb ? 0.068 : 0.056;
  p.iron.push(box(-w - 0.026, w + 0.026, -0.02, 0.12, z - w - 0.026, z + w + 0.026));
  p.verde.push(box(-w - 0.015, w + 0.015, 0.12, C_PLINTH - 0.03, z - w - 0.015, z + w + 0.015));
  p.iron.push(box(-w - 0.024, w + 0.024, C_PLINTH - 0.03, C_PLINTH + 0.03, z - w - 0.024, z + w + 0.024));
  p.iron.push(box(-w, w, C_PLINTH + 0.03, C_H - 0.04, z - w, z + w));
  p.iron.push(box(-w - 0.022, w + 0.022, C_TRANSOM_Y - 0.03, C_TRANSOM_Y + 0.03, z - w - 0.022, z + w + 0.022));
  p.iron.push(box(-w - 0.032, w + 0.032, C_H - 0.04, C_H + 0.025, z - w - 0.032, z + w + 0.032));
  p.gilt.push(box(-w - 0.02, w + 0.02, C_H + 0.025, C_H + 0.05, z - w - 0.02, z + w + 0.02));
  if (jamb) p.gilt.push(lathe([[0.001, 0], [0.045, 0], [0.052, 0.03], [0.04, 0.068], [0.012, 0.088], [0.001, 0.098]], 0, C_H + 0.05, z, 10));
}

function cBay(p: GrandParts, z0: number, z1: number, skipStart = false, skipEnd = false): void {
  const a = skipStart ? z0 : z0 + 0.048;
  const b = skipEnd ? z1 : z1 - 0.048;
  if (b - a < 0.08) return;
  // Riveted cast-iron & deep verde-marble plinth (0.42 m)
  p.iron.push(railZ(-0.086, 0.086, -0.02, 0.075, a, b));
  p.verde.push(railZ(-0.070, 0.070, 0.075, C_PLINTH - 0.05, a, b));
  p.gilt.push(railZ(-0.076, 0.076, C_PLINTH - 0.05, C_PLINTH - 0.035, a, b));
  p.iron.push(railZ(-0.084, 0.084, C_PLINTH - 0.035, C_PLINTH + 0.008, a, b));
  // Rivets along cast-iron kickplate
  for (let rz = a + 0.16; rz < b - 0.12; rz += 0.36) {
    p.iron.push(box(-0.096, 0.096, 0.032, 0.05, rz - 0.011, rz + 0.011));
  }
  // Horizontal transom rail + warm top cornice with aged-gilt crown bead
  p.iron.push(railZ(-0.058, 0.058, C_TRANSOM_Y - 0.028, C_TRANSOM_Y + 0.028, a, b));
  p.iron.push(railZ(-0.062, 0.062, C_H - 0.09, C_H - 0.04, a, b));
  p.iron.push(railZ(-0.078, 0.078, C_H - 0.04, C_H + 0.02, a, b));
  p.gilt.push(railZ(-0.068, 0.068, C_H + 0.02, C_H + 0.036, a, b));
  // Tall lower protective windbreak glass + Beaux-Arts multi-pane upper transom glass
  p.glassTint.push(glassPane(0, C_PLINTH + 0.008, C_TRANSOM_Y - 0.028, a, b));
  p.glassTint.push(glassPane(0, C_TRANSOM_Y + 0.028, C_H - 0.09, a, b));
  // Mullions: centre vertical mullion on lower light, 3 mullions creating 4 transom lights above
  const zm = (a + b) / 2;
  p.iron.push(box(-0.02, 0.02, C_PLINTH + 0.008, C_TRANSOM_Y - 0.028, zm - 0.016, zm + 0.016));
  const transCount = Math.max(2, Math.round((b - a) / 0.55));
  for (let i = 1; i < transCount; i++) {
    const mz = a + ((b - a) * i) / transCount;
    p.iron.push(box(-0.018, 0.018, C_TRANSOM_Y + 0.028, C_H - 0.09, mz - 0.014, mz + 0.014));
  }
}

/** Integrated glowing brass-framed carriage/timetable indicator pier on Island C (track-side clears leaf at 0.115*t). */
function cTotem(p: GrandParts, t: 1 | -1, zc: number, tileIdx: number): void {
  const hw = 0.46; // 0.92 m wide along z
  const xBack = t * 0.072; // 0.043 m clear of sliding leaf plane at t * 0.115
  const xFront = -t * 0.105;
  const xLo = Math.min(xBack, xFront);
  const xHi = Math.max(xBack, xFront);
  // Base plinth
  p.iron.push(box(xLo - 0.015, xHi + 0.015, -0.02, 0.10, zc - hw - 0.02, zc + hw + 0.02));
  p.verde.push(box(xLo, xHi, 0.10, 0.48, zc - hw, zc + hw));
  p.gilt.push(box(xLo - 0.012, xHi + 0.012, 0.48, 0.515, zc - hw - 0.015, zc + hw + 0.015));
  p.iron.push(box(xLo - 0.018, xHi + 0.018, 0.515, 0.56, zc - hw - 0.02, zc + hw + 0.02));
  // Side iron framing columns
  for (const s of [-1, 1]) {
    const pz = zc + s * (hw - 0.05);
    p.iron.push(box(xLo - 0.012, xHi + 0.012, 0.56, 1.90, pz - 0.05, pz + 0.05));
    p.gilt.push(box(xLo - 0.016, xHi + 0.016, 0.62, 1.84, pz - 0.012, pz + 0.012));
  }
  // Solid backing box inside the brass lightbox bezel
  p.iron.push(box(xLo + 0.014, xHi - 0.014, 0.56, 1.88, zc - hw + 0.09, zc + hw - 0.09));
  // Brass inner picture bezel framing both backlit plates
  for (const fx of [xLo, xHi]) {
    const d = fx === xHi ? 1 : -1;
    p.gilt.push(sbox(fx - d * 0.014, fx + d * 0.01, 0.70, 0.74, zc - 0.37, zc + 0.37));
    p.gilt.push(sbox(fx - d * 0.014, fx + d * 0.01, 1.80, 1.84, zc - 0.37, zc + 0.37));
    p.gilt.push(sbox(fx - d * 0.014, fx + d * 0.01, 0.70, 1.84, zc - 0.38, zc - 0.34));
    p.gilt.push(sbox(fx - d * 0.014, fx + d * 0.01, 0.70, 1.84, zc + 0.34, zc + 0.38));
    // Backlit CanvasTexture timetable plate (proud of backing box to prevent z-fighting)
    p.timetable.push(timetablePlate(fx + d * 0.002, 0.74, 1.80, zc - 0.34, zc + 0.34, d, tileIdx));
  }
  // Stepped cornice cap above lightbox
  p.iron.push(box(xLo - 0.025, xHi + 0.025, 1.88, 1.98, zc - hw - 0.03, zc + hw + 0.03));
  p.gilt.push(box(xLo - 0.034, xHi + 0.034, 1.98, 2.025, zc - hw - 0.04, zc + hw + 0.04));
  p.iron.push(box(xLo - 0.01, xHi + 0.01, 2.025, 2.08, zc - hw + 0.06, zc + hw - 0.06));
  // Glowing opal-glass lantern cap with bronze bars & iron cupola hood (emissive fixture only, zero real lights)
  const cx = (xLo + xHi) / 2;
  p.opal.push(lathe([[0.095, 0], [0.11, 0.09], [0.11, 0.22], [0.085, 0.26]], cx, 2.08, zc, 12));
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    p.gilt.push(box(cx + Math.cos(a) * 0.112 - 0.008, cx + Math.cos(a) * 0.112 + 0.008, 2.08, 2.34, zc + Math.sin(a) * 0.112 - 0.008, zc + Math.sin(a) * 0.112 + 0.008));
  }
  p.iron.push(lathe([[0.15, 0], [0.13, 0.04], [0.06, 0.09], [0.018, 0.13], [0.001, 0.15]], cx, 2.33, zc, 12));
  p.gilt.push(lathe([[0.022, 0], [0.018, 0.05], [0.001, 0.09]], cx, 2.47, zc, 8));
}

function cSubSegment(p: GrandParts, s0: number, s1: number, skipStart: boolean, skipEnd: boolean, jambStart: boolean, jambEnd: boolean): void {
  const len = s1 - s0;
  if (len < 0.25) return;
  const n = Math.max(1, Math.round(len / 2.4));
  for (let i = 0; i <= n; i++) {
    if ((i === 0 && skipStart) || (i === n && skipEnd)) continue;
    cPost(p, s0 + (len * i) / n, (i === 0 && jambStart) || (i === n && jambEnd));
  }
  for (let i = 0; i < n; i++) cBay(p, s0 + (len * i) / n, s0 + (len * (i + 1)) / n, i === 0 && skipStart, i === n - 1 && skipEnd);
}

function buildRunC(p: GrandParts, a: number, b: number, doors: readonly DoorSpec[], t: 1 | -1, seedOffset: number): void {
  let cursor = a;
  let prevJamb = false;
  let totemCount = seedOffset;
  const addFixedWithTotems = (s0: number, s1: number, jStart: boolean, jEnd: boolean): void => {
    const len = s1 - s0;
    if (len < 0.3) return;
    // Place glowing timetable totems roughly every 14-16 m on segments wide enough to stay well clear of door pockets
    const numTotems = doors.length > 0 && len >= 14 ? Math.max(1, Math.round(len / 15.5)) : 0;
    if (numTotems === 0) {
      cSubSegment(p, s0, s1, false, false, jStart, jEnd);
      return;
    }
    const centers: number[] = [];
    for (let k = 0; k < numTotems; k++) centers.push(s0 + (len * (k + 0.5)) / numTotems);
    let cur = s0;
    centers.forEach((tc, idx) => {
      const zL = tc - 0.46;
      const zR = tc + 0.46;
      cSubSegment(p, cur, zL, idx > 0, true, idx === 0 && jStart, false);
      cTotem(p, t, tc, (totemCount++) % 4);
      cur = zR;
    });
    cSubSegment(p, cur, s1, true, false, false, jEnd);
  };

  for (const d of doors) {
    addFixedWithTotems(cursor, d.z - d.half, prevJamb, true);
    p.verde.push(box(-0.078, 0.078, -0.02, 0.095, d.z - d.half, d.z + d.half));
    p.iron.push(box(-0.084, 0.084, 0.095, 0.112, d.z - d.half, d.z + d.half));
    cursor = d.z + d.half;
    prevJamb = true;
  }
  addFixedWithTotems(cursor, b, prevJamb, false);
}

/** Public builder for any Restored Grandeur barrier run along +z (cross-platform buffer barriers pass `doors = []`). */
export function buildGrandRun(tier: BarrierTier, a: number, b: number, doors: readonly DoorSpec[], trackSide: 1 | -1, seedOffset = 0): GrandParts {
  const p = emptyGrandParts();
  if (tier === 'F') buildRunF(p, a, b, doors, trackSide);
  else if (tier === 'A') buildRunA(p, a, b, doors, trackSide);
  else buildRunC(p, a, b, doors, trackSide, seedOffset);
  return p;
}

/** Sliding door leaf geometry matched to its platform tier (`F` low 0.78 m yacht bronze, `A` 1.25 m cream/walnut, `C` 1.85 m verde/iron). */
export interface GrandLeafParts {
  primary: THREE.BufferGeometry[]; // F: bronze, A: cream, C: verde
  frame: THREE.BufferGeometry[];   // F: gilt,   A: bronze, C: iron
  accent: THREE.BufferGeometry[];  // F: gilt,   A: walnut, C: gilt
  glass: THREE.BufferGeometry[];
}

export function buildGrandLeaf(tier: BarrierTier, halfOpen: number): GrandLeafParts {
  const hw = halfOpen / 2 - 0.004;
  const frame: THREE.BufferGeometry[] = [];
  const primary: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const th = 0.018;

  if (tier === 'F') {
    const y0 = 0.068;
    const h = F_H;
    const railY = F_RAIL_Y;
    frame.push(box(-th, th, y0, h, -hw, -hw + 0.036));
    frame.push(box(-th, th, y0, h, hw - 0.036, hw));
    frame.push(box(-th - 0.003, th + 0.003, railY, h - 0.006, -hw, hw));
    accent.push(box(-th - 0.002, th + 0.002, h - 0.006, h + 0.004, -hw, hw));
    frame.push(box(-th, th, y0, F_CURB - 0.02, -hw, hw));
    accent.push(box(-th - 0.002, th + 0.002, 0.17, 0.184, -hw + 0.036, hw - 0.036));
    accent.push(box(-th - 0.002, th + 0.002, F_CURB - 0.02, F_CURB, -hw, hw));
    const gy0 = F_CURB + 0.004;
    const gy1 = railY;
    const i0 = -hw + 0.036;
    const i1 = hw - 0.036;
    const lights = Math.max(1, Math.round((i1 - i0) / 0.95));
    const lw = (i1 - i0) / lights;
    for (let i = 0; i < lights; i++) {
      const a = i0 + i * lw;
      const b = a + lw;
      glass.push(glassPane(0, gy0, gy1, a, b));
      if (i > 0) frame.push(box(-th, th, y0, railY, a - 0.016, a + 0.016));
      accent.push(box(-0.012, 0.012, gy0 + 0.04, gy0 + 0.048, a + 0.04, b - 0.04));
      accent.push(box(-0.012, 0.012, gy1 - 0.048, gy1 - 0.04, a + 0.04, b - 0.04));
    }
    return { primary, frame, accent, glass };
  }

  if (tier === 'A') {
    const y0 = 0.12;
    const h = A_H;
    frame.push(box(-th, th, y0, A_RAIL_Y, -hw, -hw + 0.04));
    frame.push(box(-th, th, y0, A_RAIL_Y, hw - 0.04, hw));
    frame.push(box(-th, th, A_PLINTH - 0.02, A_PLINTH + 0.02, -hw, hw));
    frame.push(box(-th, th, y0, y0 + 0.024, -hw, hw));
    primary.push(box(-0.013, 0.013, y0 + 0.024, A_PLINTH - 0.02, -hw + 0.04, hw - 0.04));
    accent.push(box(-th - 0.004, th + 0.004, A_RAIL_Y, h - 0.012, -hw, hw));
    frame.push(box(-th - 0.002, th + 0.002, h - 0.012, h, -hw, hw));
    glass.push(glassPane(0, A_PLINTH + 0.02, A_RAIL_Y, -hw + 0.04, hw - 0.04));
    return { primary, frame, accent, glass };
  }

  // Tier C: tall 1.85 m verde-marble + riveted cast-iron windbreak door leaf
  const y0 = 0.12;
  const h = C_H;
  frame.push(box(-th, th, y0, h, -hw, -hw + 0.044));
  frame.push(box(-th, th, y0, h, hw - 0.044, hw));
  frame.push(box(-th - 0.004, th + 0.004, h - 0.06, h + 0.02, -hw, hw));
  accent.push(box(-th - 0.003, th + 0.003, h + 0.02, h + 0.036, -hw, hw));
  frame.push(box(-th, th, C_TRANSOM_Y - 0.024, C_TRANSOM_Y + 0.024, -hw, hw));
  frame.push(box(-th, th, C_PLINTH - 0.025, C_PLINTH + 0.015, -hw, hw));
  frame.push(box(-th, th, y0, y0 + 0.032, -hw, hw));
  primary.push(box(-0.014, 0.014, y0 + 0.032, C_PLINTH - 0.025, -hw + 0.044, hw - 0.044));
  glass.push(glassPane(0, C_PLINTH + 0.015, C_TRANSOM_Y - 0.024, -hw + 0.044, hw - 0.044));
  glass.push(glassPane(0, C_TRANSOM_Y + 0.024, h - 0.06, -hw + 0.044, hw - 0.044));
  return { primary, frame, accent, glass };
}

/** Merge raw geometries preserving custom UVs (used for timetable plates). */
export function mergeKeepUVs(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BufferGeometry();
  const merged = mergeGeometries(parts.map(plain), false);
  if (!merged) throw new Error('grandBarriers: mergeKeepUVs failed');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/** World anchor coordinates of the two Atrium portal chandelier bosses (`plat:atrium_chandelier`). */
export function atriumChandelierAnchors(): { island: 'FW' | 'FE'; x: number; y: number; z: number }[] {
  const atrium = FLAGSHIP_DOORS.find((d) => d.id === 'atrium')!;
  const z = FLAGSHIP.noseZ + atrium.offset;
  const edgeAbs = 3.1 + PS.barrierInset; // 3.45
  return [
    { island: 'FW', x: -(edgeAbs + ATRIUM_PORTICO.chandelierOffset), y: ATRIUM_PORTICO.bossBottomY, z },
    { island: 'FE', x: +(edgeAbs + ATRIUM_PORTICO.chandelierOffset), y: ATRIUM_PORTICO.bossBottomY, z },
  ];
}

// =================================================================================================
// Main-thread procedural textures (verde marble + backlit 2x2 timetable/carriage indicator atlas)
// =================================================================================================
function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function tileNoise(u: number, v: number, p: number, seed: number): number {
  const x = u * p;
  const y = v * p;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const a = fx * fx * (3 - 2 * fx);
  const b = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % p) + p) % p;
  const x1 = (x0 + 1) % p;
  const y0 = ((yi % p) + p) % p;
  const y1 = (y0 + 1) % p;
  const n00 = hash2(x0, y0, seed);
  const n10 = hash2(x1, y0, seed);
  const n01 = hash2(x0, y1, seed);
  const n11 = hash2(x1, y1, seed);
  return n00 + (n10 - n00) * a + (n01 - n00) * b + (n00 - n10 - n01 + n11) * a * b;
}

/** Tileable 256px deep green-black verde marble with sage and gold veins (zero hallEnv coupling). */
export function makeVerdeMarbleTexture(): THREE.DataTexture {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  const band = (t: number, w: number): number => {
    const d = Math.abs(t - Math.floor(t) - 0.5) / w;
    return d > 6 ? 0 : 1 / (1 + d * d) - 0.027;
  };
  const A = [16, 36, 28];
  const B = [34, 62, 50];
  const V = [79, 118, 99];
  const G = [198, 174, 118];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const v = (y + 0.5) / S;
      const warp = (tileNoise(u, v, 3, 21) - 0.5) * 1.2 + (tileNoise(u, v, 7, 38) - 0.5) * 0.55 + (tileNoise(u, v, 17, 62) - 0.5) * 0.22;
      const cloud = Math.max(0, Math.min(1, 0.5 + (tileNoise(u, v, 5, 29) - 0.5) * 1.1));
      const broad = Math.max(0, Math.min(1, band(2 * u + 3 * v + warp, 0.015 + 0.02 * tileNoise(u, v, 7, 11)) * 0.55));
      const hair = Math.max(0, Math.min(1, band(3 * v - 2 * u + warp * 1.3, 0.008) * Math.max(0, Math.min(1, tileNoise(u, v, 5, 44) * 2 - 0.65)) * 0.6));
      const idx = (y * S + x) * 4;
      for (let k = 0; k < 3; k++) {
        let c = A[k]! + (B[k]! - A[k]!) * cloud;
        c += (V[k]! - c) * broad;
        c += (G[k]! - c) * hair;
        data[idx + k] = Math.round(Math.max(0, Math.min(255, c)));
      }
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const TIMETABLE_PANELS = [
  { tag: 'PLATFORMS 3 & 4', car: 'CAR I–II', time: '21:15', name: 'CONTINENTAL', sub: 'OVERNIGHT SLEEPER', dest: 'GENEVA · MILAN' },
  { tag: 'SLEEPER EXPRESS', car: 'CAR III–IV', time: '21:40', name: 'WAGON-LITS', sub: 'FIRST CLASS BERTHS', dest: 'VIENNA · PRAGUE' },
  { tag: 'ROYAL POST', car: 'CAR V–VI', time: '22:05', name: 'MAIL EXPRESS', sub: 'SORTING & PARCELS', dest: 'CALAIS · OSTEND' },
  { tag: 'MIDNIGHT LIMITED', car: 'CAR VII–VIII', time: '22:30', name: 'PULLMAN SALON', sub: 'THROUGH COACHES', dest: 'MUNICH · ZURICH' },
] as const;

/** Crisp 1024x1536 (2x2) backlit vintage timetable & carriage-indicator atlas for Island C piers. */
export function makeTimetableAtlas(): THREE.CanvasTexture {
  const W = 1024;
  const H = 1536;
  const pw = W / 2;
  const ph = H / 2;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable for timetable atlas');

  TIMETABLE_PANELS.forEach((info, i) => {
    const ox = (i % 2) * pw;
    const oy = Math.floor(i / 2) * ph;
    // Deep Prussian-verde enamel background with soft incandescent central glow
    const bg = g.createRadialGradient(ox + pw / 2, oy + ph * 0.45, 20, ox + pw / 2, oy + ph * 0.5, ph * 0.62);
    bg.addColorStop(0, '#1d362c');
    bg.addColorStop(0.65, '#12241d');
    bg.addColorStop(1, '#0b1612');
    g.fillStyle = bg;
    g.fillRect(ox, oy, pw, ph);

    // Double brass border rule
    g.strokeStyle = '#d4b068';
    g.lineWidth = 6;
    g.strokeRect(ox + 22, oy + 24, pw - 44, ph - 48);
    g.lineWidth = 2;
    g.strokeRect(ox + 34, oy + 36, pw - 68, ph - 72);

    // Arched warm parchment header band
    g.fillStyle = '#f2e3c2';
    g.fillRect(ox + 54, oy + 62, pw - 108, 66);
    g.fillStyle = '#12241d';
    g.font = 'bold 28px Georgia, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(info.tag, ox + pw / 2, oy + 96);

    // Hero carriage zone badge
    g.fillStyle = '#e8c474';
    g.font = 'bold 64px Georgia, "Times New Roman", serif';
    g.fillText(info.car, ox + pw / 2, oy + 218);

    g.strokeStyle = '#a88a4c';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(ox + 76, oy + 276);
    g.lineTo(ox + pw - 76, oy + 276);
    g.stroke();

    // Backlit departure time plaque
    g.fillStyle = '#f6ebd0';
    g.fillRect(ox + 92, oy + 312, pw - 184, 118);
    g.strokeStyle = '#c49a4c';
    g.lineWidth = 4;
    g.strokeRect(ox + 92, oy + 312, pw - 184, 118);
    g.fillStyle = '#141917';
    g.font = 'bold 82px Georgia, "Times New Roman", serif';
    g.fillText(info.time, ox + pw / 2, oy + 373);

    // Service title & subtitle
    g.fillStyle = '#f4e8ca';
    g.font = 'bold 42px Georgia, "Times New Roman", serif';
    g.fillText(info.name, ox + pw / 2, oy + 506);

    g.fillStyle = '#cfbd96';
    g.font = '24px Georgia, "Times New Roman", serif';
    g.fillText(info.sub, ox + pw / 2, oy + 558);

    // Destination footer
    g.strokeStyle = '#a88a4c';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(ox + 76, oy + 612);
    g.lineTo(ox + pw - 76, oy + 612);
    g.stroke();

    g.fillStyle = '#e8c474';
    g.font = 'bold 30px Georgia, "Times New Roman", serif';
    g.fillText(info.dest, ox + pw / 2, oy + 662);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
