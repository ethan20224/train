import * as THREE from 'three';
import { farmedLater } from '../core/farm';
import { fillPixels, pixelTexture } from '../core/farm/pixels';

/**
 * Procedural white marble floor (Threshold): 1.2 m slabs with 3 mm joints, soft grey clouds and long drifting veins. One tile is
 * `MARBLE_WHITE.slabs` slabs square; every slab is cut from another part of the same veined block, some of them turned, so neighbours match in
 * character and never repeat. (Poly Haven has no clean white marble: its sets are cliffs, rock and cream or dirty tiles.)
 */
export const MARBLE_WHITE = { slabs: 4, slab: 1.2, joint: 0.003, size: 1536 } as const;

function lattice(seed: number): (x: number, y: number) => number {
  const N = 256, t = new Float32Array(N * N);
  let s = seed >>> 0;
  for (let i = 0; i < t.length; i++) { s = (s + 0x6d2b79f5) >>> 0; let a = Math.imul(s ^ (s >>> 15), s | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61); t[i] = ((a ^ (a >>> 14)) >>> 0) / 4294967296; }
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) * N, y1 = ((yi + 1) & 255) * N;
    const a = t[y0 + x0]!, b = t[y0 + x1]!, c = t[y1 + x0]!, d = t[y1 + x1]!;
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

export function whiteMarblePixels(): Uint8ClampedArray<ArrayBuffer> {
  const { slabs, slab, joint, size } = MARBLE_WHITE, d = new Uint8ClampedArray(size * size * 4);
  const n1 = lattice(17), n2 = lattice(29), n3 = lattice(43), px = (slabs * slab) / size, half = joint / 2;
  /** One family of veins: warped parallel bands (never closed loops), `w` = vein width as a share of the band pitch. */
  const vein = (t: number, w: number): number => { const r = Math.abs(t - Math.floor(t) - 0.5) / w; return r > 5 ? 0 : 1 / (1 + r * r) - 0.0385; };
  for (let sy = 0; sy < slabs; sy++) for (let sx = 0; sx < slabs; sx++) {
    const k = sy * slabs + sx, ox = 7.3 * ((k * 5) % 16), oy = 11.9 * ((k * 11) % 16), turn = k % 3 === 1, mx = k % 2 === 1;
    const x0 = Math.round((sx * size) / slabs), x1 = Math.round(((sx + 1) * size) / slabs), y0 = Math.round((sy * size) / slabs), y1 = Math.round(((sy + 1) * size) / slabs);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const lx = (x - x0 + 0.5) * px, ly = (y - y0 + 0.5) * px;
      let u = mx ? slab - lx : lx, v = ly;
      if (turn) { const t = u; u = v; v = slab - t; }
      u += ox; v += oy;
      // veins drift along one diagonal of the block, bent by two scales of warp
      const wa = n1(u * 1.3, v * 1.3) - 0.5, wb = n2(u * 3.4, v * 3.4) - 0.5;
      const a = u * 0.62 + v * 0.78 + wa * 1.15 + wb * 0.24, b = v * 0.62 - u * 0.78 + wa * 0.7;
      const body = 0.55 * n3(a * 1.1, b * 0.7) + 0.3 * n1(a * 2.7 + 9, b * 1.9) + 0.15 * n2(a * 7, b * 5);
      const bend = 0.62 * (n2(a * 0.9 + 3, b * 0.8) - 0.5) + 0.2 * (n3(a * 3.1, b * 2.7) - 0.5) + 0.06 * (n1(a * 11, b * 9) - 0.5);
      const keep = n3(b * 0.9 + 6, a * 0.45), thin = n1(b * 2.2, a * 1.3 + 8);
      const t = a * 0.8 + bend, m = keep > 0.36 ? (keep - 0.36) / 0.64 : 0;
      const main = vein(t, 0.006 + 0.012 * thin) * (0.35 + 0.65 * m);
      const halo = vein(t + 0.02, 0.07) * m * 0.42;
      const fine = vein(a * 2.3 + b * 0.35 + bend * 2.4 + 0.3, 0.012) * Math.max(0, thin - 0.42) * 1.5;
      let grey = Math.min(1, Math.max(0, body - 0.45) * 0.6 + halo + main * 0.8 + fine * 0.5);
      grey = Math.max(0, grey);
      const grain = (n3(u * 160, v * 160) - 0.5) * 0.012, e = Math.min(lx, ly, slab - lx, slab - ly), j = e < half + px * 0.5 ? 0.62 : 1;
      const i = (y * size + x) * 4;
      d[i] = 255 * j * (0.945 - 0.36 * grey + grain);
      d[i + 1] = 255 * j * (0.94 - 0.345 * grey + grain);
      d[i + 2] = 255 * j * (0.925 - 0.31 * grey + grain);
      d[i + 3] = 255;
    }
  }
  return d;
}
export function makeWhiteMarble(): THREE.Texture {
  if (typeof document === 'undefined') return new THREE.Texture();
  const t = pixelTexture(MARBLE_WHITE.size, true);
  farmedLater('stone/white', whiteMarblePixels, (px) => fillPixels(t, px));
  return t;
}
