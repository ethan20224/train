import * as THREE from 'three';
import { START_POSE } from './layout';
import { applyPreset, parsePreset } from './core/presets';
import { dayNight } from './metro/dayNight';
import { PostFX } from './core/postfx';
import { QualityController, parseQualityTier, parseRung } from './core/quality';
import type { BuildContext, FrameInfo, WorldModule } from './core/types';
import { createMaterialLibrary } from './materials/library';
import { PlayerControls } from './player/controls';
import { UI } from './ui/intro';
import { TicketUI } from './ui/ticketUi';
import { boardControl, type Entry } from './world/props/board';
import { SkyHintUI } from './ui/skyHint';
import { Interaction } from './core/interaction';
import { tickets, type Ticket } from './core/ticket';
import { setDynamicRegions, setRequireTicketOverride } from './player/navigation';
import { buildMetro } from './world/metro';
import { DepthLook } from './lighting/looks';
import { updateMetroRuntime, metroDynamicRegions } from './metro/runtime';
import { disc } from './metro/disc';
import { funicular } from './metro/funicular';
import { lifts } from './metro/lifts';
import { createAudioEngine } from './audio/audio';
import { buildAtmosphere } from './lighting/atmosphere';
import { buildLighting } from './lighting/lighting';
import { excludeUnreachableLocalLights, installLightSkips } from './lighting/lightSkip';
import { buildConcourse } from './world/concourse';
import { buildProps } from './world/props';
import { buildShed } from './world/shed';
import { buildSky } from './world/sky';
import { buildHotel } from './world/hotel';
import { buildGates } from './world/gates';
import { buildFootbridge } from './world/footbridge';
import { buildSafety } from './world/safety';
import { buildPlatformEnds } from './world/platformEnds';
import { buildShops } from './world/shops';
import { buildTracks } from './world/tracks';
import { buildTrackDetails } from './world/trackDetails';
import { buildTrains } from './trains/scheduler';

/**
 * Bootstrap: renderer, scene, camera, module wiring, loop, intro. See core/types.ts for the module
 * lifecycle (build -> add -> finalize -> shadow render guarantee -> update).
 * Phase 2 agents must NOT edit this file: add behaviour inside your own module.
 */

declare global {
  interface Window {
    __meridian: {
      fps: number;
      drawCalls: number;
      triangles: number;
      ready: boolean;
      /** Debug / test handles (read-only by convention). */
      camera?: THREE.PerspectiveCamera;
      /** Player feet position (ground contact). */
      feet?: THREE.Vector3;
      locked?: () => boolean;
      renderer?: THREE.WebGLRenderer;
      scene?: THREE.Scene;
      quality?: import('./core/types').QualityState;
      timescale?: number;
      /** Per-train summary, published by trains/scheduler.ts. */
      trains?: () => unknown;
      /** Seconds of simulated time (sum of scaled dt). */
      time?: number;
      /** Phase 4: the held ticket (null when none). */
      ticket?: Ticket | null;
      /** Phase 4 + Metro debug: perform E as if pressed (ignores pointer lock). Returns what was acted on, or null. */
      interact?: () => 'window' | 'bell' | 'liftCall' | 'liftFloor' | null;
      /** Test-only: force the gate ticket requirement on/off (null = GATES.requireTicket). */
      setRequireTicket?: (v: boolean | null) => void;
      /** Phase 4 debug: ticket UI state. */
      ticketUi?: () => { card: string; badge: boolean; prompt: string };
      board?: () => Entry[] | null;
      /** Meridian Deep day/night discovery prompt state. */
      skyHint?: () => { state: string; visible: boolean; paused: boolean };
      metro?: () => unknown;
      startAudio?: () => Promise<void>;
    };
  }
}

const search = window.location.search;
const params = new URLSearchParams(search);
const camPreset = parsePreset(search);
const autostart = params.get('autostart') === '1';
/** Flagship phase-0 lab: `?lab=flagship` or any `?cam=lab*` preset. */
const labOn = params.get('lab') === 'flagship' || (camPreset?.startsWith('lab') ?? false);
const debugOn = params.get('debug') === '1';
/** Debug-only simulation speed (`?timescale=N`, 0.1..60). Scales module/audio time, not rendering or the player. */
const timescale = Math.min(60, Math.max(0.1, Number(params.get('timescale')) || 1));

window.__meridian = { fps: 0, drawCalls: 0, triangles: 0, ready: false, timescale };

const ui = new UI();
const ticketUi = new TicketUI();
const skyHint = new SkyHintUI({ disabled: !!camPreset });

