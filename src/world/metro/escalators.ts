import * as THREE from 'three';
import { farmed } from '../../core/farm';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ESCALATOR, ESCALATOR_END, ESCALATOR_VIS as V, THRESHOLD, escalatorEnds, escalatorSign, escalatorUnits, type EscalatorUnit } from '../../layoutMetro';
import { escalators } from '../../metro/escalators';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import type { MaterialLibrary, MaterialName } from '../../core/types';
import type { MetroAssets } from './assets';
import { InstanceCuller } from './instanceCull';
import type { MetroMaterialSet } from './materials';
import { planSlab } from './megaLift';
import { partsByMat, triCountOf, voidMaterial } from './threshold/glbParts';
import { installSharedVoidLight } from './voidLight';
import { tagThresholdEnv } from '../../lighting/looks';

/**
 * Real escalators (spec §2.3, §4): satin stainless truss clad in joined panels, glass balustrades, black rubber handrail with a
 * newel turnaround, warm skirt line, and one instanced step mesh per group whose steps ride the unit's path in
 * the vertex shader (flat run, transition arc, 30 degree incline, transition arc, flat run; wrapped by the step pitch so they flow
 * without popping). Steps are die-cast graphite with fine longitudinal cleats and a thin champagne demarcation on the front and
 * side edges of each tread.
 *
 * Between the two units of a band the gap is closed by a satin deck with anti-slide studs and a glazed hoop at each end; every end carries
 * a small lit direction marker. The ends themselves are the `esc:newel` GLB (buildEscalatorNewels).
 *
 * Per group (void = F1..F4, deep = F5/F6) five draw calls: metal (truss, base, rail, infill, hoops, marker pods; vertex-coloured, a plain
 * satin stainless with no brushed map so large faces never read as wood grain), glass, warm strip (skirt line and the soffit
 * fixture), markers, steps. Phase per unit comes from `escalators.phase` (real time, shared Float32Array).
 *
 * Local frame of a unit: x across, y up from the upper end level, z = u along the flight from the upper end towards the lower end.
 * The step path is flat beyond each end (hidden under the landing, sunk below it) so it can never poke through the decks.
 */

/** Micro-detail of the escalator builder (metres unless noted). Dimensions other modules depend on live in ESCALATOR_VIS. */
const ESC_DETAIL = {
  /** Glass and base run this far past each incline end; the handrail runs this far past each end, to where the newel's turnaround takes over. */
  glassOverrun: 0.04, newelGap: 0.04, railOverrun: 0.26,
  /** Sides of the rubber's section. */
  rubberSides: 12,
  /** Skirt strip: offset in front of the skirt face and half thickness. */
  stripOffset: 0.002, stripHalfT: 0.0015,
  /** Satin stainless of the metal group (no roughness map: brushed maps on big flat faces read as wood). */
  satinRough: 0.28,
  /** Die-cast graphite steps: part metal, part paint, rougher than the stainless so they never mirror the sky. */
  stepRough: 0.55, stepMetal: 0.35, stepEnv: 0.45,
  /** The deep flights sit under the 7.0 deep sun and skylight: steps and demarcation are scaled down there so graphite stays graphite (void flights: 1). */
  deepStepTint: 0.55, deepDemarcTint: 0.7,
  /** Base / skirt deck: edge radius. */
  baseR: 0.01,
  /** Casing and infill panels: joint pitch along the flight, joint width (shader lines, filtered to the pixel so they never break up). */
  jointPitch: 1.5, jointW: 0.011,
  /** Soffit fixture: recessed dark channel half width and the warm strip half width (both proud of the soffit by a hair). */
  channelHalfW: 0.03, soffitStripHalfW: 0.009,
  /** Step body: front riser thickness, side inset of the underbody. */
  riserThick: 0.03, underInset: 0.03,
  /** Step cleats (shader): pitch across the tread (m), band edges in the triangle wave, fade to the mean tone by screen derivative, riser strength, darkening and roughness. */
  stepGroovePitch: 0.012, grooveBand0: 0.55, grooveBand1: 0.78, grooveAA0: 0.2, grooveAA1: 0.6, riserRib: 0.6, grooveDark: 0.4, grooveRough: 0.85,
  /** Tread demarcation (shader): band width on the front and both side edges, roughness of the satin paint. */
  demarcWidth: 0.028, demarcRough: 0.4,
} as const;
const D = ESC_DETAIL;
/** Step colours (linear, over a white material): graphite tread, darker riser and underbody, pale champagne demarcation. */
const TREAD_COL: readonly [number, number, number] = [0.29, 0.3, 0.33];
const RISER_COL: readonly [number, number, number] = [0.17, 0.176, 0.195];
const UNDER_COL: readonly [number, number, number] = [0.07, 0.07, 0.077];
const DEMARC_COL: readonly [number, number, number] = [0.8, 0.72, 0.54];

const TH = (ESCALATOR.angleDeg * Math.PI) / 180;
const C = Math.cos(TH), S = Math.sin(TH);
const R = V.transitionR;
const T = R * Math.tan(TH / 2);
const E = V.flatEnd;

/** The dip to the lower comb runs between these offsets from the lower end plane: done when the tread's front edge is at the comb. */
const DIP1 = -V.stepTreadDepth / 2, DIP0 = DIP1 - V.combDipLen;
/** What the arc is short of the landing there. */
const DIP = R - Math.sqrt(R * R - (T - DIP1) ** 2) - V.combLift;

