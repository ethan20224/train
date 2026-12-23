import * as THREE from 'three';
import { PAT, S, block, pipe, plate, rect, rod, tint } from '../bag';
import { SHELTER } from '../../../../layoutMetro';
import { COTS, DOORS, FURN, ROOMS, type Foot, type RoomId } from '../plan';
import { drawEmblem, text, wear } from '../print';
import { CREAM, F, INK, RUG_BLUE, RUG_RED, crayon, poster, sheetOfPaper, type Draw, type Kit } from './kit';
import { basket, bench, boots, books, bucket, can, coat, crate, curtain, dial, folded, jar, lantern, leaf, mug, plant, rack, run, sack, sofa, stool, telephone, tray, wheel, wool } from './props';
import { onWall, shell } from './shell';

const Q = SHELTER.quarters;
/** Frame of a piece standing against a wall (its back at z = 0), or centred. */
export function stand(k: Kit, f: Foot, side: 'n' | 's' | 'w' | 'e' | 'c', fn: (w: number, d: number) => void): void {
  const x = (f.x0 + f.x1) / 2, z = (f.z0 + f.z1) / 2, w = f.x1 - f.x0, d = f.z1 - f.z0;
  if (side === 'c') k.at(x, F, z, 0, () => fn(w, d));
  else if (side === 'n') k.at(x, F, f.z0, 0, () => fn(w, d));
  else if (side === 's') k.at(x, F, f.z1, Math.PI, () => fn(w, d));
  else if (side === 'w') k.at(f.x0, F, z, Math.PI / 2, () => fn(d, w));
  else k.at(f.x1, F, z, -Math.PI / 2, () => fn(d, w));
}
/** Where the room's plan is: drawn from the rooms themselves. */
export function refugePlan(here?: RoomId): Draw {
  const names: Partial<Record<RoomId, string>> = { airlock: 'AIRLOCK', canteen: 'CANTEEN', kitchen: 'KITCHEN', pantry: 'STORES', command: 'COMMAND', radio: 'RADIO', gym: 'GYM', generator: 'GENERATORS', plant: 'AIR', tanks: 'WATER', workshop: 'WORKSHOP', dormA: 'DORMITORY 1', dormB: 'DORMITORY 2', family: 'SCHOOL', quiet: 'QUIET ROOM', infirmary: 'INFIRMARY', wash: 'WASH', laundry: 'LAUNDRY', farm: 'THE GARDEN', spine: 'MAIN STREET' };
  return (g, w, h) => {
    g.fillStyle = '#26352d'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8c9a4'; g.lineWidth = w * 0.004; g.strokeRect(w * 0.015, w * 0.015, w * 0.97, h - w * 0.03);
    text(g, 'THE REFUGE', w * 0.05, h * 0.075, h * 0.06, '#e6d8b2', { align: 'left', spacing: 0.14 }); drawEmblem(g, w * 0.93, h * 0.075, h * 0.045, '#e6d8b2');
    const s = Math.min((w * 0.9) / 44, (h * 0.82) / 62), X = (x: number): number => w * 0.5 + (x - 43) * s, Z = (z: number): number => h * 0.55 + (z - 22) * s;
    const tone: Partial<Record<RoomId, string>> = { command: '#a4502c', radio: '#a4502c', dormA: '#4c6b7d', dormB: '#4c6b7d', family: '#4c6b7d', quiet: '#4c6b7d', farm: '#5d7d43', generator: '#8a7436', plant: '#8a7436', tanks: '#8a7436' };
    for (const d of DOORS) { g.fillStyle = '#d8c9a4'; const a = d.at - d.w / 2, b = d.at + d.w / 2; if (d.kind !== 'glass') { if (d.axis === 'x') g.fillRect(X(d.p0), Z(a), (d.p1 - d.p0) * s, (b - a) * s); else g.fillRect(X(a), Z(d.p0), (b - a) * s, (d.p1 - d.p0) * s); } }
    for (const r of Object.values(ROOMS)) {
      g.fillStyle = r.id === here ? '#e7b443' : tone[r.id] ?? '#6f7a63'; g.fillRect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
      const n = names[r.id]; if (n) text(g, n, X((r.x0 + r.x1) / 2), Z((r.z0 + r.z1) / 2), h * 0.0165, r.id === here ? '#2a1c08' : '#f0e6c8', { max: (r.x1 - r.x0) * s * 0.9, spacing: 0.04 });
    }
    text(g, 'TO THE GARDEN', X(27.4), Z(54), h * 0.016, '#e6d8b2', {}); text(g, 'DEEP WAY, TO THE GALLERY', X(56), Z(46.6 + 7.4), h * 0.016, '#e6d8b2', {});
  };
}
/** Enamel room sign, both a name and an arrow. */
export const enamel = (s: string, sub = '', bg = '#26352d'): Draw => (g, w, h) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = '#e6d8b2'; g.lineWidth = h * 0.03; g.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14);
  text(g, s, w / 2, h * (sub ? 0.42 : 0.53), h * (sub ? 0.38 : 0.46), '#e6d8b2', { spacing: 0.12, max: w * 0.86 }); if (sub) text(g, sub, w / 2, h * 0.75, h * 0.17, '#e6d8b2', { spacing: 0.1, weight: 500, max: w * 0.86 }); wear(g, w, h, 0.05, 5 + s.length);
};
/** Name plate over a doorway: `at` is the world coordinate along the wall. */
export function doorSign(k: Kit, id: RoomId, side: 'n' | 's' | 'w' | 'e', at: number, y: number, s: string, sub = '', w = 1.0): void { onWall(k, id, side, (sg) => k.print(w, sub ? 0.25 : 0.19, 300, enamel(s, sub), sg * at, y, 0.012, 0, 0, 0, undefined, { r: 0.28 })); }
export const HORN = poster('#7e2f1c', '#ead9ae', 'HEAR THE HORN? WALK.', 'THERE IS ROOM FOR EVERYONE', (g, w, h) => { g.fillStyle = '#ead9ae'; g.beginPath(); g.moveTo(w * 0.2, h * 0.52); g.lineTo(w * 0.5, h * 0.44); g.lineTo(w * 0.82, h * 0.14); g.lineTo(w * 0.82, h * 0.94); g.lineTo(w * 0.5, h * 0.66); g.lineTo(w * 0.2, h * 0.6); g.fill(); });
export const WATER = poster('#28465a', '#ead9ae', 'THE SPRING IS SHARED', 'ONE CAN EACH, MORNING AND NIGHT', (g, w, h) => { g.fillStyle = '#ead9ae'; g.beginPath(); g.moveTo(w * 0.5, h * 0.12); g.bezierCurveTo(w * 0.86, h * 0.6, w * 0.72, h * 0.92, w * 0.5, h * 0.92); g.bezierCurveTo(w * 0.28, h * 0.92, w * 0.14, h * 0.6, w * 0.5, h * 0.12); g.fill(); g.fillStyle = '#28465a'; for (const y of [0.62, 0.74]) for (let i = 0; i < 40; i++) g.fillRect(w * (0.34 + i * 0.008), h * (y + 0.02 * Math.sin(i * 0.5)), w * 0.01, h * 0.035); });
export const QUIET = poster('#35472f', '#ead9ae', 'LAMPS LOW AFTER TEN', 'SOMEBODY IS ALWAYS ASLEEP', (g, w, h) => { g.fillStyle = '#ead9ae'; g.beginPath(); g.arc(w * 0.52, h * 0.5, h * 0.34, 0, 7); g.fill(); g.fillStyle = '#35472f'; g.beginPath(); g.arc(w * 0.64, h * 0.42, h * 0.3, 0, 7); g.fill(); });
export const GARDEN = poster('#a5702a', '#2a1c0c', 'A LEAF FOR EVERY PLATE', 'TWO HOURS IN THE GARDEN EACH WEEK', (g, w, h) => { g.strokeStyle = g.fillStyle = '#2a3a1c'; g.lineWidth = w * 0.02; g.beginPath(); g.moveTo(w * 0.5, h); g.lineTo(w * 0.5, h * 0.25); g.stroke(); for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1; g.beginPath(); g.ellipse(w * (0.5 + s * 0.13), h * (0.86 - i * 0.12), w * 0.14, h * 0.05, -s * 0.6, 0, 7); g.fill(); } });
/** Picture or notice with a thin timber frame, on the plane z. */
export function framed(k: Kit, w: number, h: number, ppm: number, draw: Draw, x: number, y: number, z = 0.012): void {
  k.print(w, h, ppm, draw, x, y, z + 0.008, 0, 0, 0, undefined, { r: 0.4 }); const s = S.walnut, t = 0.028;
  k.box(x - w / 2 - t, y - h / 2 - t, z - 0.012, x + w / 2 + t, y - h / 2, z + 0.016, s); k.box(x - w / 2 - t, y + h / 2, z - 0.012, x + w / 2 + t, y + h / 2 + t, z + 0.016, s); for (const q of [-1, 1]) k.box(x + q * (w / 2 + t / 2) - t / 2, y - h / 2, z - 0.012, x + q * (w / 2 + t / 2) + t / 2, y + h / 2, z + 0.016, s);
}
/** Notice board of cork with pinned papers. */
export function pinboard(k: Kit, w: number, h: number, y: number, papers: ReadonlyArray<readonly [Draw, number, number]>, seed = 1): void {
  k.box(-w / 2, y - h / 2, 0, w / 2, y + h / 2, 0.02, { c: [0.3, 0.18, 0.09], r: 0.95, m: 0, p: PAT.cloth }); const t = 0.03; for (const q of [-1, 1]) { k.box(q * (w / 2) - t / 2, y - h / 2 - t / 2, 0, q * (w / 2) + t / 2, y + h / 2 + t / 2, 0.034, S.timberV); k.box(-w / 2, y + q * (h / 2) - t / 2, 0, w / 2, y + q * (h / 2) + t / 2, 0.034, S.timber); }
  let x = -w / 2 + 0.07, yy = y + h / 2 - 0.05, row = 0;
  papers.forEach(([d, pw, ph], i) => { if (x + pw > w / 2 - 0.03) { x = -w / 2 + 0.07; yy -= row + 0.03; row = 0; } const r = 0.05 * Math.sin((i + seed) * 7.7); k.print(pw, ph, 420, d, x + pw / 2, yy - ph / 2, 0.023 + 0.0006 * i, 0, 0, r); k.many('pin', (b) => b.add(new THREE.SphereGeometry(0.0075, 8, 6), { c: [1, 1, 1], r: 0.25, m: 0 }), x + pw / 2, yy - 0.012, 0.031, 0, [[0.6, 0.06, 0.03], [0.6, 0.45, 0.06], [0.06, 0.2, 0.4]][i % 3] as [number, number, number]); x += pw + 0.035; row = Math.max(row, ph); });
}

