import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../core/types';
import { LIFT_HEAD as LH, LIFTS, LIFT_HOIST, LIFT_SPINE, SKY, THRESHOLD, liftPodOutline, liftShaftOutline } from '../../layoutMetro';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { tagThresholdEnv } from '../../lighting/looks';
import { LIFT_KINEMATICS, liftDoorDir, lifts } from '../../metro/lifts';
import { GeoBag, sweep, v3, type Frame, type P2 } from '../concourse/geo';
import type { MetroAssets } from './assets';
import { buildFareBarriers } from './threshold/fareBarriers';
import { buildFareGates } from './threshold/fareGates';
import type { MetroMaterials } from './materials';
import { vertexGlow } from './glow';
import { InstanceCuller } from './instanceCull';
import { HOIST_DETAIL, buildCallButton, buildGuideRails, buildSpine, buildSpineGuard } from './liftsView';
import { BRIGHT, IRON, LAMP, PAINT, STEEL, lit, machineMaterial, mergeParts, outlineFrames, part, rod, roundRect, spokedWheel, tube, turned, type AddPart } from './machine';
import { bare, filleted, planSlab, plate, rbox } from './megaLift';
import { buildTicketHall } from './ticketHall';

/**
 * The Threshold fixtures (spec §2.7): the fare line (layout in layoutMetro.ts; the speed gates are the instanced Blender gates of
 * threshold/fareGates.ts, the fixed glass barriers come from threshold/fareBarriers.ts), the ticket-hall dressing (ticketHall.ts) and the
 * machinery heads of the two glass lift tubes.
 * Lift heads: the top of each white spine and a glass machine room with the big rope sheave turning in it. Merged per material:
 * 4 draw calls here (lift-head machinery, fare barrier stainless,
 * glass, sheaves), 6 for the instanced fare gates (threshold/fareGates.ts) and 2 for the ticket-hall signage.
 */

const Y0 = THRESHOLD.y;
const TAU = Math.PI * 2;
const UP = v3(0, 1, 0);

/** Turn (about +x) of a wheel of radius r whose ropes hang the car of lift `li` at height `carY`: the car side of the rim moves with the car. */
export const sheaveAngle = (li: number, carY: number, r: number): number => (LIFT_SPINE.side[li]! * carY) / r;

