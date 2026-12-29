import * as THREE from 'three';
import type { FrameInfo } from '../../../core/types';
import { FLAGSHIP_TRACK, TRACKS } from '../../../layout';
import { trainControl } from '../../../trains/scheduler';
import { NO_HALL_CAPTURE } from '../../../lighting/hallEnv';
import { splitFlapRowChars, type PlatformBoardTier, type SplitFlapCanvas, type SplitFlapEntry } from './textures';

/**
 * Living motion for the Restored Grandeur upstairs platforms:
 * 1. Gentle botanical draft sway on palm fronds, olive canopies, and cypresses, smoothly intensifying
 *    past the shed roof edge (z = 360) where the open golden-hour breeze meets the promenade.
 * 2. Delicate rising sunlit steam plumes at the Departure Terrace teapot, Coffee Cart espresso urn,
 *    and Porter's Booth copper kettle (single draw call, 3 angled ribbons per anchor).
 * 3. Live per-platform mechanical split-flap departure board redraw/flutter synced to
 *    `trainControl.trackStates()`, firing an optional positional click callback when flapping starts.
 */

export interface SwayControl {
  update(time: number): void;
}

/**
 * Chains a subtle vertex-shader wind sway onto a botanical MeshStandardMaterial.
 * Safe to stack with `tagHallEnv` (preserves prior `onBeforeCompile` + `customProgramCacheKey`).
 * Supports regular and instanced meshes.
 */
export function applyPlatformFoliageSway(mat: THREE.MeshStandardMaterial): SwayControl {
  const uSwayTime = { value: 0 };
  const prevCompile = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);

  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile(shader, renderer);
    shader.uniforms.uPlatSwayTime = uSwayTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uPlatSwayTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vec3 gpOrigin = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
