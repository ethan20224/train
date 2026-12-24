import * as THREE from 'three';
import type { P2 } from '../../../concourse/geo';
import { PAT, plate, turn, type Surf } from '../bag';
import { DAY_PANEL } from '../daylight/panel';
import { rounded } from './geo';
import { G, LAMP, atHome } from '../lodge/finish';
import { Lodge } from '../lodge/kit';
import { text } from '../print';
import type { Kit, P3 } from '../rooms/kit';

/**
 * What the citadel's spaces are built from, on top of the refuge's own kit (rooms/kit.ts, lodge/kit.ts): curved skins, ribs, arches, bodies with rounded
 * corners, glass walls, rock worked with a pick. Everything runs in a worker; heights here are world heights unless a frame is open.
 */
export class Citadel extends Lodge {
  constructor(name: string, sheet: number, seed: number) { super(name, sheet, seed); this.bag.finish = atHome; }
}
export const WHITE: Surf = { c: [0.78, 0.74, 0.665], r: 0.86, m: 0, p: PAT.stone }, SAGE: Surf = { c: [0.23, 0.31, 0.215], r: 0.3, m: 0, p: PAT.paint }, STEEL: Surf = { c: [0.56, 0.56, 0.535], r: 0.34, m: 0.92, p: PAT.paint }, SAGE_DARK: Surf = { c: [0.085, 0.125, 0.09], r: 0.34, m: 0.1, p: PAT.paint };
export { handAt, rounded } from './geo';
export type Fn = (u: number, v: number) => P3;

/** A smooth skin over a grid of nu x nv: `at(u, v)` for u, v in 0..1; `uv` in metres. Seen from both sides. */
export function patch(k: Kit, nu: number, nv: number, at: Fn, s: Surf, uv: (u: number, v: number) => readonly [number, number] = (u, v) => [u, v]): void {
  const pos: number[] = [], t: number[] = [], id: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...at(i / nu, j / nv)); t.push(...uv(i / nu, j / nv)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; id.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(id); g.computeVertexNormals(); k.add(g, s, 0, 0, 0, 0, 0, 0, 'keep');
}
export type V = readonly [number, number, number];
/** Outline of a rib or moulding: across it, and how far it stands out; corners eased by `e`. */
export const block2 = (w: number, d: number, e = 0.03, back = -0.02): P2[] => [[-w / 2, back], [-w / 2, d - e], [-w / 2 + e * 0.3, d - e * 0.3], [-w / 2 + e, d], [w / 2 - e, d], [w / 2 - e * 0.3, d - e * 0.3], [w / 2, d - e], [w / 2, back]];
export const roll = (r: number, n = 9): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => [-r * Math.cos((Math.PI * i) / n), r * Math.sin((Math.PI * i) / n)]);
/** Sweeps an outline along points: `out` = the way it stands out at each, `side` = across it. Flat faces stay flat. */
export function mould(k: Kit, pts: readonly V[], out: (i: number) => V, side: (i: number) => V, shape: readonly P2[], s: Surf): void {
  const pos: number[] = [], uv: number[] = [], nor: number[] = []; let len = 0; const L = pts.map((p, i) => (i ? (len += Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1], p[2] - pts[i - 1]![2])) : 0));
  const at = (i: number, q: P2): V => { const p = pts[i]!, o = out(i), a = side(i); return [p[0] + a[0] * q[0] + o[0] * q[1], p[1] + a[1] * q[0] + o[1] * q[1], p[2] + a[2] * q[0] + o[2] * q[1]]; };
  const seg = shape.slice(0, -1).map((a, j) => { const b = shape[j + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l, l] as const; }), soft = (j: number, d: number): readonly [number, number] => { const a = seg[j]!, b = seg[j + d]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.35 || (a[2] > 0.08 && b[2] > 0.08)) return [a[0], a[1]]; const w = a[2] > 0.08 ? [a[0], a[1]] : b[2] > 0.08 ? [b[0], b[1]] : [a[0] + b[0], a[1] + b[1]], l = Math.hypot(w[0]!, w[1]!); return [w[0]! / l, w[1]! / l]; };
  const N = (i: number, n: readonly [number, number]): V => { const o = out(i), a = side(i); return [a[0] * n[0] + o[0] * n[1], a[1] * n[0] + o[1] * n[1], a[2] * n[0] + o[2] * n[1]]; }; let v = 0;
  for (let j = 0; j + 1 < shape.length; j++) { const v1 = v + seg[j]![2], n0 = soft(j, -1), n1 = soft(j, 1); for (let i = 0; i + 1 < pts.length; i++) { const A = at(i, shape[j]!), B = at(i + 1, shape[j]!), C = at(i + 1, shape[j + 1]!), D = at(i, shape[j + 1]!); pos.push(...A, ...B, ...C, ...A, ...C, ...D); nor.push(...N(i, n0), ...N(i + 1, n0), ...N(i + 1, n1), ...N(i, n0), ...N(i + 1, n1), ...N(i, n1)); uv.push(L[i]!, v, L[i + 1]!, v, L[i + 1]!, v1, L[i]!, v, L[i + 1]!, v1, L[i]!, v1); } v = v1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); k.add(g, s, 0, 0, 0, 0, 0, 0, 'keep');
}
/** Points of an oval arch in its own plane: from (-half, spring) over (0, crown) to (half, spring); `legs`: down to the floor on both sides. `n`: 2 = ellipse, more = squarer. */
export function arch(half: number, spring: number, crown: number, seg = 24, legs = true, n = 2): P2[] { const p: P2[] = legs ? [[-half, 0]] : []; for (let i = 0; i <= seg; i++) { const a = Math.PI * (1 - i / seg), c = Math.cos(a), s = Math.sin(a); p.push([half * Math.sign(c) * Math.abs(c) ** (2 / n), spring + (crown - spring) * Math.abs(s) ** (2 / n)]); } if (legs) p.push([half, 0]); return p; }
/** Way out of an arch's own outline at each of its points (into the opening). */
export const inward = (p: readonly P2[]): P2[] => p.map((_, i) => { const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });

/**
 * An arched way through a wall, in the wall's frame (x along it, y up from the floor, +z into the room), centred on the origin: closes the corners of a
 * square hole `w` x `h`, lines the opening `depth` deep behind the wall, and puts a moulding round it.
 */
export function archway(k: Kit, w: number, h: number, depth: number, o: { spring?: number; n?: number; wall: Surf; lining: Surf; trim: Surf; trimW?: number; trimD?: number; foot?: Surf; floor?: Surf; seg?: number }): void {
  const sp = o.spring ?? h - w / 2, pts = arch(w / 2 - 0.001, sp, h - 0.001, o.seg ?? 28, true, o.n ?? 2), top = pts.slice(1, -1), inn = inward(pts), W = o.trimW ?? 0.2;
  k.add(new THREE.ShapeGeometry(new THREE.Shape([[-w / 2, sp], ...top, [w / 2, sp], [w / 2, h + 0.004], [-w / 2, h + 0.004]].map(([x, y]) => new THREE.Vector2(x!, y!)))), o.wall, 0, 0, 0, 0, 0, 0, 'keep');
  patch(k, pts.length - 1, 1, (u, v) => { const q = pts[Math.round(u * (pts.length - 1))]!; return [q[0], q[1], -depth * v]; }, o.lining, (u, v) => [u * (2 * sp + 2.6), v * depth]);
  mould(k, pts.map(([x, y], i): V => [x - inn[i]![0] * W * 0.5, y - inn[i]![1] * W * 0.5, 0]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], block2(W, o.trimD ?? 0.05, 0.012), o.trim);
  if (o.foot) for (const s of [-1, 1]) k.box(s * (w / 2 - 0.004), 0, -0.02, s * (w / 2 + W + 0.03), 0.34, (o.trimD ?? 0.05) + 0.03, o.foot, 0.012);
  if (o.floor) k.face([-w / 2, 0.003, 0.002], [w / 2, 0.003, 0.002], [w / 2, 0.003, -depth], [-w / 2, 0.003, -depth], o.floor);
}

