import * as THREE from 'three';
import type { BuildContext } from '../../../core/types';
import { GHOST_STATION as G, OCULUS, VOID } from '../../../layoutMetro';
import { unpack } from './unpack';
import { DOOR_AT, DOOR_DIR, DOOR_SLIDE_DIR } from './plan';
import { shelterDoor } from './doorState';
import type { Dust } from './dust';
import type { PackedPart } from './geometry';
import { createGhostMaterials, warmUpSpecks, type GhostMaterials } from './materials';
import { ghostView, nearGhostStation, type GhostTier } from './visibility';

/**
 * Owner of the Ghost Station at runtime: loads it when somebody comes near, shows it only where it can be seen, hides the world above
 * while the player is inside, and moves the door leaf. Its group stands beside `metroVoid`, outside the airlock's toggles.
 */
export interface GhostStation {
  object: THREE.Group;
  /** Per frame, after the camera moved. */
  update(camera: THREE.PerspectiveCamera, dt: number): void;
  /** Before the first frame: builds at once when the camera already starts near (fixed-camera presets). */
  prepare(): Promise<void>;
  /** Doors and views for a fixed-camera preset. */
  stage(preset: string): void;
  snapshot(): { built: boolean; tier: GhostTier; door: number; hideVoid: boolean; hideSurface: boolean };
}

/** The station's geometry from the worker, or built here if workers are unavailable. */
function fetchGeometry(): Promise<readonly PackedPart[]> {
  const here = async (): Promise<readonly PackedPart[]> => { const g = await import('./geometry'); return g.ghostGeometry().map(g.pack); };
  return new Promise<readonly PackedPart[]>((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<PackedPart[]>) => { resolve(e.data); w.terminate(); };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message)); };
  }).catch((e: unknown) => { console.warn('ghostStation: worker failed, building on the main thread', e); return here(); });
}

const hasLight = (o: THREE.Object3D): boolean => { let hit = false; o.traverse((c) => { if ((c as THREE.Light).isLight) hit = true; }); return hit; };

