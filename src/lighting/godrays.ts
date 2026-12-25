import * as THREE from 'three';
import { Effect, EffectAttribute, Pass, BlendFunction } from 'postprocessing';
import { hallVersion } from '../core/hallVersion';
import { BALCONY, CONCOURSE, OCULUS, SHED, STAIR, VAULT } from '../layout';
import { FLOOR_POLISH, HALL_CAPTURE, HALL_ROOM_GLSL } from './hallEnv';
import { SUN_COLOR, SUN_DIR, sunShadowTexture, lookShared } from './shared';

/**
 * Volumetric god rays by ray-marching the sun's own static shadow map.
 *
 * Instead of hand-built shaft meshes, every half-resolution pixel marches from the camera to the scene depth and
 * asks the sun shadow map (the same one that lights the floor) "is this point of air in direct sun?". The window
 * openings, mullions, columns, vault and roof glazing therefore carve the beams exactly where the sun pools land,
 * shafts are depth-softened by construction (the march stops at geometry), and they are cheap: one 1/4-pixel pass,
 * 26 taps. A depth-aware (bilateral) composite adds the result to the HDR frame before bloom.
 *
 * The same pass carries the Grand Hall's floor reflections in a second attachment: pixels whose world position lies on the polished
 * floor (or the balcony deck) mirror their view ray and follow it through the depth buffer to the kiosk, columns, lamps or, at the
 * end of the ray, the wall, window or vault. What the ray finds replaces the hall capture the floor material already reflects
 * (the difference is stored), so anything off screen quietly falls back to the capture. No scene redraw.
 *
 * GodRayPass       : renders scattering + reflections into its own half-res MRT (needsSwap = false, input untouched).
 * GodRayComposite  : Effect that upsamples both bilaterally against the full-res depth and adds them.
 */

/** Beam look per hall version: the original's soft haze, or the restored hall's clear side-lit shafts. */
const GRAND = hallVersion === 'grand';
const BEAMS = GRAND ? { intensity: 0.2, g: 0.6, forward: 0.38, shed: 0.23 } : { intensity: 0.1, g: 0.62, forward: 0.55, shed: 0.55 };
const STEPS = 26;
const REFLECT_STEPS = 22;

