import * as THREE from 'three';
import type { BuildContext, FrameInfo, TrainVoice, WorldModule } from '../core/types';
import { ripe } from '../core/farm';
import { uploadBuffers } from '../core/upload';
import { startPrograms } from '../core/warmup';
import { FLAGSHIP, FLAGSHIP_TRACK, ISLANDS, RAIL, TRACKS, flagshipLength } from '../layout';
import { interlocking, network } from '../tracks/network';
import { applyInteriorMapping } from '../flagship/exterior/interiorMap';
import { buildRoomProxyCubemap } from '../flagship/exterior/roomProxy';
import { applyFlagshipEnv, captureFlagshipEnv, createFlagshipExteriorMaterials } from '../flagship/exterior/materials';
import { buildFlagshipModel, poseFlagship, type VehicleDef } from '../flagship/exterior/body';
import { buildFlagshipDoors, type FlagshipDoorId } from '../flagship/exterior/doors';
import { buildFlagshipNameplate } from '../flagship/exterior/nameplate';
import { requestStaticShadowRefresh } from '../lighting/lighting';
import { shedVisible } from '../world/shed/portalCull';
import { SHADOW_LAYER, SectionManager } from '../flagship/interior/sectionManager';
import { flagshipDockedOffset } from '../flagship/interior/section';
import { boardingRegions, isAboard } from '../flagship/boarding';
import { heightAt, setTrainRegions } from '../player/navigation';
import { Traffic, stationTrafficOptions, type TrafficOptions, type Train, type TrackStateOut, type TPhase } from './traffic';
import {
  STREAMLINER_LENGTH,
  STREAMLINER_LIVERY_COUNT,
  STREAMLINER_LIVERY_NAMES,
  STREAMLINER_VEHICLES,
  buildStreamliner,
  poseStreamliner,
  setStreamlinerLivery,
  type RigPoint,
} from './streamliner';

/**
 * Three.js glue for the traffic simulation (src/trains/traffic.ts): the Flagship model on F plus pooled articulated
 * classic streamliners on T1/T2/T5/T6 and the west carriage yard, their positional voices, culling, the TrainControl
 * API used by the ticket ritual / platform safety / boards / signals, and debug handles.
 */
const VOICE_ANCHOR_Z = 18; // near the Bow / cab (model z)
const CLASSIC_POOL = 6; // max simultaneous non-Flagship trains across outer tracks + west yard (POOL 7 - 1 Flagship)
const T2_TRACK = TRACKS.findIndex((t) => t.id === 'T2');
const T5_TRACK = TRACKS.findIndex((t) => t.id === 'T5');

interface StreamlinerSlot {
  holder: THREE.Group;
  model: THREE.Group;
  skinnedMeshes: THREE.SkinnedMesh[];
  anchor: THREE.Object3D;
  voice: TrainVoice | null;
  owner: number | null;
  livery: number;
}

export interface TrainControl {
  /** Tracks with no train present (arriving, dwelling or departing) and no reservation. */
  freeTracks(): number[];
  /** Tracks whose train is stopped or braking (a fallback when no slot is free for a new train). */
  occupiedTracks(): number[];
  /** True if a free pool slot exists to spawn a train. */
  hasFreeSlot(): boolean;
  /** Reserve the track: extend its dwelling train, or spawn one that arrives promptly. Returns false if impossible. */
  requestTrain(track: number): boolean;
  /** Currently reserved track indices. */
  reservedTracks(): number[];
  /** Read-only per-track state, one entry per TRACKS index (reused buffer, no allocation). */
  trackStates(): TrackState[];
  /**
   * Hold track k for `reason` ('doorway', 'aboard', ...): its dwelling train never departs while any reason is on;
   * clearing a reason leaves the others in force.
   */
  setHold(track: number, reason: string, on: boolean): void;
  /** The Flagship's own doors, all together (0 shut .. 1 open over FLAGSHIP_DOOR_MOTION.time); driven by platform safety. */
  setFlagshipDoors(t: number): void;
}
export const trainControl: TrainControl = {
  freeTracks: () => [],
  occupiedTracks: () => [],
  hasFreeSlot: () => false,
  requestTrain: () => false,
  reservedTracks: () => [],
  trackStates: () => [],
  setHold: () => {},
  setFlagshipDoors: () => {},
};

