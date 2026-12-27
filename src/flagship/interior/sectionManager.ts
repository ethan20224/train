import * as THREE from 'three';
import type { MaterialLibrary } from '../../core/types';
import { FLAGSHIP, FLAGSHIP_SECTION_IDS, flagshipLength, flagshipSectionLocal, type FlagshipSectionId } from '../../layout';
import type { Region } from '../../player/regions';
import { farmed, isRipe, plant } from '../../core/farm';
import { FLAGSHIP_LOD_DISTANCES } from '../exterior/body';
import { SectionLights } from '../bake/sectionLight';
import { LayerLod, tick } from './foliage';
import { interiorMaterials } from './materials';
import { promenadePlan } from './promenade';
import { sectionParts } from './sectionJob';

/**
 * Per-section interior streaming (Phase 3 Task 3).
 *
 * Every section's interior (shell + Promenade + stairs) is built lazily, the first time it is needed, and then kept
 * (only visibility changes afterwards: no rebuilds, no GPU re-uploads, lights are never touched). Each built section
 * shows at one of three tiers:
 *  - 'full': every mesh;
 *  - 'far':  the shell only (walls, panels, ceilings, floors, runner, doors, stairs): 10-12 large meshes, ~15 % of
 *            the triangles. The Promenade is one straight 428 m sightline, so the sections down the corridor must be
 *            there, but their trim, brass, planting and furniture are sub-pixel at that range;
 *  - 'hidden'.
 *
 * Rules, from the camera in train-local coordinates and whether the player is aboard:
 *  - inside (aboard, or the camera within the body): current +-1 full (+-2 when the current section has a void), the
 *    next two sections in the walk direction built and compiled ahead (preload), every other built section 'far';
 *  - outside within OUTSIDE_SHOW (80 m) of the body and beside it (|x| < 15: the platforms): the sections within
 *    LOOK_IN (30 m) of the camera's z are 'full' (seen through the glass and open doors); the rest hidden;
 *  - farther away: everything hidden (the exterior's interior-mapped fake rooms take over), except the Bow: its glass
 *    nose has no fake room, so its real amphitheatre shows ('far') for as long as that glass is clear (exterior LOD < 2).
 * `onVisible(i, on)` tells the exterior which sections' real interiors are showing (their windows turn to clear glass).
 *
 * Building: a section about to show 'full' is built at once if missing (a fallback: the background warm-up below
 * normally got there first); otherwise one missing section (the preload-ahead ones first, then nearest) every WARM_INTERVAL s once
 * the camera is within WARM_RANGE of the train, so by the time anyone boards, every section exists and walking never
 * builds. Each new section's programs are compiled against the live scene and its buffers uploaded (`compile`), so
 * first sight never compiles or uploads.
 */
export type Tier = 'hidden' | 'far' | 'full';

const OUTSIDE_SHOW = 80;
const LOOK_IN = 30;
const BESIDE_X = 15;
/** The Bow's room shows out to where the exterior's last LOD (a flat glow) has taken over its glass. */
const BOW_SHOW = FLAGSHIP_LOD_DISTANCES[1];
const WARM_RANGE = 220;
const WARM_INTERVAL = 0.35;
/** Below this train-local y (rail top is -1.1 m; Threshold is -30 m, Deep is -70 m), surface sections do not build or warm. */
const SURFACE_MIN_Y = -12;
const HALF_BODY = FLAGSHIP.bodyWidth / 2;
/** Meshes kept at the 'far' tier (by Parts name suffix). */
const COARSE = /:(walls|wallsPlaster|ceiling|slabEdge|panels|liner|floor\d|doors|runner|runnerBorder|stairs|beams|ribbon|fascia|bow(Floor|Stone|Leather|Joinery|Screen|Glow|Lamps|Boucle|Brass))$/;

/** A section as it stands in the train. */
export interface SectionView { group: THREE.Group; meshes: THREE.Mesh[]; regions: Region[] }

interface Slot {
  id: FlagshipSectionId;
  i: number;
  z0: number;
  z1: number;
  hasVoid: boolean;
  build: SectionView | null;
  coarse: THREE.Mesh[];
  fine: THREE.Mesh[];
  tier: Tier;
}

