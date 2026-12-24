import * as THREE from 'three';
import { farmed, ripe } from '../core/farm';
import { frontageMarbles, frontageTiles } from '../materials/hallKit';
import { shapeLibrary } from '../materials/shapeLibrary';
import type { BuildContext, WorldModule } from '../core/types';
import { SHOPS } from '../layout';
import { Bucket, countStats } from './hotel/kit';
import { Frame, type Buckets } from './shops/frame';
import { makeShopAtlas, shopCells, type ShopAtlas } from './shops/atlas';
import { buildShell } from './shops/shell';
import { stockFlorist, stockNewsstand } from './shops/stockA';
import { stockCoffee, stockConveniences } from './shops/stockB';
import { stockEnds } from './shops/stockEnds';
import { buildKiosk } from './shops/kiosk';
import type { ShopId } from './shops/layoutData';

type ShopShapes = { [K in keyof Buckets]: THREE.BufferGeometry | null };
/** Everything the shops and the kiosk are made of, one geometry per material. */
export function shopShapes(): ShopShapes {
  const lib = shapeLibrary, marbles = frontageTiles(lib), atlas = { cell: shopCells() } as ShopAtlas;
  const b: Buckets = {
    wood: new Bucket(lib, lib.tileSize('wood')),
    brass: new Bucket(lib, lib.tileSize('brass')),
    dark: new Bucket(lib, marbles.darkTile),
    marble: new Bucket(lib, marbles.lightTile),
    silver: new Bucket(null),
    glass: new Bucket(null),
    glow: new Bucket(null, 1, true),
    warm: new Bucket(null, 1, true),
    goods: new Bucket(null, 1, true),
    paint: new Bucket(null, 1, true),
    atlas: new Bucket(null),
  };

  const guard = (name: string, fn: () => void): void => {
    try {
      fn();
    } catch (e) {
      console.error(`[shops] ${name} failed`, e);
    }
  };

  const unitFrame = (side: 'west' | 'east', bayZ: number): Frame => {
    const m = new THREE.Matrix4();
    if (side === 'west') m.makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)).setPosition(-30, 0, bayZ);
    else m.makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(30, 0, bayZ);
    return new Frame(b, m);
  };
  const stock: Record<ShopId, (f: Frame, a: ShopAtlas) => void> = {
    newsstand: stockNewsstand,
    florist: stockFlorist,
    coffee: stockCoffee,
    conveniences: stockConveniences,
  };
  for (const u of SHOPS.units) {
    const f = unitFrame(u.side, u.bayZ);
    guard(`${u.id} shell`, () => buildShell(f, u.id, atlas));
    guard(`${u.id} stock`, () => stock[u.id](f, atlas));
    guard(`${u.id} ends`, () => stockEnds(f, u.id, atlas));
  }
  guard('kiosk', () => {
    const k = SHOPS.kiosk;
    buildKiosk(new Frame(b, new THREE.Matrix4().makeTranslation((k.xMin + k.xMax) / 2, 0, (k.zMin + k.zMax) / 2)), atlas);
  });
  return Object.fromEntries(Object.entries(b).map(([k, v]: [string, Bucket]) => [k, v.merge()])) as ShopShapes;
}

/**
 * Phase 5B: the concourse arcade (four shopfronts in the windowless side bays 38 / 62) and the cross-platform kiosk.
 * Everything is merged per material (~11 draw calls); shop-local authoring frames live in src/world/shops/*.
 * Open, lit, stocked, unattended. Footprints feed SHOP_OBSTACLES through src/world/shops/layoutData.ts.
 */
export async function buildShops(ctx: BuildContext): Promise<WorldModule> {
  const { materials: lib, renderer } = ctx;
  await ripe(['hall/shops']);
  const root = new THREE.Group();
  root.name = 'shops';

  const atlas = makeShopAtlas(renderer);

  const marbles = frontageMarbles(renderer, lib);
  const { dark: darkMat, light: marbleMat } = marbles;
  const woodMat = lib.get('wood').clone();
  woodMat.emissive = new THREE.Color(0x7a4220);
  woodMat.emissiveIntensity = 0.8;
  const brassMat = lib.get('brass').clone();
  brassMat.emissive = new THREE.Color(0x7a5214);
  brassMat.emissiveIntensity = 0.7;
  const silverMat = new THREE.MeshStandardMaterial({ name: 'shopSilver', color: 0xe4e4e8, metalness: 1, roughness: 0.22, envMapIntensity: 1.3, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({
    name: 'shopGlass', color: 0xe6eef2, transparent: true, opacity: 0.1, roughness: 0.04, metalness: 0, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide,
  });
  const glowMat = new THREE.MeshBasicMaterial({ name: 'shopGlow', color: new THREE.Color().setRGB(3.6, 2.5, 1.3), vertexColors: true, toneMapped: true });
  const warmMat = new THREE.MeshStandardMaterial({
    name: 'shopWarm', vertexColors: true, roughness: 0.85, metalness: 0, emissive: new THREE.Color(0xffa45c), emissiveIntensity: 0.75, envMapIntensity: 0.7,
  });
  const goodsMat = new THREE.MeshStandardMaterial({ name: 'shopGoods', vertexColors: true, roughness: 0.52, metalness: 0, envMapIntensity: 0.9, side: THREE.DoubleSide });
  const paintMat = new THREE.MeshStandardMaterial({ name: 'shopPaint', vertexColors: true, roughness: 0.28, metalness: 0.1, envMapIntensity: 1.3 });
  const atlasMat = new THREE.MeshStandardMaterial({
    name: 'shopAtlas', map: atlas.texture, emissiveMap: atlas.texture, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.5, roughness: 0.5, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });

  const shapes = farmed('hall/shops', shopShapes);
  const emit = (g: THREE.BufferGeometry | null, mat: THREE.Material, name: string, shadow: boolean): void => {
    if (!g) return;
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    root.add(m);
  };
  emit(shapes.wood, woodMat, 'shopWalnut', true);
  emit(shapes.brass, brassMat, 'shopBrass', true);
  emit(shapes.dark, darkMat, 'shopDarkMarble', true);
  emit(shapes.marble, marbleMat, 'shopMarble', true);
  emit(shapes.silver, silverMat, 'shopSilver', true);
  emit(shapes.goods, goodsMat, 'shopGoods', true);
  emit(shapes.paint, paintMat, 'shopPaint', true);
  emit(shapes.warm, warmMat, 'shopWarm', true);
  emit(shapes.atlas, atlasMat, 'shopSigns', false);
  emit(shapes.glow, glowMat, 'shopGlow', false);
  emit(shapes.glass, glassMat, 'shopGlass', false);

  const stats = countStats(root);
  root.userData.stats = stats;
  console.info(`[shops] ${stats.calls} draw calls, ${stats.tris} triangles`);
  return { name: 'shops', object: root };
}
