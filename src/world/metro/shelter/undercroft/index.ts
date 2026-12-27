import * as THREE from 'three';
import { Bag, plate, turn } from '../bag';
import { CITADEL_MORE } from '../citadel/patterns';
import type { ZoneContext, ZoneLive } from '../citadel/zones';
import { daylight } from '../daylight/state';
import { createRig, type Rig } from '../light';
import { sky } from '../lodge/patterns';
import { handsAt, towerClock } from './clock';
import { fallMaterial, falls, skyDisc, skyMaterial, steam, steamMaterial } from './fx';
import { DIAL, P, TOWER_AXIS } from './dial';

/** What moves in the Undercroft: the day in the roof, water, steam, cloth in the cave's slow air, the clock's hands and its bell. */
const blind = new THREE.MeshBasicMaterial({ name: 'croftDepth', colorWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 1 });
/** The shared material, its cloth let go: what hangs stirs a little, more the further it is from its rail (uv.y, metres down). */
function swaying(rig: Rig): THREE.MeshStandardMaterial {
  const m = rig.clone(), before = m.onBeforeCompile.bind(m); m.onBeforeCompile = (s, r) => { before(s, r); s.uniforms.uCvAir = sky; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uCvAir;').replace('#include <begin_vertex>', `#include <begin_vertex>
{ vec3 q = (modelMatrix * vec4(transformed, 1.0)).xyz; float d = max(uv.y, 0.0), k = 0.014 * d * d / (d + 0.5), t = uCvAir.z, a = sin(t * 0.83 + q.x * 0.61 + q.z * 0.47) * (0.6 + 0.4 * sin(t * 0.19 + q.z * 0.21)), b = sin(t * 1.9 + q.x * 2.3 + q.z * 2.9 - q.y * 1.7); transformed.xz += k * (a * vec2(0.8, 0.6) + 0.45 * b * vec2(normal.x, normal.z)); }`); }; m.customProgramCacheKey = () => 'croftSway'; return m;
}
const tri = (): THREE.BufferGeometry => { const g = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['aSurf', 4]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(new Array(3 * s).fill(0), s)); return g; };
export function warm(): THREE.Object3D[] {
  // the same reflections in kind (a prefiltered map of the same size), so that the program made at boot is the one used here
  const env = new THREE.DataTexture(new Uint8Array(768 * 1024), 768, 1024, THREE.RedFormat); env.mapping = THREE.CubeUVReflectionMapping; env.needsUpdate = true; const rig = createRig('croftWarm', [], { more: CITADEL_MORE, env, ambient: [0, 0, 0] }), many = new THREE.InstancedMesh(tri(), blind, 1); many.setMatrixAt(0, new THREE.Matrix4());
  const dot = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(1e-5, 1e-5, 1e-5); return [new THREE.Mesh(tri(), swaying(rig)), new THREE.Mesh(tri(), blind), many, new THREE.Mesh(dot(skyDisc()), skyMaterial), new THREE.Mesh(dot(falls()), fallMaterial), new THREE.Mesh(steam(), steamMaterial)];
}
export function live(c: ZoneContext): ZoneLive {
  const made: Array<{ dispose(): void }> = [], own: THREE.Object3D[] = [], keep = <T extends { dispose(): void }>(x: T): T => { made.push(x); return x; }, add = <M extends THREE.Object3D>(o: M, name: string, order = 0): M => { o.name = name; o.renderOrder = order; c.group.add(o); own.push(o); return o; }, IDS = ['cave.vault', 'cave.north', 'cave.square', 'cave.west', 'cave.east', 'cave.south', 'cave.wires'];
  // depth first: terraces behind terraces behind lanterns, and every pixel of the dear shader is worked out once
  for (const id of IDS) { const g = c.piece(id)!.group; for (const o of [...g.children] as THREE.Mesh[]) { const m = o.material as THREE.Material; if (m.transparent) { o.renderOrder = 2; continue; } const im = o as THREE.InstancedMesh; let q: THREE.Mesh; if (im.isInstancedMesh) { const n = new THREE.InstancedMesh(o.geometry, blind, im.count); n.instanceMatrix = im.instanceMatrix; n.boundingSphere = im.boundingSphere; q = n; } else q = new THREE.Mesh(o.geometry, blind); q.renderOrder = -20; q.name = `${id}_depth`; g.add(q); q.updateMatrixWorld(true); } }
  for (const id of IDS) { const p = c.piece(`${id}.cloth`); if (!p) continue; const o = p.group.children[0] as THREE.Mesh; o.material = swaying(p.rig); }
  const day = add(new THREE.Mesh(keep(skyDisc()), skyMaterial), 'croftSky'), water = add(new THREE.Mesh(keep(falls()), fallMaterial), 'croftFalls', 7), mist = add(new THREE.Mesh(keep(steam()), steamMaterial), 'croftSteam', 9); mist.frustumCulled = false; void day; void water;
  // hands: four faces, one hour hand and one minute hand each
  const square = c.piece('cave.square')!, black = { c: [0.02, 0.014, 0.009], r: 0.4, m: 0, p: 4 } as const, hand = (l: number, w: number, tail: number): THREE.BufferGeometry => keep(new Bag().add(plate([[-w, -tail], [w, -tail], [w * 0.6, l * 0.62], [w * 1.7, l * 0.72], [0, l], [-w * 1.7, l * 0.72], [-w * 0.6, l * 0.62]], 0.016, 0.003), black).add(turn([[0.07, 0], [0.07, 0.014], [0, 0.03]], 18).rotateX(Math.PI / 2), black).geometry()), white = new THREE.Color(1, 1, 1);
  const hands = [hand(0.62, 0.034, 0.16), hand(0.96, 0.022, 0.2)].map((g, i) => { const o = add(new THREE.InstancedMesh(g, square.rig.material, 4), `croftHand${i}`); for (let q = 0; q < 4; q++) o.setColorAt(q, white); o.frustumCulled = false; made.push(o); return o; }), at = Array.from({ length: 4 }, (_, i) => new THREE.Matrix4().makeRotationY((i * Math.PI) / 2).setPosition(TOWER_AXIS[0], P + DIAL.y, TOWER_AXIS[1]).multiply(new THREE.Matrix4().makeTranslation(0, 0, DIAL.out))), m = new THREE.Matrix4(), rz = new THREE.Matrix4();
  const bronze = { c: [0.42, 0.25, 0.1], r: 0.34, m: 0.9, p: 3 } as const, bell = add(new THREE.Mesh(keep(new Bag().add(turn([[0.04, -0.06], [0.16, -0.1], [0.24, -0.2], [0.27, -0.42], [0.33, -0.62], [0.46, -0.8], [0.47, -0.84], [0.43, -0.84], [0.3, -0.62], [0.22, -0.2], [0, -0.14]], 32), bronze).add(turn([[0, -0.9], [0.06, -0.86], [0.06, -0.78], [0.018, -0.72], [0.014, -0.2]], 12), bronze).geometry()), square.rig.material), 'croftBell'); bell.position.set(TOWER_AXIS[0], P + 12.9, TOWER_AXIS[1]);
  let shown = NaN, lit = NaN; const rigs = IDS.map((id) => c.piece(id)!);
  return {
    update(dt, _camera, seen, amber) {
      towerClock.update(dt, daylight.hour); if (!seen) return; if (daylight.hour !== shown) { shown = daylight.hour; const h = handsAt(shown); hands.forEach((o, i) => { rz.makeRotationZ(-(i ? h.minute : h.hour)); at.forEach((b, q) => o.setMatrixAt(q, m.makeTranslation(0, 0, i * 0.022).premultiply(b).multiply(rz))); o.instanceMatrix.needsUpdate = true; }); } bell.rotation.z = towerClock.swing;
      const { x, y, z } = daylight.uniform.value, key = x * 3 + y * 5 + z * 7 + amber * 31; if (key === lit) return; lit = key; // the air and the bounce take the hour's colour
      for (const p of rigs) { const a = p.data.mood?.ambient ?? [0, 0, 0], h = p.data.mood?.haze ?? [0, 0, 0, 0]; p.rig.ambient(a[0] * (0.3 + 0.78 * x), a[1] * (0.26 + 0.78 * y), a[2] * (0.2 + 0.78 * z)); p.rig.haze(0.022 + h[0] * 1.5 * x, 0.014 + h[1] * 1.7 * y, 0.008 + h[2] * 2.0 * z, h[3]); }
    },
    dispose() { for (const o of own) o.removeFromParent(); for (const x of made) x.dispose(); },
  };
}
