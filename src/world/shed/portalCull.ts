import * as THREE from 'three';
import { ARCHES, CONCOURSE } from '../../layout';

/**
 * Exact conservative frustum + North-Wall 3-arch portal visibility culling for the surface station
 * (Grand Hall z in [0, 100] separated from Train Shed z >= 102 by a solid marble wall at z in [100, 102]
 * pierced only by the three 10 m x 15 m NORTH_ARCHES at x = -20, 0, +20).
 *
 * Guarantees zero visual change:
 * - Every arch opening is padded generously (+0.7 m X, +0.7 m Y) and frustum tests use +1.2 m margin.
 * - Nothing is ever culled before the first update() (environment & shadow captures see 100% of the world).
 * - Whenever a static shadow refresh is pending (renderer.shadowMap.needsUpdate === true), shadow-casting
 *   meshes/instances are restored to full visibility for that single frame so the sun shadow map stays complete.
 */

const FRUSTUM_MARGIN = 1.2;
const ARCH_HALF_W = ARCHES.width / 2 + 0.75; // 5.75 m conservative half-width
const ARCH_Y_MIN = -0.75;
const ARCH_Y_MAX = ARCHES.height + 0.75; // 15.75 m conservative head height
const WALL_Z_SOUTH = CONCOURSE.zMax; // 100
const WALL_Z_NORTH = CONCOURSE.northWallZMax; // 102
const WALL_GAP = 1.5; // disable portal test within 1.5 m of the wall faces
// Padded XZ envelope covering BOTH the Grand Hall oculus (r=9.6 @ z=74) and both escalator throats (x in +-8.4..12, z in 62.5..69.3).
const FLOOR_HOLE_X_MIN = -12.8;
const FLOOR_HOLE_X_MAX = 12.8;
const FLOOR_HOLE_Z_MIN = 61.8;
const FLOOR_HOLE_Z_MAX = 84.5;
const FLOOR_SLAB_Y = -1.5;
const FLOOR_HOLE_BOX = new THREE.Box3(
  new THREE.Vector3(FLOOR_HOLE_X_MIN, FLOOR_SLAB_Y, FLOOR_HOLE_Z_MIN),
  new THREE.Vector3(FLOOR_HOLE_X_MAX, 0.2, FLOOR_HOLE_Z_MAX),
);

const _frustum = new THREE.Frustum();
const _viewProj = new THREE.Matrix4();
const _eye = new THREE.Vector3();
const _grown = new THREE.Box3();
const _tmpBox = new THREE.Box3();

let _lastFrameCam: THREE.Camera | null = null;
let _lastCamMat0 = NaN;
let _lastCamMat5 = NaN;
let _lastCamMat8 = NaN;
let _lastCamMat9 = NaN;
let _lastCamMat10 = NaN;
let _lastCamMat12 = NaN;
let _lastCamMat13 = NaN;
let _lastCamMat14 = NaN;
let _lastProj0 = NaN;
let _lastProj5 = NaN;

/** Refresh cached camera frustum + eye position once per camera pose. */
export function syncPortalCamera(camera: THREE.PerspectiveCamera): void {
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  const p = camera.projectionMatrix.elements;
  if (
    camera === _lastFrameCam &&
    e[0] === _lastCamMat0 &&
    e[5] === _lastCamMat5 &&
    e[8] === _lastCamMat8 &&
    e[9] === _lastCamMat9 &&
    e[10] === _lastCamMat10 &&
    e[12] === _lastCamMat12 &&
    e[13] === _lastCamMat13 &&
    e[14] === _lastCamMat14 &&
    p[0] === _lastProj0 &&
    p[5] === _lastProj5
  ) {
    return;
  }
  _lastFrameCam = camera;
  _lastCamMat0 = e[0]!;
  _lastCamMat5 = e[5]!;
  _lastCamMat8 = e[8]!;
  _lastCamMat9 = e[9]!;
  _lastCamMat10 = e[10]!;
  _lastCamMat12 = e[12]!;
  _lastCamMat13 = e[13]!;
  _lastCamMat14 = e[14]!;
  _lastProj0 = p[0]!;
  _lastProj5 = p[5]!;
  _viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_viewProj);
  _eye.setFromMatrixPosition(camera.matrixWorld);
}