#ifdef USE_INSTANCING
  gpOrigin += vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#endif
  float gpPhase = gpOrigin.x * 0.61 + gpOrigin.z * 0.43;
  // Shed ends at z = 360: whisper draft indoors, gentle coastal breeze outdoors toward the Belvedere.
  float gpOutdoor = smoothstep(348.0, 392.0, gpOrigin.z);
  float gpAmp = mix(1.0, 2.35, gpOutdoor);
  float gpTip = smoothstep(0.65, 2.55, position.y);
  float gpReach = smoothstep(0.10, 1.05, length(position.xz));
  float gpWeight = gpTip * (0.55 + 0.45 * gpReach);
  if (gpWeight > 0.0001) {
    float gpX = sin(uPlatSwayTime * 0.92 + gpPhase) * 0.017
              + sin(uPlatSwayTime * 1.73 + gpPhase * 1.6 + position.z * 1.4) * 0.006;
    float gpZ = cos(uPlatSwayTime * 0.78 + gpPhase * 1.19) * 0.013
              + sin(uPlatSwayTime * 1.41 + gpPhase * 0.85 + position.x * 1.2) * 0.005;
    float gpY = sin(uPlatSwayTime * 1.15 + gpPhase * 0.7 + gpReach * 1.5) * 0.004;
    transformed.x += gpX * gpWeight * gpAmp;
    transformed.z += gpZ * gpWeight * gpAmp;
    transformed.y += gpY * gpWeight * gpAmp;
  }`,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey()}|platFoliageSway`;
  mat.needsUpdate = true;

  return {
    update(time: number): void {
      uSwayTime.value = time;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Steam wisps
// ---------------------------------------------------------------------------------------------

export interface SteamAnchor {
  readonly pos: readonly [number, number, number];
  /** Relative plume size (1.0 = teacup, ~1.35 = teapot, ~1.7 = espresso urn, ~1.55 = kettle). */
  readonly scale?: number;
}

export interface PlatformSteamRig {
  object: THREE.Group;
  update(f: FrameInfo): void;
}

const STEAM_VERT = /* glsl */ `
uniform float uTime;
attribute float aPhase;
attribute float aScale;
varying vec2 vUv;
varying float vPhase;
void main() {
  vUv = uv;
  vPhase = aPhase;
  vec3 pos = position;
  float h = clamp(uv.y, 0.0, 1.0);
  float lift = h * h * aScale;
  pos.x += sin(uTime * 0.98 + vPhase * 6.2831 + h * 3.9) * 0.022 * lift;
  pos.z += cos(uTime * 0.81 + vPhase * 4.1317 + h * 3.4) * 0.017 * lift;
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
    p = p * 2.04 + vec2(1.7, 9.2);
    a *= 0.48;
  }
  return s;
}

void main() {
  float h = clamp(vUv.y, 0.0, 1.0);
  float u = vUv.x - 0.5;
  // Curl displacement bends the thin core into delicate drifting vapor ribbons.
  float curl = sin(h * 4.4 - uTime * 0.92 + vPhase * 6.2831) * 0.18 * smoothstep(0.0, 0.55, h);
  float dist = abs(u + curl);
  float width = mix(0.22, 0.62, h);
  float horiz = 1.0 - smoothstep(width * 0.12, width, dist);
  float vert = smoothstep(0.0, 0.24, h) * (1.0 - smoothstep(0.28, 1.0, h));
  float n = fbm(vec2(u * 3.4 + curl * 1.4, h * 2.6 - uTime * 0.36 + vPhase * 7.0));
  float wisp = smoothstep(0.32, 0.84, n);
  float alpha = horiz * vert * wisp * 0.11;
  if (alpha < 0.003) discard;
  vec3 tint = mix(vec3(0.98, 0.94, 0.86), vec3(0.94, 0.88, 0.78), h);
  gl_FragColor = vec4(tint, alpha);
}
`;

export function buildPlatformSteam(anchors: readonly SteamAnchor[]): PlatformSteamRig {
  const object = new THREE.Group();
  object.name = 'grandPlatformSteam';
  object.userData.noCapture = true;
  object.userData.noShadow = true;
  object.userData[NO_HALL_CAPTURE] = true;

  if (anchors.length === 0) {
    return {
      object,
      update(): void {
        /* empty */
      },
    };
  }

  const PLANE_COUNT = 3;
  const SEG_Y = 6;
  const BASE_HEIGHT = 0.36;
  const BASE_W_BOT = 0.055;
  const BASE_W_TOP = 0.17;

  const positions: number[] = [];
  const uvs: number[] = [];
  const phases: number[] = [];
  const scales: number[] = [];
  const indices: number[] = [];

  for (let a = 0; a < anchors.length; a++) {
    const anchor = anchors[a]!;
    const [cx, cy, cz] = anchor.pos;
    const sc = anchor.scale ?? 1.0;
    const seed = (a * 0.371 + Math.abs(cx * 0.11 + cz * 0.07)) % 1;

    for (let p = 0; p < PLANE_COUNT; p++) {
      const ang = (p * Math.PI) / PLANE_COUNT + seed * Math.PI;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const phase = (seed + p * 0.293) % 1;
      const baseVert = positions.length / 3;

      for (let s = 0; s <= SEG_Y; s++) {
        const v = s / SEG_Y;
        const hw = THREE.MathUtils.lerp(BASE_W_BOT, BASE_W_TOP, v) * 0.5 * sc;
        const y = cy + 0.012 + v * BASE_HEIGHT * sc;
        positions.push(cx - dx * hw, y, cz - dz * hw);
        positions.push(cx + dx * hw, y, cz + dz * hw);
        uvs.push(0, v, 1, v);
        phases.push(phase, phase);
        scales.push(sc, sc);
      }

      for (let s = 0; s < SEG_Y; s++) {
        const k = baseVert + s * 2;
        indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geo.setAttribute('aScale', new THREE.Float32BufferAttribute(scales, 1));
  geo.setIndex(indices);

  const uTime = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    name: 'grandPlatformSteamMat',
    uniforms: { uTime },
    vertexShader: STEAM_VERT,
    fragmentShader: STEAM_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'grandPlatformSteamWisps';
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

// ---------------------------------------------------------------------------------------------
// Live Split-Flap Totem Controller (synced to Flagship trainControl.trackStates())
// ---------------------------------------------------------------------------------------------

export const PLATFORM_BOARD_INITIAL: Record<PlatformBoardTier, readonly SplitFlapEntry[]> = {
  FW: [
    { time: '06:55', dest: 'THE FLAGSHIP', plat: 'FW', rem: 'BOARDING' },
    { time: '06:55', dest: 'BOW & LIBRARY', plat: '1-2', rem: 'OPEN' },
    { time: '06:55', dest: 'GROVE & ATRIUM', plat: '6-7', rem: 'BOARDING' },
    { time: '06:55', dest: 'GRAND DINING', plat: '8-9', rem: 'OPEN' },
    { time: '06:55', dest: 'NIGHT LOUNGE', plat: '12', rem: 'EVENING' },
    { time: '06:55', dest: 'STERN TERRACE', plat: '15', rem: 'OPEN' },
  ],
  FE: [
    { time: '06:55', dest: 'THE FLAGSHIP', plat: 'FE', rem: 'BOARDING' },
    { time: '06:55', dest: 'TRUNK ROOM', plat: '7', rem: 'OPEN' },
    { time: '06:55', dest: 'CUSTOMS DESK', plat: 'FE', rem: 'OPEN' },
    { time: '06:55', dest: 'HERITAGE CASE', plat: 'FE', rem: 'ON VIEW' },
    { time: '06:55', dest: 'PORTERS BAY', plat: 'FE', rem: 'READY' },
    { time: '06:55', dest: 'BELVEDERE', plat: 'END', rem: 'SUNSET' },
  ],
  A: [
    { time: '08:12', dest: 'ELSEWHERE', plat: '1', rem: 'BOARDING' },
    { time: '08:20', dest: 'HOLLOW BAY', plat: '2', rem: 'ON TIME' },
    { time: '09:05', dest: 'ASHGROVE', plat: '1', rem: 'ON TIME' },
    { time: '09:18', dest: 'HALCYON', plat: '2', rem: 'ON TIME' },
    { time: '09:42', dest: 'VESPER FALLS', plat: '1', rem: 'ON TIME' },
    { time: '10:04', dest: 'DUSKHAVEN', plat: '2', rem: 'ON TIME' },
  ],
  C: [
    { time: '08:34', dest: 'THE LAST SUMMER', plat: '3', rem: 'ON TIME' },
    { time: '08:47', dest: 'VESPER FALLS', plat: '4', rem: 'DELAYED' },
    { time: '09:30', dest: 'LANTERN SOUND', plat: '4', rem: 'ON TIME' },
    { time: '09:56', dest: 'PAPER HARBOUR', plat: '3', rem: 'ON TIME' },
    { time: '10:15', dest: 'THE QUIET HOURS', plat: '4', rem: 'SLEEPER' },
    { time: '10:40', dest: 'OLD NOSTALGIA', plat: '3', rem: 'MAIL' },
  ],
};

const FLAP_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const FLAP_DUR = 1.65;

const SISTER_DESTS: Record<'A' | 'C', readonly string[]> = {
  A: ['ELSEWHERE', 'HOLLOW BAY', 'ASHGROVE', 'HALCYON', 'VESPER FALLS', 'DUSKHAVEN', 'MERIDIAN', 'SOMEWHERE ELSE'],
  C: ['THE LAST SUMMER', 'LANTERN SOUND', 'PAPER HARBOUR', 'THE QUIET HOURS', 'OLD NOSTALGIA', 'NOWHERE JUNCTION', 'LOW MERIDIAN', 'THE LONG WAY'],
};

const SISTER_REMARKS = ['ON TIME', 'ON TIME', 'DELAYED', 'SLEEPER'] as const;

const SISTER_TRACK_ROWS: Record<'A' | 'C', ReadonlyArray<{ readonly trackIdx: number; readonly row: number }>> = {
  A: [
    { trackIdx: TRACKS.findIndex((t) => t.platformNumber === 1), row: 0 },
    { trackIdx: TRACKS.findIndex((t) => t.platformNumber === 2), row: 1 },
  ],
  C: [
    { trackIdx: TRACKS.findIndex((t) => t.platformNumber === 3), row: 0 },
    { trackIdx: TRACKS.findIndex((t) => t.platformNumber === 4), row: 1 },
  ],
};

function trackRemark(trackIdx: number, idleLabel: 'DUE' | 'ON TIME'): string {
  const st = trainControl.trackStates()[trackIdx];
  if (!st || !st.phase) return idleLabel;
  if (st.phase === 'dwell') return 'BOARDING';
  if (st.phase === 'brake' || st.phase === 'cruiseIn') return 'ARRIVING';
  return 'DEPARTED';
}

interface ActiveFlap {
  row: number;
  t0: number;
  from: SplitFlapEntry;
  to: SplitFlapEntry;
  lastFrame: number;
}

export interface PlatformTotemRig {
  canvas: SplitFlapCanvas;
  worldPos: readonly [number, number, number];
  rows: SplitFlapEntry[];
  lastLiveRem: Record<number, string>;
  flap: ActiveFlap | null;
  nextAmbientAt: number;
  lastAmbientRow: number;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface SplitFlapController {
  update(f: FrameInfo): void;
}

export function createSplitFlapController(
  totems: readonly { canvas: SplitFlapCanvas; worldPos: readonly [number, number, number] }[],
  onFlap?: (x: number, y: number, z: number) => void,
): SplitFlapController {
  const rand = seededRand(0x1910cafe);
  const rigs: PlatformTotemRig[] = totems.map((t, idx) => {
    const rows = PLATFORM_BOARD_INITIAL[t.canvas.tier].map((r) => ({ ...r }));
    const lastLiveRem: Record<number, string> = {};
    if (t.canvas.tier === 'FW' || t.canvas.tier === 'FE') {
      lastLiveRem[0] = rows[0]!.rem;
    } else {
      for (const spec of SISTER_TRACK_ROWS[t.canvas.tier]) {
        lastLiveRem[spec.row] = rows[spec.row]!.rem;
      }
    }
    return {
      canvas: t.canvas,
      worldPos: t.worldPos,
      rows,
      lastLiveRem,
      flap: null,
      nextAmbientAt: 20 + idx * 7 + rand() * 10,
      lastAmbientRow: -1,
    };
  });

  return {
    update(f: FrameInfo): void {
      const fsRem = trackRemark(FLAGSHIP_TRACK, 'DUE');

      for (let idx = 0; idx < rigs.length; idx++) {
        const rig = rigs[idx]!;
        const tier = rig.canvas.tier;

        if (!rig.flap) {
          // Flagship totems stay live-synced to track F state
          if ((tier === 'FW' || tier === 'FE') && fsRem !== rig.lastLiveRem[0]) {
            rig.lastLiveRem[0] = fsRem;
            const nextRow: SplitFlapEntry = { ...rig.rows[0]!, rem: fsRem };
            rig.flap = { row: 0, t0: f.time, from: { ...rig.rows[0]! }, to: nextRow, lastFrame: -1 };
            onFlap?.(rig.worldPos[0], rig.worldPos[1], rig.worldPos[2]);
            continue;
          }

          // Sister totems (A: Platforms 1-2, C: Platforms 3-4) live-sync Rows 0 & 1 to T1/T2 and T5/T6
          if (tier === 'A' || tier === 'C') {
            let triggered = false;
            for (const spec of SISTER_TRACK_ROWS[tier]) {
              if (spec.trackIdx < 0) continue;
              const rem = trackRemark(spec.trackIdx, 'ON TIME');
              if (rem !== rig.lastLiveRem[spec.row]) {
                rig.lastLiveRem[spec.row] = rem;
                const cur = rig.rows[spec.row]!;
                rig.flap = {
                  row: spec.row,
                  t0: f.time,
                  from: { ...cur },
                  to: { ...cur, rem },
                  lastFrame: -1,
                };
                onFlap?.(rig.worldPos[0], rig.worldPos[1], rig.worldPos[2]);
                triggered = true;
                break;
              }
            }
            if (triggered) continue;

            // Subtle ambient destination flutter strictly on non-live Rows 2..N
            if (f.time >= rig.nextAmbientAt && rig.rows.length > 2) {
              const span = rig.rows.length - 2;
              let row = 2 + Math.floor(rand() * span);
              if (row === rig.lastAmbientRow) row = 2 + ((row - 2 + 1) % span);
              rig.lastAmbientRow = row;
              const dests = SISTER_DESTS[tier];
              const cur = rig.rows[row]!;
              let nextDest = cur.dest;
              for (let k = 0; k < 6 && nextDest === cur.dest; k++) {
                nextDest = dests[Math.floor(rand() * dests.length)]!;
              }
              const nextRem = SISTER_REMARKS[Math.floor(rand() * SISTER_REMARKS.length)]!;
              rig.flap = {
                row,
                t0: f.time,
                from: { ...cur },
                to: { ...cur, dest: nextDest, rem: nextRem },
                lastFrame: -1,
              };
              onFlap?.(rig.worldPos[0], rig.worldPos[1], rig.worldPos[2]);
            }
          }
          continue;
        }

        const elapsed = f.time - rig.flap.t0;
        const frameIdx = Math.floor(elapsed * 16);
        if (frameIdx === rig.flap.lastFrame && elapsed < FLAP_DUR) continue;
        rig.flap.lastFrame = frameIdx;

        const fromChars = splitFlapRowChars(rig.flap.from);
        const toChars = splitFlapRowChars(rig.flap.to);
        const chars: string[] = [];
        for (let i = 0; i < fromChars.length; i++) {
          const settle = 0.24 + (i / Math.max(1, fromChars.length - 1)) * (FLAP_DUR - 0.42);
          if (elapsed >= settle) chars.push(toChars[i]!);
          else if (elapsed < 0.08) chars.push(fromChars[i]!);
          else {
            const h = Math.imul((i + idx * 19) * 2654435761 + frameIdx * 40503, 2246822519) >>> 0;
            chars.push(fromChars[i] === ' ' && toChars[i] === ' ' ? ' ' : FLAP_CHARS[h % FLAP_CHARS.length]!);
          }
        }
        rig.canvas.drawRow(rig.flap.row, chars, elapsed >= FLAP_DUR - 0.2 ? rig.flap.to : rig.flap.from);
        rig.canvas.markDirty();

        if (elapsed >= FLAP_DUR) {
          rig.rows[rig.flap.row] = rig.flap.to;
          rig.canvas.drawRow(rig.flap.row, null, rig.flap.to);
          rig.canvas.markDirty();
          rig.flap = null;
          rig.nextAmbientAt = f.time + 24 + rand() * 14;
        }
      }
    },
  };
}