export interface SectionManagerOptions {
  /** A section was built: its regions (train-local) and the full list so far. */
  onBuilt?(build: SectionView, allRegions: readonly Region[]): void;
  /** A section's real interior started / stopped showing. */
  onVisible?(i: number, on: boolean): void;
  /** Compile a freshly built group's programs against the live scene (renderer.compile). */
  compile?(group: THREE.Object3D): void;
}

/**
 * Shadow-only layer: the sun's shadow camera renders it, no view camera does. Section shells are mirrored onto it as
 * casters (shared geometry), so hidden sections still cast and the static map stays valid while tiers change.
 */
export const SHADOW_LAYER = 9;
const SHADOW_PROXY_MAT = new THREE.MeshBasicMaterial({ name: 'flagshipInteriorShadowProxy', colorWrite: false });

export class SectionManager {
  readonly group = new THREE.Group();
  /** Shadow casters for every built section (layer SHADOW_LAYER); the owner toggles it with the docked state. */
  readonly shadowGroup = new THREE.Group();
  readonly slots: Slot[];
  private regions: Region[] = [];
  private lastZ = NaN;
  private dir = 1;
  private warmClock = 0;
  /** The baked interior light (bake/sectionLight.ts). */
  readonly lights = new SectionLights();
  /** Stats for tests / the debug overlay. */
  readonly stats = { built: 0, syncBuilds: 0, warmBuilds: 0, maxBuildMs: 0, lastBuildMs: 0 };

  constructor(
    private readonly lib: MaterialLibrary,
    private readonly opts: SectionManagerOptions = {},
  ) {
    this.group.name = 'flagship-interior';
    this.shadowGroup.name = 'flagship-interior-shadow';
    this.slots = FLAGSHIP_SECTION_IDS.map((id, i) => {
      const { z0, z1 } = flagshipSectionLocal(id);
      return { id, i, z0, z1, hasVoid: promenadePlan(id).layout.void !== null, build: null, coarse: [], fine: [], tier: 'hidden' as Tier };
    });
  }

  /** Index of the section containing train-local z (clamped to the train). */
  sectionAt(z: number): number {
    for (const s of this.slots) if (z < s.z1 + 0.3) return s.i;
    return this.slots.length - 1;
  }

  private readonly vertexColorMats = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();

  private withVertexColors(base: THREE.Material): THREE.Material {
    if (base.vertexColors || !(base as THREE.MeshStandardMaterial).isMeshStandardMaterial) return base;
    let vc = this.vertexColorMats.get(base);
    if (!vc) {
      vc = (base as THREE.MeshStandardMaterial).clone();
      vc.vertexColors = true;
      vc.onBeforeCompile = base.onBeforeCompile;
      vc.customProgramCacheKey = base.customProgramCacheKey;
      this.vertexColorMats.set(base, vc);
    }
    return vc;
  }

