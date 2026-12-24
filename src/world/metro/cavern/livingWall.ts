import * as THREE from 'three';
import { farmed } from '../../../core/farm';
import { PITCH, STATIONS, W, greenAt, noise2, sectionAt, shellInset } from '../../../metro/cavernShell';
import { covered, rng } from '../../../metro/cavernRelief';
import { walkSamples } from '../../../metro/walks';
import { CAVERN, CAVERN_SHELL } from '../../../layoutMetro';
import { Mesher, type RGB } from '../forest';
import { bush, foliageMaterial, hang, paddles, tuft } from './foliage';
import type { JungleCell } from './foliageAtlas';

/**
 * The jungle on the shell. Curtains of leaves hang shingled over every overgrown part of it (greenAt in src/metro/cavernShell.ts), head
 * against the stone, foot standing off it, dark at the head where the next one shades it; ferns, bushes, nest ferns, bromeliads and big paddle
 * leaves break the surface; long vines trail from the rim of the sky and over the light bands. Kinds of plant drift in patches metres wide.
 *
 * Budget: one material, one draw call per part of the cross (each culled on its own), two triangles a card.
 */
export interface LivingWallBuild { group: THREE.Group; material: THREE.MeshStandardMaterial; triangles: number }
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** Tones of the drifts: deep, fresh, olive, blue-green, golden. */
const TONE: readonly RGB[] = [[0.82, 0.92, 0.8], [1.12, 1.12, 0.85], [1.18, 1.02, 0.7], [0.78, 0.98, 1.0], [1.42, 1.22, 0.7]];

