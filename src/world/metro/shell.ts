import * as THREE from 'three';
import { farmed } from '../../core/farm';
import type { MaterialLibrary } from '../../core/types';
import { CAVERN, CAVERN_SHELL, DISC, MAP_WALL, OCULUS, SHELL, VESPER } from '../../layoutMetro';
import { LEAVES, LEDGES, OPENINGS, ROWS, STATIONS, WALLS, cutOutline, greenAt, greenOnWall, insetAt, rowsOf, shellPoint, skinInset, type LeafRect, type Ledge, type Opening, type P2 } from '../../metro/cavernShell';
import { GeoBag, v3 } from '../concourse/geo';
import { brokenSlabs } from './cavern/banyan';
import { createShellMaterial } from './cavern/shellMaterial';
import type { MetroMaterials } from './materials';

/**
 * The Living Cavern shell and base floor. The form is the loft in src/metro/cavernShell.ts; here it becomes one mesh with one material: skin,
 * soft lips of the eight tunnel mouths and of the live map, the halo ring and the pool rim of the rain vortex. The shelter's hidden door,
 * lockers and visor are cut out of the same skin (`hidden`), with a hairline.
 *
 * Budget: 3 draw calls (shell, floor stone, dark liners).
 */

const FLOOR = {
  /** Base floor apron under the foot of the shell, so no corner ever leaks light. */
  apronOut: SHELL.plinthRecess + 0.05,
  discPitR: DISC.wellR + 0.3,
} as const;

/** Thickness of the stone you see when a hidden leaf moves. The hairline round it is drawn by the material (it thins out with distance). */
const STONE = 0.05;
/** Real size of one texture repeat. */
const TILE = 6;

export interface CavernShellBuild {
  group: THREE.Group;
  /** Custom deep materials owned by the shell (to register alongside kit.deepList in metro.userData.deepMaterials). */
  deepMaterials: THREE.Material[];
  /** The shell's own skin where the shelter hides behind it, one leaf each (world space, drawn by world/metro/shelter/hiddenWall.ts). */
  hidden: HiddenLeaf[];
  limestone: THREE.MeshStandardMaterial;
  /** Per displayed frame (real time, seconds): light bands and water-light. */
  update(realTimeSec: number): void;
}

/** A piece of the shell that can move: shut, it is exactly the wall. `out` = unit normal into the rock. */
export interface HiddenLeaf { id: string; geometry: THREE.BufferGeometry; x0: number; x1: number; y0: number; y1: number; z: number; out: 1 | -1 }

/** position, normal, uv, colour, own light, washed light, growth, and the clip coordinates (a, y) while meshing. */
export interface Vert { p: THREE.Vector3; n: THREE.Vector3; u: number; v: number; c: readonly [number, number, number]; core: number; wash: number; a: number; y: number; g?: number }

export class Skin {
  private readonly pos: number[] = []; private readonly nor: number[] = []; private readonly uv: number[] = []; private readonly col: number[] = []; private readonly glow: number[] = []; private readonly green: number[] = [];
  private readonly idx: number[] = [];
  private readonly ids = new Map<Vert, number>();
  id(q: Vert): number {
    let i = this.ids.get(q);
    if (i === undefined) {
      this.ids.set(q, (i = this.pos.length / 3));
      this.pos.push(q.p.x, q.p.y, q.p.z); this.nor.push(q.n.x, q.n.y, q.n.z); this.uv.push(q.u / TILE, q.v / TILE); this.col.push(...q.c); this.glow.push(q.core, q.wash); this.green.push(q.g ?? 0.3);
    }
    return i;
  }
  tri(a: Vert, b: Vert, c: Vert): void { this.idx.push(this.id(a), this.id(b), this.id(c)); }
  /** Grid of vertices, `flip` reverses the winding. */
  sheet(grid: readonly (readonly Vert[])[], flip = false): void {
    for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j + 1 < grid[i]!.length; j++) {
      const a = grid[i]![j]!, b = grid[i + 1]![j]!, c = grid[i + 1]![j + 1]!, d = grid[i]![j + 1]!;
      if (flip) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); }
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [n, d, k] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.col, 3], ['aGlow', this.glow, 2], ['aGreen', this.green, 1]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(d, k));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Smooth normals of a grid of points, facing (d/di) x (d/dj). `ringI`: the first and last station are the same place. */
function gridNormals(pts: readonly (readonly THREE.Vector3[])[], ringI: boolean): THREE.Vector3[][] {
  const n = pts.length, du = new THREE.Vector3(), dv = new THREE.Vector3(), e = new THREE.Vector3();
  return pts.map((col, i) => col.map((_, j) => {
    const a = i > 0 ? i - 1 : ringI ? n - 2 : 0, b = i < n - 1 ? i + 1 : ringI ? 1 : n - 1;
    du.subVectors(pts[b]![j]!, pts[a]![j]!);
    dv.set(0, 0, 0);
    // unit steps, so a long skin does not flatten the small fold beside it
    if (j > 0 && e.subVectors(col[j]!, col[j - 1]!).lengthSq() > 1e-8) dv.addScaledVector(e.normalize(), 1);
    if (j < col.length - 1 && e.subVectors(col[j + 1]!, col[j]!).lengthSq() > 1e-8) dv.addScaledVector(e.normalize(), 1);
    const nn = new THREE.Vector3().crossVectors(du, dv);
    // a zero normal would turn into NaN on the GPU and spread through the captured light of the whole station
    if (nn.lengthSq() < 1e-12) nn.set(0, 1, 0);
    return nn.normalize();
  }));
}

