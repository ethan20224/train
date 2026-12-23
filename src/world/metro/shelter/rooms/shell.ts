import * as THREE from 'three';
import { sweep, v3, type P2 } from '../../../concourse/geo';
import { TOWER } from '../../../../layoutMetro';
import { S, T, cut, face, tint, type Surf } from '../bag';
import { DOORS, ROOMS, type Door, type RoomId } from '../plan';
import { F, type Kit } from './kit';

/** Walls, floor, ceiling and doorways of a room cast in board-marked concrete. */
export interface Finish {
  wall?: Surf;
  /** Lower wall: height and finish; painted edge line of its own colour above it. */
  dado?: readonly [number, Surf];
  floor?: Surf;
  ceil?: Surf;
  /** Downstand beams across the room, running along this axis, at about `pitch` metres. */
  beams?: 'x' | 'z'; pitch?: number; beamDepth?: number;
  /** Barrel vault with its axis along x or z, springing at this height. */
  vault?: readonly ['x' | 'z', number];
  /** The builder makes the ceiling itself. */
  open?: boolean;
}
export type Side = 'n' | 's' | 'w' | 'e'; // z0, z1, x0, x1 walls
/** Frame of a wall: x along it, y up from the floor, +z into the room; and the sign of u against the world axis. */
export function wallFrame(id: RoomId, side: Side): { m: THREE.Matrix4; sg: 1 | -1; u0: number; u1: number } {
  const r = ROOMS[id];
  if (side === 'n') return { m: T(0, F, r.z0), sg: 1, u0: r.x0, u1: r.x1 };
  if (side === 's') return { m: T(0, F, r.z1, Math.PI), sg: -1, u0: -r.x1, u1: -r.x0 };
  if (side === 'w') return { m: T(r.x0, F, 0, Math.PI / 2), sg: -1, u0: -r.z1, u1: -r.z0 };
  return { m: T(r.x1, F, 0, -Math.PI / 2), sg: 1, u0: r.z0, u1: r.z1 };
}
export const sideOf = (id: RoomId, d: Door): Side => (d.axis === 'z' ? (d.a === id ? 's' : 'n') : d.a === id ? 'e' : 'w');
/** `none`: a plain gap in the wall, for something that brings its own lining. */
export interface Hole { u: number; w: number; h: number; sill: number; kind: Door['kind'] | 'none'; depth: number }
export type Openings = Partial<Record<Side, readonly Hole[]>>;

/** Run `fn` in a wall's frame: x is the world coordinate along the wall times `sg`. */
export function onWall(k: Kit, id: RoomId, side: Side, fn: (sg: 1 | -1) => void): void {
  const r = ROOMS[id], w = wallFrame(id, side);
  const [x, z, ry] = side === 'n' ? [0, r.z0, 0] : side === 's' ? [0, r.z1, Math.PI] : side === 'w' ? [r.x0, 0, Math.PI / 2] : [r.x1, 0, -Math.PI / 2];
  k.at(x, F, z, ry, () => fn(w.sg));
}

