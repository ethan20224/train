import * as THREE from 'three';
import { farmed } from '../../../core/farm';
import { CAVERN_SHELL } from '../../../layoutMetro';
import { ARMS, LEDGES, STATIONS, beds, ledgeBeds, rockColumn, rockHeight, ROCK_ROWS, ROCK_STEPS, OPENINGS, skinInset, type Bed } from '../../../metro/cavernShell';
import { CELL, Mesher, card, frond, mulberry32, type Cell, type RGB } from '../forest';
import { foliageMaterial } from './foliage';
import { cavernLight } from './surface';
import { WF_GLSL } from './waterGlsl';

/**
 * The garden on the shell: every planted fold and crescent ledge (src/metro/cavernShell.ts) is a layered bed: small trees, shrubs rising to
 * the wall, ferns, drifts of blossom, and vines spilling over the white lip. Terraces also carry a narrow water channel; thin sheets of water step from each channel to the terrace below. Cards share the forest's
 * atlas, wind and mist shader. The forest stream's spring at the foot of the south-west corner uses the same water.
 *
 * Budget: 5 draw calls (planting in four frustum-culled parts, water).
 */
export interface TerracesBuild { group: THREE.Group; deepMaterials: THREE.Material[]; fireflies: Array<readonly [number, number, number]>; stats: { triangles: number } }

const FOLDS = [0, 1, 2, 3] as const;
interface Spill { station: number; fold: number }

