import * as THREE from 'three';
import { TOWER as W } from '../../../../layoutMetro';
import type { P2 } from '../../../concourse/geo';
import { rng } from '../../../concourse/geo';
import { Bag, S, T, plate, rod, tint, turn, type Surf } from '../bag';
import { sconce, type Lodge } from '../lodge/kit';
import type { Kit, P3 } from '../rooms/kit';
import { boots, folded, plant, wool } from '../rooms/props';
import { G } from '../lodge/finish';
import { DADO, FIN, GLOW, HOME_STYLE } from './finish';
import { TOW } from './light';
import { DOOR, STEP, WINDOW, halfAt } from './plan';

/**
 * One bay of the tower, built once and repeated round every ring. Frame: origin at the foot of the wall, x along it, y up, +z out over the
 * gallery into the shaft (plan.ts). Everything seen from across the shaft is in the plain modules; `near*` are what only a neighbour sees.
 */
const H = W.floorH - W.slab, OUT = W.wall - W.edge, RAIL = W.wall - W.rail, h0 = halfAt(0), h1 = halfAt(OUT);
/** Straight bar without eased edges: twelve triangles, for what comes by the thousand. */
export const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): THREE.BufferGeometry => new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
/** Any flat quad, corners counter-clockwise from its front, with its uv given. */
export function patch(k: Kit, p: readonly [P3, P3, P3, P3], uv: readonly [P2, P2, P2, P2], s: Surf): void {
  const g = new THREE.BufferGeometry(), id = [0, 1, 2, 0, 2, 3];
  g.setAttribute('position', new THREE.Float32BufferAttribute(id.flatMap((i) => [...p[i]!]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(id.flatMap((i) => [...uv[i]!]), 2)); g.computeVertexNormals();
  k.add(g, s, 0, 0, 0, 0, 0, 0, 'keep');
}
const wallFace = (k: Kit, x0: number, x1: number, y0: number, y1: number, s: Surf, z = 0): void => { if (x1 - x0 > 1e-3 && y1 - y0 > 1e-3) k.face([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], s, x0, y0); };
interface Opening { x0: number; x1: number; y0: number; y1: number }
/** The bay's wall with its openings, painted to the dado, and the reveals of the openings `depth` back. */
function walled(k: Kit, holes: readonly Opening[], depth: number, top = H): void {
  const xs = [...new Set([-h0, h0, ...holes.flatMap((o) => [o.x0, o.x1])])].sort((a, b) => a - b);
  for (const [a, b, s] of [[0, DADO, FIN.dado], [DADO, top, FIN.wall]] as const) for (let i = 0; i + 1 < xs.length; i++) { const x0 = xs[i]!, x1 = xs[i + 1]!, o = holes.find((q) => (x0 + x1) / 2 > q.x0 && (x0 + x1) / 2 < q.x1); if (!o) wallFace(k, x0, x1, a, b, s); else { wallFace(k, x0, x1, a, Math.min(b, o.y0), s); wallFace(k, x0, x1, Math.max(a, o.y1), b, s); } }
  const s = HOME_STYLE ? G.cream : tint(FIN.wall, 0.85);
  for (const o of holes) { patch(k, [[o.x0, o.y0, -depth], [o.x0, o.y0, 0], [o.x0, o.y1, 0], [o.x0, o.y1, -depth]], [[0, o.y0], [depth, o.y0], [depth, o.y1], [0, o.y1]], s); patch(k, [[o.x1, o.y0, 0], [o.x1, o.y0, -depth], [o.x1, o.y1, -depth], [o.x1, o.y1, 0]], [[0, o.y0], [depth, o.y0], [depth, o.y1], [0, o.y1]], s); patch(k, [[o.x0, o.y1, 0], [o.x1, o.y1, 0], [o.x1, o.y1, -depth], [o.x0, o.y1, -depth]], [[0, 0], [1, 0], [1, depth], [0, depth]], s); patch(k, [[o.x0, o.y0 + 0.002, 0], [o.x1, o.y0 + 0.002, 0], [o.x1, o.y0 + 0.002, -depth], [o.x0, o.y0 + 0.002, -depth]], [[0, 0], [1, 0], [1, depth], [0, depth]], FIN.trim); }
  // rail over the painted part, broken at the openings
  const t = FIN.trim, runs = holes.filter((o) => o.y0 < DADO && o.y1 > DADO).sort((a, b) => a.x0 - b.x0); let x = -h0;
  for (const [a, b] of [...runs.map((o) => [o.x0 - 0.1, o.x1 + 0.1] as const), [h0, h0] as const]) { if (a - x > 0.04) { if (HOME_STYLE) k.add(bar(x, DADO - 0.015, 0, a, DADO + 0.03, 0.035), t); else k.add(bar(x, DADO - 0.018, 0, a, DADO + 0.018, 0.004), tint(FIN.dado, 0.35)); k.add(bar(x, 0, 0, a, 0.14, 0.02), HOME_STYLE ? t : tint(FIN.wall, 0.6)); } x = Math.max(x, b); }
}
/** Casing of an opening. */
function cased(k: Kit, o: Opening, w: number): void {
  const t = FIN.trim, d = HOME_STYLE ? 0.032 : 0.05;
  for (const s of [-1, 1]) { const x = s < 0 ? o.x0 : o.x1; k.add(bar(x, o.y0 > 0 ? o.y0 - 0.04 : 0, HOME_STYLE ? 0 : -0.06, x + s * w, o.y1 + (HOME_STYLE ? 0 : w), d), t); }
  if (HOME_STYLE) { k.add(bar(o.x0 - w - 0.02, o.y1, 0, o.x1 + w + 0.02, o.y1 + 0.13, d + 0.006), t); k.add(bar(o.x0 - w - 0.045, o.y1 + 0.13, 0, o.x1 + w + 0.045, o.y1 + 0.155, d + 0.03), t); } else k.add(bar(o.x0, o.y1, -0.06, o.x1, o.y1 + w, d), t);
}
const D0: Opening = { x0: DOOR.x - DOOR.w / 2, x1: DOOR.x + DOOR.w / 2, y0: 0, y1: DOOR.transom }, W0: Opening = { x0: WINDOW.x - WINDOW.w / 2, x1: WINDOW.x + WINDOW.w / 2, y0: WINDOW.sill, y1: WINDOW.head };
const PANE: Surf = { c: [0, 0, 0], r: 0.16, m: 0, p: TOW.home }, PAINT: Surf = { c: [1, 1, 1], r: 0.36, m: 0, p: TOW.door };
/** What is behind a pane, x0..x1, y0..y1 at depth z: uv in the bay's metres. */
export const pane = (k: Kit, x0: number, x1: number, y0: number, y1: number, z: number, p: number = TOW.home): void => k.face([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], { ...PANE, p }, x0, y0);
/** Front door, its hinge at the origin, x 0..w: two panels below, four lights above. */
function leaf(k: Kit, both: boolean): void {
  const w = DOOR.w - 0.012, h = DOOR.h - 0.01, a = 0.14, y0 = 1.1, y1 = h - 0.13, off = D0.x0;
  const f = (x0: number, x1: number, b0: number, b1: number, z: number, back = false): void => (back ? k.face([x1, b0, z], [x0, b0, z], [x0, b1, z], [x1, b1, z], PAINT, 0, b0) : k.face([x0, b0, z], [x1, b0, z], [x1, b1, z], [x0, b1, z], PAINT, x0, b0));
  for (const [z, back] of both ? [[0.022, false], [-0.022, true]] as const : [[0.022, false]] as const) { f(0, w, 0.01, y0, z, back); f(0, a, y0, y1, z, back); f(w - a, w, y0, y1, z, back); f(0, w, y1, h, z, back); }
  if (both) for (const x of [0, w]) patch(k, x ? [[x, 0, 0.022], [x, 0, -0.022], [x, h, -0.022], [x, h, 0.022]] : [[x, 0, -0.022], [x, 0, 0.022], [x, h, 0.022], [x, h, -0.022]], [[0, 0], [0.05, 0], [0.05, h], [0, h]], PAINT);
  k.face([a, y0, 0.004], [w - a, y0, 0.004], [w - a, y1, 0.004], [a, y1, 0.004], both ? { c: [0.05, 0.05, 0.045], r: 0.07, m: 0 } : PANE, a + off, y0); // an open leaf has only glass in it
  k.add(bar(w / 2 - 0.014, y0, 0.004, w / 2 + 0.014, y1, 0.026), PAINT); k.add(bar(a, (y0 + y1) / 2 - 0.014, 0.004, w - a, (y0 + y1) / 2 + 0.014, 0.026), PAINT);
}
function window(k: Kit): void {
  const o = W0, z = -0.17, c = HOME_STYLE ? G.cream : S.greyPaint; pane(k, o.x0, o.x1, o.y0, o.y1, z); cased(k, o, HOME_STYLE ? 0.085 : 0.05);
  for (const x of [o.x0 + 0.025, (2 * o.x0 + o.x1) / 3, (o.x0 + 2 * o.x1) / 3, o.x1 - 0.025]) k.add(bar(x - 0.02, o.y0, z, x + 0.02, o.y1, z + 0.045), c); for (const y of [o.y0 + 0.025, o.y1 - 0.42, o.y1 - 0.02]) k.add(bar(o.x0, y - 0.018, z, o.x1, y + 0.018, z + 0.04), c);
  k.add(bar(o.x0 - 0.1, o.y0 - 0.045, z, o.x1 + 0.1, o.y0, 0.1), FIN.trim);
}
/** Lamp between door and window, as seen from afar: the shade and its bracket. */
const LAMP_X = -0.13;
function lampFar(k: Kit): void { if (HOME_STYLE) k.add(new THREE.CylinderGeometry(0.056, 0.088, 0.16, 9, 1, true).translate(LAMP_X, 2.2, 0.13), { ...GLOW, e: 2.1 }); else { k.add(turn([[0.098, 0], [0.1, 0.03], [0.07, 0.045], [0.07, 0.1], [0.045, 0.145], [0, 0.155]], 9).rotateX(Math.PI / 2).translate(LAMP_X, 2.2, 0), { ...GLOW, e: 3.2 }); } k.add(bar(LAMP_X - 0.02, 2.02, 0, LAMP_X + 0.02, 2.14, 0.13), FIN.metal); }

export type Shell = 'shut' | 'ajar' | 'openFar' | 'openNear' | 'commons' | 'arrival' | 'stairs' | 'arcade' | 'siding';
export function bayWall(k: Kit, kind: Shell): void {
  const home = kind === 'shut' || kind === 'ajar' || kind === 'openFar' || kind === 'openNear';
  if (home) {
    walled(k, [D0, W0], 0.22); cased(k, D0, HOME_STYLE ? 0.1 : 0.06); window(k); lampFar(k);
    k.add(bar(D0.x0, DOOR.h, -0.13, D0.x1, DOOR.h + 0.05, -0.05), FIN.trim); pane(k, D0.x0, D0.x1, DOOR.h + 0.05, DOOR.transom, -0.1); for (const q of [0.33, 0.66]) k.add(bar(D0.x0 + DOOR.w * q - 0.01, DOOR.h + 0.05, -0.1, D0.x0 + DOOR.w * q + 0.01, DOOR.transom, -0.075), FIN.trim);
    k.at(D0.x0 + 0.006, 0, -0.085, kind === 'shut' ? 0 : kind === 'ajar' ? 0.62 : 1.66, () => leaf(k, kind !== 'shut'));
    if (kind === 'ajar' || kind === 'openFar') pane(k, D0.x0, D0.x1, 0, DOOR.h, -0.24);
    return;
  }
  if (kind === 'commons') { // two glazed doors between two windows: kitchens, wash houses
    const o: Opening = { x0: -1.24, x1: 1.24, y0: 0, y1: 2.4 }; walled(k, [o], 0.26); cased(k, o, HOME_STYLE ? 0.12 : 0.08); pane(k, o.x0, o.x1, 0.0, o.y1, -0.2, TOW.arcade);
    const c = HOME_STYLE ? G.green : S.greyPaint; for (const x of [-1.215, -0.62, -0.04, 0.04, 0.62, 1.215]) k.add(bar(x - 0.03, 0, -0.2, x + 0.03, o.y1, -0.14), c); for (const [a, b] of [[-1.24, -0.62], [0.62, 1.24]] as const) k.add(bar(a, 0, -0.2, b, 0.78, -0.13), c); for (const y of [0.09, 0.82, 2.0, 2.36]) k.add(bar(o.x0, y - 0.03, -0.2, o.x1, y + 0.03, -0.15), c); for (const x of [-0.12, 0.12]) k.add(bar(x - 0.012, 0.95, -0.14, x + 0.012, 1.3, -0.1), FIN.metal);
    k.add(bar(-1.36, 2.55, 0, 1.36, 2.9, 0.045), HOME_STYLE ? G.green : S.greyPaint); return;
  }
  if (kind === 'stairs') { const o: Opening = { x0: -0.72, x1: 0.72, y0: 0, y1: 2.3 }; walled(k, [o], 0.4); cased(k, o, HOME_STYLE ? 0.13 : 0.09); k.add(bar(-0.86, 2.47, 0, 0.86, 2.83, 0.045), HOME_STYLE ? G.green : S.greyPaint); return; }
  if (kind === 'siding') { const o: Opening = { x0: -1.4, x1: 1.4, y0: 0, y1: 2.7 }; walled(k, [o], 0.4); cased(k, o, 0.12); return; } // the way to the evacuation train (wings/)
  // arches: the way in from the street, and the arcade round the garden
  const big = kind === 'arrival', half = big ? W.tunnel.half : 1.18, sill = big ? 0 : 0.46, spring = big ? W.tunnel.spring : 1.5, crown = big ? W.tunnel.crown : 2.52, top = big ? H + W.slab : H, n = 16;
  const arc = (q: number): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const a = (Math.PI * i) / n; return [(half + q) * Math.cos(a), spring + (crown - spring + q) * Math.sin(a)]; }), ring: P2[] = [[half, sill], ...arc(0), [-half, sill]];
  const xAt = (y: number): number => (y <= spring ? half : half * Math.sqrt(Math.max(0, 1 - ((y - spring) / (crown - spring)) ** 2)));
  const sheet = (y0: number, y1: number, s: Surf): void => { // one coat of paint, y0..y1, left and right of the arch, under and over it
    const lo = Math.min(y1, Math.max(y0, sill)), hi = Math.max(lo, Math.min(y1, crown)); wallFace(k, -h0, h0, y0, lo, s); wallFace(k, -h0, h0, hi, y1, s);
    for (let i = 0; i < 12; i++) { const a = lo + ((hi - lo) * i) / 12, b = lo + ((hi - lo) * (i + 1)) / 12, xa = xAt(a), xb = xAt(b); if (b - a > 1e-4) for (const P of [[[xa, a, 0], [h0, a, 0], [h0, b, 0], [xb, b, 0]], [[-h0, a, 0], [-xa, a, 0], [-xb, b, 0], [-h0, b, 0]]] as Array<[P3, P3, P3, P3]>) patch(k, P, P.map(([x, y]) => [x, y] as P2) as [P2, P2, P2, P2], s); }
  };
  sheet(0, DADO, FIN.dado); sheet(DADO, top, FIN.wall);
  const deep = big ? 0.6 : 0.3; for (let i = 0; i + 1 < ring.length; i++) { const [ax, ay] = ring[i]!, [bx, by] = ring[i + 1]!; patch(k, [[bx, by, -deep], [bx, by, 0], [ax, ay, 0], [ax, ay, -deep]], [[0, i], [deep, i], [deep, i + 0.3], [0, i + 0.3]], HOME_STYLE ? G.cream : tint(FIN.wall, 0.85)); }
  if (big) patch(k, [[-half, 0.001, 0], [half, 0.001, 0], [half, 0.001, -deep], [-half, 0.001, -deep]], [[-half, 0], [half, 0], [half, deep], [-half, deep]], FIN.floor);
  // the arch itself: a proud ring of oak or painted steel
  const w = big ? 0.2 : 0.11, outer: P2[] = [[half + w, big ? 0 : sill - 0.05], ...arc(w), [-half - w, big ? 0 : sill - 0.05]]; k.add(plate([...outer, ...[...ring].reverse().map(([x, y]): P2 => [x, y === sill && big ? 0 : y])], big ? 0.09 : 0.05, 0.006), big ? (HOME_STYLE ? G.green : S.orange) : FIN.trim);
  if (big) { for (const q of [-1, 1]) k.add(bar(q * (half + 0.02), 0, 0, q * (half + 0.26), 0.3, 0.12), HOME_STYLE ? G.oakS : S.orange); k.add(plate([[-0.17, crown - 0.04], [0.17, crown - 0.04], [0.22, crown + 0.34], [-0.22, crown + 0.34]], 0.14, 0.01), HOME_STYLE ? G.oakS : S.orange); return; }
  k.face([-half, sill, -0.24], [half, sill, -0.24], [half, crown, -0.24], [-half, crown, -0.24], { ...PANE, p: TOW.arcade }, -half, sill); const c = HOME_STYLE ? G.green : S.greyPaint;
  for (const x of [-0.6, 0, 0.6]) k.add(bar(x - 0.025, sill, -0.24, x + 0.025, crown - (x ? 0.1 : 0), -0.19), c); k.add(bar(-half, spring - 0.03, -0.24, half, spring + 0.03, -0.18), c); k.add(bar(-half - 0.1, sill - 0.06, -0.24, half + 0.1, sill, 0.14), FIN.stone);
  pilaster(k, H + 0.02); lampFar(k);
}
/** On the line between this bay and the one to its left. */
const onLine = (k: Kit, fn: () => void): void => k.at(-h0, 0, 0, STEP / 2, fn);
function pilaster(k: Kit, top: number): void { onLine(k, () => { const s = HOME_STYLE ? G.oakS : tint(S.concrete, 1.1); k.add(bar(-0.13, 0, 0, 0.13, top, 0.09), s); if (HOME_STYLE) { k.add(bar(-0.16, 0, 0, 0.16, 0.24, 0.12), s); k.add(bar(-0.17, top - 0.62, 0, 0.17, top - 0.54, 0.13), s); } }); }
/** Floor of a gallery, the edge that faces the shaft, the bracket under it, and the pilaster that stands on it. */
export function slab(k: Kit): void {
  const y = -W.slab; patch(k, [[-h0, 0, 0], [-h1, 0, OUT], [h1, 0, OUT], [h0, 0, 0]], [[-h0, 0], [-h1, OUT], [h1, OUT], [h0, 0]], FIN.floor); patch(k, [[-h0, y, 0], [h0, y, 0], [h1, y, OUT], [-h1, y, OUT]], [[-h0, 0], [h0, 0], [h1, OUT], [-h1, OUT]], FIN.ceil);
  if (HOME_STYLE) { k.add(bar(-h1, y - 0.03, OUT - 0.03, h1, 0.0, OUT + 0.02), G.oak); k.add(bar(-h1, -0.075, OUT, h1, -0.05, OUT + 0.035), G.brass); k.add(bar(-h1, y - 0.05, OUT - 0.05, h1, y + 0.02, OUT + 0.035), G.oakS); k.add(bar(-h1, 0, OUT - 0.09, h1, 0.05, OUT), G.oakS); }
  else { wallFace(k, -h1, h1, y, 0, FIN.edge, OUT); k.add(bar(-h1, -0.09, OUT - 0.02, h1, 0.07, OUT + 0.02), FIN.line); }
  // bracket: a curved oak knee, or a tapered concrete haunch
  onLine(k, () => { const t = HOME_STYLE ? 0.13 : 0.2, c: P2[] = []; if (HOME_STYLE) for (let i = 0; i <= 8; i++) { const a = (Math.PI / 2) * (i / 8); c.push([0.1 + 1.55 * (1 - Math.cos(a)), y - 1.05 + 0.95 * Math.sin(a)]); } const p: P2[] = HOME_STYLE ? [[0, y], [0, y - 1.3], [0.1, y - 1.3], ...c, [2.0, y - 0.1], [2.0, y]] : [[0, y], [0, y - 0.75], [0.14, y - 0.72], [2.05, y - 0.1], [2.2, y]]; k.add(plate(p, t, 0.006).rotateY(-Math.PI / 2).translate(t / 2, 0, 0), HOME_STYLE ? G.oakS : tint(S.concrete, 1.02)); });
  pilaster(k, H);
}
/** Railing on the line z = `z`, from x0 to x1. */
export function railing(k: Kit, x0: number, x1: number, z: number, posts: readonly number[] = []): void {
  const top = 1.08;
  if (HOME_STYLE) {
    k.add(new THREE.CylinderGeometry(0.036, 0.036, x1 - x0, 14).rotateZ(Math.PI / 2).scale(1, 0.8, 1.25).translate((x0 + x1) / 2, top, z), FIN.rail); for (const y of [0.92, 0.13]) k.add(bar(x0, y - 0.014, z - 0.016, x1, y + 0.014, z + 0.016), FIN.bar);
    const n = Math.max(2, Math.round((x1 - x0) / 0.155)); for (let i = 0; i < n; i++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / n; k.add(bar(x - 0.009, 0.13, z - 0.012, x + 0.009, 0.92, z + 0.012), FIN.bar); }
  } else { for (const [y, r] of [[top, 0.028], [0.76, 0.017], [0.46, 0.017]] as const) k.add(new THREE.CylinderGeometry(r, r, x1 - x0, 12).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, y, z), FIN.rail); k.add(bar(x0, 0.0, z - 0.008, x1, 0.13, z + 0.008), tint(FIN.rail, 0.5)); }
  for (const x of posts) k.add(HOME_STYLE ? turn([[0.032, 0], [0.032, 0.86], [0.045, 0.88], [0.045, 0.95], [0.03, 0.97], [0.033, 1.125], [0.045, 1.136], [0.0495, 1.156], [0.044, 1.18], [0.026, 1.197], [0, 1.202]], 14) : new THREE.CylinderGeometry(0.026, 0.026, 1.08, 7).translate(0, 0.54, 0), FIN.post, x, 0, z);
}
export function rail(k: Kit): void { const h = halfAt(RAIL); railing(k, -h, h, RAIL, [-h, 0]); }

