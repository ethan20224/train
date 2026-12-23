import * as THREE from 'three';
import { MERIDIAN, PORTAL, VESPER } from '../../../layoutMetro';
import { Mesher, patchForest, type RGB } from '../forest';
import { JUNGLE, gardenAtlas, jungleAtlas, type JungleCell } from './foliageAtlas';
import { installSurface } from './surface';

/** Foliage of the Living Cavern: painted cards with a leaf-for-leaf normal map, the forest's wind and mist, dappled sun and light through the leaves. `shade`: how much of the sky's light reaches it. */
export function foliageMaterial(renderer: THREE.WebGLRenderer, name: string, atlas: 'garden' | 'jungle', shade = 1.3): THREE.MeshStandardMaterial {
  const a = atlas === 'garden' ? gardenAtlas(renderer) : jungleAtlas(renderer);
  const mat = new THREE.MeshStandardMaterial({ name, map: a.map, normalMap: a.normalMap, normalScale: new THREE.Vector2(0.85, 0.85), vertexColors: true, roughness: 0.66, metalness: 0, envMapIntensity: shade, alphaTest: 0.42, side: THREE.DoubleSide });
  patchForest(mat, 'foliage', { wind: true, foliage: true });
  installSurface(mat, 'leaf', { leaf: true, dapple: 0.62, pool: 0.4, spill: 0.3 });
  return mat;
}

