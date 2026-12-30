import * as THREE from 'three';
import type { BuildContext, MaterialName, WorldModule } from '../core/types';
import { farmed, ripe } from '../core/farm';
import { instancedMesh, instancedShape, type InstancedShape } from '../core/farm/instances';
import { hallVersion } from '../core/hallVersion';
import { GeoBag } from './concourse/geo';
import { buildShell, type Bags } from './concourse/shell';
import { buildWindows } from './concourse/windows';
import { buildColonnade } from './concourse/colonnade';
import { buildFloor } from './concourse/floor';
import { buildBalcony } from './concourse/balcony';
import { buildChandeliers, buildCorniceLamps, buildSconces, buildTorcheres, type LampBags } from './concourse/fixtures';
import { buildInscription, buildInscriptionFrieze } from './concourse/inscription';
import { ASHLAR_TILE, CARVED_TILE, MARBLE_TILE, hallKit } from '../materials/hallKit';
import { shapeLibrary } from '../materials/shapeLibrary';
import { ObjectCuller, ShedInstanceCuller, computeSubtreeBox, cullStaticInstanced } from './shed/portalCull';

type Repeat = 'coffers' | 'rosettes' | 'columns' | 'capitals' | 'balusters';
type ConcourseShapes = Record<keyof Bags | 'opal' | 'bulb' | 'crystal', THREE.BufferGeometry | null> & { repeats: Partial<Record<Repeat, InstancedShape>> };
const guard = (name: string, fn: () => void): void => {
  try {
    fn();
  } catch (e) {
    console.error(`[concourse] ${name} failed`, e);
  }
};
/** The hall's stone, metal and glass, one geometry per material, and what stands in it many times over. */
export function concourseShapes(): ConcourseShapes {
  const materials = shapeLibrary, any = shapeLibrary.get('brass');
  const bag = (m: MaterialName, tile?: number): GeoBag => new GeoBag(materials, m, tile);
  // the material name only sets the default tile size; every hall bag states its own
  const bags: Bags = {
    stone: bag('wallStone', ASHLAR_TILE),
    carved: bag('wallStone', CARVED_TILE),
    dark: bag('darkMarble', MARBLE_TILE),
    col: bag('columnMarble', MARBLE_TILE),
    siena: bag('columnMarble', 2 * MARBLE_TILE),
    floor: bag('floorMarble', MARBLE_TILE),
    gilt: bag('brass'),
    brass: bag('brass'),
    iron: bag('castIron'),
    glass: bag('glass'),
  };
  const lamps: LampBags = { gilt: bags.gilt, brass: bags.brass, opal: bag('glass'), bulb: bag('glass'), crystal: bag('glass') };

  const repeats: Partial<Record<Repeat, InstancedShape>> = {};
  guard('shell', () => {
    const r = buildShell(bags, any, any);
    if (r.coffers) repeats.coffers = instancedShape(r.coffers);
    if (r.rosettes) repeats.rosettes = instancedShape(r.rosettes);
  });
  guard('windows', () => buildWindows(bags));
  guard('colonnade', () => {
    const r = buildColonnade(bags, materials, any, any);
    repeats.columns = instancedShape(r.columns);
    repeats.capitals = instancedShape(r.capitals);
  });
  guard('floor', () => buildFloor(bags));
  guard('balcony', () => {
    repeats.balusters = instancedShape(buildBalcony(bags, materials, any).balusters);
  });
  guard('fixtures', () => {
    buildChandeliers(lamps);
    buildSconces(lamps);
    buildTorcheres(lamps);
    buildCorniceLamps(lamps);
  });
  guard('inscription', () => {
    buildInscriptionFrieze(bags.dark, bags.gilt);
  });

  const { opal, bulb, crystal } = lamps, merged = Object.fromEntries(Object.entries({ ...bags, opal, bulb, crystal }).map(([k, b]: [string, GeoBag]) => [k, b.merge()]));
  return { ...merged, repeats } as ConcourseShapes;
}

/**
 * The concourse: hall shell, coffered barrel vault, colonnade, windows, floor, balcony, stair, light fixtures.
 * Static geometry is merged per material (a handful of draw calls); repeats are instanced.
 * Each sub-builder is isolated so one failure can never take the whole world down.
 */
