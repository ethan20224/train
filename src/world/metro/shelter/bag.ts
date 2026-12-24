import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { P2 } from '../../concourse/geo';

/** Procedural surface patterns of the shelter material (light.ts evaluates them; uv is in metres). */
export const PAT = { plain: 0, brick: 1, stone: 2, brushed: 3, paint: 4, tread: 5, lino: 6, cloth: 7, slab: 8, board: 9, gloss: 10, screed: 11, plank: 12, plankV: 13, tile: 14, chipped: 15, leaf: 16, wood: 17, leather: 18, wool: 19, zinc: 60, grit: 61, glaze: 62, clay: 63, rug: 64, gilt: 65, paper: 66, velvet: 67, lit: 68, pile: 69 } as const;
export interface Surf { readonly c: readonly [number, number, number]; readonly r: number; readonly m: number; readonly p?: number; /** emitted radiance as a multiple of the colour */ readonly e?: number }

/** Finishes. 1940s: enamel, bakelite, brass, riveted steel, brick. The refuge: board-formed concrete, chipped gloss paint, timber, wool. Linear colours. */
export const S = {
  brick: { c: [0.3, 0.135, 0.08], r: 0.9, m: 0, p: PAT.brick },
  brickDark: { c: [0.17, 0.088, 0.06], r: 0.92, m: 0, p: PAT.brick },
  tread: { c: [0.26, 0.225, 0.18], r: 0.78, m: 0, p: PAT.tread },
  oldIron: { c: [0.1, 0.088, 0.078], r: 0.5, m: 0.6, p: PAT.zinc },
  rust: { c: [0.17, 0.072, 0.034], r: 0.85, m: 0.25, p: PAT.grit },
  brass: { c: [0.72, 0.47, 0.18], r: 0.27, m: 1, p: PAT.brushed },
  bakelite: { c: [0.032, 0.014, 0.009], r: 0.2, m: 0, p: PAT.glaze },
  bakeliteBlack: { c: [0.011, 0.01, 0.01], r: 0.22, m: 0, p: PAT.glaze },
  enamelCream: { c: [0.66, 0.58, 0.42], r: 0.24, m: 0, p: PAT.paint },
  enamelGreen: { c: [0.085, 0.165, 0.115], r: 0.3, m: 0, p: PAT.paint },
  enamelRed: { c: [0.42, 0.035, 0.018], r: 0.25, m: 0, p: PAT.paint },
  greySteel: { c: [0.25, 0.26, 0.235], r: 0.4, m: 0.15, p: PAT.paint },
  lino: { c: [0.2, 0.075, 0.042], r: 0.26, m: 0, p: PAT.lino },
  leather: { c: [0.075, 0.03, 0.015], r: 0.48, m: 0, p: PAT.leather },
  paper: { c: [0.62, 0.55, 0.4], r: 0.85, m: 0, p: PAT.paper },
  stone: { c: [0.76, 0.66, 0.51], r: 0.58, m: 0, p: PAT.stone },
  slab: { c: [0.6, 0.52, 0.41], r: 0.32, m: 0, p: PAT.slab },
  ceiling: { c: [0.8, 0.74, 0.64], r: 0.85, m: 0, p: PAT.stone },
  satin: { c: [0.56, 0.55, 0.53], r: 0.34, m: 1, p: PAT.brushed },
  darkSteel: { c: [0.12, 0.12, 0.122], r: 0.4, m: 0.9, p: PAT.brushed },
  oak: { c: [0.46, 0.3, 0.16], r: 0.5, m: 0, p: PAT.wood },
  linen: { c: [0.72, 0.68, 0.58], r: 0.92, m: 0, p: PAT.cloth },
  blanket: { c: [0.16, 0.2, 0.17], r: 0.96, m: 0, p: PAT.wool },
  canvas: { c: [0.4, 0.31, 0.18], r: 0.94, m: 0, p: PAT.cloth },
  rubber: { c: [0.02, 0.02, 0.021], r: 0.75, m: 0, p: PAT.leather },
  water: { c: [0.36, 0.55, 0.6], r: 0.1, m: 0 },
  medRed: { c: [0.55, 0.03, 0.02], r: 0.4, m: 0 },
  led: { c: [1, 0.76, 0.5], r: 0.6, m: 0, e: 3.2 },
  bulb: { c: [1, 0.56, 0.22], r: 0.4, m: 0, e: 7 },
  concrete: { c: [0.285, 0.272, 0.25], r: 0.88, m: 0, p: PAT.board },
  concreteDark: { c: [0.2, 0.185, 0.165], r: 0.9, m: 0, p: PAT.board },
  screed: { c: [0.2, 0.182, 0.158], r: 0.62, m: 0, p: PAT.screed },
  glossGreen: { c: [0.105, 0.17, 0.125], r: 0.34, m: 0, p: PAT.gloss },
  glossCream: { c: [0.52, 0.44, 0.31], r: 0.4, m: 0, p: PAT.gloss },
  glossBlue: { c: [0.1, 0.165, 0.2], r: 0.36, m: 0, p: PAT.gloss },
  glossOchre: { c: [0.42, 0.25, 0.075], r: 0.38, m: 0, p: PAT.gloss },
  tile: { c: [0.58, 0.56, 0.49], r: 0.16, m: 0, p: PAT.tile },
  orange: { c: [0.56, 0.135, 0.022], r: 0.42, m: 0, p: PAT.chipped },
  olive: { c: [0.105, 0.115, 0.06], r: 0.5, m: 0, p: PAT.chipped },
  machine: { c: [0.12, 0.17, 0.15], r: 0.42, m: 0, p: PAT.chipped },
  greyPaint: { c: [0.21, 0.215, 0.2], r: 0.46, m: 0, p: PAT.chipped },
  galv: { c: [0.36, 0.365, 0.36], r: 0.46, m: 0.75, p: PAT.zinc },
  copper: { c: [0.72, 0.33, 0.18], r: 0.3, m: 1, p: PAT.brushed },
  timber: { c: [0.33, 0.195, 0.095], r: 0.62, m: 0, p: PAT.plank },
  timberV: { c: [0.33, 0.195, 0.095], r: 0.62, m: 0, p: PAT.plankV },
  pine: { c: [0.5, 0.33, 0.165], r: 0.66, m: 0, p: PAT.plank },
  pineV: { c: [0.5, 0.33, 0.165], r: 0.66, m: 0, p: PAT.plankV },
  walnut: { c: [0.13, 0.06, 0.03], r: 0.3, m: 0, p: PAT.plank },
  wool: { c: [0.4, 0.12, 0.06], r: 0.96, m: 0, p: PAT.wool },
  sacking: { c: [0.36, 0.27, 0.16], r: 0.96, m: 0, p: PAT.cloth },
  china: { c: [0.7, 0.67, 0.59], r: 0.2, m: 0, p: PAT.glaze },
  leaf: { c: [0.09, 0.2, 0.035], r: 0.5, m: 0, p: PAT.leaf },
  soil: { c: [0.04, 0.026, 0.017], r: 0.98, m: 0, p: PAT.grit },
  clay: { c: [0.42, 0.17, 0.085], r: 0.85, m: 0, p: PAT.clay },
} as const satisfies Record<string, Surf>;