/**
 * Projects all 8 corners of `box` from `_eye` onto plane `z = planeZ` and checks whether the
 * conservative projected 2D rectangle overlaps any of the 3 North-Wall arches.
 */
function overlapsNorthArchesOnPlane(box: THREE.Box3, planeZ: number, lookingNorth: boolean): boolean {
  const ez = _eye.z;
  const ex = _eye.x;
  const ey = _eye.y;
  const dzPlane = planeZ - ez;
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;

  for (let i = 0; i < 8; i++) {
    const cx = i & 1 ? box.max.x : box.min.x;
    const cy = i & 2 ? box.max.y : box.min.y;
    const cz = i & 4 ? box.max.z : box.min.z;
    const dz = cz - ez;
    // If any corner is on the same side of the plane as the eye, stay conservatively visible.
    if (lookingNorth ? dz <= dzPlane + 0.05 : dz >= dzPlane - 0.05) return true;
    const t = dzPlane / dz;
    const px = ex + (cx - ex) * t;
    const py = ey + (cy - ey) * t;
    if (px < xMin) xMin = px;
    if (px > xMax) xMax = px;
    if (py < yMin) yMin = py;
    if (py > yMax) yMax = py;
  }

  if (yMax < ARCH_Y_MIN || yMin > ARCH_Y_MAX) return false;
  for (let k = 0; k < ARCHES.centersX.length; k++) {
    const ax = ARCHES.centersX[k]!;
    if (xMax >= ax - ARCH_HALF_W && xMin <= ax + ARCH_HALF_W) return true;
  }
  return false;
}

/**
 * True if a Train-Shed world bounding box (`z >= 102`) can possibly be seen by `camera`.
 * Performs frustum culling everywhere, plus exact 3-arch North-Wall occlusion when the camera
 * is inside the Grand Hall (`z < 98.5`, `|x| < 29.8`, `y > -1.5`).
 */
export function shedVisible(camera: THREE.PerspectiveCamera, box: THREE.Box3): boolean {
  syncPortalCamera(camera);
  if (!_frustum.intersectsBox(_grown.copy(box).expandByScalar(FRUSTUM_MARGIN))) return false;
  // Inside Grand Hall looking into the shed: must pass through both faces of the 2 m North Wall via one of the 3 arches.
  if (
    _eye.z < WALL_Z_SOUTH - WALL_GAP &&
    _eye.y > -1.5 &&
    _eye.y < 53.5 &&
    Math.abs(_eye.x) < 29.8 &&
    box.min.z >= WALL_Z_NORTH - 0.25 &&
    box.min.x >= -31.8 &&
    box.max.x <= 31.8
  ) {
    return overlapsNorthArchesOnPlane(box, WALL_Z_SOUTH, true) && overlapsNorthArchesOnPlane(box, WALL_Z_NORTH, true);
  }
  return true;
}

/**
 * True if a Grand-Hall world bounding box (`z <= 100`) can possibly be seen by `camera`.
 * Performs frustum culling everywhere, plus exact 3-arch North-Wall occlusion when the camera
 * is in the Train Shed (`z > 103.5`, `|x| < 31.8`, `y > -1.5`).
 */
