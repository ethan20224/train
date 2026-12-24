import * as THREE from 'three';
import { sweep, v3, type P2 } from '../../../concourse/geo';
import { PAT, S, T, block, cut, face, tint, type Surf } from '../bag';
import { G, LAMP } from '../lodge/finish';
import { pendant, sconce, signboard, type Lodge } from '../lodge/kit';
import { VILLAGE } from '../plan';
import { enamel } from '../rooms/entrance';
import { DAY, TUNGSTEN, type Draw, type Kit, type P3 } from '../rooms/kit';
import { reveal, type Hole, type Side } from '../rooms/shell';
import { GAPS, WR, type Box, type WingRoom } from './local';

/** What the wings are made of in each station: board-formed concrete and chipped paint, or plaster, oak and forest green. */
export const HOME = VILLAGE;
export const STEEL: Surf = HOME ? { c: [0.045, 0.085, 0.06], r: 0.38, m: 0.25, p: PAT.paint } : { c: [0.15, 0.165, 0.15], r: 0.46, m: 0.2, p: PAT.chipped };
export const METAL: Surf = HOME ? G.brass : S.satin, WOOD: Surf = HOME ? G.oak : S.timber, WOODV: Surf = HOME ? G.oakV : S.timberV, WOODS: Surf = HOME ? G.oakS : { ...S.walnut, p: PAT.paint };
export const INKED = HOME ? '#ecd9a6' : '#d9ceb0';
/** Lamplight of the version. */
export const GLOWS: P3 = HOME ? LAMP : TUNGSTEN;