export const tint = (s: Surf, k: number): Surf => ({ ...s, c: [s.c[0] * k, s.c[1] * k, s.c[2] * k] });
/** Timber for round or standing pieces: planks would ring a leg. The grain follows the piece. */
export const solid = (s: Surf): Surf => (s.p === PAT.plank || s.p === PAT.plankV || s.p === 20 || s.p === 21 ? { ...s, p: PAT.wood } : s);
export const T = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));

/** Axis a part is longest along. */
function along(g: THREE.BufferGeometry): number { g.computeBoundingBox(); const b = g.boundingBox!, d = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; return d[1]! > d[0]! * 1.02 && d[1]! >= d[2]! ? 1 : d[2]! > d[0]! * 1.02 ? 2 : 0; }
/** Marks the eased edges of a block (`aEdge`): that is where varnish rubs through and paint chips. */
function markEdges(g: THREE.BufferGeometry): THREE.BufferGeometry { const n = g.getAttribute('normal'), e = new Float32Array(n.count); for (let i = 0; i < n.count; i++) e[i] = Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))) < 0.995 ? 1 : 0; g.setAttribute('aEdge', new THREE.BufferAttribute(e, 1)); return g; }

/** Collects parts of one room into one mesh: position, normal, uv (metres), colour and (roughness, metalness, pattern, emission). The pattern carries 0.3 more on eased edges. */
export class Bag {
  private readonly parts: THREE.BufferGeometry[] = [];
  /** Swaps finishes on the way in: the Restored refuge builds some rooms from the same parts in its own materials (lodge/). */
  finish?: (s: Surf) => Surf;
  /** `uv`: 'box' projects metres from the part's own coordinates before `m`; 'keep' uses the geometry's uv, already in metres. */
  add(g: THREE.BufferGeometry, s: Surf, m?: THREE.Matrix4, uv: 'box' | 'keep' = 'box'): this {
    if (this.finish) s = this.finish(s);
    if (s.p === undefined && !s.e && uv === 'box') s = { ...s, p: s.m > 0.5 ? PAT.zinc : s.r < 0.36 ? PAT.glaze : s.r < 0.9 ? PAT.paint : PAT.wool }; // nothing is quite plain
    const geo = g.index ? g.toNonIndexed() : g.clone();
    for (const n of Object.keys(geo.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv' && n !== 'aEdge') geo.deleteAttribute(n);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), count = p.count;
    if (uv === 'box' || !geo.getAttribute('uv')) {
      const t = new Float32Array(count * 2), grain = s.p === PAT.wood || s.p === PAT.brushed || s.p === PAT.leather ? along(geo) : -1, off = grain < 0 ? 0 : ((this.parts.length * 0.6180339887) % 1) * 8;
      if (grain >= 0) for (let i = 0; i < count; i++) { // a part cut to size: u along its length, whichever way it stands
        const k = i - (i % 3), q = [p.getX(i), p.getY(i), p.getZ(i)], a = [Math.abs(n.getX(k)), Math.abs(n.getY(k)), Math.abs(n.getZ(k))], j = (grain + 1) % 3, l = (grain + 2) % 3;
        if (a[grain]! > a[j]! && a[grain]! > a[l]!) { t[i * 2] = q[j]! + off; t[i * 2 + 1] = q[l]!; } else { t[i * 2] = q[grain]! + off; t[i * 2 + 1] = (a[j]! > a[l]! ? q[l]! : q[j]! + 0.31) + off * 0.7; }
      } else for (let i = 0; i < count; i++) {
        const k = i - (i % 3), ax = Math.abs(n.getX(k)), ay = Math.abs(n.getY(k)), az = Math.abs(n.getZ(k));
        const [u, v] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
        t[i * 2] = u; t[i * 2 + 1] = v;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(t, 2));
    }
    const col = new Float32Array(count * 3), surf = new Float32Array(count * 4), edge = geo.getAttribute('aEdge') as THREE.BufferAttribute | undefined;
    for (let i = 0; i < count; i++) { col.set(s.c, i * 3); surf.set([s.r, s.m, (s.p ?? 0) + (edge && s.p && edge.getX(i) > 0.5 ? 0.3 : 0), s.e ?? 0], i * 4); }
    if (edge) geo.deleteAttribute('aEdge');
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4));
    if (m) geo.applyMatrix4(m);
    this.parts.push(geo);
    return this;
  }
  get size(): number { return this.parts.length; }
  /** Rewrites the uv of everything collected so far. */
  eachUv(f: (u: number, v: number) => readonly [number, number]): void { for (const g of this.parts) { const t = g.getAttribute('uv'); for (let i = 0; i < t.count; i++) t.setXY(i, ...f(t.getX(i), t.getY(i))); } }
  /** Put back what `geometry` gave. */
  take(g: THREE.BufferGeometry): void { this.parts.push(g); }
  /** `n` placed copies of `g` (matrices and colours as for an InstancedMesh) written straight into this mesh: fewer draws for small groups. */
  bake(g: THREE.BufferGeometry, mats: ArrayLike<number>, cols: ArrayLike<number>): void {
    for (let i = 0, m = new THREE.Matrix4(); i < mats.length / 16; i++) {
      const c = g.clone(), col = c.getAttribute('color'); c.applyMatrix4(m.fromArray(mats as number[], i * 16));
      for (let j = 0; j < col.count; j++) col.setXYZ(j, col.getX(j) * cols[i * 3]!, col.getY(j) * cols[i * 3 + 1]!, col.getZ(j) * cols[i * 3 + 2]!);
      this.parts.push(c);
    }
  }
  geometry(): THREE.BufferGeometry {
    const out = mergeGeometries(this.parts, false);
    if (!out) throw new Error('shelter: empty or unmergeable part list');
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    return out;
  }
}