/** The same from across the shaft: flat strips, a sixth of the triangles. */
export function railFar(k: Kit): void {
  const h = halfAt(RAIL), z = RAIL, strip = (x0: number, x1: number, y0: number, y1: number, s: Surf): void => wallFace(k, x0, x1, y0, y1, s, z);
  if (HOME_STYLE) { strip(-h, h, 1.045, 1.115, FIN.rail); patch(k, [[-h, 1.112, z + 0.045], [h, 1.112, z + 0.045], [h, 1.112, z - 0.045], [-h, 1.112, z - 0.045]], [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], FIN.rail); strip(-h, h, 0.9, 0.94, FIN.bar); strip(-h, h, 0.11, 0.15, FIN.bar); const n = 18; for (let i = 0; i < n; i++) { const x = -h + ((i + 0.5) * 2 * h) / n; strip(x - 0.012, x + 0.012, 0.15, 0.9, FIN.bar); } }
  else { for (const [y, r] of [[1.08, 0.03], [0.76, 0.018], [0.46, 0.018]] as const) strip(-h, h, y - r, y + r, FIN.rail); strip(-h, h, 0, 0.13, tint(FIN.rail, 0.5)); }
  for (const x of [-h, 0]) strip(x - 0.032, x + 0.032, 0, 1.17, FIN.post);
}

