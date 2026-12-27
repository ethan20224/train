import { greatLock } from '../greatLock/state';
import * as THREE from 'three';
import { Bag, S, block } from '../bag';
import { shelter } from '../control';
import { createRig, type Rig } from '../light';
import { LODGE, skyLight, updateSky } from '../lodge/patterns';
import { VILLAGE } from '../plan';
import type { PackedGeo, PackedPiece } from '../rooms';
import { buildFilm, type Film } from './film';
import { PARTS, WING_PIECES, pieceRoom } from './pieceList';
import { DX, SEAT } from './vaultShape';
import { GAPS, SD, VD, WING_IDS, WING_ROOMS, WR, gapWing, wingPlace, wingState, type WingId, type WingRoom } from './plan';
import { vaultPart, wingDoors } from './state';

/**
 * The four wings at runtime. Each exists only while somebody is near it: a worker builds it, one piece a frame is put up behind rock, and it goes
 * again some time after they have left. A shutter stands in its doorway till it is there. No three.js lights: lamps are the shared rig's.
 */
export interface Wings {
  group: THREE.Group;
  /** Hidden stand-ins for the loading-time shader warm-up. */
  warm: THREE.Object3D[];
  /** `stands`: the refuge is there and somebody is in it. `seen`: rooms in view this frame. */
  update(dt: number, camera: THREE.PerspectiveCamera, stands: boolean, seen: (r: WingRoom) => boolean): void;
  prepare(camera: THREE.PerspectiveCamera, seen: (r: WingRoom) => boolean): Promise<void>;
  drop(): void;
  snapshot(): { built: WingId[]; drawn: string[]; vault01: number; siding01: number; train01: number };
}
interface Piece { group: THREE.Group; rig: Rig; data: PackedPiece; lit: THREE.MeshBasicMaterial | null }
interface Wing { id: WingId; state: 'none' | 'loading' | 'ready'; arrived: boolean; ticket: number; alone: number; worker: Worker | null; queue: PackedPiece[]; pieces: Map<string, Piece>; shut: THREE.Mesh | null }
/** Distance to a wing's rooms at which it is built (m), and how long it is kept after somebody has left (s). */
const NEAR: Readonly<Record<WingId, number>> = { vault: 36, cinema: 17, library: 17, armoury: 17, siding: 26 }, KEEP = 25;
const V = WR.vault, F = WR.foyer, P = WR.passage, PZ = (P.z0 + P.z1) / 2, box3 = Object.fromEntries(WING_IDS.map((w) => { const b = new THREE.Box3(); for (const r of WING_ROOMS[w]) { const q = WR[r]; b.expandByPoint(new THREE.Vector3(q.x0, q.y, q.z0)); b.expandByPoint(new THREE.Vector3(q.x1, q.y + q.h, q.z1)); } return [w, b]; })) as Record<WingId, THREE.Box3>;

