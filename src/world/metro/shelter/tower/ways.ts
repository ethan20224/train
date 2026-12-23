import * as THREE from 'three';
import { SHELTER, TOWER as W } from '../../../../layoutMetro';
import { sweep, v3, type P2 } from '../../../concourse/geo';
import { PAT, S, block, plate, tint, type Surf } from '../bag';
import { G } from '../lodge/finish';
import { lanternHead, sconce, signboard, type Lodge } from '../lodge/kit';
import { drawEmblem, text, wear } from '../print';
import { type Draw, type Kit } from '../rooms/kit';
import { FIN, GLOW, HOME_STYLE } from './finish';
import { bar, patch } from './modules';
import { CAPACITY, CX, CZ, STAIRS, bayDir, bayTurn } from './plan';

/** The ways up and down: the portal in the little square, the stair tunnel under the canteen, and the tower's own stairs behind bay 7. */
const F = SHELTER.quarters.y, T = W.tunnel, Q = W.well;
/** Steps from (0, 0) down along +x, `n` risers of `rise`, `half` to either side of z = 0, on a sloping soffit. */
function steps(k: Kit, n: number, rise: number, going: number, half: number, s: Surf, under = 0.22): void {
  const p: P2[] = [[0, 0]]; for (let i = 0; i < n; i++) p.push([i * going, -(i + 1) * rise], [(i + 1) * going, -(i + 1) * rise]); p.push([n * going, -n * rise - under], [0, -under - 0.1]);
  k.add(new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 2 * half, bevelEnabled: false }).translate(0, 0, -half), s);
  for (let i = 0; i < n; i++) k.add(bar((i + 1) * going - 0.045, -(i + 1) * rise - 0.004, -half + 0.03, (i + 1) * going + 0.008, -(i + 1) * rise + 0.005, half - 0.03), i === n - 1 || i === 0 ? (HOME_STYLE ? G.brass : { c: [0.5, 0.33, 0.05], r: 0.6, m: 0, p: PAT.chipped }) : HOME_STYLE ? G.brass : S.galv);
}

