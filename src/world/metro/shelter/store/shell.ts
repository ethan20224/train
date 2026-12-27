import type { P2 } from '../../../concourse/geo';
import { archway, ground, inward, mould, patch, rock, type Citadel, type V } from '../citadel/kit';
import { DAY_PANEL } from '../daylight/panel';
import { G } from '../lodge/finish';
import { HALLS } from '../greatLock/plan';
import { DECK, FLOOR, GALV, OCHRE, WHITEWASH } from './finish';
import { CRANE, RIBS, S, SEALED, SEALED_H, SEALED_W, VAULT, roofY } from './plan';

/** Floor, walls of worked rock and the steel vault over them, a stretch at a time: the front, the racks and the back are three pieces that share this. */
const Q = Math.PI / 2;
/** Points across the vault from the low wall to the high one: z, height over the floor. */
const across = (n: number, a = S.z0, b = S.z1): Array<readonly [number, number]> => Array.from({ length: n + 1 }, (_, i) => { const t = -Math.cos((Math.PI * i) / n), z = (a + b) / 2 + (t * (b - a)) / 2; return [z, roofY(z)] as const; });
const I_BEAM: readonly P2[] = [[-0.045, -0.02], [-0.045, 0.22], [-0.13, 0.225], [-0.13, 0.265], [0.13, 0.265], [0.13, 0.225], [0.045, 0.22], [0.045, -0.02]];

export function hall(k: Citadel, x0: number, x1: number): void {
  k.at(0, S.y, 0, 0, () => {
    ground(k, x0, x1, S.z0, S.z1, 0, FLOOR);
    const arc = across(36), len = [0]; for (let i = 1; i < arc.length; i++) len.push(len[i - 1]! + Math.hypot(arc[i]![0] - arc[i - 1]![0], arc[i]![1] - arc[i - 1]![1]));
    patch(k, Math.max(1, Math.round((x1 - x0) / 6)), 36, (u, v) => { const [z, y] = arc[Math.round(v * 36)]!; return [x0 + (x1 - x0) * u, y, z]; }, DECK, (u, v) => [x0 + (x1 - x0) * u, len[Math.round(v * 36)]!]);
    const nx = Math.max(2, Math.round((x1 - x0) / 0.6)); for (const [z, d] of [[S.z0, 1], [S.z1, -1]] as const) { rock(k, nx, 14, (u, v) => [x0 + (x1 - x0) * u, VAULT.spring * v, z], () => [0, 0, d], 0.3, (u, v) => [x0 + (x1 - x0) * u, VAULT.spring * v], undefined, (_u, v) => Math.min(1, v * 6, (1 - v) * 6)); k.box(x0, VAULT.spring - 0.16, z - 0.02, x1, VAULT.spring + 0.05, z + d * 0.12, GALV, 0.01); }
    // ribs: a rolled beam bent over, standing on the floor behind the racks; tie plates where it turns
    for (const x of RIBS) { if (x < x0 || x > x1) continue; const p: V[] = [[x, 0, S.z0 + 0.03], ...across(30, S.z0 + 0.03, S.z1 - 0.03).map(([z, y]): V => [x, y, z]), [x, 0, S.z1 - 0.03]], inn = inward(p.map(([, y, z]): P2 => [z, y])); mould(k, p, (i) => [0, inn[i]![1], inn[i]![0]], () => [1, 0, 0], I_BEAM, GALV); for (const [z, d] of [[S.z0, 1], [S.z1, -1]] as const) { k.box(x - 0.22, 0, z, x + 0.22, 0.03, z + d * 0.42, GALV, 0.004); k.box(x - 0.17, CRANE.rail - 0.62, z + d * 0.24, x + 0.17, CRANE.rail - 0.42, z + d * 0.62, GALV, 0.008); } }
    // runway of the crane, along both walls
    for (const z of [S.z0 + 0.45, S.z1 - 0.45]) { k.box(x0, CRANE.rail - 0.42, z - 0.13, x1, CRANE.rail - 0.38, z + 0.13, OCHRE, 0.004); k.box(x0, CRANE.rail - 0.38, z - 0.015, x1, CRANE.rail - 0.09, z + 0.015, OCHRE, 0.004); k.box(x0, CRANE.rail - 0.09, z - 0.13, x1, CRANE.rail - 0.05, z + 0.13, OCHRE, 0.004); k.box(x0, CRANE.rail - 0.05, z - 0.03, x1, CRANE.rail, z + 0.03, GALV, 0.004); }
    // lanterns along the crown: glass bent with the vault, the indoor day behind it, in every second bay
    RIBS.forEach((x, i) => { const a = x + 0.75, b = x + VAULT.bay - 0.75, m = (a + b) / 2; if (i % 2 || i > 10 || m < x0 || m > x1) return; const z0 = -0.6, z1 = 4.6, w = b - a, h = z1 - z0, y = (z: number): number => roofY(z) - 0.09;
      patch(k, 4, 10, (u, v) => [a + w * u, y(z0 + h * v), z0 + h * v], { c: [w / 2, h / 2, 1.7], r: 0.3, m: 0, p: DAY_PANEL }, (u, v) => [w * (u - 0.5), h * (v - 0.5)]);
      for (const z of [z0, z1]) k.box(a - 0.09, y(z) - 0.1, z - 0.07, b + 0.09, y(z) + 0.12, z + 0.07, GALV, 0.01); for (let j = 0; j <= 5; j++) { const X = a + (w * j) / 5, e = j === 0 || j === 5, pts = Array.from({ length: 11 }, (_, q): V => { const z = z0 + (h * q) / 10; return [X, y(z), z]; }); mould(k, pts, () => [0, -1, 0], () => [1, 0, 0], e ? [[-0.07, -0.14], [-0.07, 0.09], [0.07, 0.09], [0.07, -0.14]] : [[-0.018, 0], [-0.018, 0.045], [0.018, 0.045], [0.018, 0]], GALV); }
      for (const q of [1, 2, 3, 4]) { const z = z0 + (h * q) / 5; k.box(a, y(z) - 0.035, z - 0.015, b, y(z), z + 0.015, GALV, 0.003); } });
  });
}
/** Rails for the trolley, let into the floor flush. */
export function rails(k: Citadel, x0: number, x1: number): void { for (const z of [2, 3]) { k.box(x0, S.y - 0.02, z - 0.032, x1, S.y + 0.004, z + 0.032, { ...GALV, r: 0.24, c: [0.5, 0.5, 0.49] }, 0.002); k.box(x0, S.y - 0.02, z + (z > 2.5 ? -0.085 : 0.032), x1, S.y + 0.0015, z + (z > 2.5 ? -0.032 : 0.085), { c: [0.02, 0.019, 0.017], r: 0.9, m: 0, p: 0 }, 0.0005); } }