// ---- airlock and lobby ---------------------------------------------------------------------------------------------------------
export function airlock(k: Kit): void {
  const r = ROOMS.airlock, L = Q.lobby, H = r.h, mid = Q.doorX;
  shell(k, 'airlock', { dado: [1.5, S.glossOchre], beams: 'x', pitch: 2.35 }, { s: [{ u: -(L.xMin + L.xMax) / 2, w: L.xMax - L.xMin, h: 2.5, sill: 0, kind: 'open', depth: 0 }] });
  // the lock in the thickness of the cavern wall, lined with steel, its end framed to the hidden door
  const h = 2.5, z0 = r.z1, z1 = 53.7;
  k.box(L.xMin - 0.03, F - 0.1, z0 - 0.02, L.xMax + 0.03, F + 0.001, 53.79, S.galv, 0.002);
  for (const [a, b] of [[L.xMin - 0.04, L.xMin], [L.xMax, L.xMax + 0.04]] as const) k.box(a, F, z0, b, F + h, z1, S.greyPaint, 0.004);
  k.box(L.xMin - 0.04, F + h, z0, L.xMax + 0.04, F + h + 0.04, z1, S.greyPaint, 0.004);
  k.add(plate(rect(-0.98, -0.4, 0.98, 2.9), 0.09, 0, [rect(-(L.xMax - L.xMin) / 2 + 0.02, 0, (L.xMax - L.xMin) / 2 - 0.02, h - 0.02)]), S.satin, mid, F, z1);
  for (let z = z0 + 0.25; z < z1; z += 0.42) for (const s of [-1, 1]) k.box(mid + s * 0.95 - 0.03, F, z - 0.03, mid + s * 0.95 + 0.03, F + h, z + 0.03, S.orange, 0.01);
  k.at(L.xMin + 0.02, F + 1.95, 52.8, Math.PI / 2, () => k.cage(0, 0, 0, 5, { reach: 4 }));
  k.stencil('WIPE YOUR FEET', 1.3, 0.16, L.xMax - 0.045, F + 1.75, 52.85, -Math.PI / 2, '#e6d8b2', 0.4);

  // wet side: three decontamination stalls over a drain, curtains of rubberised cloth
  stand(k, FURN.airlock.stalls, 'w', (w, d) => {
    const n = 3, p = w / n;
    k.box(-w / 2, 0, 0, w / 2, 0.025, d, { ...S.screed, r: 0.35 }, 0.01); for (let i = 0; i < 24; i++) k.box(-w / 2 + 0.05 + (i * (w - 0.1)) / 24, 0.024, d - 0.28, -w / 2 + 0.05 + (i * (w - 0.1)) / 24 + 0.16, 0.034, d - 0.08, S.galv, 0.002);
    for (let i = 0; i <= n; i++) { k.add(plate([[0, 0], [d - 0.45, 0], [d - 0.45, 1.9], [d - 0.6, 2.05], [0, 2.05]], 0.08, 0.01).rotateY(-Math.PI / 2), S.tile, -w / 2 + i * p + (i === 0 ? 0.08 : i === n ? 0 : 0.04), 0, 0); }
    k.pipe([[-w / 2, 2.35, 0.1], [w / 2, 2.35, 0.1]], 0.026, S.copper);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + p * (i + 0.5);
      k.pipe([[x, 2.35, 0.1], [x, 2.35, 0.75], [x, 2.24, 0.75]], 0.017, S.copper, 0.08); k.turn([[0.018, 0.07], [0.03, 0.05], [0.12, 0.02], [0.125, 0], [0, 0.003]], S.brass, x, 2.14, 0.75, 22);
      k.pipe([[x + 0.3, 2.35, 0.1], [x + 0.3, 1.15, 0.06], [x + 0.3, 0.3, 0.06]], 0.013, S.copper, 0.05); wheel(k, x + 0.3, 1.2, 0.11, 0.055, i % 2 ? S.enamelRed : S.glossBlue); k.rod([x + 0.3, 1.2, 0.05], [x + 0.3, 1.2, 0.11], 0.009, S.brass);
      k.at(x - p / 2 + 0.08, 2.0, d - 0.42, 0, () => curtain(k, p - 0.12, 1.75, [0.34, 1, 0.26][i]!, { c: [0.38, 0.34, 0.2], r: 0.45, m: 0 }, { seed: i + 2, from: i === 2 ? 'r' : 'l' }));
      k.box(x - 0.5, 0.03, 0.35, x + 0.1, 0.05, 1.2, S.pine); for (const q of [-0.4, -0.2, 0]) k.box(x + q - 0.02, 0.012, 0.35, x + q + 0.02, 0.034, 1.2, S.pine); // duckboard
      k.print(0.22, 0.22, 200, (g, W, HH) => text(g, String(i + 1), W / 2, HH / 2, HH * 0.95, '#6b3a12', {}), x - 0.45, 1.7, 0.012);
    }
  });
  // dry side: suits and masks on their pegs, a bench to change on
  stand(k, FURN.airlock.suits, 'e', (w, d) => {
    k.shade(-w / 2, w / 2, 0, 0.55); k.box(-w / 2, 1.86, 0, w / 2, 1.96, 0.03, S.timber);
    for (let i = 0; i < 6; i++) {
      const x = -w / 2 + 0.38 + i * ((w - 0.76) / 5), s = i % 3 === 1 ? { c: [0.5, 0.3, 0.07] as const, r: 0.55, m: 0 } : { c: [0.2, 0.21, 0.12] as const, r: 0.6, m: 0 };
      coat(k, x, 1.84, 0.02, s, 1.05, 0.46); boots(k, x, 0, 0.2, 0, S.rubber, 1.05);
      k.at(x, 2.06, 0.13, 0.12 * Math.sin(i * 4), () => { // respirator on the shelf above
        k.add(new THREE.SphereGeometry(0.085, 14, 10).scale(0.95, 1.15, 0.9), S.rubber, 0, 0.06, 0); for (const q of [-1, 1]) { k.turn([[0.026, 0], [0.03, 0.006], [0.026, 0.014], [0, 0.012]], S.galv, q * 0.036, 0.088, 0.062, 14, Math.PI / 2 - 0.15, 0, q * 0.25); } k.turn([[0.036, 0], [0.04, 0.01], [0.04, 0.055], [0, 0.058]], S.olive, 0, 0.0, 0.065, 16, Math.PI / 2 + 0.35);
      });
      k.print(0.16, 0.05, 300, (g, W, HH) => { g.fillStyle = CREAM; g.fillRect(0, 0, W, HH); text(g, ['ILSE', 'TOMAS', 'WARDEN', 'NURSE R.', 'JOHN B.', 'SPARE'][i]!, W / 2, HH / 2, HH * 0.7, INK, { max: W * 0.9 }); }, x, 1.91, 0.033);
    }
    k.box(-w / 2, 2.0, 0, w / 2, 2.03, 0.26, S.timber);
    k.at(0, 0, d - 0.42, 0, () => bench(k, w - 0.5, 0.34)); folded(k, -1.4, 0.45, d - 0.42, 0.34, 0.26, 3, wool(6)); boots(k, 1.2, 0.45, d - 0.42, 0.4);
  });
  // warden's post by the way through: book, counter and lamp
  stand(k, FURN.airlock.post, 'n', (w, d) => {
    k.shade(-w / 2, w / 2, 0, d); k.box(-w / 2, 0, 0.02, w / 2, 0.94, d - 0.06, S.timberV, 0.01); k.add(block(-w / 2 - 0.02, 0.94, 0, w / 2 + 0.02, 0.98, d, 0.012), S.walnut);
    k.flat(0.52, 0.34, 420, sheetOfPaper('ARRIVALS', ['Lindqvist, family of four|bunks 9-12', 'Mr. Osei and the cat|bunk 14', 'E. Marsh, nurse|infirmary', 'Two from Low Tide|bunks 21, 22', 'Boy, says his name is Fox|with the Marshes'], { hand: true }), 0.25, 0.984, 0.36, 0.06);
    telephone(k, -0.55, 0.98, 0.3, 0.3); mug(k, -0.2, 0.98, 0.45, [0.5, 0.46, 0.38], 1); k.dish(0.45, 1.75, 0.38, H, 7, { reach: 5, r: 0.15 });
    k.box(-0.32, 0.98, 0.12, -0.02, 1.16, 0.3, S.olive); dial(k, -0.17, 1.09, 0.302, 0.052, 'mR/h', 0.04); // dose meter: needle on its stop
    framed(k, 0.5, 0.66, 330, HORN, 0.1 - w / 2 + 0.25, 1.65);
  });
  k.dish(mid, F + 2.42, 47.0, F + H, 13); k.dish(25.9, F + 2.42, 49.4, F + H, 11); k.dish(28.9, F + 2.42, 50.0, F + H, 11);
  onWall(k, 'airlock', 'n', (sg) => { k.stencil('ALL CLEAN THIS SIDE', 2.4, 0.2, sg * mid, 2.62, 0.004); k.stencil('LEAVE WET THINGS HERE', 2.2, 0.17, sg * 24.2, 1.78, 0.004); });
  onWall(k, 'airlock', 's', (sg) => { k.stencil('TO THE GARDEN', 1.9, 0.18, sg * mid, 2.7, 0.004); k.cage(sg * 24.1, 2.15, 0, 5, { reach: 5 }); framed(k, 0.5, 0.66, 330, WATER, sg * 25.6, 1.65); for (const x of [29.2, 29.62]) k.at(sg * x, 0, 0.18, 0, () => bucket(k, 0, 0, 0)); });
  // yellow line, dirty to clean
  k.flat(5.4, 0.12, 60, (g, w, hh) => { g.fillStyle = '#b98a1f'; g.fillRect(0, 0, w, hh); wear(g, w, hh, 1.2); }, 27.1, F + 0.004, 46.2);
  k.at(22.6, F + H - 0.42, 45.5, 0, () => tray(k, r.x1 - r.x0, 0.3, 0.42, 5));
  k.flat(1.5, 0.9, 90, RUG_BLUE, mid, F + 0.006, 45.75, 0);
}

