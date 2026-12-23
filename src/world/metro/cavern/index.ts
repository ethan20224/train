import type * as THREE from 'three';
import type { BuildContext } from '../../../core/types';
import type { MetroMaterials } from '../materials';
import { buildCavernShell, type CavernShellBuild } from '../shell';
import { buildBanyan } from './banyan';
import { buildCliff } from './cliff';
import { buildLivingWall } from './livingWall';
import { buildRock } from './rock';
import { buildTrees } from './trees';
import { buildTerraces } from './terraces';
import { buildVortex } from './vortex';

/** What a version of the Crossing cavern hands to world/metro.ts: the Living Cavern here, the original in ../classicCavern. */
export interface CavernParts {
  /** The wall skin the shelter hides behind. */
  shell: Pick<CavernShellBuild, 'hidden' | 'limestone'>;
  groups: THREE.Object3D[];
  deepMaterials: THREE.Material[];
  /** Meshes for the station's per-material merge (mergeStatic.ts). */
  merge: string[];
  /** Night fireflies outside the forest beds. */
  fireflies: ReadonlyArray<readonly [number, number, number]>;
  /** Per displayed frame (real time, seconds). */
  update(realTimeSec: number): void;
}

export function buildCavern(ctx: BuildContext, kit: MetroMaterials): CavernParts {
  const shell = buildCavernShell(ctx.materials, kit), vortex = buildVortex(), terraces = buildTerraces(ctx.renderer), rock = buildRock(kit), wall = buildLivingWall(ctx.renderer), cliff = buildCliff(ctx.renderer, kit), banyan = buildBanyan(ctx.renderer, kit), trees = buildTrees(ctx.renderer);
  return {
    shell, groups: [shell.group, vortex.group, terraces.group, rock.mesh, wall.group, cliff.group, banyan.group, trees.group],
    deepMaterials: [...shell.deepMaterials, ...vortex.deepMaterials, ...terraces.deepMaterials, rock.material, wall.material, ...cliff.deepMaterials, ...banyan.deepMaterials, ...trees.deepMaterials],
    merge: ['cavernBaseFloor'], fireflies: terraces.fireflies,
    update(t) { shell.update(t); vortex.update(); },
  };
}