export interface Window2 { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; readonly r?: number }
/**
 * Straight piece of a pavilion's wall in the current frame: x from a to b, y from 0 to h, `t` thick behind the plane z = 0; openings with rounded corners,
 * framed in steel. Doorways are openings with y0 = 0.
 */
export function wall(k: Kit, a: number, b: number, h: number, t: number, out: Surf, inn: Surf, openings: readonly Window2[] = [], frame: Surf | null = STEEL): void {
  const holes = openings.map((o): P2[] => (o.y0 <= 0 ? [[o.x0, -0.001], [o.x1, -0.001], ...rounded(o.x0, 0, o.x1, o.y1, o.r ?? 0.12).filter(([, y]) => y > o.y1 - (o.r ?? 0.12) - 1e-6)] : rounded(o.x0, o.y0, o.x1, o.y1, o.r ?? 0.12)));
  const doors = holes.filter((_, i) => openings[i]!.y0 <= 0), wins = holes.filter((_, i) => openings[i]!.y0 > 0), outline: P2[] = [[a, 0]]; for (const d of [...doors].sort((p, q) => p[0]![0] - q[0]![0])) { const up = d.slice(2); outline.push([d[0]![0], 0], ...[...up].reverse(), [d[1]![0], 0]); } outline.push([b, 0], [b, h], [a, h]);
  const face2 = (z: number, s: Surf): void => { const sh = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))); for (const w of wins) sh.holes.push(new THREE.Path(w.map(([x, y]) => new THREE.Vector2(x, y)))); k.add(new THREE.ShapeGeometry(sh, 6), s, 0, 0, z, 0, 0, 0, 'keep'); };
  face2(0, out); face2(-t, inn);
  holes.forEach((p, i) => { const door = openings[i]!.y0 <= 0, pts = door ? p.slice(1).concat([p[0]!]) : [...p, p[0]!]; // reveals, then a slim steel frame on both faces
    patch(k, pts.length - 1, 1, (u, v) => { const q = pts[Math.round(u * (pts.length - 1))]!; return [q[0], Math.max(0, q[1]), -t * v]; }, frame ?? out, (u, v) => [u * 3, v * t]);
    if (frame) for (const [z, d] of [[0, 1], [-t, -1]] as const) { const inw = inward(pts); mould(k, pts.map(([x, y]): V => [x, Math.max(0, y), z]), () => [0, 0, d], (q) => [inw[q]![0], inw[q]![1], 0], block2(0.07, 0.022, 0.006), frame); } });
}
/** Upright skin bent round a corner: radius r about (cx, cz), from angle a0 to a1 (0 = +x, a quarter turn = +z), between two heights. */
export function bend(k: Kit, cx: number, cz: number, r: number, a0: number, a1: number, y0: number, y1: number, s: Surf, seg = 8): void { patch(k, seg, 1, (u, v) => { const a = a0 + (a1 - a0) * u; return [cx + r * Math.cos(a), y0 + (y1 - y0) * v, cz + r * Math.sin(a)]; }, s, (u, v) => [u * Math.abs(a1 - a0) * r, y0 + (y1 - y0) * v]); }