const mix = (a: Vert, b: Vert, t: number): Vert => {
  const f = (p: number, q: number): number => p + (q - p) * t;
  return { p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize(), u: f(a.u, b.u), v: f(a.v, b.v), c: [f(a.c[0], b.c[0]), f(a.c[1], b.c[1]), f(a.c[2], b.c[2])], core: f(a.core, b.core), wash: f(a.wash, b.wash), g: f(a.g ?? 0.3, b.g ?? 0.3), a: f(a.a, b.a), y: f(a.y, b.y) };
};
/** Counter-clockwise convex outline in (a, y). */
const ccw = (o: readonly P2[]): P2[] => { let s = 0; o.forEach((p, i) => { const q = o[(i + 1) % o.length]!; s += p[0] * q[1] - q[0] * p[1]; }); return s < 0 ? [...o].reverse() : [...o]; };

/** Parts of polygon `poly` outside the convex outline `hole`. */
function outside(poly: Vert[], hole: readonly P2[]): Vert[][] {
  const out: Vert[][] = [];
  let rest = poly;
  for (let k = 0; k < hole.length && rest.length > 2; k++) {
    const p = hole[k]!, q = hole[(k + 1) % hole.length]!, ex = q[0] - p[0], ey = q[1] - p[1];
    if (Math.hypot(ex, ey) < 1e-6) continue;
    const side = (v: Vert): number => ex * (v.y - p[1]) - ey * (v.a - p[0]); // >= 0 inside
    const inn: Vert[] = [], off: Vert[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i]!, b = rest[(i + 1) % rest.length]!, da = side(a), db = side(b);
      if (da >= 0) inn.push(a);
      if (da <= 0) off.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const m = mix(a, b, da / (da - db)); inn.push(m); off.push(m); }
    }
    if (off.length > 2) out.push(off);
    rest = inn;
  }
  return out;
}

const WHITE = [1, 1, 1] as const;
/** Daylight thins out on its way down, and a little more at the foot of the wall. */
const depthTone = (y: number): number => (0.68 + 0.32 * THREE.MathUtils.smoothstep(y, -71, -42)) * (0.7 + 0.3 * THREE.MathUtils.smoothstep(y, CAVERN.baseFloorY, CAVERN.baseFloorY + 2.6));
const SOIL = [0.1, 0.085, 0.05] as const;
const wallPoint = (wall: number, a: number, y: number, i: number): THREE.Vector3 => { const w = WALLS[wall]!; return v3(w.a[0] + w.t[0] * a + w.n[0] * i, y, w.a[1] + w.t[1] * a + w.n[1] * i); };
const leafOutline = (l: LeafRect): P2[] => [[l.a0, l.y0], [l.a1, l.y0], [l.a1, l.y1], [l.a0, l.y1]];