// ---- in the street ---------------------------------------------------------------------------------------------------------------------
export const towerSign: Draw = (g, w, h) => {
  if (HOME_STYLE) signboard('The Tower', `HOMES FOR ${CAPACITY.toLocaleString('en-US')}   DOWN SIXTY STEPS`)(g, w, h);
  else { g.fillStyle = '#1b2a38'; g.fillRect(0, 0, w, h); drawEmblem(g, h * 0.5, h * 0.5, h * 0.36, '#ddd2b2'); text(g, 'DORM TOWER', w * 0.62, h * 0.4, h * 0.42, '#ddd2b2', { spacing: 0.08, max: w * 0.64 }); text(g, `BUNKS 31 - ${CAPACITY + 30}   DOWN 60 STEPS`, w * 0.62, h * 0.77, h * 0.17, '#ddd2b2', { weight: 500, max: w * 0.64 }); wear(g, w, h, 0.5, 23); }
};
/** Portal over the head of the stairs, parapet round the well. Drawn with the street (street.ts, entrance.ts), standing on its floor. */
export function towerDoor(k: Kit): void {
  const zc = (Q.z0 + Q.z1) / 2, half = (Q.z1 - Q.z0) / 2, post = HOME_STYLE ? G.green : S.orange, cap = HOME_STYLE ? G.oakS : S.orange, H = 2.5, x1 = Q.x1 + 0.02;
  k.at(x1, F, zc, Math.PI / 2, () => { // +z looks into the square, x along the wall's depth: -half is the wall (z1)
    for (const s of [-1, 1]) { const a = s * (half - 0.07); k.box(a - 0.09, 0, -0.16, a + 0.09, H, 0.12, post, 0.012); k.box(a - 0.115, 0, -0.18, a + 0.115, 0.3, 0.145, post, 0.012); k.box(a - 0.12, H - 0.16, -0.18, a + 0.12, H - 0.06, 0.15, cap, 0.012); if (HOME_STYLE) k.box(a - 0.05, 0.42, 0.115, a + 0.05, H - 0.32, 0.132, tint(post, 1.35), 0.01); }
    const w = half - 0.16, c: P2[] = Array.from({ length: 15 }, (_, i): P2 => { const a = (Math.PI * i) / 14; return [w * Math.cos(a), H - 0.52 + 0.4 * Math.sin(a)]; }); k.add(plate([[w, H], [-w, H], ...[...c].reverse()].map(([x, y]) => [x!, y!] as P2), 0.12, 0.006), post, 0, 0, -0.08); // arch between the posts
    k.box(-half, H, -0.17, half, H + 0.5, 0.13, post, 0.01); k.box(-half - 0.05, H + 0.5, -0.21, half + 0.05, H + 0.57, 0.2, cap, 0.012); k.print(2 * half - 0.12, 0.42, 330, towerSign, 0, H + 0.25, 0.1335, 0, 0, 0, undefined, { r: 0.45 }); k.at(0, 0, 0, Math.PI, () => k.print(2 * half - 0.12, 0.3, 300, HOME_STYLE ? signboard('To the Square') : (g, W0, H0) => { g.fillStyle = '#1b2a38'; g.fillRect(0, 0, W0, H0); text(g, 'MAIN STREET', W0 / 2, H0 * 0.54, H0 * 0.56, '#ddd2b2', { spacing: 0.14, max: W0 * 0.9 }); wear(g, W0, H0, 0.5, 9); }, 0, H + 0.24, 0.1735, 0, 0, 0, undefined, { r: 0.45 }));
    if (HOME_STYLE) { const l = k as Lodge; k.at(half - 0.07, H - 0.42, 0.36, 0, () => { k.rod([0, 0.14, -0.22], [0, 0.14, 0], 0.011, G.iron, 8); k.rod([0, 0.14, 0], [0, 0, 0], 0.006, G.iron, 5); lanternHead(l, 1.1); }); l.glow(1.5, 1.8, half - 0.07, H - 0.75, 0.13, 0.5); } else k.cage(half - 0.07, H - 0.6, 0.12, 0);
  });
  // parapet on the street side and at the far end: panelled oak, or tube rail over a painted kick plate
  const run = (x0: number, z: number, len: number, ry: number): void => k.at(x0, F, z, ry, () => {
    if (HOME_STYLE) { k.box(0, 0, -0.03, len, 0.96, 0.03, G.green, 0.006); k.box(0, 0, -0.045, len, 0.14, 0.045, G.oakS, 0.008); k.add(block(0, 0.96, -0.06, len, 1.02, 0.06, 0.02), G.oakS); const n = Math.max(1, Math.round(len / 0.68)); for (let i = 0; i < n; i++) for (const s of [-1, 1]) k.box((len * i) / n + 0.08, 0.22, s * 0.03, (len * (i + 1)) / n - 0.08, 0.88, s * 0.044, tint(G.green, 1.35), 0.01); }
    else { for (const [y, r] of [[1.02, 0.028], [0.7, 0.018], [0.42, 0.018]] as const) k.rod([0, y, 0], [len, y, 0], r, FIN.rail, 8); k.box(0, 0, -0.02, len, 0.16, 0.02, tint(FIN.rail, 0.45), 0.004); const n = Math.max(1, Math.round(len / 1.3)); for (let i = 0; i <= n; i++) k.rod([(len * i) / n, 0, 0], [(len * i) / n, 1.02, 0], 0.024, FIN.rail, 8); }
  });
  run(Q.x0, Q.z0 - 0.03, Q.x1 - Q.x0 - 0.12, 0); run(Q.x0 - 0.03, Q.z1, Q.z1 - Q.z0, Math.PI / 2);
  for (const [a, b] of [[Q.x0, Q.x1]] as const) k.box(a, F - 0.3, Q.z0 - 0.02, b, F + 0.004, Q.z0 + 0.04, FIN.trim, 0.006); k.box(Q.x0 - 0.02, F - 0.3, Q.z0, Q.x0 + 0.05, F + 0.004, Q.z1, FIN.trim, 0.006);
}