interface Breaks { a0: number; a1: number; a2: number; a3: number; a4: number; run: number; drop: number }
function breaks(linc: number): Breaks {
  const a0 = E - T, a1 = a0 + R * TH, a2 = a1 + linc - 2 * T, a3 = a2 + R * TH, a4 = a3 + E - T;
  return { a0, a1, a2, a3, a4, run: linc * C, drop: linc * S };
}
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Step top-centre position at chain parameter s (JS twin of the vertex shader). `sink` applies the dip to the lower comb and the below-landing dive at both ends. */
export function pathAt(s: number, linc: number, sink = true): { u: number; v: number } {
  const b = breaks(linc);
  let u: number, v: number;
  if (s < b.a0) { u = -E + s; v = 0; }
  else if (s < b.a1) { const f = (s - b.a0) / R; u = -T + R * Math.sin(f); v = -R + R * Math.cos(f); }
  else if (s < b.a2) { const t = T + (s - b.a1); u = t * C; v = -t * S; }
  else if (s < b.a3) { const p = (s - b.a2) / R; u = b.run + T - R * Math.sin(TH - p); v = -b.drop + R - R * Math.cos(TH - p); }
  else { u = b.run + T + (s - b.a3); v = -b.drop; }
  if (sink) {
    v = Math.max(v - DIP * smooth(b.run + DIP0, b.run + DIP1, u), V.combLift - b.drop);
    v -= V.sink * (smooth(V.sinkStart, V.sinkEnd, -u) + smooth(V.lowSinkStart, V.lowSinkEnd, u - b.run));
  }
  return { u, v };
}
/** Total chain length of the visible path. */
export const pathLength = (linc: number): number => breaks(linc).a4;
/** Inverse of u(s) on the (monotonic) path, by bisection. */
function sOfU(u: number, linc: number): number {
  let lo = 0, hi = breaks(linc).a4;
  for (let i = 0; i < 48; i++) { const m = (lo + hi) / 2; if (pathAt(m, linc, false).u < u) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** Polyline (u, v) of the step line between u0 and u1: path breakpoints plus arc subdivisions. */
function samples(u0: number, u1: number, linc: number): Array<{ u: number; v: number }> {
  const b = breaks(linc);
  const s0 = sOfU(u0, linc), s1 = sOfU(u1, linc);
  const ss = new Set<number>([s0, s1]);
  const add = (a: number, c: number, n: number): void => { for (let i = 0; i <= n; i++) { const s = a + ((c - a) * i) / n; if (s > s0 && s < s1) ss.add(s); } };
  add(b.a0, b.a1, 8); add(b.a2, b.a3, 8);
  for (const k of [b.a0, b.a1, b.a2, b.a3]) if (k > s0 && k < s1) ss.add(k);
  return [...ss].sort((p, q) => p - q).map((s) => pathAt(s, linc, false));
}

// --- mesh builder ---------------------------------------------------------------------------------------------------

type RGB = readonly [number, number, number];
/** Shading kind of the metal group (`aKind`): plain satin; casing panels (uv = panel index along the flight, metres down from the lip); infill deck panels. */
const KIND_PLAIN = 0, KIND_CLAD = 1, KIND_DECK = 2;
class Bag {
  readonly pos: number[] = []; readonly nrm: number[] = []; readonly uv: number[] = []; readonly col: number[] = []; readonly kind: number[] = [];
  add(g: THREE.BufferGeometry, color: RGB, kind = KIND_PLAIN): void {
    const ng = g.index ? g.toNonIndexed() : g;
    const p = ng.getAttribute('position'), n = ng.getAttribute('normal'), uv = ng.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0); this.col.push(color[0], color[1], color[2]); this.kind.push(kind);
    }
  }
  geometry(): THREE.BufferGeometry | null {
    if (this.pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    return g;
  }
}

/** Profile edges shorter than this count as a rounded corner's arc segments in `sweep`'s 'round' shading. */
const ARC_EDGE = 0.03;

/**
 * Closed solid from a profile (x, y offsets above the path) swept along a (u, v) polyline, outward normals that follow the path slope
 * (the profile is offset vertically, so an edge normal (nx, ny) becomes (nx tu, ny tu, -ny tv) for the path tangent (tu, tv)).
 * `shade`: false = flat per profile edge, true = smooth around the whole profile, 'round' = smooth only across the short arc segments
 * of rounded corners (tangent-continuous with the long flat faces next to them, no gradient across a flat).
 */
function sweep(path: Array<{ u: number; v: number }>, profile: Array<[number, number]>, shade: boolean | 'round' = false): THREE.BufferGeometry {
  let prof = profile;
  let area = 0;
  for (let i = 0; i < prof.length; i++) { const [x0, y0] = prof[i]!; const [x1, y1] = prof[(i + 1) % prof.length]!; area += x0 * y1 - x1 * y0; }
  if (area < 0) prof = [...prof].reverse();
  const n = prof.length;
  const elen = prof.map(([x0, y0], i) => { const [x1, y1] = prof[(i + 1) % n]!; return Math.hypot(x1 - x0, y1 - y0); });
  const en = prof.map(([x0, y0], i) => { const [x1, y1] = prof[(i + 1) % n]!; const dx = x1 - x0, dy = y1 - y0; const l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l] as const; });
  const vn = prof.map((_, i) => { const a = en[(i + n - 1) % n]!, b = en[i]!; const x = a[0] + b[0], y = a[1] + b[1]; const l = Math.hypot(x, y) || 1; return [x / l, y / l] as const; });
  /** Profile normal at vertex `vi` as used by the face of edge `e` (a vertex joins edges vi-1 and vi). */
  const profN = (vi: number, e: number): readonly [number, number] => {
    if (shade === false) return en[e]!;
    if (shade === true) return vn[vi]!;
    const sp = elen[(vi + n - 1) % n]! < ARC_EDGE, sn = elen[vi]! < ARC_EDGE;
    if (sp && sn) return vn[vi]!;
    if (sp) return en[vi]!;
    if (sn) return en[(vi + n - 1) % n]!;
    return en[e]!;
  };
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [];
  let dist = 0;
  const dists = path.map((p, k) => { if (k) dist += Math.hypot(p.u - path[k - 1]!.u, p.v - path[k - 1]!.v); return dist; });
  const seg = path.slice(1).map((p, k) => { const du = p.u - path[k]!.u, dv = p.v - path[k]!.v; const l = Math.hypot(du, dv) || 1; return [du / l, dv / l] as const; });
  /** Path tangent at each vertex (average of the neighbouring segments). */
  const tan = path.map((_, k) => { const a = seg[Math.max(0, k - 1)]!, b = seg[Math.min(seg.length - 1, k)]!; const x = a[0] + b[0], y = a[1] + b[1]; const l = Math.hypot(x, y) || 1; return [x / l, y / l] as const; });
  const pp = (k: number, i: number): number[] => [prof[i]![0], path[k]!.v + prof[i]![1], path[k]!.u];
  const push = (a: number[], na: readonly number[], k: number, ua: number, va: number): void => {
    const [tu, tv] = tan[k]!;
    const x = na[0]! * tu, y = na[1]! * tu, z = -na[1]! * tv, l = Math.hypot(x, y, z) || 1;
    pos.push(...a); nrm.push(x / l, y / l, z / l); uv.push(ua, va);
  };
  for (let k = 0; k + 1 < path.length; k++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const quad = [[k, i], [k + 1, i], [k + 1, j], [k, j]] as const;
      for (const tri of [[0, 3, 2], [0, 2, 1]] as const) {
        for (const q of tri) {
          const [kk, ii] = quad[q]!;
          push(pp(kk, ii), profN(ii, i), kk, dists[kk]!, ii / n);
        }
      }
    }
  }
  const cap = (k: number, nz: number): void => {
    let cx = 0, cy = 0; for (const [x, y] of prof) { cx += x / n; cy += y / n; }
    const c = [cx, path[k]!.v + cy, path[k]!.u];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      for (const p of nz > 0 ? [c, pp(k, i), pp(k, j)] : [c, pp(k, j), pp(k, i)]) { pos.push(...p); nrm.push(0, 0, nz); uv.push(p[0]!, p[1]!); }
    }
  };
  cap(0, -1); cap(path.length - 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return orient(g);
}

/** Flip winding if the solid is inside out (signed volume < 0). Normals are authored outward already. */
function orient(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  let vol = 0;
  for (let i = 0; i < p.count; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i), bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1), cx = p.getX(i + 2), cy = p.getY(i + 2), cz = p.getZ(i + 2);
    vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  if (vol < 0) {
    for (const name of ['position', 'normal', 'uv']) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      const sz = a.itemSize;
      for (let i = 0; i < a.count; i += 3) for (let c = 0; c < sz; c++) { const t = a.array[(i + 1) * sz + c]!; a.array[(i + 1) * sz + c] = a.array[(i + 2) * sz + c]!; a.array[(i + 2) * sz + c] = t; }
    }
  }
  return g;
}
const rect = (x0: number, x1: number, y0: number, y1: number): Array<[number, number]> => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 12): Array<[number, number]> =>
  Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((i / n) * Math.PI * 2), cy + ry * Math.sin((i / n) * Math.PI * 2)]);
/** Rounded rectangle section (corner radius r), same orientation family as `rect`. */
const roundRect = (x0: number, x1: number, y0: number, y1: number, r: number, n = 4): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  for (const [cx, cy, a0] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]] as const) {
    for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  }
  return out;
};

