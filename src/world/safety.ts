import * as THREE from 'three';
import { farmed, ripe } from '../core/farm';
import { hallVersion } from '../core/hallVersion';
import { shapeLibrary } from '../materials/shapeLibrary';
import type { BuildContext, FrameInfo, WorldModule } from '../core/types';
import { FLAGSHIP, FLAGSHIP_DOORS, FLAGSHIP_DOOR_MOTION as DM, FLAGSHIP_TRACK, ISLANDS, PLATFORM_SAFETY as PS, RAIL, SHED, TRACKS, platformEdges } from '../layout';
import { buildFlagshipTicket, buildTicket, tickets } from '../core/ticket';
import { trainControl } from '../trains/scheduler';
import { finish, mesh, tinted } from './shed/common';
import { buildLeaf, buildRun, emptyParts, STANDARD_HALF_OPEN, type DoorSpec, type RunParts } from './safety/parts';
import { buildEdgeLight } from './safety/edgeLight';
import {
  buildGrandLeaf,
  buildGrandRun,
  emptyGrandParts,
  GRAND_PART_KEYS,
  makeHonedLimestoneTexture,
  makeVerdeMarbleTexture,
  type BarrierTier,
  type GrandParts,
} from './safety/grandBarriers';
import { flagshipDoorState, inThreshold, isAboard } from '../flagship/boarding';

/**
 * Phase 4D: half-height platform edge doors (brass + bevelled glass, matching the ticket gates) along every served
 * platform face (platformEdges(): F has one on FW and one on FE, driven together), plus a glowing edge line that
 * pulses amber when a train approaches / leaves. Sister faces use PLATFORM_SAFETY.sisterDoorOffsets; the Flagship faces
 * use FLAGSHIP_DOORS with each door's own clear opening (1.6 m guest doors, 4.0 m Atrium portal).
 * In Restored Grandeur (`hallVersion === 'grand'`), the uniform barrier is replaced by three distinct architectural
 * barrier tiers (`F` low yacht rail + monumental portals, `A` sunlit cream-marble/walnut glass, `C` tall verde-marble
 * cast-iron windbreak + backlit timetable totems). Classic (`?hall=classic`) stays bit-for-bit unchanged.
 * Only the Flagship's doors ever open: while it dwells AND the player holds a Flagship ticket (spec §7). They never close
 * on a player standing in an opening (the train is held at the platform meanwhile). Sister-track doors stay shut until
 * the Phase 8 sister trains.
 */
const LEAF_OFFSET = 0.115; // leaves run on the track side of the posts, hidden behind the fixed bays
const SOUND_RANGE = 45;
/** The player counts as "in the opening" within this distance (m) of the barrier line, either side. */
const THRESHOLD_DEPTH = 0.9;
const ease = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function place(parts: RunParts, into: RunParts, m: THREE.Matrix4): void {
  for (const k of ['dark', 'wood', 'brass', 'glass'] as const) for (const g of parts[k]) into[k].push(g.applyMatrix4(m));
}

function placeGrand(parts: GrandParts, into: GrandParts, m: THREE.Matrix4): void {
  for (const k of GRAND_PART_KEYS) for (const g of parts[k]) into[k].push(g.applyMatrix4(m));
}

const runZMax = (track: number): number => (TRACKS[track]!.id === 'F' ? PS.flagshipZMax : PS.zMax);
type Edge = ReturnType<typeof platformEdges>[number];
/** World x of the barrier line on a platform face. */
const edgeAt = (e: Edge): number => (e.side === 'west' ? e.island.xMin + PS.barrierInset : e.island.xMax - PS.barrierInset);
const edgeTier = (e: Edge): BarrierTier => {
  const id = TRACKS[e.track]!.id;
  if (id === 'F') return 'F';
  return e.island.id === 'A' ? 'A' : 'C';
};
function faces(): { edges: Edge[]; doors: DoorSpec[][] } {
  // ---------------------------------------------------------------- platform faces + door z centres (world)
  const edges = platformEdges();
  /** Door openings (world z centre + half clear opening) on a face served by `track`. */
  const doorsFor = (track: number): DoorSpec[] =>
    TRACKS[track]!.id === 'F'
      ? FLAGSHIP_DOORS.map((d) => ({ z: FLAGSHIP.noseZ + d.offset, half: d.opening / 2 }))
      : PS.sisterDoorOffsets.map((o) => ({ z: FLAGSHIP.noseZ + o, half: STANDARD_HALF_OPEN }));
  const doors: DoorSpec[][] = edges.map((e) => {
    const zMax = runZMax(e.track);
    return doorsFor(e.track).filter((d) => d.z - d.half > PS.zMin + 0.4 && d.z + d.half < zMax - 0.4);
  });
  return { edges, doors };
}