const g0 = HALLS.goods;
export const GATE = { z: 2.5, w: g0.z1 - g0.z0 - 0.9, h: g0.h } as const;
/** Wall of rock across one end, with square openings left in it: [z0, z1, top]. */
function endWall(k: Citadel, x: number, d: 1 | -1, open: ReadonlyArray<readonly [number, number, number]>): void {
  const zs = [...new Set([S.z0, S.z1, ...open.flatMap((o) => [o[0], o[1]])])].sort((a, b) => a - b), near = (z: number, y: number): number => Math.min(1, ...open.map((o) => Math.max(Math.max(o[0] - z, z - o[1], 0), Math.max(y - o[2], 0)) * 2.5), y * 2);
  for (let i = 0; i + 1 < zs.length; i++) { const a = zs[i]!, b = zs[i + 1]!, o = open.find((q) => (a + b) / 2 > q[0] && (a + b) / 2 < q[1]), y0 = o ? o[2] : 0, n = Math.max(2, Math.round((b - a) / 0.45)), at = (u: number, v: number): V => { const z = a + (b - a) * u, top = roofY(z); return [x, y0 + (top - y0) * v, z]; }; rock(k, n, 22, at, () => [d, 0, 0], 0.34, (u, v) => { const p = at(u, v); return [p[2], p[1]]; }, undefined, (u, v) => { const p = at(u, v); return Math.min(near(p[2], p[1]), (1 - v) * 8, i ? (p[2] - a) * 2.5 : 1, i + 2 < zs.length ? (b - p[2]) * 2.5 : 1); }); }
}
export function frontWall(k: Citadel): void {
  k.at(0, S.y, 0, 0, () => {
    const { z, w, h } = GATE; endWall(k, S.x0, 1, [[z - w / 2, z + w / 2, h]]);
    ground(k, 102, S.x0, z - w / 2, z + w / 2, 0, FLOOR); k.at(S.x0, 0, z, Q, () => archway(k, w, h, S.x0 - 102, { spring: 1.9, n: 2.7, wall: WHITEWASH, lining: WHITEWASH, trim: G.stone, trimW: 0.42, trimD: 0.12, foot: G.stone })); k.at(102, 0, z, -Q, () => archway(k, w, h, 0.05, { spring: 1.9, n: 2.7, wall: WHITEWASH, lining: WHITEWASH, trim: G.stone, trimW: 0.02, trimD: 0.004 }));
  });
}
export function backWall(k: Citadel): void {
  k.at(0, S.y, 0, 0, () => endWall(k, S.x1, -1, SEALED.map((q) => [q.z - SEALED_W / 2, q.z + SEALED_W / 2, SEALED_H] as const)));
}
