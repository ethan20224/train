import * as THREE from 'three';
import { ROOM_PROXY } from './roomProxy';

/**
 * Interior-mapped windows (Phase 2 Task 3): every pane is opaque and shows a lit room behind it with true parallax.
 *
 * Per vertex the window geometry carries `aRoom` = (u, v, w, h): the fragment's position inside its opening in metres
 * (u along the train, v up the flank / across the roof) and the opening's size, and `aRoom2` = (seed, depth); a negative seed marks an open doorway (room only, no glass reflection). Long
 * openings (the Deck-1 ribbon, curtain walls) are split into ~3.6 m cells in the shader. In each cell the view ray is
 * intersected with a virtual box room (cell width x opening height x depth) and the hit point, normalised, indexes the
 * room-proxy cubemap. A per-cell hash turns the room by 0/90/180/270 deg, sets the lamp level (0.3-1.0) and half-draws
 * a curtain in 15 % of cells. The room is added under the glass's own (Fresnel-weighted) reflection, so it glows
 * from the platform and the reflections still read at grazing angles.
 */
export interface InteriorMappingOptions {
  /** Default room depth (m) where a vertex carries none. */
  roomDepth: number;
  /** Brightness of the rooms. */
  gain?: number;
}

export function applyInteriorMapping(glass: THREE.MeshPhysicalMaterial, cube: THREE.CubeTexture, opts: InteriorMappingOptions): THREE.MeshPhysicalMaterial {
  const m = glass.clone();
  m.name = 'flagshipWindows';
  m.transparent = false;
  m.depthWrite = true;
  m.opacity = 1;
  const uniforms = {
    uRoomCube: { value: cube },
    uRoomGain: { value: opts.gain ?? 1.0 },
    uRoomDepth: { value: opts.roomDepth },
    uRoomHalf: { value: new THREE.Vector3(ROOM_PROXY.w / 2, ROOM_PROXY.h / 2, ROOM_PROXY.d / 2) },
  };
  m.userData.roomUniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aRoom;
        attribute vec2 aRoom2;
        varying vec4 vRoom;
        varying vec2 vRoom2;
        varying vec3 vTanZ;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vRoom = aRoom;
        vRoom2 = aRoom2;
        vTanZ = normalize(mat3(modelViewMatrix) * vec3(0.0, 0.0, 1.0));`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform samplerCube uRoomCube;
        uniform float uRoomGain;
        uniform float uRoomDepth;
        uniform vec3 uRoomHalf;
        varying vec4 vRoom;
        varying vec2 vRoom2;
        varying vec3 vTanZ;
        float roomHash(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (vRoom.z > 0.0) {
          vec3 N = normalize(normal);
          vec3 Vd = normalize(-vViewPosition); // camera -> fragment
          if (dot(N, Vd) > 0.0) N = -N; // face the viewer
          vec3 T = normalize(vTanZ - N * dot(vTanZ, N));
          vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          bool roof = abs(dot(N, upV)) > 0.7;
          vec3 B = roof ? normalize(cross(N, T)) : normalize(upV - N * dot(upV, N) - T * dot(upV, T));
          if (!roof && dot(B, upV) < 0.0) B = -B;
          vec3 r = vec3(dot(Vd, T), dot(Vd, B), dot(Vd, N));
          r = sign(r) * max(abs(r), vec3(1e-4));
          // cells along the opening
          float w = vRoom.z;
          float nCell = max(1.0, floor(w / 3.6 + 0.5));
          float cw = w / nCell;
          float idx = min(nCell - 1.0, floor(vRoom.x / cw));
          float seed = roomHash(abs(vRoom2.x) * 17.0 + idx * 3.7);
          float D = vRoom2.y > 0.0 ? vRoom2.y : uRoomDepth;
          vec3 size = vec3(cw, vRoom.w, D);
          vec3 p = vec3(vRoom.x - idx * cw, vRoom.y, 0.0);
          vec3 bmin = vec3(0.0, 0.0, -D);
          vec3 bmax = vec3(size.xy, 0.0);
          vec3 t1 = (bmin - p) / r;
          vec3 t2 = (bmax - p) / r;
          vec3 tf = max(t1, t2);
          float t = min(min(tf.x, tf.y), tf.z);
          vec3 hit = p + r * t;
          vec3 c = vec3(size.xy * 0.5, -D * 0.5);
          vec3 n = (hit - c) / (vec3(size.xy, D) * 0.5);
          // turn the room by 0/90/180/270 deg (about its vertical axis)
          float yaw = floor(roomHash(seed * 5.1) * 4.0);
          vec3 q = roof ? vec3(n.x, n.z, n.y) : n;
          if (yaw == 1.0) q.xz = vec2(-q.z, q.x);
          else if (yaw == 2.0) q.xz = -q.xz;
          else if (yaw == 3.0) q.xz = vec2(q.z, -q.x);
          vec3 room = textureCube(uRoomCube, q * uRoomHalf).rgb;
          bool doorway = vRoom2.x < 0.0;
          float lamp = doorway ? 1.0 : mix(0.3, 1.0, roomHash(seed * 9.3));
          room *= lamp;
          // a half-drawn curtain in 15 % of the cells (fabric with soft folds on one side)
          float cu = (vRoom.x - idx * cw) / cw;
          if (!roof && !doorway && roomHash(seed * 2.9) < 0.15) {
            float side = roomHash(seed * 4.4) < 0.5 ? cu : 1.0 - cu;
            float edge = smoothstep(0.42, 0.38, side);
            float folds = 0.75 + 0.25 * sin((vRoom.x - idx * cw) * 38.0);
            vec3 fabric = vec3(0.62, 0.48, 0.32) * (0.25 + 0.45 * lamp) * folds;
            room = mix(room, fabric, edge);
          }
          float nv = clamp(-dot(N, Vd), 0.0, 1.0);
          float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
          // a negative seed marks an open doorway (no glass in front): the room alone, no reflection
          gl_FragColor.rgb = doorway ? room * uRoomGain : room * uRoomGain * (1.0 - F) + gl_FragColor.rgb;
          gl_FragColor.a = 1.0;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'flagshipInteriorMappedWindows';
  return m;
}
