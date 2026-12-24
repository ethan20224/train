// Meridian Deep metro train model: geometry sets + materials + rig (pure three.js, no DOM, no scene wiring).
// Local frame of one train: +X = travel direction (front), +Y up (rail head at y = 0), Z lateral; origin = train centre,
// so door k sits at x = doorOffsets()[k] (the same offsets the platform screen doors use).
// Four driverless designs (trainDesigns.ts), one per line and a second one on Vesper, on one envelope and one set of door positions. A rig
// can show any of them: it swaps shared per-design geometry and sets plain material values, so it never makes a material or compiles a shader.
// Draw calls per train: <= 10 (9 near, 8 far).
import * as THREE from 'three';
import { farmed } from '../core/farm';
import { WARM, buildDesign, lineOf, type DesignId } from './trainDesigns';
import { applyInteriorLight, createInteriorMaterial, type InteriorLight } from './trainInteriorMaterial';
import { doorOffsets, type LineId } from './tracks';

export type { DesignId };

/** Line accent colours, LINEAR RGB (use with Color.setRGB / THREE.Color(r,g,b)). Ink blue, jade, oxblood. */
export const LINE_COLORS: Record<LineId, readonly [number, number, number]> = {
  meridian: [0.012, 0.075, 0.62],
  vesper: [0.0, 0.62, 0.27],
  halcyon: [0.42, 0.006, 0.02],
};

export interface TrainGeometry {
  body: THREE.BufferGeometry; glass: THREE.BufferGeometry; doorFrame: THREE.BufferGeometry; doorGlass: THREE.BufferGeometry;
  lights: THREE.BufferGeometry; stripe: THREE.BufferGeometry; underframe: THREE.BufferGeometry;
  upholstery: THREE.BufferGeometry; trim: THREE.BufferGeometry; card: THREE.BufferGeometry;
  /** Door centre x offsets (train centre = 0), measured from the door-leaf geometry itself (one per door). */
  doorCentres: number[];
  /** The door offsets the geometry was built from (doorOffsets() at build time). */
  doorOffsets: number[];
}

const cache = new Map<DesignId, TrainGeometry>();
/** The design's geometry, built once and shared by every rig that shows it. */
export function getTrainGeometry(design: DesignId): TrainGeometry {
  const hit = cache.get(design);
  if (hit) return hit;
  const geo = farmed(`train/${design}`, () => trainShapes(design));
  cache.set(design, geo);
  return geo;
}
export function trainShapes(design: DesignId): TrainGeometry {
  const parts = buildDesign(design);
  const dg = parts.doorGlass.build();
  // measure door centres from the door-glass leaf geometry (closed state, one side): cluster vertices by x
  const p = dg.getAttribute('position'), xs: number[] = [];
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) xs.push(p.getX(i));
  xs.sort((a, b) => a - b);
  const doorCentres: number[] = [];
  let lo = xs[0]!, prev = xs[0]!;
  for (let i = 1; i <= xs.length; i++) {
    if (i === xs.length || xs[i]! - prev > 1.0) { doorCentres.push((lo + prev) / 2); lo = xs[i] ?? 0; }
    prev = xs[i] ?? prev;
  }
  return {
    body: parts.body.build(), glass: parts.glass.build(), doorFrame: parts.doorFrame.build(), doorGlass: dg, lights: parts.lights.build(),
    stripe: parts.stripe.build(), underframe: parts.underframe.build(), upholstery: parts.upholstery.build(), trim: parts.trim.build(), card: parts.card.build(),
    doorCentres, doorOffsets: doorOffsets(),
  };
}

// ---- materials ----

export interface TrainSharedMaterials {
  body: THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial; lights: THREE.MeshBasicMaterial;
  underframe: THREE.MeshStandardMaterial;
  /** Seats, poles, floors, linings and signs (trainInteriorMaterial.ts). */
  upholstery: THREE.MeshStandardMaterial;
  /** Interior trim: silver on Meridian, oak on Vesper, bronze on Halcyon, champagne on the classic. */
  trim: THREE.MeshStandardMaterial;
  card: THREE.MeshBasicMaterial;
}
export interface TrainPerTrainMaterials {
  doorFrame: THREE.MeshStandardMaterial; doorGlass: THREE.MeshStandardMaterial; stripe: THREE.MeshStandardMaterial;
  /** Door open amount (0..1) of the train's right (+z) and left (-z) side: drives the leaf slide in the vertex shader. */
  doorUniform: { value: THREE.Vector2 };
}