export interface Dress { wall?: Surf; dado?: readonly [number, Surf]; floor?: Surf | null; ceil?: Surf | null; beams?: 'x' | 'z'; pitch?: number; beamDepth?: number; vault?: readonly ['x' | 'z', number]; /** boards at the floor, over the painted part and at `crown` */ trim?: Surf; crown?: number; rib?: Surf }
/** Run `fn` in the frame of a wall: x along it (world coordinate times `sg`), y up from the floor, +z into the room. */
export function side(k: Kit, r: Box, s: Side, fn: (sg: 1 | -1) => void): void {
  const [x, z, ry, sg] = s === 'n' ? [0, r.z0, 0, 1] as const : s === 's' ? [0, r.z1, Math.PI, -1] as const : s === 'w' ? [r.x0, 0, Math.PI / 2, -1] as const : [r.x1, 0, -Math.PI / 2, 1] as const;
  k.at(x, r.y, z, ry, () => fn(sg));
}
/** The doorways in a room's walls, from the plan. */
export function holesOf(id: WingRoom, s: Side): Hole[] {
  const sg = s === 'n' || s === 'e' ? 1 : -1;
  return GAPS.filter((g) => (g.a === id || g.b === id) && (g.axis === 'z' ? (g.a === id ? 's' : 'n') : g.a === id ? 'e' : 'w') === s).map((g): Hole => ({ u: sg * g.at, w: g.w, h: g.h, sill: 0, kind: g.kind === 'arch' ? 'none' : g.kind, depth: (g.p1 - g.p0) / 2 }));
}
/** Walls, floor, ceiling and doorways of a room. `round`: circular opening (u, y, r) in one wall. */
export function hall(k: Kit, id: WingRoom, o: Dress, extra: Partial<Record<Side, readonly Hole[]>> = {}, round?: readonly [Side, number, number, number]): void {
  const r = WR[id], Y = r.y, wall = o.wall ?? (HOME ? G.plaster : S.concrete), ceil = o.ceil === undefined ? (HOME ? G.ceiling : tint(S.concrete, 0.9)) : o.ceil, floor = o.floor === undefined ? (HOME ? G.floor : S.screed) : o.floor;
  const q = (a: P3, b: P3, c: P3, d: P3, s: Surf, u = 0, v = 0): void => void k.bag.add(face(v3(...a), v3(...b), v3(...c), v3(...d), u, v), s, undefined, 'keep');
  if (floor) q([r.x0, Y, r.z1], [r.x1, Y, r.z1], [r.x1, Y, r.z0], [r.x0, Y, r.z0], floor, r.x0, r.z0);
  if (ceil && !o.vault) q([r.x0, Y + r.h, r.z0], [r.x1, Y + r.h, r.z0], [r.x1, Y + r.h, r.z1], [r.x0, Y + r.h, r.z1], ceil, r.x0, r.z0);
  for (const s of ['n', 's', 'w', 'e'] as const) side(k, r, s, (sg) => {
    const [a0, a1] = s === 'n' || s === 's' ? [r.x0, r.x1] : [r.z0, r.z1], u0 = Math.min(sg * a0, sg * a1), u1 = Math.max(sg * a0, sg * a1), holes = [...holesOf(id, s), ...(extra[s] ?? [])], off = { n: 0.37, s: 11.9, w: 23.3, e: 35.7 }[s];
    const gable = o.vault && (o.vault[0] === 'x') === (s === 'w' || s === 'e'), top = o.vault ? o.vault[1] : r.h, bands: Array<readonly [number, number, Surf]> = o.dado ? [[0, o.dado[0], o.dado[1]], [o.dado[0], top, wall]] : [[0, top, wall]];
    if (round && round[0] === s) { // one sheet with a round hole; the painted part is left to whoever builds the frame
      const [, u, y, rr] = round, h = new THREE.Shape([[u0, 0], [u1, 0], [u1, top], [u0, top]].map(([x, v]) => new THREE.Vector2(x!, v!))), c = new THREE.Path(); c.absarc(sg * u, y, rr, 0, Math.PI * 2, true); h.holes.push(c); const g = new THREE.ShapeGeometry(h, 40); k.add(g, wall, 0, 0, 0, 0, 0, 0, 'keep');
    } else {
      const xs = [...new Set([u0, u1, ...holes.flatMap((h) => [h.u - h.w / 2, h.u + h.w / 2])])].sort((a, b) => a - b), at = (m: number): Hole | undefined => holes.find((h) => m > h.u - h.w / 2 && m < h.u + h.w / 2);
      const put = (a: number, b: number, p: number, t: number, c: Surf): void => { if (b - a > 1e-3 && t - p > 1e-3) k.face([a, p, 0], [b, p, 0], [b, t, 0], [a, t, 0], c, a + off, p); };
      for (const [p, t, c] of bands) for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i]!, b = xs[i + 1]!, h = at((a + b) / 2); if (!h) put(a, b, p, t, c); else { put(a, b, p, Math.min(t, h.sill), c); put(a, b, Math.max(p, h.h), t, c); } }
      if (o.dado && !o.trim) for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i]!, b = xs[i + 1]!; if (!at((a + b) / 2)) k.face([a, o.dado[0] - 0.02, 0.004], [b, o.dado[0] - 0.02, 0.004], [b, o.dado[0] + 0.02, 0.004], [a, o.dado[0] + 0.02, 0.004], tint(o.dado[1], 0.35), a, 1.4); }
      if (o.trim) {
        const board = (a: number, b: number, d: number): void => { let x = u0; for (const [p, t] of [...holes.filter((h) => h.sill < b && h.h > a).map((h) => [h.u - h.w / 2 - 0.1, h.u + h.w / 2 + 0.1] as const).sort((c, e) => c[0] - e[0]), [u1, u1] as const]) { if (p - x > 0.03) k.box(x, a, 0, Math.min(p, u1), b, d, o.trim!, 0.005); x = Math.max(x, t); } };
        board(0, 0.15, 0.02); if (o.dado) { board(o.dado[0] - 0.012, o.dado[0] + 0.03, 0.036); board(o.dado[0] - 0.04, o.dado[0] - 0.012, 0.018); } if (o.crown) board(o.crown, o.crown + 0.07, 0.024);
        for (const h of holes) if (h.kind === 'open' || h.kind === 'curtain') casing(k, h, o.trim);
      }
    }
    if (gable) { const c = (u0 + u1) / 2, hw = (u1 - u0) / 2, p = [new THREE.Vector2(u0, top), new THREE.Vector2(u1, top)]; for (let i = 1; i < 28; i++) { const a = (Math.PI * i) / 28; p.push(new THREE.Vector2(c + hw * Math.cos(a), top + (r.h - top) * Math.sin(a))); } k.add(new THREE.ShapeGeometry(new THREE.Shape(p)), wall, 0, 0, 0, 0, 0, 0, 'keep'); }
    const m = new THREE.Matrix4().multiplyMatrices(s === 'n' ? T(0, Y, r.z0) : s === 's' ? T(0, Y, r.z1, Math.PI) : s === 'w' ? T(r.x0, Y, 0, Math.PI / 2) : T(r.x1, Y, 0, -Math.PI / 2), new THREE.Matrix4());
    for (const h of holes) if (h.kind !== 'none') reveal(k, m, h, wall);
  });
  if (o.vault && ceil) vault(k, r, o.vault, ceil, o.pitch ?? 3, o.beamDepth ?? 0.18, o.rib ?? tint(ceil, 1.1));
  else if (o.beams) { const x = o.beams === 'x', [e0, e1] = x ? [r.z0, r.z1] : [r.x0, r.x1], n = Math.max(2, Math.round((e1 - e0) / (o.pitch ?? 3))), d = o.beamDepth ?? 0.26, y = Y + r.h, c = o.rib ?? tint(ceil ?? S.concrete, 1.12); for (let i = 1; i < n; i++) { const t = e0 + ((e1 - e0) * i) / n; k.bag.add(x ? cut(r.x0 - 0.02, y - d, t - 0.16, r.x1 + 0.02, y + 0.05, t + 0.16, 0.025) : cut(t - 0.16, y - d, r.z0 - 0.02, t + 0.16, y + 0.05, r.z1 + 0.02, 0.025), c); } }
}
/** Flattened barrel along x or z with ribs that come down the walls. */
function vault(k: Kit, r: Box, [axis, spring]: readonly ['x' | 'z', number], s: Surf, pitch: number, deep: number, rib: Surf): void {
  const x = axis === 'x', c = x ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2, hw = x ? (r.z1 - r.z0) / 2 : (r.x1 - r.x0) / 2, [e0, e1] = x ? [r.x0, r.x1] : [r.z0, r.z1], n = 30;
  const arc = (g: number): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const a = Math.PI * (1 - i / n); return [(hw - g) * Math.cos(a), r.y + spring + (r.h - spring - g) * Math.sin(a)]; }), fr = (t: number) => (x ? { o: v3(t, 0, c), a: v3(0, 0, 1), b: v3(0, 1, 0) } : { o: v3(c, 0, t), a: v3(1, 0, 0), b: v3(0, 1, 0) });
  k.bag.add(sweep(arc(0), [fr(e0), fr(e1)], { smooth: 60 }), s, undefined, 'keep');
  const m = Math.max(2, Math.round((e1 - e0) / pitch)), w = 0.15;
  for (let i = 1; i < m; i++) { const t = e0 + ((e1 - e0) * i) / m, A = arc(deep), B = arc(0); k.bag.add(sweep(A, [fr(t - w), fr(t + w)], { smooth: 60 }), rib, undefined, 'keep');
    for (const e of [-1, 1]) { const pos: number[] = []; for (let q = 0; q + 1 < A.length; q++) for (const [a, y] of [A[q]!, A[q + 1]!, B[q + 1]!, A[q]!, B[q + 1]!, B[q]!]) pos.push(...(x ? [t + e * w, y, c + a] : [c + a, y, t + e * w])); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); k.bag.add(g, tint(rib, 0.92)); }
    for (const e of [-1, 1]) { const q = c + e * (hw - deep / 2), d = deep / 2; k.bag.add(x ? cut(t - w, r.y, q - d, t + w, r.y + spring + 0.02, q + d, 0.02) : cut(q - d, r.y, t - w, q + d, r.y + spring + 0.02, t + w, 0.02), rib); } }
}
/** Lining and architrave of an opening, in its wall's frame. */
export function casing(k: Kit, h: Hole, t: Surf): void {
  const a = h.u - h.w / 2, b = h.u + h.w / 2, d = h.depth, w = 0.1;
  for (const [x, s] of [[a, 1], [b, -1]] as const) { k.box(x, h.sill, -d, x + s * 0.014, h.h, 0.02, t, 0.003); k.box(x - s * w, h.sill, 0, x + s * 0.002, h.h + 0.002, 0.03, t, 0.007); }
  k.box(a, h.h - 0.014, -d, b, h.h, 0.02, t, 0.003); k.box(a - w - 0.02, h.h, 0, b + w + 0.02, h.h + 0.12, 0.036, t, 0.007); k.box(a - w - 0.04, h.h + 0.12, 0, b + w + 0.04, h.h + 0.145, 0.055, t, 0.006);
}

