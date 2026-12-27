/**
 * Diffuse colour (linear sRGB) of each interior material as the light baker sees it: the texture's average times the
 * runtime tint (materials/library.ts, interior/materials.ts). Metals count as dull warm surfaces: their glints are the
 * runtime's reflections. `emit` is what reflection probes see glowing. A mesh can override with `userData.albedo`;
 * materials missing here fall back to their own colour.
 */
export const BAKE_MATERIALS: Record<string, { albedo: [number, number, number]; emit?: [number, number, number] }> = {
  flagshipWalnut: { albedo: [0.081, 0.033, 0.0122] },
  flagshipPlaster: { albedo: [0.505, 0.427, 0.359] },
  flagshipTravertine: { albedo: [0.571, 0.472, 0.353] },
  flagshipBoucle: { albedo: [0.72, 0.6, 0.45] },
  brass: { albedo: [0.4, 0.27, 0.1] },
  bronze: { albedo: [0.1, 0.055, 0.025] },
  wool: { albedo: [0.15, 0.018, 0.012] },
  woolBorder: { albedo: [0.42, 0.24, 0.09] },
  leather: { albedo: [0.24, 0.07, 0.02] },
  lampShade: { albedo: [0.75, 0.62, 0.42], emit: [2.3, 1.6, 0.92] },
  painting: { albedo: [0.35, 0.24, 0.13] },
  fern: { albedo: [0.05, 0.11, 0.02] },
  moss: { albedo: [0.06, 0.1, 0.02] },
  shadowGap: { albedo: [0.006, 0.004, 0.003] },
};
