import * as THREE from 'three';
import { DEEP_LOOK, OCULUS, SEAL, megaLiftMastCentres } from '../../../../layoutMetro';
import { dayNight } from '../../../../metro/dayNight';
import { sweep, v3, type P2 } from '../../../concourse/geo';
import { Bag, circle, plate, rivet, turn } from '../bag';
import { emblemGeometry } from '../emblem';
import { AMBER, createRig, type Rig } from '../light';
import { cuffs } from './cuffs';
import { BLACK, F, OCHRE, RESTORED, heavy, smooth, tint } from './finish';
import { AXIS_AT, leadAt, petalLocal, petalMatrix, taper, trailAt } from './irisPlan';

/**
 * The armoured iris across the sky hole: twelve petals out of slots in the rim, each riding over the next, shut in a shallow cone with one point.
 * First the cuffs come down round flight F4 and the sleeves run down the masts; the petals pass into slots in those (the shader leaves out what is
 * inside a cuff or a sleeve, so no steel is ever seen to pass through an escalator). Everything is one light rig: the Threshold above, the sky's
 * daylight or the amber lamps below. Nothing is drawn while the drill has not reached the sky.
 */
const I = SEAL.iris, K = SEAL.cuff, C = SEAL.collar, { cx: CX, cz: CZ } = OCULUS;
/** Shares of the iris's stage of the drill. */
const PART = { cuffs: [0, 0.27], sleeves: [0, 0.25], petals: [0.22, 0.94], lock: [0.94, 1] } as const;

/** Flat outline between two edges u0..u1 of a petal, r0..r1 from the axis, as an extruded plate lying in the petal's plane; `y1` its top. */
function sector(r0: number, r1: number, u0: number, u1: number, y0: number, y1: number, bevel = 0.012, inset = 0): THREE.BufferGeometry {
  const n = Math.max(3, Math.ceil((r1 - r0) / 0.42)), pts: P2[] = [];
  const at = (r: number, u: number, side: number): P2 => {
    const a = trailAt(r) + (leadAt(r) - trailAt(r)) * u + (side * inset) / Math.max(r, 0.4);
    return [r * Math.cos(a) + AXIS_AT.x, -(r * Math.sin(a) + AXIS_AT.z)];
  };
  for (let i = 0; i <= n; i++) pts.push(at(r0 + ((r1 - r0) * i) / n, u0, 1));
  const m = Math.max(2, Math.ceil((r1 * (u1 - u0) * 0.6) / 0.5));
  for (let i = 1; i < m; i++) pts.push(at(r1, u0 + ((u1 - u0) * i) / m, 0));
  for (let i = n; i >= 0; i--) pts.push(at(r0 + ((r1 - r0) * i) / n, u1, -1));
  if (r0 > 0.3) for (let i = m - 1; i > 0; i--) pts.push(at(r0, u0 + ((u1 - u0) * i) / m, 0));
  return plate(pts, y1 - y0, bevel).rotateX(-Math.PI / 2).translate(0, y0, 0);
}
/** Thins a part toward the axis, so all twelve meet in a point. */
function thin(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * taper(Math.hypot(p.getX(i) - AXIS_AT.x, p.getZ(i) - AXIS_AT.z)));
  g.computeVertexNormals();
  return g;
}