// ---- main street -----------------------------------------------------------------------------------------------------------------
const corridorLamps = (k: Kit, id: RoomId, axis: 'x' | 'z', n: number, y: number, power: number): void => {
  const r = ROOMS[id], c = axis === 'x' ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2, [a, b] = axis === 'x' ? [r.x0, r.x1] : [r.z0, r.z1];
  for (let i = 0; i < n; i++) { const s = a + ((b - a) * (i + 0.5)) / n; k.dish(axis === 'x' ? s : c, F + y, axis === 'x' ? c : s, F + r.h, power * [1, 0.85, 1.05, 0.8, 1, 0.92, 1.05, 0.9][i % 8]!, { reach: 7.5, cut: 0.26 }); }
};
export function spine(k: Kit): void {
  const r = ROOMS.spine, H = r.h, P = FURN.spine;
  const D = SHELTER.deepWay, gap = D.pads[2]![0] - D.pad - r.x1;
  shell(k, 'spine', { dado: [1.25, S.glossGreen], beams: 'z', pitch: 2.62 }, { e: [{ u: D.door.z, w: D.door.w, h: D.door.h, sill: 0, kind: 'blast', depth: gap / 2 }] });
  corridorLamps(k, 'spine', 'x', 7, 2.62, 18);
  k.at(r.x0, F + H - 0.5, 43.75, 0, () => tray(k, r.x1 - r.x0, 0.4, 0.5, 8));
  k.at(r.x0, F, r.z0, 0, () => { run(k, r.x1 - r.x0, H - 0.42, 0.16, 0.06, S.glossCream); run(k, r.x1 - r.x0, H - 0.6, 0.13, 0.035, S.copper); run(k, r.x1 - r.x0, H - 0.72, 0.12, 0.025, S.greyPaint); });
  // names over the doors
  for (const [side, x, n, sub] of [['n', 29.8, 'COMMAND', 'AUTHORISED HANDS'], ['n', 39.9, 'CROSS PASSAGE', 'GENERATORS  WATER  GARDEN'], ['n', 47.0, 'DORMITORY 1', 'BUNKS 1 - 18'], ['n', 59.6, 'SCHOOL', 'KNOCK, THEN COME IN'], ['s', 27.37, 'AIRLOCK', 'TO THE GARDEN'], ['s', 39.2, 'CANTEEN', 'SEVEN  ONE  SIX'], ['s', 58.1, 'STORES', 'ASK OTTO']] as const) doorSign(k, 'spine', side, x, 2.82, n, sub, 1.3);
  doorSign(k, 'spine', 'e', 42.4, 2.62, 'DEEP WAY', 'TO THE GALLERY  128 STEPS', 1.4);
  for (const x of [24.6, 34.2, 43.2, 53.4]) onWall(k, 'spine', x < 30 || x > 50 ? 'n' : 's', (sg) => k.stencil(x < 30 ? 'MAIN STREET' : x < 40 ? 'KEEP LEFT' : x < 50 ? 'NO RUNNING' : 'TO COMMAND', 1.7, 0.2, sg * x, 1.95, 0.004, 0, '#cbbb93'));
  // blast doors standing open against the walls
  onWall(k, 'spine', 's', (sg) => k.at(sg * (27.37 - 0.85 - 0.04), 0, 0.02, 0, () => leaf(k, 1.66, 2.26, true)));
  onWall(k, 'spine', 's', (sg) => k.at(sg * (58.1 + 0.7 + 1.4), 0, 0.02, 0, () => leaf(k, 1.36, 2.16, false)));
  onWall(k, 'spine', 'e', (sg) => { k.at(sg * (42.4 + 0.95 + 0.03), 0, 0.02, 0, () => leaf(k, 0.95, 2.26, true)); });
  // cots for a crowded night fold down here (refuge.ts moves them): their numbers and a shelf
  onWall(k, 'spine', 'n', (sg) => { for (let i = 0; i < COTS.n; i++) for (const y of COTS.tiers) k.print(0.16, 0.1, 330, (g, w, h) => text(g, String(31 + i * 2 + (y > 1 ? 1 : 0)), w / 2, h / 2, h * 0.9, '#d8c9a4', { spacing: 0 }), sg * (COTS.x0 + i * COTS.pitch + 0.8), y + 0.62, 0.005); });
  // west end: a chair to read in, the clock and the plan
  stand(k, P.chair, 'w', () => { sofa(k, 0.92, { ...S.leather, c: [0.16, 0.065, 0.03] }, wool(2)); });
  onWall(k, 'spine', 'w', (sg) => {
    k.at(sg * 42.0, 0, 0, 0, () => { framed(k, 1.15, 1.6, 420, refugePlan('spine'), 0, 1.6); k.at(0, 0, 0, 0, () => k.lamp(0, 2.5, 0.5, 2.4, { reach: 2.6 })); });
    k.at(sg * 43.85, 0, 0, 0, () => { for (const y of [1.2, 1.5]) k.box(-0.42, y, 0, 0.42, y + 0.025, 0.2, S.timber); books(k, -0.4, 0.38, 1.225, 0.18, 3); books(k, -0.4, 0.1, 1.525, 0.18, 17); plant(k, 0.27, 1.525, 0.1, 0.26, 0); });
  });
  k.flat(2.9, 1.7, 110, RUG_RED, 23.4, F + 0.005, 42.55, 0, 'rugA'); k.at(23.0, F, 43.55, 0, () => stool(k, 0, 0, 0.4)); lantern(k, 23.0, F + 0.4, 43.55);
  // north side, by the airlock: notices and a bench
  stand(k, P.bench, 's', (w, d) => {
    k.at(0, 0, d / 2 + 0.02, 0, () => bench(k, w, d - 0.08)); for (let i = 0; i < 6; i++) coat(k, -1.6 + i * 0.42 + (i > 2 ? 1.1 : 0), 1.78, 0.02, wool(i * 3 + 2), 0.8 - 0.25 * ((i * 7) % 3 === 0 ? 1 : 0), 0.38);
    k.box(-w / 2, 1.76, 0, -w / 2 + 1.25, 1.84, 0.025, S.timber); k.box(w / 2 - 1.3, 1.76, 0, w / 2, 1.84, 0.025, S.timber); boots(k, -1.2, 0, 0.3, 0.2); boots(k, -0.7, 0, 0.32, -0.15, S.rubber); boots(k, 0.9, 0, 0.3, 0.1, S.leather, 0.7); boots(k, 1.2, 0, 0.33, -0.3, S.rubber, 0.62);
    folded(k, 0.3, 0.45, 0.24, 0.3, 0.24, 2, wool(1)); basket(k, -0.1, 0.45, 0.24, 0.15, 0.14, wool(0));
  });
  onWall(k, 'spine', 's', (sg) => {
    k.at(sg * 43.3, 0, 0, 0, () => pinboard(k, 1.7, 1.0, 1.75 + 0.35, [[sheetOfPaper('THIS WEEK', ['Mon|choir', 'Tue|lamp oil', 'Wed|barber', 'Thu|film: The Kid', 'Fri|bread day', 'Sat|dance', 'Sun|quiet']), 0.3, 0.42], [crayon(1), 0.36, 0.26], [sheetOfPaper('LOST', ['One grey mitten.', 'Left hand.', 'Ask for Ada, bunk 7'], { hand: true, paper: '#e3d9b8' }), 0.26, 0.2], [sheetOfPaper('ROSTER', ['Stoves|Otto', 'Fans|Ines', 'Garden|school', 'Night|Mr. Osei']), 0.3, 0.36], [crayon(4), 0.3, 0.22]], 2));
    k.at(sg * 52.3, 0, 0, 0, () => { framed(k, 0.55, 0.73, 330, GARDEN, 0.42, 1.75); framed(k, 0.55, 0.73, 330, QUIET, -0.42, 1.75); });
  });
  stand(k, P.stores, 's', (w, d) => { const ys = rack(k, w, d, 1.42, 3, S.greyPaint); for (let i = 0; i < 9; i++) can(k, -w / 2 + 0.24 + i * 0.36, ys[0]!, d / 2, 0, [1, 1, 1]); for (let i = 0; i < 4; i++) crate(k, -w / 2 + 0.45 + i * 0.82, ys[1]!, d / 2, 0.62, 0.3, 0.38); for (let i = 0; i < 6; i++) folded(k, -w / 2 + 0.35 + i * 0.55, ys[2]!, d / 2, 0.44, 0.34, 2 + (i % 2), wool(i + 3)); });
  // hand cart with the morning's bread and laundry
  stand(k, P.cart, 's', (w, d) => {
    k.shade(-w / 2, w / 2 - 0.3, 0.05, d); const y = 0.42; k.box(-0.95, y, 0.12, 0.62, y + 0.045, d - 0.06, S.timber); for (const z of [0.12, d - 0.08]) k.box(-0.95, y + 0.05, z, 0.62, y + 0.26, z + 0.022, S.timber); k.box(-0.97, y + 0.05, 0.12, -0.945, y + 0.26, d - 0.06, S.timberV);
    for (const z of [0.07, d - 0.01]) for (const x of [-0.6, 0.3]) { k.add(new THREE.TorusGeometry(0.2, 0.022, 8, 24), S.rubber, x, 0.222, z); k.turn([[0.19, -0.008], [0.19, 0.008], [0.05, 0.02], [0, 0.02]], S.greyPaint, x, 0.222, z, 18, Math.PI / 2); }
    for (const z of [0.2, d - 0.14]) k.pipe([[0.6, y + 0.02, z], [0.85, y + 0.12, z], [1.0, y + 0.5, z]], 0.014, S.greyPaint, 0.12); k.rod([1.0, y + 0.5, 0.18], [1.0, y + 0.5, d - 0.12], 0.016, S.timber);
    crate(k, -0.55, y + 0.045, d / 2, 0.62, 0.3, 0.5); sack(k, 0.12, y + 0.045, d / 2, 0.3); basket(k, 0.42, y + 0.045, d / 2 - 0.05, 0.17, 0.2, wool(4)); for (let i = 0; i < 7; i++) k.add(new THREE.CapsuleGeometry(0.052, 0.16, 4, 10).rotateZ(Math.PI / 2), { c: [0.42, 0.2, 0.07], r: 0.8, m: 0 }, -0.75 + (i % 4) * 0.13, y + 0.34 + (i > 3 ? 0.07 : 0), d / 2 - 0.1 + 0.18 * (i % 2), 0.3 * Math.sin(i * 5));
  });
  // the long wall the children were allowed to paint
  onWall(k, 'spine', 'n', (sg) => {
    k.at(sg * 53.3, 0, 0, 0, () => { mural(k); });
    for (const x of [44.0, 45.3]) k.at(sg * x, 0, 0, 0, () => { k.box(-0.36, 1.3, 0, 0.36, 1.33, 0.16, S.timber); plant(k, -0.18, 1.33, 0.08, 0.3, x > 45 ? 1 : 0); plant(k, 0.17, 1.33, 0.08, 0.24, 2); });
  });
  stand(k, P.bench2, 'n', (w, d) => k.at(0, 0, d / 2, 0, () => bench(k, w, d - 0.1)));
  stand(k, P.tubs, 'n', (w, d) => { for (const x of [-0.75, 0.1]) { k.turn([[0, 0], [0.2, 0], [0.235, 0.3], [0.245, 0.3], [0.245, 0.33], [0.215, 0.33], [0.2, 0.28]], S.timberV, x, 0, d / 2, 20); for (const y of [0.06, 0.25]) k.add(new THREE.TorusGeometry(0.212 + y * 0.09, 0.006, 5, 22).rotateX(Math.PI / 2), S.oldIron, x, y, d / 2); k.turn([[0.21, 0.28], [0, 0.29]], S.soil, x, 0, d / 2, 14); plant(k, x, 0.16, d / 2, x < 0 ? 1.35 : 1.05, x < 0 ? 0 : 1); k.shade(x - 0.2, x + 0.2, d / 2 - 0.2, d / 2 + 0.2); } void w; });
}
/** The painted wall: the station above, a garden, a train, a sun nobody has seen for weeks. */
export function mural(k: Kit): void {
  k.print(6.4, 1.45, 150, (g, w, h) => {
    const dab = (c: string, x: number, y: number, rx: number, ry: number): void => { g.fillStyle = c; g.globalAlpha = 0.86; g.beginPath(); g.ellipse(x * w, y * h, rx * h, ry * h, 0, 0, 7); g.fill(); g.globalAlpha = 1; };
    g.fillStyle = 'rgba(122,164,178,0.62)'; g.fillRect(0, h * 0.04, w, h * 0.62); g.fillStyle = 'rgba(92,122,58,0.85)'; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 20; i++) g.lineTo((w * i) / 20, h * (0.62 + 0.07 * Math.sin(i * 0.9))); g.lineTo(w, h); g.fill();
    dab('#e0a92c', 0.12, 0.26, 0.17, 0.17); for (let i = 0; i < 12; i++) { g.strokeStyle = '#e0a92c'; g.lineWidth = h * 0.022; const a = i * 0.5236; g.beginPath(); g.moveTo(w * 0.12 + h * 0.21 * Math.cos(a), h * 0.26 + h * 0.21 * Math.sin(a)); g.lineTo(w * 0.12 + h * 0.29 * Math.cos(a), h * 0.26 + h * 0.29 * Math.sin(a)); g.stroke(); }
    for (let t = 0; t < 7; t++) { const x = [0.24, 0.3, 0.47, 0.72, 0.79, 0.91, 0.96][t]!, s = 0.8 + 0.4 * Math.abs(Math.sin(t * 5)); g.fillStyle = '#5b3a1e'; g.fillRect(x * w - h * 0.02, h * 0.42, h * 0.04, h * 0.3); for (let i = 0; i < 7; i++) dab(['#3f6b2c', '#588235', '#6f963c'][i % 3]!, x + 0.012 * Math.cos(i * 2.2) * s, 0.36 + 0.09 * Math.sin(i * 1.7), 0.075 * s, 0.07 * s); }
    g.fillStyle = '#a33a22'; g.fillRect(w * 0.52, h * 0.52, w * 0.16, h * 0.17); g.fillStyle = '#e6d5a4'; for (let i = 0; i < 6; i++) g.fillRect(w * (0.53 + i * 0.025), h * 0.555, w * 0.017, h * 0.06); for (let i = 0; i < 4; i++) dab('#28211b', 0.54 + i * 0.04, 0.7, 0.03, 0.03);
    for (let i = 0; i < 15; i++) dab(['#c9472c', '#e0a92c', '#e8dcc0', '#7a4a86'][i % 4]!, 0.02 + (i * 0.066) % 0.96, 0.83 + 0.06 * Math.sin(i * 4.4), 0.024, 0.024);
    for (let i = 0; i < 9; i++) { g.save(); g.translate(w * (0.05 + i * 0.112), h * 0.94); g.rotate(0.4 * Math.sin(i * 3)); g.fillStyle = ['#c9472c', '#2f5f8a', '#e0a92c'][i % 3]!; g.beginPath(); g.ellipse(0, 0, h * 0.03, h * 0.036, 0, 0, 7); g.fill(); for (let f = 0; f < 4; f++) g.fillRect(h * (-0.03 + f * 0.017), -h * 0.085, h * 0.011, h * 0.06); g.restore(); }
    text(g, 'PAINTED BY EVERYONE UNDER TEN', w * 0.84, h * 0.1, h * 0.06, '#5a2414', { spacing: 0.05 }); wear(g, w, h, 0.9, 77);
  }, 0, 1.78, 0.005, 0, 0, 0, undefined, { r: 0.8 });
}