export interface TunnelUniforms {
  /** 1 when any part of the train is in the cavern or at the mouth -> 0 at >= 120 m inside a bore. */
  uTunnel: { value: number };
  /** (train centre s, entry portal distance portalIn, exit portal distance portalOut). */
  uTrackRange: { value: THREE.Vector3 };
}

/**
 * Chain tunnel-darkness attenuation onto a train material (P4-W, Ruling 32):
 * scales cavern env reflection, direct lighting, emissive interior and headlights smoothly from 1 at the bore
 * mouth down to 0 by 120 m inside, and suppresses pale deep fog while inside the bore so trains emerge out of
 * true darkness without ever popping as a pale silhouette. Same program cache key across all 4 pool slots.
 */
export function applyTunnelDarkness(mat: THREE.Material, tu: TunnelUniforms): void {
  if (mat.userData._metroTunnelDark) return;
  mat.userData._metroTunnelDark = true;
  const prevCompile = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);
  const isPbr = (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
  mat.onBeforeCompile = (sh, renderer) => {
    prevCompile(sh, renderer);
    sh.uniforms.uTunnel = tu.uTunnel;
    sh.uniforms.uTrackRange = tu.uTrackRange;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTrackRange;\nvarying float vTunnelDepth;')
      .replace(
        '#include <project_vertex>',
        'float _fragS = uTrackRange.x + transformed.x;\nvTunnelDepth = max(max(0.0, -uTrackRange.y - _fragS), max(0.0, _fragS - uTrackRange.z));\n#include <project_vertex>',
      );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nuniform float uTunnel;\nvarying float vTunnelDepth;',
    );
    if (isPbr) {
      sh.fragmentShader = sh.fragmentShader.replace(
        'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        `float _td = max(0.0, vTunnelDepth);
        float _tStep = smoothstep(120.0, 0.0, _td);
        float _envVis = min(uTunnel, exp(-_td * 0.038) * smoothstep(120.0, 35.0, _td));
        float _emitVis = min(uTunnel, _tStep * _tStep);
        vec3 outgoingLight = (totalDiffuse + totalSpecular) * _envVis + totalEmissiveRadiance * _emitVis;`,
      );
    } else {
      sh.fragmentShader = sh.fragmentShader.replace(
        'vec3 outgoingLight = reflectedLight.indirectDiffuse;',
        `float _td = max(0.0, vTunnelDepth);
        float _tStep = smoothstep(120.0, 0.0, _td);
        float _emitVis = min(uTunnel, _tStep * _tStep);
        vec3 outgoingLight = reflectedLight.indirectDiffuse * _emitVis;`,
      );
    }
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
        #else
          float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
        #endif
        float _fogMask = smoothstep(14.0, 0.0, max(0.0, vTunnelDepth));
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * _fogMask );
      #endif`,
    );
  };
  mat.customProgramCacheKey = () => `${prevKey()}|metroTunnelDark`;
}

/** Finish of one design: plain values only, so a rig can change design without a new shader program. Colours linear; satin paint, never a mirror. */
interface Finish {
  body: { metalness: number; roughness: number; env: number };
  glass: { color: RGB; opacity: number; env: number };
  underframe: RGB;
  interior: InteriorLight;
  trim: { color: RGB; metalness: number; roughness: number; glow: number; oak: boolean };
  stripe: number;
  card: RGB;
}
type RGB = readonly [number, number, number];
const FINISH: Record<DesignId, Finish> = {
  meridian: {
    body: { metalness: 0.06, roughness: 0.34, env: 0.95 }, glass: { color: [0.04, 0.062, 0.072], opacity: 0.42, env: 1.6 }, underframe: [0.2, 0.2, 0.2],
    interior: { line: [0.37, 3.84], color: [1, 0.86, 0.68], gain: 0.42, bounce: 0.16, glint: 1.5 }, trim: { color: [0.6, 0.58, 0.54], metalness: 1, roughness: 0.34, glow: 0.02, oak: false }, stripe: 0.85, card: WARM(0.42),
  },
  vesper: {
    body: { metalness: 0.0, roughness: 0.44, env: 0.9 }, glass: { color: [0.02, 0.018, 0.012], opacity: 0.2, env: 1.1 }, underframe: [0.045, 0.042, 0.036],
    interior: { line: [0.86, 3.44], color: [1, 0.74, 0.48], gain: 0.5, bounce: 0.2, glint: 1.4 }, trim: { color: [1.0, 0.82, 0.62], metalness: 0, roughness: 0.55, glow: 0.05, oak: true }, stripe: 0.75, card: WARM(0.6),
  },
  halcyon: {
    body: { metalness: 0.62, roughness: 0.36, env: 1.25 }, glass: { color: [0.02, 0.009, 0.005], opacity: 0.4, env: 0.5 }, underframe: [0.014, 0.013, 0.013],
    interior: { line: [1.0, 3.04], color: [1, 0.56, 0.24], gain: 0.6, bounce: 0.3, glint: 1.4 }, trim: { color: [0.44, 0.24, 0.1], metalness: 1, roughness: 0.38, glow: 0.03, oak: false }, stripe: 1.1, card: [0.3, 0.13, 0.045],
  },
  // satin aluminium: rough enough that the cavern blurs into a soft sheen instead of a legible mirror image
  vesperClassic: {
    body: { metalness: 1, roughness: 0.34, env: 1.0 }, glass: { color: [0.006, 0.013, 0.011], opacity: 0.24, env: 0.9 }, underframe: [0.02, 0.022, 0.026],
    interior: { line: [0.62, 3.29], color: [1, 0.82, 0.62], gain: 0.46, bounce: 0.18, glint: 1.5 }, trim: { color: [0.58, 0.52, 0.42], metalness: 1, roughness: 0.3, glow: 0.03, oak: false }, stripe: 0.75, card: WARM(0.5),
  },
};