const VERT = /* glsl */ `
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
  precision highp float;
  layout(location = 0) out vec4 outVolume;
  layout(location = 1) out vec4 outReflect;
  uniform sampler2D tDepth;
  uniform sampler2DShadow uShadow;
  uniform mat4 uShadowMatrix;
  uniform mat4 uProjInv;
  uniform mat4 uCamWorld;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;      // toward the sun
  uniform vec3 uSunColor;
  uniform float uTime;
  uniform float uMaxDist;
  uniform float uDensity;
  uniform float uIntensity;
  uniform float uNear;
  uniform float uFar;
  uniform sampler2D tScene;
  uniform samplerCube tHall;
  uniform mat4 uViewProj;
  uniform float uReflect;
  uniform float uFogDensity;
  in vec2 vUv;
  ${HALL_ROOM_GLSL}

  const vec3 WMIN = vec3(${(CONCOURSE.xMin - 2).toFixed(1)}, -3.0, ${(CONCOURSE.zMin - 0.5).toFixed(1)});
  const vec3 WMAX = vec3(${(SHED.xMax + 2).toFixed(1)}, ${(VAULT.crownY + 2).toFixed(1)}, ${(SHED.zMax + 2).toFixed(1)});

  vec3 worldAt(vec2 uv, float d) {
    vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    v /= v.w;
    return (uCamWorld * v).xyz;
  }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float hgPhase(float c, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (12.566371 * pow(1.0 + g2 - 2.0 * g * c, 1.5));
  }
  float haze(vec3 p, float t) {
    // Slowly drifting low-frequency density: cheap sine-product noise (no hashing, no textures).
    float a = sin(p.x * 0.21 + p.z * 0.09 + t * 0.045) + sin(p.y * 0.33 - p.z * 0.14 + t * 0.037);
    float b = sin(p.x * 0.53 - p.y * 0.41 + t * 0.06) * sin(p.z * 0.37 + t * 0.03);
    return clamp(0.9 + 0.14 * a + 0.1 * b, 0.4, 1.4);
  }

  float linZ(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }

  /** Share of the environment the floor material shows at this angle (split-sum fit; F0 and roughness of hallKit's floor). */
  float floorSpecular(float NoV) {
    vec4 r = ${FLOOR_POLISH.roughness.toFixed(3)} * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
    vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
    return ${FLOOR_POLISH.f0.toFixed(4)} * ab.x + ab.y;
  }

  /** Reflection seen in the polished floor at world point P (rd = view ray), minus the capture the material already shows. */
  vec3 floorReflection(vec3 P, vec3 rd, float dist) {
    vec3 R = vec3(rd.x, -rd.y, rd.z);
    float L = hallRoomHit(P, R);
    vec4 c0 = uViewProj * vec4(P + R * 0.02, 1.0), c1 = uViewProj * vec4(P + R * L, 1.0);
    if (c1.w <= uNear) return vec3(0.0);
    vec3 a = vec3(c0.xy / c0.w * 0.5 + 0.5, 1.0) , b = vec3(c1.xy / c1.w * 0.5 + 0.5, 1.0);
    float k0 = 1.0 / c0.w, k1 = 1.0 / c1.w;
    // stop where the ray leaves the screen
    vec2 dir = b.xy - a.xy;
    vec2 lim = (step(vec2(0.0), dir) - a.xy) / (sign(dir) * max(abs(dir), 1e-5));
    float sMax = min(1.0, min(lim.x, lim.y));
    float prev = 0.0, hit = -1.0;
    float zPrev = c0.w;
    for (int i = 1; i <= ${REFLECT_STEPS}; i++) {
      float s = sMax * pow(float(i) / ${REFLECT_STEPS}.0, 1.25);
      float zr = 1.0 / mix(k0, k1, s);
      float zs = linZ(texture(tDepth, mix(a.xy, b.xy, s)).r);
      // height of the ray above the floor here: below a few centimetres the depth buffer only shows the floor itself
      float up = R.y * L * (zr - c0.w) / max(c1.w - c0.w, 1e-3);
      if (up > 0.05 + 0.002 * dist && zs < zr - 0.02 && zs > zPrev - 0.9 - 0.02 * zr) { hit = s; break; }
      prev = s; zPrev = zr;
    }
    float conf = 1.0;
    if (hit > 0.0) {
      float lo = prev, hi = hit;
      for (int i = 0; i < 5; i++) {
        float m = 0.5 * (lo + hi);
        if (linZ(texture(tDepth, mix(a.xy, b.xy, m)).r) < 1.0 / mix(k0, k1, m) - 0.02) hi = m; else lo = m;
      }
      hit = hi;
    } else {
      if (sMax < 0.999) return vec3(0.0);
      // nothing in the way: the ray ends on the room itself, unless something nearer to the eye hides that point
      if (linZ(texture(tDepth, b.xy).r) < c1.w - 3.5) return vec3(0.0);
      hit = 1.0;
    }
    vec2 h = mix(a.xy, b.xy, hit);
    vec2 e = min(h, 1.0 - h);
    conf *= smoothstep(0.0, 0.07, e.x) * smoothstep(0.0, 0.1, e.y);
    if (conf <= 0.0) return vec3(0.0);
    // polished, not perfect: the image softens (mostly along the ray) as the reflected point gets further from the floor
    vec2 bl = vec2(0.0012, 0.0045) * (0.35 + clamp(hit * L * 0.05, 0.0, 1.6));
    vec3 refl = 0.36 * texture(tScene, h).rgb + 0.2 * texture(tScene, h + vec2(0.0, bl.y)).rgb + 0.2 * texture(tScene, h - vec2(0.0, bl.y)).rgb
      + 0.12 * texture(tScene, h + bl).rgb + 0.12 * texture(tScene, h - bl).rgb;
    refl = min(refl, vec3(6.0));
    // a coarse mip matches the blur of the material's filtered lookup; the clamp keeps a lamp in the capture from punching a black hole
    vec3 cap = min(textureLod(tHall, normalize(P + R * L - vec3(${HALL_CAPTURE.map((n) => n.toFixed(2)).join(', ')})), 2.5).rgb, vec3(1.6));
    float F = floorSpecular(clamp(-rd.y, 0.0, 1.0));
    return (refl - cap) * (F * conf * exp(-dist * dist * uFogDensity * uFogDensity));
  }

  void main() {
    float d = texture(tDepth, vUv).r;
    vec3 farP = worldAt(vUv, 0.9999);
    vec3 rd = normalize(farP - uCamPos);
    float sceneDist = d < 0.99999 ? length(worldAt(vUv, d) - uCamPos) : 1e5;
    float viewZ = d < 0.99999 ? uNear * uFar / (uFar - d * (uFar - uNear)) : uFar;
    float L = min(sceneDist, uMaxDist);

    float cosT = dot(rd, uSunDir);
    float phase = mix(0.0796, hgPhase(cosT, ${BEAMS.g.toFixed(3)}), ${BEAMS.forward.toFixed(3)});

    float j = ign(gl_FragCoord.xy);
    vec3 acc = vec3(0.0);
    float T = 1.0;
    float prevT = 0.0;
    for (int i = 0; i < ${STEPS}; i++) {
      float u = (float(i) + j) / ${STEPS}.0;
      float t = L * pow(u, 1.55);
      float dt = max(t - prevT, 0.0);
      prevT = t;
      vec3 p = uCamPos + rd * t;
      // Only the building volume holds visible sunlit haze (outside is sky; fog handles distance).
      vec3 inb = step(WMIN, p) * step(p, WMAX);
      float inside = inb.x * inb.y * inb.z;
      if (inside > 0.5) {
        vec4 sc = uShadowMatrix * vec4(p, 1.0);
        vec3 s = sc.xyz / sc.w;
        float lit = texture(uShadow, vec3(s.xy, s.z - 0.0003));
        float zone = mix(1.9, ${BEAMS.shed.toFixed(3)}, smoothstep(96.0, 112.0, p.z)); // dusty concourse, airier shed
        // clear air around the eye: shafts read across the hall instead of veiling the whole view when you stand in one
        float dens = uDensity * zone * haze(p, uTime) * exp(-max(p.y, 0.0) * 0.022)${GRAND ? ' * mix(0.12, 1.0, max(smoothstep(4.0, 26.0, t), step(104.0, p.z)))' : ''};
        acc += uSunColor * (lit * dens * phase * dt) * T;
        T *= exp(-dens * 0.012 * dt);
      }
    }
    outVolume = vec4(acc * uIntensity, viewZ);

    outReflect = vec4(0.0);
    if (uReflect > 0.0 && d < 0.99999 && rd.y < -0.004) {
      // meet the floor planes exactly (a half-resolution depth sample is off by centimetres at grazing angles), then ask the depth buffer
      float tDeck = (uCamPos.y - ${BALCONY.topY.toFixed(1)}) / -rd.y, tHallF = uCamPos.y / -rd.y;
      float t = tDeck > 0.0 && abs(tDeck - sceneDist) < 0.02 * sceneDist + 0.02 ? tDeck : tHallF;
      float near = 0.02 * sceneDist + 0.02;
      vec3 P = uCamPos + rd * t;
      bool hall = t == tHallF && abs(t - sceneDist) < near && P.z > ${(BALCONY.zMax + 0.1).toFixed(2)} && P.z < ${CONCOURSE.zMax.toFixed(1)} && abs(P.x) < 29.55
        && distance(P.xz, vec2(${OCULUS.cx.toFixed(1)}, ${OCULUS.cz.toFixed(1)})) > ${OCULUS.curbOuterR.toFixed(2)} // the oculus, its gangway and the disc keep their own finish
        && !(abs(P.x) < 1.52 && ((P.z > ${(STAIR.zMax - 0.4).toFixed(2)} && P.z < 44.95) || (P.z > 55.05 && P.z < 64.15) || (P.z > 83.85 && P.z < 88.05)));
      bool deck = t == tDeck && P.z > 0.7 && P.z < 7.3 && !(${GRAND ? 'abs(P.x) < 1.56 && P.z > 0.25' : 'abs(P.x) < 1.52 && P.z > 6.95'});
      if (hall || deck) outReflect = vec4(uReflect * floorReflection(P, rd, sceneDist), 1.0); // alpha marks polished floor
    }
  }
`;