// ---- the tunnel --------------------------------------------------------------------------------------------------------------------------
const arch = (q = 0, foot = 0, seg = 16): P2[] => { const h = T.half - q, p: P2[] = [[-h, foot], [-h, T.spring]]; for (let i = 1; i < seg; i++) { const a = Math.PI - (Math.PI * i) / seg; p.push([h * Math.cos(a), T.spring + (T.crown - q - T.spring) * Math.sin(a)]); } return [...p, [h, T.spring], [h, foot]]; };
/** The way down, a piece of the refuge (it is seen from the street). Low, narrow, few lamps: what it opens on should feel enormous. */
export function tunnel(k: Kit): void {
  const wall: Surf = HOME_STYLE ? { ...G.plaster, c: [0.5, 0.42, 0.3] } : S.concrete, low: Surf = HOME_STYLE ? { ...G.sageBead, c: [0.11, 0.165, 0.115] } : S.glossGreen, tread: Surf = HOME_STYLE ? { ...S.tread, c: [0.3, 0.24, 0.17] } : { ...S.screed, r: 0.75 }, rail = FIN.rail;
  const put = (a: readonly [number, number, number], b: readonly [number, number, number], c: readonly [number, number, number], d: readonly [number, number, number], s: Surf, u = 0, v = 0): void => k.face(a, b, c, d, s, u, v);
  // first flight, under the street: two walls, the underside of the street, a flat ceiling once it is deep enough
  const A = T.first, p1 = T.pads[0]!, p2 = T.pads[1]!, y1 = p1[4], ceil = F - 0.3, L = Q.x1 - A.x0;
  k.at(Q.x1, F, (A.z0 + A.z1) / 2, Math.PI, () => steps(k, A.steps, W.riser, W.going, (A.z1 - A.z0) / 2 + 0.02, tread));
  for (const [z, s] of [[A.z0, 1], [A.z1, -1]] as const) { const a = s > 0 ? A.x0 : Q.x1, b = s > 0 ? Q.x1 : A.x0, dado = (x: number): number => F - ((Q.x1 - x) / L) * (F - y1) + 1.0; const top = (x: number): number => (x > Q.x0 ? F : ceil); // painted part follows the stairs
    for (let i = 0; i < 12; i++) { const xa = a + ((b - a) * i) / 12, xb = a + ((b - a) * (i + 1)) / 12, da = Math.min(top((xa + xb) / 2), dado(xa)), db = Math.min(top((xa + xb) / 2), dado(xb)), ua = s * xa, ub = s * xb; patch(k, [[xa, y1 - 0.2, z], [xb, y1 - 0.2, z], [xb, db, z], [xa, da, z]], [[ua, 0], [ub, 0], [ub, db - y1], [ua, da - y1]], low); patch(k, [[xa, da, z], [xb, db, z], [xb, top((xa + xb) / 2), z], [xa, top((xa + xb) / 2), z]], [[ua, da - y1], [ub, db - y1], [ub, 3], [ua, 3]], wall); }
    k.rod([Q.x1 - 0.1, F + 0.88, z + s * 0.09], [A.x0 + 0.1, y1 + 0.96, z + s * 0.09], 0.02, rail, 8); for (let i = 0; i < 5; i++) { const x = Q.x1 - 0.5 - i * 1.15; k.rod([x, dado(x) - 0.13, z], [x, dado(x) - 0.13, z + s * 0.09], 0.008, FIN.metal, 6); } }
  put([A.x0 - 0.02, ceil, A.z0], [Q.x0 + 0.01, ceil, A.z0], [Q.x0 + 0.01, ceil, A.z1], [A.x0 - 0.02, ceil, A.z1], wall); 
  // landings: plain rooms with a flat ceiling
  const room = (p: readonly [number, number, number, number, number], h: number, open: ReadonlyArray<readonly ['e' | 'n' | 's', number, number]>): void => { const [x, z, hx, hz, y] = p; put([x - hx, y, z + hz], [x + hx, y, z + hz], [x + hx, y, z - hz], [x - hx, y, z - hz], HOME_STYLE ? G.floor : S.screed, x, z); put([x - hx, y + h, z - hz], [x + hx, y + h, z - hz], [x + hx, y + h, z + hz], [x - hx, y + h, z + hz], wall);
    const side = (id: 'w' | 'e' | 'n' | 's'): void => { const o = open.find((q) => q[0] === id), len = id === 'n' || id === 's' ? hx : hz; k.at(id === 'w' ? x - hx : id === 'e' ? x + hx : x, y, id === 'n' ? z + hz : id === 's' ? z - hz : z, id === 'w' ? Math.PI / 2 : id === 'e' ? -Math.PI / 2 : id === 'n' ? Math.PI : 0, () => { const seg = (a: number, b: number, c: number, d: number): void => { if (b - a < 0.01 || d - c < 0.01) return; if (c < 1) put([a, c, 0], [b, c, 0], [b, Math.min(d, 1), 0], [a, Math.min(d, 1), 0], low, a, c); if (d > 1) put([a, Math.max(c, 1), 0], [b, Math.max(c, 1), 0], [b, d, 0], [a, d, 0], wall, a, Math.max(c, 1)); }; if (!o) seg(-len, len, 0, h); else { seg(-len, o[1], 0, h); seg(o[2], len, 0, h); } }); };
    for (const id of ['w', 'e', 'n', 's'] as const) side(id); };
  room(p1, T.crown, [['e', A.z0 - T.pads[0]![1], A.z1 - T.pads[0]![1]], ['s', -1, 1]]); // the vault below is as wide as the landing: its mouth is closed by a gable
  room([p2[0], p2[1], p2[2], p2[3], p2[4]], T.crown, [['n', -1.1, 1.1], ['s', -1.1, 1.1]]);
  const gable = (z: number, y: number, ry: number): void => { const g = new THREE.Shape([[-T.half, T.spring], [T.half, T.spring], [T.half, T.crown + 0.02], [-T.half, T.crown + 0.02]].map(([a, b]) => new THREE.Vector2(a!, b!))); g.holes.push(new THREE.Path(arch(0, T.spring).slice(1, -1).map(([a, b]) => new THREE.Vector2(a, b)))); k.at(CX, y, z, ry, () => k.add(new THREE.ShapeGeometry(g), wall)); };
  gable(T.flights[0]![0] - 0.001, y1, 0); gable(T.flights[1]![0] - 0.001, p2[4], 0); gable(T.flights[0]![1] + 0.001, p2[4], Math.PI);
  // vaulted flights and the passage: ribs, a painted dado, one handrail each side
  const runs: ReadonlyArray<readonly [number, number, number, number]> = [[T.flights[0]![0], T.flights[0]![1], y1, p2[4]], [T.flights[1]![0], T.flights[1]![1], p2[4], W.topY], [T.end, CZ + W.wall + 0.6, W.topY, W.topY]];
  runs.forEach(([za, zb, ya, yb], n) => { const fr = (z: number, y: number) => ({ o: v3(CX, y, z), a: v3(1, 0, 0), b: v3(0, 1, 0) }), slope = (yb - ya) / (zb - za), len = za - zb; k.bag.add(sweep(arch(0, 1.0), [fr(za, ya), fr(zb, yb)], { smooth: 40 }), wall, undefined, 'keep');
    for (const s of [-1, 1]) { const x = CX + s * T.half; patch(k, s < 0 ? [[x, ya - 0.25, za], [x, yb - 0.25, zb], [x, yb + 1.0, zb], [x, ya + 1.0, za]] : [[x, yb - 0.25, zb], [x, ya - 0.25, za], [x, ya + 1.0, za], [x, yb + 1.0, zb]], [[0, 0], [len, 0], [len, 1.2], [0, 1.2]], low); k.rod([x - s * 0.1, ya + 0.94, za - (n === 2 ? 0 : 0.1)], [x - s * 0.1, yb + 0.94, zb + 0.35], 0.021, rail, 8); for (let q = 0.5; q < len; q += 1.5) k.rod([x, ya + 0.9 + slope * -q, za - q], [x - s * 0.1, ya + 0.92 + slope * -q, za - q], 0.008, FIN.metal, 6); if (HOME_STYLE) k.rod([x - s * 0.012, ya + 1.0, za], [x - s * 0.012, yb + 1.0, zb], 0.018, G.oakS, 4); }
    const ribs = Math.max(2, Math.round(len / 1.9)); for (let i = 0; i <= ribs; i++) { const z = za + ((zb - za) * i) / ribs, y = ya + ((yb - ya) * i) / ribs, w = 0.07, zz = Math.min(za - w, Math.max(zb + w, z)); k.bag.add(sweep(arch(0.055, 0), [fr(zz + w, y + slope * w), fr(zz - w, y - slope * w)], { smooth: 40 }), HOME_STYLE ? G.oakS : tint(S.concrete, 1.15), undefined, 'keep'); for (const e of [-1, 1]) { const a = arch(0.055, 0), b = arch(-0.005, 0), pos: number[] = []; for (let q = 0; q + 1 < a.length; q++) for (const [t, h] of [a[q]!, a[q + 1]!, b[q + 1]!, a[q]!, b[q + 1]!, b[q]!]) pos.push(CX + t, y + slope * e * w + h, zz + e * w); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); k.bag.add(g, HOME_STYLE ? G.oakS : tint(S.concrete, 1.0)); } }
    if (n < 2) k.at(CX, ya, za, Math.PI / 2, () => steps(k, T.flights[n]![2], W.riser, W.going, T.half + 0.02, tread)); else { put([CX - T.half, yb + 0.001, za], [CX + T.half, yb + 0.001, za], [CX + T.half, yb + 0.001, zb], [CX - T.half, yb + 0.001, zb], HOME_STYLE ? G.floorV : S.screed, 0, 0); } });
  // signs and lamps: one at each turn, one half way down, none in the last stretch
  k.at(CX - 1, y1, T.pads[0]![1], Math.PI / 2, () => { k.print(1.5, 0.4, 260, HOME_STYLE ? signboard('The Tower', 'FORTY ONE MORE STEPS') : (g, w, h) => { text(g, 'DORM TOWER', w / 2, h * 0.36, h * 0.42, '#d9ceb0', { max: w * 0.95 }); text(g, '41 STEPS   MIND YOUR HEAD', w / 2, h * 0.78, h * 0.2, '#d9ceb0', { weight: 500, max: w * 0.9 }); wear(g, w, h, 0.9); }, 0, 1.62, 0.012, 0, 0, 0, undefined, { r: 0.8 }); });
  const lamp = (x: number, y: number, z: number, ry: number, p: number): void => k.at(x, y, z, ry, () => { if (HOME_STYLE) sconce(k as Lodge, 0, 0, p, 6); else k.cage(0, 0, 0, p, { reach: 6 }); });
  lamp(33.4, F - 0.62, A.z1, Math.PI, 5); lamp(CX, y1 + 1.98, T.pads[0]![1] + 1, Math.PI, 7); lamp(CX - T.half, p2[4] + 1.86, p2[1], Math.PI / 2, 9); { const f = T.flights[0]!, z = (f[0] + f[1]) / 2; lamp(CX + T.half, (y1 + p2[4]) / 2 + 1.86, z, -Math.PI / 2, 6); }
  if (!HOME_STYLE) k.rod([CX - T.half + 0.06, y1 + 1.7, T.flights[0]![0]], [CX - T.half + 0.06, p2[4] + 1.7, T.flights[0]![1]], 0.02, S.glossGreen, 8);
  // light that finds its way up from the shaft
  k.lamps.push({ a: [CX, W.topY + 1.7, CZ + W.wall - 0.5], color: HOME_STYLE ? [1, 0.84, 0.6] : [1, 0.78, 0.5], power: 5, reach: 7 }); // the arch lines the last 0.6 m itself (modules.ts)
}

