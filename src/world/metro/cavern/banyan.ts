import * as THREE from 'three';
import { farmed } from '../../../core/farm';
import { CAVERN, DROPLETS, FUNICULAR, OCULUS, funicularCrownAt } from '../../../layoutMetro';
import { noise2 } from '../../../metro/cavernShell';
import { EAST_PATCH, EAST_U, breach, eastRelief, mouthDistance, rng, ss } from '../../../metro/cavernRelief';
import { walkSamples } from '../../../metro/walks';
import { CELL, Mesher, bezier, card, mixc, patchForest, tube, type RGB } from '../forest';
import type { MetroMaterials } from '../materials';
import type { Skin, Vert } from '../shell';
import { bush, foliageMaterial, hang, paddles, tuft } from './foliage';
import { reliefMesh } from './reliefMesh';
import { installSurface } from './surface';

/**
 * The banyan on the east side: trunks as thick as a train that have come down behind the shell, split it open and poured their roots over
 * both tunnels and out along the walls (field: src/metro/cavernRelief.ts, one fused surface). Great limbs reach out under the sky with a crown
 * that shades the hall, and let down curtains of air roots. Slabs of the broken shell still lean on the roots that lifted them (part of the
 * shell's own mesh). Ferns, moss and orchids sit in every crook.
 *
 * Budget: 3 draw calls (bark with limbs, crown, plants on the bark).
 */
export interface BanyanBuild { group: THREE.Group; deepMaterials: THREE.Material[]; triangles: number }
const BARK_A: RGB = [0.44, 0.34, 0.24], BARK_B: RGB = [0.17, 0.125, 0.088], EARTH: RGB = [0.055, 0.045, 0.032], MOSS_DK: RGB = [0.06, 0.085, 0.02], MOSS_LT: RGB = [0.17, 0.215, 0.05], LICHEN: RGB = [0.33, 0.34, 0.24];
const TAU = Math.PI * 2;