function crossSegments(): [number, number][] {
  return [
    [SHED.xMin + 0.3, ISLANDS[0]!.xMin + PS.barrierInset],
    ...ISLANDS.slice(0, -1).map((isl, i): [number, number] => [isl.xMax - PS.barrierInset, ISLANDS[i + 1]!.xMin + PS.barrierInset]),
    [ISLANDS[ISLANDS.length - 1]!.xMax - PS.barrierInset, SHED.xMax - 0.3],
  ];
}

/** Everything of the classic barriers that stands still, one geometry per material. */
export function safetyShapesClassic(): Record<keyof RunParts, THREE.BufferGeometry> {
  const { edges, doors } = faces();
  const all = emptyParts();
  edges.forEach((e, k) => {
    place(buildRun(PS.zMin, runZMax(e.track), doors[k]!), all, new THREE.Matrix4().makeTranslation(edgeAt(e), 0, 0));
  });
  const crossM = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  for (const [x0, x1] of crossSegments()) {
    const m = new THREE.Matrix4().makeTranslation(0, 0, PS.zMin).multiply(crossM);
    place(buildRun(x0, x1, []), all, m);
  }
  const ctx = { materials: shapeLibrary } as BuildContext;
  return { dark: finish(ctx, all.dark, 'darkMarble'), wood: finish(ctx, all.wood, 'wood'), brass: finish(ctx, all.brass, 'brass'), glass: finish(ctx, all.glass, 'glass') };
}

/** Everything of the Restored Grandeur barriers that stands still, one geometry per material. */
export function safetyShapesGrand(): Record<keyof GrandParts, THREE.BufferGeometry> {
  const { edges, doors } = faces();
  const all = emptyGrandParts();
  edges.forEach((e, k) => {
    const trackSide: 1 | -1 = e.side === 'west' ? -1 : 1;
    placeGrand(buildGrandRun(edgeTier(e), PS.zMin, runZMax(e.track), doors[k]!, trackSide, e.island.id === 'FE'), all, new THREE.Matrix4().makeTranslation(edgeAt(e), 0, 0));
  });
  // Cross-platform north buffer spans (z = 107.65): match adjacent platform tier; R_y(+pi/2) maps local -x to world +z (track/buffer side).
  const crossTiers: readonly BarrierTier[] = ['A', 'A', 'F', 'C', 'C'];
  const crossM = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  crossSegments().forEach(([x0, x1], i) => {
    const m = new THREE.Matrix4().makeTranslation(0, 0, PS.zMin).multiply(crossM);
    placeGrand(buildGrandRun(crossTiers[i]!, x0, x1, [], -1), all, m);
  });
  const ctx = { materials: shapeLibrary } as BuildContext;
  const f = (bag: THREE.BufferGeometry[], key: Parameters<BuildContext['materials']['tileSize']>[0]): THREE.BufferGeometry =>
    bag.length ? finish(ctx, bag, key) : new THREE.BufferGeometry();
  return {
    limestone: f(all.limestone, 'columnMarble'),
    limestoneFE: f(all.limestoneFE, 'columnMarble'),
    cream: f(all.cream, 'columnMarble'),
    verde: f(all.verde, 'darkMarble'),
    bronze: f(all.bronze, 'brass'),
    gilt: f(all.gilt, 'brass'),
    iron: f(all.iron, 'castIron'),
    walnut: f(all.walnut, 'wood'),
    glassClear: f(all.glassClear, 'glass'),
    glassTint: f(all.glassTint, 'glass'),
  };
}