// ---- green -----------------------------------------------------------------------------------------------------------------------------
/** Leaves as cheap as they come (two triangles each) in a box, some hanging over its front. */
export function foliage(b: Bag, n: number, seed: number, at: (r: () => number) => { p: P3; ry: number; rx: number }, l: number, w: number, c: P3 = [0.09, 0.21, 0.04], p = 0, m = new THREE.Matrix4()): void {
  const r = rng(seed); for (let i = 0; i < n; i++) { const g = new THREE.BufferGeometry(), k = 0.7 + 0.6 * r(), q = at(r), v = 0.65 + 0.8 * r(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, w * k, 0.25 * w, l * 0.5 * k, 0, 0, l * k, 0, 0, 0, 0, 0, l * k, -w * k, 0.25 * w, l * 0.5 * k], 3)); g.computeVertexNormals(); b.add(g, { c: [c[0] * v * (0.8 + 0.6 * r()), c[1] * v, c[2] * v], r: 0.55, m: 0, p }, m.clone().multiply(T(q.p[0], q.p[1], q.p[2], q.ry, q.rx))); }
}
/** Flower box hung outside the railing, spilling into the shaft. */
export function planterBox(k: Kit, kind: 0 | 1, near = false): void {
  const z = RAIL + 0.04, w = 1.05; k.add(bar(-w, 0.62, z, w, 0.86, z + 0.24), HOME_STYLE ? G.oak : S.greyPaint); k.add(bar(-w + 0.03, 0.84, z + 0.02, w - 0.03, 0.868, z + 0.22), S.soil); for (const x of [-0.8, 0.8]) k.add(bar(x - 0.015, 0.6, z - 0.06, x + 0.015, 0.64, z + 0.22), FIN.bar);
  const n = near ? 5 : 1, q = near ? 0.5 : 1;
  foliage(k.bag, 86 * n, 31 + kind, (r) => { const hang = r() < 0.55; return { p: [(r() - 0.5) * 2 * w, hang ? 0.88 - 0.75 * r() ** 1.4 * (kind ? 1.6 : 1) : 0.86 + 0.16 * r(), z + (hang ? 0.23 + 0.07 * r() : 0.05 + 0.16 * r())], ry: (r() - 0.5) * 2.6, rx: hang ? 0.5 + 0.8 * r() : -0.7 + 0.8 * r() }; }, 0.17 * q, 0.045 * q, kind ? [0.075, 0.19, 0.055] : [0.1, 0.22, 0.035], TOW.leafy);
  foliage(k.bag, 34 * (near ? 3 : 1), 77 + kind, (r) => ({ p: [(r() - 0.5) * 1.9 * w, 0.92 + 0.13 * r(), z + 0.06 + 0.18 * r()], ry: r() * 6.3, rx: -1.0 + 0.7 * r() }), 0.07 * (near ? 0.6 : 1), 0.034 * (near ? 0.6 : 1), kind ? [0.62, 0.4, 0.09] : [0.6, 0.11, 0.08]);
}

