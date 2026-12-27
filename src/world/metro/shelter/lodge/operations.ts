import * as THREE from 'three';
import { METRO_NETWORK } from '../../../../metro/network';
import { S, block, plate, rod, turn } from '../bag';
import { FURN, ROOMS, ROUND } from '../plan';
import { rng } from '../../../concourse/geo';
import * as analog from '../rooms/command';
import { cityMap, headphones, periscopeView, receiver } from '../rooms/command';
import { refugePlan, stand } from '../rooms/entrance';
import { F, crayon, rug, sheetOfPaper, type Draw, type P3 } from '../rooms/kit';
import { mug, plant } from '../rooms/props';
import { onWall, shell } from '../rooms/shell';
import { COOL, G, LAMP, MOOD } from './finish';
import { banker, dress, sconce, type Lodge } from './kit';
import { MORE } from './patterns';
import { corkboard, leatherChair } from './props';
import { falloutScreen } from '../backstory';

// ---- the command centre: the old guard -------------------------------------------------------------------------------------------------
export function command(k: Lodge): void {
  const P = FURN.command; k.mood = MOOD.command; k.with('chairs', 'trays', 'rug', 'plan', 'desk lamps'); analog.command(k); dress(k, 'command'); k.glows.push({ a: [24, F + 3.7, 28], b: [35.6, F + 3.7, 28], color: LAMP, power: 10, reach: 4 }, { a: [24, F + 3.7, 38.4], b: [35.6, F + 3.7, 38.4], color: LAMP, power: 10, reach: 4 });
  k.flat(7.4, 5.0, 100, rug('#24402c', '#cdb684', '#7a2c18', '#141a14'), 29.8, F + 0.006, 33.0);
  for (const [z, a] of [[30.3, 0.2], [33.4, -0.15], [36.3, 0.35]] as const) k.at(23.42, F, z, 0, () => leatherChair(k, 0, 0, -Math.PI / 2 + a));
  k.at(25.8, F, 38.5, 0, () => leatherChair(k, 0, 0, 0.2)); k.at(33.6, F, 38.35, 0, () => leatherChair(k, 0, 0, 0.12)); k.at(36.2, F, 38.3, 0, () => leatherChair(k, 0, 0, -0.35, G.leatherDark));
  // a banker's lamp at every station
  stand(k, P.gauges, 'w', (w, d) => { for (const [x, p] of [[-w / 2 + 1.7, 3.4], [0, 3.4], [w / 2 - 1.7, 3.4]] as const) { k.box(x - 0.17, 0.93, 0.44, x + 0.17, 0.965, 0.72, G.darkS); banker(k, x, 0.965, 0.58, 0, p); } k.box(-w / 2, 0.98, d - 1.0, w / 2, 1.01, d - 0.9, G.darkS); });
  stand(k, P.logs, 's', () => banker(k, -1.25, 0.78, 0.36, 0.1)); stand(k, P.exchange, 's', () => { banker(k, -2.2, 0.8, 0.62, 0, 0); banker(k, 1.05, 0.8, 0.6, -0.15, 0); });
  // cork: the city by day, by night, and what the children think of it
  const map = (u: number, v: number, s: number): Draw => (g, w, h) => { g.save(); g.translate(-u * w * s, -v * h * s); cityMap(g, w * s, h * s); g.restore(); g.strokeStyle = 'rgba(0,0,0,0.4)'; g.strokeRect(0.5, 0.5, w - 1, h - 1); };
  onWall(k, 'command', 'e', (sg) => k.at(sg * 29.65, 0, 0, 0, () => {
    corkboard(k, 3.6, 1.7, 2.12, [[map(0.22, 0.14, 2), 1.35, 0.95, -0.95, 0.24], [refugePlan('command'), 0.66, 0.9, 0.22, 0.28], [map(0.5, 0.3, 3), 0.8, 0.62, 1.1, 0.4], [sheetOfPaper('PATROLS', ['Orchard St|2 out', 'Bellfield|1 out', 'High Moor|by phone', 'All back|by 19.00'], { hand: true }), 0.3, 0.38, -0.02, -0.55], [sheetOfPaper('WATCH', ['Days|Berg', 'Late|Osei', 'Night|I. Fan', 'Tea|everyone']), 0.3, 0.4, 0.42, -0.55], [periscopeView, 0.62, 0.42, 1.08, -0.22], [crayon(1), 0.36, 0.26, 1.42, -0.62], [sheetOfPaper('RAIN GAUGE', ['Mon|4 mm', 'Tue|11 mm', 'Wed|none!', 'Thu|2 mm']), 0.26, 0.34, 0.88, -0.63], [sheetOfPaper('CIPHER', ['ask Marsh'], { hand: true, paper: '#cdb98c' }), 0.24, 0.17, -1.55, -0.45], [map(0.1, 0.4, 3), 0.7, 0.46, -0.72, -0.56]], [[-1.2, 0.32], [-0.62, 0.05], [1.0, 0.42], [1.3, 0.22], [-0.55, -0.5]], G.darkS); k.glow(3.4, 1.4, 0, 2.5, 0.05, 0.16); for (const s of [-1, 1]) sconce(k, s * 2.25, 2.1, s < 0 ? 3 : 0, 4.5);
  }));
  onWall(k, 'command', 's', (sg) => k.at(sg * 34.8, 0, 0, 0, () => corkboard(k, 4.7, 1.15, 2.98, [[map(0.0, 0.1, 1.6), 1.7, 0.95, -1.3, 0], [map(0.3, 0.2, 2.6), 1.2, 0.85, 0.3, 0.05], [sheetOfPaper('STATIONS ANSWERING', ['Low Tide|yes', 'Quiet Harbor|yes', 'Hollow Bay|yes', 'High Moor|faint', 'Elsewhere|sometimes']), 0.4, 0.52, 1.25, 0.1], [crayon(4), 0.36, 0.26, 1.75, 0.25], [sheetOfPaper('GOOD NEWS', ['Bells heard, 06.00', 'Rain is only rain', 'Two births'], { hand: true }), 0.34, 0.3, 1.8, -0.2]], [[-1.8, 0.2], [-1.0, -0.15], [0.1, 0.2], [0.7, -0.1]], G.darkS)));
  onWall(k, 'command', 's', (sg) => { for (const x of [23.0, 37.72]) k.at(sg * x, 0, 0, 0, () => sconce(k, 0, 2.05)); }); onWall(k, 'command', 'w', (sg) => { for (const z of [27.6, 39.0]) k.at(sg * z, 0, 0, 0, () => sconce(k, 0, 2.05, 0)); });
  k.at(37.2, F, 27.3, 0, () => plant(k, 0, 0, 0, 1.6, 0, G.leatherDark)); k.at(21.98, F, 27.4, 0, () => plant(k, 0, 0, 0, 1.4, 1, G.leatherDark));
}

