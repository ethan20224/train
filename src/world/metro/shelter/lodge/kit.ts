import * as THREE from 'three';
import { PAT, S, T, block, rod, tint, turn, type Surf } from '../bag';
import { DOORS, ROOMS, type RoomId } from '../plan';
import { quad, text } from '../print';
import { GILT, Kit, type Draw, type Own, type P3 } from '../rooms/kit';
import { drape } from '../rooms/props';
import { onWall, sideOf, type Hole, type Openings, type Side } from '../rooms/shell';
import { F } from '../rooms/kit';
import { DISTRICT, DRESS, G, LAMP, atHome, wearing, type Dress, type WindowAt } from './finish';
import { MORE } from './patterns';

/** What is overhead in a room (roof.ts). */
export interface Roof { /** underside at (x, z), world height */ readonly at: (x: number, z: number) => number; readonly build: (k: Kit) => void; /** height over the floor it springs at, and the axis whose end walls carry the moulding across */ readonly spring?: number; readonly across?: 'x' | 'z' }
/** The curved parts of a room. roof.ts hands them in when it is loaded: it is built on citadel/kit.ts, which is itself built on this file. */
export interface Curves { roof(id: RoomId): Roof | undefined; corners(k: Lodge, id: RoomId, d: Dress, holes: (s: Side) => readonly Hole[]): void; /** `off`: what the wall's own surface is shifted by along u */ door(k: Lodge, h: Hole, trim: Surf, wall: Surf, off: number): void }
let curves: Curves | null = null;
export const curveWith = (c: Curves): void => { curves = c; };
/** How far a light-box window is set into the wall (rooms keep 0.6 m of rock between them). */
const DEEP = 0.24;
const SIDES = ['n', 's', 'w', 'e'] as const, OUT: Readonly<Record<Side, 1 | -1>> = { n: 1, s: -1, w: -1, e: 1 };