/** Backwards-compatible wrapper keyed to the active `hallVersion`. */
export const safetyShapes = (): Record<keyof RunParts, THREE.BufferGeometry> | Record<keyof GrandParts, THREE.BufferGeometry> =>
  hallVersion === 'grand' ? safetyShapesGrand() : safetyShapesClassic();

export async function buildSafety(ctx: BuildContext): Promise<WorldModule> {
  const isGrand = hallVersion === 'grand';
  await ripe([isGrand ? 'hall/safety/grand' : 'hall/safety/classic']);
  const root = new THREE.Group();
  root.name = 'safety';

  const { edges, doors } = faces();
  const edgeX = edges.map(edgeAt), edgeDir = edges.map((e) => (e.side === 'west' ? -1 : 1));
  const isFlagshipEdge = edges.map((e) => TRACKS[e.track]!.id === 'F');

  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, count: number, shared?: THREE.InstancedMesh): THREE.InstancedMesh => {
    const m = new THREE.InstancedMesh(geo, mat, count);
    if (shared) m.instanceMatrix = shared.instanceMatrix;
    m.castShadow = cast;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    return m;
  };

  interface LeafGroup {
    key: string;
    tier: BarrierTier | 'classic';
    half: number;
    count: number;
    primary?: THREE.InstancedMesh;
  }
  const groups: LeafGroup[] = [];
  const slot: [LeafGroup, number][][] = doors.map((list, ei) => {
    const tier: BarrierTier | 'classic' = isGrand ? edgeTier(edges[ei]!) : 'classic';
    return list.map((d) => {
      const key = `${tier}:${d.half}`;
      let gr = groups.find((g) => g.key === key);
      if (!gr) groups.push((gr = { key, tier, half: d.half, count: 0 }));
      const at = gr.count;
      gr.count += 2;
      return [gr, at];
    });
  });

  if (isGrand) {
    const all = farmed('hall/safety/grand', safetyShapesGrand);
    const brassBase = ctx.materials.get('brass');
    const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
    const tune = <T extends THREE.Texture>(t: T): T => { t.anisotropy = aniso; return t; };

    // Calm honed cream travertine (FW + Flagship cross) — zero fracture veins or driftwood streaks
    const fwStone = makeHonedLimestoneTexture(0xeae0cc, 0xdccfba, 0.56);
    const limestone = new THREE.MeshStandardMaterial({
      name: 'barrierLimestone',
      map: tune(fwStone.map),
      roughnessMap: tune(fwStone.roughnessMap),
      roughness: 1.0,
      metalness: 0,
      envMapIntensity: 0.9,
    });

    // Cooler honed greige-limestone (FE dark slate gallery curb)
    const feStone = makeHonedLimestoneTexture(0xc8c4bc, 0xb5b1a8, 0.50);
    const limestoneFE = new THREE.MeshStandardMaterial({
      name: 'barrierLimestoneFE',
      map: tune(feStone.map),
      roughnessMap: tune(feStone.roughnessMap),
      roughness: 1.0,
      metalness: 0,
      envMapIntensity: 0.9,
    });

    // Polished calm ivory-cream limestone (Platforms 1-2 sunlit heritage barrier)
    const aStone = makeHonedLimestoneTexture(0xf2e8d4, 0xe4d7be, 0.34);
    const cream = new THREE.MeshStandardMaterial({
      name: 'barrierCreamMarble',
      map: tune(aStone.map),
      roughnessMap: tune(aStone.roughnessMap),
      roughness: 1.0,
      metalness: 0,
      envMapIntensity: 0.95,
    });

    // Calm antique deep verde-marble (Platforms 3-4 sleeper barrier, zero neon lightning veins)
    const verdeTex = makeVerdeMarbleTexture();
    const verde = new THREE.MeshStandardMaterial({
      name: 'barrierVerdeMarble',
      map: tune(verdeTex.map),
      roughnessMap: tune(verdeTex.roughnessMap),
      roughness: 1.0,
      metalness: 0,
      envMapIntensity: 1.05,
    });

    // Luminous patinated Beaux-Arts architectural bronze & soft water-gilded brass (uses scene-wide shed/sky PMREM)
    const bronze = new THREE.MeshStandardMaterial({
      name: 'barrierBronze',
      color: 0xb49460,
      metalness: 0.88,
      roughness: 0.28,
      roughnessMap: brassBase.roughnessMap,
      envMapIntensity: 1.45,
    });
    const gilt = new THREE.MeshStandardMaterial({
      name: 'barrierGilt',
      color: 0xe2bc72,
      metalness: 0.92,
      roughness: 0.24,
      roughnessMap: brassBase.roughnessMap,
      envMapIntensity: 1.45,
    });

    // Lifted heritage verdigris cast iron (no dark castIron ARM.B crush so sunset highlights catch every flute & arch!)
    const iron = new THREE.MeshStandardMaterial({
      name: 'barrierCastIron',
      color: 0x34463d,
      metalness: 0.72,
      roughness: 0.36,
      roughnessMap: brassBase.roughnessMap,
      envMapIntensity: 1.38,
    });

    // Warm satin walnut handrail (Platforms 1-2)
    const walnut = tinted(ctx, 'wood', 0xc89870, { roughness: 0.40 });
    walnut.name = 'barrierWalnut';

    // Crystal-clear bevelled safety glass (F & A) and clear whisper-tinted windbreak glass (C)
    const glassClear = ctx.materials.get('glass').clone();
    glassClear.name = 'safetyGlassClear';
    glassClear.side = THREE.DoubleSide;
    glassClear.color.set(0xf4f9f7);
    glassClear.opacity = 0.08;
    glassClear.envMapIntensity = 0.72;
    (glassClear as THREE.MeshPhysicalMaterial).specularIntensity = 0.5;

    const glassTint = ctx.materials.get('glass').clone();
    glassTint.name = 'safetyGlassWindbreak';
    glassTint.side = THREE.DoubleSide;
    glassTint.color.set(0xe2eeea);
    glassTint.opacity = 0.08;
    glassTint.envMapIntensity = 0.85;
    (glassTint as THREE.MeshPhysicalMaterial).specularIntensity = 0.65;

    const addStatic = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, renderOrder = 0): void => {
      if (!geo.getAttribute('position') || geo.getAttribute('position').count === 0) return;
      const m = mesh(geo, mat, cast);
      if (renderOrder) m.renderOrder = renderOrder;
      root.add(m);
    };
    addStatic(all.limestone, limestone, true);
    addStatic(all.limestoneFE, limestoneFE, true);
    addStatic(all.cream, cream, true);
    addStatic(all.verde, verde, true);
    addStatic(all.bronze, bronze, true);
    // Thin decorative gilt beads, studs & filigree skip shadow-map rasterization for faster sun shadows
    addStatic(all.gilt, gilt, false);
    addStatic(all.iron, iron, true);
    addStatic(all.walnut, walnut, true);
    addStatic(all.glassClear, glassClear, false, 2);
    addStatic(all.glassTint, glassTint, false, 2);

    // Tier-matched instanced sliding door leaves
    for (const gr of groups) {
      const tier = gr.tier as BarrierTier;
      const leaf = buildGrandLeaf(tier, gr.half);
      const primaryMat = tier === 'A' ? cream : tier === 'C' ? verde : bronze;
      const primaryKey = tier === 'A' ? 'columnMarble' : tier === 'C' ? 'darkMarble' : 'brass';
      const frameMat = tier === 'F' ? bronze : tier === 'A' ? bronze : iron;
      const frameKey = tier === 'C' ? 'castIron' : 'brass';
      const accentMat = tier === 'A' ? walnut : gilt;
      const accentKey = tier === 'A' ? 'wood' : 'brass';
      const glassMat = tier === 'C' ? glassTint : glassClear;

      const lFrame = mk(finish(ctx, leaf.frame, frameKey), frameMat, true, gr.count);
      const lAccent = mk(finish(ctx, leaf.accent, accentKey), accentMat, true, gr.count, lFrame);
      const lGlass = mk(finish(ctx, leaf.glass, 'glass'), glassMat, false, gr.count, lFrame);
      lGlass.renderOrder = 2;
      root.add(lFrame, lAccent, lGlass);
      if (leaf.primary.length > 0) root.add(mk(finish(ctx, leaf.primary, primaryKey), primaryMat, true, gr.count, lFrame));
      gr.primary = lFrame;
    }
  } else {
    const all = farmed('hall/safety/classic', safetyShapesClassic);

    // ---------------------------------------------------------------- materials (same family as the gates)
    const brassMat = ctx.materials.get('brass');
    const dark = tinted(ctx, 'darkMarble', 0xffffff, { roughness: 0.3 });
    const wood = tinted(ctx, 'wood', 0x9a6a4a, { roughness: 0.45 });
    const glass = ctx.materials.get('glass').clone();
    glass.name = 'safetyGlass';
    glass.side = THREE.DoubleSide;
    glass.color.set(0xf4f8f6);
    // clear bevelled glass: barely-there pane, faint sky reflection only (the brass hairline frame carries the read)
    glass.opacity = 0.07;
    glass.envMapIntensity = 0.45;
    (glass as THREE.MeshPhysicalMaterial).specularIntensity = 0.35;

    const sDark = mesh(all.dark, dark, true);
    const sWood = mesh(all.wood, wood, true);
    const sBrass = mesh(all.brass, brassMat, true);
    const sGlass = mesh(all.glass, glass, false);
    sGlass.renderOrder = 2;
    root.add(sDark, sWood, sBrass, sGlass);

    // ---------------------------------------------------------------- door leaves (instanced per opening width; one shared matrix buffer per width)
    for (const gr of groups) {
      const leaf = buildLeaf(gr.half);
      const lBrass = mk(finish(ctx, leaf.brass, 'brass'), brassMat, true, gr.count);
      const lDark = mk(finish(ctx, leaf.dark, 'darkMarble'), dark, true, gr.count, lBrass);
      const lGlass = mk(finish(ctx, leaf.glass, 'glass'), glass, false, gr.count, lBrass);
      lGlass.renderOrder = 2;
      root.add(lBrass, lDark, lGlass);
      gr.primary = lBrass;
    }
  }

  const markLeaves = (): void => {
    for (const gr of groups) gr.primary!.instanceMatrix.needsUpdate = true;
  };

  const mx = new THREE.Matrix4();
  /** Pose the leaves of every face served by track k at opening o. */
  const setLeaves = (k: number, o: number): void => {
    const e = ease(o);
    edges.forEach((ed, ei) => {
      if (ed.track !== k) return;
      const x = edgeX[ei]! + edgeDir[ei]! * LEAF_OFFSET;
      doors[ei]!.forEach((d, j) => {
        const [gr, base] = slot[ei]![j]!;
        const leafHalf = d.half / 2;
        const slide = e * d.half;
        gr.primary!.setMatrixAt(base, mx.makeTranslation(x, 0, d.z - leafHalf - slide));
        gr.primary!.setMatrixAt(base + 1, mx.makeTranslation(x, 0, d.z + leafHalf + slide));
      });
    });
  };
  for (let k = 0; k < TRACKS.length; k++) setLeaves(k, 0);
  markLeaves();

  // ---------------------------------------------------------------- glowing edge line
  const edge = buildEdgeLight(isGrand);
  root.add(edge.mesh);

  // ---------------------------------------------------------------- behaviour
  const open = new Float32Array(TRACKS.length); // linear 0..1
  const wantOpen = new Uint8Array(TRACKS.length);
  const level = new Float32Array(TRACKS.length); // edge-light activity 0..1
  const soundPos = new THREE.Vector3();
  /** True while this module holds the Flagship at the platform because the player stands in an open doorway. */
  let holding = false;
  /** True while the player stands in the train's regions ('aboard' hold: the train never leaves with them). */
  let aboard = false;
  /**
   * The Flagship's own doors (linear 0..1 over FLAGSHIP_DOOR_MOTION.time), sequenced with the platform doors: they open
   * once the platform doors have stood fully open `afterPlatform` s, and are shut `beforePlatform` s before the platform
   * doors start closing (the platform doors wait for them).
   */
  let trainDoor = 0;
  let trainWant = 0;
  let platFullFor = 0;
  let trainShutFor = 1e9;
  const w = window as unknown as { __meridian?: Record<string, unknown> & { feet?: THREE.Vector3 } };
  /** Is the player (feet, else camera) inside one of track k's door openings (each door's own clear opening)? */
  const inOpening = (k: number, px: number, pz: number): boolean =>
    edges.some((ed, ei) => ed.track === k && Math.abs(px - edgeX[ei]!) <= THRESHOLD_DEPTH && doors[ei]!.some((d) => Math.abs(pz - d.z) <= d.half));
  /** A soft door sound at the Flagship door nearest the camera (either side), when its doors start to move. */
  const trainDoorSound = (cam: THREE.Vector3, opening: boolean): void => {
    let bd = 1e9;
    for (const d of FLAGSHIP_DOORS) {
      for (const sx of [-1, 1]) {
        const dd = Math.hypot(cam.x - sx * FLAGSHIP.bodyWidth / 2, cam.z - (FLAGSHIP.noseZ + d.offset));
        if (dd < bd) {
          bd = dd;
          soundPos.set(sx * FLAGSHIP.bodyWidth / 2, 1.4, FLAGSHIP.noseZ + d.offset);
        }
      }
    }
    if (bd < SOUND_RANGE) ctx.audio.gate(soundPos, opening);
  };
  const IDLE = { r: 1.0, g: 0.52, b: 0.16, i: 0.32, h: 0.25 };
  const AMBER = { r: 1.0, g: 0.4, b: 0.03, i: 1.5, h: 1.0 };
  const GRAND_IDLE_F = { r: 1.0, g: 0.78, b: 0.42, i: 0.42, h: 0.3 };
  const GRAND_IDLE_SISTER = { r: 1.0, g: 0.62, b: 0.24, i: 0.26, h: 0.18 };
  const GRAND_AMBER = { r: 1.0, g: 0.44, b: 0.05, i: 1.5, h: 0.95 };

  const update = (f: FrameInfo): void => {
    const states = trainControl.trackStates();
    const cam = f.camera.position;
    const player = w.__meridian?.feet ?? cam;
    const ticketF = tickets.held?.track === FLAGSHIP_TRACK;
    let soundDist = 1e9;
    let soundOpen = false;
    let leavesDirty = false;
    const pulse = 0.5 + 0.5 * Math.sin(f.time * Math.PI * 2); // 1 Hz, smooth
    for (let k = 0; k < TRACKS.length; k++) {
      const st = states[k];
      const phase = st ? st.phase : null;
      // --- doors: Flagship requires ticket + doorway/aboard holds; sister tracks (Option 3A) open automatically while dwelling (atmospheric only)
      let tgt = 0;
      const dwelling = phase === 'dwell';
      const closeAt = dwelling ? st!.dwell - PS.closedBeforeDeparture - PS.slideTime : 0;
      if (k === FLAGSHIP_TRACK) {
        const scheduled = dwelling && ticketF && st!.t >= PS.openDelay && st!.t < closeAt;
        const blocking = dwelling && open[k]! > 0 && (inOpening(k, player.x, player.z) || inThreshold(player.x, player.y, player.z));
        if (blocking !== holding) {
          holding = blocking;
          trainControl.setHold(k, 'doorway', blocking);
        }
        const ab = isAboard(player);
        if (ab !== aboard) {
          aboard = ab;
          trainControl.setHold(k, 'aboard', ab);
        }
        // aboard: both sets of doors stay open (the way off is never shut while the train is held for the player)
        const keep = blocking || (dwelling && aboard);
        // the train's own doors: after the platform doors stand open, shut well before they close; never off the dwell
        platFullFor = dwelling && open[k]! >= 1 ? platFullFor + f.dt : 0;
        const trainSched = dwelling && ticketF && st!.t < closeAt - DM.beforePlatform - DM.time;
        const tw = dwelling && platFullFor >= DM.afterPlatform && (trainSched || keep) ? 1 : 0;
        if (tw !== trainWant) {
          trainWant = tw;
          trainDoorSound(cam, tw === 1);
        }
        trainDoor = dwelling ? clamp01(trainDoor + ((tw ? 1 : -1) * f.dt) / DM.time) : 0;
        trainShutFor = trainDoor > 0 ? 0 : trainShutFor + f.dt;
        trainControl.setFlagshipDoors(trainDoor);
        flagshipDoorState.train = trainDoor;
        flagshipDoorState.platform = open[k]!;
        tgt = scheduled || keep ? 1 : 0;
        // the platform doors wait for the train's doors to shut (and settle) before closing
        if (!tgt && dwelling && open[k]! > 0 && (trainDoor > 0 || trainShutFor < DM.beforePlatform)) tgt = 1;
      } else if (dwelling) {
        // Option 3A: outer platform doors open automatically while a sister streamliner dwells (non-boardable atmosphere)
        tgt = st!.t >= PS.openDelay && st!.t < closeAt ? 1 : 0;
      }
      if (tgt !== wantOpen[k]) {
        wantOpen[k] = tgt;
        // one soft sound for the door group nearest the camera (over every face of this track)
        let bx = 0;
        let bz = 0;
        let bd = 1e9;
        edges.forEach((ed, ei) => {
          if (ed.track !== k) return;
          for (const d of doors[ei]!) {
            const dd = Math.hypot(cam.x - edgeX[ei]!, cam.z - d.z);
            if (dd < bd) {
              bd = dd;
              bx = edgeX[ei]!;
              bz = d.z;
            }
          }
        });
        if (bd < SOUND_RANGE && bd < soundDist) {
          soundDist = bd;
          soundOpen = tgt === 1;
          soundPos.set(bx, 0.8, bz);
        }
      }
      const prev = open[k]!;
      const next = clamp01(prev + ((tgt ? 1 : -1) * f.dt) / PS.slideTime);
      if (next !== prev) {
        open[k] = next;
        setLeaves(k, next);
        leavesDirty = true;
      }
      // --- edge light
      let active = false;
      if (st && phase) {
        if (phase === 'brake') active = true;
        else if (phase === 'cruiseIn') active = st.nose < RAIL.trainStopNoseZ + 600;
        else if (phase === 'accel' || phase === 'cruiseOut') active = st.nose < runZMax(k) + 1;
      }
      const L0 = level[k]!;
      const L = L0 + ((active ? 1 : 0) - L0) * (1 - Math.exp(-f.dt / 0.7));
      level[k] = L;
      const p = ease(pulse);
      const lv = ease(clamp01(L));
      const activeCol = isGrand ? GRAND_AMBER : AMBER;
      edges.forEach((ed, ei) => {
        if (ed.track !== k) return;
        const idleCol = isGrand ? (isFlagshipEdge[ei] ? GRAND_IDLE_F : GRAND_IDLE_SISTER) : IDLE;
        const intensity = idleCol.i + (activeCol.i * (0.55 + 0.75 * p) - idleCol.i) * lv;
        edge.uCol[ei]!.set(
          (idleCol.r + (activeCol.r - idleCol.r) * lv) * intensity,
          (idleCol.g + (activeCol.g - idleCol.g) * lv) * intensity,
          (idleCol.b + (activeCol.b - idleCol.b) * lv) * intensity,
          idleCol.h + (activeCol.h - idleCol.h) * lv,
        );
      });
    }
    if (leavesDirty) markLeaves();
    if (soundDist < 1e9) ctx.audio.gate(soundPos, soundOpen);
  };

  // Debug / test hooks: read-only snapshot; hand the player a ticket for track k (null clears it), as the desk would.
  if (w.__meridian) {
    w.__meridian.safety = () => ({ open: Array.from(open), level: Array.from(level), edgeI: edge.uCol.map((c) => c.x), holding, aboard, trainDoor });
    w.__meridian.setTicket = (k: number | null) =>
      tickets.set(k === null ? null : k === FLAGSHIP_TRACK ? buildFlagshipTicket('Test') : buildTicket('Test', k));
  }

  void LEAF_OFFSET;
  return { name: 'safety', object: root, update };
}
