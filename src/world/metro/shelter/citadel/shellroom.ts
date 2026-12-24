import type { Surf } from '../bag';
import { G, LAMP } from '../lodge/finish';
import type { Foot } from './nav';
import { dayPanel, ground, type Citadel } from './kit';
import * as THREE from 'three';

/** A plain walkable box of the right size, to stand in for a space until it is built: floor, four walls, a lid with one day panel, and the footprints of what will stand there. */
export function shellRoom(k: Citadel, r: { x0: number; x1: number; z0: number; z1: number; h: number; y: number }, o: { wall: Surf; floor: Surf; feet?: readonly Foot[]; gaps?: ReadonlyArray<readonly ['x0' | 'x1' | 'z0' | 'z1', number, number, number, number]>; power?: number }): void {
  const y0 = r.y, y1 = r.y + r.h; k.mood = { ambient: [1.5, 1.25, 0.95], haze: [0.04, 0.032, 0.022, 0.004] }; ground(k, r.x0, r.x1, r.z0, r.z1, y0, o.floor); k.face([r.x0, y1, r.z0], [r.x1, y1, r.z0], [r.x1, y1, r.z1], [r.x0, y1, r.z1], o.wall);
  for (const s of ['x0', 'x1', 'z0', 'z1'] as const) { const x = s[0] === 'x', [a, b] = x ? [r.z0, r.z1] : [r.x0, r.x1], c = r[s], g = (o.gaps ?? []).filter((q) => q[0] === s), us = [...new Set([a, b, ...g.flatMap((q) => [q[1], q[2]])])].sort((p, q) => p - q), P = (u: number, v: number): [number, number, number] => (x ? [c, v, u] : [u, v, c]); for (let i = 0; i + 1 < us.length; i++) { const [p, q] = [us[i]!, us[i + 1]!], h = g.find((e) => (p + q) / 2 > e[1] && (p + q) / 2 < e[2]); if (!h) k.face(P(p, y0), P(q, y0), P(q, y1), P(p, y1), o.wall, p); else { if (h[3] > y0 + 0.01) k.face(P(p, y0), P(q, y0), P(q, h[3]), P(p, h[3]), o.wall, p); k.face(P(p, h[4]), P(q, h[4]), P(q, y1), P(p, y1), o.wall, p); } } }
  for (const f of o.feet ?? []) k.box(f.x0, y0, f.z0, f.x1, y0 + 0.35, f.z1, G.stone, 0.03); const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2; k.at(cx, y1 - 0.02, cz, 0, () => k.tilt(new THREE.Matrix4().makeRotationX(Math.PI / 2), () => dayPanel(k, Math.min(12, (r.x1 - r.x0) * 0.4), Math.min(8, (r.z1 - r.z0) * 0.4), 2.4)));
  const l = (r.x1 - r.x0) * 0.3, p = o.power ?? r.h * r.h * 4; k.lamps.push({ a: [cx - l, y1 - 1.4, cz], b: [cx + l, y1 - 1.4, cz], color: [1, 0.96, 0.9], power: p, reach: r.h * 2.4, cut: 0.04, sky: true }, { a: [cx - l, y0 + 3, cz], b: [cx + l, y0 + 3, cz], color: LAMP, power: 14, reach: 14 });
}
