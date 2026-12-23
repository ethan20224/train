import * as THREE from 'three';
import { FUNICULAR, LIFTS, OCULUS, SKY, THRESHOLD, liftShaftOutline } from '../../layoutMetro';

/**
 * Finer culling than three's (which culls a merged or instanced mesh as a whole): only the instances, or the span of merged parts, that can
 * be on screen are drawn. An object is dropped when it is outside the frustum, or when the Threshold deck and the sky plane hide it: seen
 * from the other side of them, it can only show through the sky hole, a lift shaft or the funicular slot. Both tests are conservative.
 * The meshes must not cast shadows (the shadow camera would see the main camera's selection). Everything is drawn until the first `update`,
 * so environment captures and the shader warm-up see the whole set.
 */

/** Extra reach (m) round every object, so nothing pops at the frustum edge while the camera turns. */
const MARGIN = 0.5;
/** The hiding test is off this close to the plane, where the deck thickness matters. */
const NEAR_PLANE = 3;
/** Slack (m) on every sky-plane opening for the gap between the deck's edge, the sky plane's and their rims. */
const RIM = 0.5;

/** Circle round a hole: radius `r` in the sky plane, `deckR` at the top of the deck (the lift shafts widen; the funicular opens into its bay). */
interface Opening { x: number; z: number; r: number; deckR: number }
const OPENINGS: readonly Opening[] = [
  { x: OCULUS.cx, z: OCULUS.cz, r: SKY.holeR, deckR: THRESHOLD.rInner + 0.05 },
  ...LIFTS.positions.map(([x, z], i) => {
    const r = Math.max(...liftShaftOutline(i, SKY.liftSlotPad).map(([px, pz]) => Math.hypot(px - x, pz - z)));
    return { x, z, r, deckR: r + 1 };
  }),
  (({ xMin, xMax, halfZ }) => { const r = Math.hypot((xMax - xMin) / 2, halfZ); return { x: (xMin + xMax) / 2, z: FUNICULAR.z, r, deckR: r + 3 }; })(FUNICULAR.skySlot),
];

const frustum = new THREE.Frustum();
const viewProj = new THREE.Matrix4();
const eye = new THREE.Vector3();
const grown = new THREE.Box3(), padded = new THREE.Box3(), one = new THREE.Box3();

/** False when everything in the world box is certainly behind the deck / sky plane as seen from `at`. */
export function seenPastSkyPlane(at: THREE.Vector3, b: THREE.Box3): boolean {
  const de = at.y - SKY.y;
  if (Math.abs(de) < NEAR_PLANE) return true;
  // above the plane the claim only holds inside the drum (the hall and the shafts have their own openings)
  if (de > 0 && (de > 10 || Math.hypot(at.x - OCULUS.cx, at.z - OCULUS.cz) > 20)) return true;
  if (de > 0 ? b.max.y >= SKY.y : b.min.y <= SKY.y) return true;
  if (!throughOpening(at, b, SKY.y, (o) => o.r + RIM)) return false;
  // from below, what stands on the deck must also clear the deck's own edge: the rim's fascia closes the hole's side between the two planes
  return de > 0 || b.min.y < THRESHOLD.y - 1e-3 || throughOpening(at, b, THRESHOLD.y, (o) => o.deckR);
}

/** Whether any sight line from `at` to the box can cross the plane `y` inside an opening of radius `r`. */
function throughOpening(at: THREE.Vector3, b: THREE.Box3, y: number, r: (o: Opening) => number): boolean {
  // the box projected on the plane from the eye lies in the rectangle round its projected corners
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    const t = (at.y - y) / (at.y - (i & 1 ? b.max.y : b.min.y));
    const x = at.x + ((i & 2 ? b.max.x : b.min.x) - at.x) * t, z = at.z + ((i & 4 ? b.max.z : b.min.z) - at.z) * t;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  // distance from each opening's centre to that rectangle
  return OPENINGS.some((o) => Math.hypot(Math.max(x0 - o.x, 0, o.x - x1), Math.max(z0 - o.z, 0, o.z - z1)) < r(o));
}

function aim(camera: THREE.PerspectiveCamera): void {
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  eye.setFromMatrixPosition(camera.matrixWorld);
}
/** `box` is the exact world box; the frustum gets the margin, the deck test needs none (it follows the eye, not the view direction). */
const inFrustum = (box: THREE.Box3): boolean => frustum.intersectsBox(grown.copy(box).expandByScalar(MARGIN));
const visible = (box: THREE.Box3): boolean => inFrustum(box) && seenPastSkyPlane(eye, box);