  /** Shapes from the farm (or worked out here if it has not got to them), materials from the library. */
  private put(id: FlagshipSectionId): SectionView {
    const mats = interiorMaterials(this.lib), parts = farmed(`section/${id}`, () => sectionParts(id)), group = new THREE.Group();
    group.name = `flagship-interior-${id}`;
    const instAttrs = (parts.instances ?? []).map((inst) => ({
      im: new THREE.InstancedBufferAttribute(inst.matrix, 16),
      ic: inst.color ? new THREE.InstancedBufferAttribute(inst.color, 3) : null,
    }));
    const inLod = new Set<number>();
    for (const l of parts.lods ?? []) for (const lv of l.levels) if (lv.mesh !== null) inLod.add(lv.mesh);
    const meshes = parts.meshes.map((p, i) => {
      const base = mats.get(p.mat);
      const mat = p.vertexColors ? this.withVertexColors(base) : base;
      let m: THREE.Mesh;
      if (p.instance) {
        const im = new THREE.InstancedMesh(p.geometry, mat, 0);
        const attrs = instAttrs[p.instance.id]!;
        im.instanceMatrix = attrs.im;
        if (attrs.ic) im.instanceColor = attrs.ic;
        im.count = p.instance.count;
        if (p.instance.sphere) {
          const [sx, sy, sz, sr] = p.instance.sphere;
          im.boundingSphere = new THREE.Sphere(new THREE.Vector3(sx, sy, sz), sr);
        }
        m = im;
      } else {
        m = new THREE.Mesh(p.geometry, mat);
      }
      m.name = p.name;
      m.userData.mat = p.mat;
      m.userData.bake = p.bake;
      if (p.occluder !== undefined) m.userData.occluder = p.occluder;
      if (p.renderOrder !== undefined) m.renderOrder = p.renderOrder;
      if (p.animated) m.onBeforeRender = tick;
      if (p.position) {
        m.position.set(p.position[0], p.position[1], p.position[2]);
        m.updateMatrix();
      }
      m.matrixAutoUpdate = false;
      if (!inLod.has(i)) group.add(m);
      return m;
    });
    for (const l of parts.lods ?? []) {
      const lod = new LayerLod();
      lod.name = l.name;
      lod.position.set(l.position[0], l.position[1], l.position[2]);
      lod.updateMatrix();
      lod.matrixAutoUpdate = false;
      for (const lv of l.levels) lod.addLevel(lv.mesh !== null ? meshes[lv.mesh]! : new THREE.Object3D(), lv.distance);
      group.add(lod);
    }
    return { group, meshes, regions: parts.regions };
  }

  /** Lines the sections up with the farm's workers: the warm-up then only puts finished shapes in place. */
  prepare(): void { plant(this.slots.filter((s) => !s.build).map((s) => `section/${s.id}` as const)); }

  /** Build section i now if missing. */
  ensure(i: number, why: 'sync' | 'warm' = 'sync'): Slot {
    const s = this.slots[i]!;
    if (s.build) return s;
    const t0 = performance.now();
    const b = this.put(s.id);
    s.build = b;
    b.group.visible = false;
    for (const m of b.meshes) {
      (COARSE.test(m.name) ? s.coarse : s.fine).push(m);
      // shadows: every opaque mesh receives; casting is done by always-present proxies (below), so the static sun map
      // never depends on which sections happen to be shown when it was last rendered
      const transparent = (m.material as THREE.Material).transparent;
      m.castShadow = false;
      m.receiveShadow = !transparent;
      m.userData.noShadow = true; // opt out of the lighting module's safety net
      if (COARSE.test(m.name) && !transparent) {
        const p = new THREE.Mesh(m.geometry, SHADOW_PROXY_MAT);
        p.name = `${m.name}:shadow`;
        p.position.copy(m.position);
        p.quaternion.copy(m.quaternion);
        p.scale.copy(m.scale);
        p.castShadow = true;
        p.receiveShadow = false;
        p.layers.set(SHADOW_LAYER);
        p.userData.noShadow = true;
        p.userData.noCapture = true;
        this.shadowGroup.add(p);
      }
    }
    this.lights.apply(i, b.meshes); // baked interior light (materials chosen before the first compile)
    this.group.add(b.group);
    this.regions = this.regions.concat(b.regions);
    // compile its programs against the live scene while still hidden (first sight never compiles)
    if (this.opts.compile) {
      b.group.visible = true;
      this.opts.compile(b.group);
      b.group.visible = false;
    }
    const ms = performance.now() - t0;
    this.stats.built++;
    this.stats.lastBuildMs = ms;
    this.stats.maxBuildMs = Math.max(this.stats.maxBuildMs, ms);
    if (why === 'sync') this.stats.syncBuilds++;
    else this.stats.warmBuilds++;
    this.opts.onBuilt?.(b, this.regions);
    return s;
  }

  /** Every section built so far, train-local regions concatenated. */
  allRegions(): readonly Region[] {
    return this.regions;
  }

  private setTier(s: Slot, t: Tier): void {
    if (s.tier === t) return;
    const wasVisible = s.tier !== 'hidden';
    s.tier = t;
    if (!s.build) return;
    s.build.group.visible = t !== 'hidden';
    for (const m of s.fine) m.visible = t === 'full';
    if (wasVisible !== (t !== 'hidden')) this.opts.onVisible?.(s.i, t !== 'hidden');
  }