export function createWings(renderer: THREE.WebGLRenderer, env: THREE.Texture): Wings {
  const group = new THREE.Group(); group.name = 'shelterWings';
  const more = VILLAGE ? { more: LODGE } : {}, film: Film = buildFilm();
  const litMaterial = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ name: 'wingsLit', vertexColors: true, side: THREE.DoubleSide, fog: false });
  const tri = (): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['aSurf', 4]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(new Array(3 * s).fill(0), s)); return g; };
  const quiet = (o: THREE.Object3D): void => { o.traverse((c) => { c.userData.noShadow = c.userData.noCapture = true; }); };
  const warm: THREE.Object3D[] = [new THREE.Mesh(tri(), litMaterial()), ...film.warm()]; for (const o of warm) { quiet(o); o.userData.warmupVisible = true; }

  const wings: Wing[] = WING_IDS.map((id) => ({ id, state: 'none', arrived: false, ticket: 0, alone: 0, worker: null, queue: [], pieces: new Map(), shut: null }));
  for (const w of WING_IDS) wingState.built[w] = false;
  const plain = createRig('wingsShutter', [], { ...more, env, ambient: [1.1, 0.8, 0.5] });
  for (const w of wings) { // a steel shutter in the wing's doorway
    const g = GAPS.find((q) => gapWing(q) === w.id && (q.a === 'east' || q.b === 'east')), m = g ? (g.p0 + g.p1) / 2 : 0;
    const geo = g ? (g.axis === 'x' ? block(m - 0.03, g.y, g.at - g.w / 2, m + 0.03, g.y + g.h, g.at + g.w / 2) : block(g.at - g.w / 2, g.y, m - 0.03, g.at + g.w / 2, g.y + g.h, m + 0.03)) : block(P.x1 + 0.1, P.y, P.z0, P.x1 + 0.16, P.y + P.h, P.z1);
    w.shut = new THREE.Mesh(new Bag().add(geo, S.greyPaint).geometry(), plain.material); w.shut.name = `wingShutter_${w.id}`; quiet(w.shut); group.add(w.shut);
  }
  let unpack: ((p: PackedGeo) => THREE.BufferGeometry) | null = null, shown: THREE.Object3D | null = null, drawn: string[] = [], wheel: THREE.Object3D | null = null, clock = 0;

  const ink = (p: PackedPiece, rig: Rig): THREE.MeshStandardMaterial => { const t = new THREE.Texture(p.sheet as TexImageSource as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.flipY = !(typeof ImageBitmap !== 'undefined' && p.sheet instanceof ImageBitmap); t.needsUpdate = true; renderer.initTexture(t); const m = rig.print(t); m.depthWrite = false; return m; };
  const install = (w: Wing, p: PackedPiece): THREE.Group => {
    const host = PARTS[p.id]?.host, own = host ? w.pieces.get(host)! : null, g = new THREE.Group(); g.name = `wing_${p.id}`;
    const rig = own?.rig ?? createRig(`wing_${p.id}`, p.lamps, { ...more, env, envGain: p.mood?.env ?? 0.9, ambient: p.mood?.ambient ?? [1.85, 1.28, 0.78], haze: p.mood?.haze ?? [0.034, 0.022, 0.012, 0.011], volume: p.volume ?? null, ...(p.id === 'library.hall' ? {} : { day: STEADY }) });
    const lit = p.many.some((m) => m.name.startsWith('lit')) ? litMaterial() : null;
    if (p.room.index.length) g.add(new THREE.Mesh(unpack!(p.room), rig.material)); if (p.print && p.sheet) g.add(new THREE.Mesh(unpack!(p.print), ink(p, rig)));
    for (const m of p.many) { const n = m.matrices.length / 16, o = new THREE.InstancedMesh(unpack!(m.geo), lit && m.name.startsWith('lit') ? lit : rig.material, n); o.instanceMatrix = new THREE.InstancedBufferAttribute(m.matrices, 16); o.instanceColor = new THREE.InstancedBufferAttribute(m.colors, 3); o.name = m.name; o.computeBoundingSphere(); g.add(o); }
    if (p.id === 'cinema.hall') g.add(...film.objects);
    if (p.id === 'siding.train') g.add(...film.beams);
    quiet(g); if (!PARTS[p.id]) g.traverse((o) => { o.matrixAutoUpdate = false; }); (own && !PARTS[p.id]!.loose ? own.group : group).add(g); w.pieces.set(p.id, { group: g, rig, data: p, lit }); if (p.id === 'vault.wheel') wheel = g;
    return g;
  };
  const clear = (w: Wing): void => {
    w.ticket++; w.worker?.terminate(); w.worker = null; w.queue = []; w.arrived = false; w.state = 'none'; wingState.built[w.id] = false; w.shut!.visible = true;
    for (const p of w.pieces.values()) { for (const o of [...film.objects, ...film.beams]) if (o.parent === p.group) o.removeFromParent(); p.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const mat = m.material as THREE.MeshStandardMaterial; if (mat.map) { (mat.map.image as Partial<ImageBitmap>).close?.(); mat.map.dispose(); } mat.dispose(); if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); }); p.rig.dispose(); p.group.removeFromParent(); }
    w.pieces.clear(); if (w.id === 'vault') wheel = null;
  };
  const here = async (w: Wing, mine: number, pause: boolean): Promise<void> => { const b = await import('./build'), { light } = await import('../rooms'); for (const id of WING_PIECES[w.id]) { if (mine !== w.ticket) return; w.queue.push(light(b.buildWingPiece(id))); if (pause) await new Promise((go) => setTimeout(go, 30)); } w.arrived = true; };
  const load = async (w: Wing, now = false): Promise<void> => {
    w.state = 'loading'; const mine = ++w.ticket; unpack ??= (await import('../rooms')).unpackGeo; if (mine !== w.ticket) return; if (now) return here(w, mine, false);
    try {
      const k = (w.worker = VILLAGE ? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) : new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'shelterClassic' }));
      k.onmessage = (e: MessageEvent<PackedPiece | 'done'>) => { if (mine !== w.ticket) return; if (e.data === 'done') { w.arrived = true; k.terminate(); w.worker = null; } else w.queue.push(e.data); };
      k.onerror = (e) => { console.warn(`wings: worker failed for the ${w.id}, building on the main thread`, e.message); k.terminate(); w.worker = null; w.queue = []; if (mine === w.ticket) void here(w, mine, true); };
      k.postMessage(w.id);
    } catch { void here(w, mine, true); }
  };
  const finish = (w: Wing): void => { w.state = 'ready'; wingState.built[w.id] = true; w.shut!.visible = false; };

  // ---- what moves ---------------------------------------------------------------------------------------------------------------------------
  const pose = (dt: number): void => {
    clock += dt; const at = (id: string): THREE.Group | undefined => wings.find((w) => id.startsWith(w.id))?.pieces.get(id)?.group;
    const leaf = at('vault.leaf'); if (leaf) {
      const t = wingDoors.vault01; leaf.position.set(VD.hinge[0], F.y + VD.y, VD.hinge[1]); leaf.rotation.y = Math.PI / 2 + VD.swing * vaultPart('leaf', t);
      if (wheel) { if (wheel.parent !== leaf) leaf.add(wheel); wheel.position.set(DX, 0, SEAT - 0.47); wheel.rotation.set(0, Math.PI, 0); wheel.rotateZ(vaultPart('wheel', t) * Math.PI * 3.5); }
      const b = at('vault.bolts'); if (b) { if (b.parent !== leaf) leaf.add(b); const k = 1 - 0.15 * vaultPart('bolts', t); b.position.set(DX, 0, SEAT + 0.28); b.scale.set(k, k, 1); }
      const r = at('vault.ramp'); if (r) { r.position.set(VD.sillX, V.y, VD.z); const q = vaultPart('ramp', t); r.rotation.z = -Math.PI / 2 + q * (Math.PI / 2 + Math.atan2(0.5, VD.ramp)); }
    }
    const s = wingDoors.siding01, e = s * s * (3 - 2 * s) * 1.36; for (const [id, g] of [['siding.leafA', -1], ['siding.leafB', 1]] as const) { const o = at(id); if (o) o.position.set(SD.doorX, P.y, PZ + g * e); }
    // the picture flickers on the seats; the train wakes: strip lights stutter on, the lamps run up
    const c = wings[1]!.pieces.get('cinema.hall'); if (c) { const f = film.flicker(clock); c.data.lamps.forEach((l, i) => { if (l.sky) c.rig.set(i, f); }); }
    const lib = VILLAGE ? wings[2]!.pieces.get('library.hall') : undefined; if (lib) { const k = skyLight(tone); lib.lit?.color.setRGB(tone[0] * k * 1.5 + 0.02, tone[1] * k * 1.5 + 0.02, tone[2] * k * 1.5 + 0.03); lib.data.lamps.forEach((l, i) => { if (l.sky) lib.rig.set(i, k, [tone[0] * 0.6 + 0.4, tone[1] * 0.6 + 0.36, tone[2] * 0.6 + 0.3]); }); } // the laylight
    const t = wingDoors.train01, train = wings[4]!.pieces.get('siding.train'), stand = wings[4]!.pieces.get('siding.hall');
    if (train) { const stutter = t >= 1 || t <= 0 ? t : t * (0.35 + 0.65 * (Math.sin(clock * 47) * Math.sin(clock * 31 + 1) > -0.2 ? 1 : 0)); train.lit?.color.setScalar(0.015 + 0.985 * stutter); film.wake(stutter); for (const p of [train, stand]) p?.data.lamps.forEach((l, i) => p.rig.set(i, l.sky ? stutter : 1 + 0.5 * t)); }
  };
  const visibility = (seen: (r: WingRoom) => boolean): void => {
    drawn = []; for (const w of wings) for (const [id, p] of w.pieces) { if (PARTS[id] && !PARTS[id]!.loose) continue; const on = p.group === shown || (w.state === 'ready' && pieceRoom(id).some(seen)); p.group.visible = on; if (on && p.group !== shown) drawn.push(id); }
    for (const w of wings) w.shut!.visible = w.state !== 'ready' && (w.id === 'siding' ? seen('passage') : seen('east'));
  };

  return {
    group, warm,
    update(dt, camera, stands, seen) {
      const eye = camera.position, inside = wingPlace(eye); let busy = false;
      for (const w of wings) {
        const near = stands && ((inside !== null && WING_ROOMS[w.id].includes(inside)) || box3[w.id].distanceToPoint(eye) < NEAR[w.id] || (VILLAGE && greatLock.stage !== null && (w.id === 'armoury' || w.id === 'library'))); // whoever is in the Great Lock comes out beside them: ready before the wash, so nothing stutters in it
        if (near) { w.alone = 0; if (w.state === 'none') void load(w); } else if (w.state !== 'none' && (w.alone += dt) > KEEP) { clear(w); if (w.id === 'vault') { wingDoors.vaultWanted = false; wingDoors.vault01 = 0; } }
      }
      if (shown) { shown.traverse((o) => { o.frustumCulled = true; }); shown = null; }
      for (const w of wings) { if (busy) break; const p = w.queue.shift(); if (p) { busy = true; const o = install(w, p); o.updateMatrixWorld(true); if (!PARTS[p.id]) { shown = o; o.traverse((c) => { c.frustumCulled = false; }); } } else if (w.state === 'loading' && w.arrived) finish(w); }
      if (!wings.some((w) => w.pieces.size) && !stands) { for (const w of wings) w.shut!.visible = false; return; }
      if (!VILLAGE) updateSky(0); film.update(clock, renderer.getDrawingBufferSize(size).y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))); pose(dt); visibility(seen);
    },
    async prepare(camera, seen) {
      for (const w of wings) if (box3[w.id].distanceToPoint(camera.position) < NEAR[w.id] && w.state === 'none') { await load(w, true); for (let p = w.queue.shift(); p; p = w.queue.shift()) install(w, p); finish(w); }
      wingDoors.train01 = shelter.engaged ? 1 : 0; pose(0); group.updateMatrixWorld(true); visibility(seen);
    },
    drop() { for (const w of wings) if (w.state !== 'none') clear(w); wingDoors.reset(); },
    snapshot: () => ({ built: wings.filter((w) => w.state === 'ready').map((w) => w.id), drawn: [...drawn], vault01: wingDoors.vault01, siding01: wingDoors.siding01, train01: wingDoors.train01 }),
  };
}
/** The picture's flicker and the train's waking are not the day's business. */
const STEADY = { value: new THREE.Vector3(1, 1, 1) };
const size = new THREE.Vector2(), tone: [number, number, number] = [1, 1, 1];