/** Hinge on x at the origin, reaching +z when down. */
export function cotParts(k: Kit): void {
  const b = k.bag;
  const L = COTS.length, W = COTS.width;
  b.add(pipe([[-L / 2 + 0.03, 0, 0.0], [-L / 2 + 0.03, 0, W - 0.02], [L / 2 - 0.03, 0, W - 0.02], [L / 2 - 0.03, 0, 0.0]], 0.016, 0.09, 10), S.satin);
  b.add(rod([-L / 2 + 0.03, 0, 0.015], [L / 2 - 0.03, 0, 0.015], 0.016), S.satin);
  b.add(block(-L / 2 + 0.045, -0.006, 0.03, L / 2 - 0.045, 0.004, W - 0.04, 0.003), S.canvas);
  b.add(block(-L / 2 + 0.06, 0.005, 0.045, L / 2 - 0.06, 0.085, W - 0.055, 0.035), S.linen);
  b.add(block(-L / 2 + 0.1, 0.075, 0.12, -L / 2 + 0.46, 0.165, W - 0.13, 0.044), tint(S.linen, 1.12));
  // blanket tucked over two thirds, turned back at the top
  b.add(block(-L / 2 + 0.66, 0.012, 0.036, L / 2 - 0.052, 0.096, W - 0.046, 0.036), S.blanket);
  b.add(block(-L / 2 + 0.6, 0.02, 0.034, -L / 2 + 0.8, 0.104, W - 0.044, 0.034), tint(S.linen, 1.05));
  for (const x of [-0.05, 0.56]) b.add(block(x - 0.018, -0.012, 0.03, x + 0.018, 0.1, W - 0.04, 0.012), S.leather);
}
/** One metre of steel stay. */
export function stayParts(k: Kit): void { k.add(new THREE.CylinderGeometry(0.0045, 0.0045, 1, 6).translate(0, 0.5, 0), S.galv); }