/** Monotonic loading progress shown on the Left Meridian Spine. */
let progress = ui.currentProgress;
const setProgress = (p: number, stage?: string): void => {
  progress = Math.max(progress, Math.min(1, p));
  ui.setProgress(progress, stage);
};
/** Yield one paint frame between heavy startup milestones so the progress readout stays live (skipped in headless/autostart). */
const yieldFrame = (): Promise<void> =>
  autostart || camPreset
    ? Promise.resolve()
    : new Promise((resolve) => requestAnimationFrame(() => resolve()));

const reportStage = async (p: number, stage: string): Promise<void> => {
  setProgress(p, stage);
  await yieldFrame();
};

// Texture downloads drive 12%..22% cleanly before world geometry construction and lighting captures.
THREE.DefaultLoadingManager.onProgress = (_url, loaded, total) => {
  const frac = loaded / Math.max(1, total);
  setProgress(0.12 + frac * 0.10, 'Gathering marble, stone & timber');
};

window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyN' || e.repeat || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
  dayNight.toggle();
  skyHint.notifyKeyN();
});

async function boot(): Promise<void> {
  installLightSkips();
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // SMAA in post
    powerPreference: 'high-performance',
    stencil: false,
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // tone mapping (AgX) happens in postprocessing
  renderer.shadowMap.enabled = true;
  // three r186 removed PCFSoftShadowMap (it warns and falls back); PCFShadowMap is the soft-filtered one now.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // static sun: rendered once after build (needsUpdate)
  renderer.info.autoReset = false; // several passes per frame: we reset manually to count the whole frame

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 3000);

  const quality = new QualityController(parseQualityTier(search), parseRung(search));
  const materials = createMaterialLibrary(renderer);
  const audio = createAudioEngine(camera);
  const postfx = new PostFX(renderer, scene, camera);
  const controls = new PlayerControls(camera, canvas, audio);

  ui.bindControls({
    getMuted: () => audio.isMuted?.() ?? false,
    setMuted: (m) => audio.setMuted?.(m),
    getVolume: () => audio.getVolume?.() ?? 1,
    setVolume: (v) => audio.setVolume?.(v),
    getQualityTier: () => quality.state.tier,
    setQualityTier: (t) => quality.setTier(t),
  });

  const resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w < 1 || h < 1) return; // minimised / hidden window: aspect would be NaN and the post targets 0 x 0
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(quality.state.pixelRatio);
    postfx.setSize(w, h);
  };
  quality.onChange((q) => {
    postfx.setAOHalfRes(q.aoHalfRes);
    resize();
  });
  window.addEventListener('resize', resize);
  postfx.setAOHalfRes(quality.state.aoHalfRes);
  resize();

  if (camPreset) {
    controls.setEnabled(false);
    applyPreset(camera, camPreset);
    lifts.stageForPreset(camPreset);
    funicular.stageForPreset(camPreset);
  }

  Object.assign(window.__meridian, { camera, renderer, scene, quality: quality.state, feet: controls.feet, locked: () => controls.isLocked });
  const interaction = new Interaction({
    camera,
    feet: controls.feet,
    audio,
    ui: ticketUi,
    isLocked: () => controls.isLocked,
    disabled: !!camPreset,
  });
  Object.defineProperty(window.__meridian, 'ticket', { get: () => tickets.held, enumerable: true, configurable: true });
  window.__meridian.interact = () => interaction.perform() as 'window' | 'bell' | 'liftCall' | 'liftFloor' | null;
  window.__meridian.setRequireTicket = setRequireTicketOverride;
  window.__meridian.ticketUi = () => ticketUi.debugState;
  window.__meridian.board = () => boardControl?.rows() ?? null;
  window.__meridian.skyHint = () => skyHint.debugState;
  const ctx: BuildContext = { renderer, scene, camera, materials, audio, quality: quality.state, reportProgress: reportStage };

  setDynamicRegions(metroDynamicRegions);
  await reportStage(0.22, 'Raising the Grand Hall & Train Shed');
  // --- build all modules in parallel, updating progress smoothly as each settles ------------------
  const builders: ReadonlyArray<{ label: string; run: () => Promise<WorldModule> }> = [
    { label: 'Raising the Grand Hall', run: () => buildConcourse(ctx) },
    { label: 'Placing furnishings & clockwork', run: () => buildProps(ctx) },
    { label: 'Raising the Train Shed', run: () => buildShed(ctx) },
    { label: 'Shaping golden-hour sky', run: () => buildSky(ctx) },
    { label: 'Rigging architectural light', run: () => buildLighting(ctx) },
    { label: 'Blending atmospheric haze', run: () => buildAtmosphere(ctx) },
    { label: 'Building the First-Class Lounge', run: () => buildHotel(ctx) },
    { label: 'Installing brass barrier gates', run: () => buildGates(ctx) },
    { label: 'Spanning the iron footbridge', run: () => buildFootbridge(ctx) },
    { label: 'Fitting platform safety screens', run: () => buildSafety(ctx) },
    { label: 'Dressing platform ends', run: () => buildPlatformEnds(ctx) },
    { label: 'Stocking colonnade shops', run: () => buildShops(ctx) },
    { label: 'Laying steel rails', run: () => buildTracks(ctx) },
    { label: 'Laying ballast & sleepers', run: () => buildTrackDetails(ctx) },
    { label: 'Staging the Flagship train', run: () => buildTrains(ctx) },
    { label: 'Excavating Meridian Deep', run: () => buildMetro(ctx) },
    // dynamic import: the lab's loaders (GLTF, KTX2, exporter) stay out of the main bundle for normal sessions
    ...(labOn ? [{ label: 'Loading flagship lab', run: () => import('./flagship/lab/labModule').then((m) => m.buildFlagshipLab(ctx)) }] : []),
  ];
  let builtCount = 0;
  const modules: WorldModule[] = await Promise.all(
    builders.map((b) =>
      b.run().then((mod) => {
        builtCount++;
        setProgress(0.22 + (builtCount / builders.length) * 0.14, b.label);
        return mod;
      }),
    ),
  );
  await reportStage(0.36, 'Finishing architectural textures');
  for (const m of modules) scene.add(m.object);
  scene.updateMatrixWorld(true);
  excludeUnreachableLocalLights(scene);
  await materials.ready;
  await reportStage(0.40, 'Preparing surface optics');
  await renderer.compileAsync(scene, camera);

  // --- one-time finalize hooks (lighting: env capture etc.), sequential in module order -----------
  for (const m of modules) {
    if (m.name === 'metro') await reportStage(0.65, 'Preparing subterranean chambers');
    await m.finalize?.(ctx);
  }
  const metroRoot = modules.find((m) => m.name === 'metro')?.object;
  if (!metroRoot) throw new Error('metro module missing');
  const depthLook = new DepthLook({
    renderer, scene, camera, postfx, metroRoot,
    surfaceRoots: modules.filter((m) => m.name !== 'lighting' && m.name !== 'metro').map((m) => m.object),
  });
  await depthLook.captureMetro(reportStage);
  if (camPreset) (metroRoot.userData.stageTrainsForPreset as ((p: typeof camPreset) => void) | undefined)?.(camPreset);
  const getMetroTrains = (metroRoot.userData.getTrains as (() => readonly unknown[]) | undefined) ?? (() => []);
  const getMetroPsds = (metroRoot.userData.getPsdState as (() => readonly unknown[]) | undefined) ?? (() => []);
  const getMetroMap = (metroRoot.userData.getMapState as (() => unknown) | undefined) ?? (() => null);
  const onEnterDeep = metroRoot.userData.onEnterDeep as (() => void) | undefined;
  let notifiedDeep = false;
  window.__meridian.startAudio = () => audio.start();
  window.__meridian.metro = () => ({
    zone: depthLook.airlock.zone,
    look: depthLook.factor,
    disc: { y: disc.y, docked: disc.docked },
    lifts: lifts.snapshots(),
    funicular: funicular.snapshot(),
    trains: getMetroTrains(),
    psd: getMetroPsds(),
    map: getMetroMap(),
    audioVoices: audio.metroActiveVoices?.() ?? 0,
    feet: controls.feet.toArray(),
  });
  // Guarantee: the static sun shadow map is rendered once, then never again (autoUpdate = false).
  await reportStage(0.96, 'Opening the doors');
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  postfx.render(0); // also warms the post-processing programs
  setProgress(1, 'Ready');

  // --- gentle living camera drift on the title screen (calms automatically under reduced motion) ---
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const baseYaw = START_POSE.yaw;
  const basePitch = THREE.MathUtils.degToRad(START_POSE.pitchDeg);
  let entered = false;
  let titleTime = 0;
  let pointerNX = 0;
  let pointerNY = 0;
  let driftYaw = 0;
  let driftPitch = 0;
  const onTitlePointer = (e: PointerEvent): void => {
    pointerNX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    pointerNY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };
  if (!camPreset && !autostart && !reducedMotion) {
    window.addEventListener('pointermove', onTitlePointer, { passive: true });
  }

  // --- loop ---------------------------------------------------------------------------------------
  const frame: FrameInfo = { dt: 0, time: 0, camera };
  let last = performance.now();
  let fpsFrames = 0;
  let fpsTime = 0;
  let fps = 0;
  let frameMs = 0;
  let debugAccum = 0;

  const tick = (now: number): void => {
    requestAnimationFrame(tick);
    const rawDt = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(rawDt, 0.05);
    // Scaled sim step: fast-forwarding runs several clamped (<= 0.05 s) sub-steps so physics/animation stay sane.
    const simDt = dt * timescale;
    updateMetroRuntime(dt, controls.feet); // real time, before the controller (riders are carried this frame)
    controls.update(dt);
    // Live sunlit title screen: gentle slow breathing drift + subtle damped mouse parallax;
    // on Enter, smoothly decay only the residual drift delta so live mouse-look never gets fought.
    if (!camPreset && !autostart && !reducedMotion) {
      if (!entered) {
        titleTime += dt;
        const targetYaw = Math.sin(titleTime * 0.22) * 0.024 - pointerNX * 0.016;
        const targetPitch = Math.sin(titleTime * 0.17 + 0.8) * 0.006 - pointerNY * 0.008;
        const k = 1 - Math.exp(-3.2 * dt);
        driftYaw += (targetYaw - driftYaw) * k;
        driftPitch += (targetPitch - driftPitch) * k;
        camera.rotation.set(basePitch + driftPitch, baseYaw + driftYaw, 0);
      } else if (Math.abs(driftYaw) > 1e-4 || Math.abs(driftPitch) > 1e-4) {
        const decay = Math.exp(-7.5 * dt);
        const nextYaw = driftYaw * decay;
        const nextPitch = driftPitch * decay;
        camera.rotation.y += nextYaw - driftYaw;
        camera.rotation.x += nextPitch - driftPitch;
        driftYaw = Math.abs(nextYaw) < 1e-4 ? 0 : nextYaw;
        driftPitch = Math.abs(nextPitch) < 1e-4 ? 0 : nextPitch;
      }
    }
    interaction.update();
    let remaining = simDt;
    while (remaining > 1e-6) {
      const step = Math.min(remaining, 0.05);
      remaining -= step;
      frame.dt = step;
      frame.time += step;
      for (const m of modules) m.update?.(frame);
    }
    if (simDt <= 1e-6) frame.dt = 0;
    window.__meridian.time = frame.time;
    audio.update(frame);

    dayNight.update(dt);
    skyHint.update(controls.feet.y, controls.isLocked && !document.hidden);
    depthLook.update(camera.position.y);
    if (!notifiedDeep && depthLook.airlock.zone === 'deep') {
      notifiedDeep = true;
      ui.unlockDeepSkyControl();
      onEnterDeep?.();
    }
    renderer.info.reset();
    postfx.render(dt);

    quality.sample(rawDt);

    fpsFrames++;
    fpsTime += rawDt;
    frameMs = frameMs === 0 ? rawDt * 1000 : frameMs + (rawDt * 1000 - frameMs) * 0.1;
    if (fpsTime >= 0.5) {
      fps = fpsFrames / fpsTime;
      fpsFrames = 0;
      fpsTime = 0;
    }
    const info = renderer.info;
    const meridian = window.__meridian;
    meridian.fps = fps;
    meridian.drawCalls = info.render.calls;
    meridian.triangles = info.render.triangles;

    debugAccum += rawDt;
    if (debugOn && debugAccum > 0.25) {
      debugAccum = 0;
      ui.updateDebug({
        fps,
        frameMs,
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        pixelRatio: renderer.getPixelRatio(),
        tier: quality.state.fixed ? `${quality.state.tier} (fixed)` : `auto rung ${quality.state.level}`,
        textureMB: materials.estimatedTextureMB(),
      });
    }
  };
  requestAnimationFrame((t) => {
    last = t;
    tick(t);
  });
  window.__meridian.ready = true;

  // --- entering the experience ----------------------------------------------------------------------
  const resume = (): void => {
    controls.lock();
    void audio.start();
  };
  controls.pointer.addEventListener('lock', () => ui.showPause(false));
  controls.pointer.addEventListener('unlock', () => {
    if (entered && !camPreset) ui.showPause(true, resume);
  });
  document.addEventListener('pointerlockerror', () => {
    if (entered && !camPreset) ui.showPause(true, resume);
  });

  if (debugOn) ui.enableDebug();

  if (autostart) {
    ui.skipIntro();
    entered = true;
    if (!camPreset) ui.showPause(true, resume); // pointer lock needs a user gesture
  } else {
    ui.ready(() => {
      // Inside the click gesture: pointer lock must be requested synchronously.
      window.removeEventListener('pointermove', onTitlePointer);
      if (!camPreset) controls.lock();
      entered = true;
      void (async () => {
        try {
          await audio.start();
        } catch (e) {
          console.warn('audio.start() failed', e);
        }
        await ui.fadeIn();
      })();
    });
  }
}

boot().catch((e: unknown) => {
  console.error(e);
  ui.showError(`Failed to start: ${e instanceof Error ? e.message : String(e)}`);
});