export function hallVisible(camera: THREE.PerspectiveCamera, box: THREE.Box3): boolean {
  syncPortalCamera(camera);
  if (!_frustum.intersectsBox(_grown.copy(box).expandByScalar(FRUSTUM_MARGIN))) return false;
  if (
    _eye.z > WALL_Z_NORTH + WALL_GAP &&
    _eye.y > -1.5 &&
    _eye.y < 34.0 &&
    Math.abs(_eye.x) < 31.8 &&
    box.max.z <= WALL_Z_SOUTH + 0.25 &&
    box.min.x >= -30.5 &&
    box.max.x <= 30.5
  ) {
    return overlapsNorthArchesOnPlane(box, WALL_Z_NORTH, false) && overlapsNorthArchesOnPlane(box, WALL_Z_SOUTH, false);
  }
  return true;
}

/**
 * Projects all 8 corners of an underground `box` (`max.y < planeY`) from `_eye` (`_eye.y > planeY`)
 * onto horizontal plane `y = planeY` and checks overlap with the padded floor-opening aperture.
 */
function overlapsFloorHoleOnPlane(box: THREE.Box3, planeY: number): boolean {
  const ex = _eye.x;
  const ey = _eye.y;
  const ez = _eye.z;
  const dyPlane = planeY - ey; // negative
  let xMin = Infinity;
  let xMax = -Infinity;
  let zMin = Infinity;
  let zMax = -Infinity;

  for (let i = 0; i < 8; i++) {
    const cx = i & 1 ? box.max.x : box.min.x;
    const cy = i & 2 ? box.max.y : box.min.y;
    const cz = i & 4 ? box.max.z : box.min.z;
    const dy = cy - ey;
    if (dy >= dyPlane - 0.05) return true;
    const t = dyPlane / dy;
    const px = ex + (cx - ex) * t;
    const pz = ez + (cz - ez) * t;
    if (px < xMin) xMin = px;
    if (px > xMax) xMax = px;
    if (pz < zMin) zMin = pz;
    if (pz > zMax) zMax = pz;
  }
  return xMax >= FLOOR_HOLE_X_MIN && xMin <= FLOOR_HOLE_X_MAX && zMax >= FLOOR_HOLE_Z_MIN && zMin <= FLOOR_HOLE_Z_MAX;
}

/**
 * Exact conservative visibility for underground Meridian Deep void geometry (`voidGroup`).
 * - Whenever the camera is at/below floor level (`y <= 0.15`), always visible.
 * - For objects near or above the floor (`box.max.y > -0.75`), uses `hallVisible`.
 * - For objects strictly beneath the solid 1.5 m marble floor slab (`box.max.y <= -0.75`), requires
 *   both frustum intersection AND line-of-sight through the floor opening (oculus + escalator throats)
 *   on `y = 0` (and `y = -1.5` when wholly below the slab), plus North-Wall visibility if in the shed.
 */
export function voidVisible(camera: THREE.PerspectiveCamera, box: THREE.Box3): boolean {
  syncPortalCamera(camera);
  if (_eye.y <= 0.15) return true;
  if (box.max.y > -0.75) return hallVisible(camera, box);
  if (!_frustum.intersectsBox(_grown.copy(box).expandByScalar(FRUSTUM_MARGIN))) return false;
  if (!overlapsFloorHoleOnPlane(box, 0.0)) return false;
  if (box.max.y <= FLOOR_SLAB_Y - 0.1 && !overlapsFloorHoleOnPlane(box, FLOOR_SLAB_Y)) return false;
  if (_eye.z > WALL_Z_NORTH + WALL_GAP && !hallVisible(camera, FLOOR_HOLE_BOX)) return false;
  return true;
}

export type PortalMode = 'shed' | 'hall' | 'void';

function testPortal(mode: PortalMode, camera: THREE.PerspectiveCamera, box: THREE.Box3): boolean {
  if (mode === 'shed') return shedVisible(camera, box);
  if (mode === 'hall') return hallVisible(camera, box);
  return voidVisible(camera, box);
}

export interface PackedSpan {
  /** Start vertex/index offset in the merged geometry. */
  readonly s: number;
  /** End vertex/index offset (exclusive). */
  readonly e: number;
  /** World AABB `[minX, minY, minZ, maxX, maxY, maxZ]`. */
  readonly b: readonly [number, number, number, number, number, number];
}

