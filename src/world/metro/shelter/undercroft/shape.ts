import { K, T2, T3, type P3 } from './plan';

/** Shape of the cave (pure; the build and what moves at runtime share it): walls that lean in as they rise, up to an opening that is always day. */
/** The opening: middle, half axes, height of its rim, and how far the light bends up behind it. */
export const SKY = { x: 85, z: 4.5, a: 10.4, b: 16.6, y: T2 + 13.7, rise: 2.2 } as const;
const cx = (K.x0 + K.x1) / 2, cz = (K.z0 + K.z1) / 2, A = (K.x1 - K.x0) / 2 + 0.06, B = (K.z1 - K.z0) / 2 + 0.06, R = 6.5;
/** Foot of the vault's skin, hidden behind the highest fronts, and where it starts to lean. */
export const SPRINGING = { foot: T2 + 2.6, lean: T3 + 3.2 } as const;
/** Point of the cave's plan at u (0..1, once round): a rounded rectangle, and the way out of it. */
export function rim(u: number): { x: number; z: number; nx: number; nz: number } {
  const s1 = 2 * (B - R), s2 = 2 * (A - R), q = (Math.PI / 2) * R, L = 2 * s1 + 2 * s2 + 4 * q; let s = (((u % 1) + 1) % 1) * L; const sides: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [[A, -(B - R), 0, 1, s1, 1, 0], [A - R, B, -1, 0, s2, 0, 1], [-A, B - R, 0, -1, s1, -1, 0], [-(A - R), -B, 1, 0, s2, 0, -1]], corners = [[A - R, B - R, 0], [-(A - R), B - R, Math.PI / 2], [-(A - R), -(B - R), Math.PI], [A - R, -(B - R), 1.5 * Math.PI]] as const;
  for (let i = 0; i < 4; i++) { const [x, z, dx, dz, l, nx, nz] = sides[i]!; if (s <= l) return { x: cx + x + dx * s, z: cz + z + dz * s, nx, nz }; s -= l; if (s <= q) { const [ax, az, a0] = corners[i]!, a = a0 + s / R; return { x: cx + ax + R * Math.cos(a), z: cz + az + R * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) }; } s -= q; }
  return { x: cx + A, z: cz - (B - R), nx: 1, nz: 0 };
}
/** Point of the vault at u round and v up (0 = foot, 1 = the rim of the sky), before the rock is roughened; `out` is the way into the cave. */
export function vault(u: number, v: number): { p: P3; out: P3 } {
  const q = rim(u), k = 0.2; if (v < k) { const t = v / k; return { p: [q.x, SPRINGING.foot + (SPRINGING.lean - SPRINGING.foot) * t, q.z], out: [-q.nx, 0, -q.nz] }; }
  const th = ((v - k) / (1 - k)) * (Math.PI / 2), c = Math.cos(th), s = Math.sin(th), a = Math.atan2((q.z - cz) / B, (q.x - cx) / A), sx = SKY.x + SKY.a * Math.cos(a), sz = SKY.z + SKY.b * Math.sin(a), m = 1 - c ** 0.82, y = SPRINGING.lean + (SKY.y - SPRINGING.lean) * s ** 0.8;
  const ix = q.x + (sx - q.x) * m, iz = q.z + (sz - q.z) * m, l = Math.hypot(-q.nx * c, -s, -q.nz * c) || 1; return { p: [ix, y, iz], out: [(-q.nx * c) / l, -s / l, (-q.nz * c) / l] };
}