interface BanyanShapes { roots: THREE.BufferGeometry; limbs: THREE.BufferGeometry; crown: THREE.BufferGeometry; plants: THREE.BufferGeometry; rootTriangles: number }
export function banyanShapes(): BanyanShapes {
  const roots = reliefMesh(EAST_PATCH, eastRelief, CAVERN.baseFloorY - 0.05, -33.7, 0.2, 0.22, (v, n, _p, u, y, cavity) => {
    const up = ss(0.05, 0.6, n.y), g = 0.55 * noise2(u * 0.9 + 3, y * 0.6 - 7) + 0.45 * noise2(u * 0.2 + 40, y * 0.09), damp = ss(-52, -72, y), patch = noise2(u * 0.33 - 4, y * 0.3 + 8);
    const moss = Math.min(1, up * 0.95 + ss(0.03, 0.22, cavity) * 0.5 + 0.75 * ss(0.5, 0.78, patch) * (0.45 + 0.55 * damp)) * (0.55 + 0.45 * damp), lich = ss(0.66, 0.8, noise2(u * 1.3 + 9, y * 1.3 + 4)) * (1 - moss);
    const bark = mixc(mixc(mixc(BARK_B, BARK_A, Math.min(1, g * 1.2)), LICHEN, lich * 0.6), mixc(MOSS_DK, MOSS_LT, noise2(u * 1.6, y * 1.4 + 3)), moss * 0.88);
    const earth = mixc(EARTH, mixc(MOSS_DK, MOSS_LT, noise2(u * 1.2, y * 1.3 + 30) * 0.7), Math.min(1, 0.25 + up + 0.5 * patch)), c = mixc(earth, bark, v.root), ao = Math.max(0.16, 1 - 1.15 * Math.max(0, cavity)) * (1 + 0.35 * ss(0.05, 0.5, -cavity)) * (0.55 + 0.45 * ss(0.35, 1, v.root)) * (0.8 + 0.4 * noise2(u * 0.11, y * 0.07));
    return [c[0] * ao, c[1] * ao, c[2] * ao, 1 - moss];
  });

  // ---- limbs and crown
  const limbs = new Mesher(), crown = new Mesher(), plants = new Mesher(), rnd = rng(5150), V3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  /** Everything in the air keeps off the falling drops, the funicular's cabin and the sky. */
  const free = (p: THREE.Vector3, r: number): boolean => p.y + r < -32.6 && Math.hypot(p.x - OCULUS.cx, p.z - OCULUS.cz) - r > DROPLETS.rOuter + 0.4 && !(Math.abs(p.z - FUNICULAR.z) < 2.6 + r && p.y - r < funicularCrownAt(Math.min(56, p.x)) + 1.2) && Math.abs(p.z - 74) + r < 20.6;
  const clumps: THREE.Vector3[] = [], hangers: THREE.Vector3[] = [];
  const grow = (a: THREE.Vector3, b: THREE.Vector3, r0: number, depth: number): void => {
    const lift = V3(0, a.distanceTo(b) * (0.1 + rnd() * 0.08), 0), side = V3(rnd() - 0.5, 0, rnd() - 0.5).multiplyScalar(a.distanceTo(b) * 0.25), pts = bezier(a, a.clone().lerp(b, 0.5).add(lift).add(side), b, depth > 1 ? 14 : 9);
    if (!pts.every((p) => free(p, 0.3))) return;
    tube(limbs, pts, depth > 1 ? 12 : 8, (s, th) => (r0 * (1 - 0.82 * s ** 0.8) + 0.03) * (1 + 0.1 * Math.sin(th * 3 + s * 5)), (s, th) => mixc(mixc(BARK_B, BARK_A, 0.5 + 0.4 * noise2(th * 2, s * 9)), MOSS_LT, Math.min(1, 0.4 + 0.5 * Math.max(0, Math.cos(th))) * 0.7), 0);
    pts.forEach((p, i) => { if (i > pts.length * 0.35) clumps.push(p); if (i > 2 && rnd() < 0.8) hangers.push(p); });
    if (depth > 0) for (let k = 0; k < (depth > 1 ? 4 : 2); k++) {
      const p = pts[Math.floor(pts.length * (0.35 + 0.6 * rnd()))]!, d = b.clone().sub(a).normalize().applyAxisAngle(V3(0, 1, 0), (k % 2 ? 1 : -1) * (0.5 + rnd() * 0.7)), L = a.distanceTo(b) * (0.42 + rnd() * 0.25);
      grow(p.clone(), p.clone().addScaledVector(d, L).setY(Math.min(-34.6, Math.max(-43, p.y + (rnd() - 0.42) * 3))), r0 * 0.45, depth - 1);
    }
  };
  for (const [z, y, dx, dz, dy, r] of [[67.5, -37.6, -13.5, -7.5, 1.2, 0.95], [70.8, -36.4, -15.5, -1.5, 1.0, 1.05], [77.6, -36.8, -15, 3.2, 0.8, 1.05], [80.8, -37.8, -13, 8, 1.4, 0.95], [66, -39.6, -9.5, -9, -1.6, 0.7], [82, -40.2, -9, 9.4, -1.4, 0.7], [73.6, -35.4, -11, 0.6, 0.6, 0.8]] as const) grow(V3(58.6, y, z), V3(58.6 + dx, Math.min(-34.8, y + dy), z + dz), r, 2);
  const leafy = (c: THREE.Vector3, size: number): void => {
    const lift = ss(-43, -34, c.y), tone = 0.78 + rnd() * 0.34, tint: RGB = [tone * (0.95 + lift * 0.3), tone * (1 + lift * 0.2), tone * 0.86], ph = rnd() * TAU, core = V3(54, -40, 74);
    for (let q = 0; q < 2; q++) {
      const yaw = rnd() * TAU, pitch = q ? 1.35 + rnd() * 0.3 : (rnd() - 0.5) * 1.2, a = V3(Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(size / 2), b = V3(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)).multiplyScalar(size / 2);
      card(crown, c, a, b, rnd() < 0.5 ? CELL.leafA : CELL.leafB, tint, (p) => p.clone().sub(core).multiply(V3(0.6, 1.6, 0.6)).normalize().multiplyScalar(0.6).add(V3(0, 0.5, 0)).normalize(), 0.6, 1, ph);
    }
  };
  for (const p of clumps) for (let k = 0; k < 3; k++) { const s = 1.7 + rnd() * 1.2, c = p.clone().add(V3((rnd() - 0.5) * 3.4, (rnd() - 0.3) * 2.6, (rnd() - 0.5) * 3.4)); if (free(c, s * 0.55)) leafy(c, s); }
  // foliage against the wall under the sky, so the trunks come out of leaves
  for (let k = 0; k < 130; k++) { const u = EAST_U + (rnd() + rnd() - 1) * 26, y = -34.4 - rnd() ** 2 * 4, r = eastRelief(u, y), p = EAST_PATCH.point(u, y, Math.max(r.inset, r.skin) + 0.3 + rnd() * 1.5), c = V3(p.x, y, p.z), s = 1.6 + rnd() * 1.1; if (c.y + s * 0.5 < -33) leafy(c, s); }

  // ---- air roots: curtains and single ropes let down from the limbs
  const ws = walkSamples(), walks = [...ws.ground, ...ws.air];
  for (const p of hangers) if (rnd() < 0.62) {
    const c = p.clone().add(V3((rnd() - 0.5) * 1.6, 0, (rnd() - 0.5) * 1.6)), over = Math.abs(c.z - FUNICULAR.z) < 3.4, low = over ? funicularCrownAt(Math.min(56, c.x)) + 1.6 : -63, L = Math.min(1.8 + rnd() ** 2 * 15, c.y - low - (rnd() * 3)), foot = c.clone().add(V3((rnd() - 0.5) * 0.4, -L, (rnd() - 0.5) * 0.4));
    if (L < 1.5 || !free(c, 0.4) || walks.some((w) => foot.y < w.y + 2.8 && c.y > w.y - 1 && Math.hypot(w.x - c.x, w.z - c.z) < 1.7)) continue;
    const yaw = rnd() * TAU, n = V3(Math.cos(yaw), 0, Math.sin(yaw));
    if (rnd() < 0.45) hang(plants, c, foot, V3(-n.z, 0, n.x).multiplyScalar(0.34 + rnd() * 0.4), n, { cell: rnd() < 0.7 ? 'vineB' : 'vineA', top: [1, 0.95, 0.8], low: [1.1, 1.05, 0.8], w0: 0.1, w1: 0.6 + L * 0.14, ph: rnd() * TAU });
    else { const bow = c.clone().lerp(foot, 0.55).add(V3((rnd() - 0.5) * 1.2, 0, (rnd() - 0.5) * 1.2)), r = 0.025 + rnd() ** 3 * 0.11; tube(limbs, bezier(c, bow, foot, 7), 5, (s) => r * (1 - 0.6 * s), () => mixc(BARK_B, BARK_A, 0.5), 0); }
  }

  // ---- plants in the crooks and on the backs of the roots
  roots.each((p, n, v, u, y, cavity) => {
    if (y < CAVERN.baseFloorY + 0.7 || mouthDistance(p.x, p.z, y) < 0.6) return;
    const k = rnd(), out = V3(n.x, 0, n.z).normalize(), tone = 0.8 + rnd() * 0.4, tint: RGB = [tone * (0.9 + 0.35 * noise2(u * 0.3, y * 0.3)), tone, tone * 0.8], wild = noise2(u * 0.24 + 5, y * 0.2 + 60);
    if (n.y > 0.45) { if (k < 0.03) tuft(plants, p, 0.7 + rnd() * 0.9, 'nest', tint, out, rnd, 0.6); else if (k < 0.055 * (0.4 + 1.2 * wild)) bush(plants, p.clone().add(V3(0, 0.2, 0)), 0.7 + rnd() * 0.6, 'moss', tint, out, rnd, 2); else if (k > 0.988) tuft(plants, p, 0.55 + rnd() * 0.35, rnd() < 0.6 ? 'bromeliad' : 'orchid', [1, 1, 1], out, rnd, 0.6); return; }
    if (v.root < 0.35) { // the dark between the roots
      if (k < 0.024 * (0.3 + 1.6 * wild)) { const h = 1 + rnd() * 1.1, t = V3(-out.z, 0, out.x); hang(plants, p.clone().add(V3(0, 0.3, 0)), p.clone().addScaledVector(out, 0.3 + rnd() * 0.25).add(V3(0, -h, 0)), t.multiplyScalar(h * 0.45), out, { cell: rnd() < 0.6 ? 'fernFall' : rnd() < 0.7 ? 'ivy' : 'broad', top: [tint[0] * 0.42, tint[1] * 0.42, tint[2] * 0.42], low: tint, w0: 0.05, w1: 0.5, ph: rnd() * TAU }, rnd() < 0.5); }
      else if (k < 0.034) bush(plants, p.clone().addScaledVector(out, 0.35), 0.9 + rnd() * 0.8, 'shrub', tint, out, rnd, 3);
      else if (k < 0.0357) paddles(plants, p.clone(), 1.8 + rnd(), 5, tint, out, rnd);
    } else if (cavity > 0.05 && k < 0.02) tuft(plants, p, 0.6 + rnd() * 0.7, 'nest', tint, out, rnd, 0.9);
    else if (k > 0.9985) { const h = 0.7 + rnd() * 1.4, t = V3(-out.z, 0, out.x); hang(plants, p.clone().addScaledVector(out, 0.03), p.clone().addScaledVector(out, 0.2).add(V3(0, -h, 0)), t.multiplyScalar(0.3 + rnd() * 0.2), out, { cell: 'vineA', top: tint, low: tint, w0: 0.05, w1: 0.4, ph: rnd() * TAU }); }
  });

  // limbs and ropes join the relief: same attributes
  const lg = limbs.build(false, false), n3 = lg.getAttribute('color').count, c4 = new Float32Array(n3 * 4), c3 = lg.getAttribute('color');
  for (let i = 0; i < n3; i++) c4.set([c3.getX(i), c3.getY(i), c3.getZ(i), 0.75], i * 4);
  lg.setAttribute('color', new THREE.BufferAttribute(c4, 4));
  return { roots: roots.geometry, limbs: lg, crown: crown.build(true, true), plants: plants.build(true, true), rootTriangles: roots.triangles };
}

