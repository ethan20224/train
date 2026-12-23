import type { BuildContext } from '../../../core/types';
import type { CavernParts } from '../cavern';
import type { MetroMaterials } from '../materials';
import { buildRootWall } from './rootWall';
import { buildCavernShell } from './shell';
import { buildWaterWall } from './waterWall';

/**
 * The original Crossing cavern, kept intact (`?hall=classic`, src/core/hallVersion.ts): stack-bond limestone walls with light slots, the west
 * waterfall and the Root Wall. The planted wall bands are in livingWalls.ts (they are part of the forest meshes).
 */
export function buildCavern(ctx: BuildContext, kit: MetroMaterials): CavernParts {
  const shell = buildCavernShell(ctx.materials, kit, { omitPortalLiners: true });
  const water = buildWaterWall(ctx.materials, kit), roots = buildRootWall(ctx.renderer);
  return {
    shell, groups: [shell.group, water.group, roots.group],
    deepMaterials: [...shell.deepMaterials, ...water.deepMaterials, ...roots.deepMaterials],
    merge: ['cavernBaseFloor', 'cavernShellLights'], fireflies: [], update: (t) => water.update(t),
  };
}
