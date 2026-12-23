import * as THREE from 'three';
import { BATHS, HALCYON, halcyonLocal } from '../../../layoutMetro';
import { dayNight } from '../../../metro/dayNight';
import type { TrainState } from '../../../metro/timetable';
import { BathsLightmap } from './bake';
import { buildArm, buildGlass, buildSteamBox, buildStone, buildStoneStub, buildWater, noiseTexture, noiseVolume } from './build';
import { TALL } from './plan';
import { GLASS_FRAG, GLASS_VERT, LOOK_GLSL, STEAM_FRAG, STEAM_LAY_FRAG, STEAM_LAY_VERT, STEAM_VERT, STONE_FRAG, STONE_VERT, WATER_FRAG, WATER_VERT, boxesGlsl } from './shaders';

/**
 * The Baths: a hot-spring hall in dark stacked quartzite behind the Halcyon hall, seen through (and lit by) a wall of fluted glass.
 *
 * Streaming: only the entry stair, the bridge and the wall glass exist from the start (2 draws, hidden above the Crossing). The room's
 * shader programs are warmed behind the intro like every other metro program; its stone, steam volume and lightmap are made the first time
 * the camera comes down to the Halcyon level, and the light is ray-traced over the following seconds. It is drawn only from that level.
 *
 * Reserve mode (shelter drill): `setReserve(v)`, 0 = normal, 1 = water reserve. Eased here; everything else follows the `uReserve` uniform.
 */
export interface BathsView {
  group: THREE.Group;
  setReserve(v: number, snap?: boolean): void;
  /** Real-time, once per displayed frame. */
  update(dt: number, camera: THREE.PerspectiveCamera, trains: readonly TrainState[]): void;
  snapshot(): { state: 'idle' | 'loading' | 'ready'; visible: boolean; light: number; reserve: number };
}

const RESERVE_SECONDS = 5;
/** Local y below which the room is built / drawn, and the wall glass and entry stair are drawn. */
const LOAD_Y = -69.5, SHOW_Y = -72.8, WALL_Y = -60;
const MASK_LAYER = 30; // core/glassMask.ts draws glass again on this layer, for its coverage only

const smooth = (t: number): number => t * t * (3 - 2 * t);