interface TerraceShapes { parts: Record<string, THREE.BufferGeometry>; water: THREE.BufferGeometry; fireflies: Array<readonly [number, number, number]> }
export function terraceShapes(): TerraceShapes {
  const rnd = mulberry32(4207), TAU = Math.PI * 2;
  const parts = { south: new Mesher(), north: new Mesher(), east: new Mesher(), west: new Mesher() };
  const water = new Mesher();
  const fireflies: Array<readonly [number, number, number]> = [];

  /** World frame of a station: point at inset i and height y, normal into the cavern, tangent along the wall. */
  const at = (station: number, i: number, y: number): THREE.Vector3 => { const b = STATIONS[station]!.at(y); return new THREE.Vector3(b.x + b.nx * i, y, b.z + b.nz * i); };
  const frame = (station: number, y: number): { n: THREE.Vector3; t: THREE.Vector3 } => { const b = STATIONS[station]!.at(y); return { n: new THREE.Vector3(b.nx, 0, b.nz), t: new THREE.Vector3(-b.nz, 0, b.nx).negate() }; };

  const all = FOLDS.map((f) => beds(f));
  const small = LEDGES.map((l) => ledgeBeds(l));
  // ---- spills: up to two per terrace and long wall, only where the drop to the terrace below is clear of the crescent ledges
  const spills: Spill[] = [];
  for (const w of ARMS) for (const f of FOLDS) {
    const lo = f > 0 ? all[f - 1]!.find((b) => b.wall === w)!.F : -80;
    const on = all[f]!.filter((b) => b.wall === w && b.k > 0.95 && !LEDGES.some((l) => l.wall === w && b.station >= l.from - 1 && b.station <= l.to + 1 && l.y < b.F && l.y > lo));
    let last = -99;
    for (const p of [0.3, 0.8]) { const b = on[Math.round(p * (on.length - 1))]; if (b && b.station - last > 8) { spills.push({ station: b.station, fold: f }); last = b.station; } }
  }
  const nearSpill = (b: Bed): boolean => spills.some((s) => s.station === b.station && (s.fold === b.fold || s.fold === b.fold + 1));

  // ---- planting. The leaf clumps are painted green; colours above 1 turn the same clump into fresh growth or golden foliage.
  const GREENS: readonly RGB[] = [[1, 1.05, 0.85], [0.78, 0.9, 0.8], [1.35, 1.2, 0.7], [0.8, 1, 1.05], [1.2, 1.12, 0.75]];
  const BLOOM: readonly RGB[] = [[1.5, 1.35, 0.7], [1.65, 1.2, 0.7], [1.35, 1.4, 0.75]];
  const soft = (x: number): number => { const i = Math.floor(x), fr = x - i, h = (k: number): number => { const v = Math.sin(k * 127.1) * 43758.5453; return v - Math.floor(v); }; return h(i) + (h(i + 1) - h(i)) * fr * fr * (3 - 2 * fr); };
  /** The kind of plant drifts along a bed, so neighbours match and ten metres on it is another garden. */
  const greenAt = (b: Bed, salt: number): RGB => { const v = soft(b.station * 0.23 + b.F * 3.7 + salt) * GREENS.length, g = GREENS[Math.min(GREENS.length - 1, Math.floor(v))]!, tone = 0.72 + rnd() * 0.4; return [g[0] * tone, g[1] * tone, g[2] * tone]; };
  const leaf = (): Cell => (rnd() < 0.5 ? CELL.leafA : CELL.leafB);
  const STEM: Cell = [0.249, 0.749, 0.251, 0.751];

  const plant = (b: Bed, step: number): void => {
    const mid = at(b.station, b.T, b.F), m = mid.x > 45 ? parts.east : mid.x < -59 ? parts.west : mid.z < 74 ? parts.south : parts.north;
    const { n, t } = frame(b.station, b.F), depth = b.T - b.B, soilY = b.F - 0.28, channel = b.fold >= 0 ? 0.62 : 0.26, back = b.B + 0.08, front = b.B + Math.max(0.3, depth - channel), wet = nearSpill(b), dens = b.k * Math.min(1.25, step), face = Math.atan2(n.z, n.x);
    const place = (u = rnd()): { p: THREE.Vector3; u: number } => ({ p: at(b.station, back + u * (front - back), soilY).addScaledVector(t, (rnd() - 0.5) * step), u });
    const up = (nk: number): THREE.Vector3 => n.clone().multiplyScalar(nk).add(new THREE.Vector3(0, 0.9, 0)).normalize();
    const clump = (c: THREE.Vector3, size: number, tint: RGB, nr: THREE.Vector3, sway: number): void => {
      const yaw = rnd() * TAU, lean = (rnd() - 0.5) * 1.1, a = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(size / 2), up2 = new THREE.Vector3(-Math.sin(yaw) * Math.sin(lean), Math.cos(lean), Math.cos(yaw) * Math.sin(lean)).multiplyScalar(size / 2);
      card(m, c, a, up2, leaf(), tint, () => nr, sway * 0.4, sway, rnd() * TAU);
    };
    // low cushions along the front, shrubs rising to the wall
    for (let k = 0; k < Math.round(11 * dens); k++) {
      const { p, u } = place(), size = (0.62 + rnd() ** 2 * 0.95) * (1.45 - 0.75 * u) * (wet ? 0.6 : 1), tint = greenAt(b, u > 0.55 ? 40 : 0);
      clump(p.clone().add(new THREE.Vector3(0, size * 0.34 + rnd() * 0.95 * (1 - u) * (wet ? 0.3 : 1), 0)), size, tint, up(0.55), 0.6);
      if (k % 2 === 0) clump(p.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.3, size * 0.3, (rnd() - 0.5) * 0.3)), size * 0.9, tint, up(0.7), 0.4);
    }
    // ferns arching over the channel, and now and then a big one a head taller than the parapet
    const fernAt = (p: THREE.Vector3, size: number, fronds: number, segs: number, fan: number): void => {
      const tone = 0.78 + rnd() * 0.36, ph = rnd() * TAU, warm = rnd() < 0.3 ? 1.35 : 0.95;
      for (let k = 0; k < fronds; k++) frond(m, p, face + ((k - (fronds - 1) / 2) / (fronds / 2)) * fan + (rnd() - 0.5) * 0.3, 1.1 + rnd() * 0.3, -0.25 - rnd() * 0.5, size * (0.8 + rnd() * 0.4), size * 0.38, segs, rnd() < 0.5 ? CELL.frondA : CELL.frondB, [tone * warm, tone, tone * 0.76], 0.5, ph + k);
    };
    if (rnd() < 0.8 * dens) fernAt(place(0.4 + rnd() * 0.6).p, 0.8 + rnd() * 0.7, 6, 3, 1.5);
    if (depth > 0.85 && !wet && rnd() < 0.36 * dens) fernAt(place(0.35).p.add(new THREE.Vector3(0, 0.3, 0)), 1.6 + rnd() * 0.9, 8, 5, 1.9);
    // small trees with airy crowns, one every eight metres or so on the deep terraces
    if (b.fold >= 0 && depth > 1.2 && !wet && (b.station + b.fold * 4) % 9 === 0) {
      const foot = place(0.3).p, h = 2.1 + rnd() * 1.3, lean = 0.25 + rnd() * 0.35, tint = greenAt(b, 80), blossom = rnd() < 0.3 ? BLOOM[Math.floor(rnd() * BLOOM.length)]! : null;
      const top = foot.clone().addScaledVector(n, lean).addScaledVector(t, (rnd() - 0.5) * 0.6).add(new THREE.Vector3(0, h, 0));
      for (const q of [0, 1, 2]) { // three slim stems
        const e = top.clone().addScaledVector(t, (q - 1) * 0.55).add(new THREE.Vector3(0, -0.2 * q, 0)), c = foot.clone().lerp(e, 0.5), d = e.clone().sub(foot).multiplyScalar(0.5), w = 0.028;
        card(m, c, t.clone().multiplyScalar(w), d, STEM, [2.6, 0.55, 2.2], () => n, 0, 0.35, 1);
        card(m, c, n.clone().multiplyScalar(w), d, STEM, [2.2, 0.45, 1.9], () => t, 0, 0.35, 1);
      }
      for (let k = 0; k < 20; k++) {
        const v = new THREE.Vector3(rnd() - 0.5, (rnd() - 0.42) * 0.75, rnd() - 0.5).multiplyScalar(2.1), c = top.clone().addScaledVector(t, v.x).addScaledVector(n, v.z * 0.7).add(new THREE.Vector3(0, v.y, 0));
        clump(c, 0.55 + rnd() * 0.5, blossom && rnd() < 0.55 ? blossom : tint, v.clone().setY(v.y + 0.9).normalize(), 0.9);
      }
    }
    // flowers: loose drifts of blossom among the leaves, a few bromeliads and orchids
    const bloom = soft(b.station * 0.31 + b.F * 1.9 + 200);
    if (bloom > 0.62) for (let k = 0; k < Math.round(3 * dens); k++) { const { p, u } = place(), c = BLOOM[Math.floor(soft(b.station * 0.11 + b.F) * 2.999)]!, q = 0.75 + rnd() * 0.4; clump(p.add(new THREE.Vector3(0, 0.3 + rnd() * 0.7 * (1.2 - u), 0)), 0.32 + rnd() * 0.3, [c[0] * q, c[1] * q, c[2] * q], up(0.6), 0.6); }
    if (rnd() < 0.24 * dens) {
      const { p } = place(0.5 + rnd() * 0.5), sz = 0.6 + rnd() * 0.25, yaw = face + Math.PI / 2;
      card(m, p.clone().add(new THREE.Vector3(0, sz * 0.62, 0)), new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(sz / 2), new THREE.Vector3(0, sz / 2, 0), rnd() < 0.45 ? CELL.orchid : CELL.bromeliad, [1, 1, 1], () => up(0.8), 0.05, 0.4, rnd() * TAU);
    }
    // plants spilling over the lip in drifts: clean white ledge shows between them
    const drift = 1.5 * soft(b.station * 0.2 + b.F * 0.9 + 11) - 0.12 + 0.25 * soft(b.station * 0.9 + 3);
    if (!wet && drift > 0.38) for (let k = 0; k < Math.round((1.5 + drift * 4) * dens); k++) {
      const x = (rnd() - 0.5) * step, tint = greenAt(b, 120), ph = rnd() * TAU, nr = n.clone().multiplyScalar(0.85).add(new THREE.Vector3(0, 0.35, 0)).normalize(), kind = rnd();
      if (kind < 0.5) { // hanging fronds and beards
        const base = at(b.station, b.T - 0.12, b.F - 0.03).addScaledVector(t, x), moss = kind < 0.16, L = (0.7 + rnd() * 1.5) * (0.6 + drift * 0.5), w = (moss ? 0.3 : 0.42) + rnd() * 0.3, c = base.clone().addScaledVector(n, 0.2).add(new THREE.Vector3(0, -L / 2 + 0.1, 0));
        card(m, c, t.clone().multiplyScalar(w / 2), new THREE.Vector3(0, moss ? L / 2 : -L / 2, 0).addScaledVector(n, 0.05), moss ? CELL.mossA : rnd() < 0.5 ? CELL.frondA : CELL.frondB, moss ? [0.75, 1, 0.55] : tint, () => nr, 0.05, 0.6, ph);
        continue;
      }
      // a runner of leaf clumps creeping down the ledge, smaller as it goes
      const runs = 1 + Math.floor(rnd() ** 1.5 * (2.5 + drift * 8));
      let y = b.F + 0.08, side = x;
      for (let q = 0; q < runs; q++) {
        const roll = rnd() * TAU, sz = (0.52 + rnd() * 0.42) * (1 - 0.06 * q), tilt = q === 0 ? 0.75 : 1.2 + rnd() * 0.3, skinI = b.fold < 0 || q < 3 ? b.T : skinInset(b.station, y - sz * 0.4);
        // below the lip the clumps lean back under it, so from the garden you see leaves, not their edges
        const down = new THREE.Vector3(0, -Math.sin(tilt), 0).addScaledVector(n, (q === 0 ? 1 : -1.3) * Math.cos(tilt)), ca = Math.cos(roll) * (sz / 2), sa = Math.sin(roll) * (sz / 2);
        card(m, at(b.station, skinI + 0.1 + rnd() * 0.12, y - sz * 0.28).addScaledVector(t, side), t.clone().multiplyScalar(ca).addScaledVector(down, sa), down.clone().multiplyScalar(ca).addScaledVector(t, -sa), leaf(), tint, () => nr, 0.06, 0.3, ph);
        y -= sz * 0.34; side += (rnd() - 0.5) * 0.35;
      }
    }
    if (rnd() < 0.4) { const p = place().p; fireflies.push([p.x, p.y + 0.5 + rnd() * 2.2, p.z]); }
  };
  for (const list of [...all, ...small]) list.forEach((b, i) => {
    const next = list[i + 1];
    if (!next || next.station !== b.station + 1 || b.k < 0.25 || b.T - b.B < 0.35) return;
    const step = at(next.station, b.T, b.F).distanceTo(at(b.station, b.T, b.F));
    if (step < 2.5) plant(b, step);
  });

  // ---- where the shell leaves the rock: ferns, cushions and hanging beards along the ragged edge
  STATIONS.forEach((st, i) => {
    const col = rockColumn(i * ROCK_STEPS), top = col[ROCK_ROWS - 4]!;
    if (rockHeight(st.s, i * 0.88) < 1.2) return;
    const b = st.at(top.y), n = new THREE.Vector3(b.nx, 0, b.nz), t = new THREE.Vector3(b.nz, 0, -b.nx), m = top.x > 45 ? parts.east : top.x < -59 ? parts.west : top.z < 74 ? parts.south : parts.north, v = soft(i * 0.31 + 50);
    if (OPENINGS.some((o) => o.kind === 'mouth' && o.wall === st.wall && Math.abs(b.a - (o.rim[0]![0] + o.rim[o.rim.length - 1]![0]) / 2) < 4.2)) return;
    const p = new THREE.Vector3(top.x, top.y + 0.05, top.z), face = Math.atan2(b.nz, b.nx);
    if (v > 0.35 && rnd() < 0.75) { const size = 0.7 + rnd() * 0.8, tone = 0.72 + rnd() * 0.3; for (let k = 0; k < 6; k++) frond(m, p, face + ((k - 2.5) / 3) * 1.6, 0.9 + rnd() * 0.4, -0.5 - rnd() * 0.4, size * (0.8 + rnd() * 0.4), size * 0.4, 3, rnd() < 0.5 ? CELL.frondA : CELL.frondB, [tone * 0.95, tone, tone * 0.75], 0.4, rnd() * TAU); }
    for (let k = 0; k < Math.round(1 + v * 4); k++) {
      const q = col[ROCK_ROWS - 3 - Math.floor(rnd() * 6)]!, sz = 0.35 + rnd() * 0.45, g = GREENS[Math.floor(rnd() * 2)]!, yaw = rnd() * TAU, nr = n.clone().multiplyScalar(0.6).add(new THREE.Vector3(0, 0.7, 0)).normalize();
      card(m, new THREE.Vector3(q.x, q.y + sz * 0.2, q.z).addScaledVector(n, 0.08).addScaledVector(t, (rnd() - 0.5) * 0.9), new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(sz / 2), new THREE.Vector3(0, sz * 0.4, 0).addScaledVector(n, sz * 0.25), leaf(), [g[0] * 0.8, g[1] * 0.85, g[2] * 0.7], () => nr, 0.1, 0.4, rnd() * TAU);
    }
  });

  // ---- water: channels along every planted fold, spills between them. colour attribute: (kind, strength, seed); uv: metres
  const wv = (p: THREE.Vector3, u: number, v: number, kind: number, k: number, n: THREE.Vector3): number => water.vert(p, u, v, [kind, k, 0.5], n);
  const UP = new THREE.Vector3(0, 1, 0);
  for (const f of FOLDS) {
    const list = all[f]!;
    let prev: { a: number; b: number; station: number } | null = null, u = 0;
    for (const b of list) {
      const depth = b.T - b.B, y = b.F - 0.17, k = Math.min(1, Math.max(0, (depth - 0.4) / 0.4));
      if (k <= 0) { prev = null; continue; }
      const p0 = at(b.station, b.T - 0.22, y), p1 = at(b.station, b.T - Math.min(0.7, depth * 0.5), y);
      if (prev && prev.station === b.station - 1) u += 1;
      const ia = wv(p0, u, 0, 0, k, UP), ib = wv(p1, u, 0.6, 0, k, UP);
      if (prev && prev.station === b.station - 1) water.quad(prev.a, ia, ib, prev.b);
      prev = { a: ia, b: ib, station: b.station };
    }
  }
  for (const s of spills) {
    const b = all[s.fold]!.find((q) => q.station === s.station)!, below = s.fold > 0 ? all[s.fold - 1]!.find((q) => q.station === s.station) : undefined;
    const y0 = b.F + 0.035, y1 = below ? below.F - 0.16 : -71.9, w = 0.62, { n, t } = frame(s.station, b.F), N = 14;
    const rows: number[][] = [];
    const lip = [[-0.3, -0.18], [-0.16, 0.012], [0.02, 0.0]] as const;
    lip.forEach(([di, dy], j) => rows.push([-1, 0, 1].map((e) => wv(at(s.station, b.T + di, y0 + dy).addScaledVector(t, e * w), e * w, -0.45 + j * 0.15, 1, e === 0 ? 1 : 0.0, UP))));
    for (let j = 1; j <= N; j++) {
      const h = j / N, y = y0 - (y0 - y1) * h, wide = w * (1 - 0.18 * Math.sqrt(h));
      rows.push([-1, 0, 1].map((e) => wv(at(s.station, b.T + 0.04 + 0.34 * Math.sqrt(h) , y).addScaledVector(t, e * wide), e * w, (y0 - y1) * h, 1, e === 0 ? 1 : 0.0, n)));
    }
    for (let j = 0; j + 1 < rows.length; j++) for (let e = 0; e < 2; e++) water.quad(rows[j]![e]!, rows[j + 1]![e]!, rows[j + 1]![e + 1]!, rows[j]![e + 1]!);
  }
  { // the spring that feeds the forest stream
    const S = CAVERN_SHELL.spring, c = [[S.xMin, S.zMin], [S.xMin, S.zMax], [S.xMax, S.zMax], [S.xMax, S.zMin]].map(([x, z]) => wv(new THREE.Vector3(x, S.y, z), z!, x!, 0, 1, UP));
    water.quad(c[0]!, c[1]!, c[2]!, c[3]!);
  }

  return { parts: Object.fromEntries(Object.entries(parts).map(([name, m]) => [name, m.build(true, true)])), water: water.build(true, false), fireflies };
}