/** Builds a room of the Restored refuge: the shared builder's parts in warm finishes, and what a home has on top. */
export class Lodge extends Kit {
  /** What is overhead in the room being built, and the height (world) the shared builders think its lid has: cords and rods reach up from there. */
  roof: Roof | null = null; private lid = 0;
  /** Leaves out a printed thing of the shared builder that something else has taken the place of. */
  omit?: (w: number, h: number) => boolean;
  /** Likewise whatever it stands at a place on the floor (x, z). */
  skip?: (x: number, z: number) => boolean;
  override at(x: number, y: number, z: number, ry: number, fn: () => void): void { if (!this.skip?.(x, z)) super.at(x, y, z, ry, fn); }
  constructor(name: string, sheetSize: number, seed: number) {
    super(name, sheetSize, seed);
    this.bag.finish = name in DISTRICT ? wearing(DISTRICT[name as RoomId]) : atHome;
    this.dressing = (id, given, extra) => {
      const d = DRESS[id]; if (!d) return [given, extra];
      const { beams: _b, vault: _v, ...o } = given, roof = curves?.roof(id); if (roof) { this.roof = roof; this.lid = F + ROOMS[id].h; roof.build(this); }
      const holes: Partial<Record<Side, Hole[]>> = {}; for (const s of SIDES) holes[s] = [...(extra[s] ?? [])];
      for (const w of d.windows ?? []) holes[w.side]!.push({ u: OUT[w.side] * w.at, w: w.w, h: w.sill + w.h, sill: w.sill, kind: 'none', depth: 0 });
      return [{ ...o, ...d, open: true }, holes as Openings];
    };
  }
  with(...own: Own[]): this { this.own = new Set(own); return this; }
  /** Local height of what is overhead at (x, z) of the current frame; `top` where there is only a flat lid. */
  over(x: number, z: number, top: number): number { if (!this.roof) return top; const w = this.world(x, top, z); return top + this.roof.at(w[0], w[2]) - w[1]; }
  /** Uprights that end at the lid go on to the vault. */
  private reach(a: P3, b: P3): readonly [P3, P3] {
    if (!this.roof || Math.abs(a[0] - b[0]) > 0.03 || Math.abs(a[2] - b[2]) > 0.03) return [a, b]; const up = a[1] > b[1], hi = up ? a : b, y = this.world(...hi)[1]; if (y < this.lid - 0.06 || y > this.lid + 0.12) return [a, b];
    const q: P3 = [hi[0], this.over(hi[0], hi[2], hi[1]) + 0.02, hi[2]]; return up ? [q, b] : [a, q];
  }
  override rod(a: P3, b: P3, r: number, s: Surf, seg?: number): void { const [p, q] = this.reach(a, b); super.rod(p, q, r, s, seg); }
  override pipe(pts: readonly P3[], r: number, s: Surf, bent?: number, seg?: number): void { if (pts.length < 2) return super.pipe(pts, r, s, bent, seg); const [p, q] = this.reach(pts[0]!, pts[1]!); super.pipe([p, q, ...pts.slice(2)], r, s, bent, seg); }
  override print(...a: Parameters<Kit['print']>): void { if (!this.omit?.(a[0], a[1])) super.print(...a); }
  /** No tubes at home: where the shared builder has a batten there is a brass bar with opal globes along it, and the same light from it. */
  override batten(x: number, y: number, z: number, len: number, top: number, power: number, o: { ry?: number; color?: P3; reach?: number; cut?: number } = {}): void {
    if (!this.roof) return super.batten(x, y, z, len, top, power, o); // the garrison keeps its own
    this.at(x, y, z, o.ry ?? 0, () => {
      const n = Math.max(2, Math.round(len / 0.75)), h = 0.3; this.rod([-len / 2, h, 0], [len / 2, h, 0], 0.013, G.brass, 8); for (const q of [-1, 1]) this.add(new THREE.SphereGeometry(0.022, 10, 8), G.brass, (q * len) / 2, h, 0);
      for (let i = 0; i < n; i++) { const a = -len / 2 + (len * (i + 0.5)) / n; this.rod([a, h, 0], [a, 0.15, 0], 0.008, G.brass, 6); this.turn([[0.03, 0.17], [0.055, 0.15], [0.06, 0.125], [0.05, 0.115]], G.brass, a, 0, 0, 16); this.turn([[0.05, 0.12], [0.1, 0.095], [0.122, 0.05], [0.125, 0.01], [0.105, -0.045], [0.06, -0.08], [0, -0.09]], { c: [1, 0.79, 0.54], r: 0.3, m: 0, e: 2.3, p: PAT.lit }, a, 0, 0, 22); }
      for (const q of [-0.32, 0.32]) this.rod([q * len, h, 0], [q * len, this.over(q * len, 0, top - y), 0], 0.006, G.brass, 6); if (power > 0) this.lamps.push({ a: this.world(-len / 2 + 0.1, -0.12, 0), b: this.world(len / 2 - 0.1, -0.12, 0), color: LAMP, power, reach: o.reach ?? 7 });
    });
  }

