import * as THREE from 'three';
import { SHELTER, TOWER } from '../../../layoutMetro';
import { buildAir, updateAir } from './air';
import { OPENINGS, citadelPlace, citadelState, type Neighbour, type ZoneId } from './citadel/plan';
import { createCitadel } from './citadel/runtime';
import { shelter } from './control';
import { daylight, skyWeights } from './daylight/state';
import { greatLock } from './greatLock/state';
import { createRig, type Rig } from './light';
import { drawSurfaces } from './pbr';
import { LODGE, skyLight, updateSky } from './lodge/patterns';
import { COTS, DOORS, FAN, ROOMS, VILLAGE, type Door, type RoomId } from './plan';
import type { PackedPiece } from './rooms/pack';
import { createTower } from './tower';
import { CX, CZ, towerPlace } from './tower/plan';
import { unpackGeo, type PackedGeo } from './unpack';
import { createWings } from './wings';
import { GAPS, SD, VD, WR, wingPlace, type Gap, type WingRoom } from './wings/plan';
import { wingDoors } from './wings/state';

/** The Restored station's refuge is the same plan as a home (lodge/); Classic keeps the concrete one (rooms/). */
const builders = () => (VILLAGE ? import('./lodge') : import('./rooms'));

/**
 * The refuge at runtime. Its rooms exist only while somebody is on the way there: a worker builds them, one piece a frame is put up behind shut
 * doors, and all of it is thrown away again some time after everybody has left. Inside, only rooms seen through open doorways are drawn, and the
 * cavern outside is not drawn at all unless the hidden door is in view.
 */
const Q = SHELTER.quarters, D = SHELTER.deepWay, F = Q.y, KEEP = 45;
const WAY_IDS: readonly string[] = VILLAGE ? ['way0', 'way1', 'way2', 'way3', 'way4', 'way5'] : ['way0', 'way1', 'way2', 'way3', 'way4', 'way5', 'way6'];
const WARM_AMBIENT = [1.85, 1.28, 0.78] as const, HAZE = [0.034, 0.022, 0.012, 0.011] as const;
/** `down`: the stairs from the street to the dorm tower; `tower`: its shaft, which draws itself (tower/); the wings' rooms, East Street apart, draw themselves too (wings/). */
type Node = RoomId | WingRoom | ZoneId | 'way' | 'garden' | 'down' | 'tower';
/** Where the camera is this frame: the stairs turn twice, so neither end is seen from everywhere on them. */
let eyeAt: Node | null = null, eyeX = 0, eyeY = 0, eyeZ = 0;
interface Piece { group: THREE.Group; rig: Rig; data: PackedPiece }
interface Portal { a: Node; b: Node; box: THREE.Box3; open: () => boolean }