// ---- what a neighbour sees ---------------------------------------------------------------------------------------------------------------
/** Door furniture, panels and lamp of a home at arm's length. */
export function nearDoor(k: Kit): void {
  const x = D0.x0, w = DOOR.w, z = -0.063;
  for (const [a, b] of [[0.14, w / 2 - 0.05], [w / 2 + 0.05, w - 0.14]] as const) { k.box(x + a, 0.2, z, x + b, 0.94, z + 0.014, PAINT, 0.01); k.box(x + a + 0.05, 0.25, z, x + b - 0.05, 0.89, z + 0.022, PAINT, 0.008); }
  k.turn([[0.03, 0], [0.032, 0.006], [0.014, 0.012], [0.012, 0.035], [0.028, 0.046], [0.03, 0.06], [0.02, 0.072], [0, 0.074]], FIN.metal, x + w - 0.085, 1.0, z, 16, Math.PI / 2); k.box(x + w / 2 - 0.12, 1.0, z, x + w / 2 + 0.12, 1.055, z + 0.008, FIN.metal, 0.003);
  if (HOME_STYLE) k.at(LAMP_X, 0, 0, 0, () => sconce(k as Lodge, 0, 2.2)); else k.at(0, 0, 0, 0, () => k.cage(LAMP_X, 2.2, 0, 0));
  k.box(D0.x0 + 0.06, 0.0, 0.06, D0.x1 - 0.06, 0.018, 0.52, HOME_STYLE ? { c: [0.23, 0.14, 0.07], r: 0.98, m: 0, p: 7 } : S.rubber, 0.006);
}
/** Four households: what stands by their doors. */
export function nearThings(k: Kit, i: number): void {
  const x = WINDOW.x, sill = WINDOW.sill;
  if (i === 0) { boots(k, -0.19, 0, 0.13, 0.1); boots(k, 0.02, 0, 0.12, -0.15, S.rubber, 0.7); plant(k, x - 0.3, sill, -0.02, 0.3, 2); plant(k, x + 0.05, sill, 0.0, 0.24, 0); plant(k, 1.36, 0, 0.2, 0.95, 0, HOME_STYLE ? G.rust : S.clay); }
  if (i === 1) { k.at(x + 0.08, 0, 0.17, 0, () => { for (const q of [-0.52, 0.52]) { k.box(q - 0.03, 0, -0.13, q + 0.03, 0.42, 0.13, FIN.trim, 0.006); } k.box(-0.62, 0.42, -0.15, 0.62, 0.455, 0.15, HOME_STYLE ? G.oak : S.timber, 0.01); folded(k, -0.35, 0.455, 0, 0.34, 0.24, 2, wool(4)); k.box(0.12, 0.456, -0.09, 0.32, 0.49, 0.06, wool(1), 0.006); }); plant(k, x + 0.4, sill, 0, 0.26, 1); }
  if (i === 2) { // a scooter leaning on the wall, a ball
    k.at(0.62, 0, 0.13, 0, () => { for (const q of [-0.42, 0.34]) { k.add(new THREE.TorusGeometry(0.085, 0.022, 7, 18), S.rubber, q, 0.1, 0); k.turn([[0.06, -0.012], [0.06, 0.012], [0, 0.014]], FIN.metal, q, 0.1, 0, 12, Math.PI / 2); } k.box(-0.36, 0.1, -0.05, 0.26, 0.125, 0.05, S.enamelRed, 0.008); k.rod([0.34, 0.12, 0], [0.24, 0.78, -0.04], 0.014, S.enamelRed); k.rod([0.24, 0.78, -0.17], [0.24, 0.78, 0.09], 0.013, S.rubber); });
    k.add(new THREE.SphereGeometry(0.1, 14, 10), wool(2), 1.24, 0.1, 0.17); plant(k, x, sill, 0, 0.32, 0); }
  if (i === 3) { plant(k, x - 0.38, sill, 0, 0.22, 1); plant(k, x + 0.36, sill, 0, 0.3, 2); k.at(-0.02, 0, 0.16, 0, () => { k.turn([[0, 0], [0.11, 0], [0.12, 0.02], [0.115, 0.44], [0.125, 0.46], [0.105, 0.46], [0.1, 0.03]], HOME_STYLE ? G.green : S.olive, 0, 0, 0, 16); for (const [a, s] of [[0.1, S.bakeliteBlack], [-0.12, wool(0)]] as const) { k.rod([0, 0.1, 0], [a, 0.92, -0.04], 0.011, s, 6); k.pipe([[a, 0.92, -0.04], [a + 0.03, 1.0, -0.04], [a + 0.07, 0.96, -0.04]], 0.011, S.walnut, 0.03, 6); } }); boots(k, 1.3, 0, 0.14, -0.1, S.leather, 0.62); }
}

