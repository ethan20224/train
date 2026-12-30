import * as THREE from 'three';
import { farmed, ripe } from '../core/farm';
import { hallVersion } from '../core/hallVersion';
import { frontageMarbles, frontageTiles } from '../materials/hallKit';
import { shapeLibrary } from '../materials/shapeLibrary';
import type { BuildContext, WorldModule } from '../core/types';
import { BOOKING_OFFICE, CONCIERGE, LOUNGE_ROOM } from '../layout';
import { Bucket, countStats } from './hotel/kit';
import { addPiece, type Buckets } from './hotel/furniture';
import { buildBooking } from './hotel/booking';
import { buildConcierge } from './hotel/concierge';
import { rugGeometry, runnerGeometry } from './hotel/carpets';
import { ObjectCuller, computeSubtreeBox, hallVisible } from './shed/portalCull';
import { BALCONY_PIECES, BALCONY_RUGS, HALL_PIECES, HALL_RUGS, LOUNGE_RUGS } from './hotel/layoutData';
import { buildLounge, loungeShapes, type LoungeShapes } from './hotel/lounge';
import { buildHallDado } from './hotel/hallDado';
import { makeBoothTexture, makeCarpetTexture, makeDamaskTexture, makeEtchedGlassTexture, makeFrondTexture, makeLeatherTexture, makePaperAtlas, makeRugAtlas, makeRunnerTexture, paperPlaces, type PaperAtlas } from './hotel/textures';

const guard = (name: string, fn: () => void): void => {
  try {
    fn();
  } catch (e) {
    console.error(`[hotel] ${name} failed`, e);
  }
};

interface HotelShapes { hall: { [K in keyof Buckets]: THREE.BufferGeometry | null }; lounge: LoungeShapes }
/** The hotel's joinery and furniture, one geometry per material. */
export function hotelShapes(): HotelShapes {
  const lib = shapeLibrary, marbles = frontageTiles(lib), atlas = paperPlaces() as PaperAtlas;
  // --- geometry buckets ----------------------------------------------------------------------
  const b: Buckets = {
    leather: new Bucket(lib, 0.6, true),
    wood: new Bucket(lib, lib.tileSize('wood')),
    brass: new Bucket(lib, lib.tileSize('brass')),
    dark: new Bucket(lib, marbles.darkTile),
    marble: new Bucket(lib, marbles.lightTile),
    silver: new Bucket(null),
    shade: new Bucket(null),
    glow: new Bucket(null),
    crystal: new Bucket(null),
    greenGlass: new Bucket(null),
    paper: new Bucket(null),
    fronds: new Bucket(null),
    iron: new Bucket(lib, lib.tileSize('castIron')),
    booth: new Bucket(null),
    mirror: new Bucket(null),
  };

  guard('booking', () => buildBooking(b, atlas));
  guard('concierge', () => buildConcierge(b, atlas));
  guard('furniture', () => {
    const only = search.get('hk');
    for (const p of [...BALCONY_PIECES, ...HALL_PIECES]) if (!only || only.split(',').includes(p.kind)) addPiece(b, atlas, p);
  });
  guard('hall dado', () => buildHallDado(b));
  let lounge!: LoungeShapes;
  guard('lounge', () => { lounge = loungeShapes(lib, b, atlas); });
  if (hallVersion !== 'grand') {
    guard('lounge plaque', () => {
      // small brass plaque on the dark-marble skirting, hall side, just right of the doorway architrave
      const r = atlas.cell.lounge;
      if (!r) return;
      const w = 0.72;
      const h = 0.18;
      const cx = 3.6;
      const cy = LOUNGE_ROOM.floorY + 0.5;
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0));
      g.translate(cx, cy, 0.318);
      b.paper.add(g);
      const t = 0.02;
      for (const [x0, y0, x1, y1] of [[cx - w / 2 - t, cy - h / 2 - t, cx + w / 2 + t, cy - h / 2], [cx - w / 2 - t, cy + h / 2, cx + w / 2 + t, cy + h / 2 + t], [cx - w / 2 - t, cy - h / 2, cx - w / 2, cy + h / 2], [cx + w / 2, cy - h / 2, cx + w / 2 + t, cy + h / 2]] as const) {
        b.brass.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.014).translate((x0 + x1) / 2, (y0 + y1) / 2, 0.318));
      }
    });
  }
  return { hall: Object.fromEntries(Object.entries(b).map(([k, v]: [string, Bucket]) => [k, v.merge()])) as HotelShapes['hall'], lounge };
}
/** Look-dev: `?hk=` / `?lk=` limit the furniture to some kinds. */
const search = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
const allKinds = !search.has('hk') && !search.has('lk');