let plain: THREE.DataTexture | null = null;
/** One white texel: metal trim and oak trim then share one shader program (both have a map). */
const plainMap = (): THREE.DataTexture => {
  if (!plain) { plain = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); plain.needsUpdate = true; }
  return plain;
};

/** Materials of one rig that all its parts share. `oak`: Vesper's timber texture (2.4 m along the grain, 1.12 m across). `signs`: atlas of SIGN_RECTS. */
export function createSharedMaterials(oak: THREE.Texture | null = null, signs: THREE.Texture | null = null): TrainSharedMaterials {
  const body = new THREE.MeshStandardMaterial({ name: 'metroTrainBody', vertexColors: true });
  const glass = new THREE.MeshStandardMaterial({ name: 'metroTrainGlass', metalness: 0, roughness: 0.03, transparent: true, depthWrite: false });
  const lights = new THREE.MeshBasicMaterial({ name: 'metroTrainLights', vertexColors: true, toneMapped: true });
  const underframe = new THREE.MeshStandardMaterial({ name: 'metroTrainUnderframe', metalness: 0.4, roughness: 0.55 });
  const upholstery = createInteriorMaterial(signs ?? plainMap());
  const trim = new THREE.MeshStandardMaterial({ name: 'metroTrainTrim', map: plainMap(), emissive: new THREE.Color(...WARM(1)) });
  trim.userData.oak = oak;
  const card = new THREE.MeshBasicMaterial({ name: 'metroTrainCard' });
  return { body, glass, lights, underframe, upholstery, trim, card };
}

/** Leaves slide only on the side whose doors are open: a leaf's side is the sign of its z, which never comes near 0. */
export const DOOR_SLIDE_GLSL = 'transformed.x += aSlide * (position.z > 0.0 ? uOpen.x : uOpen.y);';

