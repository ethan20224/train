import * as THREE from 'three';
import { DROPLETS, FUNICULAR, OCULUS, SKY } from '../../../layoutMetro';
import { STATIONS, W, noise2, shellInset } from '../../../metro/cavernShell';
import { rng, ss, WEST_PATCH, westRelief } from '../../../metro/cavernRelief';
import { forestGroundY } from '../../../metro/forestGround';
import { waterSd } from '../../../metro/streamPlan';
import { walkSamples } from '../../../metro/walks';
import { CELL, Mesher, MOSS, bezier, card, mixc, patchForest, tube, type RGB } from '../forest';
import { foliageMaterial, hang, tuft } from './foliage';
import { installSurface } from './surface';

/**
 * Taller trees than the forest beds can hold: two old giants whose crowns close over the ends of the transept just under the sky, and trees that
 * have rooted in the walls and the cliff and lean out over the hall. Their crowns throw the dappled shade on the floors (static shadow map).
 *
 * Budget: 3 draw calls (wood, leaves, what hangs in them).
 */
export interface TreesBuild { group: THREE.Group; deepMaterials: THREE.Material[]; triangles: number }
const TAU = Math.PI * 2, BARK: RGB = [0.26, 0.195, 0.14], v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export function buildTrees(renderer: THREE.WebGLRenderer): TreesBuild {
  const group = new THREE.Group(); group.name = 'metroCavernTrees';
  const rnd = rng(2208), wood = new Mesher(), leaf = new Mesher(), hung = new Mesher(), ws = walkSamples(), walks = [...ws.ground, ...ws.air];
  /** Clear of the sky, the hanging drops, the funicular, the Meridian trains and everybody's head. */
  const free = (p: THREE.Vector3, r: number): boolean => p.y + r < SKY.y - 0.7
    && (p.y + r < DROPLETS.yBottomMin - 0.6 || Math.hypot(p.x - OCULUS.cx, p.z - OCULUS.cz) - r > DROPLETS.rOuter + 0.4) && !(p.x > 24 && Math.abs(p.z - FUNICULAR.z) < 3 + r) && Math.abs(p.x) - r > 13.4
    && !walks.some((w) => p.y + r > w.y - 0.5 && p.y - r < w.y + 2.7 && Math.hypot(w.x - p.x, w.z - p.z) < 1.35 + r);
  const crown = (c: THREE.Vector3, rh: number, rv: number, from: THREE.Vector3, r0: number, limbs: number): void => {
    const tips: THREE.Vector3[] = [], under: THREE.Vector3[] = [];
    for (let k = 0; k < limbs; k++) {
      const az = (k / limbs) * TAU + rnd() * 0.6, q = 0.55 + rnd() * 0.45, end = c.clone().add(v3(Math.cos(az) * rh * q, (rnd() - 0.25) * rv * 0.9, Math.sin(az) * rh * q)), pts = bezier(from, from.clone().lerp(end, 0.45).add(v3(0, rv * 0.3, 0)), end, 9);
      if (!free(end, 0.3)) continue;
      tube(wood, pts, 7, (s) => r0 * (0.55 - 0.45 * s) + 0.02, (s) => mixc(BARK, MOSS, 0.5 + 0.3 * (1 - s)), 0);
      tips.push(end, pts[6]!, pts[4]!); under.push(...pts.slice(4));
      const e2 = pts[5]!.clone().add(v3(Math.cos(az + 0.9) * rh * 0.4, rv * 0.4 * rnd(), Math.sin(az + 0.9) * rh * 0.4));
      if (free(e2, 0.3)) { tube(wood, bezier(pts[5]!, pts[5]!.clone().lerp(e2, 0.5).add(v3(0, 0.3, 0)), e2, 5), 5, (s) => r0 * 0.24 * (1 - 0.8 * s) + 0.015, () => mixc(BARK, MOSS, 0.6), 0); tips.push(e2); }
    }
    const nrm = (p: THREE.Vector3): THREE.Vector3 => { const d = p.clone().sub(c); d.y *= rh / rv; return d.normalize().multiplyScalar(0.75).add(v3(0, 0.4, 0)).normalize(); };
    const clump = (p: THREE.Vector3): void => {
      const size = (1.5 + rnd() * 0.9) * (rh > 4 ? 1.2 : 0.95); if (!free(p, size * 0.42)) return;
      const lift = ss(c.y - rv, c.y + rv, p.y), tone = 0.8 + rnd() * 0.32, tint: RGB = [tone * (0.95 + 0.3 * lift), tone * (1 + 0.16 * lift), tone * 0.85], ph = rnd() * TAU;
      for (let q = 0; q < 2; q++) { const yaw = rnd() * TAU, pitch = q ? 1.35 + rnd() * 0.3 : (rnd() - 0.5) * 1.2; card(leaf, p, v3(Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(size / 2), v3(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)).multiplyScalar(size / 2), rnd() < 0.5 ? CELL.leafA : CELL.leafB, tint, nrm, 0.6, 1, ph); }
    };
    for (const p of tips) for (let k = 0; k < 2; k++) clump(p.clone().add(v3((rnd() - 0.5) * 1.4, (rnd() - 0.3) * 1.1, (rnd() - 0.5) * 1.4)));
    // leaves on the upper shell of the crown, with gaps for the sun
    for (let k = 0; k < rh * rh * 2.5; k++) { const u = rnd() * TAU, v = Math.acos(1 - 1.25 * rnd()), q = 0.72 + 0.3 * rnd(), p = c.clone().add(v3(Math.cos(u) * Math.sin(v) * rh * q, Math.cos(v) * rv * q, Math.sin(u) * Math.sin(v) * rh * q)); if (noise2(p.x * 0.5 + 40, p.z * 0.5) > 0.36) clump(p); }
    for (const p of under) {
      if (rnd() < 0.55) { const L = 0.9 + rnd() ** 1.5 * (rh > 4 ? 5.5 : 2.6), yaw = rnd() * TAU, n = v3(Math.cos(yaw), 0, Math.sin(yaw)), foot = p.clone().add(v3(0, -L, 0)); if (free(p.clone().lerp(foot, 0.6), L * 0.4)) hang(hung, p, foot, v3(-n.z, 0, n.x).multiplyScalar(0.25 + rnd() * 0.3), n, { cell: rnd() < 0.55 ? 'vineA' : 'vineB', top: [0.9, 0.9, 0.75], low: [1.1, 1.05, 0.8], w0: 0.3, w1: 0.8 + L * 0.2, ph: rnd() * TAU }); }
      if (rnd() < 0.22) tuft(hung, p.clone().add(v3(0, 0.05, 0)), 0.7 + rnd() * 0.6, rnd() < 0.6 ? 'nest' : rnd() < 0.6 ? 'bromeliad' : 'orchid', [1, 1, 1], v3(Math.cos(rnd() * TAU), 0, Math.sin(rnd() * TAU)).normalize(), rnd, 0.2);
    }
  };

  // ---- the giants: [x, z, trunk radius, crown centre, radii]
  for (const [x, z, r, cx, cy, cz, rh, rv] of [[-51.5, 58.7, 0.62, -47.6, -39.5, 63.4, 6.4, 3.3], [42.6, 90.4, 0.78, 45.4, -39.8, 87.2, 5.8, 3.4]] as const) {
    if (waterSd(x, z) < 0.6 + r || walks.some((w) => w.y < -60 && Math.hypot(w.x - x, w.z - z) < r * 3 + 1.4)) continue;
    const foot = v3(x, forestGroundY(x, z) - 0.3, z), head = v3((x + cx * 2) / 3, cy - rv * 0.7, (z + cz * 2) / 3), ph = rnd() * TAU, spine = bezier(foot, v3(x + (rnd() - 0.5) * 1.6, -56, z), head, 20);
    tube(wood, spine, 16, (s, th) => { const f = Math.max(0, 1 - s / 0.17); return r * (1.05 - 0.5 * s) * (1 + 1.9 * f * f * (0.25 + 0.75 * Math.max(0, Math.cos(5 * th + ph)) ** 3) + 0.05 * Math.sin(th * 4 + s * 9)); }, (s, th) => mixc(BARK, MOSS, Math.min(1, Math.max(0, 0.3 + 0.45 * Math.cos(th - ph) + 0.45 * noise2(th * 2 + 9, s * 12) - 0.2 * s))), 0);
    crown(v3(cx, cy, cz), rh, rv, head, r * 0.85, 11);
    // a strangler climbing the trunk
    for (let k = 0; k < 26; k++) { const s = 0.12 + rnd() * 0.8, p = spine[Math.round(s * 20)]!, az = rnd() * TAU, n = v3(Math.cos(az), 0, Math.sin(az)), q = p.clone().addScaledVector(n, r * (1.08 - 0.5 * s) + 0.04), L = 1.2 + rnd() * 1.6; hang(hung, q.clone().add(v3(0, L / 2, 0)), q.clone().add(v3(0, -L / 2, 0)).addScaledVector(n, 0.12), v3(-n.z, 0, n.x).multiplyScalar(0.35 + rnd() * 0.3), n, { cell: rnd() < 0.55 ? 'ivy' : 'vineA', top: [0.6, 0.65, 0.5], low: [1, 1.05, 0.8], w0: 0, w1: 0.25, ph: rnd() * TAU }); }
  }

  // ---- trees rooted in the walls: [wall, along it, height of the root, reach, crown radius]
  const wallTree = (i: number, y: number, reach: number, rh: number): void => {
    const b = STATIONS[i]!.at(y), n = v3(b.nx, 0, b.nz), t = v3(-b.nz, 0, b.nx), inset = i >= WEST_PATCH.from && i <= WEST_PATCH.to ? Math.max(westRelief(WEST_PATCH.uOf(i), y).inset, shellInset(i, y)) : shellInset(i, y), root = v3(b.x, y, b.z).addScaledVector(n, inset - 0.25), rv = rh * 0.62, c = root.clone().addScaledVector(n, reach + 0.25).addScaledVector(t, (rnd() - 0.5) * 1.8).add(v3(0, 3.4 + rnd() * 1.6, 0));
    if (!free(c, rh * 0.6)) return;
    const head = c.clone().add(v3(0, -rv * 0.6, 0)), spine = bezier(root, root.clone().addScaledVector(n, reach * 0.85).add(v3(0, 0.5, 0)), head, 11), r = 0.16 + rh * 0.055;
    tube(wood, spine, 9, (s) => r * (1.5 - s * 0.9 + 1.3 * Math.max(0, 1 - s / 0.14) ** 2), (s, th) => mixc(BARK, MOSS, 0.4 + 0.35 * noise2(th * 2, s * 7)), 0);
    // its roots grip the wall below
    for (let k = 0; k < 6; k++) { const s = (k - 2.5) * 0.42 + (rnd() - 0.5) * 0.3, L = 1.6 + rnd() * 3, pts = [0, 0.33, 0.66, 1].map((f) => { const yy = y - f * L + 0.1, q = STATIONS[i]!.at(yy), ii = i >= WEST_PATCH.from && i <= WEST_PATCH.to ? westRelief(WEST_PATCH.uOf(i), yy).inset : shellInset(i, yy); return v3(q.x, yy, q.z).addScaledVector(n, Math.max(ii, shellInset(i, yy)) + 0.05).addScaledVector(t, s * (0.5 + f * 1.5)); }); tube(wood, [root.clone().addScaledVector(n, 0.3), ...pts], 6, (f) => 0.13 * (1 - 0.75 * f) + 0.02, () => mixc(BARK, MOSS, 0.45), 0); }
    crown(c, rh, rv, head, r, 6);
  };
  const near = (wall: number, x: number, z: number): number => STATIONS.reduce((best, s, i) => { if (s.wall !== wall) return best; const p = s.at(-60), q = STATIONS[best]!.at(-60); return STATIONS[best]!.wall !== wall || Math.hypot(p.x - x, p.z - z) < Math.hypot(q.x - x, q.z - z) ? i : best; }, 0);
  for (const [w, x, z, y, reach, rh] of [
    [W.transNW, -29, 94, -51, 3.4, 3.2], [W.transNW, -39.5, 94, -55.5, 3.8, 3.4], [W.transNW, -49, 94, -47.5, 3.4, 3.0], [W.transNE, 27, 94, -53.5, 3.4, 3.2], [W.transNE, 35.5, 94, -49.5, 3.0, 2.9],
    [W.transSE, 27.5, 54, -50.5, 3.2, 3.0], [W.transSE, 37.5, 54, -53.5, 3.6, 3.3], [W.armNE, 20, 101, -54, 1.7, 2.3], [W.armNE, 20, 113, -49.5, 1.6, 2.2], [W.armNW, -20, 98.5, -50, 1.6, 2.2], [W.armNW, -20, 109, -55.5, 1.8, 2.4], [W.armNW, -20, 119, -50.5, 1.6, 2.2], [W.west, -60, 86, -52, 2.8, 2.7], [W.west, -60, 61.5, -57, 2.4, 2.4],
  ] as const) wallTree(near(w, x, z), y, reach, rh);

  const bark = new THREE.MeshStandardMaterial({ name: 'metroCavernTreeBark', color: 0xffffff, vertexColors: true, roughness: 0.93, metalness: 0, envMapIntensity: 1.5 });
  patchForest(bark, 'cavernTree', {});
  const prev = bark.onBeforeCompile.bind(bark);
  bark.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float btH; { vec3 w = cvWeights(normalize(vSfN)); vec4 a = cvNoise(vSfP, w, vec2(1.9, 0.17)), b = cvNoise(vSfP, w, vec2(1.5, 1.6)); btH = (a.g * 0.6 + a.b * 0.5) * 0.7 + b.a * 0.3; diffuseColor.rgb *= 0.45 + 1.0 * btH; btH *= 0.06; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = cvBump(-vViewPosition, normal, btH);');
  };
  bark.customProgramCacheKey = () => 'cavernTreeBark';
  installSurface(bark, 'treeBark', { dapple: 0.5, pool: 0.3, spill: 0.12 });
  const leaves = foliageMaterial(renderer, 'metroCavernTreeLeaves', 'garden', 1.4), hanging = foliageMaterial(renderer, 'metroCavernTreeVines', 'jungle', 1.4), geo = [wood.build(false, false), leaf.build(true, true), hung.build(true, true)], mats = [bark, leaves, hanging];
  let triangles = 0;
  geo.forEach((g, i) => { const m = new THREE.Mesh(g, mats[i]!); m.name = ['cavernTreeWood', 'cavernTreeLeaves', 'cavernTreeVines'][i]!; m.castShadow = i < 2; m.receiveShadow = true; if (i === 2) m.userData.noShadow = true; triangles += g.index!.count / 3; group.add(m); });
  return { group, deepMaterials: mats, triangles };
}
