import * as THREE from 'three';
import { S, tint, type Surf } from '../bag';
import { D, G, LAMP, MOOD } from '../lodge/finish';
import { lanternHead, signboard, streetLamp, type Lodge } from '../lodge/kit';
import { marker } from '../lodge/markers';
import { awning, blooms, chalk, hangingPlant, planter, shopfront, streetBench } from '../lodge/props';
import { barrel, doorArch, roundCorners } from '../lodge/roof';
import { archway } from '../citadel/kit';
import { drawEmblem, text, wear } from '../print';
import { framed } from '../rooms/entrance';
import { type Draw, type Kit } from '../rooms/kit';
import { bunting, fairy } from '../rooms/living';
import { bench, plant, run, tray } from '../rooms/props';
import type { Hole, Side } from '../rooms/shell';
import { GLOWS, HOME, METAL, STEEL, board, glow, hall, holesOf, side, words } from './kit';
import { WR } from './local';

/** East Street: the main street goes on past the Deep Way's foot, with the city vault's round door closing the view. A piece of the refuge itself. */
const R = WR.east, Y = R.y;
/** Star of the garrison: white on olive. */
export const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string): void => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.382 : r; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } g.closePath(); g.fill(); };
export const armySign = (line: string, sub: string): Draw => (g, w, h) => {
  g.fillStyle = HOME ? '#26301f' : '#3a4029'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e4d9b4'; g.lineWidth = h * 0.028; g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88); star(g, h * 0.52, h * 0.52, h * 0.32, '#f0e8cc');
  text(g, line, h + (w - h) * 0.47, h * 0.4, h * 0.36, '#f0e8cc', { weight: 700, spacing: 0.1, max: (w - h) * 0.88 }); text(g, sub, h + (w - h) * 0.47, h * 0.74, h * 0.17, '#d9c98f', { weight: 600, spacing: 0.12, max: (w - h) * 0.88 }); if (!HOME) wear(g, w, h, 0.5, 13);
};
/** What is on this week, letters slotted into a lit board. */
const nowShowing: Draw = (g, w, h) => {
  g.fillStyle = '#f7ecd0'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(60,40,20,0.35)'; g.lineWidth = 1.5; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, (h * i) / 4); g.lineTo(w, (h * i) / 4); g.stroke(); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [i, s, c] of [[0, 'TONIGHT', '#8f2a1c'], [1, 'THE LONG WAY UP', '#1c1712'], [2, 'WITH A SKY IN IT', '#1c1712'], [3, 'EIGHT O\u2019CLOCK   SEATS FREE', '#8f2a1c']] as const) { g.font = `800 ${h * 0.17}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`; g.letterSpacing = `${h * 0.022}px`; g.fillStyle = c; g.fillText(s, w / 2, h * (0.13 + i * 0.25), w * 0.94); } g.letterSpacing = '0px';
};
/** The picture house's canopy over the pavement: letters on three sides, bulbs under it. */
function marquee(k: Kit, w: number): void {
  const d = 0.95, y = 2.62, h = 0.52, body: Surf = HOME ? G.rust : { ...S.enamelRed, c: [0.3, 0.035, 0.02], p: 4 }, x = w / 2;
  k.box(-x, y, 0, x, y + h, d, body, 0.012); for (const q of [y - 0.02, y + h - 0.02]) k.box(-x - 0.02, q, 0, x + 0.02, q + 0.05, d + 0.025, METAL, 0.008);
  k.print(w - 0.16, h - 0.1, 260, nowShowing, 0, y + h / 2 + 0.005, d + 0.004, 0, 0, 0, 'marquee', { r: 0.5, e: 1.1 }); for (const s of [-1, 1]) k.at(s * x, y + h / 2 + 0.005, d / 2, (s * Math.PI) / 2, () => k.print(d - 0.12, h - 0.1, 260, (g, a, b) => { g.fillStyle = '#f7ecd0'; g.fillRect(0, 0, a, b); star(g, a / 2, b / 2, b * 0.34, '#8f2a1c'); }, 0, 0, 0.004, 0, 0, 0, 'marqueeEnd', { r: 0.5, e: 0.9 }));
  for (let i = 0; i < 11; i++) for (let j = 0; j < 4; j++) k.many('marqueeBulb', (b) => { b.add(sphere(0.022), { c: [1, 0.7, 0.38], r: 0.4, m: 0, e: 6 }); }, -x + 0.12 + ((w - 0.24) * i) / 10, y - 0.028, 0.12 + (j * (d - 0.24)) / 3);
  k.lamp(0, y - 0.12, 0.7, 13, { reach: 5.5, color: GLOWS }); glow(k, w * 1.5, 1.9, 0, 2.2, 0.05, 0.5);
  // name upright on the wall above the door, one letter a panel is too much: a fascia does
  k.print(w - 0.2, 0.26, 300, board('The Picture House', '', { bg: '#7a2c18' }), 0, 2.45, 0.03);
}
const sphere = (r: number): THREE.BufferGeometry => new THREE.SphereGeometry(r, 7, 5);