const STAINLESS: RGB = [1, 1, 1];
/** Truss cladding: warm-neutral satin stainless, a touch under the bright base colour so large faces never blow out or turn cool grey. */
const TRUSS: RGB = [0.74, 0.76, 0.78];
/** Satin bronze over the stainless base colour: the hoops of the hall and the void. */
/** Recessed soffit between two casings. */
const SOFFIT: RGB = [0.42, 0.43, 0.44];
const BRONZE: RGB = [0.5, 0.33, 0.19];
const RUBBER: RGB = [0.035, 0.035, 0.04];
/** The dark recess behind the shadow gap and the soffit fixture channel. */
const RECESS: RGB = [0.03, 0.03, 0.035];

/**
 * Section of the casing (metres, `v` relative to the step line): lip under the deck, half width, radius of the rolled lower edge, the
 * lengthwise joint below the lip, and how the depth runs out at the ends: level with the soffit of the landing it meets.
 */
const CLAD = {
  top: -0.342, half: V.trussHalfWidth + 0.004, roll: 0.36, seam: 0.5,
  depth: V.trussDepth / C, endDepth: 0.54, upperRun: 2.4, blend: 0.22,
} as const;
interface Ring { u: number; v: number; s: number; depth: number }
/** Stations of the casing along the flight: step line (u, v), distance along it, and the depth of the soffit below it there. */
function claddingRings(linc: number): Ring[] {
  const b = breaks(linc), us = new Set<number>([0, b.run]);
  for (const p of samples(0, b.run, linc)) us.add(p.u);
  for (let d = 0.15; d < 3; d += 0.15) { us.add(d); us.add(b.run - d); }
  let s = 0, prev: { u: number; v: number } | null = null;
  return [...us].sort((p, q) => p - q).map((u) => {
    const v = pathAt(sOfU(u, linc), linc, false).v;
    if (prev) s += Math.hypot(u - prev.u, v - prev.v);
    prev = { u, v };
    // upper end: the belly sweeps down from the landing's soffit; lower end: it flattens out at the soffit of the landing it runs into
    const up = CLAD.endDepth + (CLAD.depth - CLAD.endDepth) * smooth(0, CLAD.upperRun, u);
    const level = v + b.drop + CLAD.endDepth, k = CLAD.blend;
    const h = Math.max(0, Math.min(1, 0.5 + (up - level) / (2 * k)));
    return { u, v, s, depth: up + (level - up) * h - k * h * (1 - h) };
  });
}
/** Closed skin over the stations: vertical sides, rolled edges, flat soffit. uv = (panel index, distance down the section from the lip). */
function cladding(rings: readonly Ring[]): THREE.BufferGeometry {
  const total = rings[rings.length - 1]!.s, panels = Math.max(1, Math.round(total / D.jointPitch)), N = 9;
  const half = (depth: number): Array<{ x: number; y: number; g: number }> => {
    const r = Math.min(CLAD.roll, (depth + CLAD.top) * 0.9), out: Array<[number, number]> = [[CLAD.half - 0.05, CLAD.top], [CLAD.half - 0.008, CLAD.top], [CLAD.half - 0.002, CLAD.top - 0.003], [CLAD.half, CLAD.top - 0.01]];
    for (let i = 0; i <= N; i++) { const a = ((i / N) * Math.PI) / 2; out.push([CLAD.half - r + r * Math.cos(a), -depth + r - r * Math.sin(a)]); }
    out.push([0, -depth]);
    let g = 0;
    return out.map(([x, y], i) => { if (i > 1) g += Math.hypot(x - out[i - 1]![0], y - out[i - 1]![1]); return { x, y, g }; });
  };
  const grid = rings.map((q) => {
    const h = half(q.depth);
    return [...h, ...h.slice(0, -1).reverse().map((p) => ({ ...p, x: -p.x }))].map((p) => ({ p: new THREE.Vector3(p.x, q.v + p.y, q.u), uv: [((q.s - p.y * S) / total) * panels, p.g] as const }));
  });
  const K = grid.length, M = grid[0]!.length;
  const nrm = grid.map((row, k) => row.map((_, i) => {
    const across = row[Math.min(M - 1, i + 1)]!.p.clone().sub(row[Math.max(0, i - 1)]!.p);
    const along = grid[Math.min(K - 1, k + 1)]![i]!.p.clone().sub(grid[Math.max(0, k - 1)]![i]!.p);
    return across.cross(along).normalize();
  }));
  // the section runs down the +x side, under and up the -x side: across x along points out of the casing or into it for the whole skin alike
  const mid = Math.floor(M / 2), flip = nrm[Math.floor(K / 2)]![mid]!.y > 0 ? -1 : 1;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const put = (k: number, i: number): void => { const q = grid[k]![i]!, n = nrm[k]![i]!; pos.push(q.p.x, q.p.y, q.p.z); nor.push(n.x * flip, n.y * flip, n.z * flip); uv.push(q.uv[0], q.uv[1]); };
  for (let k = 0; k + 1 < K; k++) for (let i = 0; i + 1 < M; i++) for (const [dk, di] of flip > 0 ? [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] : [[0, 0], [1, 1], [0, 1], [0, 0], [1, 0], [1, 1]]) put(k + dk!, i + di!);
  // flat ends
  for (const [k, nz] of [[0, -1], [K - 1, 1]] as const) {
    const row = grid[k]!, c = new THREE.Vector3(0, rings[k]!.v + CLAD.top, rings[k]!.u);
    for (let i = 0; i + 1 < M; i++) for (const p of nz > 0 ? [c, row[i + 1]!.p, row[i]!.p] : [c, row[i]!.p, row[i + 1]!.p]) { pos.push(p.x, p.y, p.z); nor.push(0, 0, nz); uv.push(0.5, 0.2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

interface UnitGeo { metal: THREE.BufferGeometry; glass: THREE.BufferGeometry; strip: THREE.BufferGeometry }
/** One unit between its ends; the ends themselves (newel, handrail turnaround, combplate) are the Blender `esc:newel` (buildEscalatorNewels). */
function buildUnit(u: EscalatorUnit): UnitGeo {
  const H = Math.abs(u.yFrom - u.yTo);
  const linc = H / S;
  const run = breaks(linc).run;
  const metal = new Bag(), glass = new Bag(), strip = new Bag();
  const flight = samples(0, run, linc);
  // cladding: one continuous casing with a rolled lower edge, hung on a dark core that shows as a shadow gap under the deck; a slim warm line
  // lies in that gap on both outer sides, another in a recessed channel along the soffit
  const casing = claddingRings(linc);
  metal.add(cladding(casing), TRUSS, KIND_CLAD);
  metal.add(sweep(flight, rect(-V.baseOuterX + 0.022, V.baseOuterX - 0.022, CLAD.top - 0.02, V.baseBottom + 0.01)), RECESS);
  for (const sg of [-1, 1] as const) {
    const xs = sg * (V.baseOuterX - 0.022);
    strip.add(sweep(flight, rect(Math.min(xs, xs + sg * 0.003), Math.max(xs, xs + sg * 0.003), CLAD.top + 0.012, CLAD.top + 0.028)), [1, 1, 1]);
  }
  const belly = casing.map(({ u, v, depth }) => ({ u, v: v - depth }));
  metal.add(sweep(belly, rect(-D.channelHalfW, D.channelHalfW, -0.0025, 0.001)), RECESS);
  strip.add(sweep(belly, rect(-D.soffitStripHalfW, D.soffitStripHalfW, -0.0035, -0.002)), [1, 1, 1]);
  for (const sg of [-1, 1] as const) {
    const x = (a: number, b: number): [number, number] => (sg > 0 ? [a, b] : [-b, -a]);
    const [bx0, bx1] = x(V.skirtX, V.baseOuterX);
    // base / skirt deck along the incline, butting against the deck nose of the newels
    metal.add(sweep(samples(-D.newelGap, run + D.newelGap, linc), roundRect(bx0, bx1, V.baseBottom, V.baseTop, D.baseR, 1), 'round'), STAINLESS);
    // glass
    const gx = V.glassX * sg;
    glass.add(sweep(samples(-D.glassOverrun, run + D.glassOverrun, linc), rect(gx - V.glassThickness / 2, gx + V.glassThickness / 2, V.baseTop, V.glassTop)), [1, 1, 1]);
    // handrail: stainless profile + black rubber, ending where the newel's turnaround takes over
    metal.add(sweep(samples(-D.railOverrun, run + D.railOverrun, linc), rect(gx - V.railProfileHalf, gx + V.railProfileHalf, V.railProfileBottom, V.railProfileTop)), STAINLESS);
    metal.add(sweep(samples(-D.railOverrun, run + D.railOverrun, linc), ellipse(gx, V.rubberCentreV, V.rubberHalfW, V.rubberHalfH, D.rubberSides), true), RUBBER);
    // warm skirt line on the inner face of the skirt, at step level
    const sx = V.skirtX * sg;
    strip.add(sweep(samples(0, run, linc), rect(sx - D.stripOffset * sg - D.stripHalfT, sx - D.stripOffset * sg + D.stripHalfT, V.stripV0, V.stripV1)), [1, 1, 1]);
  }
  return { metal: metal.geometry()!, glass: glass.geometry()!, strip: strip.geometry()! };
}

function unitMatrix(u: EscalatorUnit): THREE.Matrix4 {
  const dirA = Math.sign(u.to - u.from) || 1;
  const phi = u.axis === 'z' ? (dirA > 0 ? 0 : Math.PI) : dirA * (Math.PI / 2);
  const origin = u.axis === 'z' ? new THREE.Vector3(u.across, u.yFrom, u.from) : new THREE.Vector3(u.from, u.yFrom, u.across);
  return new THREE.Matrix4().makeTranslation(origin.x, origin.y, origin.z).multiply(new THREE.Matrix4().makeRotationY(phi));
}

// --- between two units, and the signs at the ends -----------------------------------------------------------------

/** Lit colours of the direction markers (linear): soft emerald, deep red, warm white symbol. */
const GO: RGB = [0.02, 0.36, 0.13], STOP: RGB = [0.52, 0.022, 0.014], SYMBOL: RGB = [1.0, 0.9, 0.74];
/** Matching tint of the comb light line at the step entry (instance colour of the GLB's `metroEmit` line). */
const COMB_GO = new THREE.Color(0.3, 1.25, 0.52), COMB_STOP = new THREE.Color(1.5, 0.2, 0.12);

interface BandGeo { metal: THREE.BufferGeometry; glass: THREE.BufferGeometry }
/** Flat steel foot lying on a landing from its edge plane `u0` outward (`out` = +-1 along z), rounded like the deck noses of the newels beside it. */
function addNose(metal: Bag, x: number, half: number, u0: number, out: 1 | -1, v0: number): void {
  const { deck } = ESCALATOR_END, xc = 0.2, n = 2.3, side: Array<[number, number]> = [];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * (Math.PI / 2); side.push([half * Math.pow(Math.cos(a), 2 / n), xc + (deck.end - xc) * Math.pow(Math.sin(a), 2 / n)]); }
  const outline = [[-half, 0], [half, 0], ...side, ...side.slice(0, -1).reverse().map(([a, d]) => [-a, d])] as Array<[number, number]>;
  const plan = outline.map(([a, d]): [number, number] => [x + a, u0 + out * d]);
  metal.add(planSlab(out > 0 ? plan : plan.reverse(), v0 + 0.001, v0 + deck.edge + 0.004, 0.009), TRUSS);
}
/** Glazed hoop: one bent tube with clear glass inside, on two small collars, standing across x at `z` on the foot at v0. */
function addHoop(metal: Bag, glass: Bag, x: number, half: number, z: number, v0: number, tint: RGB): void {
  const { hoop, deck } = ESCALATOR_END, yF = v0 + deck.edge, yT = v0 + hoop.top - hoop.tubeR, hw = half - hoop.tubeR, r = hoop.cornerR;
  const line: THREE.Vector3[] = [];
  const seg = (x0: number, y0: number, x1: number, y1: number, k: number): void => { for (let i = 0; i < k; i++) line.push(new THREE.Vector3(x + x0 + ((x1 - x0) * i) / k, y0 + ((y1 - y0) * i) / k, z)); };
  const arc = (cx: number, a0: number): void => { for (let i = 0; i < 8; i++) { const a = a0 - ((i / 8) * Math.PI) / 2; line.push(new THREE.Vector3(x + cx + r * Math.cos(a), yT - r + r * Math.sin(a), z)); } };
  seg(-hw, yF, -hw, yT - r, 6); arc(-hw + r, Math.PI); seg(-hw + r, yT, hw - r, yT, 5); arc(hw - r, Math.PI / 2); seg(hw, yT - r, hw, yF, 6); line.push(new THREE.Vector3(x + hw, yF, z));
  metal.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line, false, 'centripetal'), 72, hoop.tubeR, 10, false), tint);
  const collar = new THREE.LatheGeometry([[hoop.tubeR, 0.024], [0.026, 0.02], [0.031, 0.012], [0.031, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 16);
  for (const sx of [-hw, hw]) metal.add(collar.clone().translate(x + sx, yF + 0.002, z), tint);
  const pane = new THREE.Shape(), ix = hw - 0.006, y0 = yF + 0.05, y1 = yT - 0.006, ir = r - 0.006;
  pane.moveTo(-ix, y0); pane.lineTo(ix, y0); pane.lineTo(ix, y1 - ir); pane.absarc(ix - ir, y1 - ir, ir, 0, Math.PI / 2, false); pane.lineTo(-ix + ir, y1); pane.absarc(-ix + ir, y1 - ir, ir, Math.PI / 2, Math.PI, false); pane.closePath();
  glass.add(new THREE.ExtrudeGeometry(pane, { depth: 0.01, bevelEnabled: false, curveSegments: 8 }).translate(x, 0, z - 0.005), [1, 1, 1]);
}
const hoopTint = (level: number): RGB => (level >= THRESHOLD.y - 1 ? BRONZE : STAINLESS);

/**
 * What fills the gap between the two units of a band, in the frame of a unit centred on the gap: a satin steel deck with a slight crown a
 * finger below the balustrade decks, jointed like the casing, one anti-slide stud per panel, flat rounded ends lying on the landings
 * between the newels, a glazed hoop standing on each end, and a recessed soffit that makes one belly of the two casings.
 */
function buildInfill(u: EscalatorUnit): BandGeo {
  const H = Math.abs(u.yFrom - u.yTo), linc = H / S, run = breaks(linc).run;
  const { deck, stud, hoop } = ESCALATOR_END;
  const metal = new Bag(), glass = new Bag();
  const panels = Math.max(1, Math.round(linc / D.jointPitch));
  const top = sweep(samples(0, run, linc), [[-deck.half, deck.bottom], [deck.half, deck.bottom], [deck.half, deck.edge - 0.012], [deck.half - 0.012, deck.edge], [0, deck.crown], [-deck.half + 0.012, deck.edge], [-deck.half, deck.edge - 0.012]], 'round');
  const uv = top.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) / linc) * panels);
  metal.add(top, TRUSS, KIND_DECK);
  metal.add(sweep(claddingRings(linc).map((q) => ({ u: q.u, v: q.v - q.depth })), rect(-deck.half - 0.02, deck.half + 0.02, 0.1, 0.13)), SOFFIT);
  const dome = new THREE.LatheGeometry([[stud.r + 0.004, -0.004], [stud.r + 0.004, 0.003], [stud.r, 0.005], [stud.r * 0.94, stud.h * 0.5], [stud.r * 0.72, stud.h * 0.85], [stud.r * 0.4, stud.h * 0.98], [0, stud.h]].map(([r, h]) => new THREE.Vector2(r, h)), 16);
  for (let j = 0; j < panels; j++) {
    const uj = (run * (j + 0.5)) / panels;
    if (uj < stud.clear || uj > run - stud.clear) continue;
    const vj = pathAt(sOfU(uj, linc), linc, false).v;
    metal.add(dome.clone().rotateX(TH).translate(0, vj + deck.crown - 0.002, uj), STAINLESS);
  }
  for (const [u0, out, v0, level] of [[0, -1, 0, u.yFrom], [run, 1, -H, u.yTo]] as const) {
    addNose(metal, 0, deck.half, u0, out, v0);
    addHoop(metal, glass, 0, hoop.half, u0 + out * hoop.d, v0, hoopTint(level));
  }
  return { metal: metal.geometry()!, glass: glass.geometry()! };
}