const openingOpen = (o: (typeof OPENINGS)[number]): (() => boolean) => {
  if (o.a === 'tunnel' && o.b === 'lock') return () => eyeAt !== 'tunnel' || eyeX > 54;
  if (o.a === 'lock' && o.b === 'cave') return () => eyeAt !== 'tunnel';
  if (o.a === 'way' && o.b === 'lock') return () => eyeAt !== 'tunnel';
  if (o.a === 'way' && o.b === 'deepStart') return () => eyeY > -52 || eyeAt === 'deepStart';
  if (o.a === 'way' && o.b === 'deepEnd') return () => eyeY < -48 || eyeAt === 'deepEnd' || eyeAt === 'lock';
  return o.open ?? (() => true);
};
const portals: readonly Portal[] = [
  ...DOORS.map((d: Door): Portal => ({ a: d.a, b: d.b, open: VILLAGE && d.a === 'spine' && d.b === 'airlock' ? () => greatLock.doors.exit.open01 > 0 : () => true, box: d.axis === 'x' ? new THREE.Box3(new THREE.Vector3(d.p0, F + d.sill, d.at - d.w / 2), new THREE.Vector3(d.p1, F + d.h, d.at + d.w / 2)) : new THREE.Box3(new THREE.Vector3(d.at - d.w / 2, F + d.sill, d.p0), new THREE.Vector3(d.at + d.w / 2, F + d.h, d.p1)) })),
  ...(VILLAGE ? OPENINGS.map((o): Portal => ({ a: o.a, b: o.b, open: openingOpen(o), box: new THREE.Box3(new THREE.Vector3(o.box.x0, o.box.y0, o.box.z0), new THREE.Vector3(o.box.x1, o.box.y1, o.box.z1)) })) : [{ a: 'spine', b: 'way', open: () => true, box: new THREE.Box3(new THREE.Vector3(ROOMS.spine.x1, F, D.door.z - D.door.w / 2), new THREE.Vector3(D.pads[2]![0] - D.pad, F + D.door.h, D.door.z + D.door.w / 2)) } satisfies Portal]),
  { a: 'spine', b: 'down', open: () => eyeAt !== 'tower' && (eyeAt !== 'down' || eyeZ > 37.4), box: new THREE.Box3(new THREE.Vector3(TOWER.well.x0, F - 0.35, TOWER.well.z0), new THREE.Vector3(TOWER.well.x1, F + 0.04, TOWER.well.z1)) },
  { a: 'down', b: 'tower', open: () => eyeAt === 'down' || eyeAt === 'tower', box: new THREE.Box3(new THREE.Vector3(CX - TOWER.tunnel.half, TOWER.topY, CZ + TOWER.wall - 0.1), new THREE.Vector3(CX + TOWER.tunnel.half, TOWER.topY + TOWER.tunnel.crown, CZ + TOWER.wall + 0.7)) },
  ...GAPS.filter((g) => g.a !== 'lock').map((g: Gap): Portal => ({ a: g.a, b: g.b, open: g.a === 'siding' ? () => wingDoors.siding01 > 0 || eyeX < SD.doorX : () => true, box: g.axis === 'x' ? new THREE.Box3(new THREE.Vector3(g.p0, g.y - 0.1, g.at - g.w / 2), new THREE.Vector3(g.p1, g.y + g.h, g.at + g.w / 2)) : new THREE.Box3(new THREE.Vector3(g.at - g.w / 2, g.y - 0.1, g.p0), new THREE.Vector3(g.at + g.w / 2, g.y + g.h, g.p1)) })),
  { a: 'foyer', b: 'vault', open: () => wingDoors.vault01 > 0.33, box: new THREE.Box3(new THREE.Vector3(WR.foyer.x1, WR.foyer.y + VD.y - VD.r, VD.z - VD.r), new THREE.Vector3(WR.vault.x0, WR.foyer.y + VD.y + VD.r, VD.z + VD.r)) },
  { a: 'tower', b: 'passage', open: () => eyeAt !== 'down' && (eyeAt !== 'tower' ? wingDoors.siding01 > 0 || eyeX > SD.doorX : eyeY < WR.passage.y + 9), box: new THREE.Box3(new THREE.Vector3(WR.passage.x1, WR.passage.y, WR.passage.z0), new THREE.Vector3(WR.passage.x1 + 0.45, WR.passage.y + WR.passage.h, WR.passage.z1)) },
  { a: 'airlock', b: 'garden', open: () => shelter.door01 > 0, box: new THREE.Box3(new THREE.Vector3(Q.lobby.xMin, F, Q.lobby.zMin), new THREE.Vector3(Q.lobby.xMax, F + 2.5, 54.1)) },
];
/** The room (or tunnel) a point is in; null anywhere else. */
export function placeOf(p: { x: number; y: number; z: number }): Node | null {
  if (VILLAGE) { const c = citadelPlace(p); if (c) return c; }
  const wing = wingPlace(p); if (wing) return wing;
  const deep = towerPlace(p); if (deep) return deep;
  if (p.y > F - 0.5 && p.y < F + 5.6) {
    if (p.x > Q.lobby.xMin && p.x < Q.lobby.xMax && p.z > ROOMS.airlock.z1 && p.z < 53.9) return 'airlock';
    for (const r of Object.values(ROOMS)) if (p.x > r.x0 - 0.31 && p.x < r.x1 + 0.31 && p.z > r.z0 - 0.31 && p.z < r.z1 + 0.31) return r.id;
    if (!VILLAGE && p.x > ROOMS.spine.x1 && p.x < 68.5 && p.z > 40 && p.z < 60) return 'way';
  }
  if (p.y > F - 0.5 && p.y < -30 && ((p.x > 64.5 && p.x < 68.5 && p.z > 40 && p.z < 143) || (p.z > 139 && p.z < 143 && p.x > -6.5 && p.x < 68.5) || (Math.abs(p.x + 4.3) < 1.6 && p.z > 135.9 && p.z < 143 && p.y < -34))) return 'way';
  return null;
}

