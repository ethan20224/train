import * as THREE from 'three';
import { farmed } from '../../../core/farm';
import { CAVERN, CAVERN_SHELL } from '../../../layoutMetro';
import { noise2 } from '../../../metro/cavernShell';
import { CASCADES, WEST_PATCH, WEST_U, rng, ss, westRelief } from '../../../metro/cavernRelief';
import { Mesher, type RGB } from '../forest';
import type { MetroMaterials } from '../materials';
import { bush, foliageMaterial, hang, paddles, tuft } from './foliage';
import { reliefMesh } from './reliefMesh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cavernLight, installSurface } from './surface';
import { WF_GLSL } from './waterGlsl';

/**
 * The cliff round the rain vortex: black wet rock in broken beds, leaning out to dripping lips over mossy ledges, breaking out of the shell on
 * both sides of the apse (field: src/metro/cavernRelief.ts). Ferns and bushes sit on the ledges, roots and vines hang from the lips, and thin
 * falls come down beside the great one.
 *
 * Budget: 3 draw calls (rock, plants, falls).
 */
export interface CliffBuild { group: THREE.Group; deepMaterials: THREE.Material[]; triangles: number }
const V = CAVERN_SHELL.vortex;

/** Broken blocks round the pool: a wreath on its rim, low where the floor looks over it, and a few in the water under the thin falls. */
function boulders(): THREE.BufferGeometry {
  const rnd = rng(88), pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  const block = (x: number, y: number, z: number, r: number, squash: number, wet: number): void => {
    const g = new THREE.IcosahedronGeometry(1, 3), p = g.getAttribute('position'), at = new Map<string, number>(), seed = rnd() * 50, yaw = rnd() * 6.28, c = Math.cos(yaw), s = Math.sin(yaw), cut = Array.from({ length: 7 }, () => ({ n: new THREE.Vector3(rnd() - 0.5, rnd() - 0.35, rnd() - 0.5).normalize(), d: 0.62 + rnd() * 0.25 })), q = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i);
      const k = `${q.x.toFixed(3)},${q.y.toFixed(3)},${q.z.toFixed(3)}`;
      let id = at.get(k);
      if (id === undefined) {
        // a ball cut by a few planes: broken stone, its edges worn
        let m = 1; for (const f of cut) { const d = q.dot(f.n); if (d > 0) m = Math.min(m, f.d / d); }
        const e = Math.min(1, m) * (0.94 + 0.16 * noise2(q.x * 2.3 + seed, q.y * 2.3 + q.z * 1.9 + 9)), up = Math.max(0, q.y);
        id = pos.length / 3; at.set(k, id);
        pos.push(x + (q.x * c - q.z * s) * r * e, y + q.y * r * e * squash, z + (q.x * s + q.z * c) * r * e * 0.85); uv.push(0, 0);
        const moss = Math.min(1, up * 1.3) * (0.35 + 0.65 * noise2(q.x * 3 + seed, q.z * 3)), t = 0.7 + 0.5 * noise2(seed, q.y * 4);
        col.push((0.075 * (1 - moss) + 0.12 * moss) * t, (0.07 * (1 - moss) + 0.17 * moss) * t, (0.062 * (1 - moss) + 0.03 * moss) * t, wet * (1 - moss));
      }
      idx.push(id);
    }
  };
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2 + rnd() * 0.1, east = Math.max(0, Math.cos(a)), r = (0.42 + rnd() * 0.62) * (1 - 0.5 * east), R = V.poolR + 0.12 + (rnd() - 0.5) * 0.3 - 0.3 * east;
    block(V.x + Math.cos(a) * R, V.waterY + 0.02 - 0.12 * east + rnd() * 0.12, V.z + Math.sin(a) * R, r, 0.62 + rnd() * 0.25, 0.8);
  }
  for (const c of CASCADES) if (c.foot === V.waterY) for (let k = 0; k < 3; k++) { const p = WEST_PATCH.point(c.u + (rnd() - 0.5) * 1.6, V.waterY, 1.1 + rnd() * 0.9); block(p.x, V.waterY - 0.05, p.z, 0.4 + rnd() * 0.45, 0.7, 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

interface CliffShapes { rock: THREE.BufferGeometry; plants: THREE.BufferGeometry; falls: THREE.BufferGeometry; rockTriangles: number }
export function cliffShapes(): CliffShapes {
  const wetAt = (u: number, y: number): number => { let w = 0; for (const c of CASCADES) w = Math.max(w, 1 - Math.abs(u - c.u) / (c.half + 1.6)); return Math.min(1, Math.max(0, w) + 0.75 * ss(17, 8, Math.abs(u - WEST_U)) * (0.55 + 0.45 * ss(-46, -68, y))); };
  const rock = reliefMesh(WEST_PATCH, westRelief, CAVERN.baseFloorY - 0.05, -33.7, 0.27, 0.21, (v, n, _p, u, y, cavity) => {
    const wet = wetAt(u, y), up = ss(0.12, 0.62, n.y), patch = ss(0.36, 0.68, noise2(u * 0.36 + 40, y * 0.34) * 0.65 + noise2(u * 1.1, y * 1.2 + 6) * 0.35), moss = ss(0.2, 0.62, up * 0.95 + ss(0.02, 0.2, cavity) * 0.45 + patch * 0.5 - 0.35 * ss(0.75, 1, wet) * (1 - up)) * (0.75 + 0.25 * v.cover);
    const warm = 0.35 + 0.65 * noise2(v.bed * 3.7, u * 0.13), tone = (0.62 + 0.75 * noise2(u * 0.5 + v.bed * 11, y * 0.8)) * Math.max(0.32, 1 - 1.5 * Math.max(0, cavity)), lime = noise2(u * 1.3 + 20, y * 1.1);
    const stone: RGB = [0.062 + 0.06 * warm, 0.06 + 0.042 * warm, 0.058 + 0.02 * warm], green: RGB = [0.05 + 0.13 * lime, 0.085 + 0.15 * lime, 0.016 + 0.022 * lime];
    return [0, 1, 2].map((k) => (stone[k]! * (1 - moss) + green[k]! * moss) * tone).concat(wet * (1 - 0.75 * moss)) as [number, number, number, number];
  });

  // ---- what grows on it
  const m = new Mesher(), rnd = rng(662), GREEN: readonly RGB[] = [[0.9, 1, 0.8], [1.15, 1.12, 0.75], [0.75, 0.95, 0.95], [1.35, 1.2, 0.7]];
  rock.each((p, n, v, u, y, cavity) => {
    if (v.cover < 0.35 || v.inset < v.skin + 0.12 || y < CAVERN.baseFloorY + 0.8) return;
    const pool = Math.hypot(p.x - V.x, p.z - V.z), inFall = CASCADES.some((c) => Math.abs(u - c.u) < c.half + 0.25), k = rnd(), g = GREEN[Math.floor(noise2(u * 0.3 + 9, y * 0.3) * 3.99)]!, l = 0.75 + rnd() * 0.45, tint: RGB = [g[0] * l, g[1] * l, g[2] * l], out = new THREE.Vector3(n.x, 0, n.z).normalize(), drift = noise2(u * 0.22 + 70, y * 0.26);
    if (inFall) return;
    if (n.y > 0.42) { // ledges
      if (k < 0.075 * (0.4 + 1.5 * drift)) bush(m, p.clone().addScaledVector(out, 0.1).add(new THREE.Vector3(0, 0.25, 0)), 0.8 + rnd() * 0.75, rnd() < 0.9 ? 'shrub' : 'blossom', tint, out, rnd, 3);
      else if (k < 0.15) tuft(m, p.clone(), 0.8 + rnd() * 1.0, 'nest', tint, out, rnd, 0.6);
      else if (k < 0.165 && pool > 7.5) paddles(m, p.clone(), 1.8 + rnd() * 1.2, 5, tint, out, rnd);
      else if (k < 0.18) tuft(m, p.clone(), 0.6 + rnd() * 0.4, 'bromeliad', [1, 1, 1], out, rnd, 0.6);
    } else if (n.y < 0.12 && k < 0.034 * (0.25 + 1.7 * drift) * (0.45 + 0.55 * ss(13, 20, Math.abs(u - WEST_U))) && y > CAVERN.baseFloorY + 2.5) { // under and over the lips
      const w = cavity < -0.06 ? 'fernFall' : rnd() < 0.45 ? 'ivy' : 'fernFall', h = 1.0 + rnd() * 1.1, t = new THREE.Vector3(-out.z, 0, out.x);
      hang(m, p.clone().addScaledVector(out, 0.02).add(new THREE.Vector3(0, 0.15, 0)), p.clone().addScaledVector(out, 0.34 + rnd() * 0.2).add(new THREE.Vector3(0, -h, 0)), t.multiplyScalar(h * 0.46), out, { cell: w, top: [tint[0] * 0.45, tint[1] * 0.45, tint[2] * 0.45], low: tint, w0: 0.05, w1: 0.5, ph: rnd() * 6.28 }, rnd() < 0.5);
    } else if (cavity < -0.1 && k > 0.986 && y > -66) {
      const L = Math.min(1.5 + rnd() * 5.5, y - CAVERN.baseFloorY - 3), t = new THREE.Vector3(-out.z, 0, out.x);
      if (L > 1.2) hang(m, p.clone().addScaledVector(out, 0.04), p.clone().addScaledVector(out, 0.25).add(new THREE.Vector3(0, -L, 0)), t.multiplyScalar(0.24 + rnd() * 0.3), out, { cell: rnd() < 0.5 ? 'vineA' : 'vineB', top: tint, low: tint, w0: 0.05, w1: 0.4 + L * 0.2, ph: rnd() * 6.28 });
    }
  });
  // ---- the thin falls: water keeps the reach of the last lip it left and drops straight to the next ledge
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const c of CASCADES) {
    const top = -35.6 - 2.2 * noise2(c.u, 2.2), N = Math.round((top - c.foot) / 0.3), A = 6, reach = new Array<number>(A + 1).fill(0), base = pos.length / 3;
    for (let j = 0; j <= N; j++) for (let a = 0; a <= A; a++) {
      const y = top + ((c.foot - top) * j) / N, s = (a / A) * 2 - 1, half = c.half * (1 + 0.35 * (j / N) + 0.22 * (noise2(y * 0.45, c.u + s) - 0.5)), u = c.u + s * half + 0.35 * (noise2(y * 0.2, c.u * 3) - 0.5), r = westRelief(u, y);
      reach[a] = Math.max(r.inset + 0.05, reach[a]! - 0.028);
      const w = WEST_PATCH.point(u, y, reach[a]! + 0.04 * (1 - s * s));
      pos.push(w.x, y, w.z); nor.push(w.nx, 0.15, w.nz); uv.push(s, (top - y));
      if (j < N && a < A) { const q = base + j * (A + 1) + a; idx.push(q, q + A + 1, q + A + 2, q, q + A + 2, q + 1); }
    }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.setIndex(idx); wg.computeBoundingSphere();
  return { rock: mergeGeometries([rock.geometry, boulders()], false)!, plants: m.build(true, true), falls: wg, rockTriangles: rock.triangles };
}

export function buildCliff(renderer: THREE.WebGLRenderer, kit: MetroMaterials): CliffBuild {
  const group = new THREE.Group(); group.name = 'metroCliff';
  const { rock, plants: fg, falls: wg, rockTriangles } = farmed('cavern/cliff', cliffShapes);
  const mat = new THREE.MeshStandardMaterial({ name: 'metroDeepCliff', color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0, envMapIntensity: 1.15 });
  const tex = { value: kit.deep.strata.map };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uRough: tex });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRough;')
      // vertex alpha is how wet the rock is, not how clear
      .replace('#include <color_fragment>', /* glsl */ `
  float ckWet, ckH;
  {
    vec3 w = cvWeights(normalize(vSfN));
    float chip = dot(cvTri(uRough, vSfP, w, 0.37).rgb, vec3(0.33)) * 13.0, fine = dot(cvTri(uRough, vSfP.yzx * vec3(1.0, 1.0, 1.0), w, 1.13).rgb, vec3(0.33)) * 13.0;
    vec4 n1 = cvNoise(vSfP, w, vec2(0.27, 0.06)), n2 = cvNoise(vSfP, w, vec2(1.7, 1.4));
    float green = smoothstep(0.0, 0.05, vColor.g - vColor.r * 1.05);
    ckWet = clamp(vColor.a * (0.45 + 1.1 * n1.r), 0.0, 1.0);
    vec3 c = vColor.rgb * mix(0.45 + 0.42 * chip + 0.22 * fine, 0.55 + 0.9 * n2.g, green * 0.85);
    c *= mix(1.0, 0.42, ckWet * (1.0 - 0.6 * green));
    diffuseColor.rgb = c;
    ckH = mix(chip * 0.055 + fine * 0.02, n2.g * 0.07 + n2.a * 0.03, green);
    ckWet *= 1.0 - 0.8 * green;
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.2, ckWet);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = cvBump(-vViewPosition, normal, ckH);');
  };
  mat.customProgramCacheKey = () => 'cavernCliff';
  installSurface(mat, 'cliff', { wet: true, dapple: 0.55, pool: 0.75, spill: 0.12 });
  const mesh = new THREE.Mesh(rock, mat); mesh.name = 'cavernCliff'; mesh.renderOrder = 1; group.add(mesh);
  const fol = foliageMaterial(renderer, 'metroCliffFoliage', 'jungle'), plants = new THREE.Mesh(fg, fol);
  plants.name = 'cliffPlants'; plants.receiveShadow = true; plants.userData.noShadow = true; group.add(plants);

  const water = new THREE.MeshStandardMaterial({ name: 'metroDeepCascades', color: 0xffffff, roughness: 0.25, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1 });
  water.defines = { USE_UV: '' };
  water.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCvTime: cavernLight.uTime, uPool: cavernLight.uPool });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uCvTime;\nuniform vec3 uPool;\n${WF_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `
        float v = vUv.y, x = vUv.x, run = sqrt(v + 0.2) * 3.4 - uCvTime * 1.9;
        float str = wfNoise(vec2(x * 7.0 + 0.5 * wfNoise(vec2(x * 2.0, v * 0.4)), run * 0.8)) * 0.55 + wfNoise(vec2(x * 19.0, run * 1.9)) * 0.45;
        float body = smoothstep(0.34, 0.8, str + 0.16 * wfNoise(vec2(x * 2.0 + 7.0, v * 0.7)));
        float side = smoothstep(0.0, 0.42, 1.0 - abs(x) - 0.34 * wfNoise(vec2(v * 1.1, x > 0.0 ? 3.0 : 9.0)));
        diffuseColor = vec4(mix(vec3(0.34, 0.4, 0.39), vec3(0.93, 0.96, 0.95), body), side * (0.1 + 0.82 * body) * smoothstep(0.0, 0.5, v));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uPool * 0.16;');
  };
  water.customProgramCacheKey = () => 'cavernCascades';
  const falls = new THREE.Mesh(wg, water); falls.name = 'cliffFalls'; falls.renderOrder = 0.05; falls.userData.noShadow = true; group.add(falls);
  return { group, deepMaterials: [mat, fol, water], triangles: rockTriangles + (fg.index!.count + wg.index!.count) / 3 };
}