// ---- the war room, 2035 ----------------------------------------------------------------------------------------------------------------
const FONT = '"SF Pro Display", "Helvetica Neue", Arial, sans-serif', HUE = { meridian: '#5aa9ff', vesper: '#3fd0a0', halcyon: '#ff8a72' } as const, ICE = '#cfe3f7', DIM = '#5d7488', BG = '#050a10';
const tx = (g: CanvasRenderingContext2D, s: string, x: number, y: number, p: number, c = ICE, a: CanvasTextAlign = 'left', w = 500): void => { g.font = `${w} ${p}px ${FONT}`; g.letterSpacing = `${p * 0.03}px`; g.fillStyle = c; g.textAlign = a; g.textBaseline = 'middle'; g.fillText(s, x, y); };
type Line = keyof typeof HUE;
/** The three lines as they run on the plotting table's survey map next door; t from -1 to 1 through the interchange, result 0..1. */
const DIR = { meridian: [0.02, 0.46, 0.35], vesper: [0.44, 0.03, -0.3], halcyon: [0.37, 0.3, 0.2] } as const;
const along = (id: Line, t: number): [number, number] => { const [dx, dy, b] = DIR[id]; return [0.5 + dx * t + 0.05 * b * Math.sin(t * 5), 0.46 + dy * t * (t > 0 ? 0.72 : 0.88) + 0.09 * b * Math.sin(t * 3.4) * (id === 'vesper' ? 1 : 0.4)]; };
const SHORE = (x: number): number => 0.8 + 0.075 * Math.sin(x * 5.2) + 0.03 * Math.sin(x * 17), RIVER = (y: number): number => 0.36 + 0.07 * Math.sin(y * 4.6) + 0.02 * Math.sin(y * 13);
const nightMap = (labels: boolean): Draw => (g, w, h) => {
  const r = rng(5); g.fillStyle = BG; g.fillRect(0, 0, w, h); const l = g.createRadialGradient(w * 0.5, h * 0.46, 0, w * 0.5, h * 0.46, w * 0.5); l.addColorStop(0, '#0d2033'); l.addColorStop(1, 'rgba(5,10,16,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 78; i++) for (let j = 0; j < 40; j++) { const x = (i + 0.5) / 78, y = (j + 0.5) / 40, d = Math.hypot((x - 0.5) * 1.6, y - 0.46), q = r(); if (q < d * 1.2 || y > SHORE(x) - 0.03 || Math.abs(x - RIVER(y)) < 0.018) continue; g.save(); g.translate(x * w, y * h); g.rotate(0.12 + 0.35 * Math.sin(x * 4 + y * 3)); g.fillStyle = `rgba(96,150,200,${(0.1 + 0.26 * r()).toFixed(2)})`; g.fillRect((-w / 78) * 0.36, (-h / 40) * 0.34, (w / 78) * (0.5 + 0.22 * r()), (h / 40) * (0.44 + 0.24 * r())); g.restore(); }
  g.fillStyle = '#0a2233'; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 80; i++) g.lineTo((w * i) / 80, SHORE(i / 80) * h); g.lineTo(w, h); g.fill(); g.strokeStyle = '#0a2233'; g.lineWidth = w * 0.016; g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(RIVER(i / 40) * w, (h * i * 0.9) / 40); g.stroke(); g.strokeStyle = 'rgba(110,170,215,0.5)'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 80; i++) g.lineTo((w * i) / 80, SHORE(i / 80) * h); g.stroke();
  g.strokeStyle = 'rgba(120,170,210,0.12)'; for (let i = 1; i < 12; i++) { g.beginPath(); g.moveTo((w * i) / 12, 0); g.lineTo((w * i) / 12, h); g.stroke(); } for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (h * i) / 6); g.lineTo(w, (h * i) / 6); g.stroke(); }
  for (const id of ['meridian', 'vesper', 'halcyon'] as const) { g.strokeStyle = HUE[id]; g.globalAlpha = 0.5; g.lineWidth = h * 0.012; g.lineJoin = 'round'; g.beginPath(); for (let i = -40; i <= 40; i++) { const [x, y] = along(id, i / 40); g.lineTo(x * w, y * h); } g.stroke(); g.globalAlpha = 1; METRO_NETWORK[id].stations.forEach((n, i) => { if (i === 4) return; const [x, y] = along(id, (i - 4) / 4); g.fillStyle = BG; g.strokeStyle = HUE[id]; g.lineWidth = h * 0.006; g.beginPath(); g.arc(x * w, y * h, h * 0.013, 0, 7); g.fill(); g.stroke(); if (labels) { const near = Math.abs(i - 4) < 2; if (id === 'vesper') tx(g, n, x * w, y * h - h * (0.045 + 0.035 * (i % 2)), h * 0.027, '#9db6cc', i < 1 ? 'left' : i > 7 ? 'right' : 'center'); else if (near) void 0; else if (id === 'halcyon') tx(g, n, x * w + h * 0.012, y * h + h * 0.045, h * 0.027, '#9db6cc', i > 6 ? 'right' : 'center'); else tx(g, n, x * w + h * 0.026, y * h, h * 0.027, '#9db6cc'); } }); }
  g.strokeStyle = '#ffffff'; g.fillStyle = BG; g.lineWidth = h * 0.009; g.beginPath(); g.arc(w * 0.5, h * 0.46, h * 0.026, 0, 7); g.fill(); g.stroke(); if (labels) { tx(g, 'Meridian Deep', w * 0.5 - h * 0.035, h * 0.535, h * 0.042, '#ffffff', 'right', 600); tx(g, 'City and railways', h * 0.05, h * 0.065, h * 0.046, '#ffffff', 'left', 600); tx(g, 'Live', w - h * 0.05, h * 0.065, h * 0.036, '#7fe0b4', 'right', 600); g.fillStyle = '#7fe0b4'; g.beginPath(); g.arc(w - h * 0.145, h * 0.065, h * 0.011, 0, 7); g.fill(); tx(g, '1 : 25 000', w - h * 0.05, h * 0.95, h * 0.028, DIM, 'right'); }
};
const tile = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, title: string, note = '', c = '#8fa9c0'): void => { g.fillStyle = '#0a121b'; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(120,165,205,0.22)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); tx(g, title, x + 12, y + 22, 21, c, 'left', 600); if (note) tx(g, note, x + w - 12, y + 22, 17, '#7fe0b4', 'right', 600); };
const systems: Draw = (g, w, h) => {
  g.fillStyle = BG; g.fillRect(0, 0, w, h); tx(g, 'Air and power', 16, 24, 28, '#ffffff', 'left', 600); const W = (w - 48) / 2, H = (h - 60 - 16) / 2;
  tile(g, 16, 46, W, H, 'Air plant', 'Normal'); tile(g, 32 + W, 46, W, H, 'Generators', 'Normal'); tile(g, 16, 62 + H, W, H, 'CO2, 24 h'); tile(g, 32 + W, 62 + H, W, H, 'Water', 'Spring');
  tx(g, '21.4', 28, 46 + H * 0.36, H * 0.27, '#ffffff', 'left', 300); tx(g, '\u00b0C', 28 + H * 0.6, 46 + H * 0.33, H * 0.12, DIM); tx(g, 'Agnes 62%', 44 + W, 46 + H * 0.3, H * 0.13, ICE); tx(g, 'Bertha rests', 44 + W, 46 + H * 0.45, H * 0.13, DIM); tx(g, '41 \u00b0C', 44 + W, 62 + H + H * 0.32, H * 0.22, '#ffffff', 'left', 300); tx(g, 'Two tanks, full', 44 + W, 62 + H + H * 0.51, H * 0.115, DIM);
};
const railways: Draw = (g, w, h) => {
  g.fillStyle = BG; g.fillRect(0, 0, w, h); tx(g, 'Metro', 16, 24, 23, '#ffffff', 'left', 600); tx(g, '3 lines running', w - 16, 24, 15, '#7fe0b4', 'right', 600); const H = (h - 60 - 24) / 3;
  (['meridian', 'vesper', 'halcyon'] as const).forEach((id, i) => { const y = 46 + i * (H + 12); g.fillStyle = '#0a121b'; g.fillRect(16, y, w - 32, H); g.fillStyle = HUE[id]; g.fillRect(16, y, 5, H); tx(g, id[0]!.toUpperCase() + id.slice(1), 34, y + 18, 19, '#ffffff', 'left', 600); tx(g, ['Every 3 min', 'Every 4 min', 'Every 6 min'][i]!, w - 28, y + 18, 14, DIM, 'right'); const st = METRO_NETWORK[id].stations, x0 = 40, x1 = w - 44, ly = y + H * 0.56; g.strokeStyle = HUE[id]; g.globalAlpha = 0.35; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, ly); g.lineTo(x1, ly); g.stroke(); g.globalAlpha = 1; st.forEach((n, q) => { const x = x0 + ((x1 - x0) * q) / (st.length - 1); g.fillStyle = BG; g.strokeStyle = q === 4 ? '#ffffff' : HUE[id]; g.lineWidth = 2; g.beginPath(); g.arc(x, ly, q === 4 ? 6 : 4, 0, 7); g.fill(); g.stroke(); if (q % 4 === 0) tx(g, n, x, y + H * 0.82, 14, q === 4 ? '#ffffff' : '#7d96ab', q === 0 ? 'left' : q === st.length - 1 ? 'right' : 'center'); }); });
};
const people: Draw = (g, w, h) => {
  g.fillStyle = BG; g.fillRect(0, 0, w, h); tx(g, 'Refuge', 16, 24, 23, '#ffffff', 'left', 600); tx(g, '412', w / 2, h * 0.24, h * 0.17, '#ffffff', 'center', 200); tx(g, 'people, all accounted for', w / 2, h * 0.345, 14, DIM, 'center');
  ([['Garden door', 'Hidden', 0], ['Blast doors', 'Open', 0], ['Deep Way', 'Clear', 0], ['Stores', '212 days', 0], ['Surface', 'Rain, 9 C', 1]] as const).forEach(([a, b, c], i) => { const y = h * (0.45 + i * 0.082); g.fillStyle = 'rgba(120,165,205,0.16)'; g.fillRect(16, y + h * 0.041, w - 32, 1); tx(g, a, 18, y, 15, '#9db6cc'); tx(g, b, w - 18, y, 15, c ? '#ffd08a' : '#7fe0b4', 'right', 600); });
};
const camera: Draw = (g, w, h) => { periscopeView(g, w, h); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#6f93ad'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(5,10,16,0.7)'; g.fillRect(0, 0, w, h * 0.13); tx(g, 'Surface camera 3', w * 0.03, h * 0.065, h * 0.075, '#ffffff', 'left', 600); };
const duty: Draw = (g, w, h) => {
  g.fillStyle = BG; g.fillRect(0, 0, w, h); tx(g, '21:04', w * 0.05, h * 0.19, h * 0.2, '#ffffff', 'left', 200); tx(g, 'Deep time', w * 0.05, h * 0.375, h * 0.055, DIM); tx(g, 'Condition: steady', w * 0.95, h * 0.16, h * 0.07, '#7fe0b4', 'right', 600); tx(g, 'No drill planned', w * 0.95, h * 0.28, h * 0.055, DIM, 'right');
  ([['Watch officer', 'A. Berg'], ['Railways', 'Y. Osei'], ['Air and power', 'I. Fan'], ['Signals', 'E. Marsh'], ['Next watch', '22:30']] as const).forEach(([a, b], i) => { const y = h * (0.5 + i * 0.095); g.fillStyle = 'rgba(120,165,205,0.16)'; g.fillRect(w * 0.05, y + h * 0.047, w * 0.9, 1); tx(g, a, w * 0.05, y, h * 0.058, '#8fa9c0'); tx(g, b, w * 0.95, y, h * 0.058, '#ffffff', 'right', 600); });
};
const panelUi = (n: number): Draw => (g, w, h) => { g.fillStyle = BG; g.fillRect(0, 0, w, h); const c = [HUE.meridian, HUE.vesper, '#ffd08a'][n % 3]!; for (let i = 0; i < 4; i++) { g.fillStyle = i === n % 4 ? c : '#13202c'; g.fillRect(w * (0.04 + i * 0.24), h * 0.1, w * 0.21, h * 0.16); tx(g, ['Lines', 'Doors', 'Air', 'Voice'][i]!, w * (0.145 + i * 0.24), h * 0.185, h * 0.08, i === n % 4 ? '#04121c' : '#8fa9c0', 'center', 600); } for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { g.strokeStyle = 'rgba(120,165,205,0.35)'; g.strokeRect(w * (0.045 + j * 0.156), h * (0.36 + i * 0.2), w * 0.13, h * 0.15); if ((i * 5 + j * 3 + n) % 4 === 0) { g.fillStyle = `${c}55`; g.fillRect(w * (0.045 + j * 0.156), h * (0.36 + i * 0.2), w * 0.13, h * 0.15); } } };
/** One line of the map as a thin lit ribbon with trains moving along it, over a map w x h centred at the origin. */
function ribbon(k: Lodge, id: Line, w: number, h: number, c: P3, half: number): void {
  const pos: number[] = [], uv: number[] = []; let s = id.length * 0.37; const p = (t: number): [number, number] => { const [u, v] = along(id, t); return [(u - 0.5) * w, (0.5 - v) * h]; };
  for (let i = -48; i < 48; i++) { const [x0, y0] = p(i / 48), [x1, y1] = p((i + 1) / 48), l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * half, ny = ((x1 - x0) / l) * half; pos.push(x0 - nx, y0 - ny, 0, x1 - nx, y1 - ny, 0, x1 + nx, y1 + ny, 0, x0 - nx, y0 - ny, 0, x1 + nx, y1 + ny, 0, x0 + nx, y0 + ny, 0); uv.push(s, 0, s + l, 0, s + l, 1, s, 0, s + l, 1, s, 1); s += l; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); k.add(g, { c, r: 0.2, m: 0, p: MORE.flow }, 0, 0, 0, 0, 0, 0, 'keep');
}
const RGB: Readonly<Record<Line, P3>> = { meridian: [0.1, 0.4, 1], vesper: [0.05, 0.62, 0.36], halcyon: [1, 0.25, 0.15] }, LED: P3 = [0.62, 0.82, 1];
/** Mesh-backed task chair on five castors. */
function taskChair(k: Lodge, x: number, z: number, ry: number): void {
  k.shade(x - 0.24, x + 0.24, z - 0.24, z + 0.24, 0.6);
  k.many('task', (b) => {
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; b.add(rod([0, 0.1, 0], [0.27 * Math.cos(a), 0.065, 0.27 * Math.sin(a)], 0.02, 6, 0.013), G.alloy); b.add(new THREE.SphereGeometry(0.029, 8, 6), S.rubber, new THREE.Matrix4().setPosition(0.27 * Math.cos(a), 0.029, 0.27 * Math.sin(a))); }
    b.add(turn([[0.032, 0.08], [0.026, 0.4], [0.1, 0.43]], 12), G.graphite); b.add(block(-0.245, 0.44, -0.22, 0.245, 0.51, 0.25, 0.032), { c: [0.05, 0.058, 0.068], r: 0.9, m: 0, p: 7 }); b.add(plate([[-0.215, 0], [0.215, 0], [0.235, 0.28], [0.2, 0.58], [0.08, 0.62], [-0.08, 0.62], [-0.2, 0.58], [-0.235, 0.28]], 0.022, 0.008), { c: [0.06, 0.07, 0.082], r: 0.85, m: 0, p: 7 }, new THREE.Matrix4().makeRotationX(-0.16).setPosition(0, 0.56, -0.24));
    b.add(block(-0.13, 1.21, -0.375, 0.13, 1.33, -0.335, 0.018), G.graphite); b.add(rod([0, 0.45, -0.2], [0, 0.72, -0.3], 0.018, 8), G.alloy); b.add(rod([0, 0.72, -0.3], [0, 1.24, -0.365], 0.012, 8), G.alloy); for (const q of [-1, 1]) { b.add(rod([q * 0.27, 0.46, 0], [q * 0.29, 0.66, 0], 0.012, 8), G.alloy); b.add(block(q * 0.29 - 0.035, 0.66, -0.12, q * 0.29 + 0.035, 0.685, 0.15, 0.01), G.graphite); }
  }, x, 0, z, ry);
}
export function warRoom(k: Lodge): void {
  const r = ROOMS.radio, H = r.h, P = FURN.radio, Y0 = 0.99, YH = 1.74, YC = Y0 + YH / 2; k.mood = MOOD.war;
  shell(k, 'radio', {}); dress(k, 'radio');
  onWall(k, 'radio', 'n', () => { // the glass wall: one dark sheet, the pictures inside it
    k.box(21.62, 0.8, 0, 29.98, 2.84, 0.05, G.graphite, 0.01); k.box(21.72, Y0 - 0.05, 0.05, 29.88, Y0 + YH + 0.05, 0.062, G.blackGlass, 0.004); k.box(21.72, 2.8, 0.05, 29.88, 2.81, 0.066, { c: LED, r: 0.5, m: 0, e: 2.4 }, 0);
    const z = 0.0635; k.screen(1.85, YH, 330, systems, 22.75, YC, z); k.screen(3.24, YH, 330, nightMap(true), 25.38, YC, z); k.screen(1.52, YH * 0.62, 330, railways, 27.86, Y0 + YH * 0.69, z); k.screen(1.52, YH * 0.35, 420, falloutScreen, 27.86, Y0 + YH * 0.175, z); k.screen(1.1, YH, 330, people, 29.24, YC, z);
    // live figures over the still ones: the tiles of `systems` are 0.5 of the sheet each way
    const px = 1 / 330, W = (1.85 * 330 - 48) / 2, T = (YH * 330 - 76) / 2, tl = (a: number, b: number): [number, number] => [22.75 - 0.925 + (16 + a * (W + 16) + W / 2) * px, Y0 + YH - (46 + b * (T + 16)) * px];
    for (const [a, b, kind, c, s] of [[0, 0, MORE.trace, [0.25, 0.7, 1], 1], [1, 0, MORE.bars, [0.2, 0.85, 0.55], 2], [0, 1, MORE.trace, [0.25, 0.85, 0.55], 3], [1, 1, MORE.trace, [0.25, 0.7, 1], 4]] as const) { const [x, y] = tl(a, b), tall = a === 0 && b === 1 ? 0.76 : 0.36; k.live(kind, (W - 24) * px, T * tall * px, x, y - T * (0.96 - tall / 2) * px, z + 0.012, c, s); }
    k.at(25.38, YC, z + 0.012, 0, () => { for (const id of ['meridian', 'vesper', 'halcyon'] as const) ribbon(k, id, 3.24, YH, RGB[id], 0.0055); k.live(MORE.sweep, 0.46, 0.46, 1.32, -0.55, 0.0, [0.3, 0.72, 1], 5); });
    const rail = (i: number): number => { const h = YH * 0.62 * 330, Hh = (h - 84) / 3; return Y0 + YH - (46 + i * (Hh + 12) + Hh * 0.56) * px; }; (['meridian', 'vesper', 'halcyon'] as const).forEach((id, i) => { const g = new THREE.PlaneGeometry(1.52 - 84 * px, 0.008), uv = g.getAttribute('uv'); for (let q = 0; q < uv.count; q++) uv.setX(q, uv.getX(q) * 1.27 + i * 0.4); k.add(g, { c: RGB[id], r: 0.2, m: 0, p: MORE.flow }, 27.86, rail(i), z + 0.012, 0, 0, 0, 'keep'); });
  });
  stand(k, P.sets, 'n', (w, d) => {
    k.shade(-w / 2, w / 2, 0, d); k.box(-w / 2, 0, 0.12, w / 2, 0.08, d - 0.14, S.rubber); k.box(-w / 2, 0.075, d - 0.142, w / 2, 0.083, d - 0.136, { c: LED, r: 0.5, m: 0, e: 2 }, 0); // a line of light where it meets the floor
    const a0 = -1.36, a1 = 1.06;
    for (const [x0, x1, cx, n] of [[-w / 2, a0 - 0.03, -1.95, 0], [a1 + 0.03, w / 2, 1.75, 1]] as const) { // two consoles
      k.box(x0, 0.08, 0.1, x1, 0.7, d - 0.3, G.composite, 0.01); k.add(block(x0, 0.7, 0.06, x1, 0.735, d, 0.012), G.compositeLight); k.box(x0, 0.735, 0.06, x1, 0.86, 0.12, G.graphite); k.box(x0 + 0.02, 0.852, 0.118, x1 - 0.02, 0.858, 0.124, { c: LED, r: 0.5, m: 0, e: 1.6 }, 0);
      const c2 = n ? cx + 1.15 : cx - 1.05; for (const [c, q] of [[cx, n], [c2, n + 2]] as const) k.at(c, 0.735, 0.42, 0, () => { k.add(block(-0.42, 0, -0.17, 0.42, 0.02, 0.2, 0.006).rotateX(0.16), G.graphite, 0, 0.03, 0); k.screen(0.8, 0.33, 360, panelUi(q), 0, 0.055, 0.016, -Math.PI / 2 + 0.16); });
      k.at(c2 + (n ? 0.55 : -0.55), 0.735, 0.42, n ? -0.35 : 0.35, () => { k.rod([0, 0, -0.1], [0, 0.2, -0.12], 0.014, G.alloy); k.turn([[0, 0], [0.1, 0], [0.1, 0.01], [0, 0.012]], G.alloy, 0, 0, -0.1, 24); k.box(-0.27, 0.1, -0.11, 0.27, 0.42, -0.085, G.graphite, 0.008); k.screen(0.515, 0.295, 330, n ? panelUi(5) : camera, 0, 0.262, -0.0835); });
      headphones(k, cx + (n ? -0.4 : 0.55), 0.737, 0.74, 0.4); mug(k, cx + (n ? 0.58 : -0.6), 0.735, 0.72, n ? [0.45, 0.1, 0.06] : [0.5, 0.46, 0.38], 1); k.box(cx - 0.2, 0.736, 0.7, cx + 0.2, 0.75, 0.84, G.graphite, 0.004); for (let q = 0; q < 4; q++) k.box(cx - 0.18, 0.7502, 0.712 + q * 0.031, cx + 0.18, 0.7515, 0.735 + q * 0.031, G.compositeLight, 0.0005);
    }
    // the touch table: the same city, lying down, with its blocks standing up in glass
    k.box(a0 + 0.16, 0.08, 0.16, a1 - 0.16, 0.8, d - 0.2, G.composite, 0.02); k.add(block(a0, 0.8, 0.03, a1, 0.9, d + 0.0, 0.022), G.graphite); k.box(a0 + 0.03, 0.812, d - 0.004, a1 - 0.03, 0.82, d + 0.003, { c: LED, r: 0.5, m: 0, e: 2.2 }, 0);
    const tw = a1 - a0 - 0.1, td = d - 0.13, c = (a0 + a1) / 2, zc = 0.03 + (d - 0.03) / 2; k.screen(tw, td, 330, nightMap(false), c, 0.9025, zc, -Math.PI / 2, 2.6);
    k.at(c, 0.913, zc, 0, () => {
      k.tilt(new THREE.Matrix4().makeRotationX(-Math.PI / 2), () => { for (const id of ['meridian', 'vesper', 'halcyon'] as const) ribbon(k, id, tw, td, RGB[id], 0.0045); });
      const rr = rng(9); for (let i = 0; i < 260; i++) { const u = rr(), v = rr(), q = Math.hypot((u - 0.5) * 1.6, v - 0.46); if (rr() < q * 1.5 || v > SHORE(u) - 0.04 || Math.abs(u - RIVER(v)) < 0.02 || (['meridian', 'vesper', 'halcyon'] as const).some((id) => { for (let t = -1; t <= 1; t += 0.05) { const [a, b] = along(id, t); if (Math.hypot((a - u) * 2, b - v) < 0.03) return true; } return false; })) continue; const hh = 0.012 + 0.075 * rr() ** 3 * (1.2 - q); k.many('tower', (b) => { b.add(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), { c: [0.035, 0.095, 0.15], r: 0.18, m: 0, e: 1.15 }); b.add(new THREE.BoxGeometry(1, 0.0012, 1).translate(0, 1.0, 0), { c: [0.4, 0.75, 1], r: 0.3, m: 0, e: 0.9 }); }, (u - 0.5) * tw, 0, (v - 0.5) * td, 0.12 + 0.35 * Math.sin(u * 4 + v * 3), [1, 1, 1], 0, 0, [0.012 + 0.012 * rr(), hh, 0.01 + 0.011 * rr()]); }
      for (const [q, e] of [[0.05, 1.5], [0.075, 0.8]] as const) k.add(new THREE.TorusGeometry(q, 0.0016, 5, 40).rotateX(Math.PI / 2), { c: [1, 1, 1], r: 0.4, m: 0, e }, 0, 0.004, -0.04 * td);
    });
    k.lamp(c - 0.8, 1.12, d + 0.05, 1.9, { to: [c + 0.8, 1.12, d + 0.05], reach: 2.2, color: [0.5, 0.78, 1] });
  });
  for (const [[x, z], a] of [[ROUND.radio.chair0, 2.75], [ROUND.radio.chair1, 3.35]] as const) k.at(x, F, z, 0, () => taskChair(k, 0, 0, a));
  // light: two lines under the walnut, and what comes off the glass
  for (const z of [22.3, 24.5]) { k.box(22.2, F + 2.62, z - 0.05, 29.4, F + 2.69, z + 0.05, G.graphite, 0.006); k.box(22.24, F + 2.612, z - 0.032, 29.36, F + 2.622, z + 0.032, { c: LED, r: 0.5, m: 0, e: 3.4 }, 0); for (const x of [22.6, 25.8, 29.0]) k.rod([x, F + 2.69, z], [x, F + H, z], 0.003, G.alloy, 4); k.lamp(22.5, F + 2.58, z, 10, { to: [29.1, F + 2.58, z], color: COOL, reach: 6, cut: 0.02 }); }
  k.glows.push({ a: [22.6, F + 3.1, 23.2], b: [29, F + 3.1, 23.2], color: LAMP, power: 8, reach: 3.4 });
  k.lamp(22.2, F + 1.85, 21.6, 5, { to: [29.4, F + 1.85, 21.3], color: [0.5, 0.74, 1], reach: 4.2 });
  onWall(k, 'radio', 'w', (sg) => k.at(sg * 23.5, 0, 0, 0, () => { k.box(-1.35, 1.05, 0, 1.35, 2.45, 0.045, G.graphite, 0.01); k.box(-1.31, 1.09, 0.045, 1.31, 2.41, 0.053, G.blackGlass, 0.003); k.screen(1.6, 1.22, 300, duty, -0.44, 1.75, 0.0545); k.screen(0.86, 0.58, 300, camera, 0.82, 2.07, 0.0545); k.live(MORE.trace, 0.86, 0.54, 0.82, 1.43, 0.0545, [0.3, 0.72, 1], 8); }));
  for (const [side, u] of [['w', 25.75], ['w', 20.75], ['e', 21.2]] as const) onWall(k, 'radio', side, (sg) => k.box(sg * u - 0.012, 0.2, 0, sg * u + 0.012, 2.8, 0.012, { c: LED, r: 0.5, m: 0, e: 1.5 }, 0));
  // corner: two racks behind glass, and the old sets, which still work
  stand(k, P.files, 'e', (w, d) => {
    k.shade(-w / 2, w / 2, 0, d); for (const x of [-1.24, -0.52]) k.at(x, 0, 0, 0, () => { k.box(-0.34, 0.04, 0, 0.34, 2.05, d - 0.04, G.graphite, 0.01); k.box(-0.3, 0.1, d - 0.042, 0.3, 2.0, d - 0.034, G.blackGlass, 0.004); for (let i = 0; i < 17; i++) { k.box(-0.27, 0.16 + i * 0.106, d - 0.035, 0.27, 0.245 + i * 0.106, d - 0.031, i % 5 === 4 ? G.alloy : G.compositeLight, 0.002); for (let q = 0; q < 7; q++) if ((i * 5 + q * 3) % 4) k.box(-0.24 + q * 0.03, 0.2 + i * 0.106, d - 0.0312, -0.23 + q * 0.03, 0.208 + i * 0.106, d - 0.0295, { c: (i + q) % 9 === 0 ? [1, 0.55, 0.15] : (i + q) % 3 ? [0.2, 0.9, 0.5] : [0.3, 0.7, 1], r: 0.5, m: 0, e: 2.2 }, 0); } });
    k.at(0.72, 0, 0, 0, () => { for (const x of [-0.78, 0.78]) for (const z of [0.03, d - 0.05]) k.box(x - 0.02, 0, z - 0.02, x + 0.02, 1.95, z + 0.02, G.darkS); for (const y of [0.28, 0.82, 1.36]) k.box(-0.8, y - 0.03, 0, 0.8, y, d - 0.03, G.dark, 0.005); k.box(-0.8, 1.93, 0, 0.8, 1.96, d - 0.03, G.dark, 0.005);
      k.at(-0.4, 0.28, 0.1, 0, () => receiver(k, 0.7, 0.44, 0.4, 3, S.machine)); k.at(0.4, 0.28, 0.1, 0, () => receiver(k, 0.7, 0.46, 0.4, 6, S.olive)); k.at(-0.4, 0.82, 0.1, 0, () => receiver(k, 0.7, 0.45, 0.4, 4, S.greyPaint)); k.at(0.4, 0.82, 0.1, 0, () => receiver(k, 0.68, 0.42, 0.4, 2, S.machine)); k.at(-0.38, 1.36, 0.1, 0, () => receiver(k, 0.66, 0.4, 0.38, 8, S.olive)); headphones(k, 0.35, 1.362, 0.3, 0.3);
      k.print(0.5, 0.07, 420, (g, W, HH) => { g.fillStyle = '#b58a3c'; g.fillRect(0, 0, W, HH); g.font = `600 ${HH * 0.5}px Georgia, serif`; g.fillStyle = '#1a140a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Kept because they work', W / 2, HH * 0.54, W * 0.92); }, 0, 1.9, d - 0.028); k.lamp(0, 1.75, d + 0.15, 1.5, { reach: 2.0, color: LAMP }); });
  });
  onWall(k, 'radio', 's', (sg) => k.at(sg * 27, 0, 0, 0, () => { k.add(block(-1.75, 0.88, 0, 1.75, 0.915, 0.34, 0.01), G.compositeLight); k.box(-1.7, 0.872, 0.32, 1.7, 0.878, 0.33, { c: LED, r: 0.5, m: 0, e: 1.4 }, 0); k.at(0.9, 0.917, 0.18, 0.2, () => { k.box(-0.14, 0, -0.1, 0.14, 0.01, 0.1, G.graphite, 0.004); k.screen(0.25, 0.17, 330, panelUi(1), 0, 0.0108, 0, -Math.PI / 2); }); mug(k, 0.4, 0.915, 0.2, [0.05, 0.15, 0.085], 1); plant(k, -1.3, 0.915, 0.17, 0.34, 2, G.graphite); }));
}
