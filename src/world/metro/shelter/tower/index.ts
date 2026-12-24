import * as THREE from 'three';
import { TOWER as W } from '../../../../layoutMetro';
import { Bag, S, block } from '../bag';
import { shelter } from '../control';
import { createRig, type Rig } from '../light';
import { updateSky } from '../lodge/patterns';
import { VILLAGE } from '../plan';
import type { PackedGeo, PackedPiece } from '../rooms';
import { towerLift, doorAngle } from './lift';
import { towerMore, updateTowerSun } from './light';
import { CX, CZ, FLOORS, bayDir, bayKind, bayPoint, bayTurn, bridgeBay, floorY, homeNo, towerState, type BayKind } from './plan';

/**
 * The dorm tower at runtime. A worker builds it while somebody is in the refuge; one piece a frame is put up behind rock, and all of it goes with
 * the refuge. The rings are a handful of modules: every frame each is told which bays are in view and how near, so what is drawn follows the eye.
 */
export interface Tower {
  group: THREE.Group;
  /** Hidden stand-ins for the loading-time shader warm-up. */
  warm: THREE.Object3D[];
  /** `near`: the refuge stands and somebody is in it. `seen`: the shaft is in view, from inside or down the tunnel. */
  update(dt: number, camera: THREE.PerspectiveCamera, near: boolean, seen: boolean): void;
  prepare(camera: THREE.PerspectiveCamera, seen: boolean): Promise<void>;
  drop(): void;
  snapshot(): { built: boolean; visible: boolean; bays: number; close: number; lift: { y: number; docked: number | null; state: string } };
}
interface Spot { m: THREE.Matrix4; x: number; y: number; z: number; r: number }
/** A module and the places it stands in; `range` = drawn from .. to this distance (m). */
interface Layer { mesh: THREE.InstancedMesh; /** depth only, drawn before everything */ pre: THREE.InstancedMesh | null; spots: readonly Spot[]; from: number; to: number }
const NEAR = 13, ROOM = 15;
const matrix = (x: number, y: number, z: number, ry: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
const bays = (want: (k: number, b: number, kind: BayKind) => boolean, floors: readonly number[] = FLOORS): Spot[] => floors.flatMap((k) => Array.from({ length: W.bays }, (_, b) => b).filter((b) => want(k, b, bayKind(k, b))).map((b): Spot => {
  const [dx, dz] = bayDir(b), [x, z] = bayPoint(b, 0, 1.2); return { m: matrix(CX + dx * W.wall, floorY(k), CZ + dz * W.wall, bayTurn(b)), x, y: floorY(k) + 1.4, z, r: 2.75 };
}));
const core = (floors: readonly number[], out: number, r: number): Spot[] => floors.map((k): Spot => { const a = doorAngle(k); return { m: matrix(CX, floorY(k), CZ, Math.PI + a), x: CX + Math.sin(a) * out, y: floorY(k) + 0.6, z: CZ + Math.cos(a) * out, r }; });
const ALL = [0, ...FLOORS], home = (k: BayKind): boolean => k === 'shut' || k === 'ajar' || k === 'open';
const pick = (k: number, b: number): number => (b * 5 + k * 3) % 7;
/** Which bays carry a flower box: about a third, never on a bridge. */
const boxed = (k: number, b: number): boolean => bridgeBay(k) !== b && !(k === W.floors && (b < 3 || b > 25)) /* nothing between the way in and the drop */ && ![3, 10, 17, 24].includes(b % 28) && (b * 3 + k * 5) % 8 < 3;
const LAYERS: Readonly<Record<string, { spots: () => Spot[]; from?: number; to?: number; mode?: 2; glass?: true }>> = {
  'm.shut': { spots: () => bays((_k, _b, q) => q === 'shut') }, 'm.ajar': { spots: () => bays((_k, _b, q) => q === 'ajar') }, 'm.openFar': { spots: () => bays((_k, _b, q) => q === 'open'), from: ROOM }, 'm.openNear': { spots: () => bays((_k, _b, q) => q === 'open'), to: ROOM },
  'm.commons': { spots: () => bays((_k, _b, q) => q === 'commons' || q === 'wash') }, 'm.arrival': { spots: () => bays((_k, _b, q) => q === 'arrival') }, 'm.stairs': { spots: () => bays((_k, _b, q) => q === 'stairs', ALL) }, 'm.arcade': { spots: () => bays((_k, _b, q) => q === 'arcade', [0]) }, 'm.siding': { spots: () => bays((_k, _b, q) => q === 'siding', [0]) },
  'm.slab': { spots: () => bays(() => true) }, 'm.rail': { spots: () => bays((k, b) => bridgeBay(k) !== b), to: 14 }, 'm.railFar': { spots: () => bays((k, b) => bridgeBay(k) !== b), from: 14 }, ...Object.fromEntries([0, 1].flatMap((i) => { const spots = (): Spot[] => bays((k, b) => boxed(k, b) && (b + k) % 2 === i); return [[`m.box${i}`, { spots, from: 9 }], [`m.boxNear${i}`, { spots, to: 9 }]]; })),
  'm.gore': { spots: () => bays(() => true, [W.floors]).map((s) => ({ ...s, x: (s.x + CX) / 2, z: (s.z + CZ) / 2, y: s.y + 4, r: 9.5 })) },
  'm.stage': { spots: () => core(FLOORS, 5, 9.2), mode: 2 }, 'm.frame': { spots: () => core(ALL, 0, 3), mode: 2 }, 'm.gate': { spots: () => core([0], 0, 3), mode: 2 }, 'm.glass': { spots: () => core(ALL, 0, 3), mode: 2, glass: true },
  'm.nearDoor': { spots: () => bays((_k, _b, q) => home(q)), to: NEAR }, ...Object.fromEntries([0, 1, 2, 3].map((i) => [`m.near${i}`, { spots: () => bays((k, b) => homeNo(b) > 0 && pick(k, b) === i), to: NEAR }])),
};

export function createTower(renderer: THREE.WebGLRenderer, env: THREE.Texture): Tower {
  const group = new THREE.Group(); group.name = 'shelterTower'; group.visible = false; towerState.built = false;
  const rig = (mode: 0 | 1 | 2, lamps: Parameters<typeof createRig>[1] = []): Rig => createRig(`tower${mode}`, lamps, { env, envGain: 0.85, ambient: [0, 0, 0], more: towerMore(mode, VILLAGE) });
  const shaft = rig(0), well = rig(1), middle = rig(2), cab = rig(2, [{ a: [CX, 0, CZ], color: [1, 0.78, 0.52], power: 5.5, reach: 3.2 }]), rigs = [shaft, well, middle, cab];
  const pale = new THREE.DataTexture(new Uint8Array([200, 222, 212, 40]), 1, 1); pale.colorSpace = THREE.SRGBColorSpace; pale.needsUpdate = true;
  const glass = middle.print(pale); glass.depthWrite = false; glass.envMapIntensity = 3.2;

  // Rings behind rings behind railings: the shaft's shader is dear, so depth goes down first and every pixel is lit once.
  const blind = new THREE.MeshBasicMaterial({ name: 'towerDepth', colorWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 1 });
  // a stand-in for every way the program is used
  const tri = (): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['aSurf', 4]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(new Array(3 * s).fill(0), s)); return g; };
  const many = (m: THREE.Material, tinted: boolean): THREE.InstancedMesh => { const o = new THREE.InstancedMesh(tri(), m, 1); o.setMatrixAt(0, new THREE.Matrix4()); if (tinted) o.setColorAt(0, new THREE.Color(1, 1, 1)); return o; };
  const warm: THREE.Object3D[] = [new THREE.Mesh(tri(), shaft.material), new THREE.Mesh(tri(), glass), many(shaft.material, false), many(shaft.material, true), many(glass, false), many(blind, false)]; for (const o of warm) o.userData.noShadow = o.userData.warmupVisible = o.userData.noCapture = true;
  // shut until the rest is there: nobody walks out over nothing
  const shutter = new THREE.Mesh(new Bag().add(block(CX - 1.2, W.topY, CZ + W.wall + 0.32, CX + 1.2, W.topY + 2.5, CZ + W.wall + 0.4), S.greyPaint).geometry(), shaft.material); shutter.name = 'towerShutter';

  const layers = new Map<string, Layer>(), solid: THREE.Object3D[] = [], crowns: THREE.InstancedMesh[] = [], rooms: Array<{ o: THREE.Group; s: Spot }> = [], cabin = new THREE.Group(); cabin.name = 'towerCabin';
  let leaves: THREE.InstancedMesh[] = [], queue: PackedPiece[] = [], worker: Worker | null = null, state: 'none' | 'loading' | 'ready' = 'none', arrived = false, ticket = 0, shown: THREE.Object3D[] = [], unpack: ((p: PackedGeo) => THREE.BufferGeometry) | null = null, drawnBays = 0, close = 0, lastDoor = -1, lastStop: number | null = -1;
  const made: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture | THREE.InstancedMesh> = [];

  const quiet = (o: THREE.Object3D, name: string): void => { o.name = `tower_${name}`; o.traverse((c) => { c.userData.noShadow = c.userData.noCapture = true; }); };
  const instanced = (geo: THREE.BufferGeometry, m: THREE.Material, n: number, name: string): THREE.InstancedMesh => { const o = new THREE.InstancedMesh(geo, m, n); o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); quiet(o, name); made.push(o); group.add(o); return o; };
  const before = (o: THREE.InstancedMesh, into: THREE.Object3D = group): THREE.InstancedMesh => { const q = new THREE.InstancedMesh(o.geometry, blind, 0); q.instanceMatrix = o.instanceMatrix; q.count = o.count; q.renderOrder = -20; q.frustumCulled = false; quiet(q, `${o.name.slice(6)}_depth`); into.add(q); return q; };
  const inked = (p: PackedPiece, r: Rig): THREE.MeshStandardMaterial => {
    const t = new THREE.Texture(p.sheet as TexImageSource as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.flipY = !(typeof ImageBitmap !== 'undefined' && p.sheet instanceof ImageBitmap); t.needsUpdate = true; renderer.initTexture(t);
    const m = r.print(t); m.depthWrite = false; made.push(t, m); return m;
  };
  const install = (p: PackedPiece): THREE.Object3D[] => {
    const geo = unpack!(p.room); made.push(geo); const L = LAYERS[p.id];
    if (L) { const spots = L.spots(), mesh = instanced(geo, L.glass ? glass : L.mode ? middle.material : shaft.material, spots.length, p.id); if (L.glass) mesh.renderOrder = 6; spots.forEach((s, i) => mesh.setMatrixAt(i, s.m)); layers.set(p.id, { mesh, pre: L.glass ? null : before(mesh), spots, from: L.from ?? 0, to: L.to ?? Infinity }); return [mesh]; }
    if (p.id === 'm.leaf' || p.id === 'm.leafGlass') { const g = p.id === 'm.leafGlass', o = instanced(geo, g ? glass : middle.material, ALL.length * 2 + 2, p.id); if (g) o.renderOrder = 5; leaves.push(o); lastStop = -1; return [o]; }
    const flat = p.print ? unpack!(p.print) : null; if (flat) made.push(flat);
    if (p.id === 'm.room') { const ink = flat && p.sheet ? inked(p, shaft) : null; for (const s of bays((_k, _b, q) => q === 'open')) { const o = new THREE.Group(); o.add(new THREE.Mesh(geo, shaft.material)); if (ink) o.add(new THREE.Mesh(flat!, ink)); o.applyMatrix4(s.m); quiet(o, 'room'); o.visible = false; group.add(o); rooms.push({ o, s }); } return rooms.slice(0, 1).map((r) => r.o); }
    if (p.id === 'm.cabin' || p.id === 'm.cabinGlass') { const g = p.id === 'm.cabinGlass', o = new THREE.Mesh(geo, g ? glass : cab.material); if (g) o.renderOrder = 4; cabin.add(o); if (flat && p.sheet) cabin.add(new THREE.Mesh(flat, inked(p, cab))); quiet(cabin, 'cabin'); return [cabin]; }
    const r = p.id === 'stairs' ? well : p.id === 'garden' || p.id === 'sun' ? middle : shaft, o = new THREE.Group(); o.add(new THREE.Mesh(geo, r.material)); if (flat && p.sheet) o.add(new THREE.Mesh(flat, inked(p, r)));
    for (const m of p.many) { if (m.name === 'sprig') scatter(m.matrices, m.colors); const q = unpack!(m.geo), n = m.matrices.length / 16, i = new THREE.InstancedMesh(q, r.material, n); i.instanceMatrix = new THREE.InstancedBufferAttribute(m.matrices, 16); i.instanceColor = new THREE.InstancedBufferAttribute(m.colors, 3); i.computeBoundingSphere(); made.push(q, i); o.add(i); if (n * m.geo.index.length > 3e4) crowns.push(i, before(i, o)); }
    quiet(o, p.id); group.add(o); solid.push(o); return [o];
  };

  /** Instances in random order: any first part of them is a thinner tree. */
  const scatter = (m: Float32Array, c: Float32Array): void => { let s = 7; for (let i = m.length / 16 - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); for (const [a, n] of [[m, 16], [c, 3]] as const) for (let q = 0; q < n; q++) { const v = a[i * n + q]!; a[i * n + q] = a[j * n + q]!; a[j * n + q] = v; } } };
  const load = async (now = false): Promise<void> => {
    state = 'loading'; const mine = ++ticket; unpack ??= (await import('../rooms')).unpackGeo; if (mine !== ticket) return;
    const here = async (pause: boolean): Promise<void> => { const p = await import('./pieces'); for (const id of p.TOWER_PIECES) { if (mine !== ticket) return; queue.push(p.buildTowerPiece(id)); if (pause) await new Promise((go) => setTimeout(go, 30)); } arrived = true; };
    if (now) return here(false);
    try {
      const w = (worker = VILLAGE ? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) : new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'shelterClassic' }));
      w.onmessage = (e: MessageEvent<PackedPiece | 'done'>) => { if (mine !== ticket) return; if (e.data === 'done') { arrived = true; w.terminate(); worker = null; } else queue.push(e.data); };
      w.onerror = (e) => { console.warn('tower: worker failed, building on the main thread', e.message); w.terminate(); worker = null; queue = []; if (mine === ticket) void here(true); };
    } catch { void here(true); }
  };
  const finish = (): void => { state = 'ready'; towerState.built = true; shutter.removeFromParent(); };

  // ---- what is drawn ----------------------------------------------------------------------------------------------------------------------
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), ball = new THREE.Sphere();
  const cull = (camera: THREE.PerspectiveCamera): void => {
    const e = camera.position; camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); drawnBays = close = 0;
    const inView = (s: Spot): boolean => { ball.center.set(s.x, s.y, s.z); ball.radius = s.r; return frustum.intersectsSphere(ball); };
    for (const [id, l] of layers) {
      const a = l.mesh.instanceMatrix.array as Float32Array; let n = 0;
      for (const s of l.spots) { const d = Math.hypot(s.x - e.x, s.y - e.y, s.z - e.z); if (d < l.from || d >= l.to || !inView(s)) continue; a.set(s.m.elements, n++ * 16); }
      l.mesh.count = n; l.mesh.visible = n > 0; if (l.pre) { l.pre.count = n; l.pre.visible = n > 0; } if (n) l.mesh.instanceMatrix.needsUpdate = true; if (id === 'm.slab') drawnBays = n; if (id === 'm.nearDoor') close = n;
    }
    const leafy = Math.min(1, Math.max(0.34, 1.25 - (e.y - W.gardenY) / 22)); for (const o of crowns) o.count = Math.round((o.instanceMatrix.count) * leafy); // seen from above, a third of the leaves is a tree
    for (const { o, s } of rooms) o.visible = Math.hypot(s.x - e.x, s.y - e.y, s.z - e.z) < ROOM && inView({ ...s, r: 6.5 });
  };
  const m4 = new THREE.Matrix4(), scale = new THREE.Matrix4();
  const doors = (): void => {
    const { docked, door01, angle, y } = towerLift; cabin.position.set(CX, y, CZ); cabin.rotation.y = Math.PI + angle; cab.place(0, CX, y + 2.3, CZ);
    const DA = Math.asin(W.lift.doorHalf / W.lift.tubeR), slide = door01 * (DA + 0.03), put = (o: THREE.InstancedMesh, i: number, yy: number, a: number, k: number): void => { o.setMatrixAt(i, m4.makeRotationY(Math.PI + a).multiply(scale.makeScale(k, 1, k)).setPosition(CX, yy, CZ)); };
    for (const o of leaves) { if (docked !== lastStop || door01 !== lastDoor) ALL.forEach((k) => { const s = k === docked ? slide : 0; put(o, k * 2, floorY(k), doorAngle(k) + s, 1); put(o, k * 2 + 1, floorY(k), doorAngle(k) - DA - s, 1); }); put(o, ALL.length * 2, y, angle + slide, 0.925); put(o, ALL.length * 2 + 1, y, angle - DA - slide, 0.925); o.instanceMatrix.needsUpdate = true; }
    lastStop = docked; lastDoor = door01;
  };
  const draw = (dt: number, camera: THREE.PerspectiveCamera): void => { if (!VILLAGE) updateSky(dt); const h = updateTowerSun(VILLAGE, shelter.state.amber01); for (const r of rigs) r.haze(...h); cull(camera); doors(); };

  group.add(shutter, cabin); quiet(shutter, 'shutter');
  return {
    group, warm,
    update(dt, camera, near, seen) {
      if (near && state === 'none') void load();
      if (shown.length) { for (const o of shown) o.traverse((c) => { if (!(c as THREE.InstancedMesh).isInstancedMesh || solid.includes(o)) c.frustumCulled = true; }); shown = []; }
      const p = queue.shift();
      if (p) { shown = install(p); for (const o of shown) { o.visible = true; o.updateMatrixWorld(true); o.traverse((c) => { c.frustumCulled = false; }); } } else if (state === 'loading' && arrived) finish();
      group.visible = shown.length > 0 || seen;
      if (!group.visible) return;
      if (seen) draw(dt, camera); else { for (const c of group.children) c.visible = shown.includes(c); return; }
      for (const o of [...solid, cabin, shutter, ...leaves]) o.visible = true; for (const o of shown) o.visible = true;
    },
    async prepare(camera, seen) { if (state === 'none') { await load(true); for (let p = queue.shift(); p; p = queue.shift()) install(p); finish(); } group.visible = seen; group.updateMatrixWorld(true); if (seen) draw(0, camera); },
    drop() {
      ticket++; worker?.terminate(); worker = null; queue = []; arrived = false; if (state === 'none') return; state = 'none'; towerState.built = false; shown = []; for (const m of made) m.dispose(); made.length = 0; layers.clear(); rooms.length = solid.length = crowns.length = 0; leaves = []; cabin.clear(); group.clear(); group.add(shutter, cabin); group.visible = false;
    },
    snapshot: () => ({ built: state === 'ready', visible: group.visible, bays: drawnBays, close, lift: { y: towerLift.y, docked: towerLift.docked, state: towerLift.state } }),
  };
}