interface LiveSpan {
  readonly s: number;
  readonly e: number;
  readonly box: THREE.Box3;
}

/**
 * Draw-range culler for a single merged static mesh built from spatially ordered chunks.
 * Works identically on indexed (post-`weld`) and non-indexed geometries and never touches
 * vertex arrays on the CPU (100% compatible with `releaseOnUpload`).
 */
export class RangeCuller {
  private readonly spans: LiveSpan[];
  private lastStart = -1;
  private lastCount = -1;
  private lastVis = true;

  constructor(
    private readonly mesh: THREE.Mesh,
    spans: readonly PackedSpan[],
    private readonly castsShadow: boolean,
    private readonly mode: PortalMode = 'shed',
  ) {
    this.spans = spans.map((sp) => ({
      s: sp.s,
      e: sp.e,
      box: new THREE.Box3(
        new THREE.Vector3(sp.b[0], sp.b[1], sp.b[2]),
        new THREE.Vector3(sp.b[3], sp.b[4], sp.b[5]),
      ),
    }));
    // Bounds are checked per-span via portal test; disable coarse whole-mesh sphere check overhead.
    mesh.frustumCulled = false;
  }

  update(camera: THREE.PerspectiveCamera, shadowRefresh: boolean): void {
    if (shadowRefresh && this.castsShadow) {
      if (!this.lastVis || this.lastStart !== 0 || this.lastCount !== Infinity) {
        this.mesh.visible = true;
        this.mesh.geometry.setDrawRange(0, Infinity);
        this.lastVis = true;
        this.lastStart = 0;
        this.lastCount = Infinity;
      }
      return;
    }

    let lo = Infinity;
    let hi = 0;
    for (let i = 0; i < this.spans.length; i++) {
      const sp = this.spans[i]!;
      if (testPortal(this.mode, camera, sp.box)) {
        if (sp.s < lo) lo = sp.s;
        if (sp.e > hi) hi = sp.e;
      }
    }

    if (hi <= lo) {
      if (this.lastVis) {
        this.mesh.visible = false;
        this.lastVis = false;
      }
      return;
    }

    const count = hi - lo;
    if (!this.lastVis) {
      this.mesh.visible = true;
      this.lastVis = true;
    }
    if (lo !== this.lastStart || count !== this.lastCount) {
      this.mesh.geometry.setDrawRange(lo, count);
      this.lastStart = lo;
      this.lastCount = count;
    }
  }
}

export interface CulledInstancedEntry {
  readonly mesh: THREE.InstancedMesh;
  readonly matrices: readonly THREE.Matrix4[];
}

/**
 * Per-instance frustum + North-Wall portal culler for static `InstancedMesh` groups
 * (each mesh carries its own per-instance world matrices so multi-part GLB assets keep exact child offsets).
 * Packs only visible instances to the front of each mesh's `instanceMatrix` buffer (only re-uploading
 * when the visible bitmask changes) and automatically restores all instances during a shadow refresh frame.
 */
export class ShedInstanceCuller {
  private readonly boxes: THREE.Box3[];
  private readonly inView: Uint8Array;
  private readonly cluster: number;
  private readonly castsShadow: boolean;
  private readonly total: number;
  private readonly mode: PortalMode;
  private dirty = false;
  private full = true;

