import { noise3, patch, type Citadel } from '../citadel/kit';
import { daylit } from './glow';
import { VAULT, bush } from './kit';
import { SKY, SPRINGING, rim, vault } from './shape';

/** The cave over the town: rock that leans in from behind the highest fronts to a ragged rim, and hanging green where the day comes in. No lamps: what light it has is worked out here. */
export function roof(k: Citadel): void {
  k.mood = { ambient: [1.9, 1.6, 1.15], haze: [0.05, 0.036, 0.022, 0.0045], env: 0.35 }; const round = 2 * Math.PI * 21;
  const fold = (p: readonly [number, number, number]): number => { const [x, y, z] = p, a = noise3(x * 0.16, y * 0.13 + 3, z * 0.16), b = noise3(x * 0.43 + 9, y * 0.36, z * 0.43), c = noise3(x * 1.15, y * 1.0, z * 1.15 + 5), q = y / 1.35 + 1.6 * a + 0.35 * b, s = q - Math.floor(q); const crag = 1 - Math.abs(2 * noise3(x * 0.3 + 4, y * 0.22, z * 0.3 + 2) - 1); return 4.4 * (a - 0.5) + 2.4 * (b - 0.5) + 0.9 * (c - 0.5) + 2.6 * crag * crag * crag - 0.6 + 0.8 * (s < 0.8 ? s / 0.8 : (1 - s) / 0.2); }; // lumps, and beds that stand out one over another
  const hold = (v: number): number => Math.min(1, Math.max(0, (v - 0.18) * 6)); patch(k, 250, 74, (u, v) => { const { p, out } = vault(u, v), d = fold(p) * hold(v) * (1 - 0.3 * v); return [p[0] + out[0] * d, p[1] + out[1] * d * 0.7, p[2] + out[2] * d]; }, VAULT, (u, v) => [u * round, v * 17]);
  // the lip of the opening, thick as the roof is
  const lip = (u: number, v: number): readonly [number, number, number] => { const { p, out } = vault(u, 1), q = rim(u), d = fold(p) * 0.7, o = 1.1 * v + 0.5 * (noise3(p[0] * 0.8, v * 3, p[2] * 0.8) - 0.5) * v; return [p[0] + out[0] * d + q.nx * o, p[1] + out[1] * d * 0.7 + 3.4 * v, p[2] + out[2] * d + q.nz * o]; }; patch(k, 250, 6, lip, VAULT, (u, v) => [u * 90, v * 3]);
  for (let i = 0; i < 120; i++) { const u = (i + 0.4 * Math.sin(i * 7)) / 120, a = 0.5 + 0.5 * Math.sin(i * 1.7) * Math.sin(i * 0.31 + 1); if (a < 0.52) continue; const { p, out } = vault(u, 0.985), q = rim(u), d = fold(p) * 0.7 + 0.1; bush(k, p[0] + out[0] * d, p[1] + out[1] * d * 0.7, p[2] + out[2] * d, 1.5 + 1.5 * a, 2, Math.atan2(-q.nx, -q.nz), 1.3); }
  daylit(k); void SKY; void SPRINGING;
}