export function createGhostStation(ctx: BuildContext, ghost: { leaf: THREE.Group; shutter: THREE.Mesh }, voidGroup: THREE.Group): GhostStation {
  const { renderer, scene } = ctx;
  const object = new THREE.Group();
  object.name = 'metroGhost';
  const station = new THREE.Group();
  station.name = 'ghostStation'; station.visible = false;
  object.add(station);
  let materials: GhostMaterials | null = null, specks: THREE.Mesh[] = [];
  const far: THREE.Object3D[] = [], near: THREE.Object3D[] = [];
  let dust: Dust | null = null, loading = false, ready = false;
  /** Small jobs left before the station can be shown: at most one a frame. */
  let jobs: Array<() => void> | null = null;
  let tier: GhostTier = 'hidden', hideVoid = false, hideSurface = false, wasOpening = false, clock = 0;

  const place = (parts: readonly PackedPart[]): THREE.Mesh[] => parts.map((p) => {
    const o = new THREE.Mesh(unpack(p), materials![p.material]);
    // drawn after the void's opaque surfaces: through the grille only its opening is shaded
    o.name = p.name; o.renderOrder = p.order ?? 3; o.userData.noShadow = true; o.matrixAutoUpdate = false; o.visible = false;
    (p.far ? far : near).push(o);
    return o;
  });
  const show = (o: THREE.Object3D): void => { station.visible = true; o.visible = true; o.frustumCulled = false; }; // drawn once behind the shutter: its buffers are up before anyone looks
  const finish = (): void => {
    ready = shelterDoor.ready = true;
    jobs = null; ghost.shutter.visible = false; station.visible = tier !== 'hidden';
    for (const o of far) o.visible = o.frustumCulled = true;
    for (const o of near) { o.visible = tier === 'inside'; o.frustumCulled = true; }
  };
  const load = async (): Promise<void> => {
    loading = true;
    const [prints, geometry, { buildDust }, { flagSheet }, { historySheet }] = await Promise.all([import('./prints'), fetchGeometry(), import('./dust'), import('./flags'), import('./history')]);
    const atlas = prints.printAtlas(renderer), flags = flagSheet(renderer), history = historySheet(renderer), meshes = place(geometry);
    dust = buildDust(); dust.points.visible = false; near.push(dust.points);
    station.add(...meshes, dust.points);
    station.updateMatrixWorld(true);
    jobs = [
      ...atlas.steps,
      () => { renderer.initTexture(atlas.texture); for (const k of ['prints', 'carPrints', 'passagePrints'] as const) (materials![k] as THREE.MeshStandardMaterial).map = atlas.texture; },
      ...history.steps,
      () => { renderer.initTexture(history.texture); (materials!.history as THREE.MeshStandardMaterial).map = history.texture; },
      ...flags.steps,
      () => { renderer.initTexture(flags.texture); (materials!.flags as THREE.MeshStandardMaterial).map = flags.texture; },
      ...[...meshes, dust.points].map((o) => () => show(o)),
      () => undefined, finish,
    ];
  };

  // the world above, by the rule DepthLook uses: renderables only, never lights (hiding a light recompiles every program)
  let above: THREE.Object3D[] | null = null;
  const surface = (): THREE.Object3D[] => (above ??= scene.children.filter((o) => o.name !== 'lighting' && !o.getObjectByName('metroVoid')).flatMap((o) => ((o as THREE.Light).isLight ? [] : !hasLight(o) ? [o] : o.children.filter((c) => !hasLight(c)))));

  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4();
  const grille = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(G.axisX, (G.grille.yBottom + G.grille.yTop) / 2, OCULUS.cz + VOID.rWide * Math.sin(G.grille.azimuth)), new THREE.Vector3(5.6, 2.4, 3));
  const door = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(DOOR_AT[0], G.y + 1.2, DOOR_AT[1]), new THREE.Vector3(1.6, 2.6, 1.8));
  const doorPos = new THREE.Vector3(DOOR_AT[0], G.y + 1.1, DOOR_AT[1]);
  const returning: THREE.Object3D[] = [];
  const setView = (v: { tier: GhostTier; hideVoid: boolean; hideSurface: boolean }): void => {
    tier = v.tier;
    if (ready) {
      station.visible = tier !== 'hidden';
      const all = tier === 'inside' || shelterDoor.open01 > 0; // through the open door the passage shows
      for (const o of near) o.visible = all;
    }
    if (v.hideVoid !== hideVoid) { hideVoid = v.hideVoid; voidGroup.visible = !hideVoid; }
    if (v.hideSurface !== hideSurface) {
      hideSurface = v.hideSurface;
      if (hideSurface) { returning.length = 0; for (const o of surface()) o.visible = false; } else returning.push(...surface());
    }
    const back = returning.shift(); // one a frame: bringing the whole hall back at once stalls the GPU
    if (back) back.visible = true;
  };

  return {
    object,
    update(camera, dt) {
      clock += dt;
      if (specks.length) { for (const o of specks) { o.removeFromParent(); o.geometry.dispose(); } specks = []; }
      if (!loading && nearGhostStation(camera.position)) void load();
      jobs?.shift()?.();
      if (camera.position.y < G.y - 4) { for (const o of returning) o.visible = true; returning.length = 0; } // before DepthLook takes over
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      setView(ghostView(camera.position, frustum.intersectsBox(grille), frustum.intersectsBox(door), shelterDoor.open01 > 0));
      const { push, slide } = shelterDoor.pose();
      ghost.leaf.position.set(DOOR_DIR.x * push + DOOR_SLIDE_DIR.x * slide, 0, DOOR_DIR.z * push + DOOR_SLIDE_DIR.z * slide);
      if (shelterDoor.isOpening !== wasOpening) { wasOpening = shelterDoor.isOpening; ctx.audio.gate(doorPos, wasOpening); }
      if (tier !== 'hidden') dust?.update(clock, renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
    },
    async prepare() {
      materials = createGhostMaterials(renderer);
      specks = warmUpSpecks(materials);
      object.add(...specks);
      if (!nearGhostStation(ctx.camera.position)) return;
      await load();
      while (jobs) (jobs as Array<() => void>).shift()!();
    },
    stage(preset) { if (preset.startsWith('ghost')) shelterDoor.stage(preset === 'ghostdooropen'); },
    snapshot: () => ({ built: ready, tier, door: shelterDoor.open01, hideVoid, hideSurface }),
  };
}
