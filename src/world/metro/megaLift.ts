import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../core/types';
import { CROSSING, DISC, DOCK_RING, MEGA_LIFT as ML, MERIDIAN, OCULUS, SKY, megaLiftMastCentres } from '../../layoutMetro';
import { sweep, v3, type Frame, type P2 } from '../concourse/geo';
import type { MetroMaterials } from './materials';
import { hdrFromKelvin } from './materials';
import { voidMaterial } from './threshold/glbParts';

/**
 * The oculus mega-lift round the Sinking Floor: four tapered white masts carrying a ring-beam crown, a guide rail down each mast's
 * inner face (the disc's roller carriages run on it, src/world/metro/disc.ts), a counterweight on each outer face, and a pair of warm
 * light lines beside every rail that brighten round the disc.
 *
 * Everything is modelled once in a mast frame (x = distance from the oculus axis, y = world height, z = along the circle) and placed at
 * the four azimuths. The masts are split at the sky plane, not at the airlock: seen from the hall they must run on down to the plug
 * that closes the sky hole. A splice sleeve covers the joint.
 *
 * Also exported: the plan outlines and the glass of the two well rings the masts and guide arms pass through (Meridian deck, Crossing floor).
 */

const { cx: CX, cz: CZ } = OCULUS;
const TAU = Math.PI * 2;
const UP = v3(0, 1, 0);
const rad = (d: number): number => (d * Math.PI) / 180;

/** Fine dimensions of the lift (metres). Plan positions and main sections live in layoutMetro MEGA_LIFT / DOCK_RING. */
export const LIFT_DETAIL = {
  /** Guide rail: nose radius (vertical and true, the taper is taken up behind it), blade thickness, ends. */
  railNoseR: 4.64, railT: 0.016, railTop: -0.17, railBottom: DISC.bottomY - 0.93,
  /** Vertical slots the guide arms run through in the well rings: clear half-width, liner plate thickness, outer end. */
  slotHalf: 0.065, linerT: 0.008, slotEndR: 4.7, slotBottom: DISC.bottomY - 1.02,
  /** Opening in the Meridian deck for a mast with its counterweight: radial range and half-width. */
  hole: { r0: 4.685, r1: 5.24, half: 0.156 },
  /** Counterweight: tongue depth in the mast slot (the rest of MEGA_LIFT.counterweight.depth rides outside), stops. */
  tongue: 0.06, stopGap: 0.12, bufferTop: -69.43,
  /** Rope line, outward of the mast's outer face. */
  ropeOut: 0.03,
  /** Splice sleeves every `splicePitch` from the sky plane. */
  splicePitch: 7.5,
  /** F5's truss faces stand at |x| = 4.22 on the Crossing floor: the docking ring is cut flat just short of them. */
  trussTrimX: 4.195,
  /** Round stone collar in the Meridian deck: like the Crossing's docking ring it carries the masts and the well glass. */
  meridianKerb: { rOuter: 5.4, raise: 0.02, bevel: 0.01 },
  /** Well glass: taller than a person, so nobody can lean over the shaft; the fins that close it to the mast stand at +-`finHalf` of the slot. */
  wellGlass: { height: 2.2, t: 0.018, finT: 0.014, finHalf: 0.083, dotY: 1.5, dotPitch: 0.06 },
} as const;
const LD = LIFT_DETAIL;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const taper = (y: number): number => (y - ML.yBottom) / (ML.yTop - ML.yBottom);
export const mastRadial = (y: number): number => lerp(ML.base.radial, ML.top.radial, Math.min(1, Math.max(0, taper(y))));
export const mastTangential = (y: number): number => lerp(ML.base.tangential, ML.top.tangential, Math.min(1, Math.max(0, taper(y))));
const outerFace = (y: number): number => ML.r + mastRadial(y) / 2;
const innerFace = (y: number): number => ML.r - mastRadial(y) / 2;

/** Counterweight centre height for a disc height: opposite the disc, clamped between the foot buffer and the crown. */
export function counterweightY(discY: number): number {
  const h = ML.counterweight.height / 2;
  return Math.min(ML.yTop - LD.stopGap - h, Math.max(LD.bufferTop + h, DISC.topY + DISC.bottomY - discY));
}
/** HDR level of the light lines at height y (the shader runs the same expression). */
export function followLightAt(y: number, discY: number): number {
  const { band, idle, peak } = ML.followLight;
  const t = Math.min(1, Math.max(0, 1 - Math.abs(y - discY) / band));
  return idle + (peak - idle) * t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------------------------
/** Mast frame -> world at azimuth `a`. */
export const mastFrame = (a: number, y = 0): THREE.Matrix4 =>
  new THREE.Matrix4().makeTranslation(CX, y, CZ).multiply(new THREE.Matrix4().makeRotationY(-a));

/** position + normal only, non-indexed: every part of the lift merges with every other. */
export function bare(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
  return out;
}

export function rbox(w: number, h: number, d: number, x: number, y: number, z: number, r = 0.004): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w * 0.49, h * 0.49, d * 0.49));
  g.translate(x, y, z);
  return bare(g);
}

/** A corner with a fillet radius (0 = sharp). */
type Corner = readonly [number, number, number?];
/** Polygon with every flagged corner (convex or concave) replaced by a tangent arc. */
export function filleted(pts: readonly Corner[], seg = 5): P2[] {
  const out: P2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [px, py, r = 0] = pts[i]!;
    const [ax, ay] = pts[(i + n - 1) % n]!, [bx, by] = pts[(i + 1) % n]!;
    const la = Math.hypot(ax - px, ay - py), lb = Math.hypot(bx - px, by - py);
    const ux = (ax - px) / la, uy = (ay - py) / la, wx = (bx - px) / lb, wy = (by - py) / lb;
    const ang = Math.acos(Math.max(-1, Math.min(1, ux * wx + uy * wy)));
    if (r <= 0 || ang > Math.PI - 0.02) { out.push([px, py]); continue; }
    const cut = Math.min(r / Math.tan(ang / 2), la * 0.49, lb * 0.49);
    const rr = cut * Math.tan(ang / 2);
    const bxs = ux + wx, bys = uy + wy, bl = Math.hypot(bxs, bys);
    const d = rr / Math.sin(ang / 2);
    const cx = px + (bxs / bl) * d, cy = py + (bys / bl) * d;
    const a0 = Math.atan2(py + uy * cut - cy, px + ux * cut - cx);
    let da = Math.atan2(py + wy * cut - cy, px + wx * cut - cx) - a0;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    for (let k = 0; k <= seg; k++) out.push([cx + rr * Math.cos(a0 + (da * k) / seg), cy + rr * Math.sin(a0 + (da * k) / seg)]);
  }
  return out;
}

