import * as THREE from 'three';
import { OCULUS, SHELTER, THRESHOLD } from '../../../../layoutMetro';
import { dayNight } from '../../../../metro/dayNight';
import { shelter } from '../control';
import { STAIR } from './plan';
import { workLight } from './lamps';
import type { AirPanel } from './airPanel';
import type { Hatches } from './hatches';
import type { HallCap } from './hallCap';
import type { Iris } from './iris';
import type { StairView } from './stairView';
import type { TunnelDoor } from './tunnelDoor';
import type { WorkLamps } from './lamps';

/**
 * The seal, seen: closures, hand-worked doors, escape stair, work lamps and the air plant's changeover. Two parts, each loaded and built only when it is
 * wanted: the ways through (tunnel door, stair) when somebody comes near them, the closures when a drill starts (they have the horn and the last
 * trains' minute to get ready in). Until then the seal is a few empty groups, and between drills its closures are not drawn.
 */
export interface SealSound {
  /** Machinery running right now (0..1): the cap and hatches, and the iris. */
  readonly sealMove: number; readonly irisMove: number;
  /** Running totals: a closure home, a wheel turned, a small door's bolts. */
  readonly locks: number; readonly wheels: number; readonly clunks: number; readonly strikes: number;
}
export interface SealView {
  /** Everything (outside metroDeep and metroVoid: it is seen from the hall, the shaft and the cavern). */
  group: THREE.Group;
  /** The camera is shut in by the escape stair. */
  readonly enclosed: boolean;
  update(dt: number, camera: THREE.PerspectiveCamera, viewHeight: number): void;
  sound(): SealSound;
  /** Build what a still needs, at once. */
  prepare(camera: THREE.PerspectiveCamera): Promise<void>;
  snapshot(): object;
}
interface Ways { tunnel: TunnelDoor; stair: StairView; air: AirPanel }
interface Closures { iris: Iris; hatches: Hatches; cap: HallCap; lamps: WorkLamps }