/**
 * Hotel: first-class lounge on the balcony, booking office + concierge in the under-balcony frontage, hall restyle
 * (carpet runners, stair carpet, aisle lounges). Everything is merged per material (~17 draw calls) and driven by
 * src/world/hotel/layoutData.ts, which also feeds HOTEL_OBSTACLES.
 */
export async function buildHotel(ctx: BuildContext): Promise<WorldModule> {
  const { materials: lib, renderer } = ctx;
  await ripe(['hall/hotel']);
  const root = new THREE.Group();
  root.name = 'hotel';

  // --- textures ----------------------------------------------------------------------------
  const atlas = makePaperAtlas(renderer);
  const rugAtlas = makeRugAtlas(renderer);
  const runnerTex = makeRunnerTexture(renderer);
  const leatherTex = makeLeatherTexture(renderer);
  const boothTex = makeBoothTexture(renderer);
  const frondTex = makeFrondTexture(renderer);

  // --- materials (shared; one per bucket) ------------------------------------------------------
  const marbles = frontageMarbles(renderer, lib);
  const { dark: darkMat, light: marbleMat } = marbles;
  const leatherMat = new THREE.MeshStandardMaterial({
    name: 'hotelLeather', map: leatherTex, roughnessMap: leatherTex, vertexColors: true, roughness: 0.46, metalness: 0.0, envMapIntensity: 1.1,
  });
  const silverMat = new THREE.MeshStandardMaterial({ name: 'hotelSilver', color: 0xe4e4e8, metalness: 1, roughness: 0.2, envMapIntensity: 1.3 });
  const shadeMat = new THREE.MeshStandardMaterial({
    name: 'silkShade', color: 0xf3dcae, emissive: new THREE.Color(0xffb866), emissiveIntensity: 1.7, roughness: 0.85, side: THREE.DoubleSide,
  });
  const glowMat = new THREE.MeshBasicMaterial({ name: 'bulb', color: new THREE.Color().setRGB(4.2, 3.0, 1.6) });
  const crystalMat = new THREE.MeshStandardMaterial({
    name: 'amberCrystal', color: 0xc98a3a, transparent: true, opacity: 0.66, roughness: 0.05, metalness: 0.1, envMapIntensity: 2.0, depthWrite: false,
  });
  const greenGlassMat = new THREE.MeshStandardMaterial({
    name: 'bankerGreen', color: 0x0e6b3e, emissive: new THREE.Color(0x0f7a45), emissiveIntensity: 0.9, roughness: 0.15, side: THREE.DoubleSide,
  });
  const paperMat = new THREE.MeshStandardMaterial({
    name: 'hotelPaper', map: atlas.texture, emissiveMap: atlas.texture, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.22, roughness: 0.55, metalness: 0,
  });
  const frondMat = new THREE.MeshStandardMaterial({ name: 'frond', map: frondTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.62, color: 0xdfe8cf });
  const boothMat = new THREE.MeshStandardMaterial({
    name: 'boothInterior', color: 0x2a1a0c, map: boothTex, emissiveMap: boothTex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.95, roughness: 0.9, side: THREE.BackSide,
  });
  const mirrorMat = new THREE.MeshStandardMaterial({ name: 'hotelMirror', color: 0x6a6a6e, metalness: 1, roughness: 0.3, envMapIntensity: 1.4 });
  const rugMat = new THREE.MeshStandardMaterial({
    name: 'rugs', map: rugAtlas.texture, alphaTest: 0.5, roughness: 0.96, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  const runnerMat = new THREE.MeshStandardMaterial({
    name: 'runner', map: runnerTex, roughness: 0.96, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });

  // --- the lounge's own materials: they receive the lounge-specific environment capture (lighting.finalize) -----------
  const loungeWood = lib.get('wood').clone();
  loungeWood.roughness = 0.62;
  loungeWood.color.set(0xe9c9a4);
  loungeWood.envMapIntensity = 1.0;
  const loungeBrass = lib.get('brass').clone();
  loungeBrass.envMapIntensity = 1.5;
  const loungeLeather = leatherMat.clone();
  loungeLeather.roughness = 0.36;
  loungeLeather.envMapIntensity = 1.5;
  const loungePlaster = new THREE.MeshStandardMaterial({ name: 'loungeSilk', map: makeDamaskTexture(renderer), color: 0xd9cdb6, roughness: 0.78, metalness: 0, envMapIntensity: 0.9, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0.0 });
  loungePlaster.emissiveMap = loungePlaster.map;
  loungePlaster.emissiveIntensity = 0.05;
  const loungePlain = new THREE.MeshStandardMaterial({ name: 'loungePlaster', color: 0xefe3c8, roughness: 0.92, metalness: 0, envMapIntensity: 0.8, emissive: new THREE.Color(0xe8c08a), emissiveIntensity: 0.12 });
  const loungeCarpet = new THREE.MeshStandardMaterial({
    name: 'loungeCarpet', map: makeCarpetTexture(renderer), color: 0xffffff, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const loungeFabric = new THREE.MeshPhysicalMaterial({
    name: 'loungeDrapes', vertexColors: true, roughness: 0.82, metalness: 0, sheen: 1, sheenColor: new THREE.Color(0xd9867a), sheenRoughness: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.8,
  });
  const loungeGlass = new THREE.MeshStandardMaterial({
    name: 'loungeGlass', color: 0xe6eef2, transparent: true, opacity: 0.1, roughness: 0.04, metalness: 0, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide,
  });
  const doorGlass = new THREE.MeshStandardMaterial({
    name: 'etchedGlass', map: makeEtchedGlassTexture(renderer), transparent: true, roughness: 0.3, metalness: 0, envMapIntensity: 1.3, depthWrite: false, side: THREE.DoubleSide,
  });
  const loungeMirror = new THREE.MeshStandardMaterial({ name: 'loungeMirror', color: 0xa89f8a, metalness: 1, roughness: 0.1, envMapIntensity: 1.1 });
  const loungeCrystal = new THREE.MeshStandardMaterial({
    name: 'loungeCrystal', color: 0xfff1d6, emissive: new THREE.Color(0xffc98a), emissiveIntensity: 0.55, transparent: true, opacity: 0.8, roughness: 0.04, metalness: 0.15, envMapIntensity: 2.6, depthWrite: false,
  });
  const loungeMats = { crystal: loungeCrystal, mirror: loungeMirror, wood: loungeWood, brass: loungeBrass, leather: loungeLeather, plaster: loungePlaster, plain: loungePlain, carpet: loungeCarpet, fabric: loungeFabric, glass: loungeGlass, doorGlass };

  const shapes = allKinds ? farmed('hall/hotel', hotelShapes) : hotelShapes();
  let lounge: ReturnType<typeof buildLounge> | null = null;
  let loungeBackdrop: THREE.Mesh | null = null;
  guard('lounge', () => {
    const built = buildLounge({
      lib,
      shapes: shapes.lounge,
      mats: loungeMats,
      stoneMat: lib.get('wallStone'),
      onDoorMove: hallVersion === 'grand' ? (opening) => ctx.audio.loungeDoor?.(opening) : undefined,
    });
    lounge = built;
    built.group.userData.loungeMaterials = Object.values(loungeMats);
    root.add(built.group);
    if (hallVersion === 'grand') {
      // Two warm non-shadow foyer pools. They hang on the hotel root, not inside lounge.group: DepthLook hides surface children
      // that hold geometry, and a hidden light would change the light count (every program recompiles), so it refuses the mix.
      const checkInGlow = new THREE.PointLight(0xffcb84, 9.5, 10, 1.4);
      checkInGlow.name = 'loungeCheckInGlow';
      checkInGlow.position.set(5.5, 8.6, -5.0);
      const valetGlow = new THREE.PointLight(0xffc882, 9.0, 10, 1.4);
      valetGlow.name = 'loungeValetGlow';
      valetGlow.position.set(-5.5, 8.6, -4.7);
      root.add(checkInGlow, valetGlow); // lounge.group has no transform, so the positions are the same

      // keep the walnut-and-etched-glass doors visible from any distance in the hall; swap the interior room for a warm parlor backdrop beyond z = 40
      const doorGroup = built.group.getObjectByName('loungeDoors');
      if (doorGroup) root.add(doorGroup);
      const pc = document.createElement('canvas');
      pc.width = 256;
      pc.height = 256;
      const g = pc.getContext('2d');
      if (g) {
        const bg = g.createRadialGradient(128, 86, 12, 128, 128, 175);
        bg.addColorStop(0, '#9c622b');
        bg.addColorStop(0.32, '#5a3216');
        bg.addColorStop(0.68, '#2b160a');
        bg.addColorStop(1, '#120905');
        g.fillStyle = bg;
        g.fillRect(0, 0, 256, 256);
        // subtle wainscot dado band and warm chandelier bokeh glow
        g.fillStyle = 'rgba(20, 10, 5, 0.52)';
        g.fillRect(0, 168, 256, 88);
        g.strokeStyle = 'rgba(218, 174, 96, 0.28)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(0, 168);
        g.lineTo(256, 168);
        g.stroke();
        for (const [bx, by, br, a] of [[84, 72, 24, 0.36], [172, 72, 24, 0.36], [128, 56, 18, 0.48], [64, 132, 12, 0.22], [192, 132, 12, 0.22]] as const) {
          const rg = g.createRadialGradient(bx, by, 1, bx, by, br);
          rg.addColorStop(0, `rgba(255, 218, 152, ${a})`);
          rg.addColorStop(1, 'rgba(255, 190, 110, 0)');
          g.fillStyle = rg;
          g.beginPath();
          g.arc(bx, by, br, 0, Math.PI * 2);
          g.fill();
        }
      }
      const pTex = new THREE.CanvasTexture(pc);
      pTex.colorSpace = THREE.SRGBColorSpace;
      const bp = new THREE.Mesh(
        new THREE.PlaneGeometry(4.0, 4.75),
        new THREE.MeshBasicMaterial({ name: 'loungeFarBackdrop', map: pTex, depthWrite: true }),
      );
      bp.name = 'loungeFarBackdrop';
      bp.position.set(0, LOUNGE_ROOM.floorY + 2.35, -1.65);
      bp.visible = false;
      loungeBackdrop = bp;
      root.add(bp);
    }
  });
  // --- emit meshes ---------------------------------------------------------------------------
  const hotelCullers: ObjectCuller[] = [];
  const emit = (g: THREE.BufferGeometry | null, mat: THREE.Material, name: string, shadow: boolean): void => {
    if (!g) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.castShadow = shadow;
    if (!shadow) m.userData.noShadow = true;
    m.receiveShadow = true;
    root.add(m);
    if (g.boundingBox && !g.boundingBox.isEmpty()) {
      hotelCullers.push(new ObjectCuller(m, g.boundingBox.clone(), 'hall', shadow));
    }
  };
  emit(shapes.hall.leather, leatherMat, 'hotelLeather', true);
  emit(shapes.hall.wood, lib.get('wood'), 'hotelWalnut', true);
  emit(shapes.hall.brass, lib.get('brass'), 'hotelBrass', true);
  emit(shapes.hall.dark, darkMat, 'hotelDarkMarble', true);
  emit(shapes.hall.marble, marbleMat, 'hotelMarble', true);
  emit(shapes.hall.silver, silverMat, 'hotelSilver', true);
  emit(shapes.hall.shade, shadeMat, 'hotelShades', false);
  emit(shapes.hall.glow, glowMat, 'hotelBulbs', false);
  emit(shapes.hall.crystal, crystalMat, 'hotelCrystal', false);
  emit(shapes.hall.greenGlass, greenGlassMat, 'hotelBankerShades', false);
  emit(shapes.hall.paper, paperMat, 'hotelPaper', false);
  emit(shapes.hall.fronds, frondMat, 'hotelFronds', false);
  emit(shapes.hall.iron, lib.get('castIron'), 'hotelIron', true);
  emit(shapes.hall.booth, boothMat, 'hotelBooths', false);
  emit(shapes.hall.mirror, mirrorMat, 'hotelMirrors', false);

  guard('carpets', () => {
    const rugGeo = rugGeometry([...BALCONY_RUGS, ...HALL_RUGS, ...LOUNGE_RUGS], rugAtlas);
    rugGeo.computeBoundingBox();
    const rugs = new THREE.Mesh(rugGeo, rugMat);
    rugs.name = 'hotelRugs';
    rugs.userData.noShadow = true;
    rugs.receiveShadow = true;
    root.add(rugs);
    if (rugGeo.boundingBox) hotelCullers.push(new ObjectCuller(rugs, rugGeo.boundingBox.clone(), 'hall', false));
    const runGeo = runnerGeometry();
    runGeo.computeBoundingBox();
    const run = new THREE.Mesh(runGeo, runnerMat);
    run.name = 'hotelRunners';
    run.userData.noShadow = true;
    run.receiveShadow = true;
    root.add(run);
    if (runGeo.boundingBox) hotelCullers.push(new ObjectCuller(run, runGeo.boundingBox.clone(), 'hall', false));
  });

  // --- light: warm non-shadow points so the shaded frontages glow (the lounge is lit by sun + emissive lamps) ---
  const bookingLight = new THREE.PointLight(0xffc27a, 9, 11, 1.6);
  bookingLight.name = 'bookingGlow';
  bookingLight.position.set(BOOKING_OFFICE.windowCentersX[1], 3.1, BOOKING_OFFICE.faceZ + 2.4);
  const conciergeLight = new THREE.PointLight(
    0xffc27a,
    hallVersion === 'grand' ? 13 : 9,
    hallVersion === 'grand' ? 14 : 11,
    hallVersion === 'grand' ? 1.25 : 1.6,
  );
  conciergeLight.name = 'conciergeGlow';
  conciergeLight.position.set(
    CONCIERGE.interact.centerX,
    hallVersion === 'grand' ? 3.85 : 3.1,
    CONCIERGE.faceZ + (hallVersion === 'grand' ? 3.6 : 3.2),
  );
  root.add(bookingLight, conciergeLight);
  if (hallVersion === 'grand') {
    // lifted warm gallery wash positioned above eye-level specular reflection angle on the glossy verde key-wall backing
    const keyFill = new THREE.PointLight(0xffcf88, 11, 14, 1.15);
    keyFill.name = 'conciergeKeyFill';
    keyFill.position.set(20, 4.45, 9.8);
    // soft warm overhead marquee wash pulled forward so it never blows out the sign lettering
    const marqueeGlow = new THREE.PointLight(0xffcf88, 3.2, 7.5, 1.6);
    marqueeGlow.name = 'loungeMarqueeGlow';
    marqueeGlow.position.set(0, 12.85, 1.45);
    root.add(keyFill, marqueeGlow);
  }

  if (new URLSearchParams(window.location.search).get('debug') === '1') {
    const s = countStats(root);
    console.log(`[hotel] draw calls ${s.calls} (x2 with shadow pass), triangles ${s.tris}`);
  }
  const loungeBox = lounge ? computeSubtreeBox((lounge as ReturnType<typeof buildLounge>).group).expandByScalar(0.5) : null;
  const loungeDoorObj = root.getObjectByName('loungeDoors');
  if (loungeDoorObj) {
    const db = computeSubtreeBox(loungeDoorObj).expandByScalar(0.4);
    if (!db.isEmpty()) hotelCullers.push(new ObjectCuller(loungeDoorObj, db, 'hall', true));
  }
  const backdropBox = loungeBackdrop ? computeSubtreeBox(loungeBackdrop).expandByScalar(0.4) : null;
  return { name: 'hotel', object: root, update: (f) => {
      const shadowRefresh = ctx.renderer.shadowMap.needsUpdate;
      for (let i = 0; i < hotelCullers.length; i++) hotelCullers[i]!.update(f.camera, shadowRefresh);
      if (!lounge) return;
      // the lounge sits behind the hall's south wall: skip it once far away OR behind camera/North Wall (keep on shadow refresh)
      const near = f.camera.position.z < 40;
      lounge.group.visible = shadowRefresh || (near && (!loungeBox || hallVisible(f.camera, loungeBox)));
      if (loungeBackdrop) loungeBackdrop.visible = !near && (!backdropBox || hallVisible(f.camera, backdropBox));
      lounge.update(f);
    },
  };
}
