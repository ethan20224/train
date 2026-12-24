import * as THREE from 'three';
import { LightProbeGenerator } from 'three/examples/jsm/lights/LightProbeGenerator.js';
import type { PostFX } from '../core/postfx';
import { blackEnv, programsReady, startPrograms } from '../core/warmup';
import { Airlock, lookFactor, sunWeights, type Zone } from '../core/zones';
import { DEEP_LOOK, DEEP_SUN, THRESHOLD, VOID_LOOK } from '../layoutMetro';
import { envsKept, keptEnv, keptSh, noteEnv, noteSh, type EnvName } from './envStore';
import { setDeepSunDirection, setSunMode } from './lighting';
import { dayNight } from '../metro/dayNight';
import { skyDynamic } from '../world/metro/sky';
import { THRESHOLD_CAPTURE, thresholdExposureTrim } from '../world/metro/threshold/thresholdLight';

/**
 * Opts a standard material into the Threshold reflection capture (a 512 cube at THRESHOLD_CAPTURE, PMREM'd, in the deep look), so metals
 * and glass there reflect the bright rib wall instead of the deep-crossing environment. Call before `captureMetro` runs (at build time).
 */
export function tagThresholdEnv<T extends THREE.Material>(mat: T): T {
  if (mat.userData.thresholdEnv === true) return mat;
  mat.userData.thresholdEnv = true;
  const stretch = (mat.userData.brushStretch as number | undefined) ?? 0;
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', thrEnvPars(stretch));
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|thrEnv:${stretch}`;
  return mat;
}

/**
 * Specular lookup with the capture projected onto the real room (the drum r = THRESHOLD.rOuter and the floor plane), so each gate, post and
 * slab reflects the ribs, panels and floor from where it stands; an infinitely distant cube gives every flat face one uniform cream tone.
 * `stretch` (material `userData.brushStretch`, 0 to 1) is the vertical smear of horizontally brushed steel: a wider lobe in height only,
 * so the bright panels and the ribs between them run down the face as soft streaks.
 */
const thrEnvPars = (stretch: number): string => {
  const g = (n: number): string => n.toFixed(3);
  const [cx, cy, cz] = THRESHOLD_CAPTURE;
  const marker = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );';
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
  const lookup = 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );';
  if (!chunk.includes(marker) || !chunk.includes(lookup)) throw new Error('tagThresholdEnv: envmap chunk changed');
  const tap = (dy: number, w: number): string => `${g(w)} * textureCubeUV( envMap, envMapRotation * thrRoomDir( normalize( reflectVec + vec3( 0.0, ${g(dy * stretch)}, 0.0 ) ) ), roughness )`;
  const taps = stretch > 0 ? [tap(-0.5, 0.25), tap(0.05, 0.3), tap(0.4, 0.3), tap(0.75, 0.15)].join('\n\t\t\t\t+ ') : tap(0, 1);
  return `#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
vec3 thrRoomDir(vec3 dir) {
  vec3 q = ((vec4(-vViewPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz - vec3(${g(cx)}, ${g(cy)}, ${g(cz)});
  float a = dot(dir.xz, dir.xz), c = dot(q.xz, q.xz) - ${g(THRESHOLD.rOuter * THRESHOLD.rOuter)};
  if (c >= 0.0) return dir;
  float b = dot(q.xz, dir.xz);
  float t = (sqrt(b * b - a * c) - b) / max(a, 1e-5);
  if (dir.y < 0.0 && q.y > ${g(THRESHOLD.y - cy)}) t = min(t, (${g(THRESHOLD.y - cy)} - q.y) / dir.y);
  vec3 room = normalize(q + dir * min(t, 200.0));
  // below the deck (flight F4, the hole's lower lip) nothing overhead is the void's warm dome: keep the lookup at wall height or lower
  return normalize(mix(room, vec3(dir.x, min(dir.y, 0.15), dir.z), smoothstep(0.0, 1.5, ${g(THRESHOLD.y - cy)} - q.y)));
}
#endif
${chunk.replace(lookup, `vec4 envMapColor = ${taps};`)}`;
};

/**
 * Shelter drill (spec 7.10): 0 = normal, 1 = the whole deep station in warm amber. Written by world/metro/shelter, applied on top of the depth
 * and day / night blend: the existing sun, sky light, probe, fog, exposure and grade, no lights of its own.
 */
export const shelterAmber = { value: 0 };
/** The same drill, sky side: `dark` 0..1 as the iris shuts and the artificial day goes out, `lamps` 0..1 as the emergency lamps come on. */
export const shelterSeal = { dark: 0, lamps: 0 };

interface Look {
  fog: THREE.Color; fogDensity: number; background: THREE.Color; exposure: number; bloom: number; threshold: number;
  split: number; contrast: number; saturation: number; shadowTint: THREE.Color; highlightTint: THREE.Color;
  hemiSky: THREE.Color; hemiGround: THREE.Color; hemi: number; probe: number;
}
export interface DepthLookDeps {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; postfx: PostFX;
  /** Every module root except lighting and metro. */
  surfaceRoots: THREE.Object3D[];
  metroRoot: THREE.Object3D;
}
const col = (c: readonly [number, number, number]) => new THREE.Color(c[0], c[1], c[2]);
const req = <T extends THREE.Object3D>(root: THREE.Object3D, name: string): T => {
  const o = root.getObjectByName(name);
  if (!o) throw new Error(`DepthLook: missing "${name}"`);
  return o as T;
};
const hasLight = (o: THREE.Object3D): boolean => {
  let found = false;
  o.traverse((c) => { if ((c as THREE.Light).isLight) found = true; });
  return found;
};

/** Every material used outside the metro. */
function hallMaterials(scene: THREE.Object3D, metroRoot: THREE.Object3D): Set<THREE.Material> {
  const out = new Set<THREE.Material>();
  const collect = (o: THREE.Object3D): void => {
    if (o === metroRoot) return;
    const mat = (o as { material?: THREE.Material | THREE.Material[] }).material;
    if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) if (m) out.add(m);
    for (const c of o.children) collect(c);
  };
  collect(scene);
  return out;
}
/** The materials that take the Threshold capture (see `tagThresholdEnv`). */
function thresholdMaterials(metroRoot: THREE.Object3D, hallMats: ReadonlySet<THREE.Material>): Set<THREE.MeshStandardMaterial> {
  const out = new Set<THREE.MeshStandardMaterial>();
  metroRoot.traverse((o) => {
    const mat = (o as { material?: THREE.Material | THREE.Material[] }).material;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      if (m?.userData.thresholdEnv === true && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true && !hallMats.has(m)) out.add(m as THREE.MeshStandardMaterial);
    }
  });
  return out;
}
/** Starts the programs the Threshold's materials use once they have their own capture (it is twice the size of the others). */
export function startThresholdPrograms(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, metroRoot: THREE.Object3D): void {
  const mats = thresholdMaterials(metroRoot, hallMaterials(scene, metroRoot)), black = blackEnv(renderer, 512);
  for (const m of mats) m.envMap = black;
  startPrograms(renderer, metroRoot, camera, scene, (m) => mats.has(m as THREE.MeshStandardMaterial));
  for (const m of mats) { m.envMap = null; m.needsUpdate = true; }
}

/**
 * Depth-driven look (spec §5.1–5.3): blends surface <-> deep look by camera height, runs the airlock (which world is
 * drawn), swaps the single sun's duty at the airlock, and fades practical lights. Surface values are read from the live
 * objects at construction, so today's look (and any ?exp/&bloom look-dev overrides) is preserved exactly.
 */
export class DepthLook {
  readonly airlock: Airlock;
  factor = 0;
  private readonly d: DepthLookDeps;
  private readonly surface: Look;
  private readonly deep: Look;
  private readonly sun: THREE.DirectionalLight;
  private readonly sunSurface: number;
  private readonly fill: THREE.HemisphereLight;
  private readonly probe: THREE.LightProbe;
  private readonly surfaceSH: THREE.SphericalHarmonics3;
  private deepSH: THREE.SphericalHarmonics3 | null = null;
  private deepEnvTex: THREE.Texture | null = null;
  private voidEnvTex: THREE.Texture | null = null;
  private bothMats: THREE.MeshStandardMaterial[] = [];
  private readonly dimmable: Array<{ light: THREE.Light; base: number }> = [];
  private readonly toggles: THREE.Object3D[] = [];
  private readonly voidCasters: THREE.Mesh[] = [];
  private readonly deepGroup: THREE.Object3D;
  private readonly deepImpostor: THREE.Object3D;
  private readonly surfaceImpostor: THREE.Object3D;
  private readonly godRaysAllowed: boolean;
  private readonly godRayBase: number;

  constructor(d: DepthLookDeps) {
    this.d = d;
    const { scene, postfx, metroRoot } = d;
    this.sun = req<THREE.DirectionalLight>(scene, 'sun');
    this.sunSurface = this.sun.intensity;
    this.fill = req<THREE.HemisphereLight>(scene, 'skyFill');
    this.probe = req<THREE.LightProbe>(scene, 'giProbe');
    this.surfaceSH = this.probe.sh.clone();
    const fog = scene.fog as THREE.FogExp2;
    const g = postfx.grade;
    this.surface = {
      fog: fog.color.clone(), fogDensity: fog.density, background: (scene.background as THREE.Color).clone(),
      exposure: postfx.exposure.exposure, bloom: postfx.bloom.intensity, threshold: postfx.bloom.luminanceMaterial.threshold,
      split: g.u<number>('uSplit').value, contrast: g.u<number>('uContrast').value, saturation: g.u<number>('uSaturation').value,
      shadowTint: g.u<THREE.Color>('uShadowTint').value.clone(), highlightTint: g.u<THREE.Color>('uHighlightTint').value.clone(),
      hemiSky: this.fill.color.clone(), hemiGround: this.fill.groundColor.clone(), hemi: this.fill.intensity, probe: this.probe.intensity,
    };
    const L = DEEP_LOOK;
    this.deep = {
      fog: col(L.fog), fogDensity: L.fogDensity, background: col(L.background), exposure: L.exposure, bloom: L.bloom,
      threshold: L.bloomThreshold, split: L.split, contrast: L.contrast, saturation: L.saturation,
      shadowTint: col(L.shadowTint), highlightTint: col(L.highlightTint), hemiSky: col(L.hemiSky), hemiGround: col(L.hemiGround),
      hemi: L.hemi, probe: L.probe,
    };
    // Practical lights of the surface fade out with depth.
    const lightingRoot = req(scene, 'lighting');
    for (const root of [lightingRoot, ...d.surfaceRoots]) {
      root.traverse((o) => {
        const l = o as THREE.Light;
        if ((l as THREE.PointLight).isPointLight || (l as THREE.SpotLight).isSpotLight) this.dimmable.push({ light: l, base: l.intensity });
      });
    }
    // Hide renderables only, never lights (hiding a light changes the light count => every program recompiles).
    for (const root of d.surfaceRoots) {
      if (!hasLight(root)) { this.toggles.push(root); continue; }
      for (const c of root.children) {
        if ((c as THREE.Light).isLight) continue;
        if (hasLight(c)) throw new Error(`DepthLook: ${root.name}/${c.name} mixes lights and geometry`);
        this.toggles.push(c);
      }
    }
    req(metroRoot, 'metroVoid').traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).castShadow) this.voidCasters.push(o as THREE.Mesh); });
    this.deepGroup = req(metroRoot, 'metroDeep');
    this.deepImpostor = req(metroRoot, 'metroDeepImpostor');
    this.surfaceImpostor = req(metroRoot, 'metroSurfaceImpostor');
    for (const o of [this.deepGroup, this.deepImpostor, this.surfaceImpostor]) {
      if (hasLight(o)) throw new Error(`DepthLook: ${o.name} contains a light (toggling visibility would change the light count)`);
    }
    this.godRaysAllowed = postfx.godRays.enabled;
    this.godRayBase = postfx.godRays.intensity;
    this.airlock = new Airlock(d.camera.position.y);
    this.applyZone(this.airlock.zone);
    this.update(d.camera.position.y);
  }

  /** Per displayed frame, after the camera moved. */
  update(camY: number): void {
    if (this.airlock.update(camY)) this.applyZone(this.airlock.zone);
    this.factor = lookFactor(camY);
    this.blend(this.factor);
    const w = sunWeights(camY);
    this.sun.intensity = this.airlock.zone === 'surface' ? this.sunSurface * w.surface : DEEP_SUN.intensity * w.deep;
    this.d.postfx.godRays.intensity = this.godRayBase * w.surface;
    this.d.postfx.setGodRaysEnabled(this.godRaysAllowed && this.airlock.zone === 'surface' && w.surface > 0);
    for (const { light, base } of this.dimmable) light.intensity = base * (1 - this.factor);
    this.applyDayNight();
    this.applyShelterAmber();
    // Threshold exposure seam: ease the deep-zone exposure down below y -22 so the bright rib wall does not step against the descent.
    this.d.postfx.exposure.exposure *= thresholdExposureTrim(camY);
  }

  private lastLightDir = new THREE.Vector3();
  private lastRefit = -1;
  private envGain = 1;
  private readonly nightFog = new THREE.Color(0.018, 0.024, 0.04);
  private readonly goldFog = new THREE.Color(0.78, 0.6, 0.48);
  private readonly nightHemi = new THREE.Color(0.25, 0.33, 0.55);
  private readonly goldHemi = new THREE.Color(1.0, 0.68, 0.42);
  private readonly _dir = new THREE.Vector3();

  /** Day/night (src/metro/dayNight.ts) on top of the depth blend: deep light, ambient, exposure, fog, env and the sky shader. */
  private applyDayNight(): void {
    const dn = dayNight.state;
    const t = dayNight.realTime;
    skyDynamic.uTime.value = t;
    skyDynamic.uGolden.value = dn.golden;
    skyDynamic.uNight.value = dn.night;
    skyDynamic.uSunOcc.value = dn.sunOcclusion;
    if (this.airlock.zone !== 'deep') return;
    const f = this.factor;
    const { postfx, scene, renderer } = this.d;
    this._dir.set(dn.lightDir[0], dn.lightDir[1], dn.lightDir[2]).normalize();
    if (!dn.moon) skyDynamic.uSunDir.value.copy(this._dir);
    this.sun.intensity *= dn.lightGain;
    this.sun.color.setRGB(dn.lightColor[0], dn.lightColor[1], dn.lightColor[2]);
    // Refit the static shadow only when the light has visibly moved, at most 5x a second (the map is not re-rendered per frame).
    if (this._dir.angleTo(this.lastLightDir) > 0.006 && t - this.lastRefit > 0.2) {
      this.lastLightDir.copy(this._dir);
      this.lastRefit = t;
      setDeepSunDirection(this.sun, this._dir);
      renderer.shadowMap.needsUpdate = true;
    }
    const amb = THREE.MathUtils.lerp(1, dn.ambientGain, f);
    this.fill.intensity *= amb;
    this.probe.intensity *= amb;
    this.fill.color.lerp(this.goldHemi, dn.golden * 0.75 * f).lerp(this.nightHemi, dn.night * f);
    postfx.exposure.exposure *= THREE.MathUtils.lerp(1, dn.exposureGain, f);
    const fog = scene.fog as THREE.FogExp2;
    fog.color.lerp(this.goldFog, dn.golden * 0.5 * f).lerp(this.nightFog, dn.night * f);
    if (Math.abs(amb - this.envGain) > 0.01) {
      this.envGain = amb;
      for (const m of (this.d.metroRoot.userData.deepMaterials ?? []) as THREE.MeshStandardMaterial[]) {
        if (!m.isMeshStandardMaterial) continue;
        const base = (m.userData.baseEnvIntensity ??= m.envMapIntensity) as number;
        m.envMapIntensity = base * amb;
      }
    }
  }

  private readonly amberSun = new THREE.Color(1.0, 0.56, 0.2);
  private readonly amberFill = new THREE.Color(1.0, 0.6, 0.27);
  private readonly amberFog = new THREE.Color(0.3, 0.165, 0.07);
  private readonly amberHigh = new THREE.Color(1.09, 0.95, 0.68);
  private readonly amberLow = new THREE.Color(1.16, 0.92, 0.64);
  /** Mid-tone gain of the grade: keeps the darkened sky brown-amber instead of violet. */
  private readonly amberGain = new THREE.Color(1.1, 0.96, 0.66);
  private gradeGain: THREE.Color | null = null;
  private amberEnv = 0;
  private amberEnvNow = 1;
  private amberEnvGain = 1;
  /** Shelter amber: the day fades out of the buried sky and what stays is low and warm. Fades with depth (nothing in the hall), exactly nothing at 0. */
  private applyShelterAmber(): void {
    const a = shelterAmber.value * this.factor, { postfx, scene } = this.d, mix = THREE.MathUtils.lerp, g = postfx.grade;
    // the depth blend rewrites every other grade value each frame, but not the gain
    if (this.gradeGain) g.u<THREE.Color>('uGain').value.copy(this.gradeGain).lerp(this.amberGain, a);
    if (a === 0 && this.amberEnv === 0) return;
    this.gradeGain ??= g.u<THREE.Color>('uGain').value.clone();
    this.fill.color.lerp(this.amberFill, a);
    this.fill.groundColor.lerp(this.amberFill, a * 0.8);
    const out = shelterSeal.dark * this.factor, lit = shelterSeal.lamps * this.factor;
    this.fill.intensity *= mix(1, 1.7, a) * mix(1, mix(0.24, 0.66, lit), out);
    this.probe.intensity *= mix(1, 0.3, a) * mix(1, 0.35, out); // the captured probe is noon sky blue
    (scene.fog as THREE.FogExp2).color.lerp(this.amberFog, a).multiplyScalar(mix(1, mix(0.12, 0.4, lit), out));
    g.u<THREE.Color>('uHighlightTint').value.lerp(this.amberHigh, a);
    g.u<THREE.Color>('uShadowTint').value.lerp(this.amberLow, a);
    g.u<number>('uSplit').value = mix(g.u<number>('uSplit').value, 1, a);
    if (this.airlock.zone !== 'deep') return;
    this.sun.color.lerp(this.amberSun, a);
    this.sun.intensity *= mix(1, 0.26, a) * (1 - out);
    skyDynamic.uGolden.value = mix(skyDynamic.uGolden.value, 1, a);
    skyDynamic.uNight.value = Math.max(skyDynamic.uNight.value, 0.95 * a);
    skyDynamic.uOff.value = out;
    skyDynamic.uLamps.value = lit;
    const env = mix(1, 0.42, a) * mix(1, mix(0.3, 0.75, lit), out);
    // applyDayNight rewrites these when the day moves on: scale them again then, and whenever the amber has moved
    if (Math.abs(env - this.amberEnvNow) > 0.01 || a === 0 || this.envGain !== this.amberEnvGain) {
      this.amberEnv = a;
      this.amberEnvNow = env;
      this.amberEnvGain = this.envGain;
      for (const m of (this.d.metroRoot.userData.deepMaterials ?? []) as THREE.MeshStandardMaterial[]) {
        if (m.isMeshStandardMaterial) m.envMapIntensity = ((m.userData.baseEnvIntensity ??= m.envMapIntensity) as number) * this.envGain * env;
      }
    }
  }

  private applyBothZoneEnv(z: Zone, markNeedsUpdate: boolean): void {
    const tex = z === 'deep' ? this.deepEnvTex : this.voidEnvTex;
    if (!tex || this.bothMats.length === 0) return;
    for (const m of this.bothMats) {
      if (m.envMap !== tex) {
        m.envMap = tex;
        if (markNeedsUpdate) m.needsUpdate = true;
      }
    }
  }

  private applyZone(z: Zone): void {
    const deep = z === 'deep';
    for (const o of this.toggles) o.visible = !deep;
    this.deepGroup.visible = deep;
    this.deepImpostor.visible = !deep;
    this.surfaceImpostor.visible = deep;
    for (const m of this.voidCasters) m.castShadow = !deep; // the deep sun is emitted at the sky plane: nothing above it casts
    this.applyBothZoneEnv(z, false);
    setSunMode(this.sun, z);
    this.lastLightDir.set(0, 0, 0);
    this.lastRefit = -1;
    this.d.renderer.shadowMap.needsUpdate = true;
    this.d.postfx.setGodRaysEnabled(this.godRaysAllowed && !deep);
  }

  private blend(f: number): void {
    const { scene, postfx } = this.d;
    const a = this.surface;
    const b = this.deep;
    const fog = scene.fog as THREE.FogExp2;
    fog.color.lerpColors(a.fog, b.fog, f);
    fog.density = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, f);
    (scene.background as THREE.Color).lerpColors(a.background, b.background, f);
    postfx.exposure.exposure = THREE.MathUtils.lerp(a.exposure, b.exposure, f);
    postfx.bloom.intensity = THREE.MathUtils.lerp(a.bloom, b.bloom, f);
    postfx.bloom.luminanceMaterial.threshold = THREE.MathUtils.lerp(a.threshold, b.threshold, f);
    const g = postfx.grade;
    g.u<number>('uSplit').value = THREE.MathUtils.lerp(a.split, b.split, f);
    g.u<number>('uContrast').value = THREE.MathUtils.lerp(a.contrast, b.contrast, f);
    g.u<number>('uSaturation').value = THREE.MathUtils.lerp(a.saturation, b.saturation, f);
    g.u<THREE.Color>('uShadowTint').value.lerpColors(a.shadowTint, b.shadowTint, f);
    g.u<THREE.Color>('uHighlightTint').value.lerpColors(a.highlightTint, b.highlightTint, f);
    this.fill.color.lerpColors(a.hemiSky, b.hemiSky, f);
    this.fill.groundColor.lerpColors(a.hemiGround, b.hemiGround, f);
    this.fill.intensity = THREE.MathUtils.lerp(a.hemi, b.hemi, f);
    this.probe.intensity = THREE.MathUtils.lerp(a.probe, b.probe, f);
    if (this.deepSH) {
      const s = this.probe.sh.coefficients;
      for (let i = 0; i < 9; i++) s[i]!.lerpVectors(this.surfaceSH.coefficients[i]!, this.deepSH.coefficients[i]!, f);
    }
  }

  /**
   * One-time metro environments, each a 256 cube captured with a full try/finally (no leaked state):
   * deep (deep state + deep sun, two bounces) -> deep materials + SH; void (surface state, from the void) -> void materials.
   * Then compiles every metro program up front for PostFX's linear HDR input buffer so no first-use shader compile hitches mid-descent.
   */
  async captureMetro(warmOtherZone = true): Promise<void> {
    const { renderer, scene, camera, metroRoot } = this.d;
    // Materials shared with the hall (library instances such as floorMarble) must never take a metro env map.
    const hallMats = hallMaterials(scene, metroRoot);
    const pick = (key: string, optional = false): THREE.MeshStandardMaterial[] => {
      const all = (metroRoot.userData[key] ?? []) as THREE.Material[];
      const seen = new Set<THREE.MeshStandardMaterial>();
      for (const m of all) {
        if ((m as THREE.MeshStandardMaterial | null | undefined)?.isMeshStandardMaterial === true && !hallMats.has(m)) {
          seen.add(m as THREE.MeshStandardMaterial);
        }
      }
      const kept = [...seen];
      if (!optional && kept.length === 0) console.warn(`DepthLook: ${key} is empty after excluding hall-shared materials (${all.length} listed)`);
      return kept;
    };
    // Materials tagged `userData.thresholdEnv` take the Threshold capture only (never the deep / void / both-zone ones).
    const thrSet = thresholdMaterials(metroRoot, hallMats);
    const notThr = (m: THREE.MeshStandardMaterial): boolean => !thrSet.has(m);
    const thrMats = [...thrSet];
    const deepMats = pick('deepMaterials').filter(notThr);
    const voidMats = pick('voidMaterials').filter(notThr);
    const bothMats = pick('bothZoneMaterials', true).filter(notThr);
    const take = (name: EnvName, mats: readonly THREE.MeshStandardMaterial[]): THREE.Texture | null => {
      const t = keptEnv(name);
      for (const m of mats) { m.envMap = t; m.needsUpdate = true; }
      return t;
    };
    const pmrem = new THREE.PMREMGenerator(renderer);
    if (envsKept()) { // as an earlier visit captured them
      this.deepEnvTex = take('deep', deepMats);
      this.deepSH = keptSh('deep');
      this.voidEnvTex = take('void', voidMats);
      take('threshold', thrMats);
      this.update(camera.position.y);
    } else try {
      const deepRes = await this.captureEnv('deep', DEEP_LOOK.capture, deepMats, true, bothMats.length > 0, pmrem);
      this.deepEnvTex = deepRes.envTex;
      if (deepRes.env) noteEnv('deep', deepRes.env);
      if (deepRes.sh) {
        this.deepSH = deepRes.sh;
        noteSh('deep', deepRes.sh);
        this.update(camera.position.y);
      }
      const voidRes = await this.captureEnv('surface', VOID_LOOK.capture, voidMats, false, bothMats.length > 0, pmrem);
      this.voidEnvTex = voidRes.envTex;
      if (voidRes.env) noteEnv('void', voidRes.env);
      // Threshold: the bright rib wall at 512 px for crisp architectural reflections on brushed steel, newels, totems and black glass.
      if (thrMats.length > 0) { const thr = await this.captureEnv('deep', THRESHOLD_CAPTURE, thrMats, false, false, pmrem, 512); if (thr.env) noteEnv('threshold', thr.env); }
    } finally {
      pmrem.dispose();
    }
    this.bothMats = bothMats;
    // Assign active-zone PMREM envMap once BEFORE precompile() so both-zone materials compile with USE_ENVMAP active;
    // subsequent airlock swaps between two identically-formatted PMREM textures hit Three.js's program cache (0 compiles).
    this.applyBothZoneEnv(this.airlock.zone, true);
    await this.precompile(warmOtherZone);
  }

  private async captureEnv(
    zone: Zone, at: readonly [number, number, number], mats: THREE.MeshStandardMaterial[], wantSH: boolean, wantEnv: boolean, pmrem: THREE.PMREMGenerator, size = 256,
  ): Promise<{ sh: THREE.SphericalHarmonics3 | null; envTex: THREE.Texture | null; env: THREE.WebGLRenderTarget | null }> {
    const needPmrem = mats.length > 0 || wantEnv;
    if (!needPmrem && !wantSH) return { sh: null, envTex: null, env: null };
    const { renderer, scene, camera } = this.d;
    const saved = this.airlock.zone;
    const savedEnv = scene.environment;
    const savedRT = renderer.getRenderTarget();
    const savedFace = renderer.getActiveCubeFace();
    const savedMip = renderer.getActiveMipmapLevel();
    const savedAutoClear = renderer.autoClear;
    const savedXr = renderer.xr.enabled;
    const prevEnv = mats.map((m) => m.envMap);
    const hidden: THREE.Object3D[] = [];
    let rt: THREE.WebGLCubeRenderTarget | null = null;
    let cube: THREE.CubeCamera | null = null;
    let env: THREE.WebGLRenderTarget | null = null;
    let sh: THREE.SphericalHarmonics3 | null = null;
    let committed = false;
    try {
      this.applyZone(zone);
      if (zone === 'deep') {
        this.blend(1);
        this.sun.intensity = DEEP_SUN.intensity;
        // Surface indirects and practicals must not bleed into the deep env / SH.
        scene.environment = blackEnv(renderer, 256);
        this.probe.intensity = 0;
        for (const { light } of this.dimmable) light.intensity = 0;
      } else {
        this.blend(0);
        this.sun.intensity = this.sunSurface;
        for (const { light, base } of this.dimmable) light.intensity = base;
      }
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      scene.traverse((o) => { if (o.userData.noCapture && o.visible) { o.visible = false; hidden.push(o); } });
      rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearFilter });
      cube = new THREE.CubeCamera(0.2, 800, rt);
      cube.position.set(...at);
      scene.add(cube);
      cube.updateMatrixWorld(true);
      const passes = mats.length > 0 ? 2 : 1;
      for (let pass = 0; pass < passes; pass++) {
        cube.update(renderer, scene);
        if (needPmrem) {
          const next = pmrem.fromCubemap(rt.texture);
          for (const m of mats) { m.envMap = next.texture; m.needsUpdate = true; }
          env?.dispose();
          env = next;
        }
      }
      if (wantSH) {
        try {
          sh = (await LightProbeGenerator.fromCubeRenderTarget(renderer, rt)).sh.clone();
        } catch (e) {
          console.warn(`${zone} light probe generation failed`, e);
        }
      }
      committed = true;
    } finally {
      if (!committed) {
        for (let i = 0; i < mats.length; i++) {
          mats[i]!.envMap = prevEnv[i] ?? null;
          mats[i]!.needsUpdate = true;
        }
        env?.dispose();
      }
      if (cube) scene.remove(cube);
      rt?.dispose();
      scene.environment = savedEnv;
      renderer.setRenderTarget(savedRT, savedFace, savedMip);
      renderer.autoClear = savedAutoClear;
      renderer.xr.enabled = savedXr;
      for (const o of hidden) o.visible = true;
      this.applyZone(saved);
      this.update(camera.position.y);
    }
    return { sh, envTex: committed ? (env?.texture ?? null) : null, env: committed ? env : null };
  }

  /**
   * Compiles every program AND warms Metal GPU pipeline state objects (beauty + N8AO + shadow map)
   * for BOTH zones up front at boot (while the intro covers the canvas), so crossing the -16 airlock
   * in either direction incurs zero shader or PSO stalls.
   */
  private async precompile(warmOtherZone: boolean): Promise<void> {
    const { renderer, scene, camera, postfx } = this.d;
    const savedRT = renderer.getRenderTarget();
    const savedFace = renderer.getActiveCubeFace();
    const savedMip = renderer.getActiveMipmapLevel();
    const savedZone = this.airlock.zone;
    const savedPos = camera.position.clone();
    const savedQuat = camera.quaternion.clone();
    const savedAutoClear = renderer.autoClear;
    const savedCulled: Array<{ o: THREE.Object3D; c: boolean }> = [];
    const savedVisible: Array<{ o: THREE.Object3D; v: boolean }> = [];
    try {
      scene.traverse((o) => {
        if (o.userData.warmupVisible && !o.visible) {
          savedVisible.push({ o, v: o.visible });
          o.visible = true;
        }
      });
      const old = warmOtherZone ? undefined : this.d.metroRoot.getObjectByName('metroShelterOld');
      if (old) { savedVisible.push({ o: old, v: old.visible }); old.visible = false; } // its turn comes later, with the cavern's (core/deepWarmup.ts)
      renderer.setRenderTarget(postfx.composer.inputBuffer);
      for (const o of scene.children) if (warmOtherZone || o !== this.d.metroRoot) startPrograms(renderer, o, camera, scene);
      if (!warmOtherZone) for (const o of this.d.metroRoot.children) if (o !== this.deepGroup && o.name !== 'metroShelterOld') startPrograms(renderer, o, camera, scene);
      await programsReady(renderer);
      renderer.setRenderTarget(savedRT, savedFace, savedMip);
      // Warm actual Metal PSOs across both zones (disable frustum culling for 1 warmup draw so every mesh's PSO compiles now)
      scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.frustumCulled) {
          savedCulled.push({ o, c: true });
          o.frustumCulled = false;
        }
      });
      if (warmOtherZone) {
        const otherZone: Zone = savedZone === 'surface' ? 'deep' : 'surface';
        this.applyZone(otherZone);
        if (otherZone === 'deep') {
          this.blend(1);
          this.sun.intensity = DEEP_SUN.intensity;
          camera.position.set(0, -55, 74);
          camera.lookAt(0, -68, 74);
          camera.updateMatrixWorld(true);
        } else {
          this.blend(0);
          this.sun.intensity = this.sunSurface;
          camera.position.set(0, 6, 3);
          camera.lookAt(0, 6, 60);
          camera.updateMatrixWorld(true);
        }
        renderer.shadowMap.needsUpdate = true;
        postfx.render(0);
      }
      // Warm savedZone as well while frustumCulled is off so off-camera meshes in the starting zone warm their PSOs too
      this.applyZone(savedZone);
      camera.position.copy(savedPos);
      camera.quaternion.copy(savedQuat);
      camera.updateMatrixWorld(true);
      this.update(camera.position.y);
      renderer.shadowMap.needsUpdate = true;
      postfx.render(0);
    } finally {
      for (const { o, c } of savedCulled) o.frustumCulled = c;
      for (const { o, v } of savedVisible) o.visible = v;
      camera.position.copy(savedPos);
      camera.quaternion.copy(savedQuat);
      camera.updateMatrixWorld(true);
      renderer.setRenderTarget(savedRT, savedFace, savedMip);
      renderer.autoClear = savedAutoClear;
      this.applyZone(savedZone);
      this.update(camera.position.y);
    }
  }
}