/**
 * Where two flights share a landing edge side by side (F1 / F2 on L1, F2 / F3 on L2, F3 / F4 at the Threshold) the slot between their outer
 * newels gets the same steel foot and hoop, so the row of newels reads as one composition (world coordinates).
 */
function buildLinks(flights: readonly string[]): BandGeo | null {
  const metal = new Bag(), glass = new Bag(), ends = escalatorEnds().filter((e) => e.axis === 'z' && flights.includes(e.flight));
  for (const a of ends) for (const b of ends) {
    const gap = b.band[0] - a.band[1];
    if (a.y !== b.y || a.out !== b.out || Math.abs(a.at - b.at) > 0.01 || gap <= 0 || gap > 1) continue;
    const x = (a.band[1] + b.band[0]) / 2, half = gap / 2, hoop = ESCALATOR_END.hoop;
    addNose(metal, x, half + 0.015, a.at, a.out, a.y);
    // at the Threshold the fare-line glass (x = gateX) runs through this slot: the hoop closes the part beside F4, over the sky hole's edge
    const [x0, x1] = a.y > THRESHOLD.y ? [a.band[1] - 0.06, b.band[0] + 0.06] : [a.band[1] - 0.09, THRESHOLD.gateX - 0.05];
    const mirror = a.band[1] < 0 && a.y <= THRESHOLD.y; // west side: F4 is the band nearer the axis there too
    const [h0, h1] = mirror ? [-THRESHOLD.gateX + 0.05, b.band[0] + 0.09] : [x0, x1];
    addHoop(metal, glass, (h0 + h1) / 2, (h1 - h0) / 2, a.at + a.out * hoop.d, a.y, hoopTint(a.y));
  }
  const m = metal.geometry(), g = glass.geometry();
  return m && g ? { metal: m, glass: g } : null;
}

