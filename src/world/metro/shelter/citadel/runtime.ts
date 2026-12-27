import { greatLock } from '../greatLock/state';
import * as THREE from 'three';
import { deepEnd, deepStart } from '../deepSec';
import * as lock from '../greatLock';
import { Bag, S, block } from '../bag';
import { shelter } from '../control';
import { daylight } from '../daylight/state';
import * as life from '../lifePlant';
import { createRig, roomEnvironment, type Rig } from '../light';
import { updateSky } from '../lodge/patterns';
import type { PackedPiece } from '../rooms/pack';
import * as store from '../store';
import * as cave from '../undercroft';
import { unpackGeo } from '../unpack';
import { CITADEL_MORE } from './patterns';
import { stageView } from './stage';
import { KEEP, NEAR, OPENINGS, ZONE_BOX, ZONE_IDS, citadelPlace, citadelState, type Neighbour, type ZoneId } from './plan';
import type { CitadelPieceMsg } from './worker';
import { BUILDERS, type LivePiece, type ZoneLive, type ZoneModule } from './zones';

/**
 * The citadel at runtime, as the wings (wings/index.ts): each space stands only while somebody is near it. A worker builds it, one piece a frame is put
 * up behind rock, and it goes again some time after they have left; a shutter stands in its doorways till it is there. Restored only.
 */
export interface CitadelView {
  group: THREE.Group;
  warm: THREE.Object3D[];
  /** `stands`: Deep Way preload is active (allows `deepStart`). `seen`: what is in view this frame. `allowUpload`: shared upload budget. `inBunker`: player is approaching/inside the bunker (allows all other zones). Returns true if a piece was uploaded this frame. */
  update(dt: number, camera: THREE.PerspectiveCamera, stands: boolean, seen: (n: ZoneId | Neighbour) => boolean, allowUpload?: boolean, inBunker?: boolean): boolean;
  prepare(camera: THREE.PerspectiveCamera, seen: (n: ZoneId | Neighbour) => boolean): Promise<void>;
  drop(): void;
  snapshot(): { built: ZoneId[]; drawn: ZoneId[]; day: string; lock: { stage: number | null; verdict: string; cycles: number; check: boolean; frost: Record<string, number>; doors: Record<string, string> } };
}
const MODULES: Readonly<Record<ZoneId, ZoneModule>> = { deepStart, deepEnd, tunnel: lock.tunnel, lock: lock.hall, life, cave, store };
interface PieceMeta { host?: string; from?: readonly (ZoneId | Neighbour)[] }
interface Zone { id: ZoneId; state: 'none' | 'loading' | 'ready'; arrived: boolean; ticket: number; alone: number; worker: Worker | null; queue: PackedPiece[]; pieces: Map<string, LivePiece>; group: THREE.Group; live: ZoneLive | null }