export class InstanceCuller {
  private readonly local = new THREE.Box3();
  private readonly boxes: THREE.Box3[];
  private readonly inView: Uint8Array;
  private readonly cluster: number;
  private dirty = false;

  /**
   * `meshes` share `placements`. A module that moves instances edits the matrices in `placements` and calls `moved()`.
   * `followers` are shown while any instance is, with `pad` (m) allowed for the reach of what follows. `reach`: how far (m) a vertex
   * shader moves an instance up or down. `cluster`: consecutive instances tested as one, for large sets (fewer tests, fewer matrix uploads).
   */
  constructor(
    private readonly meshes: readonly THREE.InstancedMesh[], private readonly placements: readonly THREE.Matrix4[],
    private readonly opts: { followers?: readonly THREE.Object3D[]; pad?: number; reach?: number; cluster?: number } = {},
  ) {
    for (const m of meshes) {
      if (m.instanceColor) throw new Error(`InstanceCuller: ${m.name} has per-instance colour`);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      this.local.union(m.geometry.boundingBox!);
    }
    this.cluster = opts.cluster ?? 1;
    this.boxes = Array.from({ length: Math.ceil(placements.length / this.cluster) }, () => new THREE.Box3());
    this.inView = new Uint8Array(this.boxes.length).fill(1);
    this.place();
  }

  private place(): void {
    for (const b of this.boxes) b.makeEmpty();
    this.placements.forEach((p, i) => this.boxes[Math.floor(i / this.cluster)]!.union(one.copy(this.local).applyMatrix4(p)));
    if (this.opts.reach) for (const b of this.boxes) { b.min.y -= this.opts.reach; b.max.y += this.opts.reach; }
  }

  moved(): void {
    this.place();
    this.dirty = true;
  }

  update(camera: THREE.PerspectiveCamera): void {
    aim(camera);
    const { followers = [], pad = 0 } = this.opts;
    let near = false;
    for (let i = 0; i < this.boxes.length; i++) {
      const v = visible(this.boxes[i]!) ? 1 : 0;
      if (v !== this.inView[i]) { this.inView[i] = v; this.dirty = true; }
      near ||= v === 1 || (followers.length > 0 && visible(padded.copy(this.boxes[i]!).expandByScalar(pad)));
    }
    for (const f of followers) f.visible = near;
    if (!this.dirty) return;
    this.dirty = false;
    let n = 0;
    for (let i = 0; i < this.placements.length; i++) {
      if (!this.inView[Math.floor(i / this.cluster)]) continue;
      for (const m of this.meshes) m.setMatrixAt(n, this.placements[i]!);
      n++;
    }
    for (const m of this.meshes) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
  }
}

/** Culler for a finished, never-moving instanced mesh. */
export function cullStaticMesh(mesh: THREE.InstancedMesh, cluster: number): InstanceCuller {
  return new InstanceCuller([mesh], Array.from({ length: mesh.count }, (_, i) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return m; }), { cluster });
}

/** Draws only the index span from the first to the last visible part of a mesh merged from `parts` (in merge order, world space). */
export function cullMergedParts(mesh: THREE.Mesh, parts: readonly THREE.BufferGeometry[]): { update(camera: THREE.PerspectiveCamera): void } {
  const spans: Array<{ start: number; end: number; box: THREE.Box3 }> = [];
  let at = 0;
  for (const g of parts) {
    const n = g.index ? g.index.count : g.getAttribute('position').count;
    if (!g.boundingBox) g.computeBoundingBox();
    spans.push({ start: at, end: at + n, box: g.boundingBox!.clone() });
    at += n;
  }
  if (mesh.geometry.index?.count !== at) throw new Error(`cullMergedParts: ${mesh.name} is not the merge of its parts`);
  return {
    update(camera: THREE.PerspectiveCamera): void {
      aim(camera);
      let a = Infinity, b = 0;
      for (const s of spans) if (visible(s.box)) { a = Math.min(a, s.start); b = Math.max(b, s.end); }
      mesh.visible = b > 0;
      if (b > 0) mesh.geometry.setDrawRange(a, b - a);
    },
  };
}