// ---- laundry ---------------------------------------------------------------------------------------------------------------------------
/** Washing pegged to a line: shirt, sheet, towel, trousers, sock. Its line is the origin height, x its middle. */
export const WASHING: ReadonlyArray<(b: Bag, s: Surf) => void> = (() => {
  const cloth = (b: Bag, pts: readonly P2[], s: Surf, seed: number): void => { const p = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ShapeGeometry(p), q = g.getAttribute('position'); for (let i = 0; i < q.count; i++) q.setZ(i, 0.035 * Math.sin(q.getX(i) * 9 + seed) * Math.min(1, -q.getY(i) * 2)); g.computeVertexNormals(); b.add(g, s); };
  const sheet = (b: Bag, w: number, h: number, s: Surf, seed: number): void => { const g = new THREE.PlaneGeometry(w, h, 8, 4).translate(0, -h / 2, 0), q = g.getAttribute('position'); for (let i = 0; i < q.count; i++) { const v = -q.getY(i) / h; q.setZ(i, 0.06 * v * Math.sin(q.getX(i) * 7 + seed + v * 1.5)); } g.computeVertexNormals(); b.add(g, s); };
  return [
    (b, s) => cloth(b, [[-0.21, 0], [-0.08, 0], [0, -0.05], [0.08, 0], [0.21, 0], [0.4, -0.4], [0.29, -0.46], [0.2, -0.25], [0.21, -0.66], [-0.21, -0.66], [-0.2, -0.25], [-0.29, -0.46], [-0.4, -0.4]], s, 1),
    (b, s) => sheet(b, 1.3, 1.0, s, 2), (b, s) => sheet(b, 0.5, 0.8, s, 4),
    (b, s) => cloth(b, [[-0.19, 0], [0.19, 0], [0.22, -0.92], [0.06, -0.94], [0, -0.35], [-0.06, -0.94], [-0.22, -0.92]], s, 3),
    (b, s) => { for (const x of [-0.07, 0.07]) b.add(rod([x, 0, 0], [x, -0.2, 0], 0.035, 6).scale(1, 1, 0.35), s); },
  ];
})();