  /**
   * Per frame. `cam`: camera position, train-local. `aboard`: the player's feet are in a train region.
   * `dt`: seconds since the last call (drives the background warm-up).
   */
  update(cam: { x: number; y: number; z: number }, aboard: boolean, dt = 0): void {
    const L = flagshipLength();
    const z = cam.z;
    if (Number.isFinite(this.lastZ) && Math.abs(z - this.lastZ) > 0.02) this.dir = z > this.lastZ ? 1 : -1;
    this.lastZ = z;
    this.lights.update(this.sectionAt(z));
    const dx = Math.max(0, Math.abs(cam.x) - HALF_BODY);
    const dz = z < 0 ? -z : z > L ? z - L : 0;
    const dist = Math.hypot(dx, dz);
    const inside = aboard || (dx === 0 && dz === 0 && cam.y > 0 && cam.y < 9.5);
    const n = this.slots.length;
    const want: Tier[] = new Array<Tier>(n).fill('hidden');
    const need: number[] = [];
    const preload: number[] = [];
    const aboveGround = cam.y > SURFACE_MIN_Y;
    if (inside) {
      const cur = this.sectionAt(z);
      const r = this.slots[cur]!.hasVoid ? 2 : 1;
      for (let k = cur - r; k <= cur + r; k++) if (k >= 0 && k < n) want[k] = 'full';
      for (let k = 0; k < n; k++) if (want[k] === 'hidden') want[k] = 'far';
      for (let k = 0; k < n; k++) if (want[k] === 'full') need.push(k);
      // preload ahead in the walk direction: first in line for the warm-up (built + compiled before it is needed)
      for (const k of [cur + 2 * this.dir, cur + 3 * this.dir]) if (k >= 0 && k < n && !this.slots[k]!.build && isRipe(`section/${this.slots[k]!.id}`)) preload.push(k);
    } else if (aboveGround && dist < OUTSIDE_SHOW && Math.abs(cam.x) < BESIDE_X) {
      for (const s of this.slots) {
        const gap = z < s.z0 ? s.z0 - z : z > s.z1 ? z - s.z1 : 0;
        if (gap < LOOK_IN) {
          want[s.i] = 'full';
          need.push(s.i);
        }
      }
    }
    // the glass nose: clear from anywhere its exterior shows glass, so the room behind it is always there
    if (want[0] === 'hidden' && cam.y > -8 && Math.hypot(cam.x, cam.z - (this.slots[0]!.z0 + this.slots[0]!.z1) / 2) < BOW_SHOW) {
      want[0] = z < LOOK_IN && dist < LOOK_IN ? 'full' : 'far';
      need.push(0);
    }
    for (const k of need) this.ensure(k, 'sync');
    for (const s of this.slots) this.setTier(s, s.build ? want[s.i]! : 'hidden');

    // background warm-up: one missing section, nearest first, every WARM_INTERVAL s while near the train
    this.warmClock += dt;
    if (aboveGround && dist < WARM_RANGE && this.warmClock >= WARM_INTERVAL) {
      let best = preload.length ? preload[0]! : -1;
      let bd = best >= 0 ? -1 : Infinity;
      for (const s of this.slots) {
        if (s.build || !isRipe(`section/${s.id}`)) continue;
        const d = z < s.z0 ? s.z0 - z : z > s.z1 ? z - s.z1 : 0;
        if (d < bd) {
          bd = d;
          best = s.i;
        }
      }
      if (best >= 0) {
        this.warmClock = 0;
        this.ensure(best, 'warm');
        this.setTier(this.slots[best]!, want[best]!);
      }
    }
  }

  /** Read-only snapshot for tests. */
  snapshot(): { tiers: Tier[]; built: boolean[]; stats: SectionManager['stats']; light: SectionLights['stats'] } {
    return { tiers: this.slots.map((s) => s.tier), built: this.slots.map((s) => !!s.build), stats: { ...this.stats }, light: this.lights.stats };
  }
}
