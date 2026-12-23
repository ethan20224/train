// Metro trains view: a pool of <= 4 train rigs placed on their tracks from the timetable state (P4-2).
// Never allocates per frame. The controller adds `pbrMaterials` (only) to metro.userData.deepMaterials so the deep env map applies.
import * as THREE from 'three';
import { METRO_TRAIN, TRACK_DETAIL } from '../../layoutMetro';
import { createSharedMaterials, createTrainRig, LINE_COLORS, type DesignId, type TrainRig } from '../../metro/trainModel';
import { trainSigns } from './trainSigns';
import type { TrainState } from '../../metro/timetable';
import { trackOf as defaultTrackOf, type LineId, type MetroTrack } from '../../metro/tracks';

export { LINE_COLORS };

export interface TrainsViewDeps {
  /** Timber texture for the garden train's interior. */
  oak?: THREE.Texture;
  trackOf?: (line: LineId, track: 0 | 1) => MetroTrack;
  /** Hands out each pooled rig as it is made (tests). */
  onRig?: (rig: TrainRig) => void;
}
export interface TrainsView {
  object: THREE.Group;
  /** PBR materials of the pooled trains (body, glass, doors, upholstery, trim, underframe, stripe): the ones that should
   *  receive the deep env map. Controller: add these to metro.userData.deepMaterials and set their envMap. */
  pbrMaterials: THREE.MeshStandardMaterial[];
  /** Design on show in each pool slot, in the order of `object.children`. */
  readonly designs: readonly DesignId[];
  /** Every material used (also the unlit MeshBasic lights/card, which ignore envMap). For disposal only. */
  allMaterials: THREE.Material[];
  update(trains: readonly TrainState[], cameraPos: THREE.Vector3): void;
}

export const POOL_SIZE = 4;
/** Beyond this distance (m) from the camera to the train the interior detail is dropped for an emissive card. */
export const INTERIOR_LOD_DIST = 120;
/** Depth inside a tunnel bore (m) at which a train reaches full tunnel darkness (0). */
export const TUNNEL_DARK_DIST = 120;
const LOD_HYSTERESIS = 8;
const HALF_LEN = METRO_TRAIN.length / 2;

/**
 * Tunnel visibility factor (1 at/outside the bore mouth -> 0 at >= 120 m inside either bore), computed from the
 * closest train end's distance inside the bore so trains emerge from true darkness without popping (P4-W, Ruling 32).
 */
export function tunnelVisibilityFactor(s: number, portalIn: number, portalOut: number): number {
  const nose = s + HALF_LEN;
  const tail = s - HALF_LEN;
  let depth = 0;
  if (nose < -portalIn) depth = -portalIn - nose;
  else if (tail > portalOut) depth = tail - portalOut;
  if (depth <= 0) return 1;
  if (depth >= TUNNEL_DARK_DIST) return 0;
  const t = (TUNNEL_DARK_DIST - depth) / TUNNEL_DARK_DIST;
  return t * t * (3 - 2 * t);
}

/** Designs the pool slots start on: one each, so the warm-up uploads every design's geometry before the first train. */
const SLOT_START: readonly DesignId[] = ['meridian', 'vesper', 'halcyon', 'vesperClassic'];
/**
 * Vesper runs two designs in turn: the original train, then the garden train. Each track keeps its own count, because trains usually
 * arrive on the two tracks alternately and one shared count would then leave every track with a single design.
 */
export const VESPER_ROTATION: readonly DesignId[] = ['vesperClassic', 'vesper'];

