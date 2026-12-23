import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary, MaterialName } from '../../../core/types';
import { excludeDirectionalLight } from '../../../lighting/sunMask';
import { tagThresholdEnv } from '../../../lighting/looks';
import { SPEED_GATES as SG, THRESHOLD, fareLines, type SpeedGateLane } from '../../../layoutMetro';
import type { MetroAssets } from '../assets';
import { InstanceCuller } from '../instanceCull';
import { LED } from './fareTint';

/**
 * The Threshold fare gates from the Blender GLB (public/metro/threshold/gate.glb), instanced: one InstancedMesh per GLB material per
 * part (cabinets: steel, black glass, emitters; leaves: glass, spine). Cabinets stand on the fareLines() frames (GLB +X = pass
 * direction). Each lane has two leaves hinged on the lane faces of its two cabinets, 0.55 of the cabinet length from the unpaid end;
 * closed they reach across the lane, open they swing 90 degrees and park flat against the cabinet toward the unpaid side.
 * Draw calls: cabinets 3 (steel, black glass, emitters), leaf glass 2 (standard, wide), leaf spine 1 (shared by every leaf). No mirrored
 * parts: the glass is a bowed plate on the leaf's +x side, so a leaf whose cabinet has the lane on its right is the same part with its
 * hinge set out by the plate's extent, which keeps the parked glass clear of the cabinet face (its bow then runs the other way: an S
 * where the two closed leaves meet, a 12 mm sagitta).
 */

const Y0 = THRESHOLD.y;
const smooth = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
/** Closed-leaf hinge: 0.55 of the cabinet length from the unpaid end, i.e. this far from the cabinet centre toward the paid side. */
const HINGE_X = (0.55 - 0.5) * SG.cabinetLength;
/** Warm white matched to THRESHOLD_LOOK.color (linear RGB); the channel maximum is the brightness, so anything above 1.2 is an emitter (see vertexGlow). */
const WARM: readonly [number, number, number] = [1.0, 0.64, 0.35];
/** Closed leaves stop this short of the lane centre line. */
const TIP_GAP = 0.005;

/**
 * Whether a lane should be open: the player is within `approachR` of the lane centre (plus `closeExtra` while it is already open), or the
 * path of the next `lookAheadSec` at the current velocity comes within it. Measured in the lane frame; only on the Threshold level.
 */
export function laneOpenTarget(
  lane: SpeedGateLane, feet: { x: number; z: number }, vel: { x: number; z: number }, wasOpen: boolean, y: number,
): boolean {
  if (Math.abs(y - Y0) >= 1.6) return false;
  const f = lane.frame;
  const dx = feet.x - f.cx, dz = feet.z - f.cz;
  const pa = dx * f.ux + dz * f.uz, pb = -dx * f.uz + dz * f.ux;
  const vx = vel.x * SG.lookAheadSec, vz = vel.z * SG.lookAheadSec;
  const sa = vx * f.ux + vz * f.uz, sb = -vx * f.uz + vz * f.ux;
  const sl2 = sa * sa + sb * sb;
  let t = 0;
  if (sl2 > 1e-4) t = Math.min(1, Math.max(0, -(pa * sa + pb * sb) / sl2));
  const d = Math.hypot(pa + sa * t, pb + sb * t);
  return d < (wasOpen ? SG.approachR + SG.closeExtra : SG.approachR);
}

export interface FareGates {
  group: THREE.Group;
  /** Per displayed frame (real time): leaves and LEDs follow the player. */
  update(dt: number, feet: { x: number; y: number; z: number }): void;
  /** Per frame, once the camera has moved: draws only the cabinets in view. */
  cull(camera: THREE.PerspectiveCamera): void;
  stats: { calls: number; triangles: number };
}

interface Piece { matName: string; geo: THREE.BufferGeometry }

/** The node's meshes grouped by `userData.mat`, each group merged into one geometry (position + normal, node-local, indexed). */
function piecesOf(node: THREE.Object3D): Piece[] {
  node.updateWorldMatrix(true, true);
  const inv = node.matrixWorld.clone().invert();
  const byMat = new Map<string, THREE.BufferGeometry[]>();
  node.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const matName = String(m.userData.mat ?? '');
    if (!matName) throw new Error(`fare gates: mesh "${m.name}" of "${node.name}" has no material name (extras.mat)`);
    const g = m.geometry.clone();
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
    if (!g.index) g.setIndex([...Array(g.getAttribute('position').count).keys()]);
    const list = byMat.get(matName) ?? [];
    list.push(g);
    byMat.set(matName, list);
  });
  return [...byMat].map(([matName, geos]) => {
    const geo = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false)!;
    if (matName === 'metroEmit') {
      // the emitter material multiplies vertex colour by instance colour (vertexGlow): neutral vertex colour = brightness from the instance
      const n = geo.getAttribute('position').count;
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    }
    return { matName, geo };
  });
}

