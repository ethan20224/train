import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../core/types';
import { HALCYON, LIFTS, LIFT_HOIST, LIFT_SPINE, SKY, VESPER, liftCounterweightY } from '../../layoutMetro';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { LIFT_KINEMATICS, LIFT_STOPS, liftCallButtonPos, liftDoorDir, lifts, type LiftStop } from '../../metro/lifts';
import { latheMeters, sweep, v3, type Frame, type P2 } from '../concourse/geo';
import {
  BRIGHT, DECK, IRON, LAMP, LAMP_SOFT, LENS, PAINT, RUBBER, STEEL, bothZoneGlass, glassPart, liftCarY, lit, machineMaterial, mergeParts, part, rod, turned,
  type AddPart, type Finish,
} from './machine';
import type { MetroMaterials } from './materials';
import { bare, filleted, plate, rbox } from './megaLift';

/**
 * Twin glass capsule lifts (spec 2.6, 7.4): lanterns hung on real ropes beside a white steel spine.
 * - Both cabins live in `metroVoid` (both-zone movers), 6 instanced draw calls: frame, glass, door frames, door glass, depth dial, needle.
 *   They yaw in travel to face the next landing.
 * - `liftHoist` (1 more void call) is everything that hangs and must never turn: car slings, ropes and counterweights of both lifts in one
 *   world-space mesh. Its vertices only ever move in y (`aMove` weights the heights of the four movers), so it cannot yaw, and a rope is one
 *   piece with one end fixed at the sheave.
 * - Deep tubes, spines, guards and landing doors (-82 .. -32) live in `metroDeep` (4 calls). The part above the deck, with the machine
 *   rooms and turning sheaves, is in gates.ts and shares the builders exported here.
 */

const TAU = Math.PI * 2;
const UP = v3(0, 1, 0);
const CABIN_H = 2.66;
const DOOR_H = 2.45;
const DOOR_HALF = LIFT_KINEMATICS.doorHalfAngle; // 28 deg
const PANEL_PHI = LIFT_KINEMATICS.panelAngleOffset; // -0.64 rad
const DIAL_R = 0.145;
const DIAL_Y = LIFT_KINEMATICS.dialHeight; // 1.72 m

const _mCabin = new THREE.Matrix4();
const _mRot = new THREE.Matrix4();
const _mTrans = new THREE.Matrix4();
const _mDoor = new THREE.Matrix4();
const _mNeedle = new THREE.Matrix4();
const _mNeedleRot = new THREE.Matrix4();

function cleanGeo(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') out.deleteAttribute(k);
  }
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  if (!out.getAttribute('uv')) {
    const n = out.getAttribute('position').count;
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  return out;
}

/** Curved horizontal arc-strip solid around Y axis at radius r, thickness t, height y0..y1, azimuth a0..a1 (atan2(z,x)). */
function arcStrip(r: number, t: number, y0: number, y1: number, a0: number, a1: number, segs: number): THREE.BufferGeometry {
  const prof: P2[] = [[-t / 2, y0], [t / 2, y0], [t / 2, y1], [-t / 2, y1]];
  const frames: Frame[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    const rad = v3(Math.cos(a), 0, Math.sin(a));
    frames.push({ o: v3(r * rad.x, 0, r * rad.z), a: rad, b: UP.clone() });
  }
  return sweep(prof, frames, { closed: true, caps: true });
}

