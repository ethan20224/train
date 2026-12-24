import type { PackedPiece } from '../rooms';

/** Moves a finished piece along x. */
export function shiftPiece(p: PackedPiece, dx: number): PackedPiece {
  for (const g of [p.room, ...(p.print ? [p.print] : [])]) for (let i = 0; i < g.position.length; i += 3) g.position[i]! += dx;
  for (const m of p.many) for (let i = 12; i < m.matrices.length; i += 16) m.matrices[i]! += dx;
  p.lamps = p.lamps.map((l) => ({ ...l, a: [l.a[0] + dx, l.a[1], l.a[2]], ...(l.b ? { b: [l.b[0] + dx, l.b[1], l.b[2]] as const } : {}) })); return p;
}