export async function buildConcourse(ctx: BuildContext): Promise<WorldModule> {
  if (hallVersion === 'classic') return (await import('./classicHall/concourse')).buildConcourse(ctx);
  const { materials } = ctx;
  await ripe(['hall/concourse']);
  const root = new THREE.Group();
  root.name = 'concourse';

  const kit = hallKit(ctx.renderer, materials.get('brass'));
  const shapes = farmed('hall/concourse', concourseShapes), extra: THREE.Object3D[] = [];
  const repeatMeshes: Partial<Record<Repeat, THREE.InstancedMesh>> = {};
  for (const [k, m] of [['coffers', kit.vault], ['rosettes', kit.gilt], ['columns', kit.cream], ['capitals', kit.gilt], ['balusters', kit.cream]] as const) {
    const q = shapes.repeats[k];
    if (q) {
      const im = instancedMesh(q, m, k);
      if (k === 'rosettes') im.userData.noShadow = true;
      repeatMeshes[k] = im;
      extra.push(im);
    }
  }
  guard('inscription', () => { extra.push(buildInscription(ctx.renderer, kit.gilt)); });

  const cullers: Array<{ update(camera: THREE.PerspectiveCamera, shadowRefresh: boolean): void }> = [];

  const emit = (g: THREE.BufferGeometry | null, mat: THREE.Material, name: string, shadow: boolean): void => {
    if (!g) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.castShadow = shadow;
    if (!shadow) mesh.userData.noShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    if (g.boundingBox && !g.boundingBox.isEmpty()) {
      cullers.push(new ObjectCuller(mesh, g.boundingBox.clone(), 'hall', shadow));
    }
  };
  emit(shapes.stone, kit.ashlar, 'stone', true);
  emit(shapes.carved, kit.carved, 'carvedStone', true);
  emit(shapes.col, kit.cream, 'columnMarble', true);
  emit(shapes.siena, kit.siena, 'sienaMarble', false);
  emit(shapes.dark, kit.verde, 'darkMarble', true);
  emit(shapes.floor, kit.floor, 'floor', true);
  emit(shapes.gilt, kit.gilt, 'gilt', true);
  emit(shapes.brass, kit.bronze, 'brass', true);
  emit(shapes.iron, materials.get('castIron'), 'ironWork', true);
  emit(shapes.glass, materials.get('glass'), 'glass', false);
  emit(shapes.opal, kit.opal, 'lampOpal', false);
  emit(shapes.bulb, kit.bulb, 'lampBulb', false);
  emit(shapes.crystal, kit.crystal, 'crystal', false);
  for (const o of extra) root.add(o);
  for (const o of extra) {
    if ((o as THREE.InstancedMesh).isInstancedMesh) continue;
    const b = computeSubtreeBox(o);
    if (!b.isEmpty()) cullers.push(new ObjectCuller(o, b, 'hall', false));
  }

  // Per-cluster frustum + reverse 3-arch portal culling for Grand Hall instanced repeats (coffers & rosettes alone = 1200 instances!).
  if (repeatMeshes.coffers && repeatMeshes.rosettes) {
    const mats = Array.from({ length: repeatMeshes.coffers.count }, (_, i) => {
      const mx = new THREE.Matrix4();
      repeatMeshes.coffers!.getMatrixAt(i, mx);
      return mx;
    });
    cullers.push(new ShedInstanceCuller([{ mesh: repeatMeshes.coffers, matrices: mats }, { mesh: repeatMeshes.rosettes, matrices: mats }], { cluster: 5, mode: 'hall' }));
  } else if (repeatMeshes.coffers) {
    cullers.push(cullStaticInstanced(repeatMeshes.coffers, 5, 0, 'hall'));
  }
  if (repeatMeshes.columns && repeatMeshes.capitals) {
    const cMats = Array.from({ length: repeatMeshes.columns.count }, (_, i) => { const mx = new THREE.Matrix4(); repeatMeshes.columns!.getMatrixAt(i, mx); return mx; });
    const kMats = Array.from({ length: repeatMeshes.capitals.count }, (_, i) => { const mx = new THREE.Matrix4(); repeatMeshes.capitals!.getMatrixAt(i, mx); return mx; });
    if (cMats.length === kMats.length) {
      cullers.push(new ShedInstanceCuller([{ mesh: repeatMeshes.columns, matrices: cMats }, { mesh: repeatMeshes.capitals, matrices: kMats }], { cluster: 1, mode: 'hall' }));
    } else {
      cullers.push(cullStaticInstanced(repeatMeshes.columns, 1, 0, 'hall'));
      cullers.push(cullStaticInstanced(repeatMeshes.capitals, 1, 0, 'hall'));
    }
  }
  if (repeatMeshes.balusters) cullers.push(cullStaticInstanced(repeatMeshes.balusters, 12, 0, 'hall'));

  if (new URLSearchParams(window.location.search).get('debug') === '1') {
    let tris = 0;
    let calls = 0;
    const lines: string[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      const t = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      const n = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1;
      tris += t * n;
      calls++;
      lines.push(`${mesh.name || 'mesh'}:${Math.round(t * n)}`);
    });
    console.log(`[concourse] draw calls ${calls} (x2 with shadow pass), triangles ${Math.round(tris)} :: ${lines.join(' ')}`);
  }
  return {
    name: 'concourse',
    object: root,
    update: (f) => {
      const shadowRefresh = ctx.renderer.shadowMap.needsUpdate;
      for (let i = 0; i < cullers.length; i++) cullers[i]!.update(f.camera, shadowRefresh);
    },
  };
}
