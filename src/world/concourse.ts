import * as THREE from 'three';
import type { BuildContext, MaterialName, WorldModule } from '../core/types';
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

/**
 * The concourse: hall shell, coffered barrel vault, colonnade, windows, floor, balcony, stair, light fixtures.
 * Static geometry is merged per material (a handful of draw calls); repeats are instanced.
 * Each sub-builder is isolated so one failure can never take the whole world down.
 */
export async function buildConcourse(ctx: BuildContext): Promise<WorldModule> {
  if (hallVersion === 'classic') return (await import('./classicHall/concourse')).buildConcourse(ctx);
  const { materials } = ctx;
  const root = new THREE.Group();
  root.name = 'concourse';

  const bag = (m: MaterialName, tile?: number): GeoBag => new GeoBag(materials, m, tile);
  const kit = hallKit(ctx.renderer, materials.get('brass'));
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

  const guard = (name: string, fn: () => void): void => {
    try {
      fn();
    } catch (e) {
      console.error(`[concourse] ${name} failed`, e);
    }
  };

  const extra: THREE.Object3D[] = [];
  guard('shell', () => {
    const r = buildShell(bags, kit.vault, kit.gilt);
    if (r.coffers) { r.coffers.name = 'coffers'; extra.push(r.coffers); }
    if (r.rosettes) { r.rosettes.name = 'rosettes'; extra.push(r.rosettes); }
  });
  guard('windows', () => buildWindows(bags));
  guard('colonnade', () => {
    const r = buildColonnade(bags, materials, kit.cream, kit.gilt);
    r.columns.name = 'columns';
    r.capitals.name = 'capitals';
    extra.push(r.columns, r.capitals);
  });
  guard('floor', () => buildFloor(bags));
  guard('balcony', () => {
    const r = buildBalcony(bags, materials, kit.cream);
    r.balusters.name = 'balusters';
    extra.push(r.balusters);
  });
  guard('fixtures', () => {
    buildChandeliers(lamps);
    buildSconces(lamps);
    buildTorcheres(lamps);
    buildCorniceLamps(lamps);
  });
  guard('inscription', () => {
    buildInscriptionFrieze(bags.dark, bags.gilt);
    extra.push(buildInscription(ctx.renderer, kit.gilt));
  });

  const emit = (b: GeoBag, mat: THREE.Material, name: string, shadow: boolean): void => {
    const g = b.merge();
    if (!g) return;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  emit(bags.stone, kit.ashlar, 'stone', true);
  emit(bags.carved, kit.carved, 'carvedStone', true);
  emit(bags.col, kit.cream, 'columnMarble', true);
  emit(bags.siena, kit.siena, 'sienaMarble', false);
  emit(bags.dark, kit.verde, 'darkMarble', true);
  emit(bags.floor, kit.floor, 'floor', true);
  emit(bags.gilt, kit.gilt, 'gilt', true);
  emit(bags.brass, kit.bronze, 'brass', true);
  emit(bags.iron, materials.get('castIron'), 'ironWork', true);
  emit(bags.glass, materials.get('glass'), 'glass', false);
  emit(lamps.opal, kit.opal, 'lampOpal', false);
  emit(lamps.bulb, kit.bulb, 'lampBulb', false);
  emit(lamps.crystal, kit.crystal, 'crystal', false);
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