export function shell(k: Kit, id: RoomId, o: Finish = {}, extra: Openings = {}): void {
  if (k.dressing) [o, extra] = k.dressing(id, o, extra);
  const r = ROOMS[id], wall = o.wall ?? S.concrete, floor = o.floor ?? S.screed, ceil = o.ceil ?? tint(S.concrete, 0.9);
  const flat = (y: number, up: boolean, s: Surf): void => void k.bag.add(up
    ? face(v3(r.x0, y, r.z1), v3(r.x1, y, r.z1), v3(r.x1, y, r.z0), v3(r.x0, y, r.z0), r.x0, r.z0)
    : face(v3(r.x0, y, r.z0), v3(r.x1, y, r.z0), v3(r.x1, y, r.z1), v3(r.x0, y, r.z1), r.x0, r.z0), s, undefined, 'keep');
  const well = TOWER.well; // the street's floor stops round the tower's stairs
  if (id === 'spine') for (const [x0, x1, z0, z1] of [[r.x0, well.x0, r.z0, r.z1], [well.x1, r.x1, r.z0, r.z1], [well.x0, well.x1, r.z0, well.z0]] as const) k.bag.add(face(v3(x0, F, z1), v3(x1, F, z1), v3(x1, F, z0), v3(x0, F, z0), x0, r.z0 - z1 + r.z1), floor, undefined, 'keep');
  else flat(F, true, floor);
  if (!o.vault && !o.open) flat(F + r.h, false, ceil);
  for (const side of ['n', 's', 'w', 'e'] as const) {
    const { m, sg, u0, u1 } = wallFrame(id, side), off = { n: 0.37, s: 11.9, w: 23.3, e: 35.7 }[side];
    const holes: Hole[] = [...DOORS.filter((d) => (d.a === id || d.b === id) && sideOf(id, d) === side).map((d): Hole => ({ u: sg * d.at, w: d.w, h: d.h, sill: d.sill, kind: d.kind, depth: (d.p1 - d.p0) / 2 })), ...(extra[side] ?? [])];
    const gable = o.vault && (o.vault[0] === 'x' ? side === 'w' || side === 'e' : side === 'n' || side === 's'), top = o.vault ? o.vault[1] : r.h;
    const bands: Array<readonly [number, number, Surf]> = o.dado ? [[0, o.dado[0], o.dado[1]], [o.dado[0], top, wall]] : [[0, top, wall]];
    const xs = [...new Set([u0, u1, ...holes.flatMap((q) => [q.u - q.w / 2, q.u + q.w / 2])])].sort((a, b) => a - b);
    const put = (a: number, b: number, p: number, q: number, s: Surf): void => { if (b - a > 1e-3 && q - p > 1e-3) k.bag.add(face(v3(a, p, 0), v3(b, p, 0), v3(b, q, 0), v3(a, q, 0), a + off, p), s, m, 'keep'); };
    for (const [p, q, s] of bands) for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i]!, b = xs[i + 1]!, h = holes.find((e) => (a + b) / 2 > e.u - e.w / 2 && (a + b) / 2 < e.u + e.w / 2);
      if (!h) put(a, b, p, q, s); else { put(a, b, p, Math.min(q, h.sill), s); put(a, b, Math.max(p, h.h), q, s); }
    }
    if (o.dado) for (let i = 0; i + 1 < xs.length; i++) { // the painter's line
      const a = xs[i]!, b = xs[i + 1]!, h = holes.find((e) => (a + b) / 2 > e.u - e.w / 2 && (a + b) / 2 < e.u + e.w / 2);
      if (!h || h.sill > o.dado[0] + 0.05) k.bag.add(face(v3(a, o.dado[0] - 0.02, 0.004), v3(b, o.dado[0] - 0.02, 0.004), v3(b, o.dado[0] + 0.02, 0.004), v3(a, o.dado[0] + 0.02, 0.004), a, 1.4), tint(o.dado[1], 0.35), m, 'keep');
    }
    if (gable) {
      const c = (u0 + u1) / 2, hw = (u1 - u0) / 2, pts = [new THREE.Vector2(u0, top), new THREE.Vector2(u1, top)];
      for (let i = 1; i < 24; i++) { const a = (Math.PI * i) / 24; pts.push(new THREE.Vector2(c + hw * Math.cos(a), top + (r.h - top) * Math.sin(a))); }
      k.bag.add(new THREE.ShapeGeometry(new THREE.Shape(pts)), wall, m);
    }
    for (const h of holes) if (h.kind !== 'none') reveal(k, m, h, wall);
  }
  if (o.vault) {
    const [axis, sp] = o.vault, x = axis === 'x', c = x ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2, hw = x ? (r.z1 - r.z0) / 2 : (r.x1 - r.x0) / 2;
    const arc = (g: number, n = 24): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const a = Math.PI * (1 - i / n); return [(hw - g) * Math.cos(a), F + sp + (r.h - sp - g) * Math.sin(a)]; });
    const fr = (s: number) => (x ? { o: v3(s, 0, c), a: v3(0, 0, 1), b: v3(0, 1, 0) } : { o: v3(c, 0, s), a: v3(1, 0, 0), b: v3(0, 1, 0) }), [e0, e1] = x ? [r.x0, r.x1] : [r.z0, r.z1];
    k.bag.add(sweep(arc(0), [fr(e0), fr(e1)], { smooth: 60 }), ceil, undefined, 'keep');
    const n = Math.max(2, Math.round((e1 - e0) / (o.pitch ?? 3)));
    for (let i = 1; i < n; i++) { // cast ribs
      const s = e0 + ((e1 - e0) * i) / n, g = o.beamDepth ?? 0.16, w = 0.15;
      k.bag.add(sweep(arc(g), [fr(s - w), fr(s + w)], { smooth: 60 }), tint(ceil, 1.1), undefined, 'keep');
      for (const e of [-1, 1]) {
        const a = arc(g), b = arc(0), pos: number[] = [];
        for (let q = 0; q + 1 < a.length; q++) for (const [t, y] of [a[q]!, a[q + 1]!, b[q + 1]!, a[q]!, b[q + 1]!, b[q]!]) pos.push(...(x ? [s + e * w, y, c + t] : [c + t, y, s + e * w]));
        const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.computeVertexNormals(); k.bag.add(gg, tint(ceil, 0.95));
        for (const t of [-1, 1]) { const q = c + t * (hw - g / 2), hx = x ? [s - w, q - g / 2, s + w, q + g / 2] : [q - g / 2, s - w, q + g / 2, s + w]; if (e > 0) k.bag.add(cut(hx[0]!, F, hx[1]!, hx[2]!, F + sp + 0.02, hx[3]!, 0.02), tint(ceil, 1.05)); }
      }
    }
  } else if (o.beams) {
    const x = o.beams === 'x', [e0, e1] = x ? [r.z0, r.z1] : [r.x0, r.x1], n = Math.max(2, Math.round((e1 - e0) / (o.pitch ?? 3))), d = o.beamDepth ?? 0.26, y = F + r.h;
    for (let i = 1; i < n; i++) { const s = e0 + ((e1 - e0) * i) / n; k.bag.add(x ? cut(r.x0 - 0.02, y - d, s - 0.16, r.x1 + 0.02, y + 0.05, s + 0.16, 0.025) : cut(s - 0.16, y - d, r.z0 - 0.02, s + 0.16, y + 0.05, r.z1 + 0.02, 0.025), tint(ceil, 1.12)); }
  }
}

