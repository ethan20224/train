import { hallVersion } from '../../core/hallVersion';

/**
 * Pure-data prop layout (no three.js) so that obstacles.ts and the renderer share ONE source of truth.
 */
export interface BenchPlacement {
  /** centre of the bench footprint */
  x: number;
  z: number;
  /** direction the sitter faces: +1 = +x, -1 = -x */
  facing: 1 | -1;
}

export const BENCH = {
  length: 3.4,
  depth: 0.62,
} as const;

const BAYS = [14, 26, 38, 50, 62, 74, 86] as const;

/** Phase 4 hotel: the two blind bays that carry a small armchair group per side skip their wall benches. */
const ARMCHAIR_BAYS = [38, 62] as const;

/**
 * Wall benches (backs to the pilastered wall), two per bay, both sides, set 0.14 m in from the plinth because the walnut
 * wainscot (src/world/hotel/hallDado.ts) now clads it. Bays 38 / 62 carry the hotel's armchair groups instead; the
 * back-to-back aisle benches are gone.
 */
export function benchPlacements(): BenchPlacement[] {
  const out: BenchPlacement[] = [];
  for (const side of [-1, 1] as const) {
    for (const c of BAYS) {
      if ((ARMCHAIR_BAYS as readonly number[]).includes(c)) continue;
      // grand: bay 50 hosts the sunlit side-wall writing table + bench nooks under the arched windows
      if (hallVersion === 'grand' && c === 50) continue;
      for (const dz of [-1.9, 1.9]) {
        out.push({ x: side * 29.2, z: c + dz, facing: side < 0 ? 1 : -1 });
      }
    }
  }
  return out;
}

export interface Circle {
  x: number;
  z: number;
  r: number;
}

/** Row of circles covering a bench footprint (length along z). */
function benchCircles(b: BenchPlacement): Circle[] {
  const r = BENCH.depth / 2 + 0.06;
  const n = Math.ceil(BENCH.length / (r * 1.0));
  const out: Circle[] = [];
  for (let i = 0; i < n; i++) {
    const t = -BENCH.length / 2 + r * 0.6 + ((BENCH.length - r * 1.2) * i) / (n - 1);
    out.push({ x: b.x, z: b.z + t, r });
  }
  return out;
}

export const STANCHION_POSTS: ReadonlyArray<{ x: number; z: number; group: number }> = (() => {
  if (hallVersion === 'grand') return [];
  const out: Array<{ x: number; z: number; group: number }> = [];
  for (const [gi, side] of ([-1, 1] as const).entries()) {
    for (let i = 0; i < 4; i++) out.push({ x: side * 13.2, z: 23 + i * 1.9, group: gi });
  }
  return out;
})();

/** Torchere positions (shared with concourse fixtures). */
export const TORCHERES: ReadonlyArray<readonly [number, number]> = [[-11.1, 21.0], [11.1, 21.0]];

export function propObstacles(): Circle[] {
  const out: Circle[] = [];
  for (const b of benchPlacements()) out.push(...benchCircles(b));
  for (const p of STANCHION_POSTS) out.push({ x: p.x, z: p.z, r: 0.2 });
  for (const [x, z] of TORCHERES) out.push({ x, z, r: 0.5 });
  return out;
}