  constructor(
    private readonly entries: readonly CulledInstancedEntry[],
    opts: { cluster?: number; pad?: number; mode?: PortalMode } = {},
  ) {
    this.total = entries[0]?.matrices.length ?? 0;
    this.cluster = opts.cluster ?? 1;
    this.mode = opts.mode ?? 'shed';
    const count = Math.ceil(this.total / this.cluster);
    this.boxes = Array.from({ length: count }, () => new THREE.Box3());
    this.inView = new Uint8Array(count).fill(1);

    let casts = false;
    const local = new THREE.Box3();
    for (const { mesh, matrices } of entries) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      local.copy(mesh.geometry.boundingBox!);
      if (opts.pad) local.expandByScalar(opts.pad);
      if (mesh.castShadow && !mesh.userData.noShadow) casts = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      for (let i = 0; i < matrices.length; i++) {
        this.boxes[Math.floor(i / this.cluster)]!.union(_tmpBox.copy(local).applyMatrix4(matrices[i]!));
      }
    }
    this.castsShadow = casts;
  }

  private restoreFull(): void {
    if (this.full) return;
    const n = this.total;
    for (let k = 0; k < this.entries.length; k++) {
      const { mesh, matrices } = this.entries[k]!;
      for (let i = 0; i < n; i++) mesh.setMatrixAt(i, matrices[i]!);
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.inView.fill(1);
    this.full = true;
    this.dirty = false;
  }

  update(camera: THREE.PerspectiveCamera, shadowRefresh: boolean): void {
    if (shadowRefresh && this.castsShadow) {
      this.restoreFull();
      return;
    }
    for (let i = 0; i < this.boxes.length; i++) {
      const v = testPortal(this.mode, camera, this.boxes[i]!) ? 1 : 0;
      if (v !== this.inView[i]) {
        this.inView[i] = v;
        this.dirty = true;
      }
    }
    if (!this.dirty) return;
    this.dirty = false;

    let n = 0;
    for (let i = 0; i < this.total; i++) {
      if (!this.inView[Math.floor(i / this.cluster)]) continue;
      for (let k = 0; k < this.entries.length; k++) {
        const e = this.entries[k]!;
        e.mesh.setMatrixAt(n, e.matrices[i]!);
      }
      n++;
    }
    this.full = n === this.total;
    for (let k = 0; k < this.entries.length; k++) {
      const m = this.entries[k]!.mesh;
      m.count = n;
      m.visible = n > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Convenience culler for a single already-populated static `InstancedMesh`. */
export function cullStaticInstanced(
  mesh: THREE.InstancedMesh,
  cluster = 1,
  pad = 0,
  mode: PortalMode = 'shed',
): ShedInstanceCuller {
  const matrices = Array.from({ length: mesh.count }, (_, i) => {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(i, m);
    return m;
  });
  return new ShedInstanceCuller([{ mesh, matrices }], { cluster, pad, mode });
}

/**
 * Simple AABB visibility culler for a cohesive Object3D subgroup (e.g. a waiting pavilion,
 * Belvedere wing, canopy wing, boarding point, or Grand Hall dressing item).
 */
export class ObjectCuller {
  constructor(
    private readonly target: THREE.Object3D,
    private readonly box: THREE.Box3,
    private readonly mode: PortalMode,
    private readonly castsShadow: boolean,
  ) {}

  update(camera: THREE.PerspectiveCamera, shadowRefresh: boolean): void {
    if (shadowRefresh && this.castsShadow) {
      this.target.visible = true;
      return;
    }
    this.target.visible = testPortal(this.mode, camera, this.box);
  }
}

/** Compute tight world AABB of an Object3D subtree (safe to call once at build time before `releaseOnUpload`). */
export function computeSubtreeBox(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const out = new THREE.Box3();
  const tmp = new THREE.Box3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const im = m as THREE.InstancedMesh;
    if (im.isInstancedMesh) {
      if (!im.boundingBox) im.computeBoundingBox();
      if (im.boundingBox) out.union(tmp.copy(im.boundingBox).applyMatrix4(m.matrixWorld));
    } else {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (m.geometry.boundingBox) out.union(tmp.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
    }
  });
  return out;
}

/** Helper to check if any mesh in a subtree casts shadows (respecting `userData.noShadow`). */
export function subtreeCastsShadow(root: THREE.Object3D): boolean {
  let casts = false;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.castShadow && !m.userData.noShadow) casts = true;
  });
  return casts;
}