/** Glass machine room on top of one tube: deck, shaft bearings, motor, brake, ropes over the sheave, glazing, white roof with a warm ring. */
export function buildMachineRoom(li: number, addPlain: AddPart, glass: (g: THREE.BufferGeometry) => void): void {
  const [lx, lz] = LIFTS.positions[li]!, side = LIFT_SPINE.side[li]!, H = LIFT_HOIST, D = HOIST_DETAIL;
  const add: AddPart = (g, f) => addPlain(g, f.rgb[0] > 1.2 ? f : lit(f, f.metal > 0.5 ? 0.1 : 0.3)); // everything in here stands under the warm ring
  const yD = LH.tubeTopY + LH.deckT, yR = LIFTS.headY - LH.roofT, zc = lz + side * H.sheaveR, X = v3(1, 0, 0), UPY = v3(0, 1, 0);
  add(bare(planSlab(liftPodOutline(li, 0.05, 80), LH.tubeTopY, yD, 0.025)), PAINT);
  add(bare(planSlab(liftPodOutline(li, LH.podEave, 80), yR, LIFTS.headY, 0.045)), PAINT);
  const loop = (grow: number, y: number, prof: P2[]): THREE.BufferGeometry => sweep(prof, outlineFrames(liftPodOutline(li, grow, 64), y), { closed: true });
  add(loop(0, yD, roundRect(-0.03, 0.012, 0, 0.055, 0.01)), STEEL);
  add(loop(0, yR, roundRect(-0.03, 0.012, -0.05, 0, 0.01)), STEEL);
  add(loop(-0.13, yR, roundRect(-0.014, 0.014, -0.014, 0.004, 0.004)), LAMP); // warm ring under the roof
  add(loop(-0.13, yR, roundRect(-0.03, 0.03, -0.006, 0.004, 0.003)), STEEL);
  const wall = liftPodOutline(li, -0.008, 64);
  glass(sweep([[0, 0], [0, yR - yD - 0.1]], outlineFrames(wall, yD + 0.05)));
  const posts = liftPodOutline(li, -0.012, 20);
  posts.forEach(([x, z], i) => { if (i % 2 === 0) add(rod(v3(x, yD, z), v3(x, yR, z), 0.014, 10), STEEL); });
  // under the deck: a lamp ring that lights the tube's head
  add(turned([[1.12, -0.012], [1.2, -0.012], [1.2, 0.002], [1.12, 0.002], [1.12, -0.012]], v3(lx, LH.tubeTopY, lz), UPY, 64), LAMP);

  // rope sheave on its shaft between two white bearing frames
  add(rod(v3(lx - 0.5, H.sheaveY, zc), v3(lx + 0.44, H.sheaveY, zc), 0.05, 20), BRIGHT);
  for (const k of [-1, 1]) {
    const f = plate(filleted([[-0.36, yD, 0.01], [0.36, yD, 0.01], [0.34, yD + 0.07, 0.05], [0.11, H.sheaveY + 0.03, 0.12], [-0.11, H.sheaveY + 0.03, 0.12], [-0.34, yD + 0.07, 0.05]], 5), 0.045, 0, 0.006,
      [filleted([[-0.2, yD + 0.12, 0.04], [0.2, yD + 0.12, 0.04], [0.07, H.sheaveY - 0.22, 0.03], [-0.07, H.sheaveY - 0.22, 0.03]], 4)]);
    f.rotateY(Math.PI / 2);
    add(f.translate(lx + k * 0.22, 0, zc), PAINT);
    add(turned([[0.05, -0.035], [0.1, -0.035], [0.105, -0.03], [0.105, 0.03], [0.1, 0.035], [0.05, 0.035]], v3(lx + k * 0.22, H.sheaveY, zc), X, 28), STEEL);
  }
  // gearless motor: finned drum with a domed end
  const fins: P2[] = [[0, 0], [0.2, 0], [0.235, 0.012]];
  for (let i = 0; i < 7; i++) fins.push([0.262, 0.03 + i * 0.036], [0.262, 0.046 + i * 0.036], [0.243, 0.05 + i * 0.036], [0.243, 0.062 + i * 0.036]);
  fins.push([0.235, 0.29], [0.16, 0.315], [0, 0.32]);
  add(turned(fins, v3(lx + 0.36, H.sheaveY, zc), X, 36), IRON);
  add(turned([[0, 0], [0.09, 0], [0.09, 0.01], [0.07, 0.022], [0, 0.024]], v3(lx + 0.675, H.sheaveY, zc), X, 24), BRIGHT);
  for (const k of [-1, 1]) add(rbox(0.2, H.sheaveY - yD - 0.16, 0.05, lx + 0.5, (H.sheaveY - 0.16 + yD) / 2, zc + k * 0.15, 0.012), PAINT);
  // brake disc and caliper
  add(turned([[0.05, -0.011], [0.36, -0.011], [0.364, -0.007], [0.364, 0.007], [0.36, 0.011], [0.05, 0.011]], v3(lx - 0.36, H.sheaveY, zc), X, 48), BRIGHT);
  add(rbox(0.12, 0.17, 0.12, lx - 0.36, H.sheaveY - 0.33, zc, 0.02), { rgb: [0.3, 0.045, 0.02], metal: 0, rough: 0.4 });
  add(rbox(0.09, H.sheaveY - 0.4 - yD, 0.09, lx - 0.36, (H.sheaveY - 0.4 + yD) / 2, zc, 0.012), PAINT);
  // ropes over the sheave; steel glands where they pass the deck; the governor's bracket
  for (const v of D.ropeV) {
    const pts = Array.from({ length: 13 }, (_, i) => { const a = (Math.PI * i) / 12; return v3(lx + v, H.sheaveY + H.sheaveR * Math.sin(a), zc - side * H.sheaveR * Math.cos(a)); });
    add(tube(pts, D.ropeR, 32, 6), STEEL);
  }
  for (const u of [0, 2 * H.sheaveR]) add(rbox(0.26, 0.02, 0.09, lx, yD + 0.008, lz + side * u, 0.008), STEEL);
  add(rbox(0.012, D.governorY - yD + 0.05, 0.08, lx + D.governorV + 0.045, (D.governorY + 0.05 + yD) / 2, lz + side * (2 * H.sheaveR - D.governorR), 0.004), STEEL);
  add(rod(v3(lx + D.governorV - 0.03, D.governorY, lz + side * (2 * H.sheaveR - D.governorR)), v3(lx + D.governorV + 0.055, D.governorY, lz + side * (2 * H.sheaveR - D.governorR)), 0.012, 10), BRIGHT);
}

