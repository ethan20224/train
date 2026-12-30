import * as THREE from 'three';
import type { PresetName } from '../core/presets';
import type { BuildContext, FrameInfo, WorldModule } from '../core/types';
import { hallVersion } from '../core/hallVersion';
import { ripe } from '../core/farm';
import { metroJobs } from '../core/farm/plan';
import { DISC, METRO_TRAIN, OCULUS, PORTALS, VESPER, ZONES } from '../layoutMetro';
import { disc } from '../metro/disc';
import { dayNight } from '../metro/dayNight';
import { lifts } from '../metro/lifts';
import { onMetroFrame } from '../metro/runtime';
import { createTimetable, type TrainState } from '../metro/timetable';
import { TRACKS, trackOf, type LineId } from '../metro/tracks';
import { alignedPsdDoorOpen, createClarityTracker, evaluatePortalWaves, formatCountdown, formatTransomText, nextTrainFor, timeToPortalMouth, trackIndexOf } from '../metro/choreography';
import { loadMetroAssets } from './metro/assets';
import { buildMetroImpostors } from './metro/impostors';
import { createMetroMaterials } from './metro/materials';
import { buildEscalators, buildEscalatorNewels } from './metro/escalators';
import { buildThresholdArchitecture } from './metro/threshold/architecture';
import { buildCentrepieces } from './metro/threshold/centrepieces';
import { trainT } from './metro/threshold/centrepieces/cityModel';
import { buildOculus } from './metro/oculus';
import { buildVoidShell } from './metro/void';
import { createGhostStation } from './metro/ghostStation';
import { buildDisc } from './metro/disc';
import { createDiscDisplays } from './metro/discDisplays';
import { buildMegaLift } from './metro/megaLift';
import { buildThresholdFixtures } from './metro/gates';
import { buildBuriedSky } from './metro/sky';
import { buildMeridianBridge } from './metro/meridian';
import { buildCrossing } from './metro/crossing';
import { buildHalcyonHall } from './metro/halcyon';
import { buildBaths } from './metro/baths';
import { buildPortals } from './metro/portals';
import { buildLiftsView } from './metro/liftsView';
import { buildFunicularView } from './metro/funicularView';
import { updateSensingHalo } from './metro/halo';
import { createTrainsView } from './metro/trainsView';
import { installBridgeFlicker, updateBridgeLight } from './metro/bridgeLight';
import { buildDroplets } from './metro/droplets';
import { buildMapWall } from './metro/mapWall';
import { buildForest } from './metro/forest';
import { buildStream } from './metro/stream';
import { buildInfoScreens } from './metro/infoScreens';
import { buildPlatformKit } from './metro/platformKit';
import { setPsdClock } from './metro/psd';
import { makeOakTexture } from './metro/walkKit';
import { buildWalks } from './metro/walks';
import { buildShelter } from './metro/shelter';
import { shelter as shelterState } from './metro/shelter/control';
import { towerLift } from './metro/shelter/tower/lift';
import { SD as WING_SIDING, VD as WING_VAULT, WR as WING_ROOMS } from './metro/shelter/wings/plan';
import { wingDoors } from './metro/shelter/wings/state';
import { CX as TOWER_X, CZ as TOWER_Z, floorY as towerFloor } from './metro/shelter/tower/plan';
import { installWorkLight } from './metro/shelter/seal/lamps';
import {
  ObjectCuller,
  computeSubtreeBox,
  subtreeCastsShadow,
  voidVisible,
} from './shed/portalCull';
import type { DrillPhase } from '../metro/drill';
import { cullStaticMesh, type InstanceCuller } from './metro/instanceCull';
import { mergeStaticMeshes } from './metro/mergeStatic';