/** Restored: the street's barrel on brick arches goes on here, with arched doorways, rounded corners and a plate at every wing's door. */
function vaulted(k: Lodge): void {
  const roof = barrel(R, { axis: 'x', spring: 3.1, crown: 4.6, skin: D.ochrePale, ends: D.ochre, from: R.h, ribs: { at: [73.4, 78.2, 83.0, 87.8, 92.6], w: 0.4, d: 0.15, s: D.brick, brick: true, foot: D.limestone }, cornice: G.oakS }, Y), OUT = { n: 1, s: -1, w: -1, e: 1 } as const, sides = ['n', 's', 'w', 'e'] as const; roof.build(k); k.roof = roof;
  const gaps = Object.fromEntries(sides.map((q) => [q, [...holesOf('east', q), ...(q === 'w' ? [{ u: OUT.w * (R.z0 + R.z1) / 2, w: 3, h: 3.1, sill: 0, kind: 'none', depth: 0.3 } as Hole] : [])]])) as Record<Side, Hole[]>;
  for (const q of sides) side(k, R, q, (sg) => {
    const [a, b] = q === 'n' || q === 's' ? [R.x0, R.x1] : [R.z0, R.z1], lo = Math.min(sg * a, sg * b), hi = Math.max(sg * a, sg * b), board = (y0: number, y1: number, d: number): void => { let x = lo; for (const [p, t] of [...gaps[q].filter((h) => h.h > y0).map((h) => [h.u - h.w / 2 - 0.12, h.u + h.w / 2 + 0.12] as const).sort((m, n) => m[0] - n[0]), [hi, hi] as const]) { if (p - x > 0.03) k.box(x, y0, 0, Math.min(p, hi), y1, d, G.oakS, 0.005); x = Math.max(x, t); } };
    board(0, 0.15, 0.02); board(1.188, 1.23, 0.036); board(1.16, 1.188, 0.018); if (q === 'w' || q === 'e') { board(3.0, 3.136, 0.03); board(3.07, 3.13, 0.062); }
    for (const h of gaps[q]) if (h.kind === 'open' || h.kind === 'curtain') doorArch(k, h, G.oakS, D.ochre, { n: 0.37, s: 11.9, w: 23.3, e: 35.7 }[q]);
  });
  roundCorners(k, { r: R, y: Y, R: 0.36, top: 4.6, dado: [1.2, G.oakPanel], wall: D.ochre, trim: G.oakS, spring: 3.1, free: (q, at) => gaps[q].every((h) => Math.abs(OUT[q] * h.u - at) > h.w / 2 + 0.4) });
  side(k, R, 'n', (sg) => { marker(k, 'library', sg * 78.55, 1.72); marker(k, 'pictures', sg * 88.2, 1.72); }); side(k, R, 's', (sg) => { marker(k, 'army', sg * 75.35, 1.72); }); side(k, R, 'e', (sg) => { marker(k, 'vault', sg * 40.7 + 0.03, 1.72, 0.15); });
  for (const [x, z] of [[70.4, 41.05], [81.3, 43.8], [95.3, 41.1]] as const) k.at(x, Y + 3.55, z, x, () => hangingPlant(k, 1.05));
  // window boxes, and what the class has made of the long wall
  side(k, R, 's', (sg) => { for (const x of [71.0, 90.3]) k.at(sg * x, 1.36, 0, 0, () => { k.box(-0.5, 0, 0, 0.5, 0.18, 0.18, G.oak, 0.006); for (let i = 0; i < 4; i++) k.at(-0.36 + i * 0.24, 0.13, 0.09, i, () => plant(k, 0, -0.06, 0, 0.3, i % 3, S.soil)); blooms(k, -0.42, 0.42, 0.25, 0.13, 18, x); }); for (const [x, i] of [[80.6, 3], [81.5, 0], [85.0, 6], [85.9, 2]] as const) k.print(0.62, 0.56, 300, chalk(i), sg * x, 0.62 + 0.07 * Math.sin(x * 7), 0.0145, 0, 0, 0.05 * Math.sin(x * 3), `chalk${i}`, { r: 0.98 }); });
  side(k, R, 'n', (sg) => { for (const [x, i] of [[80.4, 5], [86.4, 7]] as const) k.print(0.7, 0.56, 300, chalk(i), sg * x, 0.64, 0.0145, 0, 0, 0.04, `chalk${i}`, { r: 0.98 }); });
}