/** Flat floor, uv in world metres; `holes` are left out: [x0, x1, z0, z1]. */
export function ground(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, s: Surf, holes: ReadonlyArray<readonly [number, number, number, number]> = []): void {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[1]])])].filter((x) => x >= x0 && x <= x1).sort((a, b) => a - b), zs = [...new Set([z0, z1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((z) => z >= z0 && z <= z1).sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) { const [a, b, c, d] = [xs[i]!, xs[i + 1]!, zs[j]!, zs[j + 1]!], mx = (a + b) / 2, mz = (c + d) / 2; if (holes.some((h) => mx > h[0] && mx < h[1] && mz > h[2] && mz < h[3])) continue; k.face([a, y, d], [b, y, d], [b, y, c], [a, y, c], s, a, -d); }
}
/** Straight flight of `n` steps with closed risers in the frame at its foot: climbs along +x, `w` wide about z = 0. */
export function steps(k: Kit, len: number, rise: number, w: number, n: number, tread: Surf, nose: Surf, under: Surf | null): void {
  const g = len / n, h = rise / n, pts: P2[] = [[0, 0]]; for (let i = 0; i < n; i++) pts.push([i * g, (i + 1) * h], [(i + 1) * g, (i + 1) * h]); if (under) pts.push([len, rise - 0.34], [0.32, -0.02]); else pts.push([len, -0.3], [0, -0.3]);
  k.add(plate(pts, w, 0).translate(0, 0, -w / 2), tread); for (let i = 0; i < n; i++) k.box(i * g - 0.012, (i + 1) * h - 0.028, -w / 2 + 0.02, i * g + 0.05, (i + 1) * h + 0.004, w / 2 - 0.02, nose, 0.003);
  if (under) for (const s of [-1, 1]) k.add(plate([[-0.06, -0.02], [0.3, -0.06], [len + 0.02, rise - 0.4], [len + 0.02, rise + 0.03], [0.02, h + 0.03], [-0.06, 0.03]], 0.05, 0.008), under, 0, 0, s * (w / 2) + (s > 0 ? 0 : -0.05));
}
/** Railing through points (its foot): posts, a round handrail and either rods or glass between. */
export function railing(k: Kit, pts: readonly V[], o: { h?: number; post?: Surf; hand?: Surf; bar?: Surf; pitch?: number; bars?: boolean } = {}): void {
  const h = o.h ?? 1.02, post = o.post ?? SAGE_DARK, hand = o.hand ?? G.oakS, bar = o.bar ?? STEEL; k.pipe(pts.map(([x, y, z]) => [x, y + h, z] as const), 0.027, hand, 0.08, 10);
  for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i]!, b = pts[i + 1]!, L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / (o.pitch ?? 1.15))), at = (t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; if (L < 0.02) continue;
    for (let q = i ? 1 : 0; q <= n; q++) { const [x, y, z] = at(q / n); k.rod([x, y, z], [x, y + h - 0.02, z], 0.016, post, 8); }
    if (o.bars !== false) for (const f of [0.14, 0.3, 0.46, 0.62, 0.78]) k.rod([a[0], a[1] + h * f, a[2]], [b[0], b[1] + h * f, b[2]], 0.0065, bar, 6); }
}
/** Opal globe on a stem or a chain: warm, seen from everywhere. (x, y, z) its middle. */
export function globe(k: Citadel, x: number, y: number, z: number, r: number, top: number, power: number, o: { reach?: number; e?: number } = {}): void {
  k.add(new THREE.SphereGeometry(r, 24, 16), { c: [1, 0.8, 0.56], r: 0.3, m: 0, e: o.e ?? 2.1, p: PAT.lit }, x, y, z); k.turn([[r * 0.42, r * 0.92], [r * 0.5, r * 0.86], [r * 0.46, r * 1.06], [0.03, r * 1.24], [0.014, r * 1.3]], G.brass, x, y, z, 20); k.rod([x, y + r * 1.2, z], [x, top, z], 0.009, G.brass, 7); k.turn([[0.06, 0], [0.055, -0.02], [0.016, -0.06]], G.brass, x, top, z, 16);
  if (power > 0) k.lamp(x, y - r * 0.4, z, power, { reach: o.reach ?? 7, color: LAMP });
}
/** Ceiling panel that is the day, in the current frame: w along x, h along y, facing +z, in a steel tray. */
export function dayPanel(k: Kit, w: number, h: number, gain = 2.6): void {
  const pts = rounded(-w / 2, -h / 2, w / 2, h / 2, Math.min(w, h) * 0.2, 5), g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), 4); k.add(g, { c: [w / 2, h / 2, gain], r: 0.3, m: 0, p: DAY_PANEL }, 0, 0, 0.03, 0, 0, 0, 'keep');
  const c = [...pts, pts[0]!], inn = inward(c); mould(k, c.map(([x, y]): V => [x, y, 0]), () => [0, 0, 1], (i) => [inn[i]![0], inn[i]![1], 0], block2(0.09, 0.075, 0.02), WHITE); for (const x of w > 1.2 ? [-w / 6, w / 6] : []) k.box(x - 0.008, -h / 2, 0.028, x + 0.008, h / 2, 0.044, STEEL, 0.002);
}

