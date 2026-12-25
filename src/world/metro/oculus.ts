import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary, MaterialName } from '../../core/types';
import { DISC_GLASS as DG, ESCALATOR, FLIGHTS, GANGWAY, HALL_VALIDATOR as HV, OCULUS, OCULUS_CONTROLS, OCULUS_DETAIL as OD, THROAT, voidRadiusAt } from '../../layoutMetro';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { GeoBag, at, boxMM, gridLathe, latheMeters, sweep, v3, type Frame, type P2 } from '../concourse/geo';
import type { MetroAssets } from './assets';
import type { DiscDisplays } from './discDisplays';
import { buildDoorEtchingPair, type DoorEtchingAtlas, type DoorEtchingPair } from './discDoorArt';
import { ENCLOSURE_DECK_END, ENCLOSURE_PARAPET_END, buildDiscGlass, doorAngle } from './discGlass';
import { hdrFromKelvin, type MetroMaterials } from './materials';

/**
 * The hall side of the oculus (spec §2.1): moulded stone curb, bronze openwork balustrade, the gangway with its
 * bronze gate (its leaves stay parked open: the doors that guard the disc are those of the glass enclosure at the end of the gangway,
 * discGlass.ts), the throat curbs and balustrades, and the carved dome underside. Everything above the floor is
 * lit by the hall sun (hall materials); the dome and soffit mouldings below the slab use the void's masked stone.
 * All coordinates come from layoutMetro.ts.
 */

const { cx: CX, cz: CZ } = OCULUS;
const TAU = Math.PI * 2;
const SOUTH = Math.PI * 1.5; // angle whose point is (CX, CZ - r)
const UP = v3(0, 1, 0);
const CURB_TOP = OCULUS.curbHeight;
const GATE_Z = CZ - OCULUS.balustradeR;
/** Dome ribs/rings keep clear of F1: across-band pad, and the vertical envelope below / above its step line (metres). */
const DOME_F1_PAD = 0.35, DOME_F1_BELOW = 1.6, DOME_F1_ABOVE = 2.6;
const RAIL_TOP = OD.handrailTopY;
const SLAB = OCULUS.slabUnderY;
const COLLAR_BOTTOM = SLAB - OD.collarDepth;

// ---------------------------------------------------------------------------------------------
// profile helpers
// ---------------------------------------------------------------------------------------------
const dedupe = (pts: P2[]): P2[] => pts.filter((p, i) => i === 0 || Math.hypot(p[0] - at(pts, i - 1)[0], p[1] - at(pts, i - 1)[1]) > 1e-6);
const deg = (d: number): number => (d * Math.PI) / 180;

/** Points on a circle arc (inclusive of both ends, degrees, CCW positive). */
function arcPts(a: number, b: number, r: number, from: number, to: number, n: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = deg(from + ((to - from) * i) / n);
    out.push([a + r * Math.cos(t), b + r * Math.sin(t)]);
  }
  return out;
}

/** S-curve (cyma) between two points, vertical tangents at both ends. Interior points only. */
function ogee(a0: number, b0: number, a1: number, b1: number, n: number): P2[] {
  const out: P2[] = [];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const s = t * t * (3 - 2 * t);
    out.push([a0 + (a1 - a0) * s, b0 + (b1 - b0) * t]);
  }
  return out;
}

/** Ring curb section, a = radial offset from r = 9.3 (inner face at the opening, r 9.02), b = height above the floor. */
const RING_CURB: P2[] = dedupe([
  [0.3, SLAB], [0.3, 0.025], ...ogee(0.3, 0.025, 0.19, CURB_TOP - 0.045, 6), [0.19, CURB_TOP - 0.045], [0.19, CURB_TOP], [-0.25, CURB_TOP],
  ...arcPts(-0.25, CURB_TOP - 0.05, 0.05, 90, 270, 8), [-0.28, CURB_TOP - 0.1], [-0.28, SLAB],
]);

/** Throat curb section, a = outward from the hole edge (face at 0). Same family as the ring curb, narrower. */
const THROAT_CURB: P2[] = dedupe([
  [OD.throatCurbWidth, SLAB], [OD.throatCurbWidth, 0.02], ...ogee(OD.throatCurbWidth, 0.02, 0.22, CURB_TOP - 0.05, 5), [0.22, CURB_TOP - 0.05], [0.22, CURB_TOP],
  [0.05, CURB_TOP], ...arcPts(0.05, CURB_TOP - 0.05, 0.05, 90, 270, 8), [0.0, CURB_TOP - 0.1], [0.0, SLAB],
]);

/** Hanging collar under the slab edge (the soffit moulding): a = outward from the opening face, free side negative. */
const COLLAR: P2[] = [
  [0.03, COLLAR_BOTTOM], [0.03, SLAB], [-0.02, SLAB], [-0.04, SLAB - 0.04], [-0.12, SLAB - 0.08], [-0.2, SLAB - 0.12], [-0.22, SLAB - 0.18], [-0.2, SLAB - 0.24], [-0.14, COLLAR_BOTTOM],
];

/** Bronze bottom rail resting on the curb: relative to the curb top. */
const RAIL_BOTTOM: P2[] = [
  [-0.12, 0], [0.12, 0], [0.12, 0.04], [0.095, 0.06], [0.095, 0.12], [0.12, 0.145], [0.12, 0.17], [-0.12, 0.17], [-0.12, 0.145], [-0.095, 0.12], [-0.095, 0.06], [-0.12, 0.04],
];
const RAIL_BOTTOM_H = 0.17;
/** Carrier under the handrail. */
const RAIL_CARRIER: P2[] = [[-0.07, 0], [0.07, 0], [0.07, 0.03], [0.045, 0.06], [0.03, 0.08], [-0.03, 0.08], [-0.045, 0.06], [-0.07, 0.03]];
const HANDRAIL_R = 0.05;
const HANDRAIL_Y = RAIL_TOP - HANDRAIL_R;
const CARRIER_Y = HANDRAIL_Y - HANDRAIL_R - 0.08;
const HANDRAIL: P2[] = arcPts(0, 0, HANDRAIL_R, 0, 330, 11).map((p) => p as P2);

