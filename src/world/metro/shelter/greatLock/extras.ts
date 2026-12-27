import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ZoneContext } from '../citadel/zones';
import { shelter } from '../control';
import { sky } from '../lodge/patterns';
import { rng } from '../../../concourse/geo';
import { ENDLESS } from '../lifePlant/figures';
import { YEARS } from '../store/figures';
import { BOARD } from './board';
import { airborne, frost, motes, poolFace, underVeil, type Mote } from './fx';
import { lockUniforms } from './patterns';
import { CHECK, DOORS, F, HALLS, POOL as P, PRIV, PRIVS, STATION, TRAP } from './plan';
import { greatLock as L, underWater } from './state';

/** What moves in the later rooms of the Great Lock: the water and what it is like under it, the old machine's eye and its verdict, milky glass, the steel room, the board that says all is well. */
type Add = <M extends THREE.Object3D>(o: M, name: string, order?: number) => M;
type Keep = <X extends { dispose(): void }>(x: X) => X;
const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); }, FONT = '"Gill Sans", "Avenir Next", "Helvetica Neue", sans-serif';
/** One quad per entry on one printed sheet, each with a brightness of its own: words that light up. */
function words(rows: ReadonlyArray<{ w: number; h: number; m: THREE.Matrix4; draw: (g: CanvasRenderingContext2D, w: number, h: number) => void }>, ppm: number, keep: Keep): { mesh: THREE.Mesh; tex: THREE.CanvasTexture; set(i: number, r: number, g: number, b: number): void; redraw(): void } {
  const W = Math.ceil(Math.max(...rows.map((r) => r.w)) * ppm), hs = rows.map((r) => Math.ceil(r.h * ppm) + 2), H = hs.reduce((a, b) => a + b, 0), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!;
  const redraw = (): void => { g.clearRect(0, 0, W, H); let y = 0; rows.forEach((r, i) => { g.save(); g.translate(0, y + 1); g.beginPath(); g.rect(0, 0, r.w * ppm, r.h * ppm); g.clip(); r.draw(g, r.w * ppm, r.h * ppm); g.restore(); y += hs[i]!; }); }; redraw();
  const tex = keep(new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; let y = 0;
  const geo = keep(mergeGeometries(rows.map((r, i) => { const q = new THREE.PlaneGeometry(r.w, r.h).applyMatrix4(r.m), uv = q.getAttribute('uv'), v0 = 1 - (y + 1) / H, v1 = 1 - (y + 1 + r.h * ppm) / H, u1 = (r.w * ppm) / W; for (let j = 0; j < 4; j++) uv.setXY(j, uv.getX(j) * u1, v1 + (v0 - v1) * uv.getY(j)); q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(1), 3)); y += hs[i]!; return q; }), false)!);
  const mesh = new THREE.Mesh(geo, keep(wordsMaterial(tex))), col = geo.getAttribute('color') as THREE.BufferAttribute;
  return { mesh, tex, redraw() { redraw(); tex.needsUpdate = true; }, set(i, r, gg, b) { if (col.getX(i * 4) === Math.fround(r) && col.getY(i * 4) === Math.fround(gg) && col.getZ(i * 4) === Math.fround(b)) return; for (let j = 0; j < 4; j++) col.setXYZ(i * 4 + j, r, gg, b); col.needsUpdate = true; } };
}
const wordsMaterial = (map: THREE.Texture | null): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ name: 'lockWords', map, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false });
const line = (s: string, size = 0.72, align: CanvasTextAlign = 'center', weight = 600) => (g: CanvasRenderingContext2D, w: number, h: number): void => { g.font = `${weight} ${h * size}px ${FONT}`; g.letterSpacing = `${h * 0.08}px`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(s, align === 'center' ? w / 2 : 2, h * 0.54, w * 0.97); g.letterSpacing = '0px'; };
const at = (x: number, y: number, z: number, ry = 0): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
const beamMaterial = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ name: 'lockBeam', vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });

export function extrasWarm(): THREE.Object3D[] {
  const g = (): THREE.BufferGeometry => { const q = new THREE.PlaneGeometry(0.001, 0.001); q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12), 3)); return q; }, t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; const veil = underVeil(); veil.uniforms.uIn.value = 0.001;
  return [new THREE.Mesh(g(), poolFace()), new THREE.Mesh(g(), wordsMaterial(t)), new THREE.Mesh(g(), beamMaterial()), new THREE.Mesh(g(), veil)];
}
export function extras(c: ZoneContext, add: Add, keep: Keep): { update(dt: number, camera: THREE.PerspectiveCamera): void } {
  // ---- water
  const face = keep(poolFace()), plane = (x0: number, x1: number): THREE.BufferGeometry => new THREE.PlaneGeometry(x1 - x0, P.z[1] - P.z[0]).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, P.face, P.zc); add(new THREE.Mesh(keep(mergeGeometries([plane(P.x[0] + 0.02, P.hood[0] + 0.01), plane(CHECK.x0 - 0.14, P.x[3] - 0.02)], false)!), face), 'lockPool', 7);
  const veil = keep(underVeil()), over = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), veil), 'lockVeil', 60); over.frustumCulled = false; over.visible = false;
  const r = rng(41), up: Mote[] = []; for (let i = 0; i < 90; i++) { const x = P.x[0] + 0.7 + (P.x[3] - P.x[0] - 1.4) * r(); up.push({ p: [x, P.floor + 0.15 + 0.5 * r(), P.z[0] + 0.1 + 1.6 * r()], d: [0.1 * (r() - 0.5), 0.55 + 0.3 * r(), 0.1 * (r() - 0.5)], w: 0.006 + 0.012 * r(), kind: 4, speed: 0.35 + 0.35 * r() }); } const bub = keep(airborne()), bubbles = add(new THREE.Mesh(keep(motes(up)), bub), 'lockBubbles', 9); bubbles.frustumCulled = false; bub.uniforms.uLight.value.setRGB(0.7, 1.25, 1.1);
  let under = 0, drip = 0, stir = 0, was = new THREE.Vector2();
  // ---- the machine
  const X = STATION.check[0], Z = CHECK.z1 - 0.43, H = STATION.check[1], glassy = keep(new THREE.MeshBasicMaterial({ name: 'wingsLit', vertexColors: true, side: THREE.DoubleSide, fog: false })), disc = (rad: number, x: number, y: number, z: number, ry: number): THREE.BufferGeometry => { const q = new THREE.CircleGeometry(rad, 40), p = q.getAttribute('position'), col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = Math.hypot(p.getX(i), p.getY(i)) / rad; col.fill(1 - 0.62 * k * k, i * 3, i * 3 + 3); } q.setAttribute('color', new THREE.BufferAttribute(col, 3)); return q.applyMatrix4(at(x, y, z, ry)).toNonIndexed(); };
  const eye = add(new THREE.Mesh(keep(disc(0.118, X, F + H, Z - 0.052, Math.PI)), glassy), 'lockEye'), glassy2 = keep(glassy.clone()), eye2 = add(new THREE.Mesh(keep(disc(0.078, TRAP.x1 - 0.095, F + 1.68, 44.3, -Math.PI / 2)), glassy2), 'lockEye2'); void eye; void eye2;
  const says = words([...['WARM', 'BREATHING', 'PULSE 72', 'PUPILS REACT'].map((s, i) => ({ w: 0.24, h: 0.05, m: at(X + 0.37 - i * 0.247, F + 1.142, Z - 0.026, Math.PI), draw: line(s, 0.78) })), { w: 0.9, h: 0.075, m: at(X, F + 1.072, Z - 0.026, Math.PI), draw: line('H U M A N', 0.86, 'center', 700) }], 900, keep); add(says.mesh, 'lockSays', 6);
  const sheet = new THREE.BufferGeometry(); { const pos: number[] = [], col: number[] = [], n = 20, m = 8, V = (i: number, j: number): void => { const u = i / n - 0.5, l = 0.05 + (1.7 * j) / m, a = u * 1.15, k = (1 - (2 * u) ** 2) ** 1.5 * (1 - j / m) ** 1.6 * 0.3; pos.push(l * Math.sin(a), 0, l * Math.cos(a)); col.push(k, k * 0.7, k * 0.38); }; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { V(i, j); V(i, j + 1); V(i + 1, j + 1); V(i, j); V(i + 1, j + 1); V(i + 1, j); } sheet.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sheet.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); } keep(sheet); const beamM = keep(beamMaterial()), beam = add(new THREE.Mesh(sheet, beamM), 'lockBeam', 12), beam2 = add(new THREE.Mesh(sheet, beamM), 'lockBeam2', 12); beam.position.set(X, F + H, Z - 0.06); beam2.position.set(TRAP.x1 - 0.1, F + 1.68, 44.3); beam2.scale.setScalar(0.85);
  // ---- signs over milky glass, and the board
  const signs = words(PRIVS.map((id) => { const [a, b] = PRIV[id].x; return { w: 0.86, h: 0.23, m: at(id === 'dress' ? 104.6 : (a + b) / 2, F + 2.33, 45.045, Math.PI), draw: (g: CanvasRenderingContext2D, w: number, h: number): void => { g.fillStyle = '#5a3a14'; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, h * 0.28); g.fill(); g.strokeStyle = '#ffd793'; g.lineWidth = h * 0.05; g.stroke(); line('IN USE', 0.56)(g, w, h); } }; }), 420, keep); add(signs.mesh, 'lockInUse', 10);
  let shown = ''; const people = (): number => 1214 + Math.round(3 * Math.sin(sky.value.z / 47)); const rows = (): Array<readonly [string, string]> => [['DOORS', shelter.state.phase === 'idle' ? 'WATCHED' : 'SEALED'], ['AIR', ENDLESS ? 'GOOD, WITHOUT END' : 'GOOD'], ['WATER', 'SPRING'], ['POWER', 'SPRING 100 %'], ['FOOD', `${YEARS} YEARS`], ['PEOPLE INSIDE', people().toLocaleString('en-US')]];
  const board = words([{ w: BOARD.w - 0.2, h: BOARD.h - 0.16, m: at(BOARD.x, F + BOARD.y, HALLS.concourse.z0 + 0.128), draw: (g, w, h) => { g.textBaseline = 'middle'; g.fillStyle = '#ffe2ae'; g.textAlign = 'center'; g.font = `500 ${h * 0.125}px ${FONT}`; g.letterSpacing = `${h * 0.006}px`; g.fillText('You are inside. You are safe.', w / 2, h * 0.115); g.fillStyle = '#c98f43'; g.fillRect(w * 0.08, h * 0.205, w * 0.84, h * 0.006); rows().forEach(([a, b], i) => { const y = h * (0.29 + i * 0.128); g.textAlign = 'left'; g.font = `500 ${h * 0.068}px ${FONT}`; g.letterSpacing = `${h * 0.012}px`; g.fillStyle = '#c9b483'; g.fillText(a, w * 0.1, y); g.textAlign = 'right'; g.font = `600 ${h * 0.076}px ${FONT}`; g.fillStyle = '#ffe9c2'; g.fillText(b, w * 0.86, y); g.fillStyle = '#8fd08a'; g.beginPath(); g.arc(w * 0.9, y, h * 0.013, 0, 7); g.fill(); }); g.letterSpacing = '0px'; } }], 250, keep); add(board.mesh, 'lockAllSafe', 6);
  // ---- which lamps belong to which room: they warm when its glass goes milky
  const near = (id: string, x0: number, x1: number, z0: number): Array<{ i: number; id: string; c: readonly [number, number, number] }> => c.piece(id)!.data.lamps.flatMap((l, i) => (!l.sky && l.reach < 7 && l.a[0] > x0 && l.a[0] < x1 && l.a[2] > z0 && l.a[1] < F + 3.2 && l.color[1] !== 1 ? [{ i, id, c: l.color }] : [])), rooms = { check: near('lock.pool', 84.5, 86.3, 49), air: near('lock.wash', 90.8, 94, 48), shower: near('lock.wash', 94.6, 99, 48), dress: near('lock.dress', 99.6, 105.6, 45.8) } as const; let flash = 0;
  return {
    update(dt, camera) {
      const e = camera.position, k = (tau: number): number => (dt > 0 ? 1 - Math.exp(-dt / tau) : 1), now = underWater(e); under += ((now ? 1 : 0) - under) * k(now ? 0.09 : 0.14); if (under < 0.002) under = 0; drip = now ? 1 : Math.max(0, drip - dt / 3.4); const wade = L.wet || now; const v = dt > 0 ? Math.hypot(e.x - was.x, e.z - was.y) / dt : 0; was.set(e.x, e.z); stir += ((wade ? Math.min(1, 0.25 + 0.6 * v) : 0) - stir) * k(0.5); face.uniforms.uMe.value.set(e.x, e.z, stir);
      lockUniforms.uLkUnder.value = under; veil.uniforms.uIn.value = under; veil.uniforms.uDrip.value = now ? 0 : smooth(drip) * (1 - under); over.visible = under > 0 || (drip > 0.01 && drip < 1); bub.uniforms.uOn.value = 0.3 + 0.7 * under; bubbles.visible = e.x > 77 && e.x < 90;
      // the machine: warm at rest; it looks the visitor up and down, listens, then a blink of white, and it knows
      const q = L.run.check, t = q.on ? q.t01 : 0, rest = 0.85 + 0.12 * Math.sin(sky.value.z * 1.1), on = q.on ? 1 : 0; flash = on ? Math.exp(-(((t - 0.8) / 0.022) ** 2)) : 0; const beat = on && t > 0.36 ? Math.exp(-((((t * 6 * 1.2) % 1) / 0.12) ** 2)) : 0; glassy.color.setRGB((q.done ? 0.9 : 1.9) * rest + 0.9 * on + 14 * flash + 0.7 * beat, (q.done ? 1.7 : 1.05) * rest + 0.5 * on + 13 * flash + 0.3 * beat, (q.done ? 0.75 : 0.42) * rest + 0.2 * on + 11 * flash);
      const sweep = on && t < 0.62 ? Math.sin(smooth(t / 0.62) * Math.PI * 3) : 0; beam.visible = on > 0 && t < 0.66; if (beam.visible) { beam.rotation.order = 'YXZ'; beam.rotation.y = Math.PI; beam.rotation.x = 0.06 + 0.5 * sweep; } const lit = [t > 0.2, t > 0.38, t > 0.6, t > 0.86, false].map((b) => b || q.done); if (q.done) lit[4] = true; lit.forEach((b, i) => { const g = b ? (i === 4 ? 1.9 : 1.5) : 0.06; says.set(i, g * (i === 4 ? 0.62 : 1), g * (i === 4 ? 1 : 0.74), g * (i === 4 ? 0.52 : 0.4)); });
      const T = L.run.trap; glassy2.color.setRGB(T.done ? 0.5 : 1.7 + 1.4 * (T.on ? 1 : 0), T.done ? 1.9 : 0.95 + 0.8 * (T.on ? 1 : 0), T.done ? 0.6 : 0.4); beam2.visible = T.on; if (T.on) { beam2.rotation.order = 'YXZ'; beam2.rotation.y = -Math.PI / 2; beam2.rotation.x = 0.1 + 0.5 * Math.sin(T.t01 * Math.PI * 3); } beamM.color.setScalar(2.2);
      // doors
      c.piece('lock.dry')!.group.position.set(DOORS.dry.p0 - 0.045, F, DOORS.dry.at - smooth(L.doors.dry.open01) * 1.5); c.piece('lock.trapdoor')!.group.position.set(DOORS.trap.at - smooth(L.doors.trap.open01) * 1.36, F, DOORS.trap.p0 - 0.055);
      // glass
      frost.value.set(...(PRIVS.map((id) => L.frost01[id]) as [number, number, number, number])); PRIVS.forEach((id, i) => { const a = smooth(L.frost01[id]); signs.set(i, 1.7 * a, 1.35 * a, 0.85 * a); for (const l of rooms[id]) c.piece(l.id)!.rig.set(l.i, (1 + 0.45 * a) * (id === 'check' ? 1 + 5 * flash : 1), [l.c[0], l.c[1] * (1 - 0.14 * a), l.c[2] * (1 - 0.34 * a)]); }); signs.mesh.visible = PRIVS.some((id) => L.frost01[id] > 0);
      const s = `${shelter.state.phase === 'idle'}${people()}`; if (s !== shown) { shown = s; board.redraw(); } const amber = shelter.state.amber01, glow = 1.15 - 0.2 * amber; board.set(0, glow, glow, glow);
    },
  };
}