export function buildBaths(renderer: THREE.WebGLRenderer): BathsView {
  const group = new THREE.Group();
  group.name = 'metroBaths';
  const [ux, uz] = HALCYON.dir;
  group.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-uz, 0, ux)).setPosition(HALCYON.centre[0], 0, HALCYON.centre[1]));
  group.updateMatrixWorld(true);

  const noise = noiseTexture();
  /** Shared by every material: one object per uniform. */
  const U = {
    uNoise: { value: noise as THREE.Texture }, uTime: { value: 0 }, uReserve: { value: 0 }, uDay: { value: new THREE.Color(1, 1, 1) }, uHallGlow: { value: new THREE.Color() }, uHallTop: { value: new THREE.Color() },
    uTrain: { value: new THREE.Vector2(1e4, 0) }, uTrainGlow: { value: 0.95 }, uFrame: { value: null as THREE.Texture | null }, uToClip: { value: new THREE.Matrix4() }, uFrameOn: { value: 0 }, uMask: { value: 0 }, uInside: { value: 0 }, uLive: { value: 0 },
  };

  // ---- copy of the frame, taken where the wall glass and the water are drawn ----
  let frame: THREE.FramebufferTexture | null = null;
  const grab = (camera: THREE.Camera): void => {
    U.uToClip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld);
    const rt = renderer.getRenderTarget();
    const ok = rt !== null && rt.texture.type === THREE.HalfFloatType && rt.samples === 0 && rt.width === renderer.domElement.width && rt.height === renderer.domElement.height;
    U.uFrameOn.value = ok && live ? 1 : 0;
    if (!ok || !live) return;
    if (!frame || frame.image.width !== rt.width || frame.image.height !== rt.height) {
      frame?.dispose();
      frame = new THREE.FramebufferTexture(rt.width, rt.height);
      frame.type = THREE.HalfFloatType; frame.format = THREE.RGBAFormat; frame.minFilter = frame.magFilter = THREE.LinearFilter; frame.generateMipmaps = false;
      U.uFrame.value = frame;
    }
    renderer.copyFramebufferToTexture(frame);
  };
  const before = (copy: boolean) => (_r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera, _g: THREE.BufferGeometry, m: THREE.Material): void => {
    const mask = camera.layers.isEnabled(MASK_LAYER) && !camera.layers.isEnabled(0);
    U.uMask.value = mask ? 1 : 0;
    if (copy && !mask) grab(camera);
    (m as THREE.ShaderMaterial).uniformsNeedUpdate = true;
  };

  // ---- always there: entry stair and bridge, wall glass ----
  const wall = new THREE.Group();
  wall.name = 'bathsWall';
  const armMat = new THREE.ShaderMaterial({
    name: 'bathsArm', vertexShader: STONE_VERT, fragmentShader: `#define HALL_LIT\n${boxesGlsl(1)}${LOOK_GLSL}${STONE_FRAG}`,
    uniforms: { ...U, uBoxMin: { value: [new THREE.Vector3()] }, uBoxMax: { value: [new THREE.Vector3()] }, uChart: { value: null }, uLm: { value: null } },
  });
  const arm = new THREE.Mesh(buildArm(), armMat);
  arm.name = 'bathsEntry';
  const glassMat = new THREE.ShaderMaterial({ name: 'bathsFlutedGlass', vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, uniforms: { ...U }, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const glass = new THREE.Mesh(buildGlass(), glassMat);
  glass.name = 'bathsFlutedGlass';
  glass.onBeforeRender = before(true);
  wall.add(arm, glass);
  wall.visible = false;
  wall.userData.warmupVisible = true;
  for (const o of [arm, glass]) { o.matrixAutoUpdate = false; o.userData.noShadow = true; }
  group.add(wall);

  // ---- the room: programs warmed behind the intro, everything heavy (stone, steam volume, light) made on demand ----
  let state: 'idle' | 'loading' | 'ready' = 'idle';
  let live = false;
  const lightmap = new BathsLightmap(renderer);
  const room = new THREE.Group();
  room.name = 'bathsRoom';
  room.visible = false;
  room.userData.warmupVisible = true;
  group.add(room);

  const steamScene = new THREE.Scene(), steamCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const eye = { value: new THREE.Vector3() }, fromClip = { value: new THREE.Matrix4() }, steamTex = { value: null as THREE.Texture | null }, res = { value: new THREE.Vector2(1, 1) };
  const toLocal = group.matrixWorld.clone().invert();
  let steamRt: THREE.WebGLRenderTarget | null = null;
  const traceSteam = (camera: THREE.Camera): void => {
    const rt = renderer.getRenderTarget();
    const w = rt ? rt.width : renderer.domElement.width, h = rt ? rt.height : renderer.domElement.height;
    res.value.set(w, h);
    const [hw, hh] = state === 'idle' ? [1, 1] : [Math.max(1, Math.round(w * 0.42)), Math.max(1, Math.round(h * 0.42))];
    if (!steamRt) { steamRt = new THREE.WebGLRenderTarget(hw, hh, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); steamTex.value = steamRt.texture; }
    if (steamRt.width !== hw || steamRt.height !== hh) steamRt.setSize(hw, hh);
    eye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toLocal);
    fromClip.value.copy(toLocal).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    renderer.setRenderTarget(steamRt);
    renderer.render(steamScene, steamCam);
    if (state === 'idle') lightmap.warm(); // the start-up warm-up frame: nothing is loaded, but every program meets the GPU now
    renderer.setRenderTarget(rt, face, mip);
  };

  const boxes = boxesGlsl(lightmap.boxCount, TALL);
  const uVol = { value: null as THREE.Data3DTexture | null };
  const R = { ...U, uBoxMin: { value: lightmap.boxMin }, uBoxMax: { value: lightmap.boxMax }, uChart: { value: lightmap.chartTex }, uLm: lightmap.lm, uVol };
  const add = (name: string, g: THREE.BufferGeometry, m: THREE.Material, copy: boolean | null): THREE.Mesh => {
    const o = new THREE.Mesh(g, m);
    o.name = name; o.matrixAutoUpdate = false; o.userData.noShadow = true;
    if (copy !== null) o.onBeforeRender = before(copy);
    room.add(o);
    return o;
  };
  const stone = add('bathsStone', buildStoneStub(), new THREE.ShaderMaterial({ name: 'bathsStone', vertexShader: STONE_VERT, fragmentShader: boxes + LOOK_GLSL + STONE_FRAG, uniforms: R }), null);
  const water = add('bathsWater', buildWater(), new THREE.ShaderMaterial({ name: 'bathsWater', vertexShader: WATER_VERT, fragmentShader: boxes + LOOK_GLSL + WATER_FRAG, uniforms: R, transparent: true, depthWrite: false }), true);
  // steam: traced at half resolution when its box is drawn, then laid over the frame
  const steamPass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ name: 'bathsSteamTrace', vertexShader: STEAM_VERT, fragmentShader: boxes + LOOK_GLSL + STEAM_FRAG, uniforms: { ...R, uEye: eye, uFromClip: fromClip }, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
  steamPass.frustumCulled = false;
  steamScene.add(steamPass);
  const layMat = (inside: boolean): THREE.ShaderMaterial => new THREE.ShaderMaterial({
    name: 'bathsSteam', vertexShader: STEAM_LAY_VERT, fragmentShader: STEAM_LAY_FRAG, uniforms: { uSteam: steamTex, uRes: res, uMask: U.uMask }, transparent: true, depthWrite: false, depthTest: !inside,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const steamIn = add('bathsSteam', buildSteamBox(true), layMat(true), false);
  const steamOut = add('bathsSteamFromHall', buildSteamBox(false), layMat(false), false);
  const mark = before(false);
  steamIn.onBeforeRender = steamOut.onBeforeRender = (r, sc, c, g, m) => { mark(r, sc, c, g, m); if (state === 'idle' && U.uMask.value === 0) traceSteam(c); };
  /** Traced before the frame's own pass starts: switching targets in the middle of it is what costs on a tile-based GPU. */
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), paneSphere = glass.geometry.boundingSphere!.clone().applyMatrix4(group.matrixWorld);
  const hookScene = (): void => {
    let top: THREE.Object3D = group;
    while (top.parent) top = top.parent;
    const scene = top as THREE.Scene, prev = scene.onBeforeRender;
    scene.onBeforeRender = (...args: Parameters<typeof prev>) => {
      prev.apply(scene, args);
      const camera = args[2];
      if (!live || camera.layers.isEnabled(MASK_LAYER) || !(steamIn.visible || steamOut.visible)) return;
      if (steamOut.visible && !frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsSphere(paneSphere)) return;
      traceSteam(camera);
    };
  };

  /** One slice of the work per frame, so coming down the escalator never stutters. */
  const nextFrame = (): Promise<void> => new Promise((done) => { requestAnimationFrame(() => done()); });
  const load = async (): Promise<void> => {
    if (state !== 'idle') return;
    state = 'loading';
    uVol.value = noiseVolume();
    await nextFrame();
    const stub = stone.geometry;
    stone.geometry = buildStone(lightmap);
    stub.dispose();
    await nextFrame();
    lightmap.allocate();
    hookScene();
    state = 'ready';
  };

  let target = 0, linear = 0;
  const cam = new THREE.Vector3();
  const day = new THREE.Color(), gold = new THREE.Color(1.0, 0.70, 0.42), moon = new THREE.Color(0.52, 0.68, 1.0);

  const update = (dt: number, camera: THREE.PerspectiveCamera, trains: readonly TrainState[]): void => {
    const p = camera.position;
    linear += THREE.MathUtils.clamp(target - linear, -dt / RESERVE_SECONDS, dt / RESERVE_SECONDS);
    U.uReserve.value = smooth(linear);
    wall.visible = p.y < WALL_Y;
    const near = p.y < LOAD_Y;
    if (!near) { room.visible = false; live = false; U.uLive.value = 0; return; }
    if (state === 'idle') void load();
    const [s, t] = halcyonLocal(p.x, p.z);
    const inside = t > BATHS.glass.t;
    live = state === 'ready' && p.y < SHOW_Y && Math.abs(s) < HALCYON.halfLength + 20;
    room.visible = live;
    U.uLive.value = live ? 1 : 0;
    U.uInside.value = inside ? 1 : 0;
    U.uTime.value += dt;
    if (state === 'ready' && !lightmap.done) lightmap.step(dt < 0.024 || inside ? 2 : 1);
    if (!live) return;

    // seen from the hall everything here lies behind the hall's own glass; from inside, the hall's glass and trains lie behind ours
    glass.renderOrder = inside ? 20 : -28;
    water.renderOrder = inside ? 21 : -30;
    steamIn.renderOrder = steamOut.renderOrder = inside ? 22 : -29;
    cam.set(s, p.y, t);
    const within = inside && s > BATHS.room.s[0] - 0.2;
    steamIn.visible = within;
    steamOut.visible = !within;

    // daylight in the slots, the hall behind the glass
    const dn = dayNight.state, r = U.uReserve.value;
    day.setRGB(0.95, 0.99, 0.94).lerp(gold, dn.golden * 0.8).lerp(moon, dn.night);
    U.uDay.value.copy(day).multiplyScalar(THREE.MathUtils.lerp(1 - 0.18 * dn.sunOcclusion, 0.14, dn.night) * (1 - 0.62 * r));
    const hall = THREE.MathUtils.lerp(1, 0.6, dn.night);
    U.uHallGlow.value.setRGB(0.62, 0.55, 0.45).multiplyScalar(THREE.MathUtils.lerp(1, 0.11, dn.night));
    U.uHallTop.value.setRGB(1.55, 1.42, 1.22).multiplyScalar(hall);
    U.uTrainGlow.value = THREE.MathUtils.lerp(0.95, 0.34, dn.night);
    U.uTrain.value.set(1e4, 0);
    for (const q of trains) if (q.line === 'halcyon' && q.track === 0 && q.phase !== 'gone' && Math.abs(q.s) < Math.abs(U.uTrain.value.x)) U.uTrain.value.set(q.s, 1);
  };

  return {
    group, update,
    setReserve: (x, snap = false) => { target = THREE.MathUtils.clamp(x, 0, 1); if (snap) linear = target; },
    snapshot: () => ({ state, visible: room.visible, light: lightmap.progress, reserve: U.uReserve.value }),
  };
}