/** Read-only per-track train state (index = TRACKS index). The returned array and its entries are reused; do not retain. */
export interface TrackState {
  track: number;
  /** null when no train is on this track. */
  phase: Phase | null;
  /** Seconds elapsed in the current phase. */
  t: number;
  /** Total dwell duration of the current train (s). Extended while the departure route is blocked. */
  dwell: number;
  /** World z of the nose. */
  nose: number;
  speed: number;
  /** True while the departure is held (route blocked): doors stay shut, dwell keeps extending. */
  held: boolean;
  /** What the train on this track is doing. */
  moving: 'arriving' | 'dwelling' | 'departing' | null;
}

export type Phase = TPhase;

const seedRandom = (): (() => number) => Math.random;

export async function buildTrains(ctx: BuildContext): Promise<WorldModule> {
  const root = new THREE.Group();
  root.name = 'trains';
  const screenshotMode = new URLSearchParams(window.location.search).has('cam');
  // The Flagship stands at its platforms when the station opens.
  const trafficOptions: TrafficOptions = { ...stationTrafficOptions(), startDocked: FLAGSHIP_TRACK };

  const stats = { voicesCreated: 0, voicesDisposed: 0 };
  const exteriorMats = createFlagshipExteriorMaterials(ctx.materials, null);
  // interior-mapped windows: one small warm room rendered into a cubemap at load, ray-traced per pane
  const roomCube = buildRoomProxyCubemap(ctx.renderer, ctx.materials);
  exteriorMats.windows = applyInteriorMapping(exteriorMats.glass, roomCube, { roomDepth: 2.8, gain: 0.8 });
  await ripe(['flagship/body']);
  const { group: model, vehicles } = buildFlagshipModel(exteriorMats);
  model.visible = false;
  root.add(model);
  const lodNodes = model.children.filter((o): o is THREE.LOD => (o as THREE.LOD).isLOD);
  const doors = buildFlagshipDoors(exteriorMats);
  model.add(doors.group);
  const doorIds = Object.keys(doors.sections) as FlagshipDoorId[];
  const nameplate = buildFlagshipNameplate();
  model.add(nameplate);
  /**
   * The interior (Phase 3): shell + Promenade + stairs per section, in the model's frame so it rides with the train,
   * streamed by the SectionManager (built lazily, shown by tier, compiled ahead). Its walkable regions (plus the
   * boarding thresholds and Deck-1 landings) go to navigation through the docked pose, gated on the train standing
   * docked. Exterior windows of a section whose real interior shows turn to clear glass; the exterior's gasket returns
   * (seen as hairlines in every window from inside) hide while the camera is inside the body.
   */
  const interiorDocked = (): boolean => {
    const t = owner !== null ? traffic.trains[owner] : undefined;
    return !!t && t.active && t.kind === 'dwell' && traffic.phaseOf(t) === 'dwell';
  };
  const dockedOffset = flagshipDockedOffset();
  const boarding = boardingRegions();
  // clear glass for a section whose real interior shows: the fake-room shader yields; open doorways' room quads go
  const yieldGlass = exteriorMats.glass.clone();
  yieldGlass.name = 'flagshipWindowsYield';
  {
    const glassCompile = exteriorMats.glass.onBeforeCompile;
    yieldGlass.onBeforeCompile = (sh, r) => {
      glassCompile.call(exteriorMats.glass, sh, r);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aRoom2;\nvarying float vYieldSeed;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvYieldSeed = aRoom2.x;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vYieldSeed;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vYieldSeed < 0.0) discard; // an open doorway: the real room behind');
    };
    yieldGlass.customProgramCacheKey = () => 'flagshipWindowsYield';
  }
  const windowMeshes: THREE.Mesh[][] = lodNodes.map(() => []);
  const rubberMeshes: THREE.Mesh[] = [];
  /** Stand-in rooms behind the ends' glass: they yield to the real interior like the windows. */
  const endRoomMeshes: THREE.Mesh[][] = lodNodes.map(() => []);
  lodNodes.forEach((l, i) => {
    l.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.material === exteriorMats.windows) windowMeshes[i]!.push(m);
      if (m.name.endsWith('-endRoom')) endRoomMeshes[i]!.push(m);
      if (m.material === exteriorMats.rubber) rubberMeshes.push(m);
    });
  });
  let compileScene: THREE.Scene | null = null;
  const sections = new SectionManager(ctx.materials, {
    onBuilt: (_b, all) => {
      setTrainRegions([...boarding, ...all], dockedOffset, interiorDocked);
      shadowRefreshIn = 0.6; // debounced: one refresh after a run of builds
    },
    onVisible: (i, on) => {
      for (const m of windowMeshes[i]!) m.material = on ? yieldGlass : exteriorMats.windows;
      for (const m of endRoomMeshes[i]!) m.visible = !on;
    },
    compile: (g) => {
      if (!compileScene) return;
      const prev = ctx.renderer.getRenderTarget();
      ctx.renderer.setRenderTarget(ctx.frameTarget);
      startPrograms(ctx.renderer, g, ctx.camera, compileScene);
      ctx.renderer.setRenderTarget(prev);
      // upload its buffers now too: showing it later never uploads mid-walk
      uploadBuffers(ctx.renderer, g, ctx.camera);
    },
  });
  model.add(sections.group, sections.shadowGroup);
  sections.shadowGroup.visible = false; // casts only while docked (setDockedShadow)
  /** Seconds until the static sun map is re-rendered for newly built sections' shadow proxies (< 0: nothing pending). */
  let shadowRefreshIn = -1;
  setTrainRegions(boarding, dockedOffset, interiorDocked);
  let rubberShown = true;
  const camLocal = new THREE.Vector3();
  const feetAboard = (): boolean => {
    const f = (window as unknown as { __meridian?: { feet?: THREE.Vector3 } }).__meridian?.feet;
    return !!f && interiorDocked() && isAboard(f);
  };

  /**
   * The Flagship casts into the static sun shadow map only while it stands docked: its opaque body meshes (every LOD;
   * not the glass, the moving door leaves or the nameplate) cast while docked, and the static map is refreshed once when
   * it comes to rest and once when it starts to leave, so a moving train never leaves a ghost shadow behind.
   */
  const casters: THREE.Mesh[] = [];
  for (const l of lodNodes) {
    l.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m.material as THREE.Material).transparent) casters.push(m);
    });
  }
  let castingDocked = false;
  const setDockedShadow = (on: boolean): void => {
    if (on === castingDocked) return;
    castingDocked = on;
    for (const m of casters) m.castShadow = on;
    sections.shadowGroup.visible = on;
    requestStaticShadowRefresh();
  };
  /** Door opening as driven by platform safety, and a debug override (`?flagshipDoors=open|<t>`, holdFlagshipDoors()). */
  let doorT = 0;
  const doorParam = new URLSearchParams(window.location.search).get('flagshipDoors');
  let doorForced: number | null = doorParam === 'open' ? 1 : doorParam !== null && Number.isFinite(Number(doorParam)) ? Number(doorParam) : null;
  let doorShown = -1;
  let doorPosed = -1;
  const anchor = new THREE.Object3D();
  anchor.name = 'voiceAnchor';
  anchor.position.set(0, 1 - RAIL.topY, VOICE_ANCHOR_Z); // model frame: rail top at y 0
  model.add(anchor);
  /** Traffic train id currently carrying the Flagship model (null: the Flagship is away). */
  let owner: number | null = null;
  let voice: TrainVoice | null = null;

  // Classic streamliner pool (shared cached geometry/textures inside buildStreamliner).
  const classicSlots: StreamlinerSlot[] = [];
  const classicByOwner = new Map<number, StreamlinerSlot>();
  for (let i = 0; i < CLASSIC_POOL; i++) {
    const sm = buildStreamliner(ctx, i % STREAMLINER_LIVERY_COUNT);
    const skinnedMeshes: THREE.SkinnedMesh[] = [];
    // Pre-populate each SkinnedMesh's boundingSphere so Three.js sortObjects never calls computeBoundingSphere()
    // after releaseOnUpload frees the shared static position/skinIndex/skinWeight arrays.
    sm.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, STREAMLINER_LENGTH / 2), STREAMLINER_LENGTH / 2 + 16);
      skinnedMeshes.push(m);
    });
    const holder = new THREE.Group();
    holder.name = `streamliner-${i}`;
    holder.visible = false;
    holder.add(sm);
    const sAnchor = new THREE.Object3D();
    sAnchor.name = 'voiceAnchor';
    const bones = sm.userData.bones as THREE.Bone[];
    sAnchor.position.set(0, 1, VOICE_ANCHOR_Z - STREAMLINER_VEHICLES[0]!.centre);
    bones[0]!.add(sAnchor);
    root.add(holder);
    classicSlots.push({ holder, model: sm, skinnedMeshes, anchor: sAnchor, voice: null, owner: null, livery: i % STREAMLINER_LIVERY_COUNT });
  }
  const pickRandomLivery = (): number => {
    const used = new Set<number>();
    for (const s of classicByOwner.values()) used.add(s.livery);
    const fresh: number[] = [];
    for (let i = 0; i < STREAMLINER_LIVERY_COUNT; i++) if (!used.has(i)) fresh.push(i);
    const pool = fresh.length > 0 ? fresh : Array.from({ length: STREAMLINER_LIVERY_COUNT }, (_, i) => i);
    return pool[Math.floor(Math.random() * pool.length)]!;
  };
  const isFlagshipTrain = (t: Train): boolean => t.homePlatform === FLAGSHIP_TRACK || t.platform === FLAGSHIP_TRACK;

  const traffic = new Traffic(seedRandom(), {
    onSpawn(t) {
      if (isFlagshipTrain(t)) {
        if (owner !== null) {
          console.warn(`trains: train ${t.id} spawned while train ${owner} holds the Flagship model; it stays invisible`);
          return;
        }
        owner = t.id;
        model.visible = true;
        voice = ctx.audio.createTrainVoice(anchor);
        stats.voicesCreated++;
        return;
      }
      const slot = classicSlots.find((s) => s.owner === null);
      if (!slot) {
        console.warn(`trains: no free streamliner slot for train ${t.id}`);
        return;
      }
      const liv = pickRandomLivery();
      slot.owner = t.id;
      slot.livery = liv;
      setStreamlinerLivery(slot.model, liv);
      slot.holder.visible = true;
      slot.voice = ctx.audio.createTrainVoice(slot.anchor);
      classicByOwner.set(t.id, slot);
      stats.voicesCreated++;
    },
    onDespawn(t) {
      if (owner === t.id) {
        if (voice) stats.voicesDisposed++;
        voice?.dispose();
        voice = null;
        owner = null;
        model.visible = false;
        return;
      }
      const slot = classicByOwner.get(t.id);
      if (!slot) return;
      if (slot.voice) stats.voicesDisposed++;
      slot.voice?.dispose();
      slot.voice = null;
      slot.owner = null;
      slot.holder.visible = false;
      classicByOwner.delete(t.id);
    },
    onBrake(t) {
      if (owner === t.id) voice?.brake();
      else classicByOwner.get(t.id)?.voice?.brake();
    },
    onDepart(t) {
      if (owner === t.id) voice?.depart();
      else classicByOwner.get(t.id)?.voice?.depart();
    },
  }, interlocking, trafficOptions);

  // Boot-time station population: two classic streamliners docked symmetrically beside the Flagship + one stabled in the west yard.
  const dockedT2 = T2_TRACK >= 0 ? traffic.startDockPlatform(T2_TRACK) : null;
  const dockedT5 = T5_TRACK >= 0 ? traffic.startDockPlatform(T5_TRACK) : null;
  traffic.stable('Y2', 35);

  if (screenshotMode) {
    // Showcase state: Flagship on F plus two contrasting classic streamliners on Platforms 2 & 3.
    const params = new URLSearchParams(window.location.search);
    const docked = traffic.trainOnPlatform(FLAGSHIP_TRACK);
    const dwellParam = Number(params.get('flagshipDwell'));
    if (docked) docked.dwell = Number.isFinite(dwellParam) && dwellParam > 0 ? dwellParam : 150;
    const sisterParam = Number(params.get('sisterDwell'));
    const sisterDwell = Number.isFinite(sisterParam) && sisterParam > 0 ? sisterParam : 150;
    if (dockedT2) {
      dockedT2.dwell = sisterDwell;
      const slot = classicByOwner.get(dockedT2.id);
      if (slot) {
        slot.livery = 1 % STREAMLINER_LIVERY_COUNT; // Deep Emerald Green & Gold
        setStreamlinerLivery(slot.model, slot.livery);
      }
    }
    if (dockedT5) {
      dockedT5.dwell = sisterDwell;
      const slot = classicByOwner.get(dockedT5.id);
      if (slot) {
        slot.livery = (STREAMLINER_LIVERY_COUNT >= 4 ? 3 : 2) % STREAMLINER_LIVERY_COUNT; // Orient Burgundy & Cream (grand) / Midnight Navy (classic)
        setStreamlinerLivery(slot.model, slot.livery);
      }
    }
    traffic.setNextArrival(70);
  }

  // ----------------------------------------------------------------------------------------- API
  const stateBuf: TrackStateOut[] = TRACKS.map((_, i) => ({ track: i, phase: null, t: 0, dwell: 0, nose: 0, speed: 0, held: false, moving: null }));
  trainControl.freeTracks = () => traffic.freePlatforms().filter((k) => !traffic.trains.some((x) => x.active && x.reserved && x.platform === k));
  trainControl.occupiedTracks = () =>
    traffic.trains.filter((x) => x.active && x.platform !== null && (x.kind === 'dwell' || x.kind === 'arrival' || x.kind === 'shuntOut')).map((x) => x.platform!);
  trainControl.hasFreeSlot = () => traffic.trains.some((x) => !x.active);
  trainControl.trackStates = () => traffic.trackStates(stateBuf) as TrackState[];
  trainControl.reservedTracks = () => traffic.trains.filter((x) => x.active && x.reserved && x.platform !== null).map((x) => x.platform!);
  trainControl.requestTrain = (k: number) => traffic.requestTrain(k);
  trainControl.setHold = (k: number, reason: string, on: boolean) => traffic.setHold(k, reason, on);
  trainControl.setFlagshipDoors = (t: number) => {
    doorT = t;
  };

  const w = window as unknown as { __meridian: Record<string, unknown> };
  w.__meridian.trains = () => ({
    ...traffic.stats,
    voicesCreated: stats.voicesCreated,
    voicesDisposed: stats.voicesDisposed,
    reserved: trainControl.reservedTracks().map((i) => TRACKS[i]?.id),
    trains: traffic.trains.map((t, i) => ({
      slot: i,
      active: t.active,
      track: t.platform !== null ? TRACKS[t.platform]!.id : null,
      kind: t.active ? t.kind : null,
      route: t.active ? t.routeName : null,
      phase: t.kind === 'stabled' ? 'stabled' : traffic.phaseOf(t),
      noseZ: t.active ? traffic.noseZ(t) : 0,
      leaderU: t.u,
      speed: t.v,
      visible: owner === t.id ? model.visible : classicByOwner.has(t.id),
      livery: owner === t.id ? null : classicByOwner.get(t.id)?.livery ?? null,
      liveryName: owner === t.id ? 'flagship' : classicByOwner.has(t.id) ? STREAMLINER_LIVERY_NAMES[classicByOwner.get(t.id)!.livery] ?? null : null,
      reserved: t.reserved,
      held: t.held,
      waiting: t.waiting,
    })),
  });
  w.__meridian.traffic = traffic;
  w.__meridian.flagshipDoors = () => doors.state();
  w.__meridian.flagshipSections = () => sections.snapshot();
  /** Debug: walkable ground at world (x, z) for feet near y (navigation.heightAt). */
  w.__meridian.heightAt = (x: number, z: number, y?: number) => heightAt(x, z, y);
  w.__meridian.flagshipShadow = () => ({ casting: castingDocked, casters: casters.filter((m) => m.castShadow).length });
  /** Debug: hold every Flagship door open (true), at an opening t in [0, 1] (number), or hand them back to safety (false). */
  w.__meridian.holdFlagshipDoors = (on: boolean | number) => {
    doorForced = typeof on === 'number' ? on : on ? 1 : null;
  };

  /** Test hook: for every active train, the distance (m) of each rendered bogie point to the route path. */
  const bogieDeviation = (): { max: number; points: number } => {
    let max = 0;
    let points = 0;
    const p = new THREE.Vector3();
    const checkBogie = (t: Train, bx: number, by: number, bz: number): void => {
      void by;
      if (!t.route) return;
      let best = Infinity;
      for (const pc of t.route.pieces) {
        const path = network.graph.paths[pc.pathIdx]!.path;
        const lo = Math.min(pc.sFrom, pc.sTo) - 200;
        const hi = Math.max(pc.sFrom, pc.sTo) + 200;
        const r = path.project(bx, bz, Math.max(0, lo), Math.min(path.length, hi));
        if (r.d < best) best = r.d;
      }
      max = Math.max(max, best);
      points++;
    };
    const t = owner !== null ? traffic.trains[owner] : undefined;
    if (t && t.active && t.route) {
      model.updateMatrixWorld(true);
      for (const v of vehicles) {
        for (const bz of [v.bogieA, v.bogieB]) {
          p.set(0, 0, bz).applyMatrix4(model.matrixWorld); // rail-top frame
          checkBogie(t, p.x, p.y, p.z);
        }
      }
    }
    for (const [tid, slot] of classicByOwner) {
      const ct = traffic.trains[tid];
      if (!ct || !ct.active || !ct.route) continue;
      poseClassic(ct, slot);
      slot.holder.updateMatrixWorld(true);
      const bones = slot.model.userData.bones as THREE.Bone[];
      for (let k = 0; k < STREAMLINER_VEHICLES.length; k++) {
        const v = STREAMLINER_VEHICLES[k]!;
        const bone = bones[k]!;
        for (const bz of [v.bogieA, v.bogieB]) {
          p.set(0, RAIL.topY, bz - v.centre).applyMatrix4(bone.matrixWorld);
          checkBogie(ct, p.x, p.y, p.z);
        }
      }
    }
    return { max, points };
  };
  w.__meridian.bogieDeviation = bogieDeviation;

  /** Test hook: reservation conflicts between trains right now (shared edge / node), plus the max speed with any end of a train in the throat zone. */
  const routeCheck = (): { conflicts: string[]; throatMaxV: number; nan: boolean } => {
    const owner = new Map<string, number>();
    const conflicts: string[] = [];
    let throatMaxV = 0;
    let nan = false;
    for (const t of traffic.trains) {
      if (!t.active || !t.route) continue;
      if (!Number.isFinite(t.u) || !Number.isFinite(t.v)) nan = true;
      const rear = Math.max(0, t.u - t.length);
      const claim = (key: string): void => {
        const o = owner.get(key);
        if (o !== undefined && o !== t.id) conflicts.push(`${key} train ${o} & ${t.id}`);
        owner.set(key, t.id);
      };
      if (t.kind === 'stabled') claim(`e${t.route.pieces[0]!.edge}`);
      else {
        for (const pc of t.route.pieces) {
          if (pc.u1 > rear + 0.01 && pc.u0 < t.u - 0.01) claim(`e${pc.edge}`);
          if (pc.nodeEnd >= 0 && pc.u1 > rear + 0.01 && pc.u1 <= t.u + 0.01) claim(`n${pc.nodeEnd}`);
        }
        const zs = [traffic.noseZ(t), t.route.outwardPose(t.orient > 0 ? t.u - t.length : t.u).z];
        if (!t.waiting && t.v > 0.01 && zs.some((z) => z > 392 && z < 870)) throatMaxV = Math.max(throatMaxV, t.v);
      }
    }
    return { conflicts, throatMaxV, nan };
  };
  w.__meridian.routeCheck = routeCheck;

  // ----------------------------------------------------------------------------------------- frame
  const pose = { x: 0, z: 0, h: 0 };
  const midPose = { x: 0, z: 0, h: 0 };
  const endPose = { x: 0, z: 0, h: 0 };
  const trainBox = new THREE.Box3();
  const trainPt = new THREE.Vector3();
  const poseOne = (t: Train, defs: readonly VehicleDef[]): void => {
    const route = t.route!;
    const orient = t.orient;
    const u = t.u;
    poseFlagship(model, defs, (d, out) => {
      const ud = orient > 0 ? u - d : u - t.length + d;
      route.outwardPose(ud, pose);
      out.x = pose.x;
      out.z = pose.z;
      out.y = route.yAt(ud);
    });
  };
  const poseClassic = (t: Train, slot: StreamlinerSlot): void => {
    const route = t.route!;
    const orient = t.orient;
    const u = t.u;
    poseStreamliner(slot.model, (d: number, out: RigPoint) => {
      const ud = orient > 0 ? u - d : u - t.length + d;
      route.outwardPose(ud, pose);
      out.x = pose.x;
      out.z = pose.z;
      out.y = route.yAt(ud);
    });
    const udMid = Math.max(0, u - t.length / 2);
    route.outwardPose(udMid, midPose);
    const my = route.yAt(udMid) + 2;
    for (const m of slot.skinnedMeshes) {
      if (m.boundingSphere) {
        m.boundingSphere.center.set(midPose.x, my, midPose.z);
        m.boundingSphere.radius = STREAMLINER_LENGTH / 2 + 16;
      }
    }
  };

  const update = (f: FrameInfo): void => {
    traffic.update(f.dt);
    // Conservative frustum + North-Wall portal culling for all classic streamliners (zero shadows -> always safe to cull).
    for (const [tid, slot] of classicByOwner) {
      const ct = traffic.trains[tid];
      if (!ct || !ct.active || !ct.route) {
        slot.holder.visible = false;
        continue;
      }
      const uHead = ct.u;
      const uMid = Math.max(0, ct.u - ct.length * 0.5);
      const uTail = Math.max(0, ct.u - ct.length);
      trainBox.makeEmpty();
      for (const ud of [uHead, uMid, uTail]) {
        ct.route.outwardPose(ud, endPose);
        const y = ct.route.yAt(ud);
        trainBox.expandByPoint(trainPt.set(endPose.x - 3.2, y - 0.5, endPose.z - 3.2));
        trainBox.expandByPoint(trainPt.set(endPose.x + 3.2, y + 5.2, endPose.z + 3.2));
      }
      const vis = shedVisible(f.camera, trainBox);
      slot.holder.visible = vis;
      if (vis) poseClassic(ct, slot);
      slot.voice?.setSpeed(ct.v);
    }

    const t = owner !== null ? traffic.trains[owner] : undefined;
    setDockedShadow(!!t && t.active && t.kind === 'dwell' && traffic.phaseOf(t) === 'dwell' && model.visible);
    if (shadowRefreshIn >= 0) {
      shadowRefreshIn -= f.dt;
      if (shadowRefreshIn < 0 && castingDocked) requestStaticShadowRefresh();
    }
    if (!t || !t.active || !t.route) return;
    poseOne(t, vehicles);
    // interior streaming from the camera in the train's frame
    model.updateMatrixWorld();
    camLocal.copy(f.camera.position);
    model.worldToLocal(camLocal);
    sections.update(camLocal, feetAboard(), f.dt);
    const inBody = Math.abs(camLocal.x) < FLAGSHIP.bodyWidth / 2 && camLocal.z > 0 && camLocal.z < flagshipLength() && camLocal.y > 0 && camLocal.y < 9.5;
    if (inBody === rubberShown) {
      rubberShown = !inBody;
      for (const m of rubberMeshes) m.visible = rubberShown;
    }
    voice?.setSpeed(t.v);
    // doors: pose when the opening changes; show each door's leaves only while its section is cut (LOD 0 / 1)
    const dt = doorForced ?? doorT;
    if (dt !== doorPosed) {
      doorPosed = dt;
      for (const id of doorIds) for (const side of ['west', 'east'] as const) doors.setOpen(id, side, dt);
    }
    let shown = 0;
    doorIds.forEach((id, k) => {
      if (lodNodes[doors.sections[id]]!.getCurrentLevel() < 2) shown |= 1 << k;
    });
    if (shown !== doorShown) {
      doorShown = shown;
      doorIds.forEach((id, k) => doors.setShown(id, (shown & (1 << k)) !== 0));
    }
  };

  // pose all docked / stabled trains before the first frame (shadow / environment captures see them in place)
  {
    const t = owner !== null ? traffic.trains[owner] : undefined;
    if (t && t.active && t.route) poseOne(t, vehicles);
    for (const [tid, slot] of classicByOwner) {
      const ct = traffic.trains[tid];
      if (ct && ct.active && ct.route) poseClassic(ct, slot);
    }
  }

  /** One environment capture on FE beside the docked train (mid-length, y 3) for the exterior metals only. */
  const finalize = async (c: BuildContext): Promise<void> => {
    const fe = ISLANDS.find((i) => i.id === 'FE')!;
    const at = new THREE.Vector3(fe.centerX, 3, RAIL.trainStopNoseZ + flagshipLength() / 2);
    const wasVisible = model.visible;
    model.visible = false; // the train must not reflect itself
    const env = captureFlagshipEnv(c.renderer, c.scene, at);
    model.visible = wasVisible;
    applyFlagshipEnv(exteriorMats, env);
    yieldGlass.envMap = env;
    yieldGlass.needsUpdate = true;
    compileScene = c.scene;
    sections.prepare();
    // the sun's shadow camera(s) also render the interior's shadow-proxy layer
    c.scene.traverse((o) => {
      const l = o as THREE.DirectionalLight;
      if (l.isDirectionalLight && l.castShadow) l.shadow.camera.layers.enable(SHADOW_LAYER);
    });
    doors.applyEnv();
    (nameplate.material as THREE.MeshPhysicalMaterial).envMap = env;
    (nameplate.material as THREE.MeshPhysicalMaterial).needsUpdate = true;
    // the programs that go with the train's own capture; the yielded glass's too (first sight of a real interior from the platform never compiles)
    const m0 = windowMeshes[0]![0];
    startPrograms(c.renderer, model, c.camera, c.scene);
    if (m0) {
      m0.material = yieldGlass;
      startPrograms(c.renderer, m0, c.camera, c.scene);
      m0.material = exteriorMats.windows;
    }
    // Upload every LOD level now (geometry; its programs are on their way), so a level first needed mid-run never hitches or shows up as a
    // GPU resource change: render the model alone, all levels forced visible, into a 1x1 target.
    const lods: THREE.LOD[] = [];
    model.traverse((o) => {
      if ((o as THREE.LOD).isLOD) lods.push(o as THREE.LOD);
    });
    const shown = model.visible;
    model.visible = true;
    for (const l of lods) {
      l.autoUpdate = false;
      for (const lv of l.levels) lv.object.visible = true;
    }
    uploadBuffers(c.renderer, model, c.camera);
    for (const l of lods) l.autoUpdate = true;
    model.visible = shown;
    // Warm up every streamliner livery (textures + standard & brushed normalMap shaders) so mid-session spawns never hitch.
    const s0 = classicSlots[0];
    if (s0) {
      const was = s0.holder.visible;
      const origLiv = s0.livery;
      s0.holder.visible = true;
      for (let liv = 0; liv < STREAMLINER_LIVERY_COUNT; liv++) {
        setStreamlinerLivery(s0.model, liv);
        if (liv === 0 || liv === STREAMLINER_LIVERY_COUNT - 1) startPrograms(c.renderer, s0.model, c.camera, c.scene);
        uploadBuffers(c.renderer, s0.model, c.camera);
      }
      setStreamlinerLivery(s0.model, origLiv);
      s0.holder.visible = was;
    }
  };

  return {
    name: 'trains',
    object: root,
    update,
    finalize,
  };
}