export function buildTerraces(renderer: THREE.WebGLRenderer): TerracesBuild {
  const group = new THREE.Group();
  group.name = 'metroTerraces';
  const { parts, water: wg, fireflies } = farmed('cavern/terraces', terraceShapes);
  const fol = foliageMaterial(renderer, 'metroTerraceFoliage', 'garden');
  let triangles = 0;
  for (const [name, g] of Object.entries(parts)) {
    const mesh = new THREE.Mesh(g, fol);
    mesh.name = `terracePlants_${name}`;
    mesh.receiveShadow = true;
    mesh.userData.noShadow = true; // small plants against the wall: their shadows would double the static shadow pass for nothing you can see
    triangles += g.index!.count / 3;
    group.add(mesh);
  }

  const wet = new THREE.MeshStandardMaterial({ name: 'metroDeepTerraceWater', color: 0xffffff, vertexColors: true, roughness: 0.08, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.75 });
  wet.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCvTime: cavernLight.uTime, uSpill: cavernLight.uSpill });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWu = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uCvTime;\nuniform vec3 uSpill;\nvarying vec2 vWu;\n${WF_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `
        float kind = vColor.r, edge = vColor.g, wH = 0.0, white = 0.0;
        if (kind < 0.5) {
          wH = (wfNoise(vec2(vWu.x * 2.2 - uCvTime * 0.7, vWu.y * 6.0)) + 0.5 * wfNoise(vec2(vWu.x * 6.0 - uCvTime * 1.5, vWu.y * 11.0))) * 0.03;
          diffuseColor = vec4(vec3(0.045, 0.075, 0.06), 0.82 * edge);
        } else {
          float v = max(vWu.y, 0.0), tf = sqrt(v + 0.05) * 1.6 - uCvTime * 1.6, lane = vWu.x * 9.0 + 0.35 * wfNoise(vec2(vWu.x * 3.0, v * 0.6));
          float str = wfNoise(vec2(lane, tf * 1.2)) * 0.6 + wfNoise(vec2(lane * 2.7, tf * 2.6)) * 0.4;
          float thin = smoothstep(0.2, 1.6, v);
          white = smoothstep(mix(0.15, 0.4, thin), 0.85, str);
          float side = smoothstep(0.0, 0.3, edge - 0.25 * (1.0 - str) * thin);
          diffuseColor = vec4(mix(vec3(0.5, 0.58, 0.56), vec3(0.95), white), side * mix(0.42, 0.14 + 0.72 * white, thin));
          wH = str * 0.02;
        }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = wfPerturb(-vViewPosition, normal, vec2(dFdx(wH), dFdy(wH)) * 1.5, faceDirection);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSpill * (0.06 + 0.35 * white);');
  };
  wet.customProgramCacheKey = () => 'terraceWater';
  const wm = new THREE.Mesh(wg, wet);
  wm.name = 'terraceWater';
  wm.renderOrder = 0.1;
  wm.userData.noShadow = true;
  group.add(wm);
  return { group, deepMaterials: [fol, wet], fireflies, stats: { triangles: triangles + wg.index!.count / 3 } };
}
