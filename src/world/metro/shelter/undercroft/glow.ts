import * as THREE from 'three';
import type { Citadel } from '../citadel/kit';
import { LAMP } from '../lodge/finish';
import { CAVE, DAYLIT, LANTERN } from './patterns';
import { WIRES, onWire, type P3 } from './plan';
import { SKY } from './shape';

/**
 * Light that is worked out where the cave is built. Every lantern and lit window is noted down; when a piece is done, each corner of its stone gets what
 * reaches it from all of them, written into the emission channel (patterns.ts reads it). The same lights go into the baked bounce as `glows`.
 */
export interface Spark { readonly p: P3; readonly power: number; readonly reach: number; /** shines to one side only */ readonly to?: P3 }
const lit = new WeakMap<Citadel, Spark[]>();
export const sparksOf = (k: Citadel): Spark[] => { let s = lit.get(k); if (!s) lit.set(k, (s = [])); return s; };
/** Notes a light at a point of the current frame. `bounce`: it joins the baked bounce of the piece as well. */
export function spark(k: Citadel, x: number, y: number, z: number, power: number, reach = 5, o: { bounce?: boolean; to?: P3 } = {}): void {
  const p = k.world(x, y, z); let to: P3 | undefined; if (o.to) { const q = k.world(x + o.to[0], y + o.to[1], z + o.to[2]); to = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; } sparksOf(k).push({ p, power, reach, ...(to ? { to } : {}) });
  if (o.bounce !== false) k.glows.push({ a: p, color: LAMP, power: power * 0.3, reach: Math.min(reach, 3.4) });
}
/** The lanterns on the wires: every piece is lit by them. */
export const strung = (): Spark[] => WIRES.flatMap((w) => Array.from({ length: w[3] }, (_, i): Spark => ({ p: onWire(w, (i + 1) / (w[3] + 1)), power: 7, reach: 13 })));

const STONE = new Set<number>([CAVE.rock, CAVE.front, CAVE.paving, CAVE.ashlar]);
/** Writes the light of all noted sparks into the stone of a piece. Call last. */
export function kindle(k: Citadel, more: readonly Spark[] = []): void {
  const g = k.bag.geometry(), P = g.getAttribute('position').array as Float32Array, N = g.getAttribute('normal').array as Float32Array, S = g.getAttribute('aSurf').array as Float32Array, all = [...sparksOf(k), ...more], cell = 4, grid = new Map<string, Spark[]>();
  for (const s of all) { const a = s.p.map((v) => Math.floor((v - s.reach) / cell)), b = s.p.map((v) => Math.floor((v + s.reach) / cell)); for (let i = a[0]!; i <= b[0]!; i++) for (let j = a[1]!; j <= b[1]!; j++) for (let l = a[2]!; l <= b[2]!; l++) { const q = `${i},${j},${l}`; (grid.get(q) ?? grid.set(q, []).get(q)!).push(s); } }
  for (let i = 0; i < P.length / 3; i++) {
    if (!STONE.has(Math.floor(S[i * 4 + 2]! + 0.1))) continue; const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!, near = grid.get(`${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`); let e = 0;
    if (near) for (const s of near) { const dx = s.p[0] - x, dy = s.p[1] - y, dz = s.p[2] - z, d2 = dx * dx + dy * dy + dz * dz, w = 1 - d2 / (s.reach * s.reach); if (w <= 0) continue; const d = Math.sqrt(d2) + 1e-4, n = (dx * N[i * 3]! + dy * N[i * 3 + 1]! + dz * N[i * 3 + 2]!) / d, c = 0.1 + 0.9 * n; if (c <= 0) continue; let side = 1; if (s.to) side = Math.max(0, -(dx * s.to[0] + dy * s.to[1] + dz * s.to[2]) / d) ** 0.7; e += (s.power * c * w * w * side) / (d2 + 0.16); }
    S[i * 4 + 3] = LANTERN.full * Math.sqrt(Math.min(1, (e * 0.3183) / LANTERN.gain));
  }
  k.bag.take(g);
}
/** The day on the vault: what of the opening each corner of the rock can see, and what the town below throws back up. */
export function daylit(k: Citadel): void {
  const g = k.bag.geometry(), P = g.getAttribute('position').array as Float32Array, N = g.getAttribute('normal').array as Float32Array, S = g.getAttribute('aSurf').array as Float32Array, spots: Array<readonly [number, number]> = []; for (let i = 0; i < 40; i++) { const r = Math.sqrt((i + 0.5) / 40), a = i * 2.39996; spots.push([SKY.x + r * SKY.a * 0.96 * Math.cos(a), SKY.z + r * SKY.b * 0.96 * Math.sin(a)]); }
  const patchArea = (Math.PI * SKY.a * SKY.b) / spots.length, n = new THREE.Vector3();
  for (let i = 0; i < P.length / 3; i++) {
    if (Math.floor(S[i * 4 + 2]! + 0.1) !== CAVE.vault) continue; n.set(N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!); let sky = 0, up = 0; const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
    for (const [sx, sz] of spots) { for (const [sy, k2] of [[SKY.y + 0.9, 1], [SKY.y - 17, 0.2]] as const) { const dx = sx - x, dy = sy - y, dz = sz - z, d2 = dx * dx + dy * dy + dz * dz + 0.6, d = Math.sqrt(d2), c = Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / d), cs = Math.abs(dy) / d; if (k2 === 1) sky += (c * cs * patchArea) / (Math.PI * d2); else up += (k2 * c * cs * patchArea) / (Math.PI * d2); } }
    S[i * 4 + 3] = LANTERN.full * Math.sqrt(Math.min(1, (Math.min(0.9, sky) * 2.0 + up * 4.2 + 0.07) / DAYLIT.gain));
  }
  k.bag.take(g);
}