/** Flat symbols of the markers on a unit disc facing +y, the top of the sign toward -z: an arrow, or the bar of a no-entry sign. */
function symbolGeometry(kind: 'go' | 'stop'): THREE.BufferGeometry {
  const s = new THREE.Shape();
  if (kind === 'stop') { s.moveTo(-0.56, -0.13); s.lineTo(0.56, -0.13); s.lineTo(0.56, 0.13); s.lineTo(-0.56, 0.13); }
  else { s.moveTo(-0.1, -0.58); s.lineTo(0.1, -0.58); s.lineTo(0.1, 0.2); s.lineTo(0.37, -0.07); s.lineTo(0.51, 0.07); s.lineTo(0, 0.58); s.lineTo(-0.51, 0.07); s.lineTo(-0.37, -0.07); s.lineTo(-0.1, 0.2); }
  s.closePath();
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}

/**
 * Direction markers of one unit, on the foot of all four newels under the handrail turnaround: a small turned steel pod tilted to the
 * walker's eye with a lit face, a green arrow where the steps run away from the landing and a red no-entry where they arrive.
 */
function buildMarkers(u: EscalatorUnit): { metal: THREE.BufferGeometry; lit: THREE.BufferGeometry } {
  const H = Math.abs(u.yFrom - u.yTo), run = breaks(H / S).run, K = ESCALATOR_END.marker, r = K.r;
  const metal = new Bag(), lit = new Bag();
  const pod = new THREE.LatheGeometry([[0, -0.085], [0.026, -0.085], [0.03, -0.05], [0.044, -0.026], [r + 0.009, -0.012], [r + 0.011, -0.002], [r + 0.009, 0.004], [r + 0.003, 0.006], [r, 0.002]].map(([a, b]) => new THREE.Vector2(a, b)), 28);
  const face = new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2);
  for (const end of ['upper', 'lower'] as const) {
    const kind = escalatorSign(u.dir, end), out = end === 'upper' ? -1 : 1;
    const symbol = symbolGeometry(kind).scale(r, 1, r);
    for (const sg of [-1, 1] as const) {
      // local +z = outward (toward the walker), so the sign's top points at the steps
      const m = new THREE.Matrix4().makeTranslation((sg * (V.skirtX + V.baseOuterX)) / 2, (end === 'upper' ? 0 : -H) + K.v, (end === 'upper' ? 0 : run) + out * K.d)
        .multiply(new THREE.Matrix4().makeRotationY(out > 0 ? 0 : Math.PI)).multiply(new THREE.Matrix4().makeRotationX(K.tilt));
      metal.add(pod.clone().applyMatrix4(m), STAINLESS);
      lit.add(face.clone().translate(0, 0.0025, 0).applyMatrix4(m), kind === 'go' ? GO : STOP);
      lit.add(symbol.clone().translate(0, 0.0035, 0).applyMatrix4(m), SYMBOL);
    }
  }
  return { metal: metal.geometry()!, lit: lit.geometry()! };
}

// --- steps -------------------------------------------------------------------------------------------------------

/** One step in the local frame (origin at the top centre of the tread, z = u downhill): graphite tread, darker riser, dark underbody. */
function stepGeometry(): THREE.BufferGeometry {
  const bag = new Bag();
  const hw = V.stepHalfWidth, d = V.stepTreadDepth / 2, th = V.stepThickness, rh = V.stepRiserHeight + V.stepRiserLap;
  /** Box faces in BoxGeometry order: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z. `skip` drops faces that are always buried against a neighbour. */
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: RGB, skip: readonly number[] = []): void => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const ng = g.toNonIndexed();
    const keep: number[] = [];
    for (let f = 0; f < 6; f++) if (!skip.includes(f)) for (let v = 0; v < 6; v++) keep.push(f * 6 + v);
    const p = ng.getAttribute('position'), nn = ng.getAttribute('normal');
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [];
    for (const i of keep) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nrm.push(nn.getX(i), nn.getY(i), nn.getZ(i)); uv.push(p.getX(i), p.getZ(i)); }
    const sub = new THREE.BufferGeometry();
    sub.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sub.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    sub.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    bag.add(sub, col);
  };
  box(-hw, hw, -th, 0, -d, d, TREAD_COL);
  box(-hw, hw, -rh, -th, d - D.riserThick, d, RISER_COL, [2, 5]);
  box(-hw + D.underInset, hw - D.underInset, -rh, -th, -d, d - D.riserThick, UNDER_COL, [2, 4]);
  return bag.geometry()!;
}

