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
  for (const [k, m] of [['coffers', kit.vault], ['rosettes', kit.gilt], ['columns', kit.cream], ['capitals', kit.gilt], ['balusters', kit.cream]] as const) { const q = shapes.repeats[k]; if (q) extra.push(instancedMesh(q, m, k)); }
  guard('inscription', () => { extra.push(buildInscription(ctx.renderer, kit.gilt)); });

  const emit = (g: THREE.BufferGeometry | null, mat: THREE.Material, name: string, shadow: boolean): void => {
    if (!g) return;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    root.add(mesh);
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
  return { name: 'concourse', object: root };
}