/** Per-train materials (leaf slide uniform, line stripe colour). The door materials are the body and glass finishes patched to slide. */
export function createPerTrainMaterials(shared: TrainSharedMaterials, design: DesignId): TrainPerTrainMaterials {
  const doorUniform = { value: new THREE.Vector2() };
  const patch = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uOpen = doorUniform;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSlide;\nuniform vec2 uOpen;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${DOOR_SLIDE_GLSL}`);
    };
    m.customProgramCacheKey = () => 'metroDoorSlide';
    return m;
  };
  const doorFrame = patch(shared.body.clone());
  const doorGlass = patch(shared.glass.clone());
  const stripe = new THREE.MeshStandardMaterial({ name: 'metroTrainStripe', metalness: 0.1, roughness: 0.45 });
  const t: TrainPerTrainMaterials = { doorFrame, doorGlass, stripe, doorUniform };
  applyFinish(shared, t, design);
  return t;
}

/** Number of each design's look in the interior material (uInStyle). */
const STYLE = { meridian: 0, vesper: 1, halcyon: 2, vesperClassic: 3 } as const satisfies Record<DesignId, number>;
/** Sets every material value of `design`. The day-night look scales `envMapIntensity` from `userData.baseEnvIntensity`, so the base moves with it. */
export function applyFinish(shared: TrainSharedMaterials, per: TrainPerTrainMaterials, design: DesignId): void {
  const F = FINISH[design], c = LINE_COLORS[lineOf(design)];
  const env = (m: THREE.MeshStandardMaterial, v: number): void => {
    const base = m.userData.baseEnvIntensity as number | undefined;
    m.envMapIntensity = base === undefined ? v : (m.envMapIntensity / base) * v;
    if (base !== undefined) m.userData.baseEnvIntensity = v;
  };
  for (const m of [shared.body, per.doorFrame]) { m.metalness = F.body.metalness; m.roughness = F.body.roughness; env(m, F.body.env); }
  for (const m of [shared.glass, per.doorGlass]) { m.color.setRGB(...F.glass.color); m.opacity = F.glass.opacity; env(m, F.glass.env); }
  shared.underframe.color.setRGB(...F.underframe);
  applyInteriorLight(shared.upholstery, F.interior, STYLE[design]);
  const t = shared.trim;
  t.color.setRGB(...F.trim.color); t.metalness = F.trim.metalness; t.roughness = F.trim.roughness; t.emissiveIntensity = F.trim.glow;
  t.map = F.trim.oak ? ((t.userData.oak as THREE.Texture | null) ?? plainMap()) : plainMap();
  shared.card.color.setRGB(...F.card);
  per.stripe.color.setRGB(c[0] * F.stripe, c[1] * F.stripe, c[2] * F.stripe);
}

// ---- rig ----

type TrainPart = Exclude<keyof TrainGeometry, 'doorCentres' | 'doorOffsets'>;

export interface TrainRig {
  group: THREE.Group;
  /** All materials of this rig (shared + per-train), for registering with the deep env map. */
  materials: THREE.Material[];
  /** Shows another design: its geometry and finish. */
  setDesign(design: DesignId): void;
  /** Opens the doors of one side of the train (+1 = right of travel, local +z); the other side is shut. */
  setDoors(open01: number, side: 1 | -1): void;
  /** Current door state (right, left), for tests. */
  readonly doorUniform: { readonly value: THREE.Vector2 };
  /** Update per-slot tunnel darkness uniforms (factor 0..1, train centre s, entry/exit portal distances). */
  setTunnel(factor: number, s: number, portalIn: number, portalOut: number): void;
  /** Current per-slot uTunnel value (for inspection/tests). */
  readonly tunnelUniform: { value: number };
  /** true = full interior detail; false = simplified emissive interior card. */
  setInteriorDetail(on: boolean): void;
  readonly interior: readonly THREE.Mesh[];
  readonly card: THREE.Mesh;
}

export function createTrainRig(shared: TrainSharedMaterials, design: DesignId): TrainRig {
  const geo = getTrainGeometry(design);
  const per = createPerTrainMaterials(shared, design);
  const tu: TunnelUniforms = { uTunnel: { value: 1 }, uTrackRange: { value: new THREE.Vector3(0, 1e6, 1e6) } };
  const materials: THREE.Material[] = [
    shared.body, shared.glass, shared.lights, shared.underframe, shared.upholstery, shared.trim, shared.card,
    per.doorFrame, per.doorGlass, per.stripe,
  ];
  for (const m of materials) applyTunnelDarkness(m, tu);

  const group = new THREE.Group();
  group.name = 'metroTrain';
  const meshes: Array<[TrainPart, THREE.Mesh]> = [];
  const mk = (part: TrainPart, m: THREE.Material, order = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo[part], m);
    meshes.push([part, mesh]);
    mesh.renderOrder = order; mesh.matrixAutoUpdate = true;
    mesh.userData.noShadow = true; mesh.castShadow = false; mesh.receiveShadow = false;
    group.add(mesh);
    return mesh;
  };
  mk('body', shared.body); mk('doorFrame', per.doorFrame); mk('underframe', shared.underframe);
  mk('stripe', per.stripe); mk('lights', shared.lights);
  const interior = [mk('upholstery', shared.upholstery), mk('trim', shared.trim)];
  const card = mk('card', shared.card); card.visible = false;
  // renderOrder 1: draws after opaque train interior (0), before PSD glass (2) and Crossing glass floor (3).
  mk('glass', shared.glass, 1); mk('doorGlass', per.doorGlass, 1);
  // door leaves slide outside the geometry's bounding sphere by < 1 m: the sphere (r ~ 41) already has slack; none needed
  return {
    group, materials, interior, card,
    tunnelUniform: tu.uTunnel,
    setDesign: (d) => {
      const next = getTrainGeometry(d);
      for (const [part, mesh] of meshes) mesh.geometry = next[part];
      applyFinish(shared, per, d);
    },
    doorUniform: per.doorUniform,
    setDoors: (v, side) => { per.doorUniform.value.set(side > 0 ? v : 0, side > 0 ? 0 : v); },
    setTunnel: (factor, s, portalIn, portalOut) => {
      tu.uTunnel.value = factor;
      tu.uTrackRange.value.set(s, portalIn, portalOut);
    },
    setInteriorDetail: (on) => { for (const m of interior) m.visible = on; card.visible = !on; },
  };
}