const UP = new THREE.Vector3(0, 1, 0);
/** Lowest leaf over a railway: trains run out of the tunnels under everything that hangs there. -Infinity elsewhere. */
export function trainCeiling(x: number, z: number): number {
  if (Math.abs(x) > 54 && VESPER.trackZ.some((t) => Math.abs(z - t) < PORTAL.w / 2)) return VESPER.railY - PORTAL.bedBelowRail + PORTAL.h - 0.1;
  if ((z < 27 || z > 121) && MERIDIAN.trackX.some((t) => Math.abs(x - t) < PORTAL.w / 2)) return MERIDIAN.railY - PORTAL.bedBelowRail + PORTAL.h - 0.1;
  return -Infinity;
}
export interface CardLook { cell: JungleCell; top: RGB; low: RGB; /** Wind at the head and the foot. */ w0: number; w1: number; ph: number }
/** A card from its head to its foot: `side` = half width, normals lean out of the wall and spread a little sideways, so a flat card lights like a full bush. */
export function hang(m: Mesher, head: THREE.Vector3, foot: THREE.Vector3, side: THREE.Vector3, n: THREE.Vector3, o: CardLook, flip = false): void {
  const low = trainCeiling(foot.x, foot.z);
  if (foot.y < low) { if (head.y < low + 0.4) return; foot = foot.clone().setY(low); }
  const [u0, v0, u1, v1] = JUNGLE[o.cell], s = side.clone().normalize(), a = flip ? u1 : u0, b = flip ? u0 : u1;
  const nr = (k: number, up: number): THREE.Vector3 => n.clone().multiplyScalar(0.72).addScaledVector(s, k * 0.42).addScaledVector(UP, up).normalize();
  const i0 = m.vert(foot.clone().sub(side), a, v0, o.low, nr(-1, 0.3), o.w1, o.ph), i1 = m.vert(foot.clone().add(side), b, v0, o.low, nr(1, 0.3), o.w1, o.ph);
  const i2 = m.vert(head.clone().add(side), b, v1, o.top, nr(1, 0.55), o.w0, o.ph), i3 = m.vert(head.clone().sub(side), a, v1, o.top, nr(-1, 0.55), o.w0, o.ph);
  m.quad(i0, i1, i2, i3);
}
/** A bush of crossed cards round a point, lit as a ball that faces away from `n`'s wall. */
export function bush(m: Mesher, c: THREE.Vector3, size: number, cell: JungleCell, tint: RGB, n: THREE.Vector3, rnd: () => number, cards = 3, sway = 0.7): void {
  if (c.y - size * 0.7 < trainCeiling(c.x, c.z)) return;
  const [u0, v0, u1, v1] = JUNGLE[cell], ph = rnd() * 6.28;
  for (let q = 0; q < cards; q++) {
    const yaw = rnd() * 6.28, lean = (rnd() - 0.5) * 1.5, a = new THREE.Vector3(Math.cos(yaw), (rnd() - 0.5) * 0.5, Math.sin(yaw)).multiplyScalar(size / 2), b = new THREE.Vector3(-Math.sin(yaw) * Math.sin(lean), Math.cos(lean), Math.cos(yaw) * Math.sin(lean)).multiplyScalar(size / 2), o = c.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(size * 0.4));
    const v = (sa: number, sb: number, u: number, w: number): number => { const d = a.clone().multiplyScalar(sa).addScaledVector(b, sb), k = 0.72 + 0.28 * sb; return m.vert(o.clone().add(d), u, w, [tint[0] * k, tint[1] * k, tint[2] * k], d.normalize().multiplyScalar(0.7).add(n).addScaledVector(UP, 0.45).normalize(), sway * (0.6 + 0.4 * sb), ph); };
    m.quad(v(-1, -1, u0, v0), v(1, -1, u1, v0), v(1, 1, u1, v1), v(-1, 1, u0, v1));
  }
}
/** A rosette (bird's nest fern, bromeliad, orchid): upright crossed cards standing on their foot, leaning out along `n`. */
export function tuft(m: Mesher, foot: THREE.Vector3, size: number, cell: JungleCell, tint: RGB, n: THREE.Vector3, rnd: () => number, lean = 0.5): void {
  if (foot.y < trainCeiling(foot.x, foot.z)) return;
  const [u0, v0, u1, v1] = JUNGLE[cell], ph = rnd() * 6.28, up = UP.clone().addScaledVector(n, lean).normalize(), side = new THREE.Vector3().crossVectors(UP, n).normalize();
  for (const yaw of [rnd() * 0.5 - 0.25, 1.15 + rnd() * 0.5, -1.15 - rnd() * 0.5]) {
    const a = side.clone().applyAxisAngle(up, yaw).multiplyScalar(size / 2), h = up.clone().multiplyScalar(size), nr = n.clone().multiplyScalar(0.55).addScaledVector(UP, 0.8).normalize(), dark: RGB = [tint[0] * 0.55, tint[1] * 0.55, tint[2] * 0.55];
    m.quad(m.vert(foot.clone().sub(a), u0, v0, dark, nr, 0, ph), m.vert(foot.clone().add(a), u1, v0, dark, nr, 0, ph), m.vert(foot.clone().add(a).add(h), u1, v1, tint, nr, 0.5, ph), m.vert(foot.clone().sub(a).add(h), u0, v1, tint, nr, 0.5, ph));
  }
}
/** Big paddle leaves (banana, heliconia) fanning up and out from one foot; each blade bends over at mid length. */
export function paddles(m: Mesher, foot: THREE.Vector3, size: number, count: number, tint: RGB, n: THREE.Vector3, rnd: () => number): void {
  if (foot.y < trainCeiling(foot.x, foot.z) + size * 0.3) return;
  const [u0, v0, u1, v1] = JUNGLE.paddle, face = Math.atan2(n.z, n.x);
  for (let k = 0; k < count; k++) {
    const az = face + ((k + 0.5) / count - 0.5) * 3.4 + (rnd() - 0.5) * 0.4, e0 = 1.25 - rnd() * 0.35, L = size * (0.75 + rnd() * 0.45), W = L * 0.17, ph = rnd() * 6.28, side = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az)), t = 0.8 + rnd() * 0.35;
    const p = foot.clone(); let prev: [number, number] | null = null;
    for (let i = 0; i <= 5; i++) {
      const s = i / 5, e = e0 - 1.7 * s * s, d = new THREE.Vector3(Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e));
      if (i > 0) p.addScaledVector(d, L / 5);
      const nr = new THREE.Vector3().crossVectors(side, d).normalize(); if (nr.y < 0) nr.negate();
      const w = i === 0 ? 0.03 : W, v = v0 + (v1 - v0) * Math.max(0.02, s), k2 = t * (0.5 + 0.5 * s), c: RGB = [tint[0] * k2, tint[1] * k2, tint[2] * k2];
      const cur: [number, number] = [m.vert(p.clone().addScaledVector(side, -w), u0, v, c, nr, 0.9 * s, ph), m.vert(p.clone().addScaledVector(side, w), u1, v, c, nr, 0.9 * s, ph)];
      if (prev) m.quad(prev[0], prev[1], cur[1], cur[0]);
      prev = cur;
    }
  }
}
export { JUNGLE };