export interface Refuge {
  group: THREE.Group;
  /** Hidden stand-ins, drawn once at boot: every program the rooms need is compiled before anybody comes. */
  warm: THREE.Group;
  /** Once per displayed frame. */
  update(dt: number, camera: THREE.PerspectiveCamera, viewHeight: number): void;
  /** Builds everything at once if the camera already starts there (stills). */
  prepare(camera: THREE.PerspectiveCamera): Promise<void>;
  /** The camera is shut in by rock: nothing of the cavern can be seen. */
  readonly enclosed: boolean;
  /** The room the camera is in, null outside. */
  readonly place: string | null;
  snapshot(): { built: boolean; place: string | null; drawn: string[]; tower: object; wings: object; citadel: object | null };
}

export function createRefuge(renderer: THREE.WebGLRenderer, env: THREE.Texture): Refuge {
  const group = new THREE.Group(), warm = new THREE.Group();
  group.name = 'shelterRefuge'; warm.name = 'shelterRefugeWarm';
  // stand-ins: plain, printed, repeated
  const more = VILLAGE ? { more: LODGE } : {};
  const speck = createRig('shelterRefugeWarm', [], { ...more, env, ambient: [0, 0, 0] });
  const tri = (): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['aSurf', 4]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(new Array(3 * s).fill(0), s)); return g; };
  const dot = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); dot.colorSpace = THREE.SRGBColorSpace; dot.needsUpdate = true;
  const one = new THREE.InstancedMesh(tri(), speck.material, 1); one.setColorAt(0, new THREE.Color(1, 1, 1));
  warm.add(new THREE.Mesh(tri(), speck.material), new THREE.Mesh(tri(), speck.print(dot)), one, ...buildAir('warm', [{ a: [0, F, 0], color: [0, 0, 0], power: 2, reach: 1, cut: 0.5 }], F - 2));
  warm.traverse((o) => { o.userData.noShadow = true; o.userData.warmupVisible = true; o.userData.noCapture = true; }); warm.visible = false;
  const tower = createTower(renderer, env); group.add(tower.group); warm.add(...tower.warm);
  const wings = createWings(renderer, env); group.add(wings.group); warm.add(...wings.warm);
  const citadel = VILLAGE ? createCitadel(renderer) : null; if (citadel) { group.add(citadel.group); warm.add(...citadel.warm); }

  const pieces = new Map<string, Piece>();
  let wayQueue: PackedPiece[] = [], wayWorker: Worker | null = null, wayState: 'none' | 'loading' | 'ready' = 'none', wayArrived = false, wayTicket = 0, wayAlone = 0;
  let roomsQueue: PackedPiece[] = [], roomsWorker: Worker | null = null, roomsState: 'none' | 'loading' | 'ready' = 'none', roomsArrived = false, roomsTicket = 0, roomsAlone = 0;
  let shown: THREE.Group[] = [], place: Node | null = null, enclosed = false, uploadWait = 0, surfWait = 0;

  const install = (p: PackedPiece): Piece => {
    const program = (speck.material.customProgramCacheKey as () => string)(), g = new THREE.Group(), rig = createRig(`shelterRefuge_${p.id}`, p.lamps, { ...more, env, envGain: p.mood?.env ?? 0.9, program, ambient: p.mood?.ambient ?? WARM_AMBIENT, haze: p.mood?.haze ?? HAZE, volume: p.volume ?? null });
    const mesh = (geo: PackedGeo, m: THREE.Material, n: string): void => { const o = new THREE.Mesh(unpackGeo(geo), m); o.name = n; g.add(o); };
    mesh(p.room, rig.material, `shelterRoom_${p.id}`);
    if (p.print && p.sheet) {
      const t = new THREE.Texture(p.sheet as TexImageSource as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.flipY = !(typeof ImageBitmap !== 'undefined' && p.sheet instanceof ImageBitmap); t.needsUpdate = true;
      renderer.initTexture(t); const ink = rig.print(t); ink.depthWrite = false; mesh(p.print, ink, `shelterPrint_${p.id}`);
    }
    for (const m of p.many) {
      const n = m.matrices.length / 16, o = new THREE.InstancedMesh(unpackGeo(m.geo), rig.material, n); o.instanceMatrix = new THREE.InstancedBufferAttribute(m.matrices, 16); o.instanceColor = new THREE.InstancedBufferAttribute(m.colors, 3); o.name = `shelterMany_${p.id}_${m.name}`; g.add(o);
    }
    for (const o of buildAir(p.id, p.lamps, p.lamps.length ? Math.min(...p.lamps.map((l) => l.a[1])) - 2.2 : F)) g.add(o);
    g.name = `shelterPiece_${p.id}`; g.traverse((o) => { o.userData.noShadow = true; o.userData.noCapture = true; o.matrixAutoUpdate = false; });
    group.add(g);
    return { group: g, rig, data: p };
  };
  const disposePiece = (p: Piece): void => {
    p.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh && !(o as THREE.Points).isPoints) return; m.geometry.dispose(); const mat = m.material as THREE.MeshStandardMaterial; if (mat.isMeshStandardMaterial) { if (mat.map) { (mat.map.image as Partial<ImageBitmap>).close?.(); mat.map.dispose(); } mat.dispose(); } (m as THREE.InstancedMesh).isInstancedMesh && (m as THREE.InstancedMesh).dispose(); });
    p.rig.dispose(); p.group.removeFromParent();
  };
  const clearShown = (): void => { for (const g of shown) g.traverse((o) => { o.frustumCulled = true; }); shown = []; };
  const dropRooms = (): void => {
    tower.drop(); wings.drop(); roomsTicket++; roomsWorker?.terminate(); roomsWorker = null; roomsQueue = []; roomsState = 'none'; roomsArrived = false; roomsAlone = 0; clearShown(); shelter.built = false; cots = null; rotor = null;
    for (const [id, p] of [...pieces]) if (!id.startsWith('way')) { disposePiece(p); pieces.delete(id); }
    open();
  };
  const dropAll = (): void => {
    dropRooms(); citadel?.drop(); wayTicket++; wayWorker?.terminate(); wayWorker = null; wayQueue = []; wayState = 'none'; wayArrived = false; wayAlone = 0; shelter.wayBuilt = false;
    for (const p of pieces.values()) disposePiece(p);
    pieces.clear();
  };
  const hereWay = async (mine: number, pause: boolean): Promise<void> => { // no worker: build only the Deep Way pieces
    const [{ WAY_IDS: ids, buildWay }, { light, packPiece }] = await Promise.all([import('./rooms/deepWay'), import('./rooms/pack')]);
    const bake = VILLAGE ? 4400 : 0;
    for (const id of ids) { if (mine !== wayTicket) return; const w = buildWay(Number(id.slice(3))); w.finish(); wayQueue.push(light(packPiece(w, bake))); if (pause) await new Promise((go) => setTimeout(go, 30)); }
    wayArrived = true;
  };
  const hereRooms = async (mine: number, pause: boolean): Promise<void> => { // no worker: build only the non-way rooms
    const r = await builders();
    for (const id of r.PIECE_IDS.filter((n) => !n.startsWith('way'))) { if (mine !== roomsTicket) return; roomsQueue.push(r.light(r.packPiece(r.buildPiece(id)))); if (pause) await new Promise((go) => setTimeout(go, 30)); }
    roomsArrived = true;
  };
  const loadWay = async (now = false): Promise<void> => {
    wayState = 'loading'; const mine = ++wayTicket;
    if (now) return hereWay(mine, false);
    try {
      const w = (wayWorker = new Worker(new URL('./rooms/wayWorker.ts', import.meta.url), { type: 'module', name: VILLAGE ? 'shelterWay' : 'shelterClassic' }));
      w.onmessage = (e: MessageEvent<PackedPiece | 'done'>) => { if (mine !== wayTicket) return; if (e.data === 'done') { wayArrived = true; w.terminate(); wayWorker = null; } else wayQueue.push(e.data); };
      w.onerror = (e) => { console.warn('shelter: way worker failed, building on the main thread', e.message); w.terminate(); wayWorker = null; wayQueue = []; if (mine === wayTicket) void hereWay(mine, true); };
    } catch { void hereWay(mine, true); }
  };
  const loadRooms = async (now = false): Promise<void> => {
    roomsState = 'loading'; const mine = ++roomsTicket;
    if (now) return hereRooms(mine, false);
    try {
      const w = (roomsWorker = VILLAGE ? new Worker(new URL('./lodge/worker.ts', import.meta.url), { type: 'module' }) : new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'shelterClassic' }));
      w.onmessage = (e: MessageEvent<PackedPiece | 'done'>) => { if (mine !== roomsTicket) return; if (e.data === 'done') { roomsArrived = true; w.terminate(); roomsWorker = null; } else roomsQueue.push(e.data); };
      w.onerror = (e) => { console.warn('shelter: worker failed, building on the main thread', e.message); w.terminate(); roomsWorker = null; roomsQueue = []; if (mine === roomsTicket) void hereRooms(mine, true); };
      w.postMessage({ skipWay: true });
    } catch { void hereRooms(mine, true); }
  };

  // ---- what moves
  let cots: { bed: THREE.InstancedMesh; stay: THREE.InstancedMesh } | null = null, rotor: THREE.Group | null = null, spin = 0, lastCots = -1, lastAmber = -1, lastSky = -1;
  const places = Array.from({ length: COTS.n * COTS.tiers.length }, (_, i) => ({ x: COTS.x0 + (i >> 1) * COTS.pitch, y: F + COTS.tiers[i % 2]!, order: i / (COTS.n * 2) }));
  const finishWay = (): void => {
    wayState = 'ready'; lastAmber = lastSky = -1; open();
  };
  const finishRooms = (): void => {
    const rig = pieces.get('spine')!.rig, take = (id: string): THREE.BufferGeometry => { const p = pieces.get(id)!; p.group.removeFromParent(); return (p.group.children[0] as THREE.Mesh).geometry; };
    const bed = new THREE.InstancedMesh(take('cot'), rig.material, places.length), stay = new THREE.InstancedMesh(take('stay'), rig.material, places.length * 2);
    for (const [m, n] of [[bed, 'shelterCots'], [stay, 'shelterCotStays']] as const) { m.name = n; m.frustumCulled = false; m.userData.noShadow = m.userData.noCapture = true; for (let i = 0; i < m.count; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); pieces.get('spine')!.group.add(m); }
    cots = { bed, stay }; lastCots = lastAmber = lastSky = -1;
    rotor = pieces.get('rotor')!.group; rotor.matrixAutoUpdate = true; (rotor.children[0] as THREE.Mesh).material = pieces.get('plant')!.rig.material;
    rotor.position.set((FAN.x0 + FAN.x1) / 2, F + 1.32, FAN.z1 - 0.32); rotor.rotation.set(0, -Math.PI / 2, 0, 'YXZ'); pieces.get('plant')!.group.add(rotor);
    roomsState = 'ready'; open();
  };
  /** The Deep Way opens as soon as its own pieces (and Restored `deepStart`) stand; the garden door opens once the tunnel head (Restored) or all rooms (Classic) stand. */
  const open = (): void => {
    const deepReady = !citadel || citadelState.built.deepStart;
    shelter.wayBuilt = WAY_IDS.every((id) => pieces.has(id)) && deepReady;
    shelter.built = citadel ? citadelState.built.tunnel : roomsState === 'ready';
  };
  const tone: [number, number, number] = [1, 1, 1], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), unit = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vd = new THREE.Vector3();
  const pose = (): void => {
    const { cots01, amber01 } = shelter.state;
    if (cots && cots01 !== lastCots) {
      lastCots = cots01;
      places.forEach((p, i) => {
        const t = Math.min(1, Math.max(0, (cots01 - p.order * 0.45) / 0.55)), up01 = 1 - t * t * (3 - 2 * t), ang = (Math.PI / 2 - 0.02) * up01, w = COTS.width - 0.04;
        cots!.bed.setMatrixAt(i, m4.compose(va.set(p.x, p.y, COTS.z + 0.05), q.setFromEuler(e.set(-ang, 0, 0, 'YXZ')), unit));
        for (const [j, sx] of [[0, -1], [1, 1]] as const) { va.set(p.x + sx * (COTS.length / 2 - 0.05), p.y + 0.74, COTS.z + 0.05); vd.set(va.x, p.y + Math.sin(ang) * w, COTS.z + 0.05 + Math.cos(ang) * w).sub(va); const len = Math.max(0.02, vd.length()); cots!.stay.setMatrixAt(i * 2 + j, m4.compose(va, q.setFromUnitVectors(up, vd.normalize()), unit).scale(new THREE.Vector3(1, len, 1))); }
      });
      cots.bed.instanceMatrix.needsUpdate = cots.stay.instanceMatrix.needsUpdate = true;
    }
    const day = VILLAGE ? skyWeights().golden * 2 + skyWeights().night : 0;
    if (VILLAGE && (day !== lastSky || amber01 !== lastAmber)) { // the windows' daylight
      lastSky = day; const k = skyLight(tone);
      for (const { rig, data } of pieces.values()) data.lamps.forEach((l, i) => { if (l.sky) rig.set(i, k, tone); });
    }
    if (amber01 !== lastAmber) { // the station's grade already turns everything amber: the refuge's own lamps go up and a little whiter
      lastAmber = amber01;
      for (const { rig, data } of pieces.values()) { const a = data.mood?.ambient ?? WARM_AMBIENT; data.lamps.forEach((l, i) => !l.sky && rig.set(i, 1 + 0.15 * amber01, [l.color[0], l.color[1] + (0.86 - l.color[1]) * 0.6 * amber01, l.color[2] + (0.68 - l.color[2]) * 0.6 * amber01])); rig.ambient(a[0], a[1] + 0.07 * amber01, a[2] + 0.08 * amber01); }
    }
    if (rotor) rotor.rotation.x = spin;
  };

  // ---- what can be seen
  const vp = new THREE.Matrix4(), v = new THREE.Vector4(), seen = new Set<Node>();
  type R4 = readonly [number, number, number, number];
  /** Screen rectangle of a doorway inside `r`; null when out of view. */
  const clip = (b: THREE.Box3, r: R4, eye: THREE.Vector3): R4 | null => {
    if (b.distanceToPoint(eye) < 0.4) return r;
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9, behind = 0;
    for (let i = 0; i < 8; i++) { v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z, 1).applyMatrix4(vp); if (v.w < 0.05) { behind++; continue; } const x = v.x / v.w, y = v.y / v.w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (behind === 8) return null;
    if (behind) return r;
    const o = [Math.max(r[0], x0), Math.min(r[1], x1), Math.max(r[2], y0), Math.min(r[3], y1)] as const;
    return o[0] < o[1] && o[2] < o[3] ? o : null;
  };
  const look = (n: Node, r: R4, eye: THREE.Vector3, depth: number, from: Portal | null): void => {
    seen.add(n);
    if (depth === 0 || n === 'garden') return;
    for (const p of portals) { if (p === from || (p.a !== n && p.b !== n) || !p.open()) continue; const c = clip(p.box, r, eye); if (c) look(p.a === n ? p.b : p.a, c, eye, depth - 1, p); }
  };
  const ALL: R4 = [-1.02, 1.02, -1.02, 1.02];
  const visibility = (camera: THREE.PerspectiveCamera): void => {
    const eye = camera.position; place = eyeAt = placeOf(eye); eyeX = eye.x; eyeY = eye.y; eyeZ = eye.z; seen.clear();
    camera.updateMatrixWorld(); vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (place) look(place, ALL, eye, 6, null);
    else if (shelter.door01 > 0 && eye.z > 53.8 && eye.z < 96 && Math.abs(eye.y - F) < 12) { const p = portals[portals.length - 1]!, c = clip(p.box, ALL, eye); if (c) look('airlock', c, eye, 5, p); }
    const stair = eye.z > 131 && eye.y < -30 && eye.y > -42 && Math.abs(eye.x) < 12; // on the landing above the gallery
    if (VILLAGE && stair) seen.add('deepStart');
    enclosed = place !== null && !seen.has('garden');
    for (const [id, p] of pieces) {
      const isWay = id.startsWith('way');
      p.group.visible = shown.includes(p.group) || (isWay ? shelter.wayBuilt && (place === 'way' || (VILLAGE && (place === 'deepStart' || place === 'deepEnd') && seen.has('way')) || (id === 'way0' && stair) || ((id === 'way6' || id === 'way5') && seen.has('way'))) : roomsState === 'ready' && seen.has(id as Node));
    }
  };
  const inView = (r: WingRoom | ZoneId | Neighbour): boolean => seen.has(r);
  /** Tight bunker approach: Ghost Station, its old service tunnel, gallery, or inside the refuge / Deep Way. */
  const nearRooms = (p: THREE.Vector3): boolean => shelter.state.phase !== 'idle' || shelter.door01 > 0 || placeOf(p) !== null
    || (p.z > 128.5 && p.z < 170 && p.y < -6 && p.y > -60 && p.x > -10 && p.x < 14)
    || (p.z > 94 && p.z < 155 && p.y > -14 && p.y < -4 && p.x > 2 && p.x < 17);
  /** Deep Way preloads silently anywhere underground in Meridian Deep; hysteresis keeps it cached until back on the surface Grand Hall. */
  const nearWay = (p: THREE.Vector3): boolean => p.y < -2 || nearRooms(p);
  const keepWay = (p: THREE.Vector3): boolean => p.y < -1.5 || nearRooms(p);

  shelter.built = false;
  shelter.wayBuilt = false;
  return {
    group, warm,
    get enclosed() { return enclosed; },
    get place() { return place; },
    update(dt, camera, viewHeight) {
      const p = camera.position, wantRooms = nearRooms(p), wantWay = nearWay(p);
      if (wantWay) { wayAlone = 0; if (wayState === 'none') void loadWay(); }
      else if (keepWay(p)) wayAlone = 0;
      else if (wayState !== 'none' && (wayAlone += dt) > KEEP) dropAll();
      if (wantRooms) { roomsAlone = 0; if (roomsState === 'none') void loadRooms(); }
      else if (roomsState !== 'none' && (roomsAlone += dt) > KEEP) dropRooms();

      if (shown.length) clearShown();
      // Strictly at most 1 piece upload every 2 frames across refuge + citadel so background streaming never causes frame-time spikes.
      const canUpload = uploadWait === 0;
      let didUpload = false;
      if (uploadWait > 0) uploadWait--;
      else {
        const next = wayQueue.shift() ?? roomsQueue.shift();
        if (next) {
          const made = install(next); pieces.set(next.id, made); shown.push(made.group);
          made.group.updateMatrixWorld(true); made.group.traverse((o) => { o.frustumCulled = false; }); // drawn once, unseen behind rock: its buffers are up before anyone looks
          didUpload = true; uploadWait = 1;
          if (next.id.startsWith('way')) open();
        }
      }
      if (!didUpload && wayState === 'loading' && wayArrived && !wayQueue.length) finishWay();
      if (!didUpload && roomsState === 'loading' && roomsArrived && !roomsQueue.length) finishRooms();

      if (VILLAGE) daylight.update(dt, shelter.state.amber01);
      if (pieces.size) { if (VILLAGE) updateSky(dt); visibility(camera); updateAir(dt, viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))); spin = (spin + dt * (2.2 + 7 * shelter.state.lockers01)) % (Math.PI * 2); pose(); }
      else { place = placeOf(p); enclosed = false; }
      tower.update(dt, camera, roomsState === 'ready' && place !== null, seen.has('tower')); wings.update(dt, camera, roomsState === 'ready' && place !== null, inView);
      if (citadel) {
        const was = shelter.wayBuilt;
        if (citadel.update(dt, camera, wayState !== 'none', inView, canUpload && !didUpload, roomsState !== 'none')) { didUpload = true; uploadWait = 1; }
        open();
        if (pieces.size && shelter.wayBuilt !== was) visibility(camera);
      }
      // Warm PBR layers gently once every 2 frames on the way down (never on the same frame as a refuge or citadel piece upload).
      if (surfWait > 0) surfWait--;
      else if (!didUpload && p.y < -2) { drawSurfaces(renderer, 1); surfWait = 1; }
    },
    async prepare(camera) {
      if (camera.position.y < -12) drawSurfaces(renderer);
      if (!nearRooms(camera.position)) return;
      await Promise.all([wayState === 'none' ? loadWay(true) : null, roomsState === 'none' ? loadRooms(true) : null]);
      for (let p = wayQueue.shift() ?? roomsQueue.shift(); p; p = wayQueue.shift() ?? roomsQueue.shift()) pieces.set(p.id, install(p));
      group.updateMatrixWorld(true);
      if (wayState === 'loading') finishWay();
      if (roomsState === 'loading') finishRooms();
      if (VILLAGE) { daylight.update(0, shelter.state.amber01); updateSky(0); }
      visibility(camera);
      await tower.prepare(camera, seen.has('tower')); await wings.prepare(camera, inView); const was = shelter.wayBuilt; await citadel?.prepare(camera, inView); open(); if (citadel && shelter.wayBuilt !== was) visibility(camera);
    },
    snapshot: () => ({ built: roomsState === 'ready', place, drawn: [...pieces].filter(([, p]) => p.group.visible).map(([id]) => id), tower: tower.snapshot(), wings: wings.snapshot(), citadel: citadel?.snapshot() ?? null }),
  };
}