/** The loft, with the holes of the openings and hidden leaves cut out. */
function skinOf(skin: Skin): void {
  const n = STATIONS.length, pts: THREE.Vector3[][] = [], as: number[][] = [], len = [0];
  for (let i = 0; i <= n; i++) {
    const k = i % n, col: THREE.Vector3[] = [], a: number[] = [];
    for (let j = 0; j < ROWS; j++) { const q = shellPoint(k, j); col.push(v3(q.x, q.y, q.z)); a.push(q.a); }
    pts.push(col); as.push(a);
    if (i > 0) len.push(len[i - 1]! + pts[i]![10]!.distanceTo(pts[i - 1]![10]!));
  }
  const nor = gridNormals(pts, true);
  const grid = pts.map((col, i) => {
    const rows = rowsOf(i % n);
    return col.map((p, j): Vert => {
      const r = rows[j]!, foot = depthTone(p.y);
      const c = [0, 1, 2].map((q) => foot * (1 - r.soil) + SOIL[q]! * r.soil) as [number, number, number];
      return { p, n: nor[i]![j]!, u: len[i]!, v: r.t, c, core: r.core, wash: r.wash, g: greenAt(i % n, p.y), a: as[i]![j]!, y: p.y };
    });
  });
  const holes = new Map<number, P2[][]>();
  const add = (wall: number, o: P2[]): void => { holes.set(wall, [...(holes.get(wall) ?? []), ccw(o)]); };
  for (const o of OPENINGS) add(o.wall, cutOutline(o));
  for (const l of LEAVES) add(l.wall, leafOutline(l));
  const box = (o: readonly P2[]): [number, number, number, number] => [Math.min(...o.map((p) => p[0])), Math.max(...o.map((p) => p[0])), Math.min(...o.map((p) => p[1])), Math.max(...o.map((p) => p[1]))];
  const boxed = new Map([...holes].map(([w, hs]) => [w, hs.map((h) => ({ h, b: box(h) }))]));
  for (let i = 0; i < n; i++) {
    const wall = STATIONS[i]!.wall >= 0 && STATIONS[i]!.wall === STATIONS[(i + 1) % n]!.wall ? STATIONS[i]!.wall : -1, hs = boxed.get(wall) ?? [];
    for (let j = 0; j + 1 < ROWS; j++) {
      const a = grid[i]![j]!, b = grid[i + 1]![j]!, c = grid[i + 1]![j + 1]!, d = grid[i]![j + 1]!;
      const a0 = Math.min(a.a, b.a, c.a, d.a), a1 = Math.max(a.a, b.a, c.a, d.a), y0 = Math.min(a.y, b.y, c.y, d.y), y1 = Math.max(a.y, b.y, c.y, d.y);
      const near = hs.filter(({ b: q }) => a1 > q[0] && a0 < q[1] && y1 > q[2] && y0 < q[3]);
      for (const t of [[a, b, c], [a, c, d]]) {
        let polys: Vert[][] = [t];
        for (const { h } of near) polys = polys.flatMap((p) => outside(p, h));
        for (const p of polys) for (let k = 1; k + 1 < p.length; k++) skin.tri(p[0]!, p[k]!, p[k + 1]!);
      }
    }
  }
}

/** A crescent planter: a belly that swells out of the riser, a rounded lip, and the bed inside it. */
function ledgeOf(skin: Skin, l: Ledge): void {
  const pts: THREE.Vector3[][] = [], BELLY = 7;
  const glow = [...Array.from({ length: BELLY + 1 }, () => 0), 0, 0, 0, 0, 0.3, 0.8], soil = [...Array.from({ length: BELLY + 4 }, () => 0), 0.6, 1, 0.6];
  for (let i = l.from; i <= l.to; i++) {
    const d = l.out(i), at = (inset: number, y: number): THREE.Vector3 => { const b = STATIONS[i]!.at(y); return v3(b.x + b.nx * inset, y, b.z + b.nz * inset); }, tall = 0.55 + 0.75 * d, B = skinInset(i, l.y), col: THREE.Vector3[] = [];
    for (let j = 0; j <= BELLY; j++) { const th = (j / BELLY) * (Math.PI / 2), y = l.y - 0.26 - tall * Math.cos(th); col.push(at(Math.max(skinInset(i, y) - 0.06, B - 0.06 + (d + 0.06) * Math.sin(th) ** 1.25), y)); }
    const lip = Math.min(0.24, d * 0.6);
    col.push(at(B + d, l.y - 0.09), at(B + d - lip * 0.45, l.y), at(B + d - lip * 0.95, l.y - 0.08), at(B + d - lip, l.y - 0.34), at(B + Math.min(0.08, d), l.y - 0.24), at(B - 0.03, l.y - 0.1));
    pts.push(col);
  }
  const nor = gridNormals(pts, false);
  let u = 0;
  skin.sheet(pts.map((col, i) => {
    if (i > 0) u += col[BELLY]!.distanceTo(pts[i - 1]![BELLY]!);
    return col.map((p, j): Vert => { const f = depthTone(p.y) * (j < BELLY ? 0.86 + (0.14 * j) / BELLY : 1), e = soil[j]!; return { p, n: nor[i]![j]!, u, v: j * 0.2, c: [f * (1 - e) + SOIL[0] * e, f * (1 - e) + SOIL[1] * e, f * (1 - e) + SOIL[2] * e], core: glow[j]!, wash: 0.25, g: 0.85, a: 0, y: 0 }; });
  }));
}