function petal(): { body: THREE.BufferGeometry; seam: THREE.BufferGeometry } {
  const b = new Bag(), T = I.thick, R = I.rim;
  const put = (g: THREE.BufferGeometry, s: Parameters<Bag['add']>[1]): void => { b.add(thin(g.index ? g.toNonIndexed() : g), s); };
  put(sector(0.02, R, 0, 1, -T, 0, 0.014), F.body);
  // underside: five armour scales with open joints, two girders that run the length of the petal, cross ribs over the joints
  const bands = [[0.7, 1.75], [1.83, 3.2], [3.29, 5.0], [5.1, 7.1], [7.21, 9.95]] as const;
  for (const [r0, r1] of bands) {
    put(sector(r0, r1, 0.135, 0.385, -T - 0.085, -T + 0.02, 0.018), F.armour);
    put(sector(r0, r1, 0.455, 0.78, -T - 0.085, -T + 0.02, 0.018), tint(F.armour, 0.94));
  }
  put(sector(0.55, 10.1, 0.39, 0.45, -T - 0.15, -T + 0.02, 0.02), F.rib);
  for (const [, r1] of bands.slice(0, 4)) put(sector(r1 - 0.035, r1 + 0.12, 0.1, 0.8, -T - 0.125, -T + 0.02, 0.014), F.rib);
  // the edge that shows from below: a heavy rolled lip with its seal strip
  put(sector(0.12, R, 0, 0.085, -T - 0.12, -T + 0.03, 0.022), F.lip);
  put(sector(0.3, R, 0.09, 0.108, -T - 0.055, -T + 0.02, 0.006), BLACK);
  // warning paint on the inner edge: seen while the opening closes, gone under the next petal when it is shut
  for (let r = 0.9, i = 0; r < 9.7; r += 0.36, i++) put(sector(r, r + 0.36, r < 5 ? 0.88 : 0.91, 0.995, -T - 0.004, -T + 0.01, 0), i % 2 ? BLACK : OCHRE);
  // upper side: the inner edge carries the lip, plates behind it
  put(sector(0.3, R, 0.93, 1, -0.02, 0.05, 0.014), F.lip);
  for (const [r0, r1] of bands) put(sector(r0, r1, 0.4, 0.86, -0.02, 0.04, 0.012), tint(F.armour, 0.9));
  for (const [, r1] of bands.slice(0, 4)) put(sector(r1 - 0.03, r1 + 0.12, 0.38, 0.9, -0.02, 0.07, 0.012), F.rib);
  // bolts along lip and girder, both faces
  const down = rivet(0.034).rotateX(Math.PI / 2), up = rivet(0.034).rotateX(-Math.PI / 2), small = rivet(0.024).rotateX(Math.PI / 2);
  const bolt = (g: THREE.BufferGeometry, r: number, u: number, y: number): void => { const p = petalLocal(r, u, y * taper(r)); b.add(g, F.bolt, new THREE.Matrix4().makeScale(1, 1, 1).setPosition(p)); };
  for (let r = 1.0; r < 10.2; r += 0.34) { bolt(down, r, 0.045, -T - 0.12); bolt(up, r, 0.965, 0.05); }
  for (let r = 1.2; r < 10; r += RESTORED ? 0.62 : 0.4) bolt(down, r, 0.42, -T - 0.15);
  for (const [r0, r1] of bands.slice(1)) for (const u of [0.165, 0.355, 0.49, 0.75]) for (const r of RESTORED ? [r0 + 0.13, r1 - 0.13] : [r0 + 0.13, (2 * r0 + r1) / 3, (r0 + 2 * r1) / 3, r1 - 0.13]) bolt(small, r, u, -T - 0.085);
  // a line of light under the lip: the seam of the shut iris, drawn when the emergency lamps come on
  const seam = thin((() => { const g = sector(0.5, 9.9, 0.112, 0.126, -T - 0.02, -T - 0.004, 0); return g.index ? g.toNonIndexed() : g; })());
  for (const n of Object.keys(seam.attributes)) if (n !== 'position') seam.deleteAttribute(n);
  return { body: b.geometry(), seam };
}

/** Boss under the point where the petals meet; it rides on the first one. */
function boss(): THREE.BufferGeometry {
  const b = new Bag(), at = new THREE.Matrix4().makeTranslation(AXIS_AT.x, -0.045, AXIS_AT.z);
  b.add(turn([[0, -0.15], [0.2, -0.145], [0.44, -0.12], [0.52, -0.09], [0.56, -0.03], [0.56, 0.02], [0, 0.02]], 56), F.rib, at);
  b.add(new THREE.TorusGeometry(0.5, 0.028, 10, 56).rotateX(Math.PI / 2).translate(0, -0.105, 0), F.lip, at);
  b.add(plate(circle(0, 0, 0.36, 48), 0.03, 0.006).rotateX(Math.PI / 2).translate(0, -0.125, 0), F.body, at);
  b.add(emblemGeometry(0.29).rotateX(Math.PI / 2).translate(0, -0.158, 0), F.lip, at);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.add(rivet(0.026).rotateX(Math.PI / 2), F.bolt, at.clone().multiply(new THREE.Matrix4().makeTranslation(0.42 * Math.cos(a), -0.122, 0.42 * Math.sin(a)))); }
  return b.geometry();
}