/** Open single-sheet cylindrical arc surface (zero self-overdraw) at radius r, height y0..y1, azimuth a0..a1. */
function arcGlassSheet(r: number, y0: number, y1: number, a0: number, a1: number, segs: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const phi0 = a0 + (a1 - a0) * t0;
    const phi1 = a0 + (a1 - a0) * t1;
    const x0 = r * Math.cos(phi0), z0 = r * Math.sin(phi0);
    const x1 = r * Math.cos(phi1), z1 = r * Math.sin(phi1);
    // Outward normal: (x0,z0) -> (x0,y1,z0) -> (x1,y1,z1) ... verify cross product:
    // Tangent +phi = (-sin, 0, cos), +Y = (0, 1, 0), (+Y) x (+phi) = (cos, 0, sin) = outward radial!
    pos.push(
      x0, y0, z0, x0, y1, z0, x1, y1, z1,
      x0, y0, z0, x1, y1, z1, x1, y0, z1,
    );
    uvs.push(t0, 0, t0, 1, t1, 1, t0, 0, t1, 1, t1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** Clockwise angle from 12 o'clock (rad) for cabin elevation y (0 m = -135 deg, -82 m = +135 deg). */
function dialCwAngle(y: number): number {
  const frac = Math.min(1, Math.max(0, -y / 82));
  return ((-135 + frac * 270) * Math.PI) / 180;
}

/** Procedural 512x512 backlit white-onyx depth gauge dial (top half) + 3 floor button faces (bottom half). */
function makeDialTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d')!;

  // Soft translucent alabaster white-onyx base with faint warm mineral clouding & delicate veining
  const bg = g.createRadialGradient(S * 0.5, S * 0.25, 16, S * 0.5, S * 0.25, S * 0.52);
  bg.addColorStop(0, '#fcfaf3');
  bg.addColorStop(0.7, '#f4efe3');
  bg.addColorStop(1, '#e8e0cf');
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);

  // Delicate translucent warm onyx veins across the stone background
  g.save();
  g.strokeStyle = 'rgba(182, 166, 140, 0.22)';
  g.lineWidth = 2.2;
  for (let v = 0; v < 7; v++) {
    g.beginPath();
    let y = 30 + v * 72;
    g.moveTo(0, y);
    for (let x = 24; x <= S; x += 24) {
      y += Math.sin(x * 0.025 + v * 1.7) * 7 + Math.cos(x * 0.011 - v) * 4;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.restore();

  // ---- Top half (y: 0..256): Analog White Onyx Depth Gauge (0 -> -82 m) ----
  const cx = 256, cy = 128, R = 114;
  // Subtle brushed-steel outer hairline track
  g.strokeStyle = 'rgba(42, 48, 56, 0.35)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(cx, cy, R, 0, TAU);
  g.stroke();

  g.strokeStyle = 'rgba(42, 48, 56, 0.16)';
  g.lineWidth = 1;
  g.beginPath();
  g.arc(cx, cy, R - 20, 0, TAU);
  g.stroke();

  // Graduated depth ticks every 2 m (0 .. 82)
  const stopDepths = new Set([0, 30, 70, 82]);
  for (let d = 0; d <= 82; d += 2) {
    const cw = dialCwAngle(-d);
    const sin = Math.sin(cw), cos = Math.cos(cw);
    const isStop = stopDepths.has(d);
    const isMajor = d % 10 === 0 || isStop;
    const rOut = R - 5;
    const rIn = isStop ? R - 22 : isMajor ? R - 16 : R - 10;
    g.strokeStyle = isStop ? '#1d242c' : isMajor ? '#3f4852' : 'rgba(63, 72, 82, 0.45)';
    g.lineWidth = isStop ? 3.2 : isMajor ? 2.0 : 1.1;
    g.beginPath();
    g.moveTo(cx + rIn * sin, cy - rIn * cos);
    g.lineTo(cx + rOut * sin, cy - rOut * cos);
    g.stroke();
  }

  // Stop labels & numerals on dial face
  g.fillStyle = '#1b2128';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const marks: Array<{ d: number; num: string; sub?: string }> = [
    { d: 0, num: '0' },
    { d: 30, num: '−30', sub: 'THR' },
    { d: 70, num: '−70', sub: 'CRS' },
    { d: 82, num: '−82', sub: 'HLC' },
  ];
  for (const m of marks) {
    const cw = dialCwAngle(-m.d);
    const sin = Math.sin(cw), cos = Math.cos(cw);
    const rNum = R - 38;
    g.font = '600 18px "Helvetica Neue", Helvetica, Arial, sans-serif';
    g.fillStyle = '#181e25';
    g.fillText(m.num, cx + rNum * sin, cy - rNum * cos);
    if (m.sub) {
      const rSub = R - 56;
      g.font = '500 9.5px "Helvetica Neue", Helvetica, Arial, sans-serif';
      g.fillStyle = 'rgba(40, 48, 58, 0.72)';
      g.fillText(m.sub, cx + rSub * sin, cy - rSub * cos);
    }
  }
  g.font = '500 10px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.fillStyle = 'rgba(42, 50, 60, 0.65)';
  g.fillText('DEPTH · M', cx, cy + 46);
  g.font = '500 8.5px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.fillText('MERIDIAN DEEP', cx, cy + 62);

  // ---- Bottom half (y: 256..512): 3 backlit white-onyx floor button faceplates ----
  // UV v = 1 - y/512:
  //   Band 0 (Threshold -30): y 256..341 -> v 0.333..0.500
  //   Band 1 (Crossing  -70): y 341..426 -> v 0.167..0.333
  //   Band 2 (Halcyon   -82): y 426..512 -> v 0.000..0.167
  const bands: Array<{ num: string; name: string; yMid: number }> = [
    { num: '−30', name: 'THRESHOLD', yMid: 298.5 },
    { num: '−70', name: 'CROSSING', yMid: 383.5 },
    { num: '−82', name: 'HALCYON', yMid: 469.0 },
  ];
  for (const b of bands) {
    // Crisp dark graphite halo ring + numeral centred in band (x = 256)
    g.strokeStyle = 'rgba(42, 48, 56, 0.38)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(256, b.yMid, 36, 0, TAU);
    g.stroke();

    g.fillStyle = '#181e25';
    g.font = '600 22px "Helvetica Neue", Helvetica, Arial, sans-serif';
    g.fillText(b.num, 256, b.yMid - 5);
    g.font = '500 9.5px "Helvetica Neue", Helvetica, Arial, sans-serif';
    g.fillStyle = 'rgba(38, 46, 56, 0.78)';
    g.fillText(b.name, 256, b.yMid + 14);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

/** Add a flat disc facing `normal` with `right` & `up` axes and custom UV window [u0..u1, v0..v1]. */
function orientedDisc(
  centre: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, radius: number, segs: number,
  u0: number, u1: number, v0: number, v1: number,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const uc = (u0 + u1) * 0.5, vc = (v0 + v1) * 0.5;
  const ur = (u1 - u0) * 0.5, vr = (v1 - v0) * 0.5;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const p0x = centre.x + right.x * c0 * radius + up.x * s0 * radius;
    const p0y = centre.y + right.y * c0 * radius + up.y * s0 * radius;
    const p0z = centre.z + right.z * c0 * radius + up.z * s0 * radius;
    const p1x = centre.x + right.x * c1 * radius + up.x * s1 * radius;
    const p1y = centre.y + right.y * c1 * radius + up.y * s1 * radius;
    const p1z = centre.z + right.z * c1 * radius + up.z * s1 * radius;
    pos.push(centre.x, centre.y, centre.z, p0x, p0y, p0z, p1x, p1y, p1z);
    uvs.push(uc, vc, uc + c0 * ur, vc + s0 * vr, uc + c1 * ur, vc + s1 * vr);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** Build one curved door leaf prototype spanning local azimuth [0, +DOOR_HALF] at radius `rLeaf`. */
function buildCurvedDoorLeaf(rLeaf: number, h: number, frameT = 0.024): { frame: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const topH = 0.055, botH = 0.070;
  const stileArc = 0.030 / rLeaf;
  const gapArc = 0.004 / rLeaf;
  const a0 = gapArc;
  const a1 = DOOR_HALF - gapArc;
  const segs = 8;

  const fParts = [
    cleanGeo(arcStrip(rLeaf, frameT, 0.010, 0.010 + botH, a0, a1, segs)),
    cleanGeo(arcStrip(rLeaf, frameT, h - topH, h, a0, a1, segs)),
    cleanGeo(arcStrip(rLeaf, frameT, 0.010 + botH, h - topH, a0, a0 + stileArc, 2)),
    cleanGeo(arcStrip(rLeaf, frameT, 0.010 + botH, h - topH, a1 - stileArc, a1, 2)),
  ];
  const frame = mergeGeometries(fParts, false)!;
  for (const p of fParts) p.dispose();
  frame.computeBoundingSphere();

  const glass = arcGlassSheet(rLeaf, 0.010 + botH - 0.004, h - topH + 0.004, a0 + stileArc - 0.002, a1 - stileArc + 0.002, segs);
  glass.computeBoundingSphere();
  return { frame, glass };
}

// ---------------------------------------------------------------------------------------------
// shaft parts shared with the lift heads (gates.ts)
// ---------------------------------------------------------------------------------------------
/** World point of lift `i` at offset u toward its spine and v along x. */
const shaftPt = (i: number, u: number, v: number, y: number): THREE.Vector3 => { const [x, z] = LIFTS.positions[i]!; return v3(x + v, y, z + LIFT_SPINE.side[i]! * u); };
/** Box in the spine frame: size (v, y, u) centred at (u, v, y). */
const spineBox = (i: number, w: number, h: number, d: number, u: number, v: number, y: number, r = 0.01): THREE.BufferGeometry => { const p = shaftPt(i, u, v, y); return rbox(w, h, d, p.x, p.y, p.z, r); };

/** White twin-column spine between two heights, with the counterweight's guide rails; `ties` are the heights tied back to the tube. */
export function buildSpine(i: number, y0: number, y1: number, ties: readonly number[], add: AddPart): void {
  const S = LIFT_SPINE, um = (S.u0 + S.u1) / 2, h = y1 - y0, ym = (y0 + y1) / 2;
  for (const k of [-1, 1] as const) {
    add(spineBox(i, S.colW, h, S.u1 - S.u0, um, k * S.colV, ym, 0.03), PAINT);
    // machined rail the counterweight's shoes run on
    const vi = S.colV - S.colW / 2, ur = LIFT_HOIST.sheaveR * 2;
    add(spineBox(i, 0.05, h, 0.014, ur, k * (vi - 0.02), ym, 0.003), BRIGHT);
    add(spineBox(i, 0.012, h, 0.07, ur, k * (vi - 0.005), ym, 0.003), STEEL);
  }
  const inner = 2 * (S.colV - S.colW / 2);
  ties.forEach((y, n) => {
    add(spineBox(i, inner + 0.04, 0.13, 0.05, S.u1 - 0.035, 0, y, 0.016), PAINT);
    for (const k of [-1, 1] as const) {
      // tie arm: from the column's inner face to the ring that binds the tube
      const a = Math.asin((S.colV - 0.06) / (LIFTS.tubeR + 0.03)), p = shaftPt(i, (LIFTS.tubeR + 0.03) * Math.cos(a), k * (S.colV - 0.06), y), q = shaftPt(i, S.u0 + 0.03, k * S.colV, y);
      add(rod(p, q, 0.026, 12), PAINT);
      const side = LIFT_SPINE.side[i]!;
      add(turned([[0, 0], [0.05, 0], [0.05, 0.014], [0.03, 0.026], [0, 0.026]], shaftPt(i, S.u0 - 0.002, k * S.colV, y), v3(0, 0, -side), 18), STEEL);
      const next = ties[n + 1];
      if (next !== undefined) add(rod(shaftPt(i, S.u1 - 0.035, k * (inner / 2), y), shaftPt(i, S.u1 - 0.035, -k * (inner / 2), next), 0.011, 8), STEEL);
    }
  });
}

/** Rails inside the tube that the car sling's rollers run on. */
export function buildGuideRails(i: number, y0: number, y1: number, add: AddPart): void {
  const [x, z] = LIFTS.positions[i]!;
  for (const a of LIFT_HOIST.slingAngles) {
    const M = new THREE.Matrix4().makeRotationY(-a).setPosition(x, 0, z);
    add(rbox(0.045, y1 - y0, 0.014, 1.365, (y0 + y1) / 2, 0, 0.003).applyMatrix4(M), BRIGHT);
    add(rbox(0.012, y1 - y0, 0.075, 1.386, (y0 + y1) / 2, 0, 0.003).applyMatrix4(M), STEEL);
  }
}

/** Glass guard round the spine and the counterweight's run on a walkable floor. */
export function buildSpineGuard(i: number, y: number, add: AddPart, glass: (g: THREE.BufferGeometry) => void): void {
  const { halfV: hv, u: ue, height: H } = LIFT_SPINE.guard, uIn = Math.sqrt((LIFTS.tubeR + 0.05) ** 2 - hv * hv), len = ue - uIn;
  for (const k of [-1, 1] as const) {
    for (const u of [uIn + 0.012, ue]) add(rod(shaftPt(i, u, k * hv, y), shaftPt(i, u, k * hv, y + H), 0.02, 14), STEEL);
    add(spineBox(i, 0.05, 0.05, len, (uIn + ue) / 2, k * hv, y + H, 0.014), STEEL);
    add(spineBox(i, 0.05, 0.1, len, (uIn + ue) / 2, k * hv, y + 0.05, 0.01), STEEL);
    glass(glassPart(spineBox(i, 0.014, H - 0.14, len - 0.05, (uIn + ue) / 2, k * hv, y + 0.09 + (H - 0.14) / 2, 0.002)));
  }
  add(spineBox(i, 2 * hv, 0.05, 0.05, ue, 0, y + H, 0.014), STEEL);
  add(spineBox(i, 2 * hv, 0.1, 0.05, ue, 0, y + 0.05, 0.01), STEEL);
  glass(glassPart(spineBox(i, 2 * hv - 0.05, H - 0.14, 0.014, ue, 0, y + 0.09 + (H - 0.14) / 2, 0.002)));
}

/** Call-button plate with its lit ring, at the exact interaction point. */
export function buildCallButton(i: number, stop: LiftStop, add: AddPart): void {
  const b = liftCallButtonPos(i, stop), n = v3(b.nx, 0, b.nz), g = rbox(0.045, 0.2, 0.1, 0, 0, 0, 0.018);
  g.rotateY(-Math.atan2(b.nz, b.nx));
  g.translate(b.x - b.nx * 0.02, b.y, b.z - b.nz * 0.02);
  add(g, STEEL);
  add(turned([[0.02, 0], [0.03, 0], [0.03, 0.005], [0.02, 0.005], [0.02, 0]], v3(b.x, b.y, b.z).addScaledVector(n, 0.002), n, 24), LAMP);
  add(turned([[0, 0], [0.018, 0], [0.018, 0.006], [0.015, 0.009], [0, 0.009]], v3(b.x, b.y, b.z).addScaledVector(n, 0.002), n, 24), BRIGHT);
}

// ---------------------------------------------------------------------------------------------
// hoist: slings, ropes, counterweights
// ---------------------------------------------------------------------------------------------
/** Offsets (v) of the four ropes, matching the sheave's grooves; sheave radius over the rim and its width. */
export const HOIST_DETAIL = { ropeV: [-0.078, -0.026, 0.026, 0.078] as const, ropeR: 0.008, wheelR: (LIFT_HOIST.sheaveR - 0.008) / 0.955, wheelW: 0.26, governorV: 0.27, governorR: 0.14, governorY: -25.3 } as const;

/** World-space hoist geometry of both lifts. `aMove` = weights of (car 0, car 1, counterweight 0, counterweight 1) heights added to y. */
export function buildHoistGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const H = LIFT_HOIST, W = H.counterweight, ur = 2 * H.sheaveR;
  const moving = (g: THREE.BufferGeometry, f: Finish, mover: number): void => {
    const out = part(g, f), p = out.getAttribute('position'), m = new Float32Array(p.count * 4);
    for (let k = 0; k < p.count; k++) m[k * 4 + mover] = 1;
    out.setAttribute('aMove', new THREE.BufferAttribute(m, 4));
    parts.push(out);
  };
  /** Rope from `y0` on the mover up to the fixed world height `y1`. */
  const rope = (i: number, u: number, v: number, y0: number, y1: number, mover: number, r: number): void => {
    const g = new THREE.CylinderGeometry(r, r, 1, 6, 1, true), q = shaftPt(i, u, v, 0);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, q.x + p.getX(k), p.getY(k) > 0 ? y1 : y0, q.z + p.getZ(k));
    const out = part(g, STEEL), w = new Float32Array(out.getAttribute('position').count * 4), op = out.getAttribute('position');
    for (let k = 0; k < op.count; k++) if (Math.abs(op.getY(k) - y0) < 1e-3) w[k * 4 + mover] = 1;
    out.setAttribute('aMove', new THREE.BufferAttribute(w, 4));
    parts.push(out);
  };
  for (let i = 0; i < LIFTS.positions.length; i++) {
    const [x, z] = LIFTS.positions[i]!, car = i, cw = 2 + i;
    // ---- car sling (heights above the car floor) ----
    const yc = H.crossheadY, turn = (a: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(-a).setPosition(x, 0, z);
    const M0 = turn(H.slingAngles[0]);
    for (const s of [-1, 1]) moving(plate(filleted([[-1.32, yc - 0.1, 0.02], [-0.3, yc - 0.12, 0.2], [0.3, yc - 0.12, 0.2], [1.32, yc - 0.1, 0.02], [1.32, yc + 0.03, 0.03], [0.32, yc + 0.12, 0.3], [-0.32, yc + 0.12, 0.3], [-1.32, yc + 0.03, 0.03]], 6), 0.018, s * 0.055, 0.005, [-0.8, -0.45, 0.45, 0.8].map((c) => Array.from({ length: 16 }, (_, k): P2 => [c + 0.038 * Math.cos((k / 16) * TAU), yc - 0.03 + 0.038 * Math.sin((k / 16) * TAU)]))).applyMatrix4(M0), PAINT, car);
    for (const a of H.slingAngles) {
      const M = turn(a);
      moving(rbox(0.055, yc + 0.18, 0.13, 1.285, (yc - 0.16) / 2, 0, 0.014).applyMatrix4(M), PAINT, car);
      for (const y of [-0.02, yc - 0.04]) {
        // roller guides on the rail: one on its nose, two pinching the blade
        moving(rbox(0.03, 0.17, 0.15, 1.302, y, 0, 0.01).applyMatrix4(M), STEEL, car);
        for (const s of [-1, 1]) moving(turned([[0, -0.014], [0.026, -0.014], [0.03, -0.01], [0.03, 0.01], [0.026, 0.014], [0, 0.014]], v3(1.352, y + 0.045, s * 0.039), v3(1, 0, 0), 18).applyMatrix4(M), RUBBER, car);
        moving(turned([[0, -0.016], [0.018, -0.016], [0.022, -0.01], [0.022, 0.01], [0.018, 0.016], [0, 0.016]], v3(1.32, y - 0.05, 0), v3(0, 0, 1), 18).applyMatrix4(M), RUBBER, car);
      }
    }
    // turntable: the race the cabin turns in, at floor level and on the crown
    moving(bare(new THREE.LatheGeometry([[1.214, -0.15], [1.262, -0.15], [1.27, -0.142], [1.27, -0.068], [1.262, -0.06], [1.214, -0.06], [1.214, -0.15]].map(([r, y]) => new THREE.Vector2(r!, y!)), 72)).translate(x, 0, z), STEEL, car);
    moving(turned([[0, yc - 0.22], [0.2, yc - 0.22], [0.215, yc - 0.2], [0.215, yc - 0.13], [0.2, yc - 0.11], [0, yc - 0.11]], v3(x, 0, z), v3(0, 1, 0), 36), BRIGHT, car);
    // rope hitch: plate, springs, sockets
    moving(rbox(0.34, 0.03, 0.2, x, yc + 0.135, z, 0.008), STEEL, car);
    for (const v of HOIST_DETAIL.ropeV) {
      moving(turned([[0, 0.15], [0.017, 0.15], [0.017, 0.23], [0.012, 0.27], [0, 0.29]], v3(x + v, yc, z), v3(0, 1, 0), 10), BRIGHT, car);
      rope(i, 0, v, yc + 0.28, H.sheaveY, car, HOIST_DETAIL.ropeR);
      rope(i, ur, v, W.height / 2 + 0.16, H.sheaveY, cw, HOIST_DETAIL.ropeR);
    }
    rope(i, ur, HOIST_DETAIL.governorV, W.height / 2 - 0.05, HOIST_DETAIL.governorY, cw, 0.005);
    // ---- counterweight (heights about its centre) ----
    const hh = W.height / 2, box = (w: number, h: number, d: number, v: number, y: number, r = 0.008): THREE.BufferGeometry => spineBox(i, w, h, d, ur, v, y, r);
    for (const k of [-1, 1]) {
      moving(box(0.045, W.height, W.depth, k * (W.width / 2 - 0.0225), 0, 0.012), PAINT, cw);
      for (const y of [-hh + 0.14, hh - 0.14]) for (const e of [-1, 1]) moving(spineBox(i, 0.05, 0.14, 0.016, ur + e * 0.0165, k * (W.width / 2 + 0.018), y, 0.004), STEEL, cw);
    }
    for (const y of [-hh + 0.045, hh - 0.045]) moving(box(W.width - 0.05, 0.09, W.depth, 0, y, 0.014), PAINT, cw);
    const n = 9, y0 = -hh + 0.1, p = (W.height - 0.2) / n;
    for (let k = 0; k < n; k++) moving(box(W.width - 0.1, p - 0.008, W.depth - 0.022, 0, y0 + p * (k + 0.5), 0.01), IRON, cw);
    moving(box(0.26, 0.05, 0.1, 0, hh + 0.02, 0.012), STEEL, cw);
    for (const v of HOIST_DETAIL.ropeV) { const q = shaftPt(i, ur, v, 0); moving(turned([[0, hh + 0.04], [0.017, hh + 0.04], [0.017, hh + 0.11], [0.012, hh + 0.15], [0, hh + 0.17]], q, v3(0, 1, 0), 10), BRIGHT, cw); }
  }
  return mergeParts(parts);
}
/** Heights of the hoist's four movers: (car 0, car 1, counterweight 0, counterweight 1). */
const uHoist = { value: new THREE.Vector4() };
function hoistMaterial(): THREE.MeshStandardMaterial {
  const m = machineMaterial('liftHoistMachine', { zone: 'both', lantern: true });
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uHoist = uHoist;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute vec4 aMove;\nuniform vec4 uHoist;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.y += dot(aMove, uHoist);');
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|hoist`;
  return m;
}

export interface LiftsView {
  /** Both glass capsule cabins and their hoist (goes in `metroVoid`, 7 calls). */
  voidGroup: THREE.Group;
  /** Deep glass shafts (-82 .. -32) & deep landing doors (-70, -82) (goes in `metroDeep`, 4 calls). */
  deepGroup: THREE.Group;
  /** Sun-masked cabin materials whose envMap swaps at the -16 airlock (register in `metro.userData.bothZoneMaterials`). */
  bothZoneMaterials: THREE.Material[];
  /** Deep materials owned by deepGroup (register in `metro.userData.deepMaterials`). */
  deepMaterials: THREE.Material[];
  /** Per displayed frame (real time, zero allocations). */
  update(): void;
  stats: { voidCalls: number; deepCalls: number; triangles: number };
}

export function buildLiftsView(_lib: MaterialLibrary, kit: MetroMaterials, renderer: THREE.WebGLRenderer): LiftsView {
  const voidGroup = new THREE.Group();
  voidGroup.name = 'metroLiftCabins';
  const deepGroup = new THREE.Group();
  deepGroup.name = 'metroDeepLiftTubes';

  // ---- Both-zone materials for the 2 cabins (sun-masked, env swapped at -16) ----
  const cabinMetalMat = machineMaterial('liftCabinMachine', { zone: 'both' });
  const cabinGlassMat = bothZoneGlass('liftBothZoneGlass');
  const hoistMat = hoistMaterial();

  const dialTex = makeDialTexture(renderer);
  const cabinDialMat = new THREE.MeshStandardMaterial({
    name: 'liftCabinDepthDial',
    color: 0xffffff,
    map: dialTex,
    emissive: 0xffffff,
    emissiveMap: dialTex,
    emissiveIntensity: 1.0,
    roughness: 0.24,
    metalness: 0.0,
    envMapIntensity: 0.75,
  });
  excludeDirectionalLight(cabinDialMat);
  {
    const prev = cabinDialMat.onBeforeCompile.bind(cabinDialMat);
    cabinDialMat.onBeforeCompile = (shader, r) => {
      prev(shader, r);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLitStop;\nvarying float vLitStop;\nvarying vec2 vDialUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLitStop = aLitStop;\nvDialUv = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vLitStop;\nvarying vec2 vDialUv;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  if (vDialUv.y >= 0.5) {
    totalEmissiveRadiance *= 1.15;
  } else {
    float btnIdx = vDialUv.y > 0.3333 ? 0.0 : (vDialUv.y > 0.1667 ? 1.0 : 2.0);
    float lit = step(abs(btnIdx - vLitStop), 0.25);
    totalEmissiveRadiance *= mix(0.55, 2.35, lit);
  }`,
        );
    };
    const key = cabinDialMat.customProgramCacheKey.bind(cabinDialMat);
    cabinDialMat.customProgramCacheKey = () => `${key()}|liftDialLit`;
  }

  const cabinNeedleMat = new THREE.MeshStandardMaterial({
    name: 'liftCabinDepthNeedle',
    color: 0x56606b,
    metalness: 0.92,
    roughness: 0.24,
    envMapIntensity: 1.15,
  });
  excludeDirectionalLight(cabinNeedleMat);

  const bothZoneMaterials: THREE.Material[] = [cabinMetalMat, cabinGlassMat, cabinDialMat, cabinNeedleMat, hoistMat];

  // ---- Cabin prototype geometry (local: doorway at +X / phi = 0, floor top at y = 0) ----
  const R = LIFTS.cabinR; // 1.20
  const white = lit(PAINT, 0.22), inside = lit(DECK, 0.32);

  const frameParts: THREE.BufferGeometry[] = [];
  const addFrame: AddPart = (g, f) => { frameParts.push(part(g, f)); };

  // White floor ring; under it a white bowl round the lens that lights the shaft below
  const floorRingProf: P2[] = [
    [1.04, 0.0], [R, 0.0], [R, -0.02], [R, -0.14], [R - 0.04, -0.17], [1.04, -0.17],
  ];
  addFrame(latheMeters(floorRingProf, 48, 1, 1), white);
  const underBowlProf: P2[] = [[0.9, -0.31], [0.93, -0.325], [0.97, -0.32], [1.08, -0.27], [R - 0.04, -0.17]];
  addFrame(latheMeters(underBowlProf, 64, 1, 1), lit(PAINT, 0.4));
  addFrame(latheMeters([[0.885, -0.3], [0.9, -0.325], [0.915, -0.322]], 64, 1, 1), BRIGHT);
  addFrame(latheMeters([[0.0, -0.365], [0.3, -0.362], [0.6, -0.345], [0.8, -0.322], [0.9, -0.3]], 64, 1, 1), LENS);
  // Recessed stone-toned floor deck + slim stainless inlay ring
  const floorDisc = new THREE.CylinderGeometry(1.045, 1.045, 0.03, 48);
  floorDisc.translate(0, -0.015, 0);
  addFrame(floorDisc, inside);
  addFrame(arcStrip(1.04, 0.018, 0.0, 0.004, 0, TAU, 48), STEEL);
  // Subtle warm recessed floor-kick micro-cove around outer 304 deg (clear of doorway)
  addFrame(arcStrip(1.135, 0.014, 0.004, 0.014, DOOR_HALF + 0.04, TAU - DOOR_HALF - 0.04, 40), LAMP_SOFT);

  // Sculpted white ceiling ring + stainless suspension roof crown & yoke
  const ceilRingProf: P2[] = [
    [0.98, CABIN_H], [R, CABIN_H], [R, CABIN_H + 0.16], [R - 0.05, CABIN_H + 0.20], [0.96, CABIN_H + 0.20], [0.96, CABIN_H + 0.02],
  ];
  addFrame(latheMeters(ceilRingProf, 48, 1, 1), white);
  const roofCapProf: P2[] = [
    [0.0, CABIN_H + 0.28], [0.22, CABIN_H + 0.28], [0.60, CABIN_H + 0.23], [0.98, CABIN_H + 0.20], [0.98, CABIN_H + 0.02], [0.0, CABIN_H + 0.02],
  ];
  addFrame(latheMeters(roofCapProf, 48, 1, 1), lit(PAINT, 0.34));
  // Soft warm 3200 K recessed ceiling downlight halo ring (emissive via vertexGlow)
  const haloRing = new THREE.RingGeometry(0.82, 0.94, 48);
  haloRing.rotateX(Math.PI / 2); // faces straight down into cabin
  haloRing.translate(0, CABIN_H + 0.015, 0);
  addFrame(haloRing, LAMP);
  const centerGlow = new THREE.CircleGeometry(0.24, 32);
  centerGlow.rotateX(Math.PI / 2);
  centerGlow.translate(0, CABIN_H + 0.016, 0);
  addFrame(centerGlow, LAMP);

  // Slim structural white mullions flanking doorway (±30 deg) & rear (±145 deg), plus sleek transom bar above door
  const mullionAngles = [DOOR_HALF + 0.03, -DOOR_HALF - 0.03, 2.53, -2.53];
  for (const ma of mullionAngles) {
    addFrame(arcStrip(R - 0.022, 0.044, 0.0, CABIN_H, ma - 0.018, ma + 0.018, 2), white);
  }
  addFrame(arcStrip(R - 0.022, 0.048, DOOR_H, CABIN_H, -DOOR_HALF - 0.04, DOOR_HALF + 0.04, 12), white);

  // Sleek white control & depth-gauge mullion column at PANEL_PHI (-0.64 rad, right beside doorway inside cabin)
  // Outer flush at R (1.20), thickness 0.034 -> inner flat mounting surface cleanly at r = 1.166 m
  const panelSpan = 0.145; // ~0.34 m arc width housing the 29 cm white-onyx dial + 3 buttons cleanly
  const panelInnerR = R - 0.034; // 1.166 m
  addFrame(arcStrip(R - 0.017, 0.034, 0.0, CABIN_H, PANEL_PHI - panelSpan, PANEL_PHI + panelSpan, 6), white);

  // Curved brushed-stainless interior handrail anchored cleanly into the flanking mullions (zero floating tips)
  const railA0 = DOOR_HALF + 0.03;
  const railA1 = TAU + PANEL_PHI - panelSpan;
  addFrame(arcStrip(R - 0.085, 0.026, 0.945, 0.975, railA0, railA1, 40), STEEL);
  for (const sa of [railA0 + 0.01, Math.PI * 0.62, Math.PI, -Math.PI * 0.62, railA1 - 0.01]) {
    const cx = Math.cos(sa), sz = Math.sin(sa);
    addFrame(rod(v3((R - 0.09) * cx, 0.96, (R - 0.09) * sz), v3((R - 0.006) * cx, 0.96, (R - 0.006) * sz), 0.011, 10), STEEL);
  }

  // Control panel basis vectors (inward normal N toward cabin centre, right R = (-N) x UP)
  const pCos = Math.cos(PANEL_PHI), pSin = Math.sin(PANEL_PHI);
  const panelN = v3(-pCos, 0, -pSin);
  const panelR = v3(-pSin, 0, pCos);
  const panelBasis = new THREE.Matrix4().makeBasis(panelR, UP, panelN);

  // Chamfered brushed-stainless bezel rings proud on the inner face of the control mullion (panelInnerR -> panelInnerR - 0.018)
  const makeBezel = (rInner: number, rOuter: number, depth: number, yCenter: number): THREE.BufferGeometry => {
    const prof: P2[] = [[rInner, 0], [rOuter, 0], [rOuter, depth], [rInner + 0.004, depth + 0.004], [rInner, depth]];
    const g = latheMeters(prof, 36, 1, 1);
    g.rotateX(Math.PI / 2); // axis along +Z -> aligned with inward normal panelN via panelBasis
    const m = new THREE.Matrix4().makeTranslation(panelInnerR * pCos, yCenter, panelInnerR * pSin).multiply(panelBasis);
    g.applyMatrix4(m);
    return g;
  };
  addFrame(makeBezel(DIAL_R - 0.002, DIAL_R + 0.016, 0.018, DIAL_Y), STEEL);
  for (const by of LIFT_KINEMATICS.floorButtonHeights) {
    addFrame(makeBezel(0.044, 0.055, 0.014, by), STEEL);
  }

  const cabinFrameGeo = mergeGeometries(frameParts, false)!;
  for (const p of frameParts) p.dispose();
  cabinFrameGeo.computeBoundingSphere();

  // Panoramic curved glass wall (304 deg outside ±DOOR_HALF)
  const cabinGlassGeo = arcGlassSheet(R - 0.015, 0.015, CABIN_H - 0.01, DOOR_HALF + 0.01, TAU - DOOR_HALF - 0.01, 44);
  cabinGlassGeo.computeBoundingSphere();

  // Curved bi-parting cabin door prototype (slides concentrically at r = R - 0.055)
  const cabinDoorProto = buildCurvedDoorLeaf(R - 0.055, DOOR_H, 0.022);
  const cabinDoorFrameGeo = part(cabinDoorProto.frame, STEEL);

  // White onyx depth gauge dial + 3 floor button faceplates proud in front of control mullion (r = panelInnerR - 0.014 = 1.152 m)
  const dialFaceR = panelInnerR - 0.014;
  const dialParts: THREE.BufferGeometry[] = [
    orientedDisc(v3(dialFaceR * pCos, DIAL_Y, dialFaceR * pSin), panelR, UP, DIAL_R, 36, 0.275, 0.725, 0.525, 0.975),
    // Band 0 (Threshold -30): v 0.333..0.500 -> disc radius in UV = 0.072
    orientedDisc(v3(dialFaceR * pCos, LIFT_KINEMATICS.floorButtonHeights[0], dialFaceR * pSin), panelR, UP, 0.044, 24, 0.428, 0.572, 0.345, 0.489),
    // Band 1 (Crossing -70): v 0.167..0.333
    orientedDisc(v3(dialFaceR * pCos, LIFT_KINEMATICS.floorButtonHeights[1], dialFaceR * pSin), panelR, UP, 0.044, 24, 0.428, 0.572, 0.179, 0.323),
    // Band 2 (Halcyon -82): v 0.000..0.167
    orientedDisc(v3(dialFaceR * pCos, LIFT_KINEMATICS.floorButtonHeights[2], dialFaceR * pSin), panelR, UP, 0.044, 24, 0.428, 0.572, 0.012, 0.156),
  ];
  const dialGeo = mergeGeometries(dialParts, false)!;
  for (const p of dialParts) p.dispose();
  dialGeo.computeBoundingSphere();
  const litStopArray = new Float32Array([-1, -1]);
  const litStopAttr = new THREE.InstancedBufferAttribute(litStopArray, 1);
  dialGeo.setAttribute('aLitStop', litStopAttr);

  // Tapered brushed-stainless/white depth gauge needle (local: pointing +Y, face +Z)
  const needleParts: THREE.BufferGeometry[] = [];
  {
    const shape = new THREE.Shape([
      new THREE.Vector2(-0.0055, -0.026),
      new THREE.Vector2(0.0055, -0.026),
      new THREE.Vector2(0.0022, 0.108),
      new THREE.Vector2(0.0, 0.118),
      new THREE.Vector2(-0.0022, 0.108),
    ]);
    const ptr = new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false });
    needleParts.push(cleanGeo(ptr));
    const cap = new THREE.CylinderGeometry(0.012, 0.014, 0.009, 16);
    cap.rotateX(Math.PI / 2);
    cap.translate(0, 0, 0.0045);
    needleParts.push(cleanGeo(cap));
  }
  const needleGeo = mergeGeometries(needleParts, false)!;
  for (const p of needleParts) p.dispose();
  needleGeo.computeBoundingSphere();

  // ---- 6 InstancedMeshes in metroVoid for both cabins combined ----
  const bigBound = new THREE.Sphere(new THREE.Vector3(-17, -55, 77), 40);
  const mkInst = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, name: string, order = 0): THREE.InstancedMesh => {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.name = name;
    m.renderOrder = order;
    m.userData.noShadow = true;
    m.boundingSphere = bigBound.clone();
    m.frustumCulled = false; // dynamic vertical bounds across -30 .. -82
    voidGroup.add(m);
    return m;
  };

  const cabinFrameMesh = mkInst(cabinFrameGeo, cabinMetalMat, 2, 'liftCabinFrame', 0);
  const cabinGlassMesh = mkInst(cabinGlassGeo, cabinGlassMat, 2, 'liftCabinGlass', 2);
  const cabinDoorFrameMesh = mkInst(cabinDoorFrameGeo, cabinMetalMat, 4, 'liftCabinDoorFrames', 0);
  const cabinDoorGlassMesh = mkInst(cabinDoorProto.glass, cabinGlassMat, 4, 'liftCabinDoorGlass', 2);
  const cabinDialMesh = mkInst(dialGeo, cabinDialMat, 2, 'liftDepthDial', 0);
  const cabinNeedleMesh = mkInst(needleGeo, cabinNeedleMat, 2, 'liftDepthNeedle', 0);

  // ============================================================================================================
  // Deep-group static lift tubes (-82 .. -32) + deep landing doors (-70, -82) — 4 draw calls total in metroDeep
  // ============================================================================================================
  const tubeStainlessMat = machineMaterial('metroDeepLiftShaftMachine', { zone: 'deep', lantern: true });

  const deepDoorStainlessMat = new THREE.MeshStandardMaterial({
    name: 'metroDeepLiftDoorStainless',
    color: 0xd0d6dc,
    metalness: 1.0,
    roughness: 0.24,
    envMapIntensity: 1.25,
  });

  const deepMaterials: THREE.Material[] = [tubeStainlessMat, deepDoorStainlessMat];

  const tubeMetalParts: THREE.BufferGeometry[] = [];
  const tubeGlassParts: THREE.BufferGeometry[] = [];
  const addTubeMetal = (g: THREE.BufferGeometry, f: Finish = STEEL): void => { tubeMetalParts.push(part(g, f)); };
  const addTubeGlass = (g: THREE.BufferGeometry): void => { tubeGlassParts.push(cleanGeo(g)); };

  const RT = LIFTS.tubeR; // 1.40
  const yBot = HALCYON.topY; // -82
  const yTop = SKY.y; // -32
  // Deep doorway spans on each tube: Crossing (-70) and Halcyon (-82)
  const deepDoorStops: readonly LiftStop[] = [1, 2];

  for (let i = 0; i < LIFTS.positions.length; i++) {
    const [lx, lz] = LIFTS.positions[i]!;
    const T = (g: THREE.BufferGeometry): THREE.BufferGeometry => { g.translate(lx, 0, lz); return g; };

    // 1. Vertical glass segments split at the two deep doorways (-82..-79.55 and -70..-67.55)
    const d82 = liftDoorDir(i, 2).angle;
    const d70 = liftDoorDir(i, 1).angle;
    // -82 .. -82 + DOOR_H: open across d82 ± DOOR_HALF
    addTubeGlass(T(arcGlassSheet(RT, yBot, yBot + DOOR_H, d82 + DOOR_HALF, d82 + TAU - DOOR_HALF, 42)));
    // -82 + DOOR_H .. -70: full 360 cylinder
    addTubeGlass(T(arcGlassSheet(RT, yBot + DOOR_H, VESPER.topY, 0, TAU, 48)));
    // -70 .. -70 + DOOR_H: open across d70 ± DOOR_HALF
    addTubeGlass(T(arcGlassSheet(RT, VESPER.topY, VESPER.topY + DOOR_H, d70 + DOOR_HALF, d70 + TAU - DOOR_HALF, 42)));
    // -70 + DOOR_H .. -32: full 360 cylinder up to sky slot
    addTubeGlass(T(arcGlassSheet(RT, VESPER.topY + DOOR_H, yTop, 0, TAU, 48)));

    // 2. Slim brushed-stainless structural rings every 3.0 m (-82 .. -32), split cleanly across any doorway height
    for (let y = yBot + 1.5; y <= yTop - 0.4; y += 3.0) {
      let cutAngle: number | null = null;
      if (y >= yBot - 0.1 && y <= yBot + DOOR_H + 0.08) cutAngle = d82;
      else if (y >= VESPER.topY - 0.1 && y <= VESPER.topY + DOOR_H + 0.08) cutAngle = d70;
      if (cutAngle !== null) {
        addTubeMetal(T(arcStrip(RT + 0.022, 0.044, y - 0.022, y + 0.022, cutAngle + DOOR_HALF, cutAngle + TAU - DOOR_HALF, 40)));
      } else {
        addTubeMetal(T(arcStrip(RT + 0.022, 0.044, y - 0.022, y + 0.022, 0, TAU, 48)));
      }
    }

    // 3. Guide rails for the car sling, the white spine tied to every ring, its guards on both floors, its foot and buffer
    buildGuideRails(i, yBot - 0.4, yTop, addTubeMetal);
    const ties: number[] = [];
    for (let y = yBot + 1.5; y <= yTop - 0.4; y += LIFT_SPINE.tiePitch) ties.push(y);
    buildSpine(i, yBot + 0.02, yTop, ties, addTubeMetal);
    for (const y of [yBot, VESPER.topY]) buildSpineGuard(i, y, addTubeMetal, addTubeGlass);
    for (const k of [-1, 1]) {
      addTubeMetal(spineBox(i, 0.24, 0.03, LIFT_SPINE.u1 - LIFT_SPINE.u0 + 0.1, (LIFT_SPINE.u0 + LIFT_SPINE.u1) / 2, k * (LIFT_SPINE.colV - 0.03), yBot + 0.015, 0.006), STEEL);
    }
    addTubeMetal(turned([[0, 0], [0.09, 0], [0.09, 0.02], [0.045, 0.035], [0.045, 0.16], [0.07, 0.17], [0.075, 0.25], [0.06, 0.27], [0, 0.27]], shaftPt(i, 2 * LIFT_HOIST.sheaveR, 0, yBot), v3(0, 1, 0), 24), IRON);

    // 4. Lower buffer collar below Halcyon island (-83.5 .. -82.0)
    const pit = new THREE.CylinderGeometry(RT + 0.04, RT + 0.04, 1.5, 36, 1, true);
    pit.scale(-1, 1, 1);
    pit.translate(lx, yBot - 0.75, lz);
    addTubeMetal(pit, { rgb: [0.3, 0.28, 0.25], metal: 0, rough: 0.7 });

    // 5. Doorway portal frames + sleek call-button beacons at Crossing (-70) and Halcyon (-82)
    for (const s of deepDoorStops) {
      const sy = LIFT_STOPS[s]!;
      const da = liftDoorDir(i, s).angle;
      // Curved transom header + flanking jamb stiles
      addTubeMetal(T(arcStrip(RT + 0.015, 0.055, sy + DOOR_H, sy + DOOR_H + 0.065, da - DOOR_HALF - 0.03, da + DOOR_HALF + 0.03, 12)));
      addTubeMetal(T(arcStrip(RT + 0.015, 0.055, sy, sy + DOOR_H, da - DOOR_HALF - 0.025, da - DOOR_HALF + 0.005, 2)));
      addTubeMetal(T(arcStrip(RT + 0.015, 0.055, sy, sy + DOOR_H, da + DOOR_HALF - 0.005, da + DOOR_HALF + 0.025, 2)));
      buildCallButton(i, s, addTubeMetal);
    }
  }

  const deepTubeMetalGeo = mergeGeometries(tubeMetalParts, false)!;
  for (const p of tubeMetalParts) p.dispose();
  deepTubeMetalGeo.computeBoundingSphere();
  const deepTubeMetalMesh = new THREE.Mesh(deepTubeMetalGeo, tubeStainlessMat);
  deepTubeMetalMesh.name = 'deepLiftTubeMetal';
  deepTubeMetalMesh.userData.noShadow = true;
  deepGroup.add(deepTubeMetalMesh);

  const deepTubeGlassGeo = mergeGeometries(tubeGlassParts, false)!;
  for (const p of tubeGlassParts) p.dispose();
  deepTubeGlassGeo.computeBoundingSphere();
  const deepTubeGlassMesh = new THREE.Mesh(deepTubeGlassGeo, kit.deep.glass);
  deepTubeGlassMesh.name = 'deepLiftTubeGlass';
  deepTubeGlassMesh.renderOrder = 3;
  deepTubeGlassMesh.userData.noShadow = true;
  deepGroup.add(deepTubeGlassMesh);

  // Deep landing sliding doors (2 lifts x 2 deep stops x 2 curved bi-parting leaves = 8 instances)
  const deepDoorProto = buildCurvedDoorLeaf(RT - 0.035, DOOR_H, 0.024);
  const deepDoorFrameMesh = new THREE.InstancedMesh(deepDoorProto.frame, deepDoorStainlessMat, 8);
  deepDoorFrameMesh.name = 'deepLiftLandingDoorFrames';
  deepDoorFrameMesh.userData.noShadow = true;
  deepDoorFrameMesh.frustumCulled = false;

  const deepDoorGlassMesh = new THREE.InstancedMesh(deepDoorProto.glass, kit.deep.glass, 8);
  deepDoorGlassMesh.name = 'deepLiftLandingDoorGlass';
  deepDoorGlassMesh.renderOrder = 3;
  deepDoorGlassMesh.userData.noShadow = true;
  deepDoorGlassMesh.frustumCulled = false;
  deepGroup.add(deepDoorFrameMesh, deepDoorGlassMesh);

  // Precompute needle local mount transform in cabin space (before cabin world translation & doorAngle rotation)
  const needleOffsetX = (dialFaceR - 0.008) * pCos;
  const needleOffsetZ = (dialFaceR - 0.008) * pSin;
  const needleBaseLocal = new THREE.Matrix4().makeTranslation(needleOffsetX, DIAL_Y, needleOffsetZ).multiply(panelBasis);

  // ---- hoist: one world-space mesh, moved in y only ----
  const hoistGeo = buildHoistGeometry();
  hoistGeo.boundingSphere = bigBound.clone();
  const hoistMesh = new THREE.Mesh(hoistGeo, hoistMat);
  hoistMesh.name = 'liftHoist';
  hoistMesh.userData.noShadow = true;
  hoistMesh.frustumCulled = false;
  voidGroup.add(hoistMesh);

  // ---- Zero-allocation per-frame update ----
  const update = (): void => {
    let litDirty = false;
    for (let i = 0; i < 2; i++) {
      const s = lifts.cabin(i);
      liftCarY.value.setComponent(i, s.y);
      uHoist.value.setComponent(i, s.y).setComponent(2 + i, liftCounterweightY(s.y));
      const ry = -s.doorAngle;

      // Cabin frame, panoramic glass, depth dial (rotated smoothly with doorAngle)
      _mTrans.makeTranslation(s.x, s.y, s.z);
      _mRot.makeRotationY(ry);
      _mCabin.multiplyMatrices(_mTrans, _mRot);
      cabinFrameMesh.setMatrixAt(i, _mCabin);
      cabinGlassMesh.setMatrixAt(i, _mCabin);
      cabinDialMesh.setMatrixAt(i, _mCabin);

      // Lit floor button highlight (docked floor lit; target stop lit while moving)
      const litVal = s.docked !== null ? s.docked : s.targetStop;
      if (litStopArray[i] !== litVal) {
        litStopArray[i] = litVal;
        litDirty = true;
      }

      // Rotating depth gauge needle (0 -> -82 m)
      const cw = dialCwAngle(s.y);
      _mNeedleRot.makeRotationZ(-cw);
      _mNeedle.multiplyMatrices(_mCabin, needleBaseLocal).multiply(_mNeedleRot);
      cabinNeedleMesh.setMatrixAt(i, _mNeedle);

      // Cabin bi-parting curved doors: leaf 0 spans [0, +DOOR_HALF] mirrored to [-DOOR_HALF, 0] via rotation -DOOR_HALF
      const slide = s.doorOpen01 * DOOR_HALF * 0.96;
      // Right leaf (+phi side): spans [0, +DOOR_HALF], slides toward +phi by +slide -> ry = -(doorAngle + slide)
      _mRot.makeRotationY(-(s.doorAngle + slide));
      _mDoor.multiplyMatrices(_mTrans, _mRot);
      cabinDoorFrameMesh.setMatrixAt(i * 2, _mDoor);
      cabinDoorGlassMesh.setMatrixAt(i * 2, _mDoor);
      // Left leaf (-phi side): spans [-DOOR_HALF, 0], slides toward -phi by -slide -> ry = -(doorAngle - DOOR_HALF - slide)
      _mRot.makeRotationY(-(s.doorAngle - DOOR_HALF - slide));
      _mDoor.multiplyMatrices(_mTrans, _mRot);
      cabinDoorFrameMesh.setMatrixAt(i * 2 + 1, _mDoor);
      cabinDoorGlassMesh.setMatrixAt(i * 2 + 1, _mDoor);

      // Deep landing doors at Crossing (-70, stop 1) and Halcyon (-82, stop 2)
      for (let dIdx = 0; dIdx < 2; dIdx++) {
        const stop = deepDoorStops[dIdx]!;
        const sy = LIFT_STOPS[stop]!;
        const da = liftDoorDir(i, stop).angle;
        const dSlide = lifts.landingDoorOpen01(i, stop) * DOOR_HALF * 0.96;
        const slot = (i * 2 + dIdx) * 2;
        _mTrans.makeTranslation(s.x, sy, s.z);

        _mRot.makeRotationY(-(da + dSlide));
        _mDoor.multiplyMatrices(_mTrans, _mRot);
        deepDoorFrameMesh.setMatrixAt(slot, _mDoor);
        deepDoorGlassMesh.setMatrixAt(slot, _mDoor);

        _mRot.makeRotationY(-(da - DOOR_HALF - dSlide));
        _mDoor.multiplyMatrices(_mTrans, _mRot);
        deepDoorFrameMesh.setMatrixAt(slot + 1, _mDoor);
        deepDoorGlassMesh.setMatrixAt(slot + 1, _mDoor);
      }
    }

    cabinFrameMesh.instanceMatrix.needsUpdate = true;
    cabinGlassMesh.instanceMatrix.needsUpdate = true;
    cabinDoorFrameMesh.instanceMatrix.needsUpdate = true;
    cabinDoorGlassMesh.instanceMatrix.needsUpdate = true;
    cabinDialMesh.instanceMatrix.needsUpdate = true;
    cabinNeedleMesh.instanceMatrix.needsUpdate = true;
    deepDoorFrameMesh.instanceMatrix.needsUpdate = true;
    deepDoorGlassMesh.instanceMatrix.needsUpdate = true;
    if (litDirty) litStopAttr.needsUpdate = true;
  };

  update();

  const tris = (g: THREE.BufferGeometry, mult = 1): number => (g.getAttribute('position').count / 3) * mult;
  const triangles =
    tris(hoistGeo) + tris(cabinFrameGeo, 2) + tris(cabinGlassGeo, 2) + tris(cabinDoorFrameGeo, 4) +
    tris(cabinDoorProto.glass, 4) + tris(dialGeo, 2) + tris(needleGeo, 2) +
    tris(deepTubeMetalGeo) + tris(deepTubeGlassGeo) + tris(deepDoorProto.frame, 8) + tris(deepDoorProto.glass, 8);

  return {
    voidGroup,
    deepGroup,
    bothZoneMaterials,
    deepMaterials,
    update,
    stats: { voidCalls: 7, deepCalls: 4, triangles: Math.round(triangles) },
  };
}