const BAL_Y0 = CURB_TOP + RAIL_BOTTOM_H;
const BAL_H = CARRIER_Y - BAL_Y0;
/** Baluster turning (radius, fraction of height). */
const BALUSTER: ReadonlyArray<readonly [number, number]> = [
  [0.034, 0], [0.05, 0.02], [0.05, 0.06], [0.036, 0.1], [0.036, 0.15], [0.06, 0.23], [0.077, 0.34], [0.07, 0.5], [0.04, 0.62], [0.036, 0.68], [0.05, 0.74], [0.05, 0.94], [0.034, 1],
];

const POST_R = 0.19;
const POST_H = 1.17;
const POST: P2[] = [
  [0, 0], [POST_R, 0], [POST_R, 0.05], [0.175, 0.09], [0.15, 0.13], [0.125, 0.2], [0.115, 0.3], [0.115, 0.9], [0.13, 0.96], [0.15, 1.0],
  [POST_R, 1.03], [POST_R, 1.1], [0.15, 1.13], [0.1, 1.16], [0, POST_H],
];
const FINIAL: P2[] = [[0, 0], [0.05, 0], [0.07, 0.03], [0.085, 0.08], [0.07, 0.13], [0.04, 0.17], [0.02, 0.2], [0, 0.23]];

// ---------------------------------------------------------------------------------------------
// path helpers
// ---------------------------------------------------------------------------------------------
interface Run {
  pts: THREE.Vector3[];
  cum: number[];
  length: number;
}

function makeRun(pts: THREE.Vector3[]): Run {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(at(cum, i - 1) + at(pts, i).distanceTo(at(pts, i - 1)));
  return { pts, cum, length: at(cum, cum.length - 1) };
}
const legRun = (x0: number, z0: number, x1: number, z1: number): Run => makeRun([v3(x0, 0, z0), v3(x1, 0, z1)]);
function arcRun(r: number, a0: number, a1: number): Run {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (TAU / (OD.ringSegments * 2))));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n;
    pts.push(v3(CX + r * Math.cos(t), 0, CZ + r * Math.sin(t)));
  }
  return makeRun(pts);
}

/** Point and unit tangent at arc length s. */
function pointAt(run: Run, s: number): { p: THREE.Vector3; t: THREE.Vector3 } {
  const ss = Math.min(run.length, Math.max(0, s));
  let i = 1;
  while (i < run.pts.length - 1 && at(run.cum, i) < ss) i++;
  const p0 = at(run.pts, i - 1), p1 = at(run.pts, i);
  const seg = at(run.cum, i) - at(run.cum, i - 1);
  const f = seg > 0 ? (ss - at(run.cum, i - 1)) / seg : 0;
  return { p: p0.clone().lerp(p1, f), t: p1.clone().sub(p0).normalize() };
}

/** Frames along a run at height y: profile a = horizontal across the path, b = up. */
function runFrames(run: Run, y: number): Frame[] {
  return run.pts.map((p, i) => {
    const prev = at(run.pts, Math.max(0, i - 1)), next = at(run.pts, Math.min(run.pts.length - 1, i + 1));
    const t = next.clone().sub(prev).normalize();
    return { o: v3(p.x, y, p.z), a: v3(-t.z, 0, t.x), b: UP.clone() };
  });
}

/** Frames of a moulding hugging a straight line: `o` along the path, a = outward direction. */
const edgeFrames = (p0: THREE.Vector3, p1: THREE.Vector3, out: THREE.Vector3): Frame[] => [
  { o: p0.clone(), a: out.clone(), b: UP.clone() }, { o: p1.clone(), a: out.clone(), b: UP.clone() },
];

// ---------------------------------------------------------------------------------------------
// gate leaves (one mesh pair, vertices slid on the CPU)
// ---------------------------------------------------------------------------------------------
const LEAF_HALF = GANGWAY.halfWidth;
const LEAF_Y0 = 0.07;
const LEAF_Y1 = 1.2;
const LEAF_SLIDE = GANGWAY.halfWidth + 0.02; // an open leaf sits fully inside its pier (x from halfWidth to 2 * halfWidth)

const ease = (t: number): number => t * t * (3 - 2 * t);

export interface Gate { bronze: THREE.Mesh; glass: THREE.Mesh; setOpen(f: number): void }

/** Gate leaves on the line z = gz (the hall gangway rim by default; the Crossing-floor well rim for the bottom gate). Each call owns its geometry. */
export function buildGate(lib: MaterialLibrary, bronzeMat: THREE.Material, glassMat: THREE.Material, gz: number = GATE_Z, statics?: { bronze?: THREE.BufferGeometry | null; glass?: THREE.BufferGeometry | null }): Gate {
  const makeLeaf = (sg: 1 | -1): { bronze: THREE.BufferGeometry; glass: THREE.BufferGeometry } => {
    const bb = new GeoBag(lib, 'castIron', 1), gb = new GeoBag(lib, 'glass', 1);
    const x0 = sg > 0 ? 0.006 : -(LEAF_HALF - 0.006), x1 = sg > 0 ? LEAF_HALF - 0.006 : -0.006;
    const zt = 0.025;
    const stile = 0.07;
    const midY = 0.62;
    const box = (xa: number, ya: number, xb: number, yb: number, t = zt): void => { bb.add(boxMM(xa, ya, gz - t, xb, yb, gz + t)); };
    box(x0, LEAF_Y0, x0 + stile, LEAF_Y1);
    box(x1 - stile, LEAF_Y0, x1, LEAF_Y1);
    box(x0, LEAF_Y0, x1, LEAF_Y0 + 0.14);
    box(x0, LEAF_Y1 - 0.09, x1, LEAF_Y1);
    box(x0 + stile, midY - 0.02, x1 - stile, midY + 0.02, 0.02);
    box((x0 + x1) / 2 - 0.015, LEAF_Y0 + 0.14, (x0 + x1) / 2 + 0.015, LEAF_Y1 - 0.09, 0.02);
    const pane = (ya: number, yb: number): void => { gb.add(boxMM(x0 + stile * 0.9, ya, gz - 0.006, x1 - stile * 0.9, yb, gz + 0.006)); };
    pane(LEAF_Y0 + 0.12, midY - 0.015);
    pane(midY + 0.015, LEAF_Y1 - 0.07);
    return { bronze: bb.merge()!, glass: gb.merge()! };
  };
  const R = makeLeaf(1), L = makeLeaf(-1);
  // `st`: static geometry of the same material folded into the same mesh (sign 0: it never slides), so it costs no extra draw call
  const combine = (a: THREE.BufferGeometry, b: THREE.BufferGeometry, st?: THREE.BufferGeometry | null): { geo: THREE.BufferGeometry; base: Float32Array; sign: Float32Array } => {
    const geo = mergeGeometries(st ? [st, a, b] : [a, b], false);
    const base = Float32Array.from((geo.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage).array);
    const sign = new Float32Array(geo.getAttribute('position').count);
    const n0 = st ? st.getAttribute('position').count : 0;
    sign.fill(1, n0, n0 + a.getAttribute('position').count);
    sign.fill(-1, n0 + a.getAttribute('position').count);
    return { geo, base, sign };
  };
  const cb = combine(R.bronze, L.bronze, statics?.bronze), cg = combine(R.glass, L.glass, statics?.glass);
  const mk = (c: { geo: THREE.BufferGeometry }, m: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(c.geo, m);
    c.geo.computeBoundingSphere();
    c.geo.boundingSphere!.radius += 2.6; // vertices move on the CPU: the bound covers the open leaves
    mesh.userData.noShadow = true; // the static shadow map would freeze one gate state
    return mesh;
  };
  const bronze = mk(cb, bronzeMat), glass = mk(cg, glassMat);
  glass.renderOrder = 2;
  const slide = (c: { geo: THREE.BufferGeometry; base: Float32Array; sign: Float32Array }, d: number): void => {
    const pos = c.geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setX(i, c.base[i * 3]! + c.sign[i]! * d);
    pos.needsUpdate = true;
  };
  return { bronze, glass, setOpen(f: number): void { const d = LEAF_SLIDE * ease(f); slide(cb, d); slide(cg, d); } };
}