/** Two half shells bolted round a mast, with a flange at each end; round enough for all four masts. */
function sleeve(): THREE.BufferGeometry {
  const b = new Bag(), R = C.r, h = C.half;
  b.add(turn([[0.29, -h], [R, -h], [R, -h + 0.09], [R - 0.05, -h + 0.13], [R - 0.05, -0.12], [R - 0.015, -0.1], [R - 0.015, 0.1], [R - 0.05, 0.12], [R - 0.05, h - 0.13], [R, h - 0.09], [R, h], [0.29, h]], 32), F.armour);
  b.add(turn([[R - 0.005, -0.055], [R + 0.008, -0.045], [R + 0.008, 0.045], [R - 0.005, 0.055]], 32), F.lip);
  for (const s of [-1, 1]) b.add(plate([[-0.03, -h + 0.14], [0.03, -h + 0.14], [0.03, h - 0.14], [-0.03, h - 0.14]], 0.07, 0.01), F.rib, new THREE.Matrix4().makeRotationY((s * Math.PI) / 2).multiply(new THREE.Matrix4().makeTranslation(0, 0, R - 0.075)));
  for (const y of [-h + 0.045, h - 0.045]) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.13; b.add(rivet(0.02), F.bolt, new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(0, y, R - 0.002))); }
  return b.geometry();
}

/** Flat bezel round the hole that the petals come out of, inside the rim. */
function bezel(): THREE.BufferGeometry {
  const b = new Bag(), fr = Array.from({ length: 129 }, (_, i) => { const a = (i / 128) * Math.PI * 2, r = v3(Math.cos(a), 0, Math.sin(a)); return { o: v3(CX + 9.985 * r.x, 0, CZ + 9.985 * r.z), a: v3(0, 1, 0), b: r.negate() }; });
  for (const [y0, y1, s] of [[-31.98, -31.86, F.lip], [-31.0, -30.9, F.rib]] as const) b.add(sweep([[y0, 0], [y1, 0], [y1, 0.05], [y0, 0.07]], fr, { closed: true }), s);
  return b.geometry();
}