const GLSL_PATH = `
const float ES_TH = ${TH.toFixed(6)};
const float ES_C = ${C.toFixed(6)};
const float ES_S = ${S.toFixed(6)};
const float ES_R = ${R.toFixed(6)};
const float ES_T = ${T.toFixed(6)};
const float ES_E = ${E.toFixed(6)};
const float ES_PITCH = ${V.pitch.toFixed(6)};
const float ES_SINK = ${V.sink.toFixed(6)};
vec2 escPath(float s, float linc) {
  float a0 = ES_E - ES_T, a1 = a0 + ES_R * ES_TH, a2 = a1 + linc - 2.0 * ES_T, a3 = a2 + ES_R * ES_TH;
  float run = linc * ES_C, drop = linc * ES_S;
  vec2 p;
  if (s < a0) p = vec2(-ES_E + s, 0.0);
  else if (s < a1) { float f = (s - a0) / ES_R; p = vec2(-ES_T + ES_R * sin(f), -ES_R + ES_R * cos(f)); }
  else if (s < a2) { float t = ES_T + (s - a1); p = vec2(t * ES_C, -t * ES_S); }
  else if (s < a3) { float q = (s - a2) / ES_R; p = vec2(run + ES_T - ES_R * sin(ES_TH - q), -drop + ES_R - ES_R * cos(ES_TH - q)); }
  else p = vec2(run + ES_T + (s - a3), -drop);
  p.y = max(p.y - ${DIP.toFixed(5)} * smoothstep(run + ${DIP0.toFixed(3)}, run + ${DIP1.toFixed(3)}, p.x), ${V.combLift.toFixed(4)} - drop);
  p.y -= ES_SINK * (smoothstep(${V.sinkStart.toFixed(3)}, ${V.sinkEnd.toFixed(3)}, -p.x) + smoothstep(${V.lowSinkStart.toFixed(3)}, ${V.lowSinkEnd.toFixed(3)}, p.x - run));
  return p;
}
float escLength(float linc) { return 2.0 * (ES_E - ES_T) + 2.0 * ES_R * ES_TH + linc - 2.0 * ES_T; }
`;

const f4 = (x: number): string => x.toFixed(4);
/**
 * Fine-groove coverage for a coordinate `gq` counted in groove periods (1 on the groove line). Sharp bands up close, fading to the mean
 * coverage as the screen derivative grows, so the cleats resolve to a calm uniform tone at distance (no moire, no stripes).
 */
const GLSL_CLEAT = `
float escCleat(float gq) {
  float w = fwidth(gq);
  float gx = abs(fract(gq) - 0.5) * 2.0;
  float sharp = smoothstep(${f4(D.grooveBand0)}, ${f4(D.grooveBand1)}, gx);
  return mix(sharp, ${f4(1 - D.grooveBand1 + (D.grooveBand1 - D.grooveBand0) / 2)}, smoothstep(${f4(D.grooveAA0)}, ${f4(D.grooveAA1)}, w));
}
`;

/** Step shader: graphite tread with fine longitudinal cleats, vertical cleats on the riser, champagne demarcation on the tread's front and side edges. */
function stepMaterial(base: THREE.MeshStandardMaterial, name: string, uniforms: Record<string, { value: unknown }>, voidLit: boolean): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.name = name; m.vertexColors = true;
  m.roughnessMap = null; m.roughness = D.stepRough; m.metalness = D.stepMetal; m.envMapIntensity = D.stepEnv; m.color.setScalar(voidLit ? 1 : D.deepStepTint);
  const hw = V.stepHalfWidth, dz = V.stepTreadDepth / 2, demarcTint = voidLit ? 1 : D.deepDemarcTint;
  const compile = (shader: { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string }): void => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `attribute float aUnit;\nattribute float aIndex;\nuniform vec4 uUnitA[${ESCALATOR_COUNT}];\nuniform vec4 uUnitB[${ESCALATOR_COUNT}];\nuniform float uOff[${ESCALATOR_COUNT}];\nvarying vec3 vStepL;\nvarying float vStepKind;\n${GLSL_PATH}\nvoid main() {`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  int escI = int(aUnit + 0.5);
  vec4 escB = uUnitB[escI];
  objectNormal = vec3(normal.x * escB.y + normal.z * escB.x, normal.y, -normal.x * escB.x + normal.z * escB.y);
  vStepKind = normal.y > 0.5 ? 1.0 : (abs(normal.z) > 0.5 ? 2.0 : 0.0);
  vStepL = position;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec4 escA = uUnitA[escI];
    float linc = escA.w;
    float ltot = escLength(linc);
    float cyc = escB.z * ES_PITCH;
    float s = mod(aIndex * ES_PITCH + uOff[escI], cyc);
    float vis = step(s, ltot);
    vec2 pa = escPath(min(s, ltot), linc);
    vec3 l = position + vec3(0.0, pa.y, pa.x);
    transformed = (vec3(l.x * escB.y + l.z * escB.x, l.y, -l.x * escB.x + l.z * escB.y) + escA.xyz) * vis;
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec3 vStepL;
varying float vStepKind;
${GLSL_CLEAT}
float gEscDem;
float gEscGrv;
/** Box-filtered coverage of the band d in [0, len] for a pixel footprint of fwidth(d). */
float escBand(float d, float len) {
  float w = max(fwidth(d), 1e-5);
  return clamp(d / w + 0.5, 0.0, 1.0) - clamp((d - len) / w + 0.5, 0.0, 1.0);
}
void escStepMasks() {
  float grv = escCleat(vStepL.x / ${f4(D.stepGroovePitch)});
  float dem = max(escBand(${f4(hw)} - abs(vStepL.x), ${f4(D.demarcWidth)}), escBand(${f4(dz)} - vStepL.z, ${f4(D.demarcWidth)}));
  float tread = step(0.5, vStepKind) * step(vStepKind, 1.5) * step(-0.002, vStepL.y);
  dem *= tread;
  grv *= step(0.5, vStepKind) * (vStepKind > 1.5 ? ${f4(D.riserRib)} : 1.0);
  gEscDem = dem;
  gEscGrv = grv * (1.0 - dem);
}
void main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  escStepMasks();
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${f4(DEMARC_COL[0] * demarcTint)}, ${f4(DEMARC_COL[1] * demarcTint)}, ${f4(DEMARC_COL[2] * demarcTint)}), gEscDem) * (1.0 - ${f4(D.grooveDark)} * gEscGrv);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(mix(roughnessFactor, ${f4(D.grooveRough)}, gEscGrv), ${f4(D.demarcRough)}, gEscDem);`);
  };
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => { prev(shader, renderer); compile(shader as never); };
  m.customProgramCacheKey = () => `escalatorSteps|${voidLit ? 'void' : 'deep'}`;
  if (voidLit) { installSharedVoidLight(m, 'escalatorSteps'); excludeDirectionalLight(m); }
  return m;
}

/**
 * Metal group: the kit's stainless without its brushed roughness map (plain satin). The casing and the infill deck are finished in the shader:
 * panel joints and the lengthwise seam as pixel-filtered lines with a lit arris, a fine brushed grain that fades with distance, and a slight
 * change of tone, gloss and tilt from panel to panel, so long faces read as fitted sheets instead of one flat slab.
 */
function metalMaterial(base: THREE.MeshStandardMaterial, name: string, voidLit: boolean): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.name = name; m.vertexColors = true;
  m.roughnessMap = null; m.roughness = D.satinRough; m.metalness = 1;
  const compile = (shader: { vertexShader: string; fragmentShader: string }): void => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float aKind;\nvarying float vEscKind;\nvarying vec2 vEscP;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEscKind = aKind;\n  vEscP = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying float vEscKind;
varying vec2 vEscP;
float escHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float escGrain(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  return mix(mix(escHash(i), escHash(i + vec2(1.0, 0.0)), f.x), mix(escHash(i + vec2(0.0, 1.0)), escHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** Box-filtered coverage of a line of width w at distance d, for a pixel footprint fw. */
float escLine(float d, float w, float fw) { return clamp((d + 0.5 * w) / fw + 0.5, 0.0, 1.0) - clamp((d - 0.5 * w) / fw + 0.5, 0.0, 1.0); }
float gEscGap; float gEscRnd; float gEscBrush;
void main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  gEscGap = 0.0; gEscRnd = 0.5; gEscBrush = 0.0;
  if (vEscKind > 0.5) {
    float along = vEscP.x * ${f4(D.jointPitch)}, clad = 1.0 - step(1.5, vEscKind);
    float fa = max(fwidth(along), 1e-5), fg = max(fwidth(vEscP.y), 1e-5);
    float dj = (vEscP.x - floor(vEscP.x + 0.5)) * ${f4(D.jointPitch)}, ds = vEscP.y - ${f4(CLAD.seam)};
    gEscGap = max(escLine(dj, ${f4(D.jointW)}, fa), clad * escLine(ds, ${f4(D.jointW)}, fg));
    float arris = max(escLine(dj - ${f4(D.jointW)}, 0.006, fa), clad * escLine(ds - ${f4(D.jointW)}, 0.006, fg));
    vec2 id = vec2(floor(vEscP.x), clad * step(${f4(CLAD.seam)}, vEscP.y));
    gEscRnd = escHash(id + 3.7);
    float cross = vEscP.y * 420.0;
    gEscBrush = (escGrain(vec2(along * 2.2, cross)) - 0.5) * (1.0 - smoothstep(0.35, 1.1, fwidth(cross)));
    diffuseColor.rgb *= (0.93 + 0.13 * gEscRnd + 0.16 * gEscBrush) * (1.0 + 0.35 * arris) * (1.0 - 0.86 * gEscGap);
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  if (vEscKind > 0.5) roughnessFactor = mix(roughnessFactor + 0.04 + 0.07 * (gEscRnd - 0.5) + 0.2 * gEscBrush, 0.9, gEscGap);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (vEscKind > 0.5) normal = normalize(normal + (vec3(gEscRnd, fract(gEscRnd * 7.3), fract(gEscRnd * 13.7)) - 0.5) * 0.022);`);
  };
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => { prev(shader, renderer); compile(shader as never); };
  m.customProgramCacheKey = () => `escalatorMetal|${voidLit ? 'void' : 'deep'}`;
  if (voidLit) { installSharedVoidLight(m, 'escalatorMetal'); excludeDirectionalLight(m); m.userData.brushStretch = 0.5; tagThresholdEnv(m); }
  return m;
}
const ESCALATOR_COUNT = escalatorUnits().length;
/** Flights lit by the deep world; the others hang in the void. */
const DEEP_FLIGHTS: readonly string[] = ['F5', 'F6'], VOID_FLIGHTS: readonly string[] = ['F1', 'F2', 'F3', 'F4'];