  /** Lamps burn at 2700 K here, under the same enamel or a brass rim. */
  override dish(x: number, y: number, z: number, top: number, power: number, o: { r?: number; reach?: number; color?: P3; cut?: number; paint?: Surf } = {}): void {
    super.dish(x, y, z, this.over(x, z, top), power, { ...o, color: LAMP, cut: Math.min(o.cut ?? 0.3, 0.16) }); const r = o.r ?? 0.2;
    this.add(new THREE.TorusGeometry(r, 0.006, 6, 30).rotateX(Math.PI / 2), G.brass, x, y, z);
  }
  override cage(x: number, y: number, z: number, power: number, o: { reach?: number; color?: P3; ry?: number } = {}): void { this.at(x, y, z, o.ry ?? 0, () => sconce(this, 0, 0, power, o.reach ?? 5)); }
  /** Signwriter's letters, not stencils. */
  override stencil(s: string, w: number, h: number, x: number, y: number, z: number, ry = 0): void {
    this.print(w, h, 260, (g, W, H) => { g.font = `italic 600 ${H * 0.66}px "Hoefler Text", "Baskerville", Georgia, serif`; g.fillStyle = '#31492f'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.charAt(0) + s.slice(1).toLowerCase(), W / 2, H * 0.52, W * 0.96); }, x, y, z, ry, 0, 0, undefined, { r: 0.85 });
  }

  /** Soft round pool of light on a wall or table: a card in the room's printed sheet, no lamp. Facing +z. */
  glow(w: number, h: number, x: number, y: number, z: number, k = 1, c: P3 = LAMP, rx = 0, ry = 0): void {
    let a = this.areas.get('glow');
    if (!a) { a = this.sheet.area(64, 64, (g) => { for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const d = Math.min(1, Math.hypot(i - 31.5, j - 31.5) / 31); g.fillStyle = `rgba(255,255,255,${(0.62 * (1 - d) ** 2.2).toFixed(3)})`; g.fillRect(i, j, 1, 1); } }, true); this.areas.set('glow', a); }
    this.sheet.bag.add(quad(w, h, a), { c: [c[0] * 0.12, c[1] * 0.12, c[2] * 0.12], r: 1, m: 0, e: 8 * k }, this.m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1))), 'keep');
  }
  /** Run `fn` in the current frame turned by `r`. */
  tilt(r: THREE.Matrix4, fn: () => void): void { const keep = this.m; this.m = keep.clone().multiply(r); fn(); this.m = keep; }
  /** A quad whose uv runs 0..1 (plus `seed` in u): the war room's live figures. */
  live(kind: number, w: number, h: number, x: number, y: number, z: number, c: P3, seed = 0, rx = 0): void { this.add(quad(w, h, [seed + 0.0005, 0, seed + 0.9995, 1]), { c, r: 0.12, m: 0, p: kind }, x, y, z, 0, rx, 0, 'keep'); }
  /** Printed sheet that gives its own light. */
  screen(w: number, h: number, ppm: number, draw: Draw, x: number, y: number, z: number, rx = 0, gain = 1): void { this.print(w, h, ppm, draw, x, y, z, 0, rx, 0, undefined, { p: MORE.screen, r: 0.1, c: [gain, gain, gain] }); }
}