export function createTrainsView(deps: TrainsViewDeps = {}): TrainsView {
  const trackOf = deps.trackOf ?? defaultTrackOf;
  const object = new THREE.Group();
  object.name = 'metroTrains';
  const rigs: TrainRig[] = [], signs = trainSigns();
  const slotId: number[] = [];
  const near: boolean[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    // Each pool slot gets its own cloned material instances (same program cache key, independent uTunnel uniforms).
    const rig = createTrainRig(createSharedMaterials(deps.oak ?? null, signs), SLOT_START[i]!);
    rig.group.visible = false;
    deps.onRig?.(rig);
    // Warm every slot (near interior and far LOD card) inside DepthLook.precompile() so the first spawn has no shader or upload stall.
    rig.group.userData.warmupVisible = true;
    rig.card.userData.warmupVisible = true;
    object.add(rig.group);
    rigs.push(rig); slotId.push(-1); near.push(true);
  }
  const allMaterials = Array.from(new Set(rigs.flatMap((r) => r.materials)));
  const pbrMaterials = allMaterials.filter((m): m is THREE.MeshStandardMaterial => (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true);
  const seen: boolean[] = [false, false, false, false];
  const slotDesign: DesignId[] = [...SLOT_START];
  /** Vesper trains seen so far on each track. */
  const vesperRun: [number, number] = [0, 0];
  const v = new THREE.Vector3();

  function update(trains: readonly TrainState[], cameraPos: THREE.Vector3): void {
    // 1. keep slots whose train is still present; free every other slot BEFORE assigning newcomers (no one-frame pop-in)
    seen[0] = seen[1] = seen[2] = seen[3] = false;
    for (let k = 0; k < trains.length; k++) {
      const t = trains[k]!;
      if (t.phase === 'gone') continue;
      for (let i = 0; i < POOL_SIZE; i++) if (slotId[i] === t.id) { seen[i] = true; break; }
    }
    for (let i = 0; i < POOL_SIZE; i++) if (!seen[i] && slotId[i] !== -1) { slotId[i] = -1; rigs[i]!.group.visible = false; }
    // 2. place every train (assigning free slots to newcomers)
    for (let k = 0; k < trains.length; k++) {
      const t = trains[k]!;
      if (t.phase === 'gone') continue;
      let slot = -1;
      for (let i = 0; i < POOL_SIZE; i++) if (slotId[i] === t.id) { slot = i; break; }
      if (slot < 0) {
        for (let i = 0; i < POOL_SIZE; i++) if (slotId[i] === -1) { slot = i; break; }
        if (slot < 0) continue;                       // pool exhausted (timetable caps at 4): ignore extras
        slotId[slot] = t.id;
        near[slot] = true;
        const design = t.line === 'vesper' ? VESPER_ROTATION[vesperRun[t.track]++ % VESPER_ROTATION.length]! : t.line;
        if (slotDesign[slot] !== design) { rigs[slot]!.setDesign(design); slotDesign[slot] = design; }
      }
      const rig = rigs[slot]!;
      const track = trackOf(t.line, t.track);
      const px = track.origin[0] + track.dir[0] * t.s, pz = track.origin[1] + track.dir[1] * t.s;
      rig.group.position.set(px, track.railY, pz);
      rig.group.rotation.y = Math.atan2(-track.dir[1], track.dir[0]);
      rig.group.visible = true;
      // the platform is on the same side of the travel direction on both tracks of a line; the train's frame turns with the track
      rig.setDoors(t.doors01, TRACK_DETAIL.sites[t.line].platformSide);
      rig.setTunnel(tunnelVisibilityFactor(t.s, track.portalIn, track.portalOut), t.s, track.portalIn, track.portalOut);
      // distance from the camera to the nearest point of the 81.5 m consist
      const along = THREE.MathUtils.clamp((cameraPos.x - px) * track.dir[0] + (cameraPos.z - pz) * track.dir[1], -HALF_LEN, HALF_LEN);
      v.set(px + track.dir[0] * along, track.railY, pz + track.dir[1] * along);
      const d = v.distanceTo(cameraPos);
      near[slot] = near[slot] ? d < INTERIOR_LOD_DIST + LOD_HYSTERESIS : d < INTERIOR_LOD_DIST;
      rig.setInteriorDetail(near[slot]!);
    }
  }
  return { object, pbrMaterials, allMaterials, designs: slotDesign, update };
}
