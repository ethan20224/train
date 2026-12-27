import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { handAt } from '../citadel/geo';
import type { ZoneContext, ZoneLive } from '../citadel/zones';
import { sky } from '../lodge/patterns';
import { airNow, beds, POWER, TURN, type Now } from './figures';
import { flapMaterial, glyph, pane, puffs, steam, tick, tubeGlass, tubes, type Puff } from './fx';
import { now } from './now';
import { LIFE_UNIFORMS } from './patterns';
import { L, ROOM, UP } from './plan';
import { BOARD, F, FAN, HANDS, SCRUB, SET, TUBES, WELLHEAD, type HandId } from './shape';

/** What moves in the Life Plant: Clara's shaft and governor, the fan, what is in the glass, the gauges' hands, the towers taking turns, the board. */
const lit = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ name: 'wingsLit', vertexColors: true, side: THREE.DoubleSide, fog: false });
const white = (g: THREE.BufferGeometry): THREE.BufferGeometry => { g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3)); return g; };
/** The board's cards: one plane, `n` copies. */
function cards(n: number): THREE.InstancedBufferGeometry { const p = new THREE.PlaneGeometry(BOARD.w - 0.012, BOARD.h - 0.045), g = new THREE.InstancedBufferGeometry(); g.index = p.index; g.setAttribute('position', p.getAttribute('position')); g.setAttribute('uv', p.getAttribute('uv')); g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aF', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.instanceCount = n; return g; }

export function warm(): THREE.Object3D[] {
  const speck = [{ x: 0, y: 0, z: 0, r: 1e-3, h: 1e-3, kind: 0, seed: 0 }] as const, jewel = new THREE.InstancedMesh(white(new THREE.PlaneGeometry(1e-3, 1e-3)), lit(), 1); jewel.setMatrixAt(0, new THREE.Matrix4()); jewel.setColorAt(0, new THREE.Color(1, 1, 1));
  const o = [new THREE.Mesh(tubes(speck), tubeGlass()), new THREE.Mesh(new THREE.PlaneGeometry(1e-3, 1e-3), pane()), new THREE.Mesh(puffs([{ p: [0, 0, 0], up: 0, w: 1e-3, speed: 0 }]), steam()), jewel, new THREE.Mesh(cards(1), flapMaterial())]; for (const m of o) m.frustumCulled = false; return o;
}

/** Curved glass over the shaft, and the control room's lights. */
function panes(): THREE.BufferGeometry {
  const [a, b] = SET.hood, r = 0.985, hood = new THREE.CylinderGeometry(r, r, b - a, 40, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateX(0), g: THREE.BufferGeometry[] = [];
  const pos: number[] = [], nor: number[] = [], n = 30; hood.dispose(); const at = (t: number): readonly [number, number, number, number] => { if (t < 0) return [SET.deck + 0.44, -r, 0, -1]; if (t > n) return [SET.deck + 0.44, r, 0, 1]; const q = Math.PI * (1 - t / n); return [SET.y + r * Math.sin(q), r * Math.cos(q), Math.sin(q), Math.cos(q)]; };
  const quad = (p: ReadonlyArray<readonly [number, number, number]>, m: ReadonlyArray<readonly [number, number, number]>): void => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]!); nor.push(...m[i]!); } };
  for (let t = -1; t <= n; t++) { const p = at(t), q = at(t + 1); quad([[a, F + p[0], SET.z + p[1]], [b, F + p[0], SET.z + p[1]], [b, F + q[0], SET.z + q[1]], [a, F + q[0], SET.z + q[1]]], [[0, p[2], p[3]], [0, p[2], p[3]], [0, q[2], q[3]], [0, q[2], q[3]]]); }
  const y0 = F + UP + 0.8, y1 = F + UP + 2.43, z = ROOM.z0 + 0.085, no = [0, 0, -1] as const; quad([[ROOM.x0 + 0.24, y0, z], [ROOM.x1 - 0.24, y0, z], [ROOM.x1 - 0.24, y1, z], [ROOM.x0 + 0.24, y1, z]], [no, no, no, no]);
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.push(m); return mergeGeometries(g, false)!;
}

const pad = (label: string, value: string): string => label + value.padStart(BOARD.cols - label.length);
/** Six lines of eighteen letters. */
export const lines = (n: Now): string[] => [pad('OXYGEN', `${n.o2.toFixed(2)}%`), pad('CO2', `${Math.round(n.co2)} PPM`), pad('HUMIDITY', `${Math.round(n.humidity)}%`), pad('SPRING', `${n.springMW.toFixed(2)}MW`), pad('WE USE', `${n.useMW.toFixed(2)}MW`), pad('DIESEL', 'STANDBY')];

