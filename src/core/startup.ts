import type * as THREE from 'three';
import { startThresholdPrograms } from '../lighting/looks';
import { ripe, plant } from './farm';
import { openFarm } from './farm/hands';
import { SOUND, startJobs } from './farm/plan';
import { hallVersion } from './hallVersion';
import { phase } from './perf';
import { releaseOnUpload, releasePictures } from './release';
import type { BuildContext, WorldModule } from './types';
import { blackEnv, disposeBlackEnvs, programsReady, startPrograms } from './warmup';

/** The shelter looks after its own memory (it throws whole rooms away). */
const shelterParts = (scene: THREE.Scene): Set<THREE.Object3D> => new Set(['metroShelter', 'metroShelterOld', 'metroSeal', 'metroGhost'].map((n) => scene.getObjectByName(n)).filter((o) => o !== undefined));

/** The parts of the boot that are only about time (main.ts calls them in this order). They change nothing that is drawn. */

/** First thing of all: the farm's workers start on the heavy parts while the page is still setting up its renderer. */
export function beginStartup(): void {
  openFarm();
  plant([...startJobs(hallVersion), ...SOUND]);
}

/**
 * The whole world stands in the scene: every program it needs is linked, side by side, before anything is drawn. From here to the first
 * frame everything is drawn into the frame's own HDR buffer and behind a black environment, so the programs started here are the very ones
 * the captures and the station itself use.
 */
export async function prepareWorld(ctx: BuildContext, modules: readonly WorldModule[]): Promise<void> {
  phase('build');
  const { renderer, scene, camera } = ctx, metro = modules.find((m) => m.name === 'metro');
  if (!metro) throw new Error('metro module missing');
  releaseOnUpload(scene, shelterParts(scene));
  renderer.setRenderTarget(ctx.frameTarget);
  scene.environment = blackEnv(renderer, 256);
  startPrograms(renderer, scene, camera, scene);
  startThresholdPrograms(renderer, scene, camera, metro.object);
  phase('start programs');
  await Promise.all([ctx.materials.ready, ripe(startJobs(hallVersion))]);
  phase('textures and farm');
  await programsReady(renderer);
  phase('programs');
}

/** The modules' one-time hooks, one after the other, and whatever programs they started. */
export async function finalizeWorld(ctx: BuildContext, modules: readonly WorldModule[]): Promise<void> {
  for (const m of modules) if (m.finalize) { await m.finalize(ctx); phase(`finalize ${m.name}`); }
  await programsReady(ctx.renderer);
}

/** After the last capture everything has been drawn once: what only the upload needed is let go, and drawing goes back to the canvas. */
export function endCaptures(ctx: BuildContext): void {
  disposeBlackEnvs();
  releasePictures(ctx.renderer, ctx.scene, shelterParts(ctx.scene));
  ctx.renderer.setRenderTarget(null);
  phase('metro captures');
}
