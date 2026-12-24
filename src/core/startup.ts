import type * as THREE from 'three';
import { startThresholdPrograms } from '../lighting/looks';
import { allRipe, ripe, plant } from './farm';
import { openFarm, storeAside } from './farm/hands';
import { SOUND, startJobs } from './farm/plan';
import { hallVersion } from './hallVersion';
import { phase } from './perf';
import { releaseOnUpload, releasePictures } from './release';
import { envsKept, keepEnvs, openEnvs, setEnvShelf } from '../lighting/envStore';
import { warmDeep } from './deepWarmup';
import type { BuildContext, WorldModule } from './types';
import { blackEnv, disposeBlackEnvs, programsReady, startPrograms } from './warmup';

/** The shelter looks after its own memory (it throws whole rooms away). */
const shelterParts = (scene: THREE.Scene): Set<THREE.Object3D> => new Set(['metroShelter', 'metroShelterOld', 'metroSeal', 'metroGhost'].map((n) => scene.getObjectByName(n)).filter((o) => o !== undefined));

/** Everything that is only ever seen from below the airlock. */
const deepRoots = (scene: THREE.Scene): THREE.Object3D[] => ['metroDeep', 'metroShelterOld'].map((n) => scene.getObjectByName(n)).filter((o) => o !== undefined);
/** With the start screen in front, the cavern gets ready behind the visitor's back (deepWarmup.ts). Stills and `autostart` have everything before the first frame. */
const later = !['cam', 'autostart', 'lab'].some((k) => new URLSearchParams(location.search).has(k));
export const warmDeepNow = !later;

/** The parts of the boot that are only about time (main.ts calls them in this order). They change nothing that is drawn. */

/** First thing of all: the farm's workers start on the heavy parts while the page is still setting up its renderer. */
export function beginStartup(): void {
  openFarm();
  setEnvShelf(storeAside);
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
  await openEnvs(renderer);
  renderer.setRenderTarget(ctx.frameTarget);
  scene.environment = blackEnv(renderer, 256);
  if (later && envsKept()) { // nothing at the start needs the cavern: not even the captures, which an earlier visit took
    const deep = new Set(deepRoots(scene));
    for (const o of [...scene.children.filter((c) => c !== metro.object), ...metro.object.children]) if (!deep.has(o)) startPrograms(renderer, o, camera, scene);
  } else startPrograms(renderer, scene, camera, scene);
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
  if (!later) await allRipe(); // stills: the Flagship's sections too
  await programsReady(ctx.renderer);
}

/** After the last capture everything has been drawn once: what only the upload needed is let go, and drawing goes back to the canvas. */
export function endCaptures(ctx: BuildContext): void {
  disposeBlackEnvs();
  if (!later) releasePictures(ctx.renderer, ctx.scene, shelterParts(ctx.scene));
  ctx.renderer.setRenderTarget(null);
  phase('metro captures');
}

/** The start screen is up: what is left happens a little at a time. */
export function afterStart(ctx: BuildContext): void {
  phase('ready');
  if (later) warmDeep(ctx, deepRoots(ctx.scene), () => document.querySelector('#intro:not(.entering)') !== null, () => releasePictures(ctx.renderer, ctx.scene, shelterParts(ctx.scene)));
  void keepEnvs(ctx.renderer);
}