/** The boot-time plug of the sky hole (world/metro/impostors.ts), seen from the hall: gone once steel is there. */
export function buildSeal(renderer: THREE.WebGLRenderer, env: { old: THREE.Texture; bright: THREE.Texture }, plug: () => THREE.Object3D | undefined): SealView {
  const group = new THREE.Group(); group.name = 'metroSeal';
  let ways: Ways | null = null, closures: Closures | null = null, loadingWays = false, loadingClosures = false, enclosed = false;
  const warm = async (g: THREE.Object3D, camera: THREE.Camera): Promise<void> => {
    // compiled off to one side, against the real scene, before it is ever drawn
    g.visible = true; let scene: THREE.Object3D = group; while (scene.parent) scene = scene.parent;
    if (!(scene as THREE.Scene).isScene) return;
    // the frame is drawn into a linear buffer (core/postfx.ts), which makes other programs than drawing to the screen: any target stands for it
    const held = renderer.getRenderTarget(); renderer.setRenderTarget(linear);
    const done = renderer.compileAsync(g, camera, scene as THREE.Scene);
    renderer.setRenderTarget(held);
    await done.catch(() => undefined);
  };
  const linear = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const tick = (): Promise<void> => new Promise((go) => setTimeout(go, 0));
  const loadWays = async (camera: THREE.Camera): Promise<void> => {
    if (loadingWays) return; loadingWays = true;
    const [t, s, a] = await Promise.all([import('./tunnelDoor'), import('./stairView'), import('./airPanel')]);
    const tunnel = await t.buildTunnelDoor(renderer, env.old, tick); await tick();
    const stair = await s.buildStair(renderer, env.old, tick); await tick();
    const air = a.buildAirPanel(renderer, env.old), parts = [tunnel.group, stair.group, air.group], all = new THREE.Group(); all.add(...parts);
    await warm(all, camera); group.add(...parts); group.updateMatrixWorld(true); ways = { tunnel, stair, air };
  };
  const loadClosures = async (camera: THREE.Camera): Promise<void> => {
    if (loadingClosures) return; loadingClosures = true;
    const [i, h, c, l] = await Promise.all([import('./iris'), import('./hatches'), import('./hallCap'), import('./lamps')]);
    const iris = i.buildIris(env.bright); await tick(); const hatches = h.buildHatches(env.bright); await tick(); const cap = c.buildHallCap(env.bright); await tick(); const lamps = l.buildWorkLamps();
    const parts = [iris.group, hatches.group, cap.group, lamps.group], all = new THREE.Group(); all.add(...parts);
    all.traverse((o) => { o.userData.noShadow = o.userData.noCapture = true; });
    await warm(all, camera); for (const p of parts) p.visible = false; group.add(...parts); group.updateMatrixWorld(true); closures = { iris, hatches, cap, lamps };
  };

  const M = SHELTER.mouth, P = SHELTER.quarters.plant;
  /** On the way to one of the doors: down the shaft or on the Threshold, on the Ghost Station's platform, in the service way or the gallery, in the garden's north-west, or in the refuge. */
  const nearWays = (p: THREE.Vector3): boolean => shelter.state.phase !== 'idle' || (p.y < -6 && p.y > THRESHOLD.y - 6 && Math.hypot(p.x - OCULUS.cx, p.z - OCULUS.cz) < THRESHOLD.rOuter + 1) || (p.z > 120 && p.z < 175 && p.y > -45 && p.y < -5)
    || Math.hypot(p.x - STAIR.cx, p.z - STAIR.cz) < 24 || (p.y < -60 && p.x > 20 && p.z < 54);
  const seen = { cap: 0, sky: 0, hatch: 0, tunnel: 0 }; let move = 0, irisMove = 0, locks = 0, strikes = 0, struck = 0;
  const near = (p: THREE.Vector3, x: number, y: number, z: number, d: number): boolean => Math.hypot(p.x - x, p.y - y, p.z - z) < d;

  return {
    group,
    get enclosed() { return enclosed; },
    update(dt, camera, viewHeight) {
      const s = shelter.state, eye = camera.position;
      if (!ways && nearWays(eye)) void loadWays(camera);
      if (!closures && s.phase !== 'idle') void loadClosures(camera);
      workLight.on.value = s.lamps01;
      const day = (1 - 0.9 * dayNight.state.night) * (1 - Math.min(1, s.skyIris01 * 1.1));
      if (closures) {
        closures.iris.update(s.skyIris01, s.lamps01, s.amber01, dt, viewHeight, camera.fov);
        closures.hatches.update(s.hatches01, s.lamps01, day);
        closures.cap.update(s.hallCap01, s.amber01);
        closures.lamps.update(s.lamps01);
        // from the hall the cavern is a glowing plug in the sky hole: it goes under the petals
        const o = plug(); if (o) o.position.y = s.skyIris01 > 0.2 ? -33.4 : -31.9;
        // shut in by its cap, the hall sees nothing of the sky's closures, nor the refuge of the hall's
        if (s.hallCap01 === 1 && eye.y > -0.5) closures.iris.group.visible = closures.hatches.group.visible = false;
        if (eye.y < THRESHOLD.y - 1 && s.skyIris01 === 1) closures.cap.group.visible = false;
        if (eye.y > -28) closures.lamps.group.visible = false;
      }
      if (ways) {
        ways.tunnel.group.visible = near(eye, M[0], M[1] + 1.5, M[2], 34); if (ways.tunnel.group.visible) ways.tunnel.update(s.tunnelDoor01, s.lamps01);
        // the stair is seen from inside, through its two doors, and from the Threshold
        const g = ways.stair.group; ways.stair.update(s.lamps01, eye);
        enclosed = ways.stair.enclosed(eye);
        g.visible = enclosed || (eye.y > THRESHOLD.y - 4 && eye.y < THRESHOLD.y + 22 && Math.hypot(eye.x - OCULUS.cx, eye.z - OCULUS.cz) < 38) || (shelter.stair01 > 0 && eye.y < -40 && eye.z > 80) || Math.hypot(eye.x - STAIR.cx, eye.z - STAIR.cz) < 8;
        ways.air.group.visible = eye.y < -60 && eye.x > P.xMin - 1 && eye.x < P.xMax + 14 && eye.z < 24; if (ways.air.group.visible) ways.air.update(s.air01, s.lamps01);
      }
      // ---- what is heard
      const k = 1 - Math.exp(-dt / 0.2), changed = (a: number, b: number): number => (a !== b ? 1 : 0);
      const moving = Math.max(changed(s.hallCap01, seen.cap), changed(s.hatches01, seen.hatch) * 0.7, changed(s.tunnelDoor01, seen.tunnel) * 0.6);
      move += (moving - move) * k; irisMove += (changed(s.skyIris01, seen.sky) - irisMove) * k;
      for (const [now, was] of [[s.hallCap01, seen.cap], [s.skyIris01, seen.sky], [s.hatches01, seen.hatch], [s.tunnelDoor01, seen.tunnel]] as const) if (now !== was && (now === 1 || now === 0)) locks++;
      const lit = Math.floor(s.lamps01 * 9); if (lit > struck) strikes++; struck = lit;
      seen.cap = s.hallCap01; seen.sky = s.skyIris01; seen.hatch = s.hatches01; seen.tunnel = s.tunnelDoor01;
    },
    sound() {
      const w = Object.values(shelter.seal.wickets);
      return { sealMove: move, irisMove, locks, strikes, wheels: w.reduce((n, q) => n + q.turns, 0), clunks: w.reduce((n, q) => n + q.clunks, 0) };
    },
    async prepare(camera) { if (nearWays(camera.position)) await loadWays(camera); if (shelter.state.phase !== 'idle') await loadClosures(camera); },
    snapshot: () => ({ ways: ways !== null, closures: closures !== null, enclosed, wickets: Object.fromEntries(Object.entries(shelter.seal.wickets).map(([id, w]) => [id, [w.wheel01, w.swing01]])) }),
  };
}