export class GodRayPass extends Pass {
  readonly target: THREE.WebGLRenderTarget;
  readonly uniforms: Record<string, THREE.IUniform>;
  private readonly camera3: THREE.PerspectiveCamera;
  private time = 0;
  private scale = 0.5;
  private cleared = false;

  constructor(camera: THREE.PerspectiveCamera) {
    super('GodRayPass');
    this.camera3 = camera;
    this.needsSwap = false;
    this.needsDepthTexture = true;
    this.target = new THREE.WebGLRenderTarget(512, 288, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
      count: 2,
    });
    this.target.texture.name = 'GodRays.volume';
    this.target.textures[1]!.name = 'GodRays.floorReflection';
    this.uniforms = {
      tDepth: { value: null },
      uShadow: { value: null },
      uShadowMatrix: { value: new THREE.Matrix4() },
      uProjInv: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uSunDir: { value: SUN_DIR.clone() },
      uSunColor: { value: SUN_COLOR.clone() },
      uTime: { value: 0 },
      uMaxDist: { value: 200 },
      uDensity: { value: 1 },
      uIntensity: { value: BEAMS.intensity },
      uNear: { value: 0.1 },
      uFar: { value: 3000 },
      tScene: { value: null },
      tHall: { value: null },
      uViewProj: { value: new THREE.Matrix4() },
      uReflect: { value: 0 },
      uFogDensity: { value: 0.0048 },
    };
    this.fullscreenMaterial = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
    });
  }

  get texture(): THREE.Texture {
    return this.target.texture;
  }
  get reflectionTexture(): THREE.Texture {
    return this.target.textures[1]!;
  }

  /** Overall strength (HDR scale of the scattered sunlight). */
  set intensity(v: number) {
    (this.uniforms.uIntensity as THREE.IUniform<number>).value = v;
  }
  get intensity(): number {
    return (this.uniforms.uIntensity as THREE.IUniform<number>).value;
  }

  override setDepthTexture(depthTexture: THREE.Texture): void {
    (this.uniforms.tDepth as THREE.IUniform).value = depthTexture;
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(Math.max(1, Math.ceil(width * this.scale)), Math.max(1, Math.ceil(height * this.scale)));
  }

  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, _output: THREE.WebGLRenderTarget, dt = 0): void {
    const u = this.uniforms;
    const tex = sunShadowTexture();
    const sun = lookShared.sun;
    if (!tex || !sun || !(u.tDepth as THREE.IUniform).value) {
      if (!this.cleared) {
        const prev = renderer.getClearColor(new THREE.Color());
        const prevA = renderer.getClearAlpha();
        renderer.setRenderTarget(this.target);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, false, false);
        renderer.setClearColor(prev, prevA);
        this.cleared = true;
      }
      return;
    }
    this.cleared = false;
    this.time += dt;
    const cam = this.camera3;
    (u.uShadow as THREE.IUniform).value = tex;
    ((u.uShadowMatrix as THREE.IUniform).value as THREE.Matrix4).copy(sun.shadow.matrix);
    ((u.uProjInv as THREE.IUniform).value as THREE.Matrix4).copy(cam.projectionMatrixInverse);
    ((u.uCamWorld as THREE.IUniform).value as THREE.Matrix4).copy(cam.matrixWorld);
    ((u.uCamPos as THREE.IUniform).value as THREE.Vector3).setFromMatrixPosition(cam.matrixWorld);
    (u.uTime as THREE.IUniform).value = this.time;
    (u.uNear as THREE.IUniform).value = cam.near;
    (u.uFar as THREE.IUniform).value = cam.far;
    const hall = lookShared.hallCube;
    (u.tScene as THREE.IUniform).value = input.texture;
    (u.tHall as THREE.IUniform).value = hall;
    (u.uReflect as THREE.IUniform).value = hall && lookShared.floorReflections ? 1 : 0;
    ((u.uViewProj as THREE.IUniform).value as THREE.Matrix4).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
  }

  override dispose(): void {
    this.target.dispose();
    super.dispose();
  }
}