/** Soft lip of an opening: out of the reveal, over a quarter ellipse, onto the skin. */
function lipOf(skin: Skin, o: Opening): void {
  const mouth = o.kind === 'mouth', depth = mouth ? [0.27, 0.18, 0.08, 0.0] : [0.1, 0.05, 0.0], ARC = 9;
  const ring = o.closed ? [...o.rim.keys(), 0] : [...o.rim.keys()];
  const pts = ring.map((k) => {
    const [a, y] = o.rim[k]!, [ma, my] = o.out[k]!, end = insetAt(o.wall, a + ma * o.lip, y + my * o.lip), base = mouth ? 0 : 0.02;
    // a finger's width inside the bore's own lining, so the two never share a surface
    const col = depth.map((d) => wallPoint(o.wall, a - (d > 0 && mouth ? ma * 0.014 : 0), y - (d > 0 && mouth ? my * 0.014 : 0), -d + base));
    for (let j = 1; j <= ARC; j++) { const th = (j / ARC) * (Math.PI / 2), s = o.lip * (1 - Math.cos(th)); col.push(wallPoint(o.wall, a + ma * s, y + my * s, base + (end - base) * Math.sin(th))); }
    // tuck under the skin, which is cut along straight chords
    const s = o.lip + 0.1;
    col.push(wallPoint(o.wall, a + ma * s, y + my * s, insetAt(o.wall, a + ma * s, y + my * s) - 0.03));
    return col;
  });
  const nor = gridNormals(pts, o.closed), flip = nor[0]![depth.length + 4]!.dot(v3(WALLS[o.wall]!.n[0], 0, WALLS[o.wall]!.n[1])) < 0;
  let u = 0;
  const grid = pts.map((col, i) => {
    if (i > 0) u += col[0]!.distanceTo(pts[i - 1]![0]!);
    return col.map((p, j): Vert => {
      const inner = j < depth.length - 1, glow = mouth ? [0.0, 0.62, 0.3, 0][j] ?? 0 : 0;
      return { p, n: nor[i]![j]!.clone().multiplyScalar(flip ? -1 : 1), u, v: j * 0.12, c: inner && !mouth ? [0.35, 0.35, 0.35] : (() => { const f = depthTone(p.y); return [f, f, f] as const; })(), core: glow, wash: mouth ? Math.max(0, 0.55 - 0.05 * j) : 0.25, a: 0, y: 0 };
    });
  });
  skin.sheet(grid, flip);
  if (o.closed) return;
  // flat soffit under each jamb (seen from the garden below the bridge)
  for (const i of [0, grid.length - 1]) {
    const col = pts[i]!, [a, y] = o.rim[i]!, ma = o.out[i]![0], down = v3(0, -1, 0), e = insetAt(o.wall, a + ma * o.lip, y);
    const lo = [0.31, 0].map((d) => wallPoint(o.wall, a + ma * o.lip, y, -d)), mk = (p: THREE.Vector3): Vert => ({ p, n: down, u: p.x + p.z, v: 0, c: WHITE, core: 0, wash: 0.1, a: 0, y: 0 });
    const poly = [...col.slice(0, -1), wallPoint(o.wall, a + ma * o.lip, y, e), lo[1]!, lo[0]!].map(mk);
    for (let k = 1; k + 1 < poly.length; k++) { skin.tri(poly[0]!, poly[k]!, poly[k + 1]!); skin.tri(poly[0]!, poly[k + 1]!, poly[k]!); }
  }
}

