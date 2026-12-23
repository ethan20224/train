// n8ao 2.0.1 ships no type declarations. This declares only the surface used by this project,
// verified against node_modules/n8ao/src/N8AOPostPass.js (configuration proxy keys, setSize, depth handling).
declare module 'n8ao' {
  import type { Camera, Color, DepthTexture, Scene, ShaderMaterial, WebGLRenderer, WebGLRenderTarget } from 'three';
  import type { Pass } from 'postprocessing';

  export interface N8AOConfiguration {
    aoSamples: number;
    aoRadius: number;
    aoTones: number;
    denoiseSamples: number;
    denoiseRadius: number;
    distanceFalloff: number;
    intensity: number;
    denoiseIterations: number;
    renderMode: 0 | 1 | 2 | 3 | 4;
    biasOffset: number;
    biasMultiplier: number;
    color: Color;
    gammaCorrection: boolean;
    screenSpaceRadius: boolean;
    halfRes: boolean;
    depthAwareUpsampling: boolean;
    colorMultiply: boolean;
    transparencyAware: boolean;
    accumulate: boolean;
    neuralDenoise: boolean;
  }

  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: N8AOConfiguration;
    // internals used by src/core/glassMask.ts
    width: number;
    height: number;
    depthTexture: DepthTexture;
    autoDetectTransparency: boolean;
    effectCompositerQuad: FullScreenTriangle;
    copyQuad: FullScreenTriangle;
    depthCopyPass: FullScreenTriangle | null;
    outputTargetInternal: WebGLRenderTarget;
    transparencyRenderTargetDWFalse: WebGLRenderTarget | null;
    transparencyRenderTargetDWTrue: WebGLRenderTarget | null;
    configureEffectCompositer(depthBufferType: number, ortho?: boolean): void;
    renderTransparency(renderer: WebGLRenderer): void;
  }
  interface FullScreenTriangle {
    material: ShaderMaterial;
    render(renderer: WebGLRenderer): void;
  }
}