// ---- light -------------------------------------------------------------------------------------------------------------------------
/** Brass wall lamp with a pleated linen shade on the plane z = 0. power 0: only its glow. */
export function sconce(k: Lodge, x: number, y: number, power = 0, reach = 4): void {
  k.at(x, y, 0, 0, () => {
    k.turn([[0, 0], [0.05, 0], [0.055, 0.008], [0.03, 0.016], [0, 0.02]], G.brass, 0, -0.1, 0, 18, Math.PI / 2); k.pipe([[0, -0.1, 0.01], [0, -0.13, 0.08], [0, -0.1, 0.13], [0, -0.02, 0.13]], 0.007, G.brass, 0.04);
    k.add(turn([[0.088, -0.08], [0.056, 0.08]], 28), { c: [1, 0.74, 0.44], r: 0.8, m: 0, e: 2.3, p: PAT.lit }, 0, 0.05, 0.13); k.turn([[0.0545, 0.128], [0.086, -0.028]], { c: [1, 0.8, 0.52], r: 0.9, m: 0, e: 1.2 }, 0, 0, 0.13, 28); k.add(new THREE.SphereGeometry(0.024, 14, 10), { c: [1, 0.72, 0.42], r: 0.4, m: 0, e: 9 }, 0, 0.03, 0.13); for (const q of [-1, 1]) k.rod([0, 0.128, 0.13], [q * 0.055, 0.128, 0.13], 0.0018, G.brass, 5); for (const [r, v] of [[0.0885, -0.03], [0.0565, 0.13]] as const) k.add(new THREE.TorusGeometry(r, 0.003, 5, 20).rotateX(Math.PI / 2), G.brass, 0, v, 0.13);
    k.glow(1.5, 1.9, 0, 0.1, 0.014, 0.62); if (power > 0) k.lamp(0, 0.05, 0.26, power, { reach, color: LAMP });
  });
}
/** Lantern on an iron scroll, hung out over the street from the plane z = 0. */
export function streetLamp(k: Lodge, x: number, y: number, power = 0, reach = 6): void {
  k.at(x, y, 0, 0, () => {
    k.box(-0.03, -0.34, 0, 0.03, 0.12, 0.016, G.iron); k.rod([0, 0.06, 0.01], [0, 0.06, 0.42], 0.011, G.iron, 8); k.pipe([[0, -0.28, 0.012], [0, -0.2, 0.16], [0, -0.02, 0.2], [0, 0.05, 0.34]], 0.008, G.iron, 0.12); k.add(new THREE.TorusGeometry(0.045, 0.006, 5, 16, Math.PI * 1.6).rotateY(Math.PI / 2), G.iron, 0, -0.02, 0.09);
    k.at(0, 0.03, 0.4, 0, () => lanternHead(k)); k.glow(1.7, 2.1, 0, -0.12, 0.012, 0.55); if (power > 0) k.lamp(0, -0.18, 0.4, power, { reach, color: LAMP });
  });
}
/** Four-sided glass lantern hanging from the origin. */
export function lanternHead(k: Lodge, s = 1): void {
  k.many(`lanternHead${s}`, (b) => {
    // cast roof in two tiers over a vent, four panes in a bevelled frame, a drop finial; the panes glow round the bulb
    const f = (g: THREE.BufferGeometry, c: Surf, y = 0): void => { b.add(g.scale(s, s, s), c, T(0, y * s, 0)); }, four = (pts: ReadonlyArray<readonly [number, number]>): THREE.BufferGeometry => { const g = turn(pts, 4).rotateY(Math.PI / 4).toNonIndexed(); g.computeVertexNormals(); return g; };
    f(new THREE.TorusGeometry(0.014, 0.0035, 4, 10), G.iron, 0.004); f(turn([[0, -0.012], [0.011, -0.014], [0.016, -0.024], [0.009, -0.036], [0.022, -0.044], [0.026, -0.05]], 8), G.iron);
    f(four([[0.034, -0.05], [0.036, -0.056], [0.034, -0.066]]), G.iron); f(four([[0.03, -0.064], [0.06, -0.078], [0.128, -0.112], [0.135, -0.118], [0.133, -0.125], [0.1, -0.125]]), G.iron); f(four([[0.112, -0.124], [0.112, -0.136], [0.1, -0.138]]), G.iron);
    f(four([[0.064, -0.098], [0.0975, 0.1]]), { c: [1, 0.74, 0.42], r: 0.16, m: 0, e: 2.5, p: PAT.lit }, -0.236); f(four([[0.056, -0.33], [0.076, -0.332], [0.079, -0.338], [0.076, -0.346], [0.05, -0.352], [0.02, -0.366]]), G.iron); f(turn([[0, -0.396], [0.008, -0.391], [0.0105, -0.382], [0.006, -0.373], [0.014, -0.364]], 8), G.iron);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + Math.PI / 4, c = Math.cos(a), n = Math.sin(a), g = (t: number): number => 0.103 - 0.037 * t; f(rod([g(0) * n, -0.136, g(0) * c], [g(1) * n, -0.334, g(1) * c], 0.0068, 8), G.iron); const a2 = a + Math.PI / 2; for (const t of [0.34]) f(rod([g(t) * n, -0.136 - 0.198 * t, g(t) * c], [g(t) * Math.sin(a2), -0.136 - 0.198 * t, g(t) * Math.cos(a2)], 0.0032, 6), G.iron); }
  }, 0, 0, 0);
}
/** Linen drum or woven dome hung over a table; the shade itself is lit through. (x, y, z) is the rim, world height. */
export function pendant(k: Lodge, x: number, y: number, z: number, top: number, power: number, o: { r?: number; reach?: number; kind?: 'drum' | 'dome' | 'brass'; to?: P3; cut?: number } = {}): void {
  const r = o.r ?? 0.24, shade = o.kind ?? 'drum';
  const one = (px: number, pz: number): void => {
    const lid = k.over(px, pz, top); k.rod([px, y + r * 0.7, pz], [px, lid, pz], 0.005, S.rubber, 5); k.turn([[0.05, 0], [0.05, -0.018], [0.012, -0.05]], G.brass, px, lid, pz, 14);
    if (shade === 'brass') { k.turn([[0.03, r * 0.85], [0.06, r * 0.76], [r * 0.72, r * 0.48], [r * 0.96, r * 0.12], [r, 0]], G.brass, px, y, pz, 28); k.turn([[r * 0.98, 0.002], [r * 0.9, r * 0.12], [r * 0.66, r * 0.44], [0.05, r * 0.7]], { c: [0.95, 0.74, 0.48], r: 0.6, m: 0, e: 0.8 }, px, y, pz, 28); }
    else if (shade === 'dome') { k.turn([[0.04, r * 0.95], [r * 0.5, r * 0.84], [r * 0.86, r * 0.5], [r, 0]], { c: [0.72, 0.42, 0.17], r: 0.8, m: 0, p: MORE.knit, e: 0.32 }, px, y, pz, 26); for (let i = 0; i < 5; i++) { const a = [0.1, 0.32, 0.54, 0.74, 0.9][i]!, q = r * Math.cos(Math.asin(a)); k.add(new THREE.TorusGeometry(q, 0.005, 4, 26).rotateX(Math.PI / 2), G.oakS, px, y + a * r, pz); } }
    else { k.add(turn([[r, -r * 0.4], [r * 0.86, r * 0.55]], 40), { c: [0.96, 0.7, 0.42], r: 0.85, m: 0, e: 1.25, p: PAT.lit }, px, y + r * 0.4, pz); k.turn([[r * 0.85, r * 0.94], [r * 0.985, 0.004]], { c: [1, 0.78, 0.5], r: 0.9, m: 0, e: 0.85 }, px, y, pz, 40); for (let q = 0; q < 3; q++) k.rod([px, y + r * 0.9, pz], [px + r * 0.86 * Math.cos(q * 2.094), y + r * 0.93, pz + r * 0.86 * Math.sin(q * 2.094)], 0.0025, G.brass, 5); k.turn([[0.016, r * 0.42], [0.018, r * 0.5], [0.014, r * 0.7], [0.006, r * 0.74]], G.brass, px, y, pz, 14); for (const [q, v] of [[r, 0], [r * 0.86, r * 0.95]] as const) k.add(new THREE.TorusGeometry(q, 0.005, 5, 30).rotateX(Math.PI / 2), G.brass, px, y + v, pz); }
    k.add(new THREE.SphereGeometry(0.036, 12, 8), { c: LAMP, r: 0.4, m: 0, e: 8 }, px, y + r * 0.3, pz);
  };
  one(x, z); if (o.to) one(o.to[0], o.to[2]);
  if (power > 0) k.lamps.push({ a: k.world(x, y - 0.02, z), ...(o.to ? { b: k.world(o.to[0], y - 0.02, o.to[2]) } : {}), color: LAMP, power, reach: o.reach ?? 6, cut: o.cut ?? 0.1 });
}
/** Banker's lamp: brass stem, green glass, a pool of light on the desk. */
export function banker(k: Lodge, x: number, y: number, z: number, ry = 0, power = 0): void {
  k.at(x, y, z, ry, () => {
    k.many('banker', (b) => {
      b.add(turn([[0, 0], [0.085, 0], [0.09, 0.01], [0.06, 0.022], [0.022, 0.034], [0.011, 0.05], [0.0095, 0.2], [0.016, 0.21], [0.0095, 0.22], [0.0095, 0.33]], 22), G.brass); for (const q of [-1, 1]) b.add(rod([0, 0.325, 0], [q * 0.12, 0.315, 0.02], 0.006, 6), G.brass);
      const shade = new THREE.CylinderGeometry(0.075, 0.075, 0.27, 20, 1, true, -Math.PI * 0.62, Math.PI * 1.02).rotateZ(Math.PI / 2).scale(1, 0.86, 1.12); b.add(shade, { c: [0.018, 0.2, 0.066], r: 0.1, m: 0, e: 0.75, p: PAT.lit }, new THREE.Matrix4().makeRotationX(0.32).setPosition(0, 0.31, 0.02));
      b.add(rod([-0.09, 0.3, 0.025], [0.09, 0.3, 0.025], 0.015, 8), { c: LAMP, r: 0.5, m: 0, e: 7 }); for (const q of [-1, 1]) b.add(new THREE.SphereGeometry(0.014, 8, 6), G.brass, new THREE.Matrix4().setPosition(q * 0.145, 0.315, 0.02));
      b.add(rod([0.05, 0.29, 0.05], [0.05, 0.2, 0.055], 0.0015, 4), G.brass); b.add(new THREE.SphereGeometry(0.006, 6, 5), G.brass, new THREE.Matrix4().setPosition(0.05, 0.198, 0.055));
    }, 0, 0, 0);
    k.glow(0.95, 0.72, 0, 0.005, 0.12, 0.8, LAMP, -Math.PI / 2); if (power > 0) k.lamp(0, 0.27, 0.07, power, { reach: 2.6, color: LAMP });
  });
}