// ---- the tower's own stairs ----------------------------------------------------------------------------------------------------------------
/** Dog-leg stairs from the top ring to the garden, in the rock behind the stair bay. World frame; lit by tower/light.ts, mode 1. */
export function stairs(k: Kit): void {
  const Z = STAIRS, [dx, dz] = bayDir(W.stairBay), hs = Z.half, tread: Surf = HOME_STYLE ? { ...S.tread, c: [0.3, 0.24, 0.17] } : { ...S.screed, r: 0.75 }, rise = W.floorH / 2 / Z.steps, going = (Z.turn - Z.landing) / Z.steps, bottom = 0, topH = W.floors * W.floorH + 2.98;
  k.at(CX + dx * W.wall, W.gardenY, CZ + dz * W.wall, bayTurn(W.stairBay), () => {
    const face = (a: readonly [number, number], b: readonly [number, number]): void => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); patch(k, [[a[0], bottom, a[1]], [b[0], bottom, b[1]], [b[0], topH, b[1]], [a[0], topH, a[1]]], [[0, 0], [l, 0], [l, topH], [0, topH]], FIN.wall); };
    face([-hs, -Z.wall], [-hs, -Z.back]); face([-hs, -Z.back], [hs, -Z.back]); face([hs, -Z.back], [hs, -Z.wall]);
    for (let s = 0; s <= W.floors; s++) { // the wall with the doors, from inside
      const y = s * W.floorH, y2 = s === W.floors ? topH : y + W.floorH, q = 0.72; for (const [a, b, c, d] of [[-hs, -q, y, y2], [q, hs, y, y2], [-q, q, y + 2.3, y2]] as const) patch(k, [[b, c, -Z.wall], [a, c, -Z.wall], [a, d, -Z.wall], [b, d, -Z.wall]], [[a, c], [b, c], [b, d], [a, d]], FIN.wall);
      k.add(bar(-hs, y - 0.2, -Z.landing, hs, y, -Z.wall), HOME_STYLE ? G.oak : S.screed); patch(k, [[-hs, y + 0.002, -Z.wall], [hs, y + 0.002, -Z.wall], [hs, y + 0.002, -Z.landing], [-hs, y + 0.002, -Z.landing]], [[0, 0], [2.7, 0], [2.7, 1.4], [0, 1.4]], HOME_STYLE ? G.floor : S.screed);
      k.print(0.62, 0.62, 200, (g, w, h) => { text(g, s ? String(s) : 'G', w / 2, h * 0.52, h * 0.92, HOME_STYLE ? '#31492f' : '#d9ceb0', { spacing: 0 }); if (!HOME_STYLE) wear(g, w, h, 0.8); }, -1.02, y + 1.5, -Z.wall - 0.006, Math.PI);
      k.at(0, y + 2.62, -Z.wall - 0.02, Math.PI, () => { k.add(new THREE.SphereGeometry(0.1, 12, 8), GLOW, 0, 0, 0.1); k.turn([[0.12, 0], [0.12, 0.03], [0, 0.035]], FIN.metal, 0, 0, 0, 12, Math.PI / 2); });
      if (!s) continue; const m = y - W.floorH / 2;
      k.at(-(hs + Z.gap) / 2, y, -Z.landing, Math.PI / 2, () => steps(k, Z.steps, rise, going, (hs - Z.gap) / 2, tread)); k.at((hs + Z.gap) / 2, m, -Z.turn, -Math.PI / 2, () => steps(k, Z.steps, rise, going, (hs - Z.gap) / 2, tread));
      k.add(bar(-hs, m - 0.2, -Z.back, hs, m, -Z.turn), HOME_STYLE ? G.oak : S.screed); k.at(0, m + 2.1, -Z.back + 0.02, 0, () => { k.add(new THREE.SphereGeometry(0.1, 12, 8), GLOW, 0, 0, 0.1); k.turn([[0.12, 0], [0.12, 0.03], [0, 0.035]], FIN.metal, 0, 0, 0, 12, Math.PI / 2); });
      // the spine between the flights, and its handrails
      k.at(0, 0, 0, Math.PI / 2, () => { for (const [y0, ya, yb] of [[-0.4, y, m], [-0.4, y - W.floorH, m]] as const) k.add(plate([[Z.landing, ya + y0], [Z.turn, yb + y0], [Z.turn, yb + 0.92], [Z.landing, ya + 0.92]], 2 * Z.gap, 0).translate(0, 0, -Z.gap), HOME_STYLE ? { ...G.green, r: 0.5 } : FIN.wall); });
      for (const [ya, yb] of [[y, m], [y - W.floorH, m]] as const) k.rod([0, ya + 0.96, -Z.landing + 0.04], [0, yb + 0.96, -Z.turn - 0.04], 0.045, FIN.rail, 8);
    }
    k.add(bar(-Z.gap, W.floors * W.floorH, -Z.landing - 0.06, hs, W.floors * W.floorH + 1.02, -Z.landing + 0.02), FIN.wall); // nothing goes up from the top landing
    patch(k, [[-hs, topH, -Z.back], [hs, topH, -Z.back], [hs, topH, -Z.wall], [-hs, topH, -Z.wall]], [[0, 0], [2, 0], [2, 5], [0, 5]], FIN.ceil); k.add(bar(-hs, 0, -Z.landing - 0.05, -Z.gap, 1.1, -Z.landing + 0.02), FIN.wall);
  });
}