/** Dust shaken out of the rim as it moves and out of the seams as it locks: one draw, positions in the shader. */
function dust(): { points: THREE.Points; uniforms: { uT: { value: number }; uFall: { value: number }; uLock: { value: number }; uPx: { value: number }; uTint: { value: THREE.Color } } } {
  const n = 900, pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
  let s = 11; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i++) {
    const seam = i % 3 === 0, R = seam ? 1 + 8.6 * Math.sqrt(r()) : 9.5 + 0.45 * r(), k = Math.floor(r() * I.petals), a = seam ? -(k * Math.PI * 2) / I.petals + trailAt(R) : r() * Math.PI * 2;
    pos.set([CX + R * Math.cos(a), seam ? -31.1 - (10 - R) * 0.14 : -31.9, CZ + R * Math.sin(a)], i * 3);
    seed.set([r(), r(), r(), seam ? 1 : 0], i * 4);
  }
  const g = new THREE.BufferGeometry(), uniforms = { uT: { value: 0 }, uFall: { value: 0 }, uLock: { value: 99 }, uPx: { value: 800 }, uTint: { value: new THREE.Color(0.5, 0.47, 0.42) } };
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({
    name: 'sealDust', uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uT, uFall, uLock, uPx; varying float vA;
      void main() {
        float life = 3.2 + 3.0 * aSeed.x, t, a;
        if (aSeed.w > 0.5) { t = uLock - aSeed.y * 0.5; a = t < 0.0 || t > life ? 0.0 : smoothstep(0.0, 0.12, t) * pow(1.0 - t / life, 1.4); }
        else { t = mod(uT + aSeed.y * life, life); a = uFall * smoothstep(0.0, 0.3, t) * pow(1.0 - t / life, 1.4); }
        t = max(t, 0.0);
        vec3 p = position + vec3(sin(aSeed.z * 40.0 + t * 0.7), 0.0, cos(aSeed.x * 40.0 + t * 0.6)) * 0.22 * t;
        p.y -= (0.5 + 0.7 * aSeed.z) * (t - 0.6 * (1.0 - exp(-t / 0.6))) + 0.12 * t * t * aSeed.x;
        vec4 mv = viewMatrix * vec4(p, 1.0); float px = (0.05 + 0.16 * aSeed.y) * (1.0 + 0.9 * t) * uPx / max(0.1, -mv.z);
        gl_PointSize = clamp(px, 1.0, 90.0); vA = a * min(1.0, px) * 0.2; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uTint; varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0; if (d > 1.0 || vA <= 0.002) discard; gl_FragColor = vec4(uTint, vA * (1.0 - d) * (1.0 - d)); }`,
  });
  const points = new THREE.Points(g, m); points.name = 'sealDust'; points.frustumCulled = false; points.renderOrder = 10;
  return { points, uniforms };
}

/** Leaves out the part of a petal that lies inside a cuff or a sleeve. */
function slotted(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const prev = mat.onBeforeCompile.bind(mat), f = (n: number): string => n.toFixed(3), M = megaLiftMastCentres()[0]!;
  mat.onBeforeCompile = (s, r) => {
    prev(s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  { vec2 sq = vec2(abs(vShPos.x), vShPos.z - ${f(CZ)});
    if (sq.x > ${f(K.x[0] + 0.06)} && sq.x < ${f(K.x[1] - 0.06)} && sq.y > ${f(K.z[0] + 0.05)} && sq.y < ${f(K.z[1] - 0.06)}) discard;
    if (length(vec2(sq.x, abs(sq.y)) - vec2(${f(Math.abs(M.x))}, ${f(Math.abs(M.z - CZ))})) < ${f(C.r - 0.05)}) discard; }`);
  };
  mat.customProgramCacheKey = () => 'shelterRig|slotted';
  return mat;
}

export interface Iris { group: THREE.Group; /** iris01 of the drill, lamps01, seconds. */ update(iris01: number, lamps01: number, amber01: number, dt: number, viewHeight: number, fov: number): void; /** petals moving, for the sound (0..1) */ readonly moving: number }

