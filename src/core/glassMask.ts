import * as THREE from 'three';
import type { N8AOPostPass } from 'n8ao';

/** Layers the visible glass is put on while its mask renders (every light joins both, so materials keep their compiled program). */
const GLASS_LAYER = 30, DEPTH_GLASS_LAYER = 31;

const SCENE_TEXEL = 'vec4 sceneTexel = texture2D(sceneDiffuse, vUv);';
/** The test is on the exponent bits because isnan() can be folded away by some shader compilers (see NanGuardEffect). */
const GUARDED_TEXEL = `${SCENE_TEXEL}
        if (any(equal(floatBitsToInt(sceneTexel) & 0x7f800000, ivec4(0x7f800000)))) sceneTexel = vec4(0.0, 0.0, 0.0, 1.0);`;

/**
 * Cheaper, look-preserving internals for N8AOPostPass 2.0.1:
 * - The glass mask (how much each pixel's AO is hidden by the glass in front of it) is a full PBR re-render of all glass, twice, with six
 *   scene walks. Only its coverage is read, so it is drawn at half resolution, in one walk, and the pass for depth-writing glass runs only
 *   (at full resolution: it compares depths exactly) in frames that show some.
 * - The composite also replaces NaN / Inf scene pixels with black, so no separate full-screen guard pass is needed while AO is on.
 * - The composite writes straight to the output buffer instead of an internal target that is then copied.
 */
export function streamlineAO(ao: N8AOPostPass, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
  // ---- composite: NaN guard, no depth writes into the composer's buffer ----
  const patchComposite = (): void => {
    const mat = ao.effectCompositerQuad.material;
    if (!mat.fragmentShader.includes(SCENE_TEXEL)) throw new Error('streamlineAO: n8ao composite shader changed');
    mat.fragmentShader = mat.fragmentShader.replace(SCENE_TEXEL, GUARDED_TEXEL);
    mat.depthTest = mat.depthWrite = false;
    mat.needsUpdate = true;
  };
  const configureComposite = ao.configureEffectCompositer.bind(ao);
  ao.configureEffectCompositer = (...args) => { configureComposite(...args); patchComposite(); };
  patchComposite();

  // ---- composite straight into the output buffer ----
  const render = ao.render.bind(ao);
  const copy = ao.copyQuad.render.bind(ao.copyQuad);
  ao.render = (renderer, input, output, dt, stencil) => {
    if (ao.renderToScreen || !output) { render(renderer, input, output, dt, stencil); return; }
    const own = ao.outputTargetInternal;
    ao.outputTargetInternal = output;
    ao.copyQuad.render = () => undefined;
    try { render(renderer, input, output, dt, stencil); } finally {
      ao.outputTargetInternal = own;
      ao.copyQuad.render = copy;
    }
  };

  // ---- glass mask ----
  let depthMaskEmpty = false;
  const setSize = ao.setSize.bind(ao);
  const fitMask = (): void => {
    ao.transparencyRenderTargetDWFalse!.setSize(Math.max(1, ao.width >> 1), Math.max(1, ao.height >> 1));
    depthMaskEmpty = false;
  };
  ao.setSize = (w, h) => { setSize(w, h); fitMask(); };
  ao.configuration.transparencyAware = true;
  ao.autoDetectTransparency = false;
  ao.transparencyRenderTargetDWFalse!.texture.magFilter = THREE.LinearFilter;
  fitMask();

  const clearColor = new THREE.Color();
  const black = new THREE.Color(0, 0, 0);
  const singled: THREE.Material[] = [];
  const lights: THREE.Object3D[] = [], glass: THREE.Object3D[] = [], depthGlass: THREE.Object3D[] = [];
  const collect = (o: THREE.Object3D): void => {
    if ((o as THREE.Light).isLight) { lights.push(o); return; }
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m?.transparent && !m.userData?.noGlassMask) (m.depthWrite ? depthGlass : glass).push(o);
  };
  ao.renderTransparency = (renderer) => {
    lights.length = glass.length = depthGlass.length = 0;
    scene.traverseVisible(collect);

    const { background, matrixWorldAutoUpdate } = scene;
    const { autoClearDepth } = renderer;
    const alpha = renderer.getClearAlpha(), cameraLayers = camera.layers.mask;
    renderer.getClearColor(clearColor);
    scene.background = null;
    scene.matrixWorldAutoUpdate = false; // the beauty pass has just updated every matrix
    renderer.autoClearDepth = false;
    renderer.setClearColor(black, 0);
    ao.depthCopyPass!.material.uniforms.depthTexture!.value = ao.depthTexture;
    const draw = (target: THREE.WebGLRenderTarget, objects: readonly THREE.Object3D[], layer: number): void => {
      renderer.setRenderTarget(target);
      renderer.clear(true, true, true);
      if (objects.length === 0) return;
      ao.depthCopyPass!.render(renderer);
      for (const o of lights) o.layers.enable(layer);
      // double-sided glass is drawn back then front for its colour; coverage does not depend on the order, so one draw does
      for (const o of objects) { o.layers.enable(layer); const m = (o as THREE.Mesh).material as THREE.Material; if (!m.forceSinglePass) { m.forceSinglePass = true; singled.push(m); } }
      camera.layers.set(layer);
      renderer.render(scene, camera);
      for (const o of lights) o.layers.disable(layer);
      for (const o of objects) o.layers.disable(layer);
      for (const m of singled) m.forceSinglePass = false;
      singled.length = 0;
    };
    draw(ao.transparencyRenderTargetDWFalse!, glass, GLASS_LAYER);
    if (depthGlass.length > 0 || !depthMaskEmpty) {
      draw(ao.transparencyRenderTargetDWTrue!, depthGlass, DEPTH_GLASS_LAYER);
      depthMaskEmpty = depthGlass.length === 0;
    }
    camera.layers.mask = cameraLayers;
    renderer.setClearColor(clearColor, alpha);
    renderer.autoClearDepth = autoClearDepth;
    scene.background = background;
    scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
  };
}