export function createCitadel(renderer: THREE.WebGLRenderer): CitadelView {
  const group = new THREE.Group(); group.name = 'shelterCitadel'; const env = roomEnvironment(renderer, 'lock');
  const speck = createRig('citadelWarm', [], { more: CITADEL_MORE, env, ambient: [0, 0, 0] });
  const tri = (): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['aSurf', 4]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(new Array(3 * s).fill(0), s)); return g; };
  const quiet = (o: THREE.Object3D): void => { o.traverse((c) => { c.userData.noShadow = c.userData.noCapture = true; }); };
  const dot = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); dot.colorSpace = THREE.SRGBColorSpace; dot.needsUpdate = true; const one = new THREE.InstancedMesh(tri(), speck.material, 1); one.setColorAt(0, new THREE.Color(1, 1, 1));
  const warm: THREE.Object3D[] = [new THREE.Mesh(tri(), speck.material), new THREE.Mesh(tri(), speck.print(dot)), one, ...Object.values(MODULES).flatMap((m) => m.warm())]; for (const o of warm) { quiet(o); o.userData.warmupVisible = true; }
  // the shared material is dear and these spaces stand behind one another: depth goes down first, and every pixel is lit once (as in the dorm tower)
  const blind = new THREE.MeshBasicMaterial({ name: 'citadelDepth', colorWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 1 }); { const o = new THREE.Mesh(tri(), blind); quiet(o); o.userData.warmupVisible = true; warm.push(o); }
  const program = (speck.material.customProgramCacheKey as () => string)();
  const zones: Zone[] = ZONE_IDS.map((id) => { const g = new THREE.Group(); g.name = `citadel_${id}`; g.visible = false; group.add(g); citadelState.built[id] = false; return { id, state: 'none', arrived: false, ticket: 0, alone: 0, worker: null, queue: [], pieces: new Map(), group: g, live: null }; });
  // steel shutters across the openings of what is not there yet
  const plain = createRig('citadelShutter', [], { more: CITADEL_MORE, env, program, ambient: [1.1, 0.85, 0.6] }), shutters = OPENINGS.flatMap((o) => { if (!o.shut) return []; const [z, axis, at] = o.shut, b = o.box, t = 0.03, g = axis === 'x' ? block(at - t, b.y0, b.z0 - 0.02, at + t, b.y1, b.z1 + 0.02) : axis === 'z' ? block(b.x0 - 0.02, b.y0, at - t, b.x1 + 0.02, b.y1, at + t) : block(b.x0, at - t, b.z0, b.x1, at + t, b.z1); const m = new THREE.Mesh(new Bag().add(g, S.greyPaint).geometry(), plain.material); m.name = `citadelShutter_${o.a}_${o.b}`; quiet(m); m.visible = false; group.add(m); return [{ m, z, o }]; });
  const boxes = Object.fromEntries(ZONE_IDS.map((id) => { const b = ZONE_BOX[id]; return [id, new THREE.Box3(new THREE.Vector3(b.x0, b.y0, b.z0), new THREE.Vector3(b.x1, b.y1, b.z1))]; })) as Record<ZoneId, THREE.Box3>;
  let shown: { o: THREE.Object3D; z: Zone } | null = null;

  const put = (z: Zone, p: PackedPiece, host?: string): THREE.Group => {
    const own = host ? z.pieces.get(host)! : null, g = new THREE.Group(); g.name = `citadel_${p.id}`;
    const rig: Rig = own?.rig ?? createRig(`citadel_${p.id}`, p.lamps, { more: CITADEL_MORE, env, program, envGain: p.mood?.env ?? 0.9, ambient: p.mood?.ambient ?? [1.85, 1.28, 0.78], haze: p.mood?.haze ?? [0.034, 0.022, 0.012, 0.011], volume: p.volume ?? null });
    if (p.room.index.length) { const geo = unpackGeo(p.room), o = new THREE.Mesh(geo, rig.material); g.add(o); if (!host) { const d = new THREE.Mesh(geo, blind); d.renderOrder = -20; d.name = 'depth'; g.add(d); } }
    if (p.print && p.sheet) { const t = new THREE.Texture(p.sheet as TexImageSource as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.flipY = !(typeof ImageBitmap !== 'undefined' && p.sheet instanceof ImageBitmap); t.needsUpdate = true; renderer.initTexture(t); const ink = rig.print(t); ink.depthWrite = false; g.add(new THREE.Mesh(unpackGeo(p.print), ink)); }
    for (const m of p.many) { const n = m.matrices.length / 16, o = new THREE.InstancedMesh(unpackGeo(m.geo), rig.material, n); o.instanceMatrix = new THREE.InstancedBufferAttribute(m.matrices, 16); o.instanceColor = new THREE.InstancedBufferAttribute(m.colors, 3); o.name = m.name; o.computeBoundingSphere(); g.add(o); }
    quiet(g); if (!host) g.traverse((o) => { o.matrixAutoUpdate = false; }); z.group.add(g); z.pieces.set(p.id, { group: g, rig, data: p }); return g;
  };
  const clear = (z: Zone): void => {
    z.ticket++; z.worker?.terminate(); z.worker = null; z.queue = []; z.arrived = false; z.state = 'none'; citadelState.built[z.id] = false; z.live?.dispose(); z.live = null; z.group.visible = false;
    for (const p of z.pieces.values()) { p.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const mat = m.material as THREE.MeshStandardMaterial; if (mat.map) { (mat.map.image as Partial<ImageBitmap>).close?.(); mat.map.dispose(); } if (mat !== (blind as THREE.Material)) mat.dispose(); if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); }); p.rig.dispose(); p.group.removeFromParent(); } z.pieces.clear();
  };
  const meta = new Map<string, PieceMeta>();
  const here = async (z: Zone, mine: number, pause: boolean): Promise<void> => {
    const [{ PIECES }, { buildZonePiece }] = await Promise.all([BUILDERS[z.id](), import('./make')]);
    for (const [id, d] of Object.entries(PIECES)) { if (mine !== z.ticket) return; meta.set(id, { host: d.host, from: d.from }); z.queue.push(buildZonePiece(id, d)); if (pause) await new Promise((go) => setTimeout(go, 30)); }
    z.arrived = true;
  };
  const load = (z: Zone, now = false): Promise<void> | void => {
    z.state = 'loading'; const mine = ++z.ticket;
    if (now) return here(z, mine, false);
    try {
      const k = (z.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
      k.onmessage = (e: MessageEvent<CitadelPieceMsg | 'done' | number>) => {
        if (mine !== z.ticket || typeof e.data === 'number') return;
        if (e.data === 'done') { z.arrived = true; k.terminate(); z.worker = null; }
        else { meta.set(e.data.piece.id, { host: e.data.host, from: e.data.from }); z.queue.push(e.data.piece); }
      };
      k.onerror = (e) => { console.warn(`citadel: worker failed for the ${z.id}, building on the main thread`, e.message); k.terminate(); z.worker = null; z.queue = []; if (mine === z.ticket) void here(z, mine, true); };
      k.postMessage(z.id);
    } catch { void here(z, mine, true); }
  };
  const finish = (z: Zone): void => { z.live = MODULES[z.id].live({ renderer, env, group: z.group, piece: (id) => z.pieces.get(id) }); quiet(z.group); z.state = 'ready'; citadelState.built[z.id] = true; lit = NaN; };

  let lit = NaN;
  /** Lamps marked `sky` follow the day; in a drill the rest go up and a little whiter, as everywhere in the refuge. */
  const lamps = (amber: number): void => {
    const { colour: c, level } = daylight.light, key = level * 7 + c[2] * 3 + amber * 101; if (key === lit) return; lit = key;
    for (const z of zones) for (const { rig, data } of z.pieces.values()) data.lamps.forEach((l, i) => (l.sky ? rig.set(i, level, c) : rig.set(i, 1 + 0.15 * amber, [l.color[0], l.color[1] + (0.86 - l.color[1]) * 0.6 * amber, l.color[2] + (0.68 - l.color[2]) * 0.6 * amber])));
  };
  const show = (seen: (n: ZoneId | Neighbour) => boolean, dt: number, camera: THREE.PerspectiveCamera): void => {
    const amber = shelter.state.amber01; lamps(amber);
    for (const z of zones) {
      const ready = z.state === 'ready', on = ready && seen(z.id), aside = (id: string): boolean => !!meta.get(id)?.from?.some(seen); let any = on || shown?.z === z;
      for (const [id, p] of z.pieces) { p.group.visible = p.group === shown?.o || (ready && (on || aside(id))); any ||= p.group.visible; } 
      for (const c of z.group.children) if (!z.pieces.has(c.name.slice(8))) { c.visible = on || (ready && !!(c.userData.from as (ZoneId | Neighbour)[] | undefined)?.some(seen)); any ||= c.visible; } // what index.ts put there
      z.group.visible = any; if (ready) z.live!.update(dt, camera, on, amber);
    }
    for (const { m, z, o } of shutters) m.visible = !citadelState.built[z] && (seen(o.a) || seen(o.b));
  };
  return {
    group, warm,
    update(dt, camera, stands, seen, allowUpload = true, inBunker = stands) {
      const eye = camera.position, inside = citadelPlace(eye); let uploaded = false;
      for (const z of zones) {
        const allowZone = z.id === 'deepStart' ? stands : inBunker;
        if (allowZone && (inside === z.id || boxes[z.id].distanceToPoint(eye) < NEAR[z.id])) { z.alone = 0; if (z.state === 'none') void load(z); }
        else if (allowZone && z.id === 'deepStart' && eye.y < -1.5 && z.state !== 'none') z.alone = 0;
        else if (z.state !== 'none' && (z.alone += dt) > KEEP) clear(z);
      }
      if (shown) { shown.o.traverse((o) => { o.frustumCulled = true; }); shown = null; }
      for (const z of zones) {
        if (allowUpload && !uploaded && z.queue.length) {
          const p = z.queue.shift()!; uploaded = true;
          const host = meta.get(p.id)?.host;
          const o = put(z, p, host); o.updateMatrixWorld(true);
          if (!host) { shown = { o, z }; o.traverse((c) => { c.frustumCulled = false; }); }
          lit = NaN;
        } else if (allowUpload && !uploaded && !z.queue.length && z.state === 'loading' && z.arrived) finish(z);
      }
      show(seen, dt, camera);
      return uploaded;
    },
    async prepare(camera, seen) { stageView(typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('cam')); for (const z of zones) if (z.state === 'none' && (citadelPlace(camera.position) === z.id || boxes[z.id].distanceToPoint(camera.position) < Math.min(20, NEAR[z.id]))) { await load(z, true); for (let p = z.queue.shift(); p; p = z.queue.shift()) put(z, p, meta.get(p.id)?.host); finish(z); } group.updateMatrixWorld(true); updateSky(0); show(seen, 0, camera); },
    drop() { for (const z of zones) if (z.state !== 'none') clear(z); for (const { m } of shutters) m.visible = false; },
    snapshot: () => ({ built: zones.filter((z) => z.state === 'ready').map((z) => z.id), drawn: zones.filter((z) => z.group.visible).map((z) => z.id), day: daylight.mode, lock: { stage: greatLock.stage, verdict: greatLock.verdict, cycles: greatLock.cycles, check: greatLock.run.check.done, frost: { ...greatLock.frost01 }, doors: Object.fromEntries(Object.entries(greatLock.doors).map(([id, d]) => [id, d.phase])) } }),
  };
}