/** Original hall: plain bilateral upsample of the volume. */
const COMPOSITE_CLASSIC = /* glsl */ `
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        ivec2 sz = textureSize(tVol, 0);
        vec2 pos = uv * vec2(sz) - 0.5;
        ivec2 b = ivec2(floor(pos));
        vec2 f = fract(pos);
        float zFull = linZ(readDepth(uv));
        vec3 acc = vec3(0.0);
        float wsum = 0.0;
        for (int k = 0; k < 4; k++) {
          ivec2 o = ivec2(k & 1, k >> 1);
          vec4 s = texelFetch(tVol, clamp(b + o, ivec2(0), sz - 1), 0);
          float wb = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y);
          float wd = 1.0 / (0.0015 + abs(s.a - zFull) / (0.05 * zFull + 0.15));
          float w = wb * wd + 1e-5;
          acc += s.rgb * w;
          wsum += w;
        }
        outputColor = vec4(inputColor.rgb + acc / wsum, inputColor.a);
      }`;
/** Restored hall: nine-tap upsample (its stronger beams would show the march's jitter otherwise) plus the floor reflections. */
const COMPOSITE_GRAND = /* glsl */ `
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        ivec2 sz = textureSize(tVol, 0);
        vec2 pos = uv * vec2(sz) - 0.5;
        ivec2 b = ivec2(floor(pos + 0.5)) - 1;
        vec2 f = pos - vec2(b) - 1.0;
        float zFull = linZ(readDepth(uv));
        vec3 acc = vec3(0.0), ref = vec3(0.0);
        float wsum = 0.0, rsum = 1e-6;
        bool polished = texelFetch(tRef, clamp(b + 1, ivec2(0), sz - 1), 0).a > 0.5;
        // nine taps: a 3x3 block averages out the march's per-pixel jitter
        for (int k = 0; k < 9; k++) {
          ivec2 o = ivec2(k % 3, k / 3);
          ivec2 q = clamp(b + o, ivec2(0), sz - 1);
          vec4 s = texelFetch(tVol, q, 0);
          // flat inside one surface (so the jitter averages out), steep across a silhouette
          float x = (s.a - zFull) / (0.05 * zFull + 0.15);
          float wd = 1.0 / (0.05 + 4.0 * x * x);
          // volume: a plain box (interleaved gradient noise sums to a constant over any 3x3 block); reflection: a tent, to stay crisp
          float w = wd + 1e-5;
          acc += s.rgb * w;
          wsum += w;
          if (polished) {
            vec2 dc = abs(vec2(o) - 1.0 - f);
            float r = max(0.0, 1.5 - dc.x) * max(0.0, 1.5 - dc.y) * w;
            ref += texelFetch(tRef, q, 0).rgb * r;
            rsum += r;
          }
        }
        outputColor = vec4(max(inputColor.rgb + ref / rsum, inputColor.rgb * 0.3) + acc / wsum, inputColor.a);
      }`;