/** Where each wall's surface starts (rooms/shell.ts). */
const SHIFT: Readonly<Record<Side, number>> = { n: 0.37, s: 11.9, w: 23.3, e: 35.7 };
// ---- openings and trims ------------------------------------------------------------------------------------------------------------
const holesOf = (id: RoomId, side: Side, d: Dress): Hole[] => [
  ...DOORS.filter((q) => (q.a === id || q.b === id) && sideOf(id, q) === side).map((q): Hole => ({ u: OUT[side] * q.at, w: q.w, h: q.h, sill: q.sill, kind: q.kind, depth: (q.p1 - q.p0) / 2 })),
  ...(d.windows ?? []).filter((w) => w.side === side).map((w): Hole => ({ u: OUT[side] * w.at, w: w.w, h: w.sill + w.h, sill: w.sill, kind: 'none', depth: 0 })),
];
/** Skirting, rail, picture rail and door casings, then the windows. `gaps`: stretches of wall [side, from, to] (world) where something else covers it. */
export function dress(k: Lodge, id: RoomId, o: { railGaps?: ReadonlyArray<readonly [Side, number, number]>; casing?: boolean; extra?: Partial<Record<Side, readonly Hole[]>> } = {}): void {
  const d = DRESS[id]!, r = ROOMS[id], t = d.trim, rail = d.dado?.[0];
  for (const side of SIDES) onWall(k, id, side, (sg) => {
    const [u0, u1] = side === 'n' || side === 's' ? [r.x0, r.x1] : [r.z0, r.z1], lo = Math.min(sg * u0, sg * u1), hi = Math.max(sg * u0, sg * u1), holes = [...holesOf(id, side, d), ...(o.extra?.[side] ?? [])];
    /** A board along the wall between heights a and b, broken where an opening (or a gap) is in its way. */
    const board = (a: number, b: number, depth: number, s: Surf, gaps: ReadonlyArray<readonly [number, number]> = []): void => {
      const cuts = [...holes.filter((h) => h.sill < b && h.h > a).map((h) => { const m = h.kind === 'blast' ? 0.12 : 0.1; return [h.u - h.w / 2 - m, h.u + h.w / 2 + m] as const; }), ...gaps].sort((p, q) => p[0] - q[0]); let x = lo;
      for (const [p, q] of [...cuts, [hi, hi] as const]) { if (p - x > 0.03) k.box(x, a, 0, Math.min(p, hi), b, depth, s, 0.005); x = Math.max(x, q); }
    };
    const gaps = (o.railGaps ?? []).filter((q) => q[0] === side).map(([, a, b]) => [Math.min(sg * a, sg * b), Math.max(sg * a, sg * b)] as const);
    board(0, 0.15, 0.02, t); board(0.15, 0.165, 0.012, t);
    if (rail) { board(rail - 0.012, rail + 0.03, 0.036, t, gaps); board(rail - 0.04, rail - 0.012, 0.018, t, gaps); }
    const f = k.roof, ends = f?.across === 'x' ? side === 'w' || side === 'e' : f?.across === 'z' ? side === 'n' || side === 's' : false;
    if (ends) { board(f!.spring! - 0.1, f!.spring! + 0.036, 0.03, t); board(f!.spring! - 0.03, f!.spring! + 0.03, 0.062, t); }
    if (o.casing !== false) for (const h of holes) if (h.kind === 'glass') casing(k, h, t); else if (h.kind === 'open' || h.kind === 'curtain') curves?.door(k, h, t, d.wall ?? G.plaster, SHIFT[side]);
  });
  curves?.corners(k, id, d, (s) => holesOf(id, s, d).concat(o.extra?.[s] ?? []));
  const ws = d.windows ?? []; // one view runs on from window to window along a wall; another wall looks elsewhere
  ws.forEach((w, i) => onWall(k, id, w.side, (sg) => k.at(sg * w.at, 0, 0, 0, () => lightWindow(k, w, 45.9 + (w.side === ws[0]!.side ? sg * (w.at - ws[ws.length > 2 ? 1 : 0]!.at) : 1.9 + i)))));
}
/** Oak lining and architrave round a window onto the next room. */
function casing(k: Lodge, h: Hole, t: Surf): void {
  const a = h.u - h.w / 2, b = h.u + h.w / 2, y0 = h.sill, d = h.depth, w = 0.1;
  for (const [x, s] of [[a, 1], [b, -1]] as const) { k.box(x, y0, -d, x + s * 0.014, h.h, 0.02, t, 0.003); k.box(x - s * w, h.sill > 0 ? y0 - 0.06 : 0, 0, x + s * 0.002, h.h + 0.002, 0.03, t, 0.007); }
  k.box(a, h.h - 0.014, -d, b, h.h, 0.02, t, 0.003); k.box(a - w - 0.02, h.h, 0, b + w + 0.02, h.h + 0.12, 0.036, t, 0.007); k.box(a - w - 0.04, h.h + 0.12, 0, b + w + 0.04, h.h + 0.145, 0.055, t, 0.006);
  if (h.sill === 0) k.box(a, 0, -d, b, 0.007, 0, t, 0.002);
}
/** A window that is a lamp: painted meadow behind glazing bars in an oak box, sill, curtains, daylight that keeps the station's hours. Centred at the origin. */
export function lightWindow(k: Lodge, o: WindowAt, pano: number): void {
  const { w, h, sill } = o, x = w / 2, top = sill + h, t = G.oakS, z = -DEEP;
  k.add(quad(w, h, [pano - x, 0, pano + x, h], 0), { c: [0, 0, 0], r: 0.14, m: 0, p: MORE.view }, 0, sill, z, 0, 0, 0, 'keep');
  for (const s of [-1, 1]) k.box(s * x, sill, z, s * (x - 0.02), top, 0.02, G.cream, 0.003); k.box(-x, top - 0.02, z, x, top, 0.02, G.cream, 0.003);
  // sashes: two or three lights, one bar across
  const n = Math.max(2, Math.round(w / 0.8)), zz = z + 0.05; for (let i = 0; i <= n; i++) { const m = i === 0 || i === n ? 0.05 : 0.036, c = -x + (w * i) / n + (i === 0 ? 0.045 : i === n ? -0.045 : 0); k.box(c - m / 2, sill, zz, c + m / 2, top, zz + 0.045, G.cream, 0.008); }
  for (const [y, m] of [[sill + 0.03, 0.06], [top - 0.04, 0.05]] as const) k.box(-x, y - m / 2, zz, x, y + m / 2, zz + 0.045, G.cream, 0.008); k.box(-x, sill + h * 0.66 - 0.012, zz + 0.006, x, sill + h * 0.66 + 0.012, zz + 0.036, G.cream, 0.005);
  for (const s of [-1, 1]) k.box(s * x, sill - 0.02, 0, s * (x + 0.095), top + 0.095, 0.03, t, 0.007); k.box(-x, top, 0, x, top + 0.095, 0.03, t, 0.007);
  k.add(block(-x - 0.13, sill - 0.035, z, x + 0.13, sill, 0.13, 0.008), t); k.box(-x - 0.09, sill - 0.12, 0, x + 0.09, sill - 0.035, 0.024, t, 0.006);
  // curtains on a brass rod, held back
  const y = top + 0.17, half = x + 0.24; k.rod([-half, y, 0.085], [half, y, 0.085], 0.012, G.brass, 10); for (const s of [-1, 1]) { k.add(new THREE.SphereGeometry(0.026, 12, 8), G.brass, s * half, y, 0.085); k.rod([s * (half - 0.05), y, 0], [s * (half - 0.05), y, 0.085], 0.008, G.brass); }
  const len = o.long ? y - 0.04 : y - sill + 0.2, cw = Math.min(0.5, 0.2 + w * 0.09);
  for (const s of [-1, 1]) k.at(s > 0 ? half - 0.04 - cw : -half + 0.04, y - 0.012, 0.085, 0, () => { drape(k, cw, len, 5, 0.034, o.cloth, { seed: pano + s, ...(o.hem ? { hem: o.hem } : {}) }); k.box(-0.012, -len * 0.62 - 0.022, -0.045, cw + 0.012, -len * 0.62 + 0.012, 0.046, tint(o.cloth, 0.55), 0.012); });
  { const q = drapeValance(half * 2 - 0.06, 0.2); k.add(q, o.cloth, -half + 0.03, y + 0.012, 0.125, 0, 0, 0, 'keep'); }
  const p = o.power ?? 1; k.lamps.push({ a: k.world(-x * 0.6, sill + h * 0.5, 0.8), b: k.world(x * 0.6, sill + h * 0.5, 0.8), color: [0.8, 0.92, 1], power: 5.6 * p, reach: 5, sky: true });
}
/** Gathered strip of cloth over a curtain rod. */
function drapeValance(w: number, h: number): THREE.BufferGeometry {
  const n = Math.round(w / 0.035), pos: number[] = [], uv: number[] = [], id: number[] = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i <= n; i++) { const u = i / n, v = j / 2, a = u * w * 52; pos.push(u * w, -v * h + (j === 2 ? 0.016 * Math.abs(Math.sin(u * w * 13)) : 0), (0.008 + 0.018 * v) * Math.sin(a)); uv.push(u * w * 1.3, v * h); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; id.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); return g;
}