/** Thickness of the stone round a hidden leaf, seen while it is open. */
function jambOf(skin: Skin, l: LeafRect): void {
  const o = leafOutline(l), c = v3((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2, l.z);
  for (let k = 0; k < 4; k++) {
    const p = o[k]!, q = o[(k + 1) % 4]!, v = [wallPoint(l.wall, p[0], p[1], 0), wallPoint(l.wall, q[0], q[1], 0), wallPoint(l.wall, q[0], q[1], -0.085), wallPoint(l.wall, p[0], p[1], -0.085)];
    const n = v3(c.x - (v[0]!.x + v[1]!.x) / 2, c.y - (v[0]!.y + v[1]!.y) / 2, 0).normalize();
    n.set(Math.abs(n.x) * (l.x1 - l.x0) > Math.abs(n.y) * (l.x1 - l.x0) && Math.abs(p[0] - q[0]) < 1e-6 ? Math.sign(n.x) : 0, Math.abs(p[1] - q[1]) < 1e-6 ? Math.sign(n.y) : 0, 0);
    const mk = (pt: THREE.Vector3): Vert => ({ p: pt, n, u: pt.x, v: pt.y, c: [0.62, 0.6, 0.56], core: 0, wash: 0, a: 0, y: 0 });
    const w = v.map(mk), face = new THREE.Vector3().crossVectors(v[1]!.clone().sub(v[0]!), v[2]!.clone().sub(v[0]!));
    if (face.dot(n) > 0) { skin.tri(w[0]!, w[1]!, w[2]!); skin.tri(w[0]!, w[2]!, w[3]!); } else { skin.tri(w[0]!, w[2]!, w[1]!); skin.tri(w[0]!, w[3]!, w[2]!); }
  }
}

/** The moving piece: its face is the skin itself, with 50 mm of stone behind the hairline. */
function leafOf(l: LeafRect): HiddenLeaf {
  const s = new Skin(), n = v3(0, 0, -l.out), on = STATIONS.map((q, i) => ({ q, i })).filter(({ q }) => q.wall === l.wall);
  // the light washing over the leaf is the neighbouring skin's own, so shut it has no edge
  const washOf = (i: number, y: number): number => { const r = rowsOf(i); for (let k = 0; k + 1 < r.length; k++) { const p = r[k]!, q = r[k + 1]!; if (p.y <= y && q.y > y) return p.wash + ((q.wash - p.wash) * (y - p.y)) / (q.y - p.y); } return 0; };
  const washAt = (a: number, y: number): number => { let k = 0; while (k < on.length - 2 && on[k + 1]!.q.at(y).a < a) k++; const p = on[k]!, q = on[k + 1]!, a0 = p.q.at(y).a, a1 = q.q.at(y).a, t = (a - a0) / (a1 - a0); return washOf(p.i, y) * (1 - t) + washOf(q.i, y) * t; };
  const NX = Math.max(1, Math.round((l.a1 - l.a0) / 1.0)), NY = 6, face: Vert[][] = [];
  for (let u = 0; u <= NX; u++) face.push(Array.from({ length: NY + 1 }, (_, v): Vert => {
    const a = l.a0 + ((l.a1 - l.a0) * u) / NX, y = l.y0 + ((l.y1 - l.y0) * v) / NY, f = depthTone(y);
    return { p: wallPoint(l.wall, a, y, 0), n, u: a, v: y - CAVERN.baseFloorY, c: [f, f, f], core: 0, wash: washAt(a, y), g: greenOnWall(l.wall, a, y), a: 0, y: 0 };
  }));
  s.sheet(face);
  const o: P2[] = [[l.a0, l.y0], [l.a1, l.y0], [l.a1, l.y1], [l.a0, l.y1]], w = WALLS[l.wall]!;
  o.forEach((p, k) => {
    const q = o[(k + 1) % 4]!, dir = [[0, -1], [1, 0], [0, 1], [-1, 0]][k]!, nn = v3(w.t[0] * dir[0]!, dir[1]!, 0);
    const mk = (r: P2, d: number): Vert => ({ p: wallPoint(l.wall, r[0], r[1], -d), n: nn, u: r[0], v: r[1], c: [0.62, 0.6, 0.56], core: 0, wash: 0, a: 0, y: 0 });
    const v = [mk(p, 0), mk(q, 0), mk(q, STONE), mk(p, STONE)];
    s.tri(v[0]!, v[2]!, v[1]!); s.tri(v[0]!, v[3]!, v[2]!);
  });
  return { id: l.id, geometry: s.build(), x0: l.x0, x1: l.x1, y0: l.y0, y1: l.y1, z: l.z, out: l.out };
}

/** A turned part about the vortex axis: profile points [radius, height, own light, wash], bottom outside to top to inside. */
function turned(skin: Skin, prof: ReadonlyArray<readonly [number, number, number, number]>, segs: number): void {
  const V = CAVERN_SHELL.vortex;
  const pts = Array.from({ length: segs + 1 }, (_, i) => { const a = -(i / segs) * Math.PI * 2; return prof.map(([r, y]) => v3(V.x + r * Math.cos(a), y, V.z + r * Math.sin(a))); });
  const nor = gridNormals(pts, true);
  skin.sheet(pts.map((col, i) => col.map((p, j): Vert => ({ p, n: nor[i]![j]!, u: (i / segs) * prof[j]![0] * 6, v: j * 0.2, c: WHITE, core: prof[j]![2], wash: prof[j]![3], g: 0.62, a: 0, y: 0 }))));
}

interface ShellShapes { skin: THREE.BufferGeometry; leaves: HiddenLeaf[] }
/** The skin with everything that is part of it, and the hidden leaves cut from it. */
export function shellShapes(): ShellShapes {
  const yBase = CAVERN.baseFloorY;
  const skin = new Skin();
  skinOf(skin);
  for (const o of OPENINGS) lipOf(skin, o);
  for (const l of LEDGES) ledgeOf(skin, l);
  for (const l of LEAVES) jambOf(skin, l);
  brokenSlabs(skin);

  // ---- rain vortex: the pool's rim, its lit waterline, and the halo ring at the sky's edge that lets the water go
  const V = CAVERN_SHELL.vortex, W = V.waterY, R = V.poolR, rim = R + V.rimW;
  turned(skin, [[rim - 0.1, yBase - 0.1, 0, 0], [rim, yBase + 0.4, 0, 0.1], [rim, W - 0.12, 0, 0.2], [rim - 0.03, W + 0.1, 0, 0.4], [rim - 0.13, W + 0.21, 0, 0.5], [R + 0.16, W + 0.21, 0.05, 0.6], [R + 0.05, W + 0.14, 0.1, 0.8], [R, W + 0.05, 0.4, 1], [R, W - 0.12, 0.6, 1]], 96);
  const ring: Array<readonly [number, number, number, number]> = [];
  for (let k = 0; k <= 18; k++) {
    const th = (k / 18) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th); // from the outside, over the top, round to the outside again
    ring.push([V.rTop + 0.5 + 0.46 * c, V.ringY + 0.42 * s, 0.42 * THREE.MathUtils.smoothstep(-s - 0.35 * c, 0.55, 1.05), 0.3 - 0.2 * s]);
  }
  turned(skin, ring, 80);

  return { skin: skin.build(), leaves: LEAVES.map(leafOf) };
}

