import * as THREE from 'three';
import type { BuildContext, FrameInfo, MaterialName, WorldModule } from '../core/types';
import { hallVersion } from '../core/hallVersion';
import { KIOSK } from '../layout';
import { GeoBag } from './concourse/geo';
import { buildKioskStatic, fasciaGeometry, lanternGeometry, makeFasciaTexture, makeLanternTexture } from './props/kiosk';
import { MARBLE_TILE, hallKit } from '../materials/hallKit';
import { NO_HALL_CAPTURE, tagHallEnv } from '../lighting/hallEnv';
import { buildClock, makeFaceTexture } from './props/clock';
import { buildBoard } from './props/board';
import { buildBenches } from './props/benches';
import { buildBoardFrame, buildSigns, buildStanchions, makeSignAtlas } from './props/details';
import { buildGrandHallDressing } from './grandHall';
import { ObjectCuller, computeSubtreeBox, subtreeCastsShadow } from './shed/portalCull';

/**
 * Props: information kiosk with the four-faced clock, split-flap departures board, waiting-room benches, hanging
 * platform signs, brass stanchions. Collidable footprints are registered via src/obstacles.ts (props/layout.ts).
 */
export async function buildProps(ctx: BuildContext): Promise<WorldModule> {
  if (hallVersion === 'classic') return (await import('./classicHall/props')).buildProps(ctx);
  const { materials, renderer } = ctx;
  const root = new THREE.Group();
  root.name = 'props';
  const updaters: Array<(f: FrameInfo) => void> = [];

  const guard = (name: string, fn: () => void): void => {
    try {
      fn();
    } catch (e) {
      console.error(`[props] ${name} failed`, e);
    }
  };
  const bag = (m: MaterialName, tile?: number): GeoBag => new GeoBag(materials, m, tile);
  const brass = bag('brass');
  const wood = bag('wood');
  const dark = bag('darkMarble', MARBLE_TILE);
  const col = bag('columnMarble', MARBLE_TILE);
  const bronze = bag('brass');
  const opal = bag('glass');
  const rope = bag('wood');

  const kit = hallKit(renderer, materials.get('brass'));
  const ropeMat = new THREE.MeshStandardMaterial({ name: 'velvetRope', color: 0x5a1218, roughness: 0.85 });
  const handMat = new THREE.MeshStandardMaterial({ name: 'clockHand', color: 0x0b0a09, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide });
  const brassMat = kit.gilt;
  const woodMat = tagHallEnv(materials.get('wood').clone());
  woodMat.name = 'hallWalnut';
  woodMat.roughness = 0.42;

  const baseGroup = new THREE.Group();
  baseGroup.name = 'hallBaseProps';
  root.add(baseGroup);
  const add = (m: THREE.Object3D): void => void baseGroup.add(m);

  guard('kiosk', () => {
    buildKioskStatic({ dark, col, wood, brass, bronze, opal });
    const ftex = makeFasciaTexture(renderer);
    const fascia = new THREE.Mesh(
      fasciaGeometry(),
      new THREE.MeshStandardMaterial({
        name: 'kioskFascia', map: ftex, emissiveMap: ftex, emissive: new THREE.Color(0xffd89a),
        emissiveIntensity: 0.35, roughness: 0.45, side: THREE.DoubleSide,
      }),
    );
    const ltex = makeLanternTexture();
    const lantern = new THREE.Mesh(lanternGeometry(), new THREE.MeshStandardMaterial({
      name: 'kioskLantern', color: 0x241204, emissiveMap: ltex, emissive: new THREE.Color(0xffd49a), emissiveIntensity: 1.25, roughness: 0.5,
    }));
    lantern.name = 'kioskLantern';
    lantern.position.set(KIOSK.center[0], 2.36, KIOSK.center[1]);
    add(lantern);
    fascia.name = 'kioskFascia';
    fascia.position.set(KIOSK.center[0], 3.5, KIOSK.center[1]);
    fascia.castShadow = fascia.receiveShadow = true;
    add(fascia);
  });

  guard('clock', () => {
    const rig = buildClock(makeFaceTexture(renderer), brassMat, handMat, { faceMesh: () => undefined });
    rig.object.userData[NO_HALL_CAPTURE] = true;
    add(rig.object);
    updaters.push((f) => rig.update(f));
  });

  guard('board', () => {
    const board = buildBoard(renderer, () => ctx.audio.boardFlap?.());
    add(board.mesh);
    updaters.push((f) => board.update(f));
    buildBoardFrame(brass, dark); // the slab behind the board is never seen: no draw call of its own
  });

  guard('signs', () => {
    const geo = buildSigns(brass);
    const mat = new THREE.MeshStandardMaterial({
      name: 'archSigns', map: makeSignAtlas(renderer), emissive: new THREE.Color(0xffe0a8), emissiveIntensity: 0.25, roughness: 0.5,
    });
    mat.emissiveMap = mat.map;
    const m = new THREE.Mesh(geo, mat);
    m.name = 'archSigns';
    m.castShadow = false;
    add(m);
  });

  guard('stanchions', () => buildStanchions(brass, rope));
  guard('benches', () => {
    for (const m of buildBenches(materials)) add(m);
  });

  const emit = (b: GeoBag, mat: THREE.Material, name: string): void => {
    const g = b.merge();
    if (!g) return;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    add(mesh);
  };
  emit(brass, brassMat, 'propsBrass');
  emit(wood, woodMat, 'propsWood');
  emit(dark, kit.verde, 'propsDarkMarble');
  emit(col, kit.cream, 'propsMarble');
  emit(bronze, kit.bronze, 'propsBronze');
  emit(opal, kit.opal, 'propsOpal');
  emit(rope, ropeMat, 'propsRope');

  const baseBox = computeSubtreeBox(baseGroup).expandByScalar(0.5);
  if (!baseBox.isEmpty()) {
    const baseCuller = new ObjectCuller(baseGroup, baseBox, 'hall', subtreeCastsShadow(baseGroup));
    updaters.push((f) => baseCuller.update(f.camera, ctx.renderer.shadowMap.needsUpdate));
  }

  try {
    const dressing = await buildGrandHallDressing(ctx);
    root.add(dressing.object);
    updaters.push((f) => dressing.update(f));
  } catch (e) {
    console.error('[props] grandHallDressing failed', e);
  }

  if (new URLSearchParams(window.location.search).get('debug') === '1') {
    let tris = 0;
    let calls = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      const t = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      tris += t * ((mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1);
      calls++;
    });
    console.log(`[props] draw calls ${calls}, triangles ${Math.round(tris)}`);
  }

  return {
    name: 'props',
    object: root,
    update(f: FrameInfo): void {
      for (const u of updaters) u(f);
    },
  };
}