/** Painted board: ground, a fine line, letters. */
export const signboard = (s: string, sub = '', o: { bg?: string; fg?: string; serif?: boolean } = {}): Draw => { const draw: Draw = (g, w, h) => {
  const bg = o.bg ?? '#23392b', fg = o.fg ?? '#ecd9a6'; g.fillStyle = bg; g.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${i % 2 ? '255,240,200' : '0,0,0'},0.03)`; g.fillRect(0, h * ((i * 0.377) % 1), w, h * 0.05); }
  g.strokeStyle = fg; g.lineWidth = Math.max(1.5, h * 0.018); g.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h * 0.84);
  if (o.serif === false) { text(g, s, w / 2, h * (sub ? 0.42 : 0.52), h * (sub ? 0.4 : 0.5), fg, { spacing: 0.12, max: w * 0.84 }); }
  else { let px = h * (sub ? 0.5 : 0.62); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${px}px "Baskerville", "Hoefler Text", Georgia, serif`; const m = g.measureText(s).width; if (m > w * 0.84) { px *= (w * 0.84) / m; g.font = `700 ${px}px "Baskerville", "Hoefler Text", Georgia, serif`; } g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText(s, w / 2 + h * 0.02, h * (sub ? 0.43 : 0.53) + h * 0.022); g.fillStyle = fg; g.fillText(s, w / 2, h * (sub ? 0.43 : 0.53)); }
  if (sub) text(g, sub, w / 2, h * 0.78, h * 0.15, fg, { spacing: 0.14, weight: 500, max: w * 0.82 });
}; GILT.add(draw); return draw; };
