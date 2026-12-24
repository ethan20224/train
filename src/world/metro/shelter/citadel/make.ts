import { light, packPiece, type PackedPiece } from '../rooms';
import { Citadel } from './kit';
import { CITADEL_MORE } from './patterns';
import type { PieceDef } from './zones';

/** One piece as plain arrays, its light worked out. */
export function buildZonePiece(id: string, d: PieceDef, bake = true): PackedPiece {
  let seed = 7; for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) % 9973;
  const k = new Citadel(id, Math.max(128, d.sheet), seed); k.prime(); d.build(k); k.finish(); if (k.lamps.length > CITADEL_MORE.lamps) throw new Error(`citadel: ${id} has ${k.lamps.length} lamps`);
  const p = packPiece(k, d.bake ?? 4400); return d.host || !bake ? p : light(p);
}
