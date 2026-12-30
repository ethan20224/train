import * as THREE from 'three';
import type { BuildContext, FrameInfo, WorldModule } from '../core/types';
import { hallVersion } from '../core/hallVersion';
import { buildBoardingPoint } from './shed/boardingPoint';
import { buildFurniture } from './shed/furniture';
import { buildPlatforms } from './shed/platforms';
import { buildStructure } from './shed/structure';
import { buildGrandPavilions } from './shed/grandPlatforms/pavilions';
import { buildCarriageMarkers } from './shed/grandPlatforms/markers';
import { buildGrandBelvederes, buildGrandCanopy } from './shed/grandPlatforms/canopyBelvedere';
import { buildGrandPlatformDressing } from './shed/grandPlatforms/dressing';
import {
  ObjectCuller,
  computeSubtreeBox,
  cullStaticInstanced,
  subtreeCastsShadow,
} from './shed/portalCull';

interface ShedCuller {
  update(camera: THREE.PerspectiveCamera, shadowRefresh: boolean): void;
}

/** Train shed: iron-and-glass roof, arcade walls, platforms, tracks, buffers, furniture. See src/world/shed/. */
export async function buildShed(ctx: BuildContext): Promise<WorldModule> {
  const root = new THREE.Group();
  root.name = 'shed';

  const structure = buildStructure(ctx);
  const platforms = buildPlatforms(ctx);
  const furniture = buildFurniture(ctx);
  const boardingPoint = buildBoardingPoint(ctx.materials);
  root.add(structure, platforms, furniture, boardingPoint);

  const cullers: ShedCuller[] = [];
  const addObjCull = (obj: THREE.Object3D): void => {
    const box = computeSubtreeBox(obj);
    if (!box.isEmpty()) cullers.push(new ObjectCuller(obj, box, 'shed', subtreeCastsShadow(obj)));
  };

  // Per-instance frustum + North-Wall portal culling for shed roof trusses/glazing bars/columns/arcade bays & sleepers.
  // (Nothing is hidden until the first update(), and shadow-casting instances auto-restore on shadow refresh frames.)
  structure.traverse((o) => {
    const im = o as THREE.InstancedMesh;
    if (!im.isInstancedMesh || im.count < 16) return;
    // Only cluster the single continuous Z-run of glazing bars (173); test trusses/columns/arcade bays individually so west/east never mix.
    const cluster = im.count > 100 ? 6 : 1;
    cullers.push(cullStaticInstanced(im, cluster));
  });
  platforms.traverse((o) => {
    const im = o as THREE.InstancedMesh;
    if (!im.isInstancedMesh || im.count < 64) return;
    cullers.push(cullStaticInstanced(im, 16));
  });
  addObjCull(boardingPoint);

  let dressingUpdate: ((f: FrameInfo) => void) | undefined;
  if (hallVersion === 'grand') {
    const dressing = await buildGrandPlatformDressing(ctx);
    const pavilions = buildGrandPavilions(ctx);
    const markers = buildCarriageMarkers(ctx);
    const canopy = buildGrandCanopy(ctx);
    const belvederes = buildGrandBelvederes(ctx);
    root.add(pavilions, markers, canopy, belvederes, dressing.object);

    for (const child of pavilions.children) addObjCull(child);
    for (const child of canopy.children) addObjCull(child);
    for (const child of belvederes.children) addObjCull(child);
    const markerCullers = markers.userData.cullers as ShedCuller[] | undefined;
    if (markerCullers) cullers.push(...markerCullers);

    dressingUpdate = dressing.update;
  }

  const update = (f: FrameInfo): void => {
    const shadowRefresh = ctx.renderer.shadowMap.needsUpdate;
    for (let i = 0; i < cullers.length; i++) cullers[i]!.update(f.camera, shadowRefresh);
    dressingUpdate?.(f);
  };

  return { name: 'shed', object: root, update };
}