// --- groups ------------------------------------------------------------------------------------------------------

export interface EscalatorVisuals {
  voidGroup: THREE.Group;
  deepGroup: THREE.Group;
  /** Deep-side materials, for `metro.userData.deepMaterials` (they take the deep environment map). */
  deepMaterials: THREE.MeshStandardMaterial[];
  stats: { voidCalls: number; deepCalls: number; triangles: number };
}

interface FlightShapes { metal: THREE.BufferGeometry; glass: THREE.BufferGeometry; strip: THREE.BufferGeometry; markers: THREE.BufferGeometry }
/** Everything of these flights that stands still, in world space. */
function flightShapes(ids: readonly string[]): FlightShapes {
  const sel = escalatorUnits().filter((u) => ids.includes(u.flight));
  const metalParts: THREE.BufferGeometry[] = [], glassParts: THREE.BufferGeometry[] = [], stripParts: THREE.BufferGeometry[] = [], markerParts: THREE.BufferGeometry[] = [];
  for (const u of sel) {
    const g = buildUnit(u);
    const mat = unitMatrix(u);
    for (const [list, geo] of [[metalParts, g.metal], [glassParts, g.glass], [stripParts, g.strip]] as const) { geo.applyMatrix4(mat); list.push(geo); }
    const k = buildMarkers(u);
    metalParts.push(k.metal.applyMatrix4(mat)); markerParts.push(k.lit.applyMatrix4(mat));
    // the pair's second unit sits one unit width and the gap further across
    const pair = sel.find((q) => q.flight === u.flight && q.across > u.across && q.across - u.across < 2 * ESCALATOR.unitWidth);
    if (!pair) continue;
    const mid = { ...u, across: (u.across + pair.across) / 2 }, fill = buildInfill(mid), fm = unitMatrix(mid);
    metalParts.push(fill.metal.applyMatrix4(fm)); glassParts.push(fill.glass.applyMatrix4(fm));
  }
  const links = buildLinks(ids);
  if (links) { metalParts.push(links.metal); glassParts.push(links.glass); }
  return { metal: mergeGeometries(metalParts, false)!, glass: mergeGeometries(glassParts, false)!, strip: mergeGeometries(stripParts, false)!, markers: mergeGeometries(markerParts, false)! };
}
export const ESCALATOR_SHAPES = { 'void/escalators': () => flightShapes(VOID_FLIGHTS), 'deep/escalators': () => flightShapes(DEEP_FLIGHTS) };

/**
 * Ordering: the void ring light (`setSharedVoidLight`, called by buildVoidShell) is read lazily at each material's FIRST COMPILE
 * (first render), not at build time, so buildEscalators may run before or after buildVoidShell. It must simply be set before the first
 * render; `installSharedVoidLight` throws a clear error if it never was.
 */