/** Disc height held for a preset's composition. */
const STAGED_DISC_Y: Partial<Record<PresetName, number>> = { midride: -13, guidearm: -13, mast: -25.9, docked: -70, discglassaway: -70, discsleeve: -9.2, discsleeveside: -9.6, discslot: -4.6, sealiris: -70, sealabove: -70, sealhall: -70, sealhatches: -70, shelterslotsealed: -70, shelteramber: -70, sheltertrain: -70, capsule: -16.2, capsuledeep: -40.5, capsulefloor: -13, discinterior: -34, discscreen: -34 };
/** Doors and clamps of the hall enclosure [0..1] held for a preset (otherwise: shut and released whenever the disc is staged away). */
const STAGED_HALL_DOORS: Partial<Record<PresetName, readonly [number, number]>> = { discdrive: [0.42, 1] };
const CLAMP_SOUND_AT = new THREE.Vector3(OCULUS.cx, DISC.topY + 0.3, OCULUS.cz - 3);

/** Shelter stills: drill phase to run to, and whether the camera is in the gallery (its visor stays up). */
const STAGED_SHELTER: Partial<Record<PresetName, readonly [DrillPhase, boolean]>> = {
  shelterslot: ['idle', true], shelterboard: ['idle', true], shelterlever: ['idle', true],
  shelterslotsealed: ['sealed', true], shelterboardsealed: ['sealed', true],
  shelterblast: ['sealed', false], shelterlockeropen: ['sealed', false], shelterlockermed: ['sealed', false], shelterdoor: ['sealed', false], shelterdrill: ['sealed', false],
  shelteramber: ['sealed', false], sheltertrain: ['sealed', false], wingsidingdrill: ['sealed', false], wingtrainnose: ['sealed', false],
  sealiris: ['sealed', false], sealabove: ['sealed', false], sealhall: ['sealed', false], sealhatches: ['sealed', false], sealtunnel: ['sealed', false], sealfoot: ['sealed', false],
};

/** Doors of the shelter's wings held for a preset: the vault's, and the siding's. */
const STAGED_WINGS: Partial<Record<PresetName, readonly [number, number]>> = { wingvaultdoor: [0, 0], wingvaultopen: [1, 0], wingvaultaisles: [1, 0], wingvaultseeds: [1, 0], wingvaulttable: [1, 0], wingsiding: [0, 1], wingsidingdrill: [0, 1], wingtrainnose: [0, 1], wingsidingdoors: [0, 0] };

/** Presets that show a train: the timetable is run forward until this holds. */
const standing = (line: LineId, track: 0 | 1) => (ts: readonly TrainState[]): boolean => ts.some((t) => t.line === line && t.track === track && t.phase === 'stopped' && t.doors01 >= 0.999);
const STAGED_TRAINS: Partial<Record<PresetName, (ts: readonly TrainState[]) => boolean>> = {
  train: standing('vesper', 0), trainvesper: standing('vesper', 0), cabinvesper: standing('vesper', 0),
  trainmeridian: standing('meridian', 1), cabinmeridian: standing('meridian', 1),
  trainhalcyon: standing('halcyon', 0), cabinhalcyon: standing('halcyon', 0),
  // running in, nose well onto the bridge
  bellytrain: (ts) => ts.some((t) => t.line === 'meridian' && t.track === 1 && t.phase === 'approaching' && t.s > -74),
  // two trains just east of the interchange in the city model
  citytrains: (ts) => ts.filter((t) => { const x = trainT(t.line, t.track, t.s); return x > 0.505 && x < 0.66; }).length >= 2,
  // 3 or 4 trains live across the lines, at least one standing, so the live map shows active dots
  mapwall: (ts) => ts.length >= 3 && ts.some((t) => t.phase === 'stopped'),
};