// ---- the narrower passages ---------------------------------------------------------------------------------------------------------
export function cross(k: Kit): void {
  const r = ROOMS.cross, H = r.h, l = r.z1 - r.z0;
  shell(k, 'cross', { dado: [1.25, S.glossOchre], beams: 'x', pitch: 2.65, beamDepth: 0.2 });
  corridorLamps(k, 'cross', 'z', 8, 2.42, 14);
  k.at(r.x0, F, r.z1, Math.PI / 2, () => { run(k, l, H - 0.36, 0.17, 0.085, S.glossGreen); run(k, l, H - 0.58, 0.13, 0.045, S.copper); run(k, l, H - 0.7, 0.12, 0.03, S.greyPaint); });
  k.at(r.x1 - 0.08, F + H - 0.42, r.z1, Math.PI / 2, () => k.at(0, 0, -0.32, 0, () => tray(k, l, 0.32, 0.42, 6)));
  for (const [side, z, n, sub] of [['w', 33.2, 'COMMAND', ''], ['w', 23.2, 'GYM', 'MIND THE BAG'], ['w', 15, 'GENERATORS', 'EARS'], ['w', 4.6, 'WATER', 'FROM THE HOT SPRING'], ['e', 30.6, 'LAMP LANE', 'DORMITORIES  QUIET ROOM'], ['e', 19.6, 'WASH LANE', 'INFIRMARY  SHOWERS  LAUNDRY'], ['e', 5.1, 'THE GARDEN', 'SHUT THE DOOR, IT IS WARM IN THERE']] as const) doorSign(k, 'cross', side, z, 2.45 + (side === 'e' ? 0.05 : 0), n, sub, 1.15);
  doorSign(k, 'cross', 'n', 39.9, 2.42, 'WORKSHOP', 'BRING THE BROKEN PART', 1.15);
  onWall(k, 'cross', 'e', (sg) => {
    // heights of the children, marked at the turn of each month
    k.at(sg * 27.4, 0, 0, 0, () => { k.print(0.5, 1.3, 260, (g, w, h) => { g.strokeStyle = '#e6d8b2'; g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.14, 0); g.lineTo(w * 0.14, h); g.stroke(); for (let i = 0; i <= 26; i++) { g.beginPath(); g.moveTo(w * 0.14, h * (1 - i / 26)); g.lineTo(w * (i % 2 ? 0.2 : 0.26), h * (1 - i / 26)); g.stroke(); } ([['ADA', 0.72], ['FOX', 0.55], ['ADA', 0.7], ['PIM', 0.31], ['JO', 0.86], ['JO', 0.835]] as const).forEach(([n, v], i) => { g.fillStyle = ['#e6d8b2', '#d58a5a', '#9fc0c9'][i % 3]!; g.fillRect(w * 0.14, h * (1 - v), w * 0.3, 2.5); text(g, n, w * 0.48, h * (1 - v), h * 0.045, g.fillStyle as string, { align: 'left' }); }); }, 0, 1.15, 0.006); });
    k.at(sg * 23.6, 0, 0, 0, () => pinboard(k, 1.3, 0.8, 1.7, [[crayon(0), 0.34, 0.25], [crayon(3), 0.32, 0.24], [crayon(6), 0.34, 0.24], [crayon(2), 0.3, 0.22], [crayon(5), 0.32, 0.24]], 5));
    k.at(sg * 14.0, 0, 0, 0, () => { k.stencil('FIRE POINT', 1.1, 0.16, 0, 1.95, 0.004, 0, '#a5301a', 0.4); k.box(-0.55, 0.95, 0, 0.55, 1.0, 0.03, S.timber); for (const x of [-0.36, 0, 0.36]) { k.box(x - 0.01, 0.95, 0.02, x + 0.01, 0.97, 0.12, S.oldIron); bucket(k, x, 0.63, 0.17); } });
    k.at(sg * 35.6, 0, 0, 0, () => framed(k, 0.55, 0.73, 330, WATER, 0, 1.7));
  });
  onWall(k, 'cross', 'w', (sg) => {
    k.at(sg * 27.9, 0, 0, 0, () => framed(k, 0.55, 0.73, 330, HORN, 0, 1.7)); for (const z of [36.7, 21.0, 11.0]) k.stencil(z > 30 ? 'TO MAIN STREET' : z > 20 ? 'KEEP CLEAR' : 'LOW PIPE', 1.6, 0.17, sg * z, 1.85, 0.004, 0, '#d9c793');
    k.at(sg * 8.4, 1.15, 0, 0, () => { k.box(-0.3, -0.35, 0, 0.3, 0.45, 0.16, S.greyPaint, 0.012); dial(k, -0.13, 0.24, 0.162, 0.08, 'BAR', 0.4); dial(k, 0.13, 0.24, 0.162, 0.08, '°C', 0.5); wheel(k, 0, -0.08, 0.21, 0.09); });
  });
  onWall(k, 'cross', 's', () => undefined);
}
export function laneC(k: Kit): void {
  const r = ROOMS.laneC, P = FURN.laneC;
  shell(k, 'laneC', { dado: [1.25, S.glossBlue], beams: 'z', pitch: 2.7, beamDepth: 0.18 });
  // the lane of lamps: small shades made in the workshop, strung low and warm
  for (let i = 0; i < 6; i++) k.dish(r.x0 + 1.9 + i * 3.6, F + 2.2, 30.6, F + r.h, 8.5, { reach: 6, cut: 0.2, r: 0.16, color: [1, 0.57, 0.25], paint: [S.enamelRed, S.glossOchre, S.enamelGreen][i % 3]! });
  k.at(r.x0, F, r.z0, 0, () => run(k, r.x1 - r.x0, 2.72, 0.09, 0.03, S.copper));
  for (const [side, x, n, sub] of [['s', 48.4, 'DORMITORY 1', ''], ['s', 59.6, 'SCHOOL', ''], ['n', 48.4, 'DORMITORY 2', 'FAMILIES'], ['n', 59.6, 'QUIET ROOM', 'COME AS YOU ARE']] as const) doorSign(k, 'laneC', side, x, 2.42, n, sub, 0.95);
  k.flat(4.6, 1.0, 100, RUG_RED, 45.2, F + 0.005, 30.6, 0); k.flat(4.6, 1.0, 100, RUG_BLUE, 54.0, F + 0.005, 30.75, 0);
  stand(k, P.bench, 'n', (w, d) => { k.at(0, 0, d / 2, 0, () => bench(k, w, d - 0.08)); folded(k, 0.7, 0.45, 0.22, 0.36, 0.28, 3, wool(5)); });
  stand(k, P.prams, 'e', (w, d) => { // two prams and a sledge: things that were too good to leave
    for (const q of [-1, 1]) k.at(q * 0.42, 0, d * 0.52, Math.PI / 2 + 0.1 * q, () => {
      k.shade(-0.36, 0.36, -0.22, 0.22); k.add(new THREE.SphereGeometry(0.34, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1.05, 0.85, 0.62), q > 0 ? { c: [0.06, 0.09, 0.14], r: 0.4, m: 0 } : { c: [0.2, 0.05, 0.04], r: 0.4, m: 0 }, 0, 0.78, 0);
      k.add(new THREE.SphereGeometry(0.345, 16, 10, Math.PI / 2, Math.PI, 0, Math.PI / 2).scale(1.05, 0.95, 0.62), S.rubber, 0, 0.78, 0); folded(k, 0.12, 0.74, 0, 0.36, 0.3, 2, wool(q > 0 ? 6 : 2)); for (const x of [-0.26, 0.26]) for (const z of [-0.2, 0.2]) { k.add(new THREE.TorusGeometry(0.15, 0.009, 6, 22), S.rubber, x, 0.16, z); for (let i = 0; i < 4; i++) k.add(rod([-0.145, 0, 0], [0.145, 0, 0], 0.0025, 4).rotateZ((i * Math.PI) / 4), S.galv, x, 0.16, z); }
      for (const z of [-0.18, 0.18]) k.pipe([[-0.26, 0.16, z], [0, 0.46, z], [0.26, 0.16, z]], 0.009, S.galv, 0.2); for (const z of [-0.17, 0.17]) k.pipe([[0.24, 0.68, z], [0.52, 0.86, z], [0.6, 0.98, z]], 0.009, S.galv, 0.1); k.rod([0.6, 0.98, -0.18], [0.6, 0.98, 0.18], 0.013, S.china);
    });
    void w;
  });
  onWall(k, 'laneC', 's', (sg) => { for (const [x, i] of [[43.2, 7], [43.95, 0], [44.7, 6], [51.4, 4], [52.2, 2], [53.0, 1]] as const) k.print(0.42, 0.3, 300, crayon(i), sg * x, 1.62 + 0.05 * Math.sin(x * 9), 0.006, 0, 0, 0.05 * Math.sin(x * 5)); });
  onWall(k, 'laneC', 'n', (sg) => { for (const x of [43.4, 45.0, 56.6]) k.at(sg * x, 0, 0, 0, () => { k.box(-0.3, 1.45, 0, 0.3, 1.475, 0.13, S.timber); candle2(k, x); }); k.stencil('LAMPS LOW AFTER TEN', 2.4, 0.18, sg * 53.7, 1.75, 0.004, 0, '#d9c793'); });
  onWall(k, 'laneC', 'e', (sg) => framed(k, 0.55, 0.73, 330, QUIET, sg * 30.6, 1.75));
}
const candle2 = (k: Kit, x: number): void => { lantern(k, -0.12, 1.475, 0.07, true); jar(k, 0.08, 1.475, 0.07, [0.3, 0.42, 0.4]); plant(k, 0.2, 1.475, 0.07, 0.15, Math.round(x) % 3); };
export function laneD(k: Kit): void {
  const r = ROOMS.laneD, P = FURN.laneD;
  shell(k, 'laneD', { dado: [1.5, S.tile], beams: 'z', pitch: 2.7, beamDepth: 0.18 });
  corridorLamps(k, 'laneD', 'x', 6, 2.25, 11);
  k.at(r.x0, F, r.z0, 0, () => { run(k, r.x1 - r.x0, 2.66, 0.12, 0.05, S.copper); run(k, r.x1 - r.x0, 2.5, 0.1, 0.03, S.glossCream); });
  for (const [side, x, n, sub] of [['n', 46.0, 'INFIRMARY', 'RING FOR THE NURSE'], ['n', 54.9, 'SHOWERS', 'FOUR MINUTES'], ['n', 60.9, 'LAUNDRY', ''], ['s', 52, 'DORMITORY 2', '']] as const) doorSign(k, 'laneD', side, x, 2.4, n, sub, 1.0);
  stand(k, P.bench, 's', (w, d) => { k.at(0, 0, d / 2, 0, () => bench(k, w, d - 0.08)); });
  stand(k, P.linen, 'e', (w, d) => { const ys = rack(k, w, d, 1.95, 4, S.greyPaint, 0.15, S.pine); ys.forEach((y, i) => { for (let j = 0; j < 3; j++) folded(k, -w / 2 + 0.3 + j * 0.5, y, d / 2, 0.42, 0.5, 4 - ((i + j) % 2), (i + j) % 3 ? S.linen : wool(i + j)); }); });
  onWall(k, 'laneD', 's', (sg) => { k.at(sg * 48.3, 0, 0, 0, () => pinboard(k, 1.1, 0.72, 1.85, [[sheetOfPaper('BATH TIMES', ['Bunks 1-10|7.00', 'Bunks 11-20|7.40', 'Families|17.00', 'Night shift|22.30']), 0.3, 0.3], [sheetOfPaper('NURSE SAYS', ['Wash your hands.', 'Then wash them again.', 'E. Marsh'], { hand: true }), 0.3, 0.24], [crayon(5), 0.3, 0.22]], 3)); k.stencil('WASH LANE', 1.5, 0.19, sg * 57.6, 1.85, 0.004, 0, '#cbbb93'); });
  for (const x of [43.0, 58]) k.at(x, F, 18.62, 0, () => bucket(k, 0, 0, 0.12, S.galv, false));
}