export function buildCavernShell(lib: MaterialLibrary, kit: MetroMaterials): CavernShellBuild {
  const group = new THREE.Group();
  group.name = 'metroCavernShell';
  const yBase = CAVERN.baseFloorY;
  const shapes = farmed('cavern/shell', shellShapes);
  const stoneBag = new GeoBag(lib, 'metroStoneDark');
  const linerBag = new GeoBag(lib, 'darkMarble', 2.0);
  // dark backing behind the live map
  {
    const z = MAP_WALL.z - 0.18;
    linerBag.add(quadGeo(v3(MAP_WALL.xMin, MAP_WALL.yMin, z), v3(MAP_WALL.xMax, MAP_WALL.yMin, z), v3(MAP_WALL.xMax, MAP_WALL.yMax, z), v3(MAP_WALL.xMin, MAP_WALL.yMax, z), v3(0, 0, 1)));
  }

  // ---- Base floor field (y = -72.5): dark stone slabs (the joints are in the stone) ----
  // Partitioned into 6 strictly disjoint rectangles outside VESPER.floor [-58,58] x [64,84] so Glass Floor, F6 & lifts stay clear.
  {
    const ap = FLOOR.apronOut;
    const fl = VESPER.floor;
    const tr = CAVERN.transept;
    const nv = CAVERN.nave;
    const rects: ReadonlyArray<readonly [number, number, number, number]> = [
      [nv.xMin - ap, nv.xMax + ap, nv.zMin - ap, tr.zMin - ap], // South nave
      [nv.xMin - ap, nv.xMax + ap, tr.zMax + ap, nv.zMax + ap], // North nave
      [tr.xMin - ap, tr.xMax + ap, tr.zMin - ap, fl.zMin],      // South transept (incl. under south Vesper track)
      [tr.xMin - ap, tr.xMax + ap, fl.zMax, tr.zMax + ap],      // North transept (incl. under north Vesper track)
      [tr.xMin - ap, fl.xMin, fl.zMin, fl.zMax],                // West 2 m water-trough strip
      [fl.xMax, tr.xMax + ap, fl.zMin, fl.zMax],                // East 2 m onyx-reveal strip
    ];
    const cx = OCULUS.cx, cz = OCULUS.cz;
    const up = v3(0, 1, 0);
    for (const [x0, x1, z0, z1] of rects) stoneBag.add(quadGeo(v3(x0, yBase, z0), v3(x0, yBase, z1), v3(x1, yBase, z1), v3(x1, yBase, z0), up));

    // Finished stone pit floor directly beneath the Sinking Floor disc well at (0, 74).
    const pitN = 48;
    const pitR = FLOOR.discPitR;
    const pitTopY = VESPER.topY - VESPER.slabThickness;
    const pit = new THREE.CircleGeometry(pitR, pitN);
    pit.rotateX(-Math.PI / 2);
    pit.translate(cx, yBase, cz);
    stoneBag.add(pit);
    // Inward-facing dark cylindrical pit liner from base floor (-72.5) up to the Crossing slab underside (-71.5).
    for (let i = 0; i < pitN; i++) {
      const a0 = (i / pitN) * Math.PI * 2, a1 = ((i + 1) / pitN) * Math.PI * 2, am = (a0 + a1) / 2;
      const x0 = cx + pitR * Math.cos(a0), z0 = cz + pitR * Math.sin(a0);
      const x1 = cx + pitR * Math.cos(a1), z1 = cz + pitR * Math.sin(a1);
      linerBag.add(quadGeo(v3(x0, yBase, z0), v3(x1, yBase, z1), v3(x1, pitTopY, z1), v3(x0, pitTopY, z0), v3(-Math.cos(am), 0, -Math.sin(am))));
    }
  }

  const shell = createShellMaterial(lib, kit);
  const linerMat = new THREE.MeshStandardMaterial({ name: 'metroDeepPortalLiner', color: 0x08090b, roughness: 0.92, metalness: 0 });

  const addMesh = (geo: THREE.BufferGeometry | null, mat: THREE.Material, name: string, noShadow = false): void => {
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    if (noShadow) m.userData.noShadow = true;
    group.add(m);
  };
  addMesh(shapes.skin, shell.material, 'cavernShell');
  group.children[group.children.length - 1]!.renderOrder = 1; // after the plants that cover most of it: what they hide is never shaded
  addMesh(stoneBag.merge(), kit.deepStone.dark, 'cavernBaseFloor');
  addMesh(linerBag.merge(), linerMat, 'cavernPortalLiners', true);

  return { group, deepMaterials: [shell.material, linerMat], hidden: shapes.leaves, limestone: shell.material, update: shell.update };
}

/** Plain quad helper for GeoBag (position only; GeoBag computes normals and world UVs). */
function quadGeo(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ref: THREE.Vector3): THREE.BufferGeometry {
  const n = b.clone().sub(a).cross(c.clone().sub(a)), pts = n.dot(ref) >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.computeVertexNormals();
  return g;
}
