import * as THREE from 'three';
import type { FrameInfo } from '../../core/types';
import { NO_HALL_CAPTURE } from '../../lighting/hallEnv';

/**
 * Subtle living motion for the Restored Grandeur main hall:
 * 1. Whisper-gentle interior air-draft sway on potted palm fronds and bay leaves.
 * 2. Delicate warm sunlit espresso steam wisps rising above café cups.
 */

export interface SwayControl {
  update(time: number): void;
}

/**
 * Injects a subtle vertex-shader draft sway into a botanical MeshStandardMaterial.
 * Chained safely via `onBeforeCompile` + `customProgramCacheKey` so existing hooks
 * (e.g. `tagHallEnv`) remain intact. Supports both regular and instanced meshes,
 * using each plant's world origin as a deterministic phase offset so fronds sway
 * gently out of sync (~5.5–7 s period, ~1.5–2.5 cm tip amplitude).
 */
export function applyPalmDraftSway(mat: THREE.MeshStandardMaterial): SwayControl {
  const uSwayTime = { value: 0 };
  const prevCompile = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);

  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile(shader, renderer);
    shader.uniforms.uSwayTime = uSwayTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSwayTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vec3 gmSwayOrigin = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
#ifdef USE_INSTANCING
  gmSwayOrigin += vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#endif
  float gmPhase = gmSwayOrigin.x * 0.73 + gmSwayOrigin.z * 0.51;
  float gmTip = smoothstep(0.85, 2.85, position.y);
  float gmReach = smoothstep(0.15, 1.15, length(position.xz));
  float gmWeight = gmTip * (0.65 + 0.35 * gmReach);
  if (gmWeight > 0.0001) {
    float gmSwayX = sin(uSwayTime * 0.96 + gmPhase) * 0.018
                  + sin(uSwayTime * 1.68 + gmPhase * 1.7 + position.z * 1.3) * 0.005;
    float gmSwayZ = cos(uSwayTime * 0.81 + gmPhase * 1.23) * 0.014
                  + sin(uSwayTime * 1.44 + gmPhase * 0.9 + position.x * 1.1) * 0.004;
    float gmSwayY = sin(uSwayTime * 1.12 + gmPhase * 0.7 + gmReach * 1.6) * 0.005;
    transformed.x += gmSwayX * gmWeight;
    transformed.z += gmSwayZ * gmWeight;
    transformed.y += gmSwayY * gmWeight;
  }`,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey()}|palmDraftSway`;
  mat.needsUpdate = true;

  return {
    update(time: number): void {
      uSwayTime.value = time;
    },
  };
}

export interface CafeSteamRig {
  object: THREE.Group;
  update(f: FrameInfo): void;
}

const STEAM_VERT = /* glsl */ `
uniform float uTime;
attribute float aPhase;
varying vec2 vUv;
varying float vPhase;
void main() {
  vUv = uv;
  vPhase = aPhase;
  vec3 pos = position;
  // Soft lateral drift grows smoothly as the plume rises above the cup rim.
  float h = clamp(uv.y, 0.0, 1.0);
  float lift = h * h;
  pos.x += sin(uTime * 0.95 + vPhase * 6.2831 + h * 3.8) * 0.018 * lift;
  pos.z += cos(uTime * 0.78 + vPhase * 4.1317 + h * 3.2) * 0.014 * lift;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const STEAM_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vPhase;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.52;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.48;
  }
  return s;
}

void main() {
  float h = clamp(vUv.y, 0.0, 1.0);
  float u = vUv.x - 0.5;

  // Curl displacement bends the thin core into delicate rising ribbons.
  float curl = sin(h * 5.2 - uTime * 1.15 + vPhase * 6.2831) * 0.14 * smoothstep(0.0, 0.5, h);
  float dist = abs(u + curl);
  float width = mix(0.20, 0.46, h);
  float horiz = 1.0 - smoothstep(width * 0.18, width, dist);

  // Soft vertical envelope: clear off the cup rim, dissolving quietly into air.
  float vert = smoothstep(0.0, 0.18, h) * (1.0 - smoothstep(0.32, 1.0, h));

  // Slow upward-advecting wispy breakup.
  float n = fbm(vec2(u * 3.8 + curl * 1.6, h * 3.1 - uTime * 0.42 + vPhase * 7.0));
  float wisp = smoothstep(0.26, 0.78, n);

  float alpha = horiz * vert * wisp * 0.24;
  if (alpha < 0.004) discard;

  // Warm golden-cream tint catching afternoon hall sunbeams.
  vec3 tint = mix(vec3(1.0, 0.96, 0.88), vec3(0.96, 0.90, 0.78), h);
  gl_FragColor = vec4(tint, alpha);
}
`;

/**
 * Builds delicate, multi-angled sunlit steam wisps above each given world cup position.
 * Three thin ribbons rotated 60° apart per cup give smooth parallax from any view with
 * zero billboard popping, packed into a single draw call.
 */
export function buildCafeSteam(cupPositions: ReadonlyArray<readonly [number, number, number]>): CafeSteamRig {
  const object = new THREE.Group();
  object.name = 'grandCafeSteam';
  object.userData.noCapture = true;
  object.userData.noShadow = true;
  object.userData[NO_HALL_CAPTURE] = true;

  if (cupPositions.length === 0) {
    return {
      object,
      update(): void {
        /* empty */
      },
    };
  }

  const PLANE_COUNT = 3;
  const SEG_Y = 6;
  const HEIGHT = 0.36;
  const W_BOT = 0.055;
  const W_TOP = 0.165;

  const positions: number[] = [];
  const uvs: number[] = [];
  const phases: number[] = [];
  const indices: number[] = [];

  for (let c = 0; c < cupPositions.length; c++) {
    const [cx, cy, cz] = cupPositions[c]!;
    const cupSeed = (c * 0.371 + Math.abs(cx * 0.13 + cz * 0.07)) % 1;

    for (let p = 0; p < PLANE_COUNT; p++) {
      const angle = (p * Math.PI) / PLANE_COUNT + cupSeed * Math.PI;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const phase = (cupSeed + p * 0.293) % 1;
      const baseVert = positions.length / 3;

      for (let s = 0; s <= SEG_Y; s++) {
        const v = s / SEG_Y;
        const hw = THREE.MathUtils.lerp(W_BOT, W_TOP, v) * 0.5;
        const y = cy + 0.015 + v * HEIGHT;
        positions.push(cx - dx * hw, y, cz - dz * hw);
        positions.push(cx + dx * hw, y, cz + dz * hw);
        uvs.push(0, v, 1, v);
        phases.push(phase, phase);
      }

      for (let s = 0; s < SEG_Y; s++) {
        const a = baseVert + s * 2;
        indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geo.setIndex(indices);

  const uTime = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    name: 'grandCafeSteamMat',
    uniforms: { uTime },
    vertexShader: STEAM_VERT,
    fragmentShader: STEAM_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'grandCafeSteamWisps';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 3;
  mesh.userData.noCapture = true;
  mesh.userData.noShadow = true;
  mesh.userData[NO_HALL_CAPTURE] = true;
  object.add(mesh);

  return {
    object,
    update(f: FrameInfo): void {
      uTime.value = f.time;
    },
  };
}