export function buildBanyan(renderer: THREE.WebGLRenderer, kit: MetroMaterials): BanyanBuild {
  const group = new THREE.Group(); group.name = 'metroBanyan';
  const { roots, limbs: lg, crown: cg, plants: pg, rootTriangles } = farmed('cavern/banyan', banyanShapes);
  const bark = new THREE.MeshStandardMaterial({ name: 'metroDeepBanyanBark', color: 0xffffff, vertexColors: true, roughness: 0.93, metalness: 0, envMapIntensity: 1.6 }), tex = { value: kit.deep.strata.map };
  patchForest(bark, 'banyan', {});
  const prev = bark.onBeforeCompile.bind(bark);
  bark.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    Object.assign(sh.uniforms, { uRough: tex });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRough;')
      // vertex alpha: bare bark 1 .. mossed over 0. Long wrinkles down the roots, rings of pores across them, moss as a pelt
      .replace('#include <color_fragment>', /* glsl */ `
  float bkH;
  {
    vec3 w = cvWeights(normalize(vSfN)); float bare = vColor.a;
    vec4 n1 = cvNoise(vSfP, w, vec2(1.7, 0.19)), n2 = cvNoise(vSfP, w, vec2(1.3, 1.47)), n3 = cvNoise(vSfP, w, vec2(0.31, 1.33)), n4 = cvNoise(vSfP, w, vec2(0.37, 0.41));
    n2.g = n2.g * 0.45 + n2.a * 0.3 + n4.r * 0.25;
    float chip = dot(cvTri(uRough, vSfP, w, 0.61).rgb, vec3(0.33)) * 13.0;
    float wrinkle = n1.g * 0.6 + n1.b * 0.5, pore = smoothstep(0.62, 0.82, n3.a);
    vec3 c = vColor.rgb * mix(0.5 + 1.0 * n2.g, (0.5 + 0.75 * wrinkle) * (0.55 + 0.42 * chip) * (1.0 - 0.3 * pore) * (0.75 + 0.5 * n4.g), bare);
    diffuseColor.rgb = c;
    bkH = mix(n2.g * 0.06 + n2.a * 0.025, wrinkle * 0.075 + chip * 0.018 - pore * 0.012, bare);
  }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = cvBump(-vViewPosition, normal, bkH);');
  };
  bark.customProgramCacheKey = () => 'cavernBanyan';
  installSurface(bark, 'bark', { dapple: 0.62, pool: 0, spill: 0.14 });
  const wood = new THREE.Mesh(roots, bark), branches = new THREE.Mesh(lg, bark);
  wood.renderOrder = 1; wood.name = 'banyanRoots'; branches.name = 'banyanLimbs';
  const leaf = foliageMaterial(renderer, 'metroBanyanLeaves', 'garden', 1.5), fern = foliageMaterial(renderer, 'metroBanyanPlants', 'jungle', 1.8), cm = new THREE.Mesh(cg, leaf), pm = new THREE.Mesh(pg, fern);
  cm.name = 'banyanCrown'; pm.name = 'banyanPlants';
  for (const m of [wood, branches, cm]) m.castShadow = true;
  for (const m of [wood, branches, cm, pm]) { m.receiveShadow = true; group.add(m); }
  pm.userData.noShadow = true;
  return { group, deepMaterials: [bark, leaf, fern], triangles: rootTriangles + (lg.index!.count + cg.index!.count + pg.index!.count) / 3 };
}

/** What is left of the shell where the banyan came through: broken slabs of its stone, pushed out and tipped by the roots. Drawn with the shell. */
export function brokenSlabs(skin: Skin): void {
  const rnd = rng(31), P = EAST_PATCH;
  const slab = (u: number, y: number, r: number, tip: number): void => {
    const k = eastRelief(u, y), q = P.point(u, y, Math.max(k.skin, Math.min(k.inset, k.skin + 0.9)) + 0.12), n = new THREE.Vector3(q.nx, 0, q.nz), t = new THREE.Vector3(-q.nz, 0, q.nx), away = Math.sign(u - EAST_U) || 1;
    if (mouthDistance(q.x, q.z, y) < r + 0.7 || y < CAVERN.baseFloorY + 2) return;
    const f = n.clone().addScaledVector(t, -tip * away * (0.6 + rnd() * 0.5)).add(new THREE.Vector3(0, (rnd() - 0.35) * tip * 1.2, 0)).normalize(), a = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), f).normalize(), b = new THREE.Vector3().crossVectors(f, a), N = 5 + Math.floor(rnd() * 3), a0 = rnd() * 6.28, thick = 0.22 + rnd() * 0.16;
    const ring = Array.from({ length: N }, (_, i) => { const th = a0 + ((i + (rnd() - 0.5) * 0.55) / N) * 6.283, w = r * (0.72 + rnd() * 0.45); return new THREE.Vector3(q.x, y, q.z).addScaledVector(a, Math.cos(th) * w * 1.15).addScaledVector(b, Math.sin(th) * w * 0.85); });
    const mk = (p: THREE.Vector3, nr: THREE.Vector3, c: number, g: number): Vert => ({ p, n: nr, u: 0, v: 0, c: [c, c, c], core: 0, wash: 0.2, g, a: 0, y: 0 }), mid = ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / N), g = 0.25 + rnd() * 0.5, d = 0.75 + rnd() * 0.2;
    // worn arris: the face is a little smaller than the slab
    const face = ring.map((p) => p.clone().lerp(mid, 0.06).addScaledVector(f, 0.05)), back = ring.map((p) => p.clone().addScaledVector(f, -thick));
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      skin.tri(mk(mid.clone().addScaledVector(f, 0.05), f, d, g), mk(face[i]!, f, d, g), mk(face[j]!, f, d, g));
      const e = new THREE.Vector3().crossVectors(ring[j]!.clone().sub(ring[i]!), f).normalize(), en = e.clone().add(f).normalize();
      const quad = (p: THREE.Vector3[], nr: THREE.Vector3, c: number): void => { const v = p.map((x) => mk(x, nr, c, g * 0.4)); skin.tri(v[0]!, v[1]!, v[2]!); skin.tri(v[0]!, v[2]!, v[3]!); };
      quad([ring[i]!, ring[j]!, face[j]!, face[i]!], en, d * 1.1); quad([back[i]!, back[j]!, ring[j]!, ring[i]!], e, d * 0.95);
    }
  };
  for (const s of [-1, 1]) for (let y = -38; y > -69; y -= 1.5 + rnd() * 1.3) {
    let u = EAST_U; for (let d = 4; d < 26; d += 0.25) if (breach(EAST_U + s * d, y) < 0.5) { u = EAST_U + s * d; break; }
    slab(u + s * (0.2 + rnd() * 0.6), y, 0.8 + rnd() * 0.95, 0.35 + rnd() * 0.5);
    if (rnd() < 0.55) slab(u + s * (1.7 + rnd() * 1.3), y + rnd(), 0.5 + rnd() * 0.6, 0.15 + rnd() * 0.35);
  }
}