/** Depth-aware upsample of the half-res volume, added to the HDR frame (so the beams can still bloom). */
export class GodRayComposite extends Effect {
  private readonly pass: GodRayPass;
  private readonly cam: THREE.PerspectiveCamera;

  constructor(pass: GodRayPass, camera: THREE.PerspectiveCamera) {
    super(
      'GodRayComposite',
      /* glsl */ `
      uniform sampler2D tVol;
      uniform sampler2D tRef;
      uniform float uNearC;
      uniform float uFarC;
      float linZ(float d) { return d >= 0.99999 ? uFarC : uNearC * uFarC / (uFarC - d * (uFarC - uNearC)); }
      ${GRAND ? COMPOSITE_GRAND : COMPOSITE_CLASSIC}`,
      {
        blendFunction: BlendFunction.NORMAL,
        attributes: EffectAttribute.DEPTH,
        uniforms: new Map<string, THREE.Uniform>([
          ['tVol', new THREE.Uniform(pass.texture)],
          ['tRef', new THREE.Uniform(pass.reflectionTexture)],
          ['uNearC', new THREE.Uniform(camera.near)],
          ['uFarC', new THREE.Uniform(camera.far)],
        ]),
      },
    );
    this.pass = pass;
    this.cam = camera;
  }

  override update(): void {
    (this.uniforms.get('tVol') as THREE.Uniform).value = this.pass.texture;
    (this.uniforms.get('tRef') as THREE.Uniform).value = this.pass.reflectionTexture;
    (this.uniforms.get('uNearC') as THREE.Uniform).value = this.cam.near;
    (this.uniforms.get('uFarC') as THREE.Uniform).value = this.cam.far;
  }
}