/** One geometry per part of the cross, by its name. */
export function livingWallShapes(): Record<string, THREE.BufferGeometry> {
  const rnd = rng(1912), parts = new Map<string, { proud: Mesher; curtain: Mesher }>(), ws = walkSamples(), walks = [...ws.ground, ...ws.air];
  /** Two layers per part: what stands proud is drawn first, the curtain from the top down, so most of what lies behind a leaf is never shaded. */
  const partOf = (x: number, z: number, curtain = false): Mesher => {
    const k = x > 22 ? (z < 74 ? 'eastS' : 'eastN') : x < -22 ? (z < 74 ? 'westS' : 'westN') : z < 74 ? (x > 0 ? 'southE' : 'southW') : x > 0 ? 'northE' : 'northW';
    let m = parts.get(k); if (!m) parts.set(k, (m = { proud: new Mesher(), curtain: new Mesher() })); return curtain ? m.curtain : m.proud;
  };
  const at = (i: number, inset: number, y: number): THREE.Vector3 => { const b = STATIONS[i]!.at(y); return new THREE.Vector3(b.x + b.nx * inset, y, b.z + b.nz * inset); };
  /** Leaves within a walker's reach stay off the path. */
  const reach = (p: THREE.Vector3, r: number): boolean => walks.some((w) => Math.abs(w.x - p.x) < 3 && Math.abs(w.z - p.z) < 3 && p.y < w.y + 2.6 && p.y > w.y - 2.2 && Math.hypot(w.x - p.x, w.z - p.z) < 1.25 + r);

  STATIONS.forEach((st, i) => {
    const b = st.at(-52), n = new THREE.Vector3(b.nx, 0, b.nz), t = new THREE.Vector3(-b.nz, 0, b.nx), u = i * PITCH;
    // stations of a sharp corner stand in one place: a fan of normals needs fewer plants
    const nxt = STATIONS[(i + 1) % STATIONS.length]!.at(-52), prv = STATIONS[(i + STATIONS.length - 1) % STATIONS.length]!.at(-52), wide = Math.hypot(nxt.x + nxt.nx * 1.5 - prv.x - prv.nx * 1.5, nxt.z + nxt.nz * 1.5 - prv.z - prv.nz * 1.5) / 2;
    for (let y = -35.0; y > CAVERN.baseFloorY + 2.6; y -= 0.82) {
      if (rnd() > wide / PITCH + 0.12) continue;
      const yy = y + (rnd() - 0.5) * 0.55, g = greenAt(i, yy);
      if (g < 0.4 + rnd() * 0.24 || covered(i, yy)) continue;
      const kind = noise2(u * 0.13 + 60, yy * 0.17 + 9) + (rnd() - 0.5) * 0.28, tone = TONE[Math.min(4, Math.floor((noise2(u * 0.09 + 5, yy * 0.12 + 70) * 0.8 + noise2(u * 0.5, yy * 0.4 + 8) * 0.35 - 0.07) * 5))] ?? TONE[0]!, lum = 0.78 + 0.5 * noise2(u * 0.33 + 90, yy * 0.3) + (rnd() - 0.5) * 0.24;
      const cell: JungleCell = kind < 0.36 ? 'fernFall' : kind < 0.62 ? 'ivy' : kind < 0.74 ? 'broad' : kind < 0.86 ? 'ivy' : 'fernFall';
      const size = (cell === 'broad' ? 2.1 : cell === 'fernFall' ? 1.85 : 1.7) * (0.82 + rnd() * 0.45), h = size * (cell === 'fernFall' ? 1.12 : 1), side = (rnd() - 0.5) * 0.7, y0 = yy + h * 0.42, y1 = yy - h * 0.58;
      const off = 0.16 + 0.34 * rnd() * Math.min(1, g), head = at(i, shellInset(i, y0) + 0.03, y0).addScaledVector(t, side), foot = at(i, Math.max(shellInset(i, y1), shellInset(i, yy) - 0.4) + off, y1).addScaledVector(t, side + (rnd() - 0.5) * 0.35);
      if (reach(foot, 0.1)) continue;
      const m = partOf(b.x, b.z);
      hang(partOf(b.x, b.z, true), head, foot, t.clone().multiplyScalar(size / 2), n, { cell, top: mul(tone, lum * 0.42), low: mul(tone, lum * 1.12), w0: 0.05, w1: 0.45, ph: u * 0.4 + rnd() }, rnd() < 0.5);
      // what stands proud of the curtain
      const pick = rnd(), out = (d: number): THREE.Vector3 => at(i, shellInset(i, yy) + d, yy).addScaledVector(t, side), near = reach(out(0.8), 0.5);
      if (near || g < 0.6) continue;
      const lush = noise2(u * 0.21 + 12, yy * 0.24 + 40);
      if (pick < 0.12 * (0.5 + lush)) bush(m, out(0.42), 1.25 + rnd() * 0.8, rnd() < 0.86 ? 'shrub' : 'blossom', mul(tone, lum), n, rnd, 3);
      else if (pick < 0.19) tuft(m, out(0.05), 1.3 + rnd() * 1.1, 'nest', mul(tone, lum), n, rnd, 0.75);
      else if (pick < 0.225) tuft(m, out(0.05), 0.75 + rnd() * 0.45, rnd() < 0.75 ? 'bromeliad' : 'orchid', [1, 1, 1], n, rnd, 0.7);
      else if (pick < 0.235 + 0.02 * lush && yy < -38) paddles(m, out(0.05), 2.3 + rnd() * 1.3, 5, mul(tone, lum), n, rnd);
      else if (pick < 0.3) { const L = 2 + rnd() * 3.2, w = 0.3 + rnd() * 0.3, y2 = yy - L; hang(m, out(0.3), at(i, Math.max(shellInset(i, y2), shellInset(i, yy) - 0.3) + 0.35, y2).addScaledVector(t, side), t.clone().multiplyScalar(w), n, { cell: rnd() < 0.7 ? 'vineA' : 'vineB', top: mul(tone, lum * 0.8), low: mul(tone, lum), w0: 0.1, w1: 1.1, ph: rnd() * 6.28 }); }
    }

    // ---- the rim of the sky: a garland, and vines let down from it
    const p = sectionAt(st.s), drift = noise2(u * 0.11 + 200, 4), map = st.wall === W.south || (b.z < 26 && Math.abs(b.x) < 19.8), slot = st.wall === W.north && Math.abs(b.x) < 11, apse = b.x < -60.5;
    if (!apse) for (let k = 0; k < 2; k++) if (rnd() < (0.35 + 0.75 * drift) * Math.min(1, wide / PITCH + 0.1)) {
      const y = p.yl + 0.25 - rnd() * 0.5, q = at(i, p.Ri + 0.1 + rnd() * 0.25, y).addScaledVector(t, (rnd() - 0.5) * 0.9), tone = TONE[Math.floor(rnd() * 5)]!;
      bush(partOf(b.x, b.z), q, 0.7 + rnd() * (map ? 0.3 : 0.95), 'shrub', mul(tone, 0.85), n, rnd, 2);
    }
    for (let k = 0; k < 2; k++) if (rnd() < (0.3 + 0.9 * drift) * Math.min(1, wide / PITCH + 0.1)) {
      const L = map ? 0.5 + rnd() * 0.6 : slot ? 0.8 + rnd() * 1.6 : 1.8 + 7.5 * rnd() ** 1.7 * (0.5 + drift), y0 = p.yl + 0.15, i0 = p.Ri + 0.12 + rnd() * 0.2, w = 0.3 + rnd() * 0.32, side = (rnd() - 0.5) * 0.9, tone = TONE[Math.floor(rnd() * 5)]!, yaw = (rnd() - 0.5) * 1.2, foot = at(i, i0 + 0.1, y0 - L).addScaledVector(t, side);
      if (reach(foot, 0.4)) continue;
      const s2 = t.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(n, Math.sin(yaw)).multiplyScalar(w);
      hang(partOf(b.x, b.z), at(i, i0, y0).addScaledVector(t, side), foot, s2, n, { cell: rnd() < 0.62 ? 'vineA' : 'vineB', top: mul(tone, 0.9), low: mul(tone, 1.05), w0: 0.05, w1: 0.5 + L * 0.28, ph: rnd() * 6.28 });
    }
    // over a light band: strands that cut its glow into pieces
    for (let f = 0; f < 4; f++) if (p.m[f]! > 0.5 && rnd() < 0.35 + 0.9 * noise2(u * 0.3 + f * 9, 300)) {
      const y0 = p.F[f]! + p.g[f]! + 0.35, L = 1.2 + rnd() * 2.6, side = (rnd() - 0.5) * 0.9, out = Math.max(p.B[f + 1]!, p.T[f]!) + 0.12, head = at(i, shellInset(i, y0) + 0.05, y0).addScaledVector(t, side), foot = at(i, Math.max(out, shellInset(i, y0 - L) + 0.12), y0 - L).addScaledVector(t, side);
      if (covered(i, y0) || reach(foot, 0.2)) continue;
      // and plants along its sill, dark against it
      const sill = at(i, p.T[f]! + 0.08, p.F[f]! - 0.1).addScaledVector(t, (rnd() - 0.5) * 0.9), near = greenAt(i, p.F[f]! - 1.3) > 0.3;
      if (near && rnd() < 0.75) { if (rnd() < 0.55) bush(partOf(b.x, b.z), sill.clone().add(new THREE.Vector3(0, 0.15, 0)), 0.7 + rnd() * 0.75, 'shrub', mul(TONE[Math.floor(rnd() * 5)]!, 0.85), n, rnd, 2); else tuft(partOf(b.x, b.z), sill, 0.7 + rnd() * 0.8, 'nest', mul(TONE[1]!, 0.9), n, rnd, 0.4); }
      if (greenAt(i, y0 + 0.9) < 0.3) continue;
      hang(partOf(b.x, b.z), head, foot, t.clone().multiplyScalar(0.28 + rnd() * 0.25), n, { cell: rnd() < 0.7 ? 'vineA' : 'fernFall', top: mul(TONE[0]!, 0.8), low: mul(TONE[1]!, 0.95), w0: 0.05, w1: 0.8, ph: rnd() * 6.28 });
    }
  });

  // ---- the lip the great fall leaves from is overgrown too: bushes on it, vines down its outside
  const V = CAVERN_SHELL.vortex, falls = partOf(V.x, V.z);
  for (let k = 0; k < 46; k++) {
    const a = (k / 46) * Math.PI * 2 + rnd() * 0.1, n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), t = new THREE.Vector3(-n.z, 0, n.x), tone = TONE[Math.floor(rnd() * 5)]!, at2 = (r: number, y: number): THREE.Vector3 => new THREE.Vector3(V.x + n.x * r, y, V.z + n.z * r);
    bush(falls, at2(V.rTop + 0.75 + rnd() * 0.4, V.ringY + 0.1 + rnd() * 0.3), 0.8 + rnd() * 0.6, 'shrub', mul(tone, 0.9), n, rnd, 2);
    if (rnd() < 0.7) { const L = 1.2 + rnd() ** 2 * 6, r = V.rTop + 1.0 + rnd() * 0.25; hang(falls, at2(r, V.ringY + 0.1), at2(r + 0.12, V.ringY - L), t.clone().multiplyScalar(0.3 + rnd() * 0.25), n, { cell: rnd() < 0.6 ? 'vineA' : 'vineB', top: mul(tone, 0.8), low: tone, w0: 0.05, w1: 0.6 + L * 0.3, ph: rnd() * 6.28 }); }
  }

  return Object.fromEntries([...parts].map(([name, { proud, curtain }]) => { proud.append(curtain); return [name, proud.build(true, true)]; }));
}

export function buildLivingWall(renderer: THREE.WebGLRenderer): LivingWallBuild {
  const group = new THREE.Group(); group.name = 'metroLivingWall';
  const material = foliageMaterial(renderer, 'metroLivingWallFoliage', 'jungle');
  let triangles = 0;
  for (const [name, g] of Object.entries(farmed('cavern/livingWall', livingWallShapes))) {
    const mesh = new THREE.Mesh(g, material);
    mesh.name = `livingWall_${name}`; mesh.receiveShadow = true; mesh.userData.noShadow = true;
    triangles += g.index!.count / 3; group.add(mesh);
  }
  return { group, material, triangles };
}