export function buildIris(env: THREE.Texture): Iris {
  const group = new THREE.Group(); group.name = 'sealIris';
  // lamps: 0 the Threshold's glow through the hole, 1 a raking light from the north under the sky, 2..5 work lamps below, 6..7 daylight of the nave arms
  const rig: Rig = createRig('sealIrisRig', [
    { a: [CX - 5, -26, CZ - 3], b: [CX + 5, -26, CZ + 5], color: [1, 0.88, 0.72], power: 34, reach: 26 },
    { a: [CX - 9, -33.6, CZ + 15], b: [CX + 9, -33.6, CZ + 15], color: [1, 0.96, 0.9], power: 30, reach: 40 },
    ...([[-7, -13], [7, -13], [-13, 5], [13, 5]] as const).map(([x, z]) => ({ a: [CX + x, -37.5, CZ + z] as const, color: AMBER, power: 95, reach: 30 })),
    { a: [CX - 26, -40, CZ - 10], b: [CX + 26, -40, CZ - 10], color: [0.8, 0.9, 1], power: 150, reach: 60 },
  ], { env, envGain: 1.0, ambient: [0.8, 0.85, 0.9], haze: [DEEP_LOOK.fog[0] * 0.5, DEEP_LOOK.fog[1] * 0.5, DEEP_LOOK.fog[2] * 0.5, 0.0018] });
  // its own copy of the material for what is cut by the cuffs
  const cutMat = slotted(rig.clone());
  const parts = petal(), petals = new THREE.InstancedMesh(parts.body, cutMat, I.petals); petals.name = 'sealPetals';
  const glow = new THREE.MeshBasicMaterial({ name: 'sealSeam', color: new THREE.Color(0, 0, 0), fog: false });
  const seams = new THREE.InstancedMesh(parts.seam, glow, I.petals); seams.name = 'sealSeams';
  const cap = new THREE.Mesh(boss(), rig.material); cap.name = 'sealBoss'; cap.matrixAutoUpdate = false;
  const sleeves = new THREE.InstancedMesh(sleeve(), rig.material, 4); sleeves.name = 'sealSleeves';
  const ring = new THREE.Mesh(bezel(), rig.material); ring.name = 'sealBezel';
  const cuff = cuffs(rig.material), fall = dust();
  group.add(petals, seams, cap, sleeves, ring, cuff.group, fall.points);
  for (const m of [petals, seams, sleeves]) m.frustumCulled = false;
  const masts = megaLiftMastCentres(), m4 = new THREE.Matrix4(), flat = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), p = new THREE.Vector3();
  let last = -1, moving = 0, lock = 99, time = 0;
  const pose = (t: number): void => {
    const shut = heavy(...PART.petals, t), drop = 0.02 * (1 - smooth(...PART.lock, t));
    for (let k = 0; k < I.petals; k++) { petalMatrix(k, shut, m4); m4.elements[13]! += drop; petals.setMatrixAt(k, m4); seams.setMatrixAt(k, m4); if (k === 0) cap.matrix.copy(m4); }
    petals.instanceMatrix.needsUpdate = seams.instanceMatrix.needsUpdate = true;
    // the sleeves run down from the crown and brake hard at the end
    const s = Math.min(1, Math.max(0, (t - PART.sleeves[0]) / (PART.sleeves[1] - PART.sleeves[0]))), y = -3.4 + (C.y + 3.4) * (1 - (1 - s) ** 2.4);
    masts.forEach((c, i) => sleeves.setMatrixAt(i, m4.compose(p.set(c.x, y, c.z), q.setFromAxisAngle(up, -c.angle), flat)));
    sleeves.instanceMatrix.needsUpdate = true;
    cuff.pose(Math.min(1, Math.max(0, (t - PART.cuffs[0]) / (PART.cuffs[1] - PART.cuffs[0]))));
    petals.visible = seams.visible = cap.visible = t > PART.petals[0];
  };
  pose(0);
  return {
    group,
    get moving() { return moving; },
    update(iris01, lamps01, amber01, dt, viewHeight, fov) {
      group.visible = iris01 > 0;
      if (!group.visible) { last = 0; moving = 0; lock = 99; return; }
      if (iris01 !== last) { if (last >= 0 && last < 1 && iris01 >= 1) lock = 0; pose(iris01); }
      const run = iris01 !== last && iris01 > PART.petals[0] && iris01 < 1 ? 1 : 0;
      moving += (run - moving) * (1 - Math.exp(-dt / 0.3)); last = iris01; time += dt; lock += dt;
      fall.uniforms.uT.value = time; fall.uniforms.uFall.value = moving; fall.uniforms.uLock.value = lock; fall.uniforms.uPx.value = viewHeight / (2 * Math.tan((fov * Math.PI) / 360));
      fall.points.visible = moving > 0.01 || lock < 8;
      // light: the day dies as the hole shuts, then the lamps
      const d = dayNight.state, day = (1 - 0.9 * d.night) * (1 - smooth(0.35, 0.95, iris01)), a = lamps01;
      rig.set(0, 1); rig.set(1, 0.16 + 0.84 * day + 0.5 * a, [1, 0.62 + 0.34 * day, 0.3 + 0.6 * day]);
      for (let i = 2; i < 6; i++) rig.set(i, a);
      rig.set(6, 0.05 * a + day, [0.8 + 0.2 * Math.max(d.golden, a), 0.9 - 0.3 * Math.max(d.golden, a), 1 - 0.7 * Math.max(d.golden, a)]);
      rig.ambient(0.14 + 0.72 * day + 0.5 * a, 0.12 + 0.76 * day + 0.27 * a, 0.1 + 0.8 * day + 0.1 * a);
      fall.uniforms.uTint.value.setRGB(0.08 + 0.45 * day + 0.42 * amber01 * a, 0.07 + 0.43 * day + 0.24 * a, 0.06 + 0.4 * day + 0.1 * a);
      glow.color.setRGB(2.6 * a, 1.02 * a, 0.2 * a);
    },
  };
}