/** Hole path wound the way ExtrudeGeometry's bevel needs (it only fixes the winding when it also flips the outline). */
const holePath = (pts: THREE.Vector2[]): THREE.Path => new THREE.Path(THREE.ShapeUtils.isClockWise(pts) ? pts.reverse() : pts);

/** Plate from an outline in the (x, y) plane of the mast frame, thickness `t` centred on z = `zc`, with rounded edges. */
export function plate(outline: readonly P2[], t: number, zc = 0, bevel = 0.006, holes: ReadonlyArray<readonly P2[]> = []): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes = holes.map((h) => holePath(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth: t - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 });
  g.translate(0, 0, zc - t / 2 + bevel);
  return bare(g);
}

/** Slab from an outline in plan (world x, z): underside at y0, top at y1, all edges rounded by `bevel`. */
export function planSlab(outline: readonly P2[], y0: number, y1: number, bevel: number, holes: ReadonlyArray<readonly P2[]> = []): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  s.holes = holes.map((h) => holePath(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0 - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + bevel, 0);
  return g;
}

/** Solid through sections (x, z polygons with matching vertices, counter-clockwise) at rising heights. */
function loft(rings: ReadonlyArray<{ y: number; p: readonly P2[] }>, caps = false, smoothDeg = 35): THREE.BufferGeometry {
  const n = rings[0]!.p.length, cs = Math.cos(rad(smoothDeg));
  const pos: number[] = [], nor: number[] = [];
  const en = rings.map(({ p }) => p.map(([x, z], i) => {
    const [x1, z1] = p[(i + 1) % n]!;
    const l = Math.hypot(x1 - x, z1 - z) || 1;
    return [(z1 - z) / l, -(x1 - x) / l] as const;
  }));
  const vn = (k: number, i: number, e: number): readonly [number, number] => {
    const a = en[k]![(i + n - 1) % n]!, b = en[k]![i]!;
    if (a[0] * b[0] + a[1] * b[1] < cs) return en[k]![e]!;
    const x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
  for (let k = 0; k + 1 < rings.length; k++) {
    const r0 = rings[k]!, r1 = rings[k + 1]!;
    const dy = r1.y - r0.y;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const q = [[k, i], [k + 1, i], [k + 1, j], [k, i], [k + 1, j], [k, j]] as const;
      for (const [kk, ii] of q) {
        const [x, z] = rings[kk]!.p[ii]!;
        pos.push(x, rings[kk]!.y, z);
        const [nx, nz] = vn(kk, ii, i);
        // slope of the face along the height tips its normal up or down
        const grow = (r1.p[ii]![0] - r0.p[ii]![0]) * nx + (r1.p[ii]![1] - r0.p[ii]![1]) * nz;
        const l = Math.hypot(1, grow / dy);
        nor.push(nx / l, -grow / dy / l, nz / l);
      }
    }
  }
  if (caps) {
    for (const [ring, up] of [[rings[0]!, -1], [rings[rings.length - 1]!, 1]] as const) {
      const tris = THREE.ShapeUtils.triangulateShape(ring.p.map(([x, z]) => new THREE.Vector2(x, z)), []);
      for (const t of tris) {
        const o = up > 0 ? [t[2]!, t[1]!, t[0]!] : [t[0]!, t[1]!, t[2]!];
        for (const i of o) { pos.push(ring.p[i]![0], ring.y, ring.p[i]![1]); nor.push(0, up, 0); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

const rectSec = (x0: number, x1: number, hz: number, r = 0): P2[] => filleted([[x0, -hz, r], [x1, -hz, r], [x1, hz, r], [x0, hz, r]], 2);

/** Light recess beside the rail: centre offset, half-width at the face and at the back, depth; the lit line lies just above the back. */
const LINE = { off: 0.055, half: 0.013, backHalf: 0.009, depth: 0.012, lit: 0.008 } as const;
/** Counterweight guide slot in the outer face. */
const SLOT = { half: 0.062, depth: 0.078, ease: 0.004 } as const;

/** Mast section at height y, grown by `g`: rounded corners, guide slot outside, two light recesses inside. */
function mastSection(y: number, g = 0): P2[] {
  const hr = mastRadial(y) / 2 + g, ht = mastTangential(y) / 2 + g;
  const xi = ML.r - hr, xo = ML.r + hr, R = ML.edgeR;
  const rec = (c: number): Corner[] => [
    [xi, c + LINE.half], [xi + LINE.depth, c + LINE.backHalf], [xi + LINE.depth, c - LINE.backHalf], [xi, c - LINE.half],
  ];
  return filleted([
    [xi, -ht, R], [xo, -ht, R],
    [xo, -SLOT.half - SLOT.ease], [xo - SLOT.ease, -SLOT.half], [xo - SLOT.depth, -SLOT.half],
    [xo - SLOT.depth, SLOT.half], [xo - SLOT.ease, SLOT.half], [xo, SLOT.half + SLOT.ease],
    [xo, ht, R], [xi, ht, R],
    ...rec(LINE.off), ...rec(-LINE.off),
  ], 4);
}

function dome(r: number, h: number, x: number, y: number, z: number, dir: 1 | -1): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry([[r, 0], [r * 0.94, h * 0.55], [r * 0.6, h * 0.92], [0, h]].map(([a, b]) => new THREE.Vector2(a!, b!)), 8);
  g.rotateX((dir * Math.PI) / 2);
  g.translate(x, y, z);
  return bare(g);
}

// ---------------------------------------------------------------------------------------------
// well rings: outlines, slots, glass
// ---------------------------------------------------------------------------------------------
const AZ = megaLiftMastCentres().map((m) => m.angle).sort((a, b) => a - b);
const SOUTH = Math.PI * 1.5;
const at = (a: number, u: number, v: number): [number, number] =>
  [CX + u * Math.cos(a) - v * Math.sin(a), CZ + u * Math.sin(a) + v * Math.cos(a)];
const SLOT_CUT = LD.slotHalf + LD.linerT;

/** Azimuth and radial range of the four guide-arm slots (nav test, liners). */
export const guideSlots = (): Array<{ angle: number; r0: number; r1: number; half: number }> =>
  AZ.map((angle) => ({ angle, r0: DISC.wellR, r1: LD.slotEndR, half: SLOT_CUT }));

/** Inner contour of a well from angle a0 up to a1: radius r with a slot at every mast (opening into the mast hole on the Meridian deck). */
function wellContour(r: number, a0: number, a1: number, mastHoles: boolean): Corner[] {
  const out: Corner[] = [];
  const step = rad(3), gap = Math.asin(SLOT_CUT / r);
  const H = LD.hole;
  const slots = AZ.flatMap((a) => [a - TAU, a, a + TAU]).filter((a) => a > a0 && a < a1).sort((p, q) => p - q);
  let from = a0;
  const arc = (b0: number, b1: number): void => {
    const n = Math.max(1, Math.ceil((b1 - b0) / step));
    for (let i = 0; i <= n; i++) { const t = b0 + ((b1 - b0) * i) / n; out.push([CX + r * Math.cos(t), CZ + r * Math.sin(t)]); }
  };
  for (const a of slots) {
    arc(from, a - gap);
    const pts: Array<[number, number]> = mastHoles
      ? [[H.r0, -SLOT_CUT], [H.r0, -H.half], [H.r1, -H.half], [H.r1, H.half], [H.r0, H.half], [H.r0, SLOT_CUT]]
      : [[LD.slotEndR, -SLOT_CUT], [LD.slotEndR, SLOT_CUT]];
    for (const [u, v] of pts) out.push(at(a, u, v));
    from = a + gap;
  }
  arc(from, a1);
  return out;
}

/** The opening in a floor round the disc well: circle plus the four guide slots (plus the mast holes on the Meridian deck). */
export function wellHole(mastHoles: boolean): P2[] {
  return filleted(wellContour(DISC.wellR, 0, TAU - 1e-4, mastHoles));
}

/** Outer edge of a stone ring from a0 to a1: radius r; `trimX` cuts it flat at |x| = trimX, with eased corners. */
function ringOuter(r: number, a0: number, a1: number, trimX = Infinity): Corner[] {
  const n = Math.max(1, Math.ceil((a1 - a0) / rad(2))), c = trimX < r ? Math.acos(trimX / r) : 0;
  const ts = Array.from({ length: n + 1 }, (_, i) => a0 + ((a1 - a0) * i) / n);
  const corners = c > 0 ? [-1, 0, 1, 2, 3].flatMap((k) => [k * Math.PI - c, k * Math.PI + c]).filter((t) => t > a0 && t < a1) : [];
  const near = (t: number): boolean => corners.some((q) => Math.abs(q - t) < rad(3));
  return [...ts.filter((t) => !near(t)).map((t): [number, number] => [t, 0]), ...corners.map((t): [number, number] => [t, 0.25])]
    .sort((p, q) => p[0] - q[0])
    .map(([t, f]) => { const q = Math.min(r, trimX / Math.max(1e-6, Math.abs(Math.cos(t)))); return [CX + q * Math.cos(t), CZ + q * Math.sin(t), f]; });
}

/** Stone docking collar on the Crossing floor: one round bevelled slab under the well glass and the four masts, open at the south gangway. */
export function dockingRingGeo(): THREE.BufferGeometry {
  const D = DOCK_RING, g = CROSSING.wellGateHalfAngle;
  const a0 = SOUTH + g - TAU, a1 = SOUTH - g; // -72.5 deg .. 252.5 deg
  const outer = ringOuter(D.rOuter, a0, a1, LD.trussTrimX);
  const inner = wellContour(D.rInner, a0, a1, false).reverse();
  const end = (c: Corner, f = 0.05): Corner => [c[0], c[1], f];
  // the ends at the gangway turn in with a generous radius (their neighbours are 2 degrees off: they make room for it)
  outer.splice(1, 2); outer.splice(-3, 2);
  outer[0] = end(outer[0]!, 0.3); outer[outer.length - 1] = end(outer[outer.length - 1]!, 0.3);
  inner[0] = end(inner[0]!); inner[inner.length - 1] = end(inner[inner.length - 1]!);
  return planSlab(filleted([...outer, ...inner]), D.y - 0.03, D.y + D.raise, D.edgeR);
}

/** The same collar in the Meridian deck, closed all the way round, with the openings the masts pass through. */
export function meridianKerbGeo(): THREE.BufferGeometry {
  const K = LD.meridianKerb;
  const outer = ringOuter(K.rOuter, 0, TAU - 1e-4).map(([x, z]): P2 => [x, z]);
  return planSlab(outer, MERIDIAN.topY - 0.03, MERIDIAN.topY + K.raise, K.bevel, [wellHole(true)]);
}

/** Steel plates lining the four guide slots between `y0` and `y1`; `closed` adds the end and bottom plates (Crossing). */
export function slotLiners(y0: number, y1: number, r1: number, closed: boolean): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const r0 = DISC.wellR - 0.004, T = LD.linerT;
  for (const a of AZ) {
    const M = mastFrame(a);
    for (const s of [-1, 1]) out.push(rbox(r1 - r0, y1 - y0, T, (r0 + r1) / 2, (y0 + y1) / 2, s * (LD.slotHalf + T / 2), 0.002).applyMatrix4(M));
    if (closed) {
      out.push(rbox(T, y1 - y0, 2 * SLOT_CUT, r1, (y0 + y1) / 2, 0, 0.002).applyMatrix4(M));
      out.push(rbox(r1 - r0, T, 2 * SLOT_CUT, (r0 + r1) / 2, y0, 0, 0.002).applyMatrix4(M));
    }
  }
  return out;
}

/** Vertical rounded section extruded along an arc about the oculus axis. */
const arcFrames = (r: number, y: number, a0: number, a1: number): Frame[] => {
  const n = Math.max(2, Math.ceil((a1 - a0) / rad(3)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = a0 + ((a1 - a0) * i) / n, e = v3(Math.cos(t), 0, Math.sin(t));
    return { o: v3(CX + r * e.x, y, CZ + r * e.z), a: e, b: UP.clone() };
  });
};
const box2 = (a0: number, a1: number, b0: number, b1: number, r: number): P2[] => filleted([[a0, b0, r], [a1, b0, r], [a1, b1, r], [a0, b1, r]], 3);

/**
 * Glass barrier of a well, taller than a person: curved panes at r 4.06 standing in a base channel whose top is `shoeH` above the floor, joined
 * edge to edge by small clamps and tied by a slim ring at the top. At every guide slot two glass fins run out from its jambs to the face of the
 * mast, so the run of the guide arm is boxed in and the ring, the masts and the collar are one piece. `gate` leaves the south gangway open.
 */
export function wellBalustrade(yFloor: number, shoeH: number, gate: boolean): { metal: THREE.BufferGeometry[]; glass: THREE.BufferGeometry[] } {
  const G = LD.wellGlass, r = DISC.wellR + 0.06, H = G.height, jamb = 0.018;
  const metal: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [];
  const half = Math.asin(G.finHalf / r);
  const cuts = AZ.map((a) => [a - half, a + half] as const);
  const spans: Array<[number, number]> = [];
  for (let i = 0; i < cuts.length; i++) {
    const s0 = cuts[i]![1], s1 = i + 1 < cuts.length ? cuts[i + 1]![0] : cuts[0]![0] + TAU;
    if (gate && s0 < SOUTH && s1 > SOUTH) spans.push([s0, SOUTH - CROSSING.wellGateHalfAngle], [SOUTH + CROSSING.wellGateHalfAngle, s1]);
    else spans.push([s0, s1]);
  }
  // everything stays outside r - 0.022: the sliding gate leaves of the Crossing run just inside the ring
  const post = (t: number, w: number, d: number, rr: number): void => { metal.push(rbox(d, H, w, r + 0.006, H / 2, 0, rr).applyMatrix4(mastFrame(t, yFloor))); };
  const dot = bare(new THREE.CircleGeometry(0.0075, 8).rotateY(Math.PI / 2)), dotIn = bare(new THREE.CircleGeometry(0.0075, 8).rotateY(-Math.PI / 2));
  for (const [s0, s1] of spans) {
    const fr = arcFrames(r, yFloor, s0, s1);
    metal.push(bare(sweep(box2(-0.019, 0.022, H - 0.03, H, 0.008), fr, { closed: true, caps: true })));
    metal.push(bare(sweep(box2(-0.022, 0.028, 0, shoeH, 0.006), fr, { closed: true, caps: true })));
    const n = Math.max(1, Math.round(((s1 - s0) * r) / 1.6));
    const gapA = 0.004 / r;
    for (let i = 0; i < n; i++) {
      const g0 = s0 + ((s1 - s0) * i) / n + gapA, g1 = s0 + ((s1 - s0) * (i + 1)) / n - gapA;
      glass.push(sweep(box2(-G.t / 2, G.t / 2, shoeH - 0.02, H - 0.02, 0.002), arcFrames(r, yFloor, g0, g1), { closed: true, caps: true }));
      if (i > 0) for (const y of [0.62, 1.68]) metal.push(rbox(0.036, 0.06, 0.075, r, y, 0, 0.006).applyMatrix4(mastFrame(s0 + ((s1 - s0) * i) / n, yFloor)));
    }
    post(s0, jamb, 0.05, 0.005);
    post(s1, jamb, 0.05, 0.005);
    // a dotted line at eye height makes the glass visible
    const nd = Math.floor(((s1 - s0) * r - 0.1) / G.dotPitch);
    for (let i = 0; i <= nd; i++) {
      const M = mastFrame((s0 + s1) / 2 + ((i - nd / 2) * G.dotPitch) / r, yFloor);
      metal.push(dot.clone().translate(r + G.t / 2 + 0.001, G.dotY, 0).applyMatrix4(M), dotIn.clone().translate(r - G.t / 2 - 0.001, G.dotY, 0).applyMatrix4(M));
    }
  }
  const x0 = r + 0.03, face = innerFace(yFloor + H) - 0.002, xm = (x0 + face) / 2; // the mast narrows upward: its face is farthest out at the top
  for (const a of AZ) {
    const M = mastFrame(a, yFloor);
    for (const s of [-1, 1]) {
      const z = s * G.finHalf;
      glass.push(rbox(face - x0, H - shoeH, G.finT, xm, (H + shoeH) / 2 - 0.01, z, 0.002).applyMatrix4(M));
      metal.push(rbox(face - x0, 0.03, 0.026, xm, H - 0.015, z, 0.006).applyMatrix4(M));
      metal.push(rbox(face - x0, shoeH, 0.03, xm, shoeH / 2, z, 0.006).applyMatrix4(M));
      metal.push(rbox(0.016, H - 0.01, 0.026, innerFace(yFloor) - 0.009, (H - 0.01) / 2, z, 0.004).applyMatrix4(M)); // channel on the mast
    }
  }
  return { metal, glass };
}

/** Steel cradle in the Crossing pit: ring, eight buffers under the disc's lip, brackets back to the slab edge, corbels under the gangway sill. */
export function cradleGeos(): THREE.BufferGeometry[] {
  const y = DOCK_RING.y, out: THREE.BufferGeometry[] = [];
  out.push(bare(sweep(filleted([[-0.05, -0.64, 0.02], [0.05, -0.64, 0.02], [0.05, -0.5, 0.02], [-0.05, -0.5, 0.02]], 3), arcFrames(DOCK_RING.cradleR, y, 0, TAU), { closed: true })));
  const buffer = new THREE.LatheGeometry(
    [[0, -0.52], [0.055, -0.52], [0.055, -0.48], [0.03, -0.465], [0.03, -0.29], [0.052, -0.28], [0.056, -0.25], [0.05, -0.225], [0, -0.22]].map(([a, b]) => new THREE.Vector2(a!, b!)), 20);
  buffer.translate(3.485, 0, 0);
  const b = bare(buffer);
  const bracket = plate(filleted([[3.58, -0.62, 0.01], [3.9, -0.92, 0.06], [3.985, -1.0, 0.01], [3.985, -0.46, 0.01], [3.58, -0.52, 0.01]]), 0.05);
  const foot = rbox(0.016, 0.66, 0.16, 3.99, -0.73, 0, 0.004);
  for (let k = 0; k < DOCK_RING.buffers; k++) {
    const M = mastFrame(rad(22.5) + (k / DOCK_RING.buffers) * TAU, y);
    for (const g of [b, bracket, foot]) out.push(g.clone().applyMatrix4(M));
  }
  const corbel = plate(filleted([[3.62, -0.1, 0.004], [3.62, -0.14, 0.01], [3.86, -0.3, 0.1], [3.985, -0.44, 0.01], [3.985, -0.1, 0.004]]), 0.03);
  for (const d of [-13, 0, 13]) out.push(corbel.clone().applyMatrix4(mastFrame(SOUTH + rad(d), y)));
  return out;
}

/** Stone sill bridging the pit edge to the docked disc at the south gangway (50 mm clear of the disc's rim). */
export function gangwaySillGeo(halfW: number): THREE.BufferGeometry {
  const pts: P2[] = [];
  const side = (r: number, dir: 1 | -1): void => {
    const h = Math.asin(halfW / r);
    for (let i = 0; i <= 12; i++) { const t = SOUTH + dir * h * ((2 * i) / 12 - 1); pts.push([CX + r * Math.cos(t), CZ + r * Math.sin(t)]); }
  };
  side(DISC.r + 0.06, 1); side(DISC.wellR + 0.004, -1);
  return planSlab(pts, DOCK_RING.y - 0.1, DOCK_RING.y, 0.006);
}

// ---------------------------------------------------------------------------------------------
// guide arm + roller carriage (moves with the disc: y is relative to the disc's walking surface)
// ---------------------------------------------------------------------------------------------
/** Vertical extent and widest half-width of the carriage, for the clearance test. */
export const CARRIAGE = { top: -0.255, bottom: -0.825, half: 0.053, rollerY: [-0.38, -0.7] as readonly number[], rollerR: 0.055 } as const;

/** One arm in the mast frame: satin steel parts and dark (tyre) parts. Everything beyond the well edge is slimmer than the slot. */
export function guideArm(): { steel: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[] } {
  const steel: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  const top = new THREE.SplineCurve([[3.5, -0.035], [3.74, -0.06], [4.04, -0.16], [4.3, -0.31], [4.455, -0.375]].map(([x, y]) => new THREE.Vector2(x!, y!))).getPoints(18);
  const bot = new THREE.SplineCurve([[4.455, -0.67], [4.3, -0.55], [4.02, -0.37], [3.72, -0.25], [3.5, -0.215]].map(([x, y]) => new THREE.Vector2(x!, y!))).getPoints(18);
  const outline: P2[] = [...top.map((p): P2 => [p.x, p.y]), [4.455, -0.29], [4.505, -0.275], [4.505, -0.805], [4.455, -0.79], ...bot.map((p): P2 => [p.x, p.y])];
  // three lightening holes that follow the arm's centre line
  const mid = (t: number): THREE.Vector2 => new THREE.Vector2(
    (top[Math.round(t * 18)]!.x + bot[Math.round((1 - t) * 18)]!.x) / 2, (top[Math.round(t * 18)]!.y + bot[Math.round((1 - t) * 18)]!.y) / 2);
  const holes = ([[0.28, 0.42, 0.036], [0.5, 0.66, 0.045], [0.75, 0.88, 0.055]] as const).map(([t0, t1, r]): P2[] => {
    const p = mid(t0), q = mid(t1), d = Math.atan2(q.y - p.y, q.x - p.x);
    const pts: P2[] = [];
    for (let i = 0; i <= 8; i++) { const a = d + Math.PI / 2 + (i / 8) * Math.PI; pts.push([p.x + r * Math.cos(a), p.y + r * Math.sin(a)]); }
    for (let i = 0; i <= 8; i++) { const a = d - Math.PI / 2 + (i / 8) * Math.PI; pts.push([q.x + r * Math.cos(a), q.y + r * Math.sin(a)]); }
    return pts;
  });
  steel.push(plate(outline, 0.05, 0, 0.007, holes));
  // rim casting that grips the slab edge, with four cap bolts
  steel.push(rbox(0.044, 0.17, 0.25, 3.522, -0.125, 0, 0.02));
  for (const [y, z] of [[-0.07, -0.09], [-0.07, 0.09], [-0.18, -0.09], [-0.18, 0.09]] as const) {
    const g = dome(0.014, 0.012, 0, 0, 0, 1);
    g.rotateY(Math.PI / 2); g.translate(3.543, y, z);
    steel.push(g);
  }
  const R = CARRIAGE.rollerR, rc = LD.railNoseR - R;
  for (const y of CARRIAGE.rollerY) {
    const wheel = new THREE.LatheGeometry([[0.02, -0.017], [R - 0.012, -0.017], [R - 0.012, -0.015]].map(([a, b]) => new THREE.Vector2(a!, b!)), 24);
    const hub = new THREE.CylinderGeometry(R - 0.013, R - 0.013, 0.036, 24);
    const tyre = new THREE.LatheGeometry([[R - 0.014, -0.017], [R - 0.004, -0.017], [R, -0.012], [R, 0.012], [R - 0.004, 0.017], [R - 0.014, 0.017]].map(([a, b]) => new THREE.Vector2(a!, b!)), 24);
    wheel.dispose();
    for (const [g, bag] of [[hub, steel], [tyre, dark]] as const) { g.rotateX(Math.PI / 2); g.translate(rc, y, 0); bag.push(bare(g)); }
    for (const s of [-1, 1]) {
      steel.push(plate(filleted([[4.48, y - 0.05, 0.01], [rc, y - 0.026, 0.024], [rc + 0.026, y, 0.02], [rc, y + 0.026, 0.024], [4.48, y + 0.05, 0.01]]), 0.01, s * 0.0265, 0.002));
      steel.push(dome(0.014, 0.008, rc, y, s * 0.0315, s as 1 | -1));
    }
  }
  // side rollers pinching the rail blade, on a cross-head above and below the nose rollers
  for (const y of [CARRIAGE.top - 0.025, CARRIAGE.bottom + 0.025]) {
    steel.push(rbox(0.16, 0.036, 0.09, 4.555, y, 0, 0.006));
    for (const s of [-1, 1]) {
      const g = new THREE.CylinderGeometry(0.0215, 0.0215, 0.022, 18);
      g.rotateZ(Math.PI / 2);
      g.translate(4.6565, y, s * (LD.railT / 2 + 0.0225));
      dark.push(bare(g));
    }
  }
  return { steel, dark };
}

// ---------------------------------------------------------------------------------------------
// builder
// ---------------------------------------------------------------------------------------------
export interface MegaLiftBuild {
  /** Always drawn: masts above the sky plane, crown, rails, light lines, counterweights. */
  voidGroup: THREE.Group;
  /** Deep zone only: masts below the sky plane. */
  deepGroup: THREE.Group;
  deepMaterials: THREE.Material[];
  /** The counterweights travel through both zones and take each one's reflections. */
  bothZoneMaterials: THREE.Material[];
  /** Per displayed frame: moves the counterweights and the bright band of the light lines. */
  update(discY: number): void;
  stats: { calls: number; triangles: number };
}

const uDiscY = { value: 0 };

/** Soft warm spill of the light lines on the mast's inner side, brightest round the disc. */
function installFollowWash(mat: THREE.MeshStandardMaterial): void {
  const c = hdrFromKelvin(3200, 1);
  const { band } = ML.followLight;
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uDiscY = uDiscY;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLiftW;\nvarying vec3 vLiftN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vLiftW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vLiftN = mat3(modelMatrix) * objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDiscY;\nvarying vec3 vLiftW;\nvarying vec3 vLiftN;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec2 lfE = normalize(vLiftW.xz - vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)}));
    float lfIn = clamp(0.25 - dot(normalize(vLiftN).xz, lfE), 0.0, 1.0);
    float lfT = 1.0 - smoothstep(0.0, ${(band + 0.5).toFixed(1)}, abs(vLiftW.y - uDiscY));
    totalEmissiveRadiance += diffuseColor.rgb * vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)}) * (lfIn * (0.10 + 0.75 * lfT));
  }`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|followWash`;
}