/** A name on a board: signwriter's gold on green, or enamel. */
export const board = (s: string, sub = '', o: { bg?: string; fg?: string } = {}): Draw => (HOME ? signboard(s, sub, o) : enamel(s.toUpperCase(), sub, o.bg ?? '#1b2a38'));
/** Hanging lamp of the version; (x, y, z) is its rim, `top` where it hangs from (world heights). `cool`: daylight tube instead of tungsten. */
export function hang(k: Kit, x: number, y: number, z: number, top: number, power: number, o: { r?: number; reach?: number; cut?: number } = {}): void {
  if (HOME) pendant(k as Lodge, x, y, z, top, power, { r: o.r ?? 0.27, kind: 'brass', reach: o.reach ?? 7.5, cut: o.cut ?? 0.1 }); else k.dish(x, y, z, top, power, { r: o.r ?? 0.24, reach: o.reach ?? 7.5, cut: o.cut ?? 0.22 });
}
/** Lamp on the plane z = 0 of the frame. `power` 0: only its glow. */
export const wallLamp = (k: Kit, x: number, y: number, power = 0, reach = 5): void => k.at(x, y, 0, 0, () => { if (HOME) sconce(k as Lodge, 0, 0, power, reach); else k.cage(0, 0, 0, power, { reach }); });
/** Line of light along x, from the origin: a slim tube in a steel tray, its lamp a segment. */
export function tube(k: Kit, x0: number, x1: number, y: number, z: number, c: P3, power: number, reach: number, o: { cut?: number; e?: number } = {}): void {
  k.box(x0, y, z - 0.05, x1, y + 0.05, z + 0.05, tint(STEEL, 0.7), 0.004); k.rod([x0 + 0.03, y - 0.014, z], [x1 - 0.03, y - 0.014, z], 0.016, { c, r: 0.5, m: 0, e: o.e ?? 4 }, 7); if (power > 0) k.lamp(x0 + 0.1, y - 0.05, z, power, { reach, color: c, to: [x1 - 0.1, y - 0.05, z], ...(o.cut ? { cut: o.cut } : {}) });
}
export const COLD: P3 = [0.32, 0.62, 1], NEUTRAL: P3 = HOME ? [1, 0.82, 0.6] : DAY;
/** Soft round of light on the plane z (Restored only: it is a card in the printed sheet). */
export const glow = (k: Kit, w: number, h: number, x: number, y: number, z: number, s = 0.4, rx = 0): void => { if (HOME) (k as Lodge).glow(w, h, x, y, z, s, GLOWS, rx); };
/** Slab with eased edges, corner to corner, in the frame. */
export const slab = (k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: Surf, r = 0.015): void => k.add(block(x0, y0, z0, x1, y1, z1, r), s);
/** A place on the floor of a room, `y` over it. */
export const spot = (k: Kit, id: WingRoom, x: number, z: number, ry: number, fn: () => void, y = 0): void => k.at(x, WR[id].y + y, z, ry, fn);
/** Swept or stamped letters on a wall in the version's hand. */
export const words = (k: Kit, s: string, w: number, h: number, x: number, y: number, z = 0.005): void => k.stencil(s, w, h, x, y, z, 0, INKED, 0.5);
