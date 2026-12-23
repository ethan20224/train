import * as THREE from 'three';
import { METRO_NETWORK } from '../../../../metro/network';
import { S, block, plate, rect, rod, tint, turn, type Surf } from '../bag';
import { FURN, ROOMS, ROUND, VILLAGE } from '../plan';
import { falloutBoard } from '../backstory';
import { drawEmblem, text, wear } from '../print';
import { framed, refugePlan, stand } from './entrance';
import { F, INK, RUG_GREEN, sheetOfPaper, type Draw, type Kit } from './kit';
import { books, bottle, chair, coat, dial, folded, jewel, knob, leaf, locker, mug, plant, rack, telephone, toggle, tray, wheel, wool } from './props';
import { onWall, shell } from './shell';

const LINE = { meridian: '#27496e', vesper: '#2f7a5d', halcyon: '#8f2f2a' } as const;
/** Survey map of the city with the three lines, drawn for the plotting table: coast, river, streets, contours, stations. */
export const cityMap: Draw = (g, w, h) => {
  let s = 5; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  g.fillStyle = '#d6c79f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,240,205' : '120,90,45'},0.05)`; g.beginPath(); g.ellipse(r() * w, r() * h, r() * w * 0.05, r() * h * 0.05, 0, 0, 7); g.fill(); }
  const shore = (x: number): number => h * (0.8 + 0.075 * Math.sin(x * 5.2) + 0.03 * Math.sin(x * 17)), river = (y: number): number => w * (0.36 + 0.07 * Math.sin(y * 4.6) + 0.02 * Math.sin(y * 13));
  // street blocks, thinner away from the centre
  for (let i = 0; i < 64; i++) for (let j = 0; j < 34; j++) {
    const x = (i + 0.5) / 64, y = (j + 0.5) / 34, d = Math.hypot((x - 0.5) * 1.6, y - 0.45); if (r() < d * 1.25 || y * h > shore(x) - h * 0.03 || Math.abs(x * w - river(y)) < w * 0.018) continue;
    g.save(); g.translate(x * w, y * h); g.rotate(0.12 + 0.35 * Math.sin(x * 4 + y * 3)); g.fillStyle = r() > 0.92 ? 'rgba(80,110,60,0.5)' : `rgba(112,84,52,${0.25 + 0.3 * r()})`; const bw = w / 64 * (0.55 + 0.25 * r()), bh = h / 34 * (0.5 + 0.28 * r()); g.fillRect(-bw / 2, -bh / 2, bw, bh); g.restore();
  }
  g.strokeStyle = 'rgba(130,85,40,0.35)'; g.lineWidth = 1; for (let c = 0; c < 9; c++) { g.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * 6.283; const q = 0.05 + c * 0.021; g.lineTo(w * (0.86 + q * (1 + 0.2 * Math.sin(a * 3)) * Math.cos(a)), h * (0.2 + q * 1.6 * (1 + 0.15 * Math.sin(a * 2 + 1)) * Math.sin(a))); } g.stroke(); }
  g.fillStyle = '#93a79c'; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 80; i++) g.lineTo((w * i) / 80, shore(i / 80)); g.lineTo(w, h); g.fill();
  g.strokeStyle = '#93a79c'; g.lineWidth = w * 0.017; g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(river(i / 40), (h * i * 0.9) / 40); g.stroke();
  g.strokeStyle = 'rgba(50,70,70,0.4)'; g.lineWidth = 1; for (let q = 1; q < 6; q++) { g.beginPath(); for (let i = 0; i <= 80; i++) g.lineTo((w * i) / 80, shore(i / 80) + q * h * 0.014); g.stroke(); }
  g.strokeStyle = 'rgba(40,34,24,0.35)'; for (let i = 1; i < 10; i++) { g.beginPath(); g.moveTo((w * i) / 10, 0); g.lineTo((w * i) / 10, h); g.stroke(); } for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (h * i) / 6); g.lineTo(w, (h * i) / 6); g.stroke(); }
  // the lines, each through the interchange
  const dir = { meridian: [0.02, 0.46, 0.35], vesper: [0.44, 0.03, -0.3], halcyon: [0.37, 0.3, 0.2] } as const;
  for (const id of ['meridian', 'vesper', 'halcyon'] as const) {
    const [dx, dy, b] = dir[id], P = (t: number): [number, number] => [w * (0.5 + dx * t + 0.05 * b * Math.sin(t * 5)), h * (0.44 + dy * t * (t > 0 ? 0.72 : 0.92) + 0.09 * b * Math.sin(t * 3.4) * (id === 'vesper' ? 1 : 0.4))];
    g.strokeStyle = LINE[id]; g.lineWidth = h * 0.013; g.lineJoin = 'round'; g.beginPath(); for (let i = -40; i <= 40; i++) g.lineTo(...P(i / 40)); g.stroke();
    METRO_NETWORK[id].stations.forEach((n, i) => { if (i === 4) return; const [x, y] = P((i - 4) / 4); g.fillStyle = '#efe4c4'; g.strokeStyle = INK; g.lineWidth = h * 0.004; g.beginPath(); g.arc(x, y, h * 0.0115, 0, 7); g.fill(); g.stroke(); text(g, n.toUpperCase(), x + h * 0.02, y - h * 0.018, h * 0.019, '#1d1a14', { align: 'left', weight: 600, spacing: 0.06 }); });
  }
  g.fillStyle = '#efe4c4'; g.strokeStyle = '#8a2413'; g.lineWidth = h * 0.009; g.beginPath(); g.arc(w * 0.5, h * 0.44, h * 0.034, 0, 7); g.fill(); g.stroke(); drawEmblem(g, w * 0.5, h * 0.44, h * 0.026, '#8a2413'); text(g, 'MERIDIAN DEEP', w * 0.5 + h * 0.05, h * 0.475, h * 0.027, '#8a2413', { align: 'left' });
  g.strokeStyle = 'rgba(138,36,19,0.55)'; g.lineWidth = 2; g.setLineDash([9, 7]); for (const q of [0.12, 0.22, 0.32]) { g.beginPath(); g.ellipse(w * 0.5, h * 0.44, h * q, h * q, 0, 0, 7); g.stroke(); } g.setLineDash([]);
  text(g, 'CITY AND DEEP RAILWAYS', w * 0.03, h * 0.055, h * 0.036, INK, { align: 'left', spacing: 0.16 }); text(g, 'SHEET 4   SOUNDINGS IN METRES', w * 0.03, h * 0.095, h * 0.018, INK, { align: 'left', weight: 500, spacing: 0.12 });
  g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12); g.lineWidth = 1; g.strokeRect(12, 12, w - 24, h - 24);
  for (const x of [0.25, 0.5, 0.75]) { g.fillStyle = 'rgba(70,45,15,0.16)'; g.fillRect(w * x, 0, 2, h); }
  for (const [x, y, q] of [[0.17, 0.62, 0.03], [0.71, 0.7, 0.026]] as const) { g.strokeStyle = 'rgba(80,45,15,0.28)'; g.lineWidth = h * 0.005; g.beginPath(); g.arc(w * x, h * y, h * q, 0, 6); g.stroke(); } // tea
};
const ringBinder: Surf = { c: [0.12, 0.05, 0.03], r: 0.55, m: 0 };
/** Ledger lying open: two ruled pages in handwriting. */
export function openBook(k: Kit, x: number, y: number, z: number, ry: number, lines: readonly string[]): void {
  k.at(x, y, z, ry, () => {
    k.add(block(-0.235, 0, -0.17, 0.235, 0.012, 0.17, 0.005), ringBinder); for (const q of [-1, 1]) k.add(block(Math.min(0.004 * q, 0.225 * q), 0.008, -0.16, Math.max(0.004 * q, 0.225 * q), 0.026, 0.16, 0.006), S.paper);
    k.flat(0.43, 0.3, 420, (g, w, h) => { g.fillStyle = '#ded1ab'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(70,80,120,0.35)'; g.lineWidth = 1; for (let i = 0; i < 13; i++) { g.beginPath(); g.moveTo(w * 0.03, h * (0.14 + i * 0.066)); g.lineTo(w * 0.97, h * (0.14 + i * 0.066)); g.stroke(); } g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(w / 2 - 2, 0, 4, h); g.fillStyle = '#22264a'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = `italic ${h * 0.058}px "Snell Roundhand", "Apple Chancery", Georgia, serif`; lines.forEach((s, i) => g.fillText(s, w * (i < 6 ? 0.045 : 0.54), h * (0.13 + (i % 6) * 0.132), w * 0.42)); }, 0, 0.0275, 0);
    k.rod([0.12, 0.034, 0.05], [0.24, 0.034, 0.1], 0.0035, S.bakeliteBlack, 6);
  });
}
/** Round wall clock, hands fixed. */
export function clock(k: Kit, x: number, y: number, r: number, h: number, m: number, lab: string): void {
  k.turn([[r * 1.08, 0], [r * 1.12, 0.02], [r * 1.08, 0.055], [r, 0.06], [r * 0.98, 0.03]], S.bakelite, x, y, 0, 30, Math.PI / 2);
  k.print(2 * r, 2 * r, 420, (g, w) => { const c = w / 2; g.fillStyle = '#e8dcb9'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = '#17120d'; for (let i = 0; i < 60; i++) { const a = (i * Math.PI) / 30; g.lineWidth = i % 5 ? w * 0.006 : w * 0.018; g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.93, c + Math.sin(a) * c * 0.93); g.lineTo(c + Math.cos(a) * c * (i % 5 ? 0.89 : 0.82), c + Math.sin(a) * c * (i % 5 ? 0.89 : 0.82)); g.stroke(); } for (let i = 1; i <= 12; i++) { const a = (i * Math.PI) / 6 - Math.PI / 2; text(g, String(i), c + Math.cos(a) * c * 0.68, c + Math.sin(a) * c * 0.68, c * 0.17, '#17120d', { spacing: 0 }); } text(g, lab, c, c * 1.32, c * 0.115, '#8a2413', { max: c * 0.9 }); for (const [a, l, lw] of [[((h % 12) + m / 60) / 12, 0.48, 0.05], [m / 60, 0.78, 0.034]] as const) { const q = a * 2 * Math.PI - Math.PI / 2; g.lineWidth = c * lw; g.beginPath(); g.moveTo(c - Math.cos(q) * c * 0.1, c - Math.sin(q) * c * 0.1); g.lineTo(c + Math.cos(q) * c * l, c + Math.sin(q) * c * l); g.stroke(); } }, x, y, 0.032, 0, 0, 0, undefined, { r: 0.25 });
}

export function command(k: Kit): void {
  const r = ROOMS.command, H = r.h, P = FURN.command;
  shell(k, 'command', { dado: [1.3, S.glossGreen], beams: 'z', pitch: 3.3, beamDepth: 0.42 });
  for (const z of [30.4, 36.0]) k.box(r.x0 - 0.02, F + H - 0.36, z - 0.16, r.x1 + 0.02, F + H + 0.05, z + 0.16, tint(S.concrete, 1.0), 0.025);
  // the plotting table: the city and its railways under three low lamps
  stand(k, P.plot, 'c', (w, d) => {
    k.shade(-w / 2, w / 2, -d / 2, d / 2, 0.8, 0.004, 0.3); const h = 0.92;
    for (const x of [-w / 2 + 0.35, 0, w / 2 - 0.35]) for (const z of [-d / 2 + 0.3, d / 2 - 0.3]) k.add(turn([[0.07, 0], [0.07, 0.06], [0.045, 0.1], [0.055, 0.45], [0.045, 0.72], [0.07, 0.8]], 16), S.walnut, x, 0, z);
    for (const z of [-d / 2 + 0.3, d / 2 - 0.3]) k.box(-w / 2 + 0.35, 0.14, z - 0.03, w / 2 - 0.35, 0.2, z + 0.03, S.walnut);
    k.box(-w / 2 + 0.12, h - 0.16, -d / 2 + 0.12, w / 2 - 0.12, h - 0.03, d / 2 - 0.12, S.walnut, 0.01);
    k.add(block(-w / 2, h - 0.04, -d / 2, w / 2, h, d / 2, 0.016), S.walnut); const e = 0.085; for (const q of [-1, 1]) { k.box(-w / 2, h, q * (d / 2) - (q > 0 ? e : 0), w / 2, h + 0.032, q * (d / 2) + (q > 0 ? 0 : e), S.walnut, 0.01); k.box(q * (w / 2) - (q > 0 ? e : 0), h, -d / 2 + e, q * (w / 2) + (q > 0 ? 0 : e), h + 0.032, d / 2 - e, S.walnut, 0.01); }
    k.flat(w - 2 * e, d - 2 * e, 290, cityMap, 0, h + 0.004, 0, 0, undefined, { r: 0.8, c: [0.42, 0.42, 0.42] });
    // plaques and pushers: where everybody is
    const at = (x: number, z: number, n: string, c: string, ry = 0): void => { k.at(x, h + 0.004, z, ry, () => { k.add(block(-0.07, 0, -0.03, 0.07, 0.016, 0.03, 0.005), S.walnut); k.box(-0.06, 0.012, -0.008, 0.06, 0.095, 0.006, S.pineV, 0.004); k.print(0.11, 0.07, 500, (g, W, HH) => { g.fillStyle = c; g.fillRect(0, 0, W, HH); text(g, n, W / 2, HH * 0.53, HH * 0.6, '#f0e6c8', { max: W * 0.86, spacing: 0.02 }); }, 0, 0.055, 0.0075); }); };
    at(-0.05, -0.02, '412 IN', '#8a2413', 0.1); at(0.9, 0.25, 'M7', '#27496e', -0.3); at(-0.95, 0.12, 'V2', '#2f7a5d', 0.2); at(0.6, -0.62, 'H4', '#8f2f2a', 0.5); at(-1.4, -0.5, 'PATROL', '#4a4032', 0.15); at(1.55, -0.72, 'QUIET', '#4a4032', -0.2); at(-0.5, 0.72, 'WATER', '#28465a', 0.3);
    for (let i = 0; i < 22; i++) k.many('peg', (b) => { b.add(turn([[0.004, 0], [0.005, 0.03], [0.013, 0.04], [0.013, 0.055], [0, 0.062]], 10), { c: [1, 1, 1], r: 0.35, m: 0 }); }, -1.9 + 3.8 * k.rnd(), h + 0.004, -1.0 + 2.0 * k.rnd(), 0, [[0.5, 0.05, 0.03], [0.05, 0.16, 0.35], [0.55, 0.36, 0.05]][i % 3] as [number, number, number]);
    for (const [x, z, a] of [[1.2, 1.05, 0.5], [-1.7, 0.95, -0.35]] as const) { k.rod([x, h + 0.014, z], [x + 1.15 * Math.sin(a), h + 0.02, z - 1.15 * Math.cos(a)], 0.009, S.pine); k.box(x + 1.15 * Math.sin(a) - 0.09, h + 0.004, z - 1.15 * Math.cos(a) - 0.012, x + 1.15 * Math.sin(a) + 0.09, h + 0.05, z - 1.15 * Math.cos(a) + 0.012, S.pine); }
    mug(k, 2.25, h + 0.004, 0.9, [0.5, 0.46, 0.38], 1); mug(k, -2.2, h + 0.004, -0.75, [0.12, 0.2, 0.16], 3); k.flat(0.21, 0.3, 380, sheetOfPaper('21.00', ['Meridian|clear', 'Vesper|clear', 'Halcyon|1 late', 'Doors|shut', 'Souls|412'], { hand: true }), 1.95, h + 0.006, 0.55, -0.3);
    for (const x of [-1.6, 0, 1.6]) k.dish(x, 2.2, 0, H - 0.36, 13, { r: 0.3, reach: 10, cut: 0.12 });
  });
  if (!k.own.has('rug')) k.flat(7.2, 4.8, 70, RUG_GREEN, 29.8, F + 0.003, 33.0, 0);
  // wall of gauges with its desk
  stand(k, P.gauges, 'w', (w, d) => {
    k.shade(-w / 2, w / 2, 0, d); const n = 6, p = w / n;
    for (let i = 0; i < n; i++) k.at(-w / 2 + p * (i + 0.5), 0, 0, 0, () => {
      const hw = p / 2 - 0.012; k.box(-hw, 0.08, 0, hw, 2.62, 0.42, S.machine, 0.014); k.box(-hw + 0.03, 0, 0.03, hw - 0.03, 0.09, 0.38, S.bakeliteBlack);
      k.box(-hw + 0.045, 1.14, 0.415, hw - 0.045, 2.54, 0.43, S.bakeliteBlack, 0.004); for (const x of [-hw + 0.03, hw - 0.03]) for (const y of [0.98, 1.6, 2.2, 2.57]) k.turn([[0.012, 0], [0.012, 0.004], [0.007, 0.008], [0, 0.009]], S.brass, x, y, 0.42, 8, Math.PI / 2);
      const L = ['AIR IN', 'AIR OUT', 'WATER', 'SPRING', 'MAINS', 'BATTERY', 'FANS', 'DOORS', 'TUNNEL N', 'TUNNEL S', 'CO2', 'DAMP', 'OIL', 'RPM', 'VOLTS', 'STORES', 'HEAT', 'SURFACE'];
      if (i % 3 === 1) { dial(k, 0, 2.12, 0.43, 0.27, ['', 'WATER', '', '', 'SURFACE', ''][i]!, 0.55); for (const x of [-0.42, 0.42]) dial(k, x * 1.25, 1.62, 0.43, 0.105, L[(i * 3 + (x > 0 ? 1 : 0)) % 18]!, 0.3 + 0.4 * k.rnd()); dial(k, 0, 1.62, 0.43, 0.105, L[(i * 3 + 2) % 18]!, 0.6); }
      else for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) dial(k, (b - 1) * 0.46, 2.22 - a * 0.46, 0.43, a ? 0.12 : 0.165, L[(i * 5 + a * 3 + b) % 18]!, 0.2 + 0.5 * k.rnd());
      for (let q = 0; q < 9; q++) { const x = -0.62 + q * 0.155; jewel(k, x, 1.4, 0.432, [[1, 0.38, 0.07], [0.3, 0.9, 0.25], [1, 0.12, 0.05]][q % 7 === 3 ? 2 : q % 2] as [number, number, number], (q * 5 + i * 3) % 7 < 3); toggle(k, x, 1.27, 0.432, (q + i) % 3 > 0); }
      // sloping desk
      k.add(plate([[0.38, 0.0], [d, 0], [d, 0.74], [d - 0.05, 0.79], [0.4, 0.99]], 2 * hw, 0.006).rotateY(-Math.PI / 2), S.machine, hw, 0, 0); k.box(-hw + 0.1, 0.12, d - 0.004, hw - 0.1, 0.66, d + 0.004, tint(S.machine, 0.86));
      const sl = Math.atan2(0.2, d - 0.45); k.at(0, 0.892, (0.4 + d - 0.05) / 2 + 0.006, 0, () => { // instruments on the slope
        for (let q = 0; q < 6; q++) { const x = -0.6 + q * 0.24; k.add(turn([[0.034, 0], [0.032, 0.008], [0.025, 0.01], [0.024, 0.03], [0, 0.033]], 16), S.bakeliteBlack, x, 0.03, -0.16, 0, sl); k.add(turn([[0.017, 0], [0.017, 0.012], [0, 0.013]], 12), { c: q % 4 === i % 4 ? [1, 0.4, 0.08] : [0.3, 0.06, 0.03], r: 0.25, m: 0, e: q % 4 === i % 4 ? 1.8 : 0 }, x + 0.09, 0.028, -0.16, 0, sl); } for (let q = 0; q < 12; q++) k.box(-0.62 + q * 0.108, -0.014, 0.02, -0.56 + q * 0.108, 0.026, 0.09, q % 5 === 0 ? S.enamelRed : S.china, 0.006);
        if (i % 2) k.at(0.2, -0.045, 0.25, 0, () => k.add(block(-0.2, 0, -0.14, 0.2, 0.02, 0.14, 0.004).rotateX(sl), S.paper));
      });
      k.print(1.1, 0.1, 280, (g, W, HH) => { g.fillStyle = '#17120d'; g.fillRect(0, 0, W, HH); text(g, ['AIR AND FANS', 'WATER AND HEAT', 'POWER', 'DOORS AND TUNNELS', 'SURFACE', 'STORES AND SOULS'][i]!, W / 2, HH * 0.54, HH * 0.62, '#e6d8b2', { spacing: 0.2, max: W * 0.9 }); }, 0, 2.58, 0.433);
    });
    for (const x of [-2.3, 2.4]) k.dish(x, 3.05, 1.25, H, 15, { r: 0.22, reach: 5.6, cut: 0.02 });
    k.box(-w / 2, 2.62, 0.05, w / 2, 2.68, 0.45, S.machine); for (let i = 0; i < 5; i++) books(k, -w / 2 + 0.4 + i * 1.95, -w / 2 + 0.4 + i * 1.95 + 0.5 + 0.2 * (i % 2), 2.68, 0.32, i * 9); plant(k, 2.6, 2.68, 0.25, 0.4, 0);
  });
  if (!k.own.has('chairs')) for (const [z, a] of [[30.3, 0.2], [33.4, -0.15], [36.3, 0.35]] as const) k.at(23.32, F, z, 0, () => chair(k, 0, 0, -Math.PI / 2 + a, S.walnut, { ...S.leather, c: [0.1, 0.035, 0.02] }));
  // logbooks: a desk under a long shelf, one volume for every month
  stand(k, P.logs, 's', (w, d) => {
    k.shade(-w / 2, w / 2, 0, d); k.add(block(-w / 2, 0.74, 0, w / 2, 0.78, d, 0.01), S.walnut); for (const x of [-w / 2 + 0.22, w / 2 - 0.22]) { k.box(x - 0.2, 0.02, 0.05, x + 0.2, 0.74, d - 0.06, S.walnut); for (const y of [0.16, 0.38, 0.6]) { k.box(x - 0.18, y - 0.09, d - 0.062, x + 0.18, y + 0.09, d - 0.05, tint(S.walnut, 1.3)); k.add(new THREE.TorusGeometry(0.022, 0.004, 5, 12, Math.PI), S.brass, x, y, d - 0.046, 0, 0, Math.PI); } }
    openBook(k, 0.1, 0.78, d * 0.52, 0.05, ['14 Mar   Surface: rain, no wind.', '   Periscope clear to the river.', '   412 souls. All accounted.', '   Two births, bunks 3 and 11.', '15 Mar   Fan 2 bearing warm.', '   Greased. Quiet again.', '16 Mar   Children sang at supper.', '   Nobody asked them to stop.', '17 Mar   Spring 41 degrees.', '   Bread rose.']);
    for (let row = 0; row < 3; row++) { const y = 1.28 + row * 0.36; k.box(-w / 2, y - 0.025, 0, w / 2, y, 0.24, S.walnut); for (let i = 0; i < 27; i++) k.many('ledger', (b) => { b.add(plate(rect(0, 0, 0.09, 0.27), 0.2, 0.006), { c: [1, 1, 1], r: 0.6, m: 0, p: 7 }); b.add(plate(rect(0.012, 0.012, 0.078, 0.258), 0.197, 0), S.paper); for (const q of [0.05, 0.21]) b.add(plate(rect(-0.001, q, 0.091, q + 0.008), 0.201, 0), S.brass); }, -w / 2 + 0.06 + i * 0.13 + (i > 13 ? 0.03 : 0), y, 0.02, 0, [[0.16, 0.05, 0.03], [0.05, 0.09, 0.07], [0.08, 0.07, 0.13]][row] as [number, number, number], 0, i === 13 ? -0.16 : 0); }
    for (const q of [-w / 2 + 0.01, w / 2 - 0.01]) k.box(q - 0.015, 1.2, 0, q + 0.015, 2.36, 0.24, S.walnut);
    if (!k.own.has('desk lamps')) k.at(-1.25, 0.78, 0.35, 0, () => { k.turn([[0.08, 0], [0.085, 0.012], [0.02, 0.026], [0.011, 0.05], [0.009, 0.36]], S.brass); k.add(turn([[0.028, 0.12], [0.075, 0.08], [0.125, 0.0]], 24), S.enamelGreen, 0, 0.32, 0.02); k.add(new THREE.SphereGeometry(0.03, 10, 8), S.bulb, 0, 0.35, 0.02); }); k.lamp(-1.25, 1.1, 0.42, 3.2, { reach: 3.2 });
    telephone(k, 1.3, 0.78, 0.4, -0.2); mug(k, 0.62, 0.78, 0.5, [0.45, 0.1, 0.06], 2);
  });
  if (!k.own.has('chairs')) k.at(25.8, F, 38.55, 0, () => chair(k, 0, 0, 0.2, S.walnut, wool(3)));
  // telephone exchange and the repeater of the gallery's board
  stand(k, P.exchange, 's', (w, d) => {
    k.shade(-w / 2, w / 2, 0, d); k.box(-w / 2, 0, 0.05, w / 2, 0.76, d - 0.2, S.walnut, 0.01); k.add(block(-w / 2, 0.76, 0, w / 2, 0.8, d, 0.01), S.walnut);
    k.box(-w / 2 + 0.1, 0.8, 0.02, -0.1, 1.9, 0.36, S.walnut, 0.012); k.box(-w / 2 + 0.17, 0.98, 0.355, -0.17, 1.83, 0.366, S.bakeliteBlack);
    for (let a = 0; a < 7; a++) for (let b = 0; b < 15; b++) k.many('jack', (g) => g.add(turn([[0.013, 0], [0.013, 0.004], [0.006, 0.005], [0.005, 0.001]], 10).rotateX(Math.PI / 2), S.brass), -w / 2 + 0.27 + b * 0.138, 1.08 + a * 0.1, 0.366);
    for (let i = 0; i < 6; i++) { const x = -w / 2 + 0.3 + i * 0.36, x2 = -w / 2 + 0.27 + ((i * 5) % 15) * 0.138, y2 = 1.08 + ((i * 3) % 7) * 0.1; k.pipe([[x, 0.8, 0.6], [x + 0.02, 0.96, 0.62], [(x + x2) / 2, 0.99, 0.56], [x2, y2 - 0.04, 0.45], [x2, y2, 0.37]], 0.006, [S.enamelRed, S.rubber, S.glossGreen][i % 3]!, 0.12, 6); }
    // repeater: six flaps
    k.box(0.1, 0.8, 0.02, w / 2 - 0.08, 2.05, 0.26, S.greyPaint, 0.012); k.print(w / 2 - 0.26, 1.13, 260, (g, W, HH) => { g.fillStyle = '#151310'; g.fillRect(0, 0, W, HH); text(g, 'REPEATER: COMMAND GALLERY', W / 2, HH * 0.07, HH * 0.045, '#d8c9a4', { max: W * 0.9 }); (['MERIDIAN|RUNNING', 'VESPER|RUNNING', 'HALCYON|RUNNING', 'BLAST DOORS|OPEN', 'GARDEN DOOR|HIDDEN', 'SOULS|412'] as const).forEach((q, i) => { const [a, b] = q.split('|') as [string, string], y = HH * (0.15 + i * 0.14); g.fillStyle = '#25211b'; g.fillRect(W * 0.05, y, W * 0.9, HH * 0.115); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(W * 0.05, y + HH * 0.056, W * 0.9, 2); text(g, a, W * 0.08, y + HH * 0.06, HH * 0.05, '#d8c9a4', { align: 'left', max: W * 0.42 }); text(g, b, W * 0.92, y + HH * 0.06, HH * 0.055, i < 4 ? '#e9b04a' : '#d8c9a4', { align: 'right', max: W * 0.4 }); }); }, (0.1 + w / 2 - 0.08) / 2, 1.42, 0.263, 0, 0, 0, undefined, { r: 0.35 });
    // speaking tubes to the gallery above
    for (const [x, c] of [[0.3, S.copper], [0.55, S.brass]] as const) { k.pipe([[x, 2.05, 0.12], [x, H - 0.7, 0.12], [x, H - 0.3, 0.02]], 0.03, c, 0.2, 12); }
    telephone(k, 0.6, 0.8, 0.5, 0.2); openBook(k, 1.6, 0.8, 0.5, -0.1, ['20.10  Gallery: all lines run', '20.25  Garden wants light', '20.40  Kitchen: bread is up', '20.55  Gallery: good night']);
    k.dish(-0.9, 2.2, 0.75, H, 12, { r: 0.18, reach: 6.5, cut: 0.1 });
  });
  if (!k.own.has('chairs')) k.at(33.6, F, 38.35, 0, () => chair(k, 0, 0, 0.1, S.walnut, wool(1)));
  // periscope: up through forty fathoms of rock to a grating by the river
  { const [x, z, q] = ROUND.command.periscope; k.at(x, F, z, 0, () => {
    k.shade(-q, q, -q, q, 0.8); k.turn([[q, 0], [q, 0.1], [q - 0.03, 0.125], [0, 0.125]], S.galv, 0, 0, 0, 40); k.turn([[0.3, 0.125], [0.3, 0.14], [0.17, 0.17], [0.13, 0.2]], S.greyPaint, 0, 0, 0, 28);
    k.turn([[0.105, 0.2], [0.105, 1.22], [0.13, 1.24], [0.13, 1.3]], S.satin, 0, 0, 0, 28); k.turn([[0.17, 1.28], [0.2, 1.31], [0.2, 1.78], [0.17, 1.82], [0.115, 1.86], [0.115, H + 0.02]], S.machine, 0, 0, 0, 32); for (const y of [2.3, 3.2, 4.2]) k.turn([[0.115, 0], [0.145, 0.005], [0.145, 0.05], [0.115, 0.055]], S.brass, 0, y, 0, 28);
    k.turn([[0.3, 0], [0.3, 0.05], [0.12, 0.08]], S.greyPaint, 0, H - 0.08, 0, 28);
    k.at(0, 1.56, 0, Math.PI * 0.82, () => { // eyepiece toward the room, handles folded down
      k.box(-0.13, -0.11, 0.12, 0.13, 0.12, 0.27, S.machine, 0.02); for (const s of [-1, 1]) { k.turn([[0.036, 0], [0.038, 0.05], [0.047, 0.055], [0.047, 0.09], [0.03, 0.092], [0.026, 0.06]], S.rubber, s * 0.055, 0.03, 0.27, 18, Math.PI / 2); k.add(turn([[0.026, 0], [0, 0]], 14).rotateX(Math.PI / 2), { c: [0.6, 0.78, 0.9], r: 0.05, m: 0, e: 0.5 }, s * 0.055, 0.03, 0.33); k.pipe([[s * 0.19, -0.12, 0.05], [s * 0.34, -0.12, 0.08], [s * 0.42, -0.2, 0.1]], 0.02, S.galv, 0.06); k.rod([s * 0.42, -0.2, 0.1], [s * 0.42, -0.36, 0.1], 0.027, S.rubber, 12); }
      k.print(0.2, 0.06, 500, (g, w, h) => { g.fillStyle = '#b58a3c'; g.fillRect(0, 0, w, h); text(g, 'SURFACE  +0', w / 2, h / 2, h * 0.6, '#1a140a', { max: w * 0.9 }); }, 0, -0.06, 0.272); wheel(k, 0.26, 0.02, 0.0, 0.07, S.bakelite, Math.PI / 2);
    });
    k.print(1.25, 0.16, 300, (g, w, h) => { for (let i = 0; i < 36; i++) { g.fillStyle = '#d8c9a4'; g.fillRect((w * i) / 36, 0, 2, h * (i % 3 ? 0.3 : 0.55)); } ['N', 'E', 'S', 'W'].forEach((s, i) => text(g, s, w * (0.125 + i * 0.25), h * 0.72, h * 0.5, '#d8c9a4', {})); }, 0, 0.127, q * 0.55, 0, -Math.PI / 2);
  }); k.at(x, F, z, 0, () => { k.dish(-0.55, 3.0, 1.0, H, 15, { r: 0.22, reach: 7, cut: 0.08 }); }); }
  onWall(k, 'command', 'n', (sg) => {
    k.at(sg * 35.2, 0, 0, 0, () => { k.print(2.6, 1.7, 190, periscopeView, 0, 1.95, 0.012, 0, 0, 0, undefined, { r: 0.6 }); k.box(-1.36, 1.06, 0, 1.36, 1.1, 0.03, S.walnut); k.box(-1.36, 2.8, 0, 1.36, 2.84, 0.03, S.walnut); for (const x of [-1.34, 1.34]) k.box(x - 0.02, 1.08, 0, x + 0.02, 2.82, 0.03, S.walnut); });
    k.stencil('WHAT THE PERISCOPE SEES', 2.4, 0.15, sg * 35.2, 2.98, 0.004, 0, '#cbbb93');
  });
  stand(k, P.roster, 'n', (w, d) => { k.shade(-w / 2, w / 2, 0, d); for (let i = 0; i < 6; i++) locker(k, -w / 2 + 0.22 + i * 0.43, i === 3 ? S.olive : S.greyPaint, 1.8, 0.42, 0.45, ['A. BERG', 'OSEI', 'MARSH', 'KEYS', 'I. FAN', 'OTTO'][i]); folded(k, 0.4, 1.8, 0.24, 0.4, 0.34, 2, wool(1)); });
  if (!VILLAGE) onWall(k, 'command', 'n', (sg) => k.at(sg * 29.62, 1.72, 0, 0, () => falloutBoard(k)));
  onWall(k, 'command', 'n', (sg) => { [[31.0, 21, 10, 'DEEP'], [31.72, 21, 10, 'SURFACE'], [32.44, 14, 10, 'ELSEWHERE']].forEach(([x, h, m, n]) => clock(k, sg * (x as number), 2.75, 0.27, h as number, m as number, n as string)); });
  stand(k, P.east, 'e', (w, d) => { const ys = rack(k, w, d, 2.1, 5, S.walnut, 0.14, S.walnut); for (const [i, y] of ys.entries()) for (let j = 0; j < 9; j++) if ((i * 7 + j) % 5) k.many('chart', (b) => { b.add(rod([0, 0, 0.01], [0, 0, d - 0.03], 0.036, 12), S.paper); b.add(rod([0, 0, d - 0.032], [0, 0, d - 0.028], 0.015, 10), { c: [0.05, 0.04, 0.03], r: 1, m: 0 }); }, -w / 2 + 0.2 + j * 0.3, y + 0.04, 0, 0, [1, 0.96 - 0.05 * (j % 3), 0.9 - 0.08 * (j % 3)]); });
  onWall(k, 'command', 'e', (sg) => { k.at(sg * 34.0, 0, 0.02, 0, () => leaf(k, 1.44, 2.16, false)); if (!k.own.has('plan')) k.at(sg * 29.6, 0, 0, 0, () => { framed(k, 1.5, 2.0, 250, refugePlan('command'), 0, 1.75); }); });
  onWall(k, 'command', 's', (sg) => { k.at(sg * (29.8 + 1.1 + 0.03), 0, 0, 0, () => k.at(-1.1, 0, 0.02, 0, () => leaf(k, 1.08, 2.46, true))); k.at(sg * (29.8 - 1.1 - 0.03), 0, 0.02, 0, () => leaf(k, 1.08, 2.46, true)); });
  k.at(r.x0, F + H - 0.62, 27.4, 0, () => tray(k, r.x1 - r.x0, 0.42, 0.62, 8)); k.at(r.x1 - 0.1, F + 3.3, r.z1, Math.PI / 2, () => k.at(0, 0, -0.3, 0, () => tray(k, r.z1 - r.z0, 0.3, H - 3.3, 5)));
}
/** The view that is pinned up for everybody who has not had their turn: rooftops, the river, first light. */
export const periscopeView: Draw = (g, w, h) => {
  g.fillStyle = '#14110d'; g.fillRect(0, 0, w, h); g.save(); g.beginPath(); g.arc(w * 0.5, h * 0.5, h * 0.46, 0, 7); g.clip();
  const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#5d7383'); l.addColorStop(0.45, '#c8a983'); l.addColorStop(0.58, '#e2bd86'); g.fillStyle = l; g.fillRect(0, 0, w, h);
  let s = 41; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const [y, c, m] of [[0.56, '#8b8378', 0.09], [0.62, '#625c53', 0.13], [0.7, '#37332d', 0.17]] as const) { let x = 0; g.fillStyle = c; while (x < w) { const bw = w * (0.02 + 0.045 * r()), bh = h * m * (0.4 + r()); g.fillRect(x, h * y - bh, bw + 1, h); if (r() > 0.6) { g.beginPath(); g.moveTo(x, h * y - bh); g.lineTo(x + bw / 2, h * y - bh - h * 0.05); g.lineTo(x + bw, h * y - bh); g.fill(); } if (r() > 0.7) g.fillRect(x + bw * 0.6, h * y - bh - h * 0.05, bw * 0.16, h * 0.06); x += bw; } }
  g.fillStyle = '#c4a67d'; g.beginPath(); g.moveTo(w * 0.35, h); g.lineTo(w * 0.47, h * 0.74); g.lineTo(w * 0.55, h * 0.74); g.lineTo(w * 0.72, h); g.fill(); g.strokeStyle = '#2a2620'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.4, h * 0.84); g.quadraticCurveTo(w * 0.53, h * 0.77, w * 0.66, h * 0.84); g.stroke();
  g.strokeStyle = 'rgba(20,16,10,0.75)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); for (let i = -9; i <= 9; i++) { g.moveTo(w / 2 + i * h * 0.045, h * 0.488); g.lineTo(w / 2 + i * h * 0.045, h * 0.512); } g.stroke(); g.restore();
  text(g, 'BEARING 074', w * 0.12, h * 0.1, h * 0.042, '#cbbb93', { weight: 500 }); text(g, '06.12', w * 0.88, h * 0.1, h * 0.042, '#cbbb93', { weight: 500 }); text(g, 'RAIN, CLEARING', w * 0.88, h * 0.92, h * 0.036, '#cbbb93', { weight: 500, max: w * 0.2 }); wear(g, w, h, 0.05, 3);
};

// ---- radio room ----------------------------------------------------------------------------------------------------------------
/** Grey receiver: tuning drum, dials, speaker cloth, a warm scale. */
export function receiver(k: Kit, w: number, h: number, d: number, seed: number, s: Surf): void {
  k.box(-w / 2, 0.012, 0, w / 2, h, d, s, 0.014); k.box(-w / 2 + 0.018, 0.03, d - 0.002, w / 2 - 0.018, h - 0.018, d + 0.006, tint(s, 1.12), 0.004); for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const q of [0.07, h - 0.05]) k.turn([[0.008, 0], [0.008, 0.003], [0, 0.005]], S.galv, x, q, d + 0.006, 8, Math.PI / 2);
  const sw = w * 0.42, sy = h * 0.66; k.box(-sw / 2 - 0.012, sy - 0.05, d + 0.004, sw / 2 + 0.012, sy + 0.05, d + 0.012, S.bakeliteBlack, 0.004);
  k.print(sw, 0.085, 420, (g, W, H) => { const l = g.createLinearGradient(0, 0, 0, H); l.addColorStop(0, '#f4c877'); l.addColorStop(1, '#d08b34'); g.fillStyle = l; g.fillRect(0, 0, W, H); g.fillStyle = '#2a1605'; for (let i = 0; i <= 50; i++) g.fillRect(W * (0.03 + 0.0188 * i), H * 0.2, 1.4, H * (i % 5 ? 0.2 : 0.38)); for (let i = 0; i <= 5; i++) text(g, String(3 + i * 3), W * (0.05 + 0.18 * i), H * 0.76, H * 0.25, '#2a1605', { spacing: 0 }); g.fillStyle = '#a5200c'; g.fillRect(W * (0.2 + 0.6 * Math.abs(Math.sin(seed * 3))), 0, 2.4, H); }, 0, sy, d + 0.0135, 0, 0, 0, undefined, { e: 0.55, r: 0.3, c: [1, 0.78, 0.5] });
  knob(k, 0, h * 0.33, d + 0.006, 0.05); for (const x of [-0.36, 0.36]) { knob(k, x * w, h * 0.36, d + 0.006, 0.027); knob(k, x * w, h * 0.2, d + 0.006, 0.02); } for (const x of [-0.2, 0.2]) knob(k, x * w, h * 0.24, d + 0.006, 0.022);
  dial(k, -w * 0.36, h * 0.74, d + 0.006, 0.045, 'S', 0.3 + 0.3 * Math.abs(Math.sin(seed)), S.bakeliteBlack); k.turn([[0.055, 0], [0.058, 0.006], [0.05, 0.01], [0, 0.007]], S.bakeliteBlack, w * 0.36, h * 0.74, d + 0.006, 20, Math.PI / 2); for (let i = 0; i < 4; i++) k.box(w * 0.36 - 0.04, h * 0.74 - 0.03 + i * 0.018, d + 0.014, w * 0.36 + 0.04, h * 0.74 - 0.024 + i * 0.018, d + 0.018, S.galv, 0.001);
  jewel(k, w * 0.2, h * 0.4, d + 0.006, [1, 0.3, 0.05], seed % 2 === 0); toggle(k, -w * 0.2, h * 0.4, d + 0.006, seed % 2 === 0);
}
export function headphones(k: Kit, x: number, y: number, z: number, ry: number): void {
  k.at(x, y, z, ry, () => { for (const s of [-1, 1]) { k.turn([[0.02, 0], [0.043, 0.004], [0.045, 0.022], [0.034, 0.03], [0, 0.032]], S.bakeliteBlack, s * 0.085, 0, 0.0, 18); k.turn([[0.03, 0.029], [0.043, 0.032], [0.036, 0.046], [0.02, 0.04]], S.leather, s * 0.085, 0, 0, 16); } k.add(new THREE.TorusGeometry(0.085, 0.006, 6, 22, Math.PI).scale(1, 1.15, 1.6).rotateX(-1.35), S.leather, 0, 0.02, 0); k.pipe([[0.085, 0.01, 0.04], [0.14, 0.006, 0.1], [0.05, 0.006, 0.17], [-0.12, 0.006, 0.15]], 0.0045, S.rubber, 0.06, 6); });
}
export function radio(k: Kit): void {
  const r = ROOMS.radio, H = r.h, P = FURN.radio;
  shell(k, 'radio', { dado: [0.98, S.glossGreen], beams: 'z', pitch: 2.8 });
  stand(k, P.sets, 'n', (w, d) => {
    k.shade(-w / 2, w / 2, 0, d); k.add(block(-w / 2, 0.72, 0, w / 2, 0.765, d, 0.012), S.timber); for (let i = 0; i <= 5; i++) { const x = -w / 2 + 0.06 + (i * (w - 0.12)) / 5; k.box(x - 0.03, 0, 0.04, x + 0.03, 0.72, d - 0.06, S.timberV); } k.box(-w / 2, 1.5, 0, w / 2, 1.53, 0.42, S.timber);
    const y = 0.765; k.at(-3.2, y, 0.04, 0, () => receiver(k, 0.72, 0.62, 0.4, 2, S.greyPaint)); k.at(-2.4, y, 0.04, 0, () => receiver(k, 0.7, 0.44, 0.38, 3, S.machine)); k.at(-1.55, y, 0.04, 0, () => receiver(k, 0.84, 0.64, 0.42, 4, S.greyPaint)); k.at(0.1, y, 0.04, 0, () => receiver(k, 0.72, 0.5, 0.4, 6, S.olive)); k.at(0.95, y, 0.04, 0, () => receiver(k, 0.8, 0.66, 0.42, 5, S.greyPaint)); k.at(-2.4, 1.53, 0.0, 0, () => receiver(k, 0.66, 0.4, 0.36, 8, S.machine)); k.at(-0.4, 1.53, 0, 0, () => receiver(k, 0.8, 0.42, 0.36, 9, S.greyPaint)); k.at(1.6, 1.53, 0, 0, () => receiver(k, 0.66, 0.42, 0.36, 10, S.olive));
    // the wireless everybody listens to: walnut and cloth
    k.at(2.35, y, 0.03, 0, () => { k.add(plate([[-0.3, 0], [0.3, 0], [0.3, 0.3], [0.2, 0.44], [0, 0.49], [-0.2, 0.44], [-0.3, 0.3]], 0.3, 0.012), S.walnut); k.add(plate([[-0.22, 0.17], [0.22, 0.17], [0.21, 0.31], [0.13, 0.39], [0, 0.42], [-0.13, 0.39], [-0.21, 0.31]], 0.004, 0), { c: [0.42, 0.29, 0.13], r: 0.95, m: 0, p: 7 }, 0, 0, 0.299); for (const x of [-0.1, 0, 0.1]) k.box(x - 0.008, 0.16, 0.298, x + 0.008, 0.42, 0.312, S.walnut); k.add(block(-0.1, 0.07, 0.296, 0.1, 0.125, 0.306, 0.004), { c: [1, 0.62, 0.25], r: 0.3, m: 0, e: 1.5 }); for (const x of [-0.2, 0.2]) knob(k, x, 0.095, 0.302, 0.024); });
    headphones(k, -2.45, y + 0.002, 0.68, 0.3); headphones(k, 0.35, y + 0.002, 0.7, -0.4); for (const x of [-1.7, 1.2]) { k.rod([x, 1.5, 0.4], [x, 1.42, 0.42], 0.005, S.brass); k.at(x, 1.33, 0.43, 0, () => { k.add(new THREE.TorusGeometry(0.085, 0.007, 6, 20, Math.PI), S.leather, 0, 0, 0); for (const s of [-1, 1]) k.turn([[0, -0.016], [0.042, -0.014], [0.044, 0.012], [0.03, 0.02], [0, 0.02]], S.bakeliteBlack, s * 0.088, -0.015, 0, 16, 0, Math.PI / 2); }); }
    k.at(-1.5, y, 0.68, 0.1, () => { k.add(block(-0.07, 0, -0.1, 0.07, 0.016, 0.1, 0.005), S.walnut); k.rod([0, 0.045, -0.07], [0, 0.04, 0.07], 0.007, S.brass); k.rod([-0.03, 0.035, 0], [0.03, 0.035, 0], 0.006, S.brass); k.turn([[0.014, 0.0], [0.02, 0.008], [0, 0.014]], S.bakeliteBlack, 0, 0.044, 0.07, 14); }); // key
    k.at(-0.75, y, 0.62, 0, () => { k.turn([[0.075, 0], [0.08, 0.014], [0.012, 0.03], [0.011, 0.24]], S.galv); k.turn([[0, -0.035], [0.03, -0.03], [0.04, 0], [0.034, 0.03], [0, 0.036]], S.galv, 0, 0.29, 0, 16, 0.35); });
    openBook(k, -0.2, y, 0.68, 0.06, ['04.40  Low Tide: 60, all well', '05.10  Elsewhere: dog found', '05.15  Quiet Harbor: no change', '05.50  Hollow Bay asks for yeast', '06.00  Bells, very faint', '06.12  Rain. Clearing.', '06.30  Music, then nothing', '07.00  Good morning, all']);
    k.flat(0.21, 0.28, 380, sheetOfPaper('CALL SIGNS', ['Lamp|Low Tide', 'Heron|Quiet Harbor', 'Otter|Hollow Bay', 'Thimble|High Moor', 'We are|Cellar']), -2.95, y + 0.003, 0.7, 0.2); mug(k, 1.75, y, 0.62, [0.1, 0.16, 0.22], 0.6); mug(k, -0.98, y, 0.76, [0.5, 0.46, 0.38], 2.6);
    for (let i = 0; i < 9; i++) k.many('valve', (b) => { b.add(turn([[0, 0], [0.018, 0], [0.018, 0.022], [0.015, 0.024]], 12), S.bakelite); b.add(turn([[0.016, 0.022], [0.021, 0.045], [0.02, 0.07], [0.008, 0.088], [0, 0.09]], 12), { c: [1, 0.62, 0.3], r: 0.08, m: 0, e: 0.55 }); }, 2.1 + (i % 5) * 0.075, 1.53, 0.12 + 0.12 * Math.floor(i / 5));
    k.dish(-2.0, 1.95, 0.85, H, 8, { r: 0.17, reach: 4.4 }); k.dish(0.9, 1.95, 0.85, H, 8, { r: 0.17, reach: 4.4 });
  });
  for (const [x, z] of [ROUND.radio.chair0, ROUND.radio.chair1]) k.at(x, F, z, 0, () => chair(k, 0, 0, Math.PI + 0.3 * Math.sin(x), S.walnut, { ...S.leather, c: [0.1, 0.035, 0.02] }));
  k.at(23.6, F, 21.95, 0, () => { k.at(0, 0.6, 0.24, 0, () => folded(k, 0, 0.24, 0, 0.36, 0.05, 1, wool(5))); });
  stand(k, P.files, 'e', (w, d) => { k.shade(-w / 2, w / 2, 0, d); for (let i = 0; i < 6; i++) k.at(-w / 2 + 0.265 + i * 0.53, 0, 0, 0, () => { k.box(-0.255, 0.02, 0, 0.255, 1.36, d - 0.03, S.olive, 0.01); for (let q = 0; q < 4; q++) { k.box(-0.235, 0.06 + q * 0.325, d - 0.034, 0.235, 0.365 + q * 0.325, d - 0.015, tint(S.olive, 1.12), 0.006); k.pipe([[-0.05, 0.2 + q * 0.325, d - 0.016], [-0.05, 0.2 + q * 0.325, d + 0.012], [0.05, 0.2 + q * 0.325, d + 0.012], [0.05, 0.2 + q * 0.325, d - 0.016]], 0.005, S.brass, 0.01, 6); k.box(-0.04, 0.27 + q * 0.325, d - 0.016, 0.04, 0.31 + q * 0.325, d - 0.012, S.paper, 0.001); } }); plant(k, -1.2, 1.36, 0.28, 0.42, 1); bottle(k, 0.5, 1.36, 0.25, [0.1, 0.2, 0.06]); books(k, 0.8, 1.4, 1.36, 0.34, 4); });
  onWall(k, 'radio', 'w', (sg) => { k.at(sg * 23.4, 0, 0, 0, () => { framed(k, 1.9, 1.25, 260, aerials, 0, 1.75); }); k.cage(sg * 21.4, 2.2, 0, 3.5, { reach: 4 }); });
  onWall(k, 'radio', 's', (sg) => { doorSignIn(k, sg * 23.4); k.at(sg * 27, 0, 0, 0, () => { k.add(block(-1.75, 0.88, 0, 1.75, 0.92, 0.36, 0.01), S.timber); telephone(k, 1.2, 0.92, 0.2, 0.3); mug(k, 0.6, 0.92, 0.2, [0.45, 0.1, 0.06], 1); folded(k, -1.2, 0.92, 0.18, 0.3, 0.24, 2, wool(4)); }); k.at(sg * 22.15, 0, 0, 0, () => { coat(k, 0, 1.85, 0.0, wool(7), 0.95); }); });
  k.dish(26.6, F + 2.3, 24.3, F + H, 7, { reach: 5.4 });
  k.at(r.x0, F + H - 0.4, 21.6, 0, () => tray(k, r.x1 - r.x0, 0.3, 0.4, 6));
}
const doorSignIn = (k: Kit, x: number): void => k.stencil('QUIET: LISTENING', 1.5, 0.15, x, 2.36, 0.004);
const aerials: Draw = (g, w, h) => { g.fillStyle = '#1e2a30'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(216,201,164,0.75)'; g.lineWidth = 1.4; const cx = w * 0.42, cy = h * 0.55; for (let i = 1; i < 6; i++) { g.beginPath(); g.arc(cx, cy, h * 0.085 * i, 0, 7); g.stroke(); } for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; g.beginPath(); g.moveTo(cx + Math.cos(a) * h * 0.06, cy + Math.sin(a) * h * 0.06); g.lineTo(cx + Math.cos(a) * h * 0.43, cy + Math.sin(a) * h * 0.43); g.stroke(); } text(g, 'WHO WE CAN HEAR', w * 0.5, h * 0.07, h * 0.065, '#e6d8b2', { spacing: 0.14 }); ([['LOW TIDE', 0.32, 0.5], ['QUIET HARBOR', 0.36, 2.1], ['HOLLOW BAY', 0.27, 3.4], ['HIGH MOOR', 0.4, 4.4], ['ELSEWHERE', 0.41, 5.7]] as const).forEach(([n, q, a]) => { const x = cx + Math.cos(a) * h * q, y = cy + Math.sin(a) * h * q; g.fillStyle = '#e08a3a'; g.beginPath(); g.arc(x, y, h * 0.014, 0, 7); g.fill(); text(g, n, x + h * 0.025, y, h * 0.036, '#e6d8b2', { align: 'left', weight: 500 }); }); };