/** This room's half of an opening: concrete jambs and head, threshold, and the steel frame on its face. */
export function reveal(k: Kit, m: THREE.Matrix4, h: Hole, wall: Surf): void {
  const { u, w, h: top, sill, depth: d } = h, a = u - w / 2, b = u + w / 2, s = tint(wall, 0.9), put = (g: THREE.BufferGeometry, q: Surf): void => { k.bag.add(g, q, m, 'keep'); }, add = (g: THREE.BufferGeometry, q: Surf): void => { k.bag.add(g, q, m); };
  put(face(v3(a, sill, -d), v3(a, sill, 0), v3(a, top, 0), v3(a, top, -d), 0.3, sill), s);
  put(face(v3(b, sill, 0), v3(b, sill, -d), v3(b, top, -d), v3(b, top, 0), 0.7, sill), s);
  put(face(v3(a, top, 0), v3(b, top, 0), v3(b, top, -d), v3(a, top, -d), a, 0.4), s);
  if (h.kind === 'glass') {
    add(cut(a - 0.06, sill - 0.05, -d, b + 0.06, sill, 0.09, 0.008), S.timber);
    const f = S.greyPaint; for (const x of [a, b]) add(cut(x - 0.045, sill, -0.05, x + 0.045, top + 0.045, 0.02, 0.005), f);
    add(cut(a, top - 0.045, -0.05, b, top + 0.045, 0.02, 0.005), f);
    return;
  }
  put(face(v3(a, 0.002, 0), v3(b, 0.002, 0), v3(b, 0.002, -d), v3(a, 0.002, -d), a, 0), tint(S.screed, 0.8));
  const blast = h.kind === 'blast', f = blast ? S.orange : h.kind === 'steel' ? S.greyPaint : null;
  if (!f) { if (!k.dressing) for (const x of [a, b]) add(cut(x - 0.03, 0, -0.03, x + 0.03, 1.25, 0.012, 0.006), S.galv); return; } // knocked corners get a steel angle
  const t = blast ? 0.13 : 0.07, q = blast ? 0.045 : 0.025;
  for (const x of [a - t / 2 + 0.02, b + t / 2 - 0.02]) add(cut(x - t / 2, 0, -0.12, x + t / 2, top + t - 0.02, q, 0.01), f);
  add(cut(a + 0.02, top - 0.02, -0.12, b - 0.02, top + t - 0.02, q, 0.01), f);
  add(cut(a, 0, -d, b, 0.018, 0.02, 0.006), S.galv);
  if (blast) for (let y = 0.2; y < top; y += 0.3) for (const x of [a - t / 2 + 0.02, b + t / 2 - 0.02]) add(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 6).rotateX(Math.PI / 2).translate(x, y, q), tint(S.orange, 0.8));
}