// ---------------------------------------------------------------------------------------------
// gate pilasters
// ---------------------------------------------------------------------------------------------
/** Fluted shaft cross-section (a = x, b = z): three shallow flutes on each broad face. */
function flutedSection(w: number, d: number): P2[] {
  const hx = w / 2, hz = d / 2, fw = 0.024, depth = 0.011;
  const centres = [-0.062, 0, 0.062];
  const face = (sgz: 1 | -1): P2[] => {
    const out: P2[] = [];
    const xs = sgz < 0 ? centres : [...centres].reverse(); // travel direction keeps the section CCW
    for (const c of xs) {
      for (let i = 0; i <= 6; i++) {
        const t = (i / 6) * 2 - 1; // -1..1 across the flute
        const x = sgz < 0 ? c + t * fw : c - t * fw;
        out.push([x, sgz * (hz - depth * (1 - t * t))]);
      }
    }
    return out;
  };
  return [[-hx, -hz], ...face(-1), [hx, -hz], [hx, hz], ...face(1), [-hx, hz]];
}
const PILASTER_SECTION = flutedSection(GANGWAY.pilasterW, GANGWAY.pierDepth);

/**
 * The two slim bronze pilasters per side of a gangway gate (inner at the opening, outer where the parked leaf stops) joined by a
 * light bronze head and foot rail. They stand on the hall side of the leaf line so the open leaves tuck behind them.
 */
export function addGatePilasters(bronze: GeoBag, brass: GeoBag, gz: number, y0: number): void {
  const hw = GANGWAY.halfWidth, W = GANGWAY.pilasterW, ph = GANGWAY.pierHeight;
  const zc = gz - GANGWAY.pilasterSetback;
  const finial = latheMeters(FINIAL, 10, 1, 1);
  const bx = (x0: number, ya: number, x1: number, yb: number, hz: number): void => {
    bronze.add(boxMM(Math.min(x0, x1), y0 + ya, zc - hz, Math.max(x0, x1), y0 + yb, zc + hz));
  };
  for (const sg of [1, -1] as const) {
    const xs = [hw + W / 2, GANGWAY.pierOuterX - W / 2];
    for (const px of xs.map((x) => sg * x)) {
      bx(px - 0.155, 0, px + 0.155, 0.12, 0.14);                       // plinth
      bx(px - 0.14, 0.12, px + 0.14, 0.17, 0.125);                     // step
      const fr: Frame[] = [0.17, ph - 0.17].map((y) => ({ o: v3(px, y0 + y, zc), a: v3(1, 0, 0), b: v3(0, 0, 1) }));
      bronze.add(sweep(PILASTER_SECTION, fr, { closed: true }));      // fluted shaft
      bx(px - 0.14, ph - 0.17, px + 0.14, ph - 0.12, 0.125);           // necking
      brass.add(boxMM(px - 0.165, y0 + ph - 0.12, zc - 0.14, px + 0.165, y0 + ph - 0.05, zc + 0.14)); // capital
      brass.add(boxMM(px - 0.18, y0 + ph - 0.05, zc - 0.155, px + 0.18, y0 + ph, zc + 0.155));        // abacus
      brass.add(finial, new THREE.Matrix4().makeTranslation(px, y0 + ph, zc));
    }
    const xa = sg * (hw + W), xb = sg * (GANGWAY.pierOuterX - W);
    bx(xa, ph - 0.33, xb, ph - 0.27, 0.03);                            // head rail
    bx(xa, 0.28, xb, 0.34, 0.03);                                      // foot rail
  }
}

// ---------------------------------------------------------------------------------------------
// scan validators
// ---------------------------------------------------------------------------------------------
/** Light level of a validator's ring for the player's distance: idle beyond `nearDist` + 0.4 m, full inside `nearDist`. */
export function validatorGlow(dist: number): number {
  const t = Math.min(1, Math.max(0, (HV.nearDist + 0.4 - dist) / 0.4));
  return HV.idle + (HV.peak - HV.idle) * t * t * (3 - 2 * t);
}
/** Reader head: tilt of its face from the horizontal (toward the visitor, south), face radius. */
const READER = { tilt: 0.62, r: 0.098 } as const;