export interface ThresholdFixtures {
  group: THREE.Group;
  /** Per displayed frame (real time): leaves and light lines follow the player. */
  update(dt: number, feet: { x: number; y: number; z: number }): void;
  cull(camera: THREE.PerspectiveCamera): void;
  stats: { calls: number; triangles: number };
}

export interface ThresholdFixturesOptions {
  /** The loaded Blender assets (the fare gates are instanced from them). */
  assets: MetroAssets;
  /** Fired once whenever a speed-gate lane switches between closed and open. */
  onSpeedGate?: (x: number, y: number, z: number, open: boolean) => void;
  /** Anisotropy for the signage textures (default 8). */
  anisotropy?: number;
}

export function buildThresholdFixtures(
  lib: MaterialLibrary,
  kit: MetroMaterials,
  options: ThresholdFixturesOptions,
): ThresholdFixtures {
  const group = new THREE.Group();
  group.name = 'metroThresholdFixtures';

  // Lift heads: white paint, satin steel and lamps in one mesh, reading the 512 px Threshold reflection capture.
  const metalMat = machineMaterial('thresholdLiftHeads', { zone: 'void', threshold: true, lantern: true });
  // Fare barriers (foreground divider posts/rails/shoes): plain satin stainless reflecting the Threshold rib wall, matching fareGates steel.
  const fareMat = kit.stainless.clone();
  fareMat.name = 'thresholdFareStainless'; fareMat.color.setHex(0xb8c0c9);
  fareMat.roughnessMap = null; fareMat.metalness = 1; fareMat.roughness = 0.2; fareMat.envMapIntensity = 1.2;
  vertexGlow(fareMat);
  excludeDirectionalLight(fareMat);
  fareMat.userData.brushStretch = 0.5;
  tagThresholdEnv(fareMat);
  // Threshold glass (divider panes + lift tubes/lanterns): cloned so void.ts glass stays untouched; reflects the bright Threshold rib wall.
  const divGlass = kit.glass.clone();
  divGlass.onBeforeCompile = kit.glass.onBeforeCompile; divGlass.customProgramCacheKey = kit.glass.customProgramCacheKey; // clone() drops the glass-edge hook
  divGlass.name = 'thresholdGlassMat'; divGlass.color.setHex(0xd0dedc); divGlass.opacity = 0.2; divGlass.roughness = 0.03; divGlass.envMapIntensity = 1.9;
  excludeDirectionalLight(divGlass);
  tagThresholdEnv(divGlass);

  const glassStatic = new GeoBag(lib, 'glass', 1);
  const glassPanels = new GeoBag(lib, 'glass', 1);
  /** Animated glass stream (the lift landing doors): every leaf reports the REAL vertex range it takes, so the animation can never drift off its geometry. */
  let leafCursor = 0;
  const glassSink = {
    addLeaf: (g: THREE.BufferGeometry): { start: number; count: number } => {
      glassPanels.add(g);
      const count = g.index ? g.index.count : g.getAttribute('position').count;
      const r = { start: leafCursor, count };
      leafCursor += count;
      return r;
    },
  };

  // ---- fare line (instanced gates, fixed barriers) and the ticket-hall dressing ----------------------------------------
  const hall = buildTicketHall(options.anisotropy ?? 8, options.assets, lib);
  const barrierSteel = buildFareBarriers((g) => { glassStatic.add(g); });
  const fareGates = buildFareGates(options.assets, lib, { onSpeedGate: options.onSpeedGate });
  group.add(hall.group, fareGates.group);

  // ---- lift heads: tube, spine top and guard, glass machine room, turning sheaves ----
  const headParts: THREE.BufferGeometry[] = [];
  const add: AddPart = (g, f) => { headParts.push(part(g, f)); };
  const DOOR_H = 2.45;
  const DOOR_HALF = LIFT_KINEMATICS.doorHalfAngle;
  /** Band section centred on its path: a = radial, b = up. */
  const ringSection = (_a: number, w: number, h: number, c: number): P2[] => [[-w / 2, 0], [w / 2, 0], [w / 2, h - c], [w / 2 - c, h], [-w / 2 + c, h], [-w / 2, h - c]];
  const arcFrames = (r: number, y: number, a0: number, a1: number, n: number): Frame[] => Array.from({ length: n + 1 }, (_, i) => {
    const t = a0 + ((a1 - a0) * i) / n;
    const radial = v3(Math.cos(t), 0, Math.sin(t));
    return { o: v3(r * radial.x, y, r * radial.z), a: radial, b: UP.clone() };
  });
  const arcTubeGlass = (r: number, y0: number, y1: number, a0: number, a1: number, segs: number): THREE.BufferGeometry => {
    const p: number[] = [];
    for (let i = 0; i < segs; i++) {
      const p0 = a0 + ((a1 - a0) * i) / segs;
      const p1 = a0 + ((a1 - a0) * (i + 1)) / segs;
      const x0 = r * Math.cos(p0), z0 = r * Math.sin(p0);
      const x1 = r * Math.cos(p1), z1 = r * Math.sin(p1);
      p.push(x0, y0, z0, x0, y1, z0, x1, y1, z1, x0, y0, z0, x1, y1, z1, x1, y0, z1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return g;
  };
  // Threshold curved landing glass door leaves (2 lifts x 2 bi-parting leaves, animated inside thresholdGlass — 0 extra draw calls)
  interface LiftDoorLeaf { lift: number; sign: 1 | -1; lx: number; lz: number; start: number; count: number }
  const liftDoorLeaves: LiftDoorLeaf[] = [];

  for (let li = 0; li < LIFTS.positions.length; li++) {
    const [lx, lz] = LIFTS.positions[li]!;
    const da = liftDoorDir(li, 0).angle;
    const M = (x = 0, y = 0, z = 0): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(lx + x, y, lz + z);
    const inDoor = (x: number, z: number): boolean => { const a = Math.atan2(z - lz, x - lx); return Math.hypot(x - lx, z - lz) < LIFTS.tubeR + 0.02 && Math.abs(Math.atan2(Math.sin(a - da), Math.cos(a - da))) < DOOR_HALF; };
    const shaft = liftShaftOutline(li, 0, 180);
    // Floor collar round the shaft, cut open across the doorway so entry is flush; lining of the opening through the 2 m deck
    const W = LH.collarW, collarProf: P2[] = [[0, -0.02], [W, -0.02], [W, 0.012], [W - 0.012, 0.022], [0.012, 0.022], [0, 0.012]];
    add(sweep(collarProf, outlineFrames(shaft, Y0, (x, z) => !inDoor(x, z)), { closed: true, caps: true }), STEEL);
    add(sweep([[0.004, Y0 - SKY.y], [0.004, 0]], outlineFrames(liftShaftOutline(li, 0, 60), SKY.y)), { rgb: [0.62, 0.58, 0.5], metal: 0, rough: 0.5, light: 0.12 });
    // Glass tube: lower section open across doorway (da ± DOOR_HALF), upper section full 360
    glassStatic.add(arcTubeGlass(LIFTS.tubeR, Y0, Y0 + DOOR_H, da + DOOR_HALF, da + TAU - DOOR_HALF, 40), M());
    glassStatic.add(arcTubeGlass(LIFTS.tubeR, Y0 + DOOR_H, LH.tubeTopY, 0, TAU, 48), M());
    // Doorway transom header and jambs, call button
    add(sweep(ringSection(0, 0.055, 0.065, 0.008), arcFrames(LIFTS.tubeR + 0.015, Y0 + DOOR_H, da - DOOR_HALF - 0.03, da + DOOR_HALF + 0.03, 12), { closed: true, caps: true }).applyMatrix4(M()), STEEL);
    for (const edgeA of [da - DOOR_HALF - 0.012, da + DOOR_HALF + 0.012]) {
      const ex = lx + (LIFTS.tubeR + 0.018) * Math.cos(edgeA), ez = lz + (LIFTS.tubeR + 0.018) * Math.sin(edgeA);
      add(rod(v3(ex, Y0, ez), v3(ex, Y0 + DOOR_H, ez), 0.028, 12), STEEL);
    }
    buildCallButton(li, 0, add);

    // Bi-parting curved Threshold landing glass doors (added to the animated glass stream so they move on the CPU with 0 extra draw calls)
    for (const sign of [-1, 1] as const) {
      const a0 = sign < 0 ? da - DOOR_HALF + 0.004 : da + 0.004;
      const a1 = sign < 0 ? da - 0.004 : da + DOOR_HALF - 0.004;
      const leafG = arcTubeGlass(LIFTS.tubeR - 0.035, Y0 + 0.02, Y0 + DOOR_H - 0.02, a0, a1, 8);
      leafG.applyMatrix4(M());
      const r = glassSink.addLeaf(leafG);
      liftDoorLeaves.push({ lift: li, sign, lx, lz, start: r.start, count: r.count });
    }

    // bands round the tube, tied to the spine; guide rails; spine; guard
    const ties: number[] = [];
    for (let y = Y0 + 0.7; y < LH.tubeTopY - 0.3; y += LH.bandEvery) {
      ties.push(y + 0.015);
      const openDoor = y <= Y0 + DOOR_H + 0.05;
      add(sweep(ringSection(0, 0.028, 0.03, 0.008), arcFrames(LIFTS.tubeR + 0.015, y, openDoor ? da + DOOR_HALF : 0, openDoor ? da + TAU - DOOR_HALF : TAU, openDoor ? 44 : 64), { closed: true, caps: openDoor }).applyMatrix4(M()), STEEL);
    }
    buildGuideRails(li, SKY.y, LH.tubeTopY, add);
    buildSpine(li, SKY.y, LIFT_SPINE.yTop, ties, add);
    buildSpineGuard(li, Y0, add, (g) => { glassStatic.add(g); });
    buildMachineRoom(li, add, (g) => { glassStatic.add(g); });
  }

  // ---- meshes -------------------------------------------------------------------------------------------------------
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, order = 0): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.renderOrder = order; m.userData.noShadow = true;
    group.add(m);
    return m;
  };
  const metalGeo = mergeParts(headParts);
  mk(metalGeo, metalMat, 'thresholdMetal');

  // the fixed fare barriers' stainless (posts, rails, shoes) and the ticket-hall totem frames
  const fareGeo = mergeGeometries([...barrierSteel, ...hall.metalParts.map((p) => p.geo)], false)!;
  fareGeo.computeBoundingSphere();
  mk(fareGeo, fareMat, 'thresholdFareLine');

  // Turning wheels of both machine rooms: a rope sheave and a small governor wheel each
  const sheaveInstGeo = spokedWheel(7, 64, 4, 0.12);
  const sheaveMesh = new THREE.InstancedMesh(sheaveInstGeo, metalMat, 2 * LIFTS.positions.length);
  sheaveMesh.name = 'liftHeadSheaves';
  sheaveMesh.userData.noShadow = true;
  sheaveMesh.frustumCulled = false;
  const sheaveAt = Array.from({ length: 2 * LIFTS.positions.length }, () => new THREE.Matrix4());
  let sheaveCull: InstanceCuller | null = null;
  group.add(sheaveMesh);
  const _shM = new THREE.Matrix4();
  const _shR = new THREE.Matrix4();
  const _shT = new THREE.Matrix4();
  const _shS = new THREE.Matrix4();
  const axleAlongX = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  const prevLiftY = new Float32Array(LIFTS.positions.length).fill(NaN);
  const prevDoorOpen = new Float32Array(LIFTS.positions.length).fill(-1);

  const statG = glassStatic.merge()!;
  const panelG = glassPanels.merge()!;
  if (panelG.getAttribute('position').count !== leafCursor) throw new Error('gates: animated glass vertex count does not match the leaf bookkeeping');
  const glassGeo = mergeGeometries([statG, panelG], false)!;
  const panelBase = statG.getAttribute('position').count; // animated-leaf vertices come last
  const pos = glassGeo.getAttribute('position') as THREE.BufferAttribute;
  const nrm = glassGeo.getAttribute('normal') as THREE.BufferAttribute;
  for (const a of [pos, nrm]) a.setUsage(THREE.DynamicDrawUsage); // the leaves swing
  const base = Float32Array.from(pos.array);
  const baseN = Float32Array.from(nrm.array);
  mk(glassGeo, divGlass, 'thresholdGlass', 2);
  glassGeo.computeBoundingSphere();
  glassGeo.boundingSphere!.radius += 1; // leaves swing on the CPU: the bound stays valid

  // ---- runtime ------------------------------------------------------------------------------------------------------
  /** Rotates a leaf's vertices (glass or edge) about its vertical hinge axis by phi, positions and normals together. */
  const swing = (
    p: THREE.BufferAttribute, n: THREE.BufferAttribute, bp: Float32Array, bn: Float32Array, bOff: number, v0: number, count: number,
    hx: number, hz: number, phi: number,
  ): void => {
    const c = Math.cos(phi), s = Math.sin(phi);
    for (let k = 0; k < count; k++) {
      const j = (v0 - bOff + k) * 3;
      const bx = bp[j]! - hx, bz = bp[j + 2]! - hz;
      p.setX(v0 + k, hx + bx * c + bz * s);
      p.setZ(v0 + k, hz - bx * s + bz * c);
      const nx = bn[j]!, nz = bn[j + 2]!;
      n.setX(v0 + k, nx * c + nz * s);
      n.setZ(v0 + k, -nx * s + nz * c);
    }
  };

  const syncLiftMachinery = (): boolean => {
    let sheaveMoved = false;
    let doorsMoved = false;
    for (let li = 0; li < LIFTS.positions.length; li++) {
      const snap = lifts.cabin(li);
      if (snap.y !== prevLiftY[li]) {
        prevLiftY[li] = snap.y;
        const [lx, lz] = LIFTS.positions[li]!, side = LIFT_SPINE.side[li]!, D = HOIST_DETAIL;
        _shT.makeTranslation(lx, LIFT_HOIST.sheaveY, lz + side * LIFT_HOIST.sheaveR);
        _shR.makeRotationX(sheaveAngle(li, snap.y, LIFT_HOIST.sheaveR));
        _shM.multiplyMatrices(_shT, _shR).multiply(axleAlongX).multiply(_shS.makeScale(D.wheelR, D.wheelR, D.wheelW));
        sheaveAt[li * 2]!.copy(_shM);
        _shT.makeTranslation(lx + D.governorV, D.governorY, lz + side * (2 * LIFT_HOIST.sheaveR - D.governorR));
        _shR.makeRotationX(sheaveAngle(li, snap.y, D.governorR));
        _shM.multiplyMatrices(_shT, _shR).multiply(axleAlongX).multiply(_shS.makeScale(D.governorR, D.governorR, 0.05));
        sheaveAt[li * 2 + 1]!.copy(_shM);
        sheaveMoved = true;
      }
      const open01 = lifts.landingDoorOpen01(li, 0);
      if (open01 !== prevDoorOpen[li]) {
        prevDoorOpen[li] = open01;
        for (let di = 0; di < liftDoorLeaves.length; di++) {
          const lf = liftDoorLeaves[di]!;
          if (lf.lift !== li) continue;
          // swing(): rotation by -rot about the lift axis (same convention as before: x' = x c - z s)
          swing(pos, nrm, base, baseN, 0, panelBase + lf.start, lf.count, lf.lx, lf.lz, -lf.sign * open01 * DOOR_HALF * 0.96);
        }
        doorsMoved = true;
      }
    }
    if (sheaveMoved) sheaveCull?.moved();
    return doorsMoved;
  };
  syncLiftMachinery();
  sheaveAt.forEach((s, i) => sheaveMesh.setMatrixAt(i, s));
  sheaveCull = new InstanceCuller([sheaveMesh], sheaveAt);

  return {
    group,
    stats: {
      calls: 4 + fareGates.stats.calls + hall.stats.calls,
      triangles: (metalGeo.getAttribute('position').count + fareGeo.getAttribute('position').count + glassGeo.getAttribute('position').count + sheaveInstGeo.getAttribute('position').count * sheaveMesh.count) / 3 + fareGates.stats.triangles + hall.stats.triangles,
    },
    cull: (camera) => { fareGates.cull(camera); sheaveCull?.update(camera); },
    update(dt: number, feet: { x: number; y: number; z: number }): void {
      fareGates.update(dt, feet);
      if (syncLiftMachinery()) { pos.needsUpdate = true; nrm.needsUpdate = true; }
    },
  };
}