/** Meridian Deep (spec: docs/superpowers/specs/2026-10-06-meridian-deep-metro-design.md). Monolith & Machine cavern complete. */
export async function buildMetro(ctx: BuildContext): Promise<WorldModule> {
  const root = new THREE.Group();
  root.name = 'metro';
  const voidGroup = new THREE.Group();
  voidGroup.name = 'metroVoid';
  const deepGroup = new THREE.Group();
  deepGroup.name = 'metroDeep';
  const impostors = buildMetroImpostors();

  const assetsLoading = loadMetroAssets(ctx); // overlaps the synchronous builds below
  await ripe(metroJobs(hallVersion)); // the other modules build meanwhile
  const kit = createMetroMaterials(ctx.renderer, ctx.materials);
  const oculus = buildOculus(ctx.materials, kit);
  const voidShell = buildVoidShell(ctx.materials, kit);
  voidGroup.add(oculus.group, voidShell.group);
  const ghost = createGhostStation(ctx, voidShell.ghost, voidGroup);
  const esc = buildEscalators(kit);
  voidGroup.add(esc.voidGroup);
  deepGroup.add(esc.deepGroup);
  // the start screen pairs the caverns with the halls: the original with the 1910 hall, the Living Cavern with the restored one
  const cavern = (hallVersion === 'classic' ? await import('./metro/classicCavern') : await import('./metro/cavern')).buildCavern(ctx, kit);
  const sky = buildBuriedSky(ctx.materials, kit);
  const oak = makeOakTexture(ctx.renderer); // bridge handrail and Vesper's interior
  const meridian = buildMeridianBridge(ctx.materials, kit, oak);
  const crossing = buildCrossing(ctx.materials, kit, ctx.renderer);
  const halcyon = buildHalcyonHall(ctx.materials, kit, { omitPortalLiners: true, renderer: ctx.renderer });
  const baths = buildBaths(ctx.renderer);
  const portals = buildPortals(ctx.materials, kit);
  const liftsView = buildLiftsView(ctx.materials, kit, ctx.renderer);
  const funicularView = buildFunicularView(ctx.materials, kit);
  const timetable = createTimetable({ seed: 42 });
  ctx.audio.setMetroTrainsProvider?.(() => timetable.trains());
  const shelter = buildShelter(ctx.renderer, kit, cavern.shell, timetable, () => impostors.deepImpostor);
  ctx.audio.setShelterProvider?.(shelter.sound);
  const trainsView = createTrainsView({ oak });
  const droplets = buildDroplets(kit);
  const mapWall = buildMapWall(ctx.materials, kit, ctx.renderer);
  const infoScreens = buildInfoScreens(ctx.materials, kit);
  const platformKit = buildPlatformKit(ctx.materials, kit, ctx.renderer);
  const forest = buildForest(ctx.renderer, cavern.fireflies);
  const stream = buildStream();
  const walks = buildWalks(ctx.renderer, kit);
  voidGroup.add(liftsView.voidGroup, funicularView.voidGroup);
  deepGroup.add(
    ...cavern.groups, sky.group, meridian.group, crossing.group, halcyon.group, portals.group,
    liftsView.deepGroup, funicularView.deepGroup, trainsView.object, droplets.group, mapWall.group, forest.group, stream.group, walks.group, infoScreens.group, platformKit.group, shelter.deep, baths.group,
  );
  mergeStaticMeshes(deepGroup, [
    'meridianPsdFittings', 'vesperPsdFittings', 'halcyonPsdFittings', 'infoScreenHardware', 'platformKit_steel',
    'meridianFloorBands', 'crossingFloorBands', ...cavern.merge,
    'halcyonLights', 'vesperTracksEdgeLights', 'meridianCove', 'walksLed',
  ]);
  const railClips: InstanceCuller[] = [];
  deepGroup.traverse((o) => { if (o.name.endsWith('TracksFastenings')) railClips.push(cullStaticMesh(o as THREE.InstancedMesh, 24)); });
  // 6 PSD row controllers ordered identically to TRACKS [meridian0, meridian1, vesper0, vesper1, halcyon0, halcyon1]
  const psdRows = [
    meridian.psdRows[0], meridian.psdRows[1],
    crossing.psdRows[0], crossing.psdRows[1],
    halcyon.psdRows[0], halcyon.psdRows[1],
  ] as const;
  const hadDoorsOpen: boolean[] = [false, false, false, false, false, false];
  const stoppedByTrack: Array<TrainState | null> = [null, null, null, null, null, null];
  const displayByTrack: Array<TrainState | null> = [null, null, null, null, null, null];
  const waveBuf = new Float32Array(portals.boreCount * portals.segmentCount);
  const lastPulsedIdByTrack: number[] = [-1, -1, -1, -1, -1, -1];
  /** One electrochromic-glass tracker per track (frosted idle, clear from ~8 s before arrival until 3 s after departure). */
  const clarityByTrack = TRACKS.map(() => createClarityTracker());
  const PULSE_WEIGHT = { meridian: 1.0, vesper: 0.9, halcyon: 0.65 } as const;
  const HALF_LEN = METRO_TRAIN.length / 2;

  /** Seconds to the next arrival per track (timetable lookahead), in TRACKS order, for the info boards. */
  const etaForTracks = (): Array<number | null> => TRACKS.map((tr) => timetable.nextArrivalIn(tr.line, tr.track));
  const syncPsds = (trains: readonly TrainState[], dt = 0, snapClarity = false): void => {
    for (let i = 0; i < 6; i++) { stoppedByTrack[i] = null; displayByTrack[i] = null; }
    for (let k = 0; k < trains.length; k++) {
      const t = trains[k]!;
      if (t.phase === 'gone') continue;
      const idx = trackIndexOf(t.line, t.track);
      if (t.phase === 'stopped') {
        stoppedByTrack[idx] = t;
        displayByTrack[idx] = t;
      } else if (t.phase === 'departing') {
        const tr = trackOf(t.line, t.track);
        if (!displayByTrack[idx] && t.s - HALF_LEN < tr.portalOut + 15) displayByTrack[idx] = t;
      } else if (t.phase === 'approaching') {
        if (!displayByTrack[idx]) displayByTrack[idx] = t;
      }
    }
    for (let idx = 0; idx < 6; idx++) {
      const tr = TRACKS[idx]!;
      const row = psdRows[idx]!;
      const st = stoppedByTrack[idx]!;
      if (st) {
        if (st.doors01 > 0.01) hadDoorsOpen[idx] = true;
      } else {
        hadDoorsOpen[idx] = false;
      }
      const centres = row.doorCentres;
      for (let d = 0; d < row.doorCount; d++) {
        row.setOpen(d, alignedPsdDoorOpen(centres[d]!, st));
      }
      row.setDisplay(formatTransomText(tr.line, tr.track, displayByTrack[idx]!, hadDoorsOpen[idx]!));
      const next = nextTrainFor(trains, idx);
      row.setCountdown(formatCountdown(next, timetable.nextArrivalIn(tr.line, tr.track)));
      row.setClarity(clarityByTrack[idx]!.update(dt, next, snapClarity));
    }
  };

  const syncPortalWaves = (trains: readonly TrainState[], realSec: number): void => {
    const segs = portals.segmentCount;
    evaluatePortalWaves(trains, realSec, segs, waveBuf);
    // the last trains of a drill are the event: their light runs ahead of them stronger
    const gain = shelterState.state.phase === 'horn' || shelterState.state.phase === 'trainsIn' ? 1 + 1.6 * shelterState.state.amber01 : 1;
    for (let b = 0; b < portals.boreCount; b++) {
      const base = b * segs;
      for (let s = 0; s < segs; s++) portals.setSegment(b, s, waveBuf[base + s]! * gain);
    }
    portals.commit();
  };

  const discDisplays = createDiscDisplays(ctx.renderer);
  const sinking = buildDisc(ctx.materials, kit, VESPER.topY);
  sinking.group.position.y = disc.y;
  voidGroup.add(sinking.group);
  deepGroup.add(sinking.wellGate);
  const megaLift = buildMegaLift(ctx.materials, kit);
  voidGroup.add(megaLift.voidGroup);
  deepGroup.add(megaLift.deepGroup);
  /** Staged height for the fixed-camera lift presets (the runtime disc stays docked). */
  let stagedDiscY: number | null = null;
  let stagedPreset: PresetName | null = null;
  let clamped = disc.hallClamps === 1;
  const metroAssets = await assetsLoading;
  sinking.mountInterior(metroAssets, discDisplays);
  oculus.mountPedestal(metroAssets, discDisplays);
  crossing.mountPedestal(metroAssets, discDisplays);
  const fixtures = buildThresholdFixtures(ctx.materials, kit, {
    assets: metroAssets,
    onSpeedGate: (x, y, z, open) => ctx.audio.speedGate?.(x, y, z, open),
  });
  voidGroup.add(fixtures.group);
  const newels = buildEscalatorNewels(metroAssets, ctx.materials);
  const threshold = buildThresholdArchitecture(metroAssets, ctx.materials);
  const centrepieces = buildCentrepieces(ctx.materials);
  voidGroup.add(threshold.group, newels.voidGroup, centrepieces.group);
  deepGroup.add(newels.deepGroup);

  // Exact conservative floor-opening + North-Wall portal culling for underground voidGroup when viewed from surface:
  // hides below-floor Threshold / lower void / centrepiece assemblies occluded by the solid 1.5 m marble concourse floor.
  const voidCullers: Array<{ update(camera: THREE.PerspectiveCamera, shadowRefresh: boolean): void }> = [];
  const addVoidObj = (obj: THREE.Object3D, mode: 'void' | 'hall' = 'void', pad = 0.5): void => {
    const b = computeSubtreeBox(obj);
    if (!b.isEmpty()) voidCullers.push(new ObjectCuller(obj, b.expandByScalar(pad), mode, subtreeCastsShadow(obj)));
  };
  const addVoidStaticMeshes = (group: THREE.Object3D, pad = 0.5): void => {
    group.updateMatrixWorld(true);
    const tmp = new THREE.Box3();
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry || (m as THREE.InstancedMesh).isInstancedMesh) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (m.geometry.boundingBox && !m.geometry.boundingBox.isEmpty()) {
        tmp.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld).expandByScalar(pad);
        voidCullers.push(new ObjectCuller(m, tmp.clone(), 'void', m.castShadow && !m.userData.noShadow));
      }
    });
  };
  addVoidObj(oculus.group, 'hall', 0.6);
  addVoidObj(esc.voidGroup, 'hall', 0.6);
  addVoidObj(newels.voidGroup, 'hall', 0.6);
  addVoidObj(megaLift.voidGroup, 'hall', 0.6);
  addVoidStaticMeshes(voidShell.group, 0.5);
  addVoidObj(liftsView.voidGroup, 'void', 0.6);
  addVoidObj(funicularView.voidGroup, 'void', 0.6);
  addVoidObj(fixtures.group, 'void', 0.6);
  addVoidObj(threshold.group, 'void', 0.6);
  // Exact Threshold architectural bounds for centrepieces (pendulum pivot y=-7.05, board/city y=-30..-22); avoids identity-matrix train instances at y=0.
  const centreBox = new THREE.Box3(new THREE.Vector3(-21, -30.5, 52), new THREE.Vector3(21, -6.5, 96));
  voidCullers.push(new ObjectCuller(centrepieces.group, centreBox, 'void', subtreeCastsShadow(centrepieces.group)));
  const sinkingLocalBox = computeSubtreeBox(sinking.group);
  sinkingLocalBox.min.y -= sinking.group.position.y;
  sinkingLocalBox.max.y -= sinking.group.position.y;
  sinkingLocalBox.expandByScalar(0.6);
  const sinkingWorldBox = new THREE.Box3();
  const sinkingCasts = subtreeCastsShadow(sinking.group);

  // Real-time visuals: they follow the runtime every displayed frame, also at ?timescale=0 (the module update below only runs with simulation time).
  const towerDoorAt = new THREE.Vector3(), wingDoorAt = new THREE.Vector3();
  let realClock = 0, cavernOff = false, towerDoor = false, vaultHeard = false, sidingHeard = false;
  const syncDiscDisplays = (discY: number, force = false): void => {
    const midStaged = stagedDiscY !== null && stagedDiscY !== DISC.topY && stagedDiscY !== DISC.bottomY;
    discDisplays.update({
      discY,
      velocity: stagedDiscY !== null ? (midStaged ? -3.0 : 0) : disc.velocity,
      state: stagedDiscY !== null ? (midStaged ? 'moving' : 'idle') : disc.state,
      target: disc.target,
      countdown: stagedDiscY !== null ? 0 : disc.countdown,
      countdownEnd: stagedDiscY !== null ? null : disc.countdownEnd,
      queuedCall: stagedDiscY !== null ? null : disc.queuedCall,
      hallClamps: stagedDiscY !== null ? (discY === DISC.topY ? 1 : 0) : disc.hallClamps,
      trains: timetable.trains(),
      etas: etaForTracks(),
      dayNightMode: dayNight.mode,
      sunOcclusion: dayNight.state.sunOcclusion,
      shelterEngaged: shelterState.engaged,
      realClock,
    }, force);
  };
  onMetroFrame((dt, feet) => {
    realClock += dt;
    setPsdClock(realClock);
    const discY = stagedDiscY ?? disc.y;
    const live = stagedDiscY === null, floorDoors = live ? disc.doorPhase('bottom') : stagedDiscY === DISC.bottomY ? 1 : 0;
    const held = stagedPreset ? STAGED_HALL_DOORS[stagedPreset] : undefined;
    const hallDoors = held?.[0] ?? (live ? disc.doorPhase('top') : 0), clamps = held?.[1] ?? (live ? disc.hallClamps : 0);
    sinking.update(
      discY,
      floorDoors,
      Math.max(floorDoors, hallDoors),
      {
        press: { helmTop: disc.buttonPress('helmTop'), helmBottom: disc.buttonPress('helmBottom'), helmHold: disc.buttonPress('helmHold') },
        docked: live ? disc.docked : (discY === DISC.topY ? 'top' : discY === DISC.bottomY ? 'bottom' : null),
        target: disc.target,
        paused: live ? disc.paused : false,
        canHold: live ? disc.canHold() : false,
        sealed: shelterState.engaged,
      },
      realClock,
    ); // the car's doors move with those of the landing it stands at
    megaLift.update(discY);
    const topActive = (disc.countdown > 0 && disc.countdownEnd === 'top') || (disc.docked === null && disc.target === 'top') || disc.queuedCall === 'top';
    const botActive = (disc.countdown > 0 && disc.countdownEnd === 'bottom') || (disc.docked === null && disc.target === 'bottom') || disc.queuedCall === 'bottom';
    oculus.update(
      { discY, doors: hallDoors, clamps },
      feet,
      { press: disc.buttonPress('top'), active: live && topActive, sealed: shelterState.engaged && disc.hold !== 'top', paused: live && disc.paused },
      realClock,
    );
    crossing.updatePedestal(
      { press: disc.buttonPress('bottom'), active: live && botActive, sealed: shelterState.engaged && disc.hold !== 'bottom', paused: live && disc.paused },
      realClock,
    );
    syncDiscDisplays(discY);
    // the docking clamps are heard as they seat and as they let go
    if ((clamps === 1) !== clamped) { clamped = clamps === 1; ctx.audio.gate(CLAMP_SOUND_AT, clamped); }
    fixtures.update(dt, feet);
    liftsView.update();
    funicularView.update();
    syncPortalWaves(timetable.trains(), realClock);
    droplets.updateReal(realClock);
    mapWall.updateReal(realClock);
    cavern.update(realClock);
    stream.update(realClock);
    forest.update(realClock);
    updateSensingHalo(dt, feet);
    shelter.frame(dt, ctx.camera);
    // the doors of the dorm tower's lift are heard, by whoever is in the refuge or the tower
    if (towerLift.door01 > 0 !== towerDoor) { towerDoor = !towerDoor; if (shelter.refuge.place) ctx.audio.gate(towerDoorAt.set(TOWER_X, towerLift.y + 1.2, TOWER_Z), towerDoor); }
    // so are the vault's bolts, going back and home, and the siding's blast doors
    const vaultBolts = wingDoors.vault01 > 0.2, sidingDoors = wingDoors.siding01 > 0.03;
    if (vaultBolts !== vaultHeard) { vaultHeard = vaultBolts; if (shelter.refuge.place) ctx.audio.gate(wingDoorAt.set(WING_ROOMS.foyer.x1, WING_ROOMS.foyer.y + WING_VAULT.y, WING_VAULT.z), vaultHeard); }
    if (sidingDoors !== sidingHeard) { sidingHeard = sidingDoors; if (shelter.refuge.place) ctx.audio.gate(wingDoorAt.set(WING_SIDING.doorX, WING_ROOMS.passage.y + 1.4, (WING_ROOMS.passage.z0 + WING_ROOMS.passage.z1) / 2), sidingHeard); }
    // shut in by rock, nothing of the cavern or the shaft can be seen: they are not drawn (the cavern's shadows are asked for again on the way out)
    if (shelter.enclosed && deepGroup.visible) { deepGroup.visible = voidGroup.visible = false; cavernOff = true; }
    else if (cavernOff && !shelter.enclosed) { cavernOff = false; voidGroup.visible = true; if (ctx.camera.position.y < ZONES.switchY) { deepGroup.visible = true; ctx.renderer.shadowMap.needsUpdate = true; } }
    if (voidGroup.visible) {
      const shadowRefresh = ctx.renderer.shadowMap.needsUpdate;
      for (let i = 0; i < voidCullers.length; i++) voidCullers[i]!.update(ctx.camera, shadowRefresh);
      if (!sinkingLocalBox.isEmpty()) {
        if (shadowRefresh && sinkingCasts) sinking.group.visible = true;
        else {
          sinkingWorldBox.copy(sinkingLocalBox);
          sinkingWorldBox.min.y += discY;
          sinkingWorldBox.max.y += discY;
          sinking.group.visible = voidVisible(ctx.camera, sinkingWorldBox);
        }
      }
    }
    baths.update(dt, ctx.camera, timetable.trains());
  });

  // what lies under the bridge catches the flicker of a crossing train (exactly zero without one)
  for (const m of forest.deepMaterials) installBridgeFlicker(m as THREE.MeshStandardMaterial, m.name !== 'metroForestFloor');
  for (const m of crossing.flickerMaterials) installBridgeFlicker(m);

  root.add(voidGroup, ghost.object, deepGroup, shelter.old, shelter.seal.group, impostors.deepImpostor, impostors.surfaceImpostor);
  root.userData.deepMaterials = [
    ...kit.deepList, ...cavern.deepMaterials, ...sky.deepMaterials, ...meridian.deepMaterials,
    ...crossing.deepMaterials, ...halcyon.deepMaterials, ...portals.deepMaterials,
    ...liftsView.deepMaterials, ...funicularView.deepMaterials,
    ...sinking.wellDeepMaterials, ...megaLift.deepMaterials, ...esc.deepMaterials, ...newels.deepMaterials, ...trainsView.pbrMaterials, ...droplets.deepMaterials, ...mapWall.deepMaterials, ...forest.deepMaterials, ...stream.deepMaterials, ...walks.deepMaterials, ...infoScreens.deepMaterials, ...platformKit.deepMaterials, ...shelter.deepMaterials,
  ];
  for (const m of root.userData.deepMaterials as THREE.Material[]) installWorkLight(m); // the drill's hanging lamps light the whole cavern
  root.userData.bothZoneMaterials = [...liftsView.bothZoneMaterials, ...funicularView.bothZoneMaterials, ...megaLift.bothZoneMaterials, ...sinking.bothZoneMaterials, discDisplays.material];
  const voidMats = new Set<THREE.MeshStandardMaterial>();
  voidGroup.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) voidMats.add(m as THREE.MeshStandardMaterial);
  });
  for (const m of root.userData.deepMaterials as THREE.Material[]) voidMats.delete(m as THREE.MeshStandardMaterial);
  for (const m of root.userData.bothZoneMaterials as THREE.Material[]) voidMats.delete(m as THREE.MeshStandardMaterial);
  root.userData.voidMaterials = [...voidMats];

  let deepEntered = false;
  let lastReserve = 0;
  root.userData.onEnterDeep = (): void => {
    if (deepEntered) return;
    deepEntered = true;
    timetable.enteredDeep();
  };
  root.userData.getTrains = () => timetable.trains();
  root.userData.getPsdState = () =>
    TRACKS.map((tr, i) => ({
      line: tr.line,
      track: tr.track,
      maxOpen: psdRows[i]!.maxOpen(),
      display: psdRows[i]!.getDisplay(),
      clarity: psdRows[i]!.getClarity(),
    }));
  root.userData.getShelterState = () => shelter.snapshot();
  /** Joins the old service tunnel to the Ghost Station (its iron door becomes walkable, the tunnel's temporary end wall goes). */
  root.userData.setGhostLink = (on: boolean): void => shelterState.setGhostLink(on);
  shelterState.setGhostLink(true); // the Ghost Station is part of this build
  root.userData.getGhostState = () => ghost.snapshot();
  root.userData.getMapState = () => mapWall.snapshot();
  /** Shelter drill input (step 7): 0 = normal, 1 = the Baths are the shelter's water reserve and heat. */
  root.userData.setBathsReserve = (v: number, snap = false): void => baths.setReserve(v, snap);
  root.userData.getBathsState = () => baths.snapshot();
  root.userData.getCentrepieces = () => centrepieces.snapshot();
  root.userData.stageTrainsForPreset = (preset: PresetName): void => {
    stagedDiscY = STAGED_DISC_Y[preset] ?? null;
    stagedPreset = preset;
    syncDiscDisplays(stagedDiscY ?? disc.y, true);
    if (preset === 'bathsreserve') baths.setReserve(1, true);
    if (preset === 'towercabin') towerLift.stage(towerFloor(7) + 0.5, null);
    ghost.stage(preset);
    const drillStill = STAGED_SHELTER[preset];
    if (drillStill) {
      shelter.stage(...drillStill);
      if (drillStill[0] === 'sealed') lifts.stageForPreset('sealed');
      const ts = timetable.trains();
      trainsView.update(ts, ctx.camera.position);
      syncPsds(ts, 0, true);
      mapWall.updateTrains(ts);
      infoScreens.update(ts, realClock, etaForTracks(), true);
      syncDiscDisplays(stagedDiscY ?? disc.y, true);
    }
    const wingStill = STAGED_WINGS[preset];
    if (wingStill) wingDoors.stage(...wingStill);
    const ready = STAGED_TRAINS[preset];
    if (!ready) return;
    for (let i = 0; i < 16000 && !ready(timetable.trains()); i++) timetable.update(0.05);
    const ts = timetable.trains();
    trainsView.update(ts, ctx.camera.position);
    updateBridgeLight(ts);
    syncPsds(ts, 0, true);
    syncPortalWaves(ts, realClock);
    mapWall.updateTrains(ts);
    infoScreens.update(ts, realClock, etaForTracks(), true);
    centrepieces.stage(ts, etaForTracks());
    syncDiscDisplays(stagedDiscY ?? disc.y, true);
  };

  return {
    name: 'metro',
    object: root,
    finalize: async () => { await ghost.prepare(); await shelter.refuge.prepare(ctx.camera); await shelter.seal.prepare(ctx.camera); },
    update(f: FrameInfo): void {
      ghost.update(f.camera, f.dt);
      for (const part of [newels, fixtures, threshold, funicularView, droplets]) part.cull(f.camera);
      for (const c of railClips) c.update(f.camera);
      timetable.update(f.dt);
      shelter.step(f.dt);
      const reserve = shelterState.state.bathsReserve01;
      if (reserve !== lastReserve) {
        lastReserve = reserve;
        // the Baths register this on the metro root when they are part of the build
        (root.userData.setBathsReserve as ((v: number) => void) | undefined)?.(reserve);
      }
      const ts = timetable.trains();
      trainsView.update(ts, f.camera.position);
      updateBridgeLight(ts);
      syncPsds(ts, f.dt);
      mapWall.updateTrains(ts);
      infoScreens.update(ts, realClock, etaForTracks());
      centrepieces.update(f.dt, ts, etaForTracks);
      droplets.updateSim(timetable.time);
      for (let k = 0; k < ts.length; k++) {
        const t = ts[k]!;
        if (t.phase !== 'approaching') continue;
        const idx = trackIndexOf(t.line, t.track);
        if (lastPulsedIdByTrack[idx] !== t.id && timeToPortalMouth(t) <= 6.5) {
          lastPulsedIdByTrack[idx] = t.id;
          const bore = PORTALS[idx * 2]!;
          droplets.triggerPulse(bore.centre[0] - OCULUS.cx, bore.centre[2] - OCULUS.cz, timetable.time, PULSE_WEIGHT[t.line]);
        }
      }
    },
  };
}