export function buildEscalators(kit: MetroMaterialSet & { deep: MetroMaterialSet }): EscalatorVisuals {
  const units = escalatorUnits();
  const uniforms = {
    uUnitA: { value: units.map((u) => { const m = unitMatrix(u).elements; return new THREE.Vector4(m[12]!, m[13]!, m[14]!, Math.abs(u.yFrom - u.yTo) / S); }) },
    uUnitB: {
      value: units.map((u) => {
        const m = unitMatrix(u).elements; // rotation about y: m[8] = sin(phi), m[0] = cos(phi)
        const linc = Math.abs(u.yFrom - u.yTo) / S;
        return new THREE.Vector4(m[8]!, m[0]!, Math.ceil(pathLength(linc) / V.pitch) + 1, 0);
      }),
    },
    uOff: { value: escalators.phase },
  };

  const markerMat = new THREE.MeshBasicMaterial({ name: 'escalatorMarkers', vertexColors: true });
  const make = (ids: readonly string[], set: MetroMaterialSet, voidLit: boolean, tag: string): { group: THREE.Group; mats: THREE.MeshStandardMaterial[]; calls: number; tris: number } => {
    const sel = units.filter((u) => ids.includes(u.flight));
    const { metal: metalGeo, glass: glassGeo, strip: stripGeo, markers: markerGeo } = farmed(voidLit ? 'void/escalators' : 'deep/escalators', () => flightShapes(ids));

    const metalMat = metalMaterial(set.stainless, `${tag}EscalatorMetal`, voidLit);
    const group = new THREE.Group();
    group.name = `${tag}Escalators`;
    const meshes: THREE.Mesh[] = [];
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, order = 0): void => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name; mesh.renderOrder = order; mesh.userData.noShadow = true; 
      meshes.push(mesh); group.add(mesh);
    };
    mk(metalGeo, metalMat, `${tag}EscalatorMetal`);
    mk(glassGeo, set.glass, `${tag}EscalatorGlass`, 2);
    mk(stripGeo, set.emissive.warmStrip, `${tag}EscalatorSkirtLight`);
    mk(markerGeo, markerMat, `${tag}EscalatorMarkers`);

    // steps: one instanced mesh for every step of every unit in the group
    const base = stepGeometry();
    const ig = new THREE.InstancedBufferGeometry();
    for (const n of ['position', 'normal', 'uv', 'color']) ig.setAttribute(n, base.getAttribute(n));
    const aUnit: number[] = [], aIndex: number[] = [];
    for (const u of sel) {
      const i = units.indexOf(u);
      const m = (uniforms.uUnitB.value[i] as THREE.Vector4).z;
      for (let k = 0; k < m; k++) { aUnit.push(i); aIndex.push(k); }
    }
    ig.setAttribute('aUnit', new THREE.InstancedBufferAttribute(new Float32Array(aUnit), 1));
    ig.setAttribute('aIndex', new THREE.InstancedBufferAttribute(new Float32Array(aIndex), 1));
    ig.instanceCount = aUnit.length;
    // bounds: every unit's step volume (start and end corners padded by the unit width, the flat run and the step height), so culling is exact enough at the view edges
    const box = new THREE.Box3();
    for (const u of sel) {
      const m = unitMatrix(u);
      const linc = Math.abs(u.yFrom - u.yTo) / S, run = breaks(linc).run, pad = V.flatEnd + 1;
      for (const [x, y, z] of [[-pad, 0, -pad], [pad, -linc * S - 1, run + pad], [-pad, 1.5, run + pad], [pad, 1.5, -pad]] as const) box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(m));
    }
    ig.boundingBox = box;
    ig.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const stepMat = stepMaterial(set.stainless, `${tag}EscalatorSteps`, uniforms, voidLit);
    const steps = new THREE.Mesh(ig, stepMat);
    steps.name = `${tag}EscalatorSteps`; steps.userData.noShadow = true;
    group.add(steps);
    let tris = 0;
    for (const g of [metalGeo, glassGeo, stripGeo, markerGeo]) tris += (g.index ?? g.getAttribute('position')).count / 3;
    tris += (base.getAttribute('position').count / 3) * aUnit.length;
    return { group, mats: [metalMat, stepMat], calls: 5, tris };
  };

  const v = make(VOID_FLIGHTS, kit, true, 'metroVoid');
  const d = make(DEEP_FLIGHTS, kit.deep, false, 'metroDeep');
  return {
    voidGroup: v.group, deepGroup: d.group,
    deepMaterials: [...new Set<THREE.MeshStandardMaterial>([...d.mats, kit.deep.glass, kit.deep.stainless, kit.deep.champagne])],
    stats: { voidCalls: v.calls, deepCalls: d.calls, triangles: v.tris + d.tris },
  };
}

/** A library material cloned for the deep flights' newels: it takes the deep sun and the deep environment map; the shader hooks are kept. */
function deepMaterial(lib: MaterialLibrary, name: string): THREE.MeshStandardMaterial {
  const src = lib.get(name as MaterialName) as THREE.MeshStandardMaterial, c = src.clone();
  c.name = `newelDeep:${name}`;
  c.onBeforeCompile = src.onBeforeCompile; c.customProgramCacheKey = src.customProgramCacheKey;
  return c;
}

export interface EscalatorNewels {
  voidGroup: THREE.Group; deepGroup: THREE.Group;
  deepMaterials: THREE.MeshStandardMaterial[];
  cull(camera: THREE.PerspectiveCamera): void;
  stats: { calls: number; triangles: number };
}
/**
 * Every escalator end is one `esc:newel` (glass-balustrade ending, steel nose, handrail dive, comb), instanced per GLB material (satin steel,
 * glass, comb light, lip + rubber black glass: 4 draw calls in the void for F1 to F4, 4 in the deep for F5 and F6). The node's origin is the
 * unit centreline at the end plane at step-line height; +X runs along the flight away from the steps (the top end is the same node turned
 * 180 degrees about Y). Materials are keyed off `userData.mat`. The comb light takes the colour of the end's direction marker.
 */
export function buildEscalatorNewels(assets: MetroAssets, lib: MaterialLibrary): EscalatorNewels {
  // the body's brushed steel and the comb/rail satin steel share one material (satin): one draw call fewer
  const byMat = new Map<string, THREE.BufferGeometry[]>();
  for (const p of partsByMat(assets.node('esc:newel'))) {
    const k = p.mat === 'metroSteelBrushed' ? 'metroSteelSatin' : p.mat;
    byMat.set(k, [...(byMat.get(k) ?? []), p.geo]);
  }
  const parts = [...byMat].map(([mat, geos]) => {
    const geo = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
    if (!geo) throw new Error(`escalator newels: mergeGeometries failed for "${mat}"`);
    if (mat === 'metroEmit') geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3));
    return { mat, geo };
  });
  let calls = 0, triangles = 0;
  const deepMaterials: THREE.MeshStandardMaterial[] = [];
  const make = (deep: boolean): { group: THREE.Group; culler: InstanceCuller } => {
    const group = new THREE.Group();
    group.name = deep ? 'metroDeepEscalatorNewels' : 'metroVoidEscalatorNewels';
    const ends: THREE.Matrix4[] = [], combs: THREE.Color[] = [];
    for (const u of escalatorUnits().filter((q) => DEEP_FLIGHTS.includes(q.flight) === deep)) {
      const H = Math.abs(u.yFrom - u.yTo), run = breaks(H / S).run;
      // top end: +X (away from the steps) = unit -z; bottom end: +X = unit +z
      ends.push(unitMatrix(u).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
      ends.push(unitMatrix(u).multiply(new THREE.Matrix4().makeTranslation(0, -H, run)).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)));
      for (const end of ['upper', 'lower'] as const) combs.push(escalatorSign(u.dir, end) === 'go' ? COMB_GO : COMB_STOP);
    }
    const cullable: THREE.InstancedMesh[] = [], lights: THREE.InstancedMesh[] = [];
    for (const part of parts) {
      const isEmit = part.mat === 'metroEmit';
      const mat = isEmit ? (lib.get('metroEmit') as THREE.MeshStandardMaterial) : deep ? deepMaterial(lib, part.mat) : voidMaterial(lib, part.mat, { tag: 'newel', thrEnv: true });
      if (deep && !isEmit) deepMaterials.push(mat);
      const mesh = new THREE.InstancedMesh(part.geo, mat, ends.length);
      mesh.name = `${deep ? 'escNewelDeep' : 'escNewel'}:${part.mat}`;
      ends.forEach((m, i) => mesh.setMatrixAt(i, m));
      if (isEmit) combs.forEach((c, i) => mesh.setColorAt(i, c));
      (isEmit ? lights : cullable).push(mesh);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData.noShadow = true;
      mesh.renderOrder = mat.transparent ? 2 : 0;
      group.add(mesh);
      calls++; triangles += triCountOf(part.geo) * ends.length;
    }
    return { group, culler: new InstanceCuller(cullable, ends, { followers: lights }) };
  };
  const v = make(false), d = make(true);
  return { voidGroup: v.group, deepGroup: d.group, deepMaterials, cull: (camera) => { v.culler.update(camera); d.culler.update(camera); }, stats: { calls, triangles } };
}