/**
 * Two turned bronze steles in the balustrade's vocabulary: a fluted, gently swelling shaft on a brass-ringed foot, a moulded neck and a
 * tilted round head with a brass bezel. Returns the readers (smoked glass, light ring, contactless mark) as one mesh; its ring level is set
 * per stele.
 */
function addValidators(bronze: GeoBag, brass: GeoBag): { mesh: THREE.Mesh; set(i: number, level: number): void } {
  const H = HV.bodyHeight, shaftY0 = 0.15, shaftY1 = H - 0.2;
  const foot = latheMeters([[0, 0], [0.155, 0], [0.155, 0.035], [0.142, 0.05], [0.125, 0.062], [0.105, 0.075], [0.098, 0.1], [0.112, 0.115], [0.112, 0.13], [0.09, 0.145], [0.084, shaftY0]], 40, 1, 1);
  const footRing = latheMeters([[0.106, 0.098], [0.116, 0.104], [0.119, 0.113], [0.116, 0.122], [0.106, 0.128]], 40, 1, 1);
  const flutes = 14, ys = Array.from({ length: 15 }, (_, i) => shaftY0 + ((shaftY1 - shaftY0) * i) / 14);
  const shaft = gridLathe(flutes * 8, ys, (phi, y) => {
    const t = (y - shaftY0) / (shaftY1 - shaftY0);
    const body = 0.083 - 0.021 * t ** 1.5;
    const fade = Math.min(1, t / 0.07, (1 - t) / 0.07); // the flutes die into the mouldings
    return body - 0.007 * Math.sqrt(Math.max(0, fade)) * Math.pow(Math.abs(Math.sin((phi * flutes) / 2)), 0.7);
  }, 1, 1);
  const neck = latheMeters([[0.062, shaftY1], [0.074, shaftY1 + 0.012], [0.078, shaftY1 + 0.024], [0.074, shaftY1 + 0.036], [0.05, shaftY1 + 0.05], [0.042, shaftY1 + 0.08], [0.05, shaftY1 + 0.112], [0.03, shaftY1 + 0.13]], 36, 1, 1);
  const neckRing = latheMeters([[0.074, shaftY1 + 0.014], [0.082, shaftY1 + 0.019], [0.084, shaftY1 + 0.025], [0.082, shaftY1 + 0.031], [0.074, shaftY1 + 0.036]], 36, 1, 1);
  // head, turned about its own axis (+y = the face normal), then tilted toward the visitor
  const R = READER.r;
  const headBack = latheMeters([[0, -0.052], [0.045, -0.05], [0.08, -0.04], [0.104, -0.022], [0.113, 0], [0.113, 0.012]], 48, 1, 1);
  const bezel = latheMeters([[0.113, 0.008], [0.117, 0.013], [0.116, 0.021], [0.108, 0.026], [0.101, 0.023], [R, 0.014]], 48, 1, 1);
  const parts: THREE.BufferGeometry[] = [];
  const glow = hdrFromKelvin(3000, 1);
  const paint = (g: THREE.BufferGeometry, rgb: readonly [number, number, number], side: number): THREE.BufferGeometry => {
    const o = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k);
    const n = o.getAttribute('position').count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(rgb, i * 3);
    o.setAttribute('color', new THREE.BufferAttribute(c, 3));
    o.setAttribute('aRing', new THREE.BufferAttribute(new Float32Array(n).fill(side), 1));
    return o;
  };
  ([-1, 1] as const).forEach((s, i) => {
    const M = new THREE.Matrix4().makeTranslation(s * HV.x, HV.y, HV.z);
    for (const g of [foot, shaft, neck]) bronze.add(g, M);
    for (const g of [footRing, neckRing]) brass.add(g, M);
    const T = new THREE.Matrix4().makeTranslation(s * HV.x, HV.y + H - 0.062, HV.z - 0.012).multiply(new THREE.Matrix4().makeRotationX(-READER.tilt));
    bronze.add(headBack, T);
    brass.add(bezel, T);
    const face = latheMeters([[R, 0.0135], [R * 0.7, 0.0165], [0, 0.0175]], 48, 1, 1).applyMatrix4(T);
    parts.push(paint(face, [0.012, 0.0105, 0.009], 0));
    const ring = latheMeters([[0.083, 0.0166], [0.0765, 0.0172]], 64, 1, 1).applyMatrix4(T);
    parts.push(paint(ring, [glow.r, glow.g, glow.b], i + 1));
    // contactless mark: three arcs and a dot, etched warm
    const mark = (r0: number, r1: number, a0: number, a1: number): THREE.BufferGeometry => {
      const g = new THREE.RingGeometry(r0, r1, 20, 1, a0, a1 - a0);
      g.rotateX(-Math.PI / 2);
      g.translate(-0.016, 0.0185, 0);
      return g.applyMatrix4(T);
    };
    for (const r of [0.018, 0.03, 0.042]) parts.push(paint(mark(r - 0.0022, r + 0.0022, -0.72, 0.72), [0.62, 0.5, 0.36], 0));
    parts.push(paint(mark(0, 0.0055, 0, TAU), [0.62, 0.5, 0.36], 0));
  });
  const uRing = { value: new THREE.Vector2(HV.idle, HV.idle) };
  const mat = new THREE.MeshPhysicalMaterial({ name: 'hallValidatorReader', color: 0xffffff, vertexColors: true, roughness: 0.07, metalness: 0, envMapIntensity: 1.2, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRing = uRing;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRing;\nvarying float vRing;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRing = aRing;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uRing;\nvarying float vRing;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (vRing > 0.5) { totalEmissiveRadiance += vColor.rgb * (vRing > 1.5 ? uRing.y : uRing.x); diffuseColor.rgb = vec3(0.0); }`);
  };
  mat.customProgramCacheKey = () => 'hallValidatorReader';
  const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, mat);
  mesh.name = 'hallValidatorReaders';
  mesh.userData.noShadow = true;
  return { mesh, set: (i, level) => { if (i === 0) uRing.value.x = level; else uRing.value.y = level; } };
}

// ---------------------------------------------------------------------------------------------
// builder
// ---------------------------------------------------------------------------------------------
export interface PedestalAnimState {
  press: number;   // 0..1 button plunge
  active: boolean; // countdown or en-route call
  sealed: boolean; // shelter drill hold
  paused?: boolean; // secret mid-shaft hold
  exhibition?: boolean; // secret slow observatory ride mode
  doorGlow?: THREE.Vector3; // recessed seam light color for the Grand Hall glass doors
}

export interface OculusBuild {
  group: THREE.Group;
  /** Mount the Grand Hall 1910-2035 fluted bronze lift call pedestal and optional split-compass door etching. */
  mountPedestal(assets: MetroAssets, displays: DiscDisplays, doorEtching?: DoorEtchingAtlas): void;
  /** Per displayed frame: the disc's height with the doors and clamps of its enclosure; the validators wake as the player nears. */
  update(lift: { discY: number; doors: number; clamps: number }, feet: { x: number; y: number; z: number }, pedestal?: PedestalAnimState, realClock?: number): void;
}

export function buildOculus(lib: MaterialLibrary, kit: MetroMaterials): OculusBuild {
  const group = new THREE.Group();
  group.name = 'metroOculus';

  // hall-lit materials (the sun mask belongs to the void set only)
  const hallBronze = new THREE.MeshStandardMaterial({ name: 'oculusBronze', color: 0x5b4126, metalness: 0.88, roughness: 0.4 });
  const hallBrass = (lib.get('brass') as THREE.MeshStandardMaterial).clone();
  hallBrass.name = 'oculusBrass';
  const inlayBrass = hallBrass.clone();
  inlayBrass.name = 'oculusInlayBrass';
  inlayBrass.polygonOffset = true; inlayBrass.polygonOffsetFactor = -2; inlayBrass.polygonOffsetUnits = -2; // wins against the coplanar floor
  const hallGlass = new THREE.MeshPhysicalMaterial({
    name: 'oculusGlass', color: 0xe4f2ee, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.14, depthWrite: false, envMapIntensity: 1.4,
  });
  // the panes behind the throat balusters stand close to the eye against dark bronze: almost no body, only a faint reflection
  const throatGlassMat = hallGlass.clone();
  throatGlassMat.name = 'oculusThroatGlass'; throatGlassMat.opacity = 0.05; throatGlassMat.envMapIntensity = 0.35;
  const stoneMat = lib.get('floorMarble');
  const darkMat = lib.get('darkMarble');

  const stone = new GeoBag(lib, 'floorMarble');
  const dark = new GeoBag(lib, 'darkMarble');
  const bronze = new GeoBag(lib, 'castIron', 1);
  const brass = new GeoBag(lib, 'brass');
  const inlayBag = new GeoBag(lib, 'brass');
  const glass = new GeoBag(lib, 'glass', 1), throatGlass = new GeoBag(lib, 'glass', 1);
  const voidStone = new GeoBag(lib, 'wallStone', kit.metersPerTile.carvedStone);

  // ---- curb ring: 96-grid vertices identical to the floor hole ---------------------------------
  const step = TAU / OD.ringSegments;
  const gapA = SOUTH + OD.curbGapSteps * step;
  const gapB = SOUTH + TAU - OD.curbGapSteps * step;
  const ringFrames = (a0: number, a1: number, r: number, n: number): Frame[] => {
    const fr: Frame[] = [];
    for (let i = 0; i <= n; i++) {
      const t = a0 + ((a1 - a0) * i) / n;
      const radial = v3(Math.cos(t), 0, Math.sin(t));
      fr.push({ o: v3(CX + r * radial.x, 0, CZ + r * radial.z), a: radial, b: UP.clone() });
    }
    return fr;
  };
  stone.add(sweep(RING_CURB, ringFrames(gapA, gapB, OCULUS.balustradeR, OD.ringSegments - 2 * OD.curbGapSteps), { closed: true, caps: true }));

  // brass inlay flush in the floor, just outside the curb; broken where the throat holes come close and at the gangway
  {
    const [r0, r1] = OD.inlayR;
    const rm = (r0 + r1) / 2;
    const inlay: P2[] = [[r0 - rm, 0], [r1 - rm, 0], [r1 - rm, 0.006], [r0 - rm, 0.006]];
    const inThroat = (x: number, z: number): boolean => THROAT.bands.some(([a, b]) => x > a - 0.25 && x < b + 0.25 && z < THROAT.zMax + 0.25);
    const n = OD.ringSegments * 2;
    let cur: Frame[] = [];
    const flush = (): void => { if (cur.length >= 2) inlayBag.add(sweep(inlay, cur, { closed: true, caps: true })); cur = []; };
    for (let i = 0; i <= n; i++) {
      const t = gapA + ((gapB - gapA) * i) / n;
      const radial = v3(Math.cos(t), 0, Math.sin(t));
      const x = CX + rm * radial.x, z = CZ + rm * radial.z;
      if (inThroat(x, z)) { flush(); continue; }
      cur.push({ o: v3(x, 0.0, z), a: radial, b: UP.clone() });
    }
    flush();
  }

  // ---- soffit collar under the slab at the ring ------------------------------------------------
  voidStone.add(sweep(COLLAR, ringFrames(0, TAU, OCULUS.r, OD.ringSegments * 2), { closed: true }));

  // ---- balustrade ---------------------------------------------------------------------------------
  const balusters: THREE.Matrix4[] = [];
  const posts: Array<{ p: THREE.Vector3 }> = [];
  function balustrade(run: Run): void {
    const fr = runFrames(run, 0);
    const at0 = (y: number): Frame[] => fr.map((f) => ({ ...f, o: f.o.clone().setY(y) }));
    bronze.add(sweep(RAIL_BOTTOM, at0(CURB_TOP), { closed: true, caps: true }));
    bronze.add(sweep(RAIL_CARRIER, at0(CARRIER_Y), { closed: true, caps: true }));
    brass.add(sweep(HANDRAIL, at0(HANDRAIL_Y), { closed: true }));
    const nSeg = Math.max(1, Math.round(run.length / OD.postSpacing));
    const clear = POST_R + 0.08;
    for (let i = 0; i <= nSeg; i++) {
      const p = pointAt(run, (run.length * i) / nSeg).p;
      if (!posts.some((q) => q.p.distanceTo(p) < 0.1)) posts.push({ p }); // runs meeting at a corner share one post
    }
    for (let i = 0; i < nSeg; i++) {
      const s0 = (run.length * i) / nSeg + clear, s1 = (run.length * (i + 1)) / nSeg - clear;
      const n = Math.max(1, Math.round((s1 - s0) / OD.balusterPitch));
      for (let k = 0; k <= n; k++) {
        const { p } = pointAt(run, s0 + ((s1 - s0) * k) / n);
        balusters.push(new THREE.Matrix4().makeTranslation(p.x, BAL_Y0, p.z));
      }
    }
  }
  const gapDeg = deg(OD.balustradeGapDeg);
  balustrade(arcRun(OCULUS.balustradeR, SOUTH + gapDeg, SOUTH + TAU - gapDeg));

  const postGeo = latheMeters(POST, 12, 1, 1);
  const finialGeo = latheMeters(FINIAL, 10, 1, 1);

  /** Clear glass on the throat side of a balustrade leg, between its posts, in a slim bronze channel with a bronze bead along the top. */
  function glazeLeg(run: Run, inside: THREE.Vector3): void {
    const p0 = at(run.pts, 0), p1 = at(run.pts, 1), t = p1.clone().sub(p0).normalize(), a = v3(-t.z, 0, t.x);
    if (a.dot(inside.clone().sub(p0)) < 0) a.negate();
    const nSeg = Math.max(1, Math.round(run.length / OD.postSpacing)), clear = POST_R + 0.01, g = OD.throatGlass;
    const bar = (s0: number, s1: number, half: number, y0: number, y1: number): THREE.BufferGeometry =>
      sweep([[g.offset - half, y0], [g.offset + half, y0], [g.offset + half, y1], [g.offset - half, y1]], edgeFrames(p0.clone().addScaledVector(t, s0), p0.clone().addScaledVector(t, s1), a), { closed: true, caps: true });
    for (let i = 0; i < nSeg; i++) {
      const s0 = (run.length * i) / nSeg + clear, s1 = (run.length * (i + 1)) / nSeg - clear;
      bronze.add(bar(s0, s1, 0.014, CURB_TOP, CURB_TOP + 0.05));
      bronze.add(bar(s0, s1, 0.009, g.top - 0.004, g.top + 0.012));
      throatGlass.add(bar(s0 + 0.01, s1 - 0.01, 0.006, CURB_TOP + 0.05, g.top));
    }
  }

  // ---- throats --------------------------------------------------------------------------------------
  const [zMin, zMax] = [THROAT.zMin, THROAT.zMax];
  const cw = OD.throatCurbWidth;
  const off = cw / 2;
  for (const sg of [1, -1] as const) {
    const band = THROAT.bands.find(([a, b]) => Math.sign(a + b) === sg)!;
    const xIn = sg > 0 ? band[0] : band[1], xOut = sg > 0 ? band[1] : band[0]; // hole edges: nearer / farther from the axis
    const toAxis = v3(-sg, 0, 0), away = v3(sg, 0, 0), north = v3(0, 0, 1);
    // curbs lining the hole edge (face on the edge, section outward)
    stone.add(sweep(THROAT_CURB, edgeFrames(v3(xIn, 0, zMin), v3(xIn, 0, OD.throatInnerCurbZMax), toAxis), { closed: true, caps: true }));
    stone.add(sweep(THROAT_CURB, edgeFrames(v3(xOut, 0, zMin), v3(xOut, 0, zMax), away), { closed: true, caps: true }));
    stone.add(sweep(THROAT_CURB, edgeFrames(v3(sg * OD.throatNorthInnerX, 0, zMax), v3(xOut + sg * cw, 0, zMax), north), { closed: true, caps: true }));
    // the carved soffit edge where F1 dives under the slab
    voidStone.add(sweep(COLLAR, edgeFrames(v3(sg * OD.throatNorthInnerX, 0, zMax), v3(xOut, 0, zMax), north), { closed: true, caps: true }));
    // bronze balustrade on the curbs
    const zEndIn = OD.throatInnerCurbZMax + 0.25, zNorth = zMax + off;
    // (the short third run closes the corner beside the oculus ring)
    const xi = xIn - sg * off, xo = xOut + sg * off, xn = sg * (OD.throatNorthInnerX + 0.2);
    for (const leg of [[xi, zMin + 0.15, xi, zEndIn], [xo, zMin + 0.15, xo, zNorth], [xi, zEndIn, xn, zNorth], [xo, zNorth, xn, zNorth]] as const) {
      const run = legRun(...leg);
      balustrade(run);
      glazeLeg(run, v3((xIn + xOut) / 2, 0, (zMin + zMax) / 2));
    }
  }
  for (const { p } of posts) {
    const m = new THREE.Matrix4().makeTranslation(p.x, CURB_TOP, p.z);
    bronze.add(postGeo, m);
    brass.add(finialGeo, new THREE.Matrix4().makeTranslation(p.x, CURB_TOP + POST_H, p.z));
  }

  // ---- gangway ------------------------------------------------------------------------------------
  const zA = GATE_Z - 0.4;                                  // under the sill plate
  const zB = CZ - ENCLOSURE_DECK_END;                       // deck end, under the threshold of the glass doors
  const hw = GANGWAY.halfWidth;
  dark.add(boxMM(-hw, -0.1, zA, hw, -0.004, zB));
  const girder: P2[] = [
    [-0.12, -GANGWAY.girderDepth], [0.12, -GANGWAY.girderDepth], [0.12, -0.22], [0.17, -0.2], [0.17, -0.08], [0.12, -0.05], [0.12, 0], [-0.12, 0],
  ];
  const capP: P2[] = [[-0.055, 0], [0.055, 0], [0.055, 0.05], [0.035, 0.09], [-0.035, 0.09], [-0.055, 0.05]];
  const pz0 = GATE_Z + 0.2, pz1 = CZ - ENCLOSURE_PARAPET_END;
  for (const sg of [1, -1] as const) {
    bronze.add(sweep(girder, edgeFrames(v3(sg * hw, 0, zA), v3(sg * hw, 0, zB), v3(sg, 0, 0)), { closed: true, caps: true }));
    bronze.add(boxMM(sg * hw - 0.045, 0, pz0, sg * hw + 0.045, 0.1, pz1));
    const capY = GANGWAY.parapetHeight - 0.09;
    bronze.add(sweep(capP, edgeFrames(v3(sg * hw, capY, pz0), v3(sg * hw, capY, pz1), v3(sg, 0, 0)), { closed: true, caps: true }));
    const nb = Math.max(1, Math.round((pz1 - pz0) / GANGWAY.stanchionPitch));
    for (let i = 0; i <= nb; i++) {
      const z = pz0 + ((pz1 - pz0) * i) / nb;
      bronze.add(boxMM(sg * hw - 0.022, 0.1, z - 0.022, sg * hw + 0.022, capY, z + 0.022));
      if (i < nb) {
        const zn = pz0 + ((pz1 - pz0) * (i + 1)) / nb;
        glass.add(boxMM(sg * hw - 0.007, 0.12, z + 0.035, sg * hw + 0.007, capY - 0.02, zn - 0.035));
      }
    }
  }
  // brass sill across the gate line (covers the curb gap, sits on the hall floor)
  brass.add(boxMM(-hw - 0.1, 0, GATE_Z - 0.3, hw + 0.1, 0.02, GATE_Z + 0.3));

  // gate pilasters: slim bronze, fluted, brass capital and finial; the leaves slide behind them
  addGatePilasters(bronze, brass, GATE_Z, 0);
  const validators = addValidators(bronze, brass);
  group.add(validators.mesh);

  // ---- carved dome underside ------------------------------------------------------------------------
  {
    const RIB: P2[] = [
      [-0.15, -0.03], [0.15, -0.03], [0.15, 0.04], [0.11, 0.07], [0.11, 0.11], [0.065, 0.15], [-0.065, 0.15], [-0.11, 0.11], [-0.11, 0.07], [-0.15, 0.04],
    ];
    const meridian = (y: number): { r: number; radial: number; up: number } => {
      const e = 0.05;
      const dr = (voidRadiusAt(y - e) - voidRadiusAt(y + e)) / (2 * e); // dr/d(-y)
      // path goes down: tangent (dr, -1) in (radial, y); inward normal = (dy, -dr) = (-1, -dr)
      const L = Math.hypot(dr, 1);
      return { r: voidRadiusAt(y), radial: -1 / L, up: -dr / L };
    };
    // F1 dives through the dome on the outer bands: ribs and rings stop short of its swept volume (truss underside to rider
    // headroom), otherwise they read as beams crossing the flight seen from the throat.
    const f1 = FLIGHTS.find((f) => f.id === 'F1')!;
    const tan30 = Math.tan((ESCALATOR.angleDeg * Math.PI) / 180);
    const inF1 = (p: THREE.Vector3): boolean => {
      if (!f1.bands.some(([a, b]) => p.x > a - DOME_F1_PAD && p.x < b + DOME_F1_PAD)) return false;
      const line = f1.yFrom - Math.max(0, p.z - f1.from) * tan30;
      return p.z > f1.from - DOME_F1_PAD - 2 && p.y > line - DOME_F1_BELOW && p.y < line + DOME_F1_ABOVE;
    };
    const sweepClear = (fr: Frame[], caps: boolean): void => {
      let run: Frame[] = [];
      const flush = (): void => { if (run.length >= 2) voidStone.add(sweep(RIB, run, { closed: true, caps: true })); run = []; };
      let cut = false;
      for (const f of fr) {
        if (inF1(f.o)) { cut = true; flush(); } else run.push(f);
      }
      if (!cut && run.length >= 2) { voidStone.add(sweep(RIB, run, { closed: true, caps })); return; }
      flush();
    };
    const ys: number[] = [];
    for (let y = OD.ribYTop; y >= OD.ribYBottom - 1e-6; y -= 0.25) ys.push(y);
    for (let k = 0; k < OD.ribCount; k++) {
      const phi = (k / OD.ribCount) * TAU;
      const rad = v3(Math.cos(phi), 0, Math.sin(phi)), tan = v3(-Math.sin(phi), 0, Math.cos(phi));
      const fr: Frame[] = ys.map((y) => {
        const m = meridian(y);
        return { o: v3(CX + m.r * rad.x, y, CZ + m.r * rad.z), a: tan.clone(), b: rad.clone().multiplyScalar(m.radial).add(v3(0, m.up, 0)).normalize() };
      });
      sweepClear(fr, true);
    }
    const nRing = OD.ringSegments * 2;
    for (const y of OD.ribRingYs) {
      const m = meridian(y);
      const alongM = v3(0, 0, 0);
      const fr: Frame[] = [];
      for (let i = 0; i <= nRing; i++) {
        const phi = (i / nRing) * TAU;
        const rad = v3(Math.cos(phi), 0, Math.sin(phi));
        // a = along the meridian (down-and-out), b = inward normal
        alongM.copy(rad).multiplyScalar(-m.up).add(v3(0, m.radial, 0)).normalize(); // perpendicular to the normal in the meridian plane
        const bvec = rad.clone().multiplyScalar(m.radial).add(v3(0, m.up, 0)).normalize();
        fr.push({ o: v3(CX + m.r * rad.x, y, CZ + m.r * rad.z), a: alongM.clone(), b: bvec });
      }
      sweepClear(fr, false);
    }
  }

  // ---- meshes ----------------------------------------------------------------------------------------
  const addMesh = (bag: GeoBag, mat: THREE.Material, name: string, renderOrder = 0): void => {
    const geo = bag.merge();
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.renderOrder = renderOrder;
    if (mat.transparent) m.userData.noShadow = true;
    group.add(m);
  };
  addMesh(stone, stoneMat, 'oculusStone');
  addMesh(dark, darkMat, 'oculusDeck');
  addMesh(bronze, hallBronze, 'oculusBronze'); // static bronze casts shadows, so it stays its own mesh; the gate frames are a second call
  // parapet glass shares the gate-glass mesh (no shadows either way): one draw call fewer
  const gate = buildGate(lib, hallBronze, hallGlass, GATE_Z, { glass: glass.merge() });
  gate.bronze.name = 'oculusGateFrames';
  gate.glass.name = 'oculusGlass';
  group.add(gate.bronze, gate.glass);
  addMesh(throatGlass, throatGlassMat, 'oculusThroatGlass', 2);
  addMesh(brass, hallBrass, 'oculusBrass');
  addMesh(inlayBag, inlayBrass, 'oculusInlay');
  addMesh(voidStone, kit.carvedStone, 'oculusDome');

  const balGeo = latheMeters(BALUSTER.map(([r, f]): P2 => [r, f * BAL_H]), 8, 1, 1);
  const bal = new THREE.InstancedMesh(balGeo, hallBronze, balusters.length);
  balusters.forEach((m, i) => bal.setMatrixAt(i, m));
  bal.instanceMatrix.needsUpdate = true;
  bal.name = 'oculusBalusters';
  group.add(bal);


  const ringLevel: [number, number] = [HV.idle, HV.idle];
  let lastS = performance.now() / 1000;
  gate.setOpen(1);
  const enclosure = buildDiscGlass(lib);
  group.add(enclosure.group);

  const TOP_BTN_NORMAL = v3(0, 0.8090, 0.5878).normalize();
  const BTN_PLUNGE_M = 0.0025;
  let pedBtn: THREE.Object3D | null = null;
  let pedBtnBase: THREE.Vector3 | null = null;
  let pedRingMat: THREE.MeshStandardMaterial | null = null;
  let topDoorEtching: DoorEtchingPair | null = null;
  let pedMounted = false;

  const mountPedestal = (assets: MetroAssets, displays: DiscDisplays, doorEtching?: DoorEtchingAtlas): void => {
    if (pedMounted) return;
    pedMounted = true;
    if (doorEtching) {
      topDoorEtching = buildDoorEtchingPair({
        radius: DG.leafR + 0.011,
        yBottom: 0.10,
        yTop: 2.34,
        gapAngle: 0.0012,
        endAngle: ((DG.doorHalfDeg + 0.95) * Math.PI) / 180 - 0.034 / DG.leafR,
        bandIndex: 0,
        material: doorEtching.material,
        pivotCenter: [CX, CZ],
        name: 'oculusTopDoorEtching',
      });
      group.add(topDoorEtching.group);
    }
    const P = OCULUS_CONTROLS.topPedestal;
    const ped = assets.node('oculus:pedestal_top').clone(true);
    ped.name = 'oculusPedestalTop';
    ped.position.set(P.x, P.y, P.z);
    // glTF front is +Z; rotateY(PI - yaw) with yaw=0.42 faces (+sin 0.42, 0, -cos 0.42) toward the approaching walker on the gangway.
    ped.rotation.set(0, Math.PI - P.yaw, 0);

    const satinSrc = lib.get('metroSteelSatin' as MaterialName) as THREE.MeshStandardMaterial;
    const satinMat = satinSrc.clone();
    satinMat.name = 'oculusPedestalTopSatin';
    const glassSrc = lib.get('metroGlassBlack' as MaterialName) as THREE.MeshStandardMaterial;
    const glassMat = glassSrc.clone();
    glassMat.name = 'oculusPedestalTopGlass';
    pedRingMat = new THREE.MeshStandardMaterial({
      name: 'oculusPedestalTopRing',
      color: 0x221a12,
      emissive: 0xffe4bd,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.0,
    });
    excludeDirectionalLight(pedRingMat);

    ped.traverse((o) => {
      const n = String(o.userData.name ?? o.name);
      if (n === 'oculus:pedestal_top_button') {
        pedBtn = o;
        pedBtnBase = o.position.clone();
      }
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.userData.noShadow = true;
      if (n === 'oculus:pedestal_top_screen') {
        mesh.geometry = mesh.geometry.clone();
        displays.applyRegionUVs(mesh.geometry, 'topStrip');
        mesh.material = displays.material;
      } else if (n === 'oculus:pedestal_top_ring') {
        mesh.material = pedRingMat!;
      } else {
        const matName = String(mesh.userData.mat ?? '');
        if (matName === 'castIron') mesh.material = hallBronze;
        else if (matName === 'brass') mesh.material = hallBrass;
        else if (matName === 'metroSteelSatin') mesh.material = satinMat;
        else if (matName === 'metroGlassBlack') mesh.material = glassMat;
      }
    });
    group.add(ped);
  };

  return {
    group,
    mountPedestal,
    update(lift, feet, pedestal, realClock = 0): void {
      enclosure.update(lift.discY, lift.doors, lift.clamps, pedestal?.doorGlow);
      topDoorEtching?.setOpen(doorAngle(lift.doors));
      if (pedestal && pedBtn && pedBtnBase && pedRingMat) {
        pedBtn.position.copy(pedBtnBase).addScaledVector(TOP_BTN_NORMAL, -BTN_PLUNGE_M * pedestal.press);
        if (pedestal.sealed) {
          pedRingMat.emissive.setHex(0xd89a45);
          pedRingMat.emissiveIntensity = 0.55;
        } else if (pedestal.paused) {
          pedRingMat.emissive.setHex(0xd89a45);
          pedRingMat.emissiveIntensity = 0.80 + 0.55 * (0.5 + 0.5 * Math.sin(realClock * 3.0));
        } else if (pedestal.exhibition) {
          pedRingMat.emissive.setHex(0x9ec4e8);
          pedRingMat.emissiveIntensity = 0.62 + 0.30 * (0.5 + 0.5 * Math.sin(realClock * 1.6));
        } else if (pedestal.active) {
          pedRingMat.emissive.setHex(0xffe4bd);
          pedRingMat.emissiveIntensity = 0.85 + 0.75 * (0.5 + 0.5 * Math.sin(realClock * 3.8));
        } else {
          pedRingMat.emissive.setHex(0xffe4bd);
          pedRingMat.emissiveIntensity = 0.85;
        }
      }
      const nowS = performance.now() / 1000;
      const dt = Math.min(0.1, nowS - lastS); // REAL time: they must work at ?timescale=0 too
      lastS = nowS;
      const k = 1 - Math.exp(-dt / 0.12);
      for (let i = 0; i < 2; i++) {
        const near = Math.abs(feet.y - HV.y) < 1.5 ? Math.hypot(feet.x - (i === 0 ? -HV.x : HV.x), feet.z - HV.z) : Infinity;
        ringLevel[i]! += (validatorGlow(near) - ringLevel[i]!) * k;
        validators.set(i, ringLevel[i]!);
      }
    },
  };
}