/** Unlit HDR lines: level from the disc height; never thinner than about a pixel on screen (dimmed to match), so they do not shimmer. */
function lineMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ name: 'megaLiftLines', color: hdrFromKelvin(3200, 1) });
  const { band, idle, peak, width } = ML.followLight;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDiscY = uDiscY;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aSide;\nvarying float vLineY;\nvarying float vLineK;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    float lnW = -(modelViewMatrix * vec4(position, 1.0)).z;
    float lnHalf = clamp(0.0011 * lnW / projectionMatrix[1][1], ${(width / 2).toFixed(4)}, ${(LINE.half * 1.6).toFixed(4)});
    transformed += aSide * lnHalf;
    vLineK = mix(1.0, ${(width / 2).toFixed(4)} / lnHalf, 0.5);
    vLineY = position.y;
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDiscY;\nvarying float vLineY;\nvarying float vLineK;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float lnT = clamp(1.0 - abs(vLineY - uDiscY) / ${band.toFixed(2)}, 0.0, 1.0);
    diffuseColor.rgb *= vLineK * (${idle.toFixed(3)} + ${(peak - idle).toFixed(3)} * lnT * lnT * (3.0 - 2.0 * lnT));
  }`);
  };
  m.customProgramCacheKey = () => 'megaLiftLines';
  return m;
}

export function buildMegaLift(lib: MaterialLibrary, _kit: MetroMaterials): MegaLiftBuild {
  const voidGroup = new THREE.Group(), deepGroup = new THREE.Group();
  voidGroup.name = 'megaLiftVoid';
  deepGroup.name = 'megaLiftDeep';
  const ySplit = SKY.y;

  // ---- per-mast prototypes -------------------------------------------------------------------------------------------------------
  const paint: Record<'v' | 'd', THREE.BufferGeometry[]> = { v: [], d: [] };
  const steel: Record<'v' | 'd', THREE.BufferGeometry[]> = { v: [], d: [] };

  const yHead = ML.crown.yBottom + 0.1;
  const mast = (y0: number, y1: number): THREE.BufferGeometry => loft([{ y: y0, p: mastSection(y0) }, { y: y1, p: mastSection(y1) }]);
  paint.v.push(mast(ySplit, yHead));
  paint.d.push(mast(ML.yBottom, ySplit));

  // guide rail: a true vertical nose on a flange that follows the mast face; below the floor it runs on down the slot
  const N = LD.railNoseR, ht = LD.railT / 2;
  const back = (y: number): number => (y < ML.yBottom ? LD.slotEndR : innerFace(Math.min(y, ML.yTop)) + 0.006);
  const rail = (y0: number, y1: number): THREE.BufferGeometry[] => [
    loft([{ y: y0, p: rectSec(N, back(y0), ht, 0.002) }, { y: y1, p: rectSec(N, back(y1), ht, 0.002) }], true),
    loft([{ y: y0, p: rectSec(back(y0) - 0.014, back(y0), 0.028, 0.002) }, { y: y1, p: rectSec(back(y1) - 0.014, back(y1), 0.028, 0.002) }], true),
  ];
  steel.v.push(...rail(ySplit, ML.crown.yTop));
  steel.d.push(...rail(LD.railBottom, ML.yBottom - 0.001), ...rail(ML.yBottom, ySplit));
  // hoist ropes in the slot
  const rope = (y0: number, y1: number): THREE.BufferGeometry[] => [-0.022, 0.022].map((z) => {
    const c = (y: number): P2[] => Array.from({ length: 6 }, (_, i): P2 => [outerFace(y) + LD.ropeOut + 0.007 * Math.cos((i / 6) * TAU), z + 0.007 * Math.sin((i / 6) * TAU)]);
    return loft([{ y: y0, p: c(y0) }, { y: y1, p: c(y1) }], false, 90);
  });
  steel.v.push(...rope(ySplit, -1.82));
  steel.d.push(...rope(LD.bufferTop, ySplit));

  // splice sleeves with domed bolts, a steady rhythm up the mast
  for (let k = -5; k <= 3; k++) {
    const y = ySplit + k * LD.splicePitch;
    if (y < ML.yBottom + 2 || y > ML.yTop - 1.5 || Math.abs(y - MERIDIAN.topY + 1) < 1.6) continue;
    const h = k === 0 ? 0.13 : 0.085, bag = k >= 0 ? steel.v : steel.d;
    bag.push(loft([[-h, 0.0002], [-h + 0.006, 0.0065], [h - 0.006, 0.0065], [h, 0.0002]].map(([dy, g]) => ({ y: y + dy!, p: mastSection(y + dy!, g!) }))));
    for (const s of [-1, 1] as const) for (const x of [-0.075, 0.075]) for (const dy of [-h * 0.5, h * 0.5]) {
      bag.push(dome(0.013, 0.009, ML.r + x, y + dy, s * (mastTangential(y) / 2 + 0.006), s));
    }
  }

  // foot: base plate on the docking ring's pad, anchor nuts, curved stiffeners, counterweight buffer
  {
    const y = DOCK_RING.y + DOCK_RING.raise;
    const base = planSlabLocal(filleted([[4.712, -0.2, 0.03], [5.165, -0.2, 0.04], [5.165, 0.2, 0.04], [4.712, 0.2, 0.03]]), y, y + 0.026, 0.005);
    steel.d.push(base);
    for (const s of [-1, 1]) {
      for (const x of [4.76, 4.9, 5.04, 5.13]) {
        const nut = new THREE.CylinderGeometry(0.015, 0.015, 0.016, 6);
        nut.translate(x, y + 0.034, s * 0.178);
        const tip = new THREE.CylinderGeometry(0.0075, 0.009, 0.014, 10);
        tip.translate(x, y + 0.049, s * 0.178);
        steel.d.push(bare(nut), bare(tip));
      }
      for (const x of [4.83, 4.97]) {
        const fin: P2[] = [];
        for (let i = 0; i <= 10; i++) { const t = i / 10; fin.push([0.145 + 0.045 * (1 - t) ** 3, y + 0.026 + 0.62 * t]); }
        fin.push([0.13, y + 0.646], [0.13, y + 0.026]);
        const g = plate(fin, 0.016, 0, 0.003);
        // the plate lies in (x, y): turn it to stand across the mast's side face
        const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const a = p.getX(i), b = p.getZ(i), na = n.getX(i), nb = n.getZ(i);
          p.setX(i, x - s * b); p.setZ(i, s * a); n.setX(i, -s * nb); n.setZ(i, s * na);
        }
        paint.d.push(g);
      }
    }
    const buf = new THREE.LatheGeometry([[0, y + 0.02], [0.034, y + 0.02], [0.034, y + 0.05], [0.02, y + 0.065], [0.02, LD.bufferTop - 0.05], [0.032, LD.bufferTop - 0.04], [0.032, LD.bufferTop - 0.006], [0.026, LD.bufferTop], [0, LD.bufferTop]].map(([a, b]) => new THREE.Vector2(a!, b!)), 16);
    const xb = outerFace(ML.yBottom) + 0.03;
    for (const z of [-0.085, 0.085]) steel.d.push(bare(buf.clone().translate(xb + 0.02, 0, z)));
  }

  // head: sheave between two white cheeks that sweep up into the horn carrying the rail to the hall's level
  const crownY = ML.crown.yTop;
  {
    const sx = ML.r + 0.005, sy = -1.82, sr = outerFace(ML.yTop) + LD.ropeOut - sx;
    const wheel = new THREE.LatheGeometry([
      [0.03, -0.03], [0.05, -0.03], [0.055, -0.014], [sr - 0.035, -0.012], [sr - 0.025, -0.032], [sr + 0.012, -0.036], [sr + 0.014, -0.032], [sr - 0.002, -0.022],
      [sr + 0.012, -0.006], [sr + 0.012, 0.006], [sr - 0.002, 0.022], [sr + 0.014, 0.032], [sr + 0.012, 0.036], [sr - 0.025, 0.032], [sr - 0.035, 0.012], [0.055, 0.014], [0.05, 0.03], [0.03, 0.03],
    ].map(([a, b]) => new THREE.Vector2(a!, b!)), 36);
    wheel.rotateX(Math.PI / 2);
    wheel.translate(sx, sy, 0);
    steel.v.push(bare(wheel));
    const horn = new THREE.SplineCurve([[4.735, -0.15], [4.752, -0.5], [4.79, -0.95], [4.87, -1.33], [5.0, -1.57], [5.105, -1.7]].map(([x, y]) => new THREE.Vector2(x!, y!))).getPoints(22);
    const outline = filleted([
      [4.702, crownY - 0.12], [4.702, -0.15, 0.01], ...horn.map((p): Corner => [p.x, p.y]), [5.125, -1.83, 0.05], [5.045, crownY - 0.12],
    ]);
    const window: P2[] = Array.from({ length: 28 }, (_, i): P2 => [sx + (sr - 0.05) * Math.cos((i / 28) * TAU), sy + (sr - 0.05) * Math.sin((i / 28) * TAU)]);
    for (const s of [-1, 1] as const) {
      paint.v.push(plate(outline, 0.022, s * 0.056, 0.005, [window]));
      // axle bridge across the window, with its cap
      paint.v.push(rbox(0.05, 2 * sr - 0.06, 0.014, sx, sy, s * 0.056, 0.005));
      steel.v.push(dome(0.032, 0.02, sx, sy, s * 0.063, s));
    }
    steel.v.push(rbox(0.014, LD.railTop - crownY, 0.094, 4.709, (LD.railTop + crownY) / 2, 0, 0.003));
    steel.v.push(loft([{ y: crownY, p: rectSec(N, 4.706, ht, 0.002) }, { y: LD.railTop, p: rectSec(N, 4.706, ht, 0.002) }], true));
    for (const y of [-0.42, -0.86, -1.3]) paint.v.push(rbox(0.03, 0.05, 0.1, 4.73, y, 0, 0.006));
  }

  // haunches: the mast spreads into the ring on both sides in one curve (bent to the ring's radius)
  {
    const rc = ML.r;
    for (const s of [-1, 1]) {
      const pts: P2[] = [];
      const hw = ML.top.tangential / 2;
      for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push([hw - 0.03 + 1.05 * t ** 2.6 + 0.02 * t, -4.1 + 1.63 * (1 - (1 - t) ** 2.1)]); }
      pts.push([hw + 1.04, -2.4], [hw * 0.4, -2.4], [hw * 0.4, -4.1]);
      const g = plate(pts, 0.17, 0, 0.02);
      const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const phi = (s * p.getX(i)) / rc, r = rc - s * p.getZ(i), c = Math.cos(phi), sn = Math.sin(phi);
        const nt = s * n.getX(i), nr = -s * n.getZ(i);
        p.setXYZ(i, r * c, p.getY(i), r * sn);
        n.setXYZ(i, nr * c - nt * sn, n.getY(i), nr * sn + nt * c);
      }
      paint.v.push(g);
    }
  }

  // ---- the crown ring, with a light rhythm of fins on its outer face ------------------------------------------------------------------
  const world: THREE.BufferGeometry[] = [];
  const cb = ML.crown.yBottom, ct = ML.crown.yTop;
  const ringProf = filleted([[-0.1, cb, 0.03], [0.1, cb, 0.03], [0.15, cb + 0.1, 0.05], [0.15, cb + 0.26, 0.05], [0.1, ct, 0.03], [-0.1, ct, 0.03], [-0.15, cb + 0.26, 0.05], [-0.15, cb + 0.1, 0.05]], 4);
  world.push(bare(sweep(ringProf, arcFrames(ML.r, 0, 0, TAU), { closed: true })));
  const fin = plate(filleted([[ML.r + 0.09, cb + 0.03, 0.004], [ML.r + 0.165, cb + 0.09, 0.02], [ML.r + 0.19, cb + 0.2, 0.03], [ML.r + 0.12, ct - 0.02, 0.01], [ML.r + 0.08, ct - 0.02]]), 0.03, 0, 0.005);
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * TAU;
    if (AZ.some((m) => Math.abs(Math.atan2(Math.sin(a - m), Math.cos(a - m))) < rad(4))) continue;
    world.push(fin.clone().applyMatrix4(mastFrame(a)));
  }

  // ---- light lines -----------------------------------------------------------------------------------------------------------------
  const linePos: number[] = [], lineSide: number[] = [];
  for (const a of AZ) {
    const e = [Math.cos(a), Math.sin(a)] as const, t = [-Math.sin(a), Math.cos(a)] as const;
    for (const c of [-LINE.off, LINE.off]) {
      const ys = [DOCK_RING.y + DOCK_RING.raise + 0.03, MERIDIAN.topY - 2, MERIDIAN.topY + 0.03, ySplit, ML.yTop];
      const V = (y: number, s: number): void => {
        const r = innerFace(y) + LINE.lit;
        linePos.push(CX + r * e[0] + c * t[0], y, CZ + r * e[1] + c * t[1]);
        lineSide.push(s * t[0], 0, s * t[1]);
      };
      for (let i = 0; i + 1 < ys.length; i++) {
        const y0 = ys[i]!, y1 = ys[i + 1]!;
        // faces the axis (-e): counter-clockwise seen from inside
        V(y0, -1); V(y0, 1); V(y1, 1); V(y0, -1); V(y1, 1); V(y1, -1);
      }
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  lineGeo.setAttribute('aSide', new THREE.Float32BufferAttribute(lineSide, 3));

  // ---- counterweight ------------------------------------------------------------------------------------------------------------------
  const W = ML.counterweight;
  const body = W.depth - LD.tongue;
  const weightParts: THREE.BufferGeometry[] = [];
  {
    const hw = W.width / 2, hh = W.height / 2;
    // origin: on the mast's outer face at the block's mid height
    for (const s of [-1, 1]) weightParts.push(rbox(body, W.height - 0.02, 0.03, body / 2 + 0.004, 0, s * (hw - 0.015), 0.006));
    weightParts.push(rbox(body, 0.09, W.width, body / 2 + 0.004, hh - 0.045, 0, 0.012), rbox(body, 0.09, W.width, body / 2 + 0.004, -hh + 0.045, 0, 0.012));
    const n = 6, y0 = -hh + 0.095, y1 = hh - 0.095, p = (y1 - y0) / n;
    for (let i = 0; i < n; i++) weightParts.push(rbox(body - 0.022, p - 0.005, W.width - 0.05, body / 2 + 0.002, y0 + p * (i + 0.5), 0, 0.007));
    for (const y of [-hh + 0.16, hh - 0.16]) weightParts.push(rbox(LD.tongue + 0.02, 0.2, 2 * SLOT.half - 0.012, -LD.tongue / 2 + 0.01, y, 0, 0.008));
    const hitch = new THREE.CylinderGeometry(0.018, 0.024, 0.09, 12);
    for (const z of [-0.022, 0.022]) weightParts.push(bare(hitch.clone().translate(LD.ropeOut, hh + 0.04, z)));
  }

  // ---- materials ------------------------------------------------------------------------------------------------------------------------
  const paintVoid = voidMaterial(lib, 'metroWhitePaint', { voidLight: true, tag: 'lift' });
  const steelVoid = voidMaterial(lib, 'metroSteelSatin', { voidLight: true, tag: 'lift' });
  paintVoid.color.set(0xdad1c0); // warmer than the library paint: up here the fill light is violet dusk
  const paintDeep = (lib.get('metroWhitePaint') as THREE.MeshStandardMaterial).clone();
  paintDeep.name = 'metroDeepLiftPaint';
  const steelDeep = (lib.get('metroSteelSatin') as THREE.MeshStandardMaterial).clone();
  steelDeep.name = 'metroDeepLiftSteel';
  for (const m of [steelVoid, steelDeep]) { m.color.set(0xb4b2ae); m.roughness = 0.26; }
  for (const m of [paintVoid, paintDeep]) installFollowWash(m);
  const weightMat = voidMaterial(lib, 'metroSteelSatin', { voidLight: true, tag: 'liftWeight' });
  weightMat.color.set(0x8d8a86);
  weightMat.roughness = 0.34;

  // ---- meshes ---------------------------------------------------------------------------------------------------------------------------
  let calls = 0, triangles = 0;
  const count = (g: THREE.BufferGeometry, k = 1): void => { calls++; triangles += (g.getAttribute('position').count / 3) * k; };
  const mk = (proto: THREE.BufferGeometry[], extra: THREE.BufferGeometry[], mat: THREE.Material, name: string, target: THREE.Group, noShadow: boolean): void => {
    const one = mergeGeometries(proto.map(bare), false)!;
    const geo = mergeGeometries([...AZ.map((a) => one.clone().applyMatrix4(mastFrame(a))), ...extra], false)!;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    if (noShadow) m.userData.noShadow = true;
    target.add(m);
    count(geo);
  };
  mk(paint.v, world, paintVoid, 'megaLiftMastsVoid', voidGroup, true);
  mk(steel.v, [], steelVoid, 'megaLiftSteelVoid', voidGroup, true);
  mk(paint.d, [], paintDeep, 'megaLiftMastsDeep', deepGroup, false);
  mk(steel.d, [], steelDeep, 'megaLiftSteelDeep', deepGroup, true);
  const lines = new THREE.Mesh(lineGeo, lineMaterial());
  lines.name = 'megaLiftLines';
  lines.userData.noShadow = true;
  voidGroup.add(lines);
  count(lineGeo);

  const weightGeo = mergeGeometries(weightParts, false)!;
  const weights = new THREE.InstancedMesh(weightGeo, weightMat, AZ.length);
  weights.name = 'megaLiftCounterweights';
  weights.userData.noShadow = true;
  weights.boundingSphere = new THREE.Sphere(v3(CX, (ML.yTop + ML.yBottom) / 2, CZ), (ML.yTop - ML.yBottom) / 2 + 6);
  voidGroup.add(weights);
  count(weightGeo, AZ.length);

  const bases = AZ.map((a) => mastFrame(a)), local = new THREE.Matrix4(), m4 = new THREE.Matrix4();
  let last = NaN;
  const update = (discY: number): void => {
    if (discY === last) return;
    last = discY;
    uDiscY.value = discY;
    const y = counterweightY(discY);
    local.makeTranslation(outerFace(y), y, 0);
    for (let i = 0; i < bases.length; i++) weights.setMatrixAt(i, m4.multiplyMatrices(bases[i]!, local));
    weights.instanceMatrix.needsUpdate = true;
  };
  update(DISC.topY);

  return { voidGroup, deepGroup, deepMaterials: [paintDeep, steelDeep], bothZoneMaterials: [weightMat], update, stats: { calls, triangles } };
}

/** `planSlab` in the mast frame (x, z as they are). */
function planSlabLocal(outline: readonly P2[], y0: number, y1: number, bevel: number): THREE.BufferGeometry {
  return bare(planSlab(outline, y0, y1, bevel));
}
