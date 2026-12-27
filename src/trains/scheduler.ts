import * as THREE from 'three';
import type { BuildContext, FrameInfo, TrainVoice, WorldModule } from '../core/types';
import { FLAGSHIP, FLAGSHIP_TRACK, ISLANDS, RAIL, TRACKS, flagshipLength } from '../layout';
import { interlocking, network } from '../tracks/network';
import { applyInteriorMapping } from '../flagship/exterior/interiorMap';
import { buildRoomProxyCubemap } from '../flagship/exterior/roomProxy';
import { applyFlagshipEnv, captureFlagshipEnv, createFlagshipExteriorMaterials } from '../flagship/exterior/materials';
import { buildFlagshipModel, poseFlagship, type VehicleDef } from '../flagship/exterior/body';
import { buildFlagshipDoors, type FlagshipDoorId } from '../flagship/exterior/doors';
import { buildFlagshipNameplate } from '../flagship/exterior/nameplate';
import { requestStaticShadowRefresh } from '../lighting/lighting';
import { SHADOW_LAYER, SectionManager } from '../flagship/interior/sectionManager';
import { flagshipDockedOffset } from '../flagship/interior/section';
import { boardingRegions, isAboard } from '../flagship/boarding';
import { heightAt, setTrainRegions } from '../player/navigation';
import { Traffic, stationTrafficOptions, type TrafficOptions, type Train, type TrackStateOut, type TPhase } from './traffic';

/**
 * Three.js glue for the traffic simulation (src/trains/traffic.ts): the Flagship's model, its voice, the TrainControl
 * API used by the ticket ritual / platform safety / signals, and the debug handles.
 * Only the Flagship runs (one 428.4 m train on F, docked at load). There is one model; it is lent to whichever traffic
 * train is active (the single-track line never holds two at once). Track F is straight, so the consist is posed as one
 * rigid body.
 */
const VOICE_ANCHOR_Z = 18; // near the Bow (model z)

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
  const uploadTarget = new THREE.WebGLRenderTarget(1, 1);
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
      ctx.renderer.compile(g, ctx.camera, compileScene);
      // upload its buffers now too (into a 1x1 target, nothing culled): showing it later never uploads mid-walk
      const culled: THREE.Object3D[] = [];
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.frustumCulled) {
          o.frustumCulled = false;
          culled.push(o);
        }
      });
      const prev = ctx.renderer.getRenderTarget();
      ctx.renderer.setRenderTarget(uploadTarget);
      ctx.renderer.render(g, ctx.camera);
      ctx.renderer.setRenderTarget(prev);
      for (const o of culled) o.frustumCulled = true;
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
  /** Traffic train id currently carrying the model (null: the Flagship is away). */
  let owner: number | null = null;
  let voice: TrainVoice | null = null;

  const traffic = new Traffic(seedRandom(), {
    onSpawn(t) {
      if (owner !== null) {
        console.warn(`trains: train ${t.id} spawned while train ${owner} holds the Flagship model; it stays invisible`);
        return;
      }
      owner = t.id;
      model.visible = true;
      voice = ctx.audio.createTrainVoice(anchor);
      stats.voicesCreated++;
    },
    onDespawn(t) {
      if (owner !== t.id) return;
      if (voice) stats.voicesDisposed++;
      voice?.dispose();
      voice = null;
      owner = null;
      model.visible = false;
    },
    onBrake(t) {
      if (owner === t.id) voice?.brake();
    },
    onDepart(t) {
      if (owner === t.id) voice?.depart();
    },
  }, interlocking, trafficOptions);

  if (screenshotMode) {
    // the Flagship standing at its platforms for a long dwell
    const docked = traffic.trainOnPlatform(FLAGSHIP_TRACK);
    // `?flagshipDwell=<s>` (shots of the departure / the empty track), else a long dwell
    const dwellParam = Number(new URLSearchParams(window.location.search).get('flagshipDwell'));
    if (docked) docked.dwell = Number.isFinite(dwellParam) && dwellParam > 0 ? dwellParam : 150;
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
      visible: owner === t.id && model.visible,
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

  /** Test hook: for the active train, the distance (m) of each rendered bogie point (every section) to the route path. */
  const bogieDeviation = (): { max: number; points: number } => {
    let max = 0;
    let points = 0;
    const p = new THREE.Vector3();
    const t = owner !== null ? traffic.trains[owner] : undefined;
    if (!t || !t.active || !t.route) return { max, points };
    model.updateMatrixWorld(true);
    for (const v of vehicles) {
      for (const bz of [v.bogieA, v.bogieB]) {
        p.set(0, 0, bz).applyMatrix4(model.matrixWorld); // rail-top frame
        // nearest point on any piece's path (independent of the sampling used to place the body)
        let best = Infinity;
        for (const pc of t.route.pieces) {
          const path = network.graph.paths[pc.pathIdx]!.path;
          const lo = Math.min(pc.sFrom, pc.sTo) - 200;
          const hi = Math.max(pc.sFrom, pc.sTo) + 200;
          const r = path.project(p.x, p.z, Math.max(0, lo), Math.min(path.length, hi));
          if (r.d < best) best = r.d;
        }
        max = Math.max(max, best);
        points++;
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

  const update = (f: FrameInfo): void => {
    traffic.update(f.dt);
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

  // pose the docked train before the first frame (shadow / environment captures see it in place)
  {
    const t = owner !== null ? traffic.trains[owner] : undefined;
    if (t && t.active && t.route) poseOne(t, vehicles);
  }

  /** One environment capture on FE beside the docked train (mid-length, y 3) for the exterior metals only. */
  const finalize = (c: BuildContext): void => {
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
    // the sun's shadow camera(s) also render the interior's shadow-proxy layer
    c.scene.traverse((o) => {
      const l = o as THREE.DirectionalLight;
      if (l.isDirectionalLight && l.castShadow) l.shadow.camera.layers.enable(SHADOW_LAYER);
    });
    // the yielded glass's program, compiled now (first sight of a real interior from the platform never compiles)
    if (windowMeshes[0]![0]) {
      const m0 = windowMeshes[0]![0]!;
      m0.material = yieldGlass;
      c.renderer.compile(m0, c.camera, c.scene);
      m0.material = exteriorMats.windows;
    }
    doors.applyEnv();
    (nameplate.material as THREE.MeshPhysicalMaterial).envMap = env;
    (nameplate.material as THREE.MeshPhysicalMaterial).needsUpdate = true;
    // Upload every LOD level now (geometry + programs), so a level first needed mid-run never hitches or shows up as a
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
    const culled: THREE.Object3D[] = [];
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.frustumCulled) {
        o.frustumCulled = false; // off-screen sections too
        culled.push(o);
      }
    });
    const rt = new THREE.WebGLRenderTarget(1, 1);
    const prevTarget = c.renderer.getRenderTarget();
    c.renderer.setRenderTarget(rt);
    c.renderer.render(model, c.camera);
    c.renderer.setRenderTarget(prevTarget);
    rt.dispose();
    for (const o of culled) o.frustumCulled = true;
    for (const l of lods) l.autoUpdate = true;
    model.visible = shown;
  };

  return {
    name: 'trains',
    object: root,
    update,
    finalize,
  };
}