const triCount = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

interface LeafRec { lane: number; hx: number; hz: number; thClosed: number; dTh: number; scaleZ: number; wide: boolean; gi: number; ti: number }

export function buildFareGates(
  assets: MetroAssets, lib: MaterialLibrary, opts: { onSpeedGate?(x: number, y: number, z: number, open: boolean): void },
): FareGates {
  const group = new THREE.Group();
  group.name = 'thresholdFareGates';
  const lines = fareLines();
  const lanes = lines.flatMap((l) => l.lanes);
  const cabinets = lines.flatMap((l) => l.cabinets);
  const lineStart = new Map<string, number>();
  { let n = 0; for (const l of lines) { lineStart.set(l.id, n); n += l.cabinets.length; } }

  // ---- materials: library materials cloned for the void (no sun; steel reads the environment, the void light over-brightens it); the emitter is shared as is ------------------------
  const mats = new Map<string, THREE.Material>();
  const materialFor = (matName: string): THREE.Material => {
    let m = mats.get(matName);
    if (m) return m;
    const src = lib.get(matName as MaterialName) as THREE.MeshStandardMaterial;
    if (matName === 'metroEmit') m = src;
    else {
      const c = src.clone();
      c.name = `fare:${matName}`;
      excludeDirectionalLight(c);
      tagThresholdEnv(c);
      if (matName === 'metroGlassClear') {
        // Low-iron laminated glass reads through edge absorption and Fresnel sheen so leaves remain legible against the bright opal wall.
        c.color.setHex(0xbfd0cd);
        c.opacity = 0.24;
        c.roughness = 0.04;
        c.envMapIntensity = 1.9;
        const prev = c.onBeforeCompile.bind(c);
        c.onBeforeCompile = (shader, renderer) => {
          prev(shader, renderer);
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `float _glFres = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.4);
  diffuseColor.a = mix(diffuseColor.a, 0.64, _glFres);
  outgoingLight = mix(outgoingLight, vec3(0.32, 0.44, 0.42), _glFres * 0.42);
  #include <opaque_fragment>`,
          );
        };
        const key = c.customProgramCacheKey.bind(c);
        c.customProgramCacheKey = () => `${key()}|fareLeafGlass`;
      }
      m = c;
    }
    mats.set(matName, m);
    return m;
  };

  let calls = 0, triangles = 0;
  const makeMesh = (kind: string, { matName, geo }: Piece, count: number): THREE.InstancedMesh => {
    const mat = materialFor(matName);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.name = `fare:${kind}:${matName}`;
    mesh.userData = { fareKind: kind, matName, noShadow: true };
    mesh.renderOrder = mat.transparent ? 2 : 0;
    group.add(mesh);
    calls++;
    triangles += triCount(geo) * count;
    return mesh;
  };

  // ---- cabinets ------------------------------------------------------------------------------------------------------------------
  const cabNode = assets.node('gate:cabinet');
  const cabMeshes = piecesOf(cabNode).map((p) => makeMesh('cabinet', p, cabinets.length));
  const M = new THREE.Matrix4(), T = new THREE.Matrix4(), R = new THREE.Matrix4(), S = new THREE.Matrix4();
  const cabAt: THREE.Matrix4[] = [];
  cabinets.forEach((c, i) => {
    M.makeRotationY(-Math.atan2(c.frame.uz, c.frame.ux)).setPosition(c.frame.cx, Y0, c.frame.cz);
    cabAt.push(M.clone());
    for (const m of cabMeshes) m.setMatrixAt(i, M);
  });
  for (const m of cabMeshes) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
  const emit = cabMeshes.find((m) => m.userData.matName === 'metroEmit');
  const color = new THREE.Color();
  if (emit) {
    for (let i = 0; i < cabinets.length; i++) emit.setColorAt(i, color.setRGB(LED.idle * WARM[0], LED.idle * WARM[1], LED.idle * WARM[2]));
    emit.instanceColor!.needsUpdate = true;
  }

  // ---- leaves --------------------------------------------------------------------------------------------------------------------
  const GLASS = 'metroGlassClear';
  const leafParts = (node: THREE.Object3D, label: string) => {
    const pieces = piecesOf(node);
    const glass = pieces.filter((p) => p.matName === GLASS), spines = pieces.filter((p) => p.matName !== GLASS);
    if (glass.length !== 1 || spines.length === 0) throw new Error(`fare gates: ${label} needs one ${GLASS} piece and at least one other piece`);
    const b = new THREE.Box3().setFromBufferAttribute(glass[0]!.geo.getAttribute('position') as THREE.BufferAttribute);
    if (!(b.max.z > 0.05)) throw new Error(`fare gates: ${label} glass does not extend along +z (max z ${b.max.z})`);
    // the clearance from the cabinet face covers the glass AND the spine (the spine reaches ~7 mm further than the glass on the lane-left)
    const ext = b.clone();
    for (const sp of spines) ext.union(new THREE.Box3().setFromBufferAttribute(sp.geo.getAttribute('position') as THREE.BufferAttribute));
    return { glass: glass[0]!, spines, chord: b.max.z, xmin: ext.min.x, xmax: ext.max.x };
  };
  const stdLeaf = leafParts(assets.node('gate:leaf'), 'gate:leaf'), wideLeaf = leafParts(assets.node('gate:leaf_wide'), 'gate:leaf_wide');
  // the spine (one mesh for all leaves) must be the same part on both leaf types
  const sameSpines = stdLeaf.spines.length === wideLeaf.spines.length && stdLeaf.spines.every((p, i) => {
    const q = wideLeaf.spines[i]!;
    return p.matName === q.matName && p.geo.getAttribute('position').count === q.geo.getAttribute('position').count;
  });
  if (!sameSpines) throw new Error('fare gates: gate:leaf and gate:leaf_wide spines differ');
  const recs: LeafRec[] = [];
  const cabLanes: number[][] = cabinets.map(() => []); // lanes touching each cabinet (LED glow)
  lanes.forEach((lane, li) => {
    const line = lines.find((l) => l.id === lane.line)!;
    const lf = lane.frame, part = lane.wide ? wideLeaf : stdLeaf;
    const hinges = [lane.cabSouth, lane.cabNorth].map((ci) => {
      const c = line.cabinets[ci]!, f = c.frame;
      cabLanes[lineStart.get(lane.line)! + ci]!.push(li);
      const zx = -f.uz, zz = f.ux; // cabinet-local +z (left of the pass direction)
      const s = Math.sign((lf.cx - f.cx) * zx + (lf.cz - f.cz) * zz) || 1;
      // Parked, the leaf's +z runs along -u and its glass sits at x in [xmin, xmax] to the lane-left. Lane on the cabinet's left: the glass
      // faces the lane and only xmin < 0 must be cleared; lane on its right: the glass faces the cabinet, clear all of xmax.
      const out = (s > 0 ? Math.max(0, -part.xmin) : Math.max(0, part.xmax)) + 0.001;
      const off = SG.cabinetThickness / 2 + out;
      return { x: f.cx + HINGE_X * f.ux + s * off * zx, z: f.cz + HINGE_X * f.uz + s * off * zz };
    });
    const dx = hinges[1]!.x - hinges[0]!.x, dz = hinges[1]!.z - hinges[0]!.z, D = Math.hypot(dx, dz);
    const thOpen = Math.atan2(-lf.ux, -lf.uz); // the leaf's +z points toward the unpaid side along the cabinet face
    hinges.forEach((h, k) => {
      const sgn = k === 0 ? 1 : -1;
      const thClosed = Math.atan2(sgn * dx, sgn * dz);
      let dTh = thOpen - thClosed;
      dTh = Math.atan2(Math.sin(dTh), Math.cos(dTh));
      recs.push({ lane: li, hx: h.x, hz: h.z, thClosed, dTh, scaleZ: (D / 2 - TIP_GAP) / part.chord, wide: lane.wide, gi: recs.length, ti: 0 });
    });
  });
  for (const wide of [false, true]) recs.filter((r) => r.wide === wide).forEach((r, i) => { r.ti = i; });
  const nWide = recs.filter((r) => r.wide).length, nStd = recs.length - nWide;
  const glassMeshes = new Map<boolean, THREE.InstancedMesh>();
  if (nStd) glassMeshes.set(false, makeMesh('glass', stdLeaf.glass, nStd));
  if (nWide) glassMeshes.set(true, makeMesh('glassWide', wideLeaf.glass, nWide));
  const spineMeshes = stdLeaf.spines.map((p) => makeMesh('spine', p, recs.length));
  for (const m of glassMeshes.values()) m.userData.laneOf = recs.filter((r) => r.wide === (m.userData.fareKind === 'glassWide')).map((r) => r.lane);
  for (const m of spineMeshes) m.userData.laneOf = recs.map((r) => r.lane);
  const leafMeshes = [...glassMeshes.values(), ...spineMeshes];
  const leavesOfLane: LeafRec[][] = lanes.map(() => []);
  for (const r of recs) leavesOfLane[r.lane]!.push(r);
  const placeLeaf = (r: LeafRec, e: number): void => {
    // world = T(hinge) Ry(theta) Sz(scaleZ)
    T.makeTranslation(r.hx, Y0, r.hz);
    R.makeRotationY(r.thClosed + r.dTh * e);
    S.makeScale(1, 1, r.scaleZ);
    M.copy(T).multiply(R).multiply(S);
    glassMeshes.get(r.wide)!.setMatrixAt(r.ti, M);
    for (const m of spineMeshes) m.setMatrixAt(r.gi, M);
  };
  for (const r of recs) placeLeaf(r, 0);
  for (const m of leafMeshes) {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    // Leaves swing up to 90 deg about their hinge; pad the sphere by the widest leaf chord so open leaves never clip at frustum edges.
    if (m.boundingSphere) m.boundingSphere.radius += Math.max(stdLeaf.chord, wideLeaf.chord) + 0.1;
  }

  // The leaves hinge on the cabinets, so with no cabinet (padded by a leaf) in view the whole line is hidden. The emitters (few triangles)
  // carry per-cabinet colour and stay complete.
  const cabCull = new InstanceCuller(cabMeshes.filter((m) => m !== emit), cabAt, { pad: Math.max(stdLeaf.chord, wideLeaf.chord) + 0.1, followers: [group] });

  // ---- runtime -------------------------------------------------------------------------------------------------------------------
  const phase = new Float32Array(lanes.length);   // 0 closed .. 1 open
  const glow = new Float32Array(lanes.length);    // 0 idle .. 1 brightest
  const wasOpen = new Uint8Array(lanes.length);
  const cabGlow = new Float32Array(cabinets.length);
  const vel = { x: 0, z: 0 };
  let prevX = 0, prevZ = 0, hasPrev = false;
  const flag = (m: THREE.InstancedMesh): void => { m.instanceMatrix.needsUpdate = true; };

  return {
    group,
    stats: { calls, triangles },
    cull: (camera) => cabCull.update(camera),
    update(dt: number, feet: { x: number; y: number; z: number }): void {
      const onLevel = Math.abs(feet.y - Y0) < 1.6;
      // player velocity for the look-ahead (ignored across teleports and on the first frame)
      vel.x = 0; vel.z = 0;
      if (hasPrev && dt > 1e-4) {
        const vx = (feet.x - prevX) / dt, vz = (feet.z - prevZ) / dt;
        if (Math.hypot(vx, vz) <= 14) { vel.x = vx; vel.z = vz; }
      }
      prevX = feet.x; prevZ = feet.z; hasPrev = true;
      let leavesMoved = false, ledMoved = false;
      for (let i = 0; i < lanes.length; i++) {
        const l = lanes[i]!;
        const near = laneOpenTarget(l, feet, vel, wasOpen[i] === 1, feet.y);
        if ((near ? 1 : 0) !== wasOpen[i]) opts.onSpeedGate?.(l.x, Y0 + 0.9, l.z, near);
        wasOpen[i] = near ? 1 : 0;
        const tgt = near ? 1 : 0;
        if (phase[i] !== tgt) {
          const dir = Math.sign(tgt - phase[i]!);
          let p = phase[i]! + dir * (dt / SG.panelSeconds); // REAL seconds
          if ((dir > 0 && p >= 1) || (dir < 0 && p <= 0)) p = tgt;
          phase[i] = p;
          const e = smooth(p);
          for (const r of leavesOfLane[i]!) placeLeaf(r, e);
          leavesMoved = true;
        }
        const d = Math.hypot(feet.x - l.x, feet.z - l.z);
        const gt = onLevel ? 1 - smooth((d - SG.approachR) / (SG.glowR - SG.approachR)) : 0;
        if (Math.abs(glow[i]! - gt) > 1e-3) {
          glow[i] = glow[i]! + (gt - glow[i]!) * Math.min(1, dt * 8);
          ledMoved = true;
        }
      }
      if (leavesMoved) for (const m of leafMeshes) flag(m);
      if (ledMoved && emit) {
        for (let c = 0; c < cabinets.length; c++) {
          let g = 0;
          for (const li of cabLanes[c]!) g = Math.max(g, glow[li]!);
          if (Math.abs(g - cabGlow[c]!) < 1e-4) continue;
          cabGlow[c] = g;
          const v = LED.idle + (LED.peak - LED.idle) * g;
          emit.setColorAt(c, color.setRGB(v * WARM[0], v * WARM[1], v * WARM[2]));
        }
        emit.instanceColor!.needsUpdate = true;
      }
    },
  };
}
