import * as THREE from 'three';
import { PLATFORM_END, PLATFORM_SAFETY as PS, TRACKS, platformEdges } from '../../layout';

/** Platform faces carrying an edge strip (index = platformEdges() index; F has one on each of FW / FE). */
const EDGES = platformEdges();

/** x of the glowing strip centre for platform edge e (index into platformEdges()). */
export function edgeLightX(e: number): number {
  const { island: isl, side } = EDGES[e]!;
  return side === 'west' ? isl.xMin + PS.edgeLightInset : isl.xMax - PS.edgeLightInset;
}

const VERT = /* glsl */ `
#include <fog_pars_vertex>
uniform vec4 uCol[${EDGES.length}];
attribute float aEdge;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vUv = uv;
  vCol = uCol[int(aEdge + 0.5)];
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
#include <fog_pars_fragment>
varying vec2 vUv;
varying vec4 vCol;
void main() {
  float c = abs(vUv.x - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.14, 0.24, c);
  float halo = pow(max(0.0, 1.0 - c), 2.2);
  vec3 rgb = vCol.rgb * (core + halo * 0.45 * vCol.a);
  float a = clamp(core + halo * 0.5 * vCol.a, 0.0, 1.0);
  gl_FragColor = vec4(rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const VERT_GRAND = /* glsl */ `
#include <fog_pars_vertex>
uniform vec4 uCol[${EDGES.length}];
attribute float aEdge;
attribute float aKind;
varying vec2 vUv;
varying vec4 vCol;
varying float vKind;
void main() {
  vUv = uv;
  vCol = uCol[int(aEdge + 0.5)];
  vKind = aKind;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG_GRAND = /* glsl */ `
#include <fog_pars_fragment>
varying vec2 vUv;
varying vec4 vCol;
varying float vKind;
void main() {
  float c = abs(vUv.x - 0.5) * 2.0;
  float rgbScale;
  float a;
  if (vKind > 0.5) {
    // Flagship recessed brass channel (0.16 m inner slot sits at c = 0.44 inside the 0.36 m strip):
    // crisp warm champagne-gold filament inside the channel with a faint stone-graze spill outside.
    float slot = 1.0 - smoothstep(0.32, 0.46, c);
    float core = 1.0 - smoothstep(0.14, 0.34, c);
    float spill = pow(max(0.0, 1.0 - c), 3.4) * 0.22;
    rgbScale = core * 1.05 + slot * 0.32 + spill * vCol.a;
    a = clamp(core * 0.92 + slot * 0.28 + spill * vCol.a, 0.0, 1.0);
  } else {
    float core = 1.0 - smoothstep(0.11, 0.20, c);
    float halo = pow(max(0.0, 1.0 - c), 2.8);
    rgbScale = core + halo * 0.32 * vCol.a;
    a = clamp(core * 0.9 + halo * 0.35 * vCol.a, 0.0, 1.0);
  }
  gl_FragColor = vec4(vCol.rgb * rgbScale, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export interface EdgeLight {
  mesh: THREE.Mesh;
  uCol: THREE.Vector4[];
}

/** One mesh (one draw call) holding every edge strip; per-edge colour/intensity lives in a uniform array. */
export function buildEdgeLight(grand = false): EdgeLight {
  const n = EDGES.length;
  const pos = new Float32Array(n * 4 * 3);
  const uv = new Float32Array(n * 4 * 2);
  const edge = new Float32Array(n * 4);
  const kind = grand ? new Float32Array(n * 4) : null;
  const idx: number[] = [];
  const y = grand ? 0.0115 : 0.012;
  for (let k = 0; k < n; k++) {
    const isF = TRACKS[EDGES[k]!.track]!.id === 'F';
    const W = grand ? (isF ? 0.36 : 0.42) : 0.5;
    const x = edgeLightX(k);
    // the strip ends where the island ends (A / C: 379.4, as before; FW / FE run on to their own end)
    const zMax = EDGES[k]!.island.zMax - (PLATFORM_END.endZ - PS.edgeLightZMax);
    const v = [
      [x - W / 2, PS.edgeLightZMin, 0, 0],
      [x + W / 2, PS.edgeLightZMin, 1, 0],
      [x - W / 2, zMax, 0, 1],
      [x + W / 2, zMax, 1, 1],
    ] as const;
    v.forEach(([vx, vz, u, w], i) => {
      pos.set([vx, y, vz], (k * 4 + i) * 3);
      uv.set([u, w], (k * 4 + i) * 2);
      edge[k * 4 + i] = k;
      if (kind) kind[k * 4 + i] = isF ? 1 : 0;
    });
    const b = k * 4;
    idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  if (kind) g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const uCol = Array.from({ length: n }, () => new THREE.Vector4(1, 0.6, 0.25, 0.3));
  const mat = new THREE.ShaderMaterial({
    name: 'platformEdgeLight',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uCol: { value: uCol } }]),
    vertexShader: grand ? VERT_GRAND : VERT,
    fragmentShader: grand ? FRAG_GRAND : FRAG,
    transparent: true,
    depthWrite: false,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'platformEdgeLight';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  mesh.userData.noShadow = true;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return { mesh, uCol };
}