// ---- rock ----------------------------------------------------------------------------------------------------------------------------------
const h3 = (x: number, y: number, z: number): number => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth noise, about 0..1. */
export function noise3(x: number, y: number, z: number): number { const i = Math.floor(x), j = Math.floor(y), l = Math.floor(z), f = (t: number): number => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - l), m = (a: number, b: number, t: number): number => a + (b - a) * t; return m(m(m(h3(i, j, l), h3(i + 1, j, l), u), m(h3(i, j + 1, l), h3(i + 1, j + 1, l), u), v), m(m(h3(i, j, l + 1), h3(i + 1, j, l + 1), u), m(h3(i, j + 1, l + 1), h3(i + 1, j + 1, l + 1), u), v), w); }
/** Limestone the way a pick leaves it: big swells, facets, short strokes that all run one way (the strokes are the pattern's). */
export const ROCK: Surf = { c: [0.5, 0.42, 0.31], r: 0.9, m: 0, p: 72 };
/** Skin of worked rock: `at` gives the smooth surface, `out` the way into the room; it is pushed about by up to `deep` metres. */
export function rock(k: Kit, nu: number, nv: number, at: Fn, out: Fn, deep: number, uv: (u: number, v: number) => readonly [number, number], s: Surf = ROCK, hold: (u: number, v: number) => number = () => 1): void {
  patch(k, nu, nv, (u, v) => { const p = at(u, v), n = out(u, v), a = noise3(p[0] * 0.55, p[1] * 0.55, p[2] * 0.55), b = noise3(p[0] * 1.7 + 9, p[1] * 1.7, p[2] * 1.7), c = noise3(p[0] * 4.3, p[1] * 4.3 + 5, p[2] * 4.3), d = deep * hold(u, v) * (0.9 * (a - 0.5) + 0.45 * (b - 0.5) + 0.18 * (c - 0.5)); return [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d]; }, s, uv);
}
/** Gauge without its hand (the hand moves: a space's index.ts turns it). Facing +z on the plane z. */
export function gauge(k: Citadel, x: number, y: number, z: number, r: number, lab: string, red = 0.8, bezel: Surf = G.brass): void {
  k.many(`gauge${bezel.c[0].toFixed(2)}`, (b) => b.add(turn([[1.16, 0], [1.2, 0.1], [1.16, 0.3], [1.0, 0.34], [0.99, 0.12]], 28).rotateX(Math.PI / 2), bezel), x, y, z, 0, [1, 1, 1], 0, 0, [r, r, r]);
  k.print(2 * r, 2 * r, 420, (g, w) => { const c = w / 2; g.fillStyle = '#efe6cd'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill(); g.strokeStyle = '#a3301c'; g.lineWidth = w * 0.045; g.beginPath(); g.arc(c, c, c * 0.8, Math.PI * (0.8 + 1.4 * red), Math.PI * 2.2); g.stroke(); g.strokeStyle = '#17120d'; for (let q = 0; q <= 20; q++) { const a = Math.PI * (0.8 + (1.4 * q) / 20), l = q % 5 ? 0.1 : 0.2; g.lineWidth = w * (q % 5 ? 0.01 : 0.022); g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.86, c + Math.sin(a) * c * 0.86); g.lineTo(c + Math.cos(a) * c * (0.86 - l), c + Math.sin(a) * c * (0.86 - l)); g.stroke(); } text(g, lab, c, c * 1.46, c * 0.22, '#17120d', { max: c * 1.15 }); }, x, y, z + r * 0.14, 0, 0, 0, `gauge${lab}${red}`, { r: 0.22 });
}