// --- parts ------------------------------------------------------------------------------------------------------------------
/** Block with eased edges, from corner to corner. */
export function block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.012): THREE.BufferGeometry {
  const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
  return markEdges(new RoundedBoxGeometry(w, h, d, r > 0.03 ? 3 : 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01))).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}
/** Block with a narrow bevel on every edge that takes the normals of the faces beside it, so light rolls over it as over a rounded one: a third of the triangles of `block`. */
export function cut(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.006): THREE.BufferGeometry {
  const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)], c = Math.min(r, ...lo.map((v, i) => (hi[i]! - v) / 2.01)), out: number[] = [], nor: number[] = [], edge: number[] = [];
  /** Corner `s` (three signs) as it lies on the face of `axis`. */
  const at = (s: readonly number[], axis: number): number[] => [0, 1, 2].map((i) => (s[i]! > 0 ? hi[i]! - (i === axis ? 0 : c) : lo[i]! + (i === axis ? 0 : c)));
  const quad = (a: number[], b: number[], d: number[], e: number[], n: readonly number[], ns: readonly (readonly number[])[] = [n, n, n, n], on = 0): void => {
    const u = b.map((v, i) => v - a[i]!), w = d.map((v, i) => v - a[i]!), f = (u[1]! * w[2]! - u[2]! * w[1]!) * n[0]! + (u[2]! * w[0]! - u[0]! * w[2]!) * n[1]! + (u[0]! * w[1]! - u[1]! * w[0]!) * n[2]!;
    const P = [a, b, d, e]; for (const i of f > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { out.push(...P[i]!); nor.push(...ns[i]!); edge.push(on); }
  };
  for (let k = 0; k < 3; k++) {
    const i = (k + 1) % 3, j = (k + 2) % 3;
    const sg = (a: number, b: number, d: number): number[] => { const v = [0, 0, 0]; v[k] = a; v[i] = b; v[j] = d; return v; };
    for (const s of [-1, 1]) quad(at(sg(s, -1, -1), k), at(sg(s, 1, -1), k), at(sg(s, 1, 1), k), at(sg(s, -1, 1), k), sg(s, 0, 0));
    for (const a of [-1, 1]) for (const b of [-1, 1]) quad(at(sg(-1, a, b), i), at(sg(1, a, b), i), at(sg(1, a, b), j), at(sg(-1, a, b), j), sg(0, a, b), [sg(0, a, 0), sg(0, a, 0), sg(0, 0, b), sg(0, 0, b)], 1); // edges along k
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-1, 1]) { const s = [a, b, d]; for (const i of a * b * d > 0 ? [0, 1, 2] : [0, 2, 1]) { out.push(...at(s, i)); nor.push(...s.map((v, q) => (q === i ? v : 0))); edge.push(1); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  return g;
}
/** Cylinder between two points. */
export function rod(a: readonly [number, number, number], b: readonly [number, number, number], r: number, seg = 12, r1 = r): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
  return new THREE.CylinderGeometry(r1, r, len, seg).applyMatrix4(new THREE.Matrix4().compose(A.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
}
/** Bent pipe through points with rounded corners. */
export function pipe(pts: ReadonlyArray<readonly [number, number, number]>, r: number, bend = 0.12, seg = 10): THREE.BufferGeometry {
  const path = new THREE.CurvePath<THREE.Vector3>(), P = pts.map((q) => new THREE.Vector3(...q));
  let from = P[0]!;
  let n = 0;
  for (let i = 1; i + 1 < P.length; i++) {
    const p = P[i]!, u = P[i - 1]!.clone().sub(p), v = P[i + 1]!.clone().sub(p), k = Math.min(bend, u.length() * 0.49, v.length() * 0.49);
    const s = p.clone().addScaledVector(u.normalize(), k), e = p.clone().addScaledVector(v.normalize(), k);
    path.add(new THREE.LineCurve3(from, s)); path.add(new THREE.QuadraticBezierCurve3(s, p, e));
    from = e; n += 6;
  }
  path.add(new THREE.LineCurve3(from, P[P.length - 1]!));
  return new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, Math.max(4, n * 3 + Math.ceil(path.getLength() * 3)), r, seg, false);
}
/** Turned part about y, profile (radius, y) from bottom to top. */
export const turn = (pts: readonly P2[], seg = 24): THREE.BufferGeometry => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg);
/** Extruded outline (x, y) with eased edges, depth along +z from 0. */
export function plate(pts: readonly P2[], depth: number, bevel = 0.004, holes: ReadonlyArray<readonly P2[]> = []): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 20 }).translate(0, 0, bevel);
}
export const circle = (cx: number, cy: number, r: number, n = 28): P2[] => Array.from({ length: n }, (_, i): P2 => [cx + r * Math.cos((i / n) * Math.PI * 2), cy + r * Math.sin((i / n) * Math.PI * 2)]);
/** Rivet head on the xy plane, facing +z. */
export const rivet = (r = 0.013): THREE.BufferGeometry => turn([[r, 0], [r * 0.9, r * 0.42], [r * 0.5, r * 0.72], [0, r * 0.8]], 8).rotateX(Math.PI / 2);
export const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Flat quad with uv in metres (u along a to b, v along a to d). */
export function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0 = 0, v0 = 0): THREE.BufferGeometry {
  const w = a.distanceTo(b), h = a.distanceTo(d), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((p) => [p.x, p.y, p.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u0 + w, v0, u0 + w, v0 + h, u0, v0, u0 + w, v0 + h, u0, v0 + h], 2));
  g.computeVertexNormals();
  return g;
}