export function live(c: ZoneContext): ZoneLive {
  const made: Array<{ dispose(): void }> = [], keep = <X extends { dispose(): void }>(x: X): X => { made.push(x); return x; }, add = <M extends THREE.Object3D>(o: M, name: string, order = 0): M => { o.name = name; o.renderOrder = order; c.group.add(o); return o; };
  add(new THREE.Mesh(keep(tubes(TUBES)), tubeGlass()), 'lifeTubes'); add(new THREE.Mesh(keep(panes()), pane()), 'lifePanes', 8);
  // the hall is behind everything: drawn after the machines, what they hide of it is never lit
  c.piece('life.hall')!.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m.material as THREE.Material).transparent) m.renderOrder = 1; });
  // on the shaft, and off it
  const rotor = c.piece('life.rotor')!.group, balls = c.piece('life.balls')!.group, fan = c.piece('life.fan')!.group; rotor.position.set(SET.wheel, F + SET.y, SET.z); balls.position.set(SET.governor[0], F + SET.governor[1], SET.z); fan.position.set(L.x1 + 0.2, F + FAN.y, FAN.z); fan.rotation.order = 'YXZ'; fan.rotation.y = -Math.PI / 2;
  const src = c.piece('life.wheel')!, wheelG = (src.group.children[0] as THREE.Mesh).geometry, wheels = keep(add(new THREE.InstancedMesh(wheelG, c.piece('life.towers')!.rig.material, 8), 'lifeWheels')); src.group.removeFromParent(); wheels.frustumCulled = false; for (let i = 0; i < 8; i++) wheels.setColorAt(i, new THREE.Color(1, 1, 1));
  const lampAt = SCRUB.x.flatMap((x) => [-0.1, 0.1].map((d) => [x + d, F + 1.17, SCRUB.z + SCRUB.r + 0.095] as const)), jewels = keep(add(new THREE.InstancedMesh(keep(white(new THREE.SphereGeometry(0.03, 14, 10).scale(1, 1, 0.6))), keep(lit()), 8), 'lifeJewels')), m4 = new THREE.Matrix4(), rot = new THREE.Matrix4(), sc = new THREE.Matrix4(), tone = new THREE.Color(); lampAt.forEach((p, i) => { jewels.setMatrixAt(i, m4.makeTranslation(...p)); jewels.setColorAt(i, tone.setRGB(0, 0, 0)); }); jewels.computeBoundingSphere();
  // hands
  const ids = Object.keys(HANDS) as HandId[], hold = Object.fromEntries(ids.map((i) => [i, 0.5])) as Record<HandId, number>, needles = keep(add(new THREE.InstancedMesh(keep(white(mergeGeometries([new THREE.BoxGeometry(0.92, 0.05, 0.02).translate(0.28, 0, 0), new THREE.CylinderGeometry(0.09, 0.09, 0.03, 14).rotateX(Math.PI / 2)].map((g) => g.toNonIndexed()), false)!)), keep(lit()), ids.length), 'lifeHands')); needles.frustumCulled = false; ids.forEach((_, i) => needles.setColorAt(i, tone.setRGB(0.02, 0.014, 0.01)));
  const base = ids.map((id) => { const [x, y, z, r, ry] = HANDS[id]; return new THREE.Matrix4().makeRotationY(ry).setPosition(x, F + y, z + Math.cos(ry) * r * 0.2); });
  // the board
  const n = BOARD.cols * BOARD.rows, deck = keep(cards(n)), aP = deck.getAttribute('aP') as THREE.InstancedBufferAttribute, aF = deck.getAttribute('aF') as THREE.InstancedBufferAttribute, flaps = add(new THREE.Mesh(deck, keep(flapMaterial())), 'lifeFlaps'); flaps.frustumCulled = false; for (let r = 0; r < BOARD.rows; r++) for (let q = 0; q < BOARD.cols; q++) aP.setXYZ(r * BOARD.cols + q, BOARD.x + (q - (BOARD.cols - 1) / 2) * BOARD.w, F + BOARD.y + ((BOARD.rows - 1) / 2 - r) * BOARD.h, BOARD.z + 0.05);
  const write = (t: number, at: Now, still: boolean): void => { let any = false; lines(at).forEach((s, r) => { for (let q = 0; q < BOARD.cols; q++) { const i = r * BOARD.cols + q, g = glyph(s[q] ?? ' '); if (aF.getY(i) === g) continue; any = true; aF.setXYZW(i, aF.getY(i), g, still ? -99 : t + 0.018 * q + 0.03 * r, r === 5 ? 2 : r < 3 && s[q] !== ' ' && q > 8 ? 1 : 0); now.flips++; } }); if (any) aF.needsUpdate = true; };
  // steam over the pool, a little at the crown valve
  const list: Puff[] = []; for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.55 + 0.45 * ((i * 0.37) % 1); list.push({ p: [WELLHEAD.x + r * Math.cos(a), F + 0.42, WELLHEAD.z + r * Math.sin(a)], up: 1.1 + 0.8 * ((i * 0.61) % 1), w: 0.34 + 0.2 * ((i * 0.23) % 1), speed: 0.09 + 0.05 * ((i * 0.47) % 1) }); } for (let i = 0; i < 6; i++) list.push({ p: [WELLHEAD.x, F + 3.0, WELLHEAD.z], up: 1.7, w: 0.16, speed: 0.16 + 0.02 * i }); const mist = add(new THREE.Mesh(keep(puffs(list)), steam()), 'lifeSteam', 11); mist.frustumCulled = false;
  const reading = airNow(0); let t = 0, said = -1, tower = -1, turned = 0, first = true;
  return {
    update(dt, _camera, seen) {
      t += dt; now.time = t; now.near = seen ? 1 : 0; const b = beds(t, LIFE_UNIFORMS.uLfBeds.value); LIFE_UNIFORMS.uLfClean.value = b.cleaning; if (tower !== b.cleaning) { if (tower >= 0) now.changes++; tower = b.cleaning; first = true; }
      if (!seen) return; tick(); const w = sky.value.z; airNow(t, reading);
      rotor.rotation.x = (rotor.rotation.x + dt * 2.3) % (Math.PI * 2); balls.rotation.y = (balls.rotation.y + dt * 3.1) % (Math.PI * 2); balls.scale.y = 1 + 0.012 * Math.sin(t * 0.7); fan.rotation.z = (fan.rotation.z + dt * 1.5) % (Math.PI * 2);
      // tower wheels: the two that change over are wound for the first seconds of a turn
      if (b.at * TURN < 5 || first) { turned = Math.min(1, (b.at * TURN) / 4.5); const e = turned * turned * (3 - 2 * turned) * Math.PI * 3; for (let i = 0; i < 4; i++) for (const s of [0, 1]) { const mine = i === b.cleaning || i === (b.cleaning + 3) % 4, x = SCRUB.x[i]! + (s ? 0.5 : -0.5); m4.makeRotationX(-Math.PI / 2 + 0.75).setPosition(x, F + 0.17 + 0.64, SCRUB.z + SCRUB.r + 0.07); wheels.setMatrixAt(i * 2 + s, m4.multiply(rot.makeRotationZ(mine ? (s ? e : -e) : 0.4 * i))); }
        wheels.instanceMatrix.needsUpdate = true; lampAt.forEach((_, i) => { const out = i % 2 === 1, on = out === (i >> 1 === b.cleaning); jewels.setColorAt(i, on ? (out ? tone.setRGB(2.6, 0.95, 0.12) : tone.setRGB(0.35, 2.2, 0.45)) : tone.setRGB(0.05, 0.04, 0.03)); }); jewels.instanceColor!.needsUpdate = true; first = false; }
      // hands: real readings, and the small unrest of a real instrument
      const shake = (k: number, f: number): number => k * Math.sin(w * f + 5 * k * 999), want: Record<HandId, number> = { rpm: 0.75 + shake(0.004, 7), load: reading.springMW / 3, oil: 0.62 + shake(0.006, 5), bearing: 0.4 + shake(0.004, 0.6), head: 0.62 + shake(0.012, 3.3), heat: 0.7 + shake(0.005, 0.9), mainMW: reading.springMW / 3, mainUse: reading.useMW / 3 + shake(0.004, 1.7), mainHz: 0.5 + shake(0.008, 1.1), agnes: 0, bertha: 0, cells: 0.68 + shake(0.008, 4.1), bosch: 0.66 + shake(0.004, 1.2), t0: 0.1 + 0.55 * b.load[0]!, t1: 0.1 + 0.55 * b.load[1]!, t2: 0.1 + 0.55 * b.load[2]!, t3: 0.1 + 0.55 * b.load[3]! };
      ids.forEach((id, i) => { hold[id] += (want[id] - hold[id]) * (dt > 0 ? 1 - Math.exp(-dt / 0.4) : 1); const r = HANDS[id][3]; needles.setMatrixAt(i, m4.copy(base[i]!).multiply(rot.makeRotationZ(handAt(hold[id]))).multiply(sc.makeScale(r, r, r))); }); needles.instanceMatrix.needsUpdate = true;
      const s = Math.floor(t / 2.5); if (s !== said) { write(w, reading, said < 0); said = s; }
    },
    dispose() { for (const m of made) m.dispose(); wheelG.dispose(); for (const o of [...c.group.children]) if (/^life[A-Z]/.test(o.name)) o.removeFromParent(); },
  };
}
export { POWER };