export function eastStreet(k: Kit): void {
  if (HOME) k.mood = MOOD.street;
  hall(k, 'east', HOME ? { wall: D.ochre, dado: [1.2, G.oakPanel], floor: G.setts, ceil: null } : { dado: [1.25, S.glossGreen], beams: 'z', pitch: 2.62 });
  const c = (R.z0 + R.z1) / 2, top = Y + R.h;
  if (HOME) {
    const l = k as Lodge; vaulted(l); for (const [x, p] of [[71.6, 11], [79.6, 11], [84.9, 9], [93.6, 11]] as const) { k.rod([x, Y + 2.86, c], [x, l.over(x, c, top), c], 0.007, G.iron, 6); k.at(x, Y + 2.86, c, 0.4, () => lanternHead(l, 1.45)); l.glow(3.2, 3.2, x, Y + 0.012, c, 0.16, LAMP, -Math.PI / 2); k.lamp(x, Y + 2.52, c, p, { reach: 7, color: LAMP }); }
    for (let i = 0; i < 9; i++) { const a = 69.2 + i * 2.95, b = a + 2.95; if (a > 87 && a < 93) continue; const [p, q] = i % 2 ? [R.z0 + 0.12, R.z1 - 0.12] : [R.z1 - 0.12, R.z0 + 0.12]; fairy(k, [a, Y + 3.18, p], [b, Y + 3.18, q], 7, 0.2); if (i % 2 === 0) bunting(k, [a, Y + 3.23, q], [b, Y + 3.23, p], 9, 0.24); }
  } else {
    for (const [i, x] of [71.6, 77.6, 84.4, 94.2].entries()) k.dish(x, Y + 2.62, c, top, [17, 15, 18, 16][i]!, { reach: 8, cut: 0.26 });
    k.at(R.x0, top - 0.5, 43.75, 0, () => tray(k, R.x1 - R.x0, 0.4, 0.5, 7)); k.at(R.x0, Y, R.z0, 0, () => { run(k, 15.3, R.h - 0.42, 0.16, 0.06, S.glossCream); run(k, 15.3, R.h - 0.6, 0.13, 0.035, S.copper); });
  }
  // low-z side: library and picture house
  side(k, R, 'n', (sg) => {
    k.at(sg * 76.75, 0, 0, 0, () => { if (HOME) shopfront(k as Lodge, 2.0, 2.4, { name: 'The Library', sub: 'NINE THOUSAND BOOKS   NO HURRY', awn: null, lamp: 2.6 }, R.h); else { k.print(1.9, 0.3, 300, board('Library', 'TWO FLOORS   NO HURRY'), 0, 2.82, 0.012, 0, 0, 0, undefined, { r: 0.28 }); k.cage(1.55, 2.2, 0, 3, { reach: 4 }); } });
    k.at(sg * 90.7, 0, 0, 0, () => { marquee(k, 3.5); for (const [q, t] of [[-1.95, 0], [1.95, 1]] as const) framed(k, 0.72, 1.04, 330, filmPoster(t), q, 1.62); });
    k.at(sg * 83.4, 0, 0, 0, () => { framed(k, 1.5, 0.95, 300, map, 0, 1.92); if (HOME) streetLamp(k as Lodge, 1.35, 2.3); }); k.at(sg * 72.2, 0, 0, 0, () => { words(k, 'EAST STREET', 2.0, 0.22, 0, 2.2); if (HOME) streetLamp(k as Lodge, 1.55, 2.3); });
  });
  // high-z side: the garrison, and somewhere to wait for the film
  side(k, R, 's', (sg) => {
    k.at(sg * 74, 0, 0, 0, () => { const h = 0.44; k.box(-1.15, 2.34, 0, 1.15, 2.34 + h, 0.03, STEEL, 0.008); k.print(2.2, h - 0.06, 330, armySign('U.S. ARMY GARRISON', 'SHELTER No. 7 DETACHMENT   ALL VISITORS SIGN IN'), 0, 2.34 + h / 2, 0.032, 0, 0, 0, undefined, { r: 0.4 }); for (const s of [-1, 1]) k.box(s * 0.98 - 0.09, 0, 0, s * 0.98 + 0.09, 2.3, 0.045, tint(STEEL, 1.1), 0.008); k.cage(1.45, 2.15, 0, HOME ? 0 : 0); });
    for (const x of [79.0, 87.4]) k.at(sg * x, 0, 0, 0, () => { if (HOME) { k.at(0, 0, 0.23, 0, () => streetBench(k as Lodge, 2.0, 0.46)); k.at(-1.75, 0, 0, 0, () => planter(k as Lodge, 1.1, 0.42, 0.46, 0.8)); streetLamp(k as Lodge, 1.4, 2.35); } else { k.at(0, 0, 0.2, 0, () => bench(k, 2.0, 0.32)); k.cage(1.5, 2.2, 0, 0); } });
    k.at(sg * 83.2, 0, 0, 0, () => framed(k, 0.72, 1.04, 330, filmPoster(2), 0, 1.68)); k.at(sg * 92.6, 0, 0, 0, () => { if (HOME) k.at(0, 2.35, 0.02, 0, () => awning(k as Lodge, 1.7, 0.5, 0.2, G.velvetRust)); framed(k, 1.4, 0.9, 300, programme, 0, 1.7); });
  });
  // the way on, and the way back
  side(k, R, 'e', (sg) => k.at(sg * c, 0, 0, 0, () => { if (!HOME) k.print(2.7, 0.3, 300, board('City Vault', 'WHAT WE COULD NOT LEAVE BEHIND'), 0, 3.29, 0.012, 0, 0, 0, undefined, { r: 0.28 }); else k.print(2.6, 0.22, 320, signboard('The Vault of the City'), 0, 3.375, 0.04); }));
  if (HOME) side(k, R, 'w', (sg) => k.at(sg * c, 0, 0, 0, () => { archway(k, 3, 3.1, 0.3, { wall: D.ochre, lining: G.oakPanel, trim: G.oakS, trimW: 0.16, trimD: 0.06, floor: G.setts }); k.print(2.6, 0.24, 300, signboard('The Great Lock', 'THE UNDERCROFT   MAIN STREET   WAYS OUT'), 0, 3.375, 0.03); marker(k as Lodge, 'gate', -1.72, 1.78, 0.15); }));
  else side(k, R, 'w', (sg) => k.at(sg * c, 0, 0, 0, () => k.print(2.2, 0.32, 300, board('Main Street', 'THE SQUARE   CANTEEN   THE TOWER'), 0, 2.68, 0.02, 0, 0, 0, undefined, { r: 0.35 })));
}
/** Bench and foot notes aside, what plays: three posters, flat colours and one shape each. */
function filmPoster(i: number): Draw {
  const P = [['#7e2f1c', '#ead9ae', 'THE LONG WAY UP', 'A RAILWAY PICTURE'], ['#24485c', '#ead9ae', 'LOW TIDE', 'A SEA, A LIGHT, A LETTER'], ['#37492f', '#ead9ae', 'THE LAST LAMPLIGHTER', 'IN GLORIOUS BLACK AND WHITE']][i % 3]!;
  return (g, w, h) => {
    g.fillStyle = P[0]!; g.fillRect(0, 0, w, h); g.fillStyle = P[1]!;
    if (i === 0) { for (let q = 0; q < 9; q++) { const t = (q / 9) ** 1.7; g.fillRect(w * (0.5 - 0.4 * (1 - t)), h * (0.72 - 0.5 * t), w * 0.8 * (1 - t), h * 0.018 * (1.3 - t)); } for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w * (0.5 + s * 0.34), h * 0.74); g.lineTo(w * (0.5 + s * 0.29), h * 0.74); g.lineTo(w * (0.5 + s * 0.012), h * 0.2); g.lineTo(w * (0.5 + s * 0.02), h * 0.2); g.fill(); } g.beginPath(); g.arc(w * 0.5, h * 0.19, w * 0.13, 0, 7); g.fill(); }
    if (i === 1) { g.beginPath(); g.moveTo(w * 0.6, h * 0.62); g.lineTo(w * 0.64, h * 0.2); g.lineTo(w * 0.74, h * 0.2); g.lineTo(w * 0.78, h * 0.62); g.fill(); g.fillStyle = '#e8b84a'; g.beginPath(); g.moveTo(w * 0.68, h * 0.17); g.lineTo(0, h * 0.06); g.lineTo(0, h * 0.27); g.fill(); g.fillStyle = P[1]!; for (let q = 0; q < 5; q++) { g.beginPath(); for (let a = 0; a <= 30; a++) g.lineTo((w * a) / 30, h * (0.62 + q * 0.03 + 0.008 * Math.sin(a * 1.3 + q))); g.lineTo(w, h * (0.63 + q * 0.03)); g.lineTo(0, h * (0.63 + q * 0.03)); g.fill(); } }
    if (i === 2) { g.fillRect(w * 0.47, h * 0.3, w * 0.05, h * 0.44); g.beginPath(); g.moveTo(w * 0.38, h * 0.12); g.lineTo(w * 0.61, h * 0.12); g.lineTo(w * 0.55, h * 0.3); g.lineTo(w * 0.44, h * 0.3); g.fill(); g.fillStyle = '#e8b84a'; g.beginPath(); g.arc(w * 0.495, h * 0.22, w * 0.07, 0, 7); g.fill(); for (let q = 1; q < 5; q++) { g.fillStyle = 'rgba(232,184,74,0.09)'; g.beginPath(); g.arc(w * 0.495, h * 0.22, w * (0.07 + q * 0.09), 0, 7); g.fill(); } }
    text(g, P[2]!, w / 2, h * 0.84, h * 0.075, P[1]!, { weight: 700, spacing: 0.04, max: w * 0.88 }); text(g, P[3]!, w / 2, h * 0.92, h * 0.032, P[1]!, { weight: 500, spacing: 0.1, max: w * 0.84 }); wear(g, w, h, HOME ? 0.08 : 0.35, 40 + i);
  };
}
const programme: Draw = (g, w, h) => { g.fillStyle = '#eadfbd'; g.fillRect(0, 0, w, h); text(g, 'THIS WEEK ON EAST STREET', w / 2, h * 0.12, h * 0.085, '#8f2a1c', { weight: 700, spacing: 0.08, max: w * 0.9 }); ([['Mon', 'Library open late'], ['Tue', 'Newsreel, 1961'], ['Wed', 'Vault: seed count, helpers welcome'], ['Thu', 'The Long Way Up'], ['Fri', 'Reading aloud, gallery'], ['Sat', 'Children\u2019s matinee'], ['Sun', 'Siding drill, ten minutes']] as const).forEach(([d, s], i) => { text(g, d, w * 0.08, h * (0.27 + i * 0.1), h * 0.068, '#8f2a1c', { align: 'left', spacing: 0.02 }); text(g, s, w * 0.22, h * (0.27 + i * 0.1), h * 0.068, '#2a251c', { align: 'left', weight: 500, spacing: 0.01, max: w * 0.72 }); }); };
/** Where the wings are, drawn from the plan. */
const map: Draw = (g, w, h) => {
  g.fillStyle = HOME ? '#23392b' : '#26352d'; g.fillRect(0, 0, w, h); const s = Math.min((w * 0.92) / 66, (h * 0.72) / 42), X = (x: number): number => w * 0.5 + (x - 100.5) * s, Z = (z: number): number => h * 0.57 + (z - 37.5) * s, N: Partial<Record<keyof typeof WR, string>> = { library: 'LIBRARY', cinema: 'PICTURES', armoury: 'U.S. ARMY', vault: 'THE VAULT OF THE CITY', east: 'EAST STREET' };
  text(g, 'EAST STREET', w / 2, h * 0.09, h * 0.08, '#e6d8b2', { spacing: 0.2 }); drawEmblem(g, w * 0.93, h * 0.1, h * 0.05, '#e6d8b2');
  for (const r of Object.values(WR)) { if (r.y < Y - 1) continue; g.fillStyle = r.id === 'east' ? '#e7b443' : r.id === 'armoury' || r.id === 'vault' || r.id === 'foyer' ? '#8a7436' : '#6f7a63'; g.fillRect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s); const n = N[r.id]; if (n) text(g, n, X((r.x0 + r.x1) / 2), Z((r.z0 + r.z1) / 2), h * 0.034, r.id === 'east' ? '#2a1c08' : '#f0e6c8', { max: (r.x1 - r.x0) * s * 0.86, spacing: 0.06 }); }
  text(g, 'EVACUATION SIDING: FOOT OF THE TOWER, BEHIND THE POOL', w / 2, h * 0.945, h * 0.036, '#e6d8b2', { spacing: 0.08, max: w * 0.9 });
};
