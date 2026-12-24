import { S, block, turn, tint, type Surf } from './bag';
import { G } from './lodge/finish';
import type { Lodge } from './lodge/kit';
import { ENDLESS } from './lifePlant/figures';
import { VILLAGE } from './plan';
import { drawEmblem, text, wear } from './print';
import type { Draw, Kit } from './rooms/kit';
import { dial, jewel } from './rooms/props';
import { onWall } from './rooms/shell';
import { YEARS } from './store/figures';

/** What the shelter is and how long it has been here: 1910 the metro, 1962 Civil Defence Shelter No. 7 behind it, 2035 rebuilt and kept ready. */
const SERIF = '"Copperplate", "Baskerville", "Hoefler Text", Georgia, serif', BRONZE: Surf = { c: [0.29, 0.165, 0.075], r: 0.42, m: 0.85, p: 3 };
const plaque: Draw = (g, w, h) => {
  const line = (s: string, y: number, px: number, sp = 0.06): void => { let p = px * h; const set = (): void => { g.font = `600 ${p}px ${SERIF}`; g.letterSpacing = `${sp * p}px`; }; set(); const m = g.measureText(s).width; if (m > w * 0.86) { p *= (w * 0.86) / m; set(); } g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [dx, dy, c] of [[1.6, 2.2, 'rgba(18,9,2,0.85)'], [-0.8, -1.1, '#fff0c8'], [0, 0, '#e2b768']] as const) { g.fillStyle = c; g.fillText(s, w / 2 + (sp * p) / 2 + dx, y * h + dy); } };
  g.strokeStyle = '#d9ad5e'; g.lineWidth = h * 0.012; g.strokeRect(h * 0.055, h * 0.055, w - h * 0.11, h * 0.89); drawEmblem(g, w / 2, h * 0.185, h * 0.085, '#e2b768');
  line('CIVIL DEFENCE', 0.355, 0.085, 0.16); line('SHELTER No. 7', 0.49, 0.15); line('1962  \u00b7  REBUILT 2035', 0.64, 0.082, 0.1); g.fillStyle = '#d9ad5e'; g.fillRect(w * 0.3, h * 0.71, w * 0.4, 1.5);
  line('Dug behind the interchange, where three lines meet in deep rock', 0.78, 0.047, 0.01); line('and a hot spring gives the water. Kept ready, in the hope of never being needed.', 0.86, 0.047, 0.01);
};
const capacity: Draw = (g, w, h) => {
  const bg = VILLAGE ? '#23392b' : '#ddd2b2', fg = VILLAGE ? '#f0ddaa' : '#1b2a38', hot = VILLAGE ? '#e3b95a' : '#8f2a1c'; g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = h * 0.03; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
  text(g, 'CAPACITY', w * 0.2, h * 0.27, h * 0.16, hot, { spacing: 0.16, max: w * 0.3 }); text(g, '4,000', w * 0.2, h * 0.6, h * 0.42, fg, { spacing: 0.02, max: w * 0.33 }); text(g, '\u00b7', w * 0.41, h * 0.56, h * 0.4, hot, {}); text(g, VILLAGE ? `${YEARS} years` : '90 days', w * 0.7, h * 0.45, h * 0.44, fg, { spacing: 0.02, max: w * 0.5 }); text(g, VILLAGE ? `FOOD ${YEARS} YEARS   POWER AND AIR ${ENDLESS ? 'WITHOUT END' : 'FOR NOW'}` : 'SHELTER 2,000   TOWER 2,000', w * 0.7, h * 0.8, h * 0.12, hot, { spacing: 0.1, max: w * 0.5 }); if (!VILLAGE) wear(g, w, h, 0.5, 19);
};
/** In the welcome hall, between the armchair and the airlock's door: the dedication plaque, and over the door what the place can hold. */
export function dedication(k: Kit): void {
  onWall(k, 'spine', 's', (sg) => {
    k.at(sg * 23.72, 1.62, 0, 0, () => { k.add(block(-0.52, -0.35, 0, 0.52, 0.35, 0.022, 0.008), BRONZE); k.add(block(-0.495, -0.325, 0.016, 0.495, 0.325, 0.026, 0.006), tint(BRONZE, 0.75)); k.print(0.96, 0.62, 900, plaque, 0, 0, 0.0268, 0, 0, 0, undefined, { m: 0.55, r: 0.36 }); for (const a of [-0.47, 0.47]) for (const b of [-0.3, 0.3]) k.turn([[0.014, 0], [0.013, 0.006], [0, 0.011]], { ...BRONZE, c: [0.5, 0.3, 0.12] }, a, b, 0.024, 12, Math.PI / 2); });
    if (!VILLAGE) k.at(sg * 23.72, 2.28, 0, 0, () => { k.box(-0.3, -0.03, 0, 0.3, 0.02, 0.16, S.greyPaint, 0.01); k.box(-0.26, -0.036, 0.05, 0.26, -0.028, 0.13, S.bulb, 0.002); }); // the street has all the lamps its light can take: this one only glows
    k.at(sg * 25.55, 2.62, 0, 0, () => { k.box(-0.88, -0.215, 0, 0.88, 0.215, 0.022, VILLAGE ? G.oakS : S.greyPaint, 0.006); k.print(1.7, 0.385, 420, capacity, 0, 0, 0.0232, 0, 0, 0, undefined, { r: 0.35 }); if (VILLAGE) (k as Lodge).glow(2.2, 0.9, 0, 0, 0.03, 0.22); });
  });
}

// ---- fallout -----------------------------------------------------------------------------------------------------------------------------
/** War room, 2035: the clock that starts when the doors seal, and what is outside now. Drawn in the hand of the other screens. */
export const falloutScreen: Draw = (g, w, h) => {
  const F = '"SF Pro Display", "Helvetica Neue", Arial, sans-serif', tx = (s: string, x: number, y: number, p: number, c: string, a: CanvasTextAlign = 'left', wt = 500): void => { g.font = `${wt} ${p}px ${F}`; g.letterSpacing = `${p * 0.03}px`; g.fillStyle = c; g.textAlign = a; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  g.fillStyle = '#050a10'; g.fillRect(0, 0, w, h); tx('Fallout clock', 16, h * 0.1, h * 0.105, '#ffffff', 'left', 600); tx('Standing by', w - 16, h * 0.1, h * 0.075, '#7fe0b4', 'right', 600);
  tx('90', 14, h * 0.4, h * 0.4, '#ffffff', 'left', 200); tx('days', w * 0.225, h * 0.34, h * 0.085, '#8fa9c0'); tx('00 : 00 : 00', w * 0.225, h * 0.47, h * 0.1, '#cfe3f7'); tx('Starts when the doors seal', 16, h * 0.66, h * 0.066, '#5d7488');
  ([['Outside now', '0.11 \u00b5Sv/h', '#7fe0b4'], ['Filters', '3 of 3', '#cfe3f7'], ['Beds ready', '4,000', '#cfe3f7']] as const).forEach(([a, b, c], i) => { const x = 16 + i * w * 0.165; tx(a, x, h * 0.8, h * 0.052, '#5d7488'); tx(b, x, h * 0.9, h * 0.07, c, 'left', 600); });
  // the rule everybody down here knows: seven times longer, ten times less
  const x0 = w * 0.58, x1 = w - 18, y0 = h * 0.24, y1 = h * 0.8; g.strokeStyle = 'rgba(120,165,205,0.2)'; g.lineWidth = 1; for (let i = 0; i <= 4; i++) { const x = x0 + ((x1 - x0) * i) / 4, y = y0 + ((y1 - y0) * i) / 4; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
  const l = g.createLinearGradient(x0, 0, x1, 0); l.addColorStop(0, '#ff7a55'); l.addColorStop(0.45, '#ffd08a'); l.addColorStop(1, '#5fe0a8'); g.fillStyle = l; g.globalAlpha = 0.16; g.beginPath(); g.moveTo(x0, y1); for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * (1 - 0.94 * Math.exp(-3.1 * t))); } g.lineTo(x1, y1); g.fill(); g.globalAlpha = 1; g.strokeStyle = l; g.lineWidth = h * 0.014; g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * (1 - 0.94 * Math.exp(-3.1 * t))); } g.stroke();
  ['1 h', '7 h', '2 d', '2 wk', '14 wk'].forEach((s, i) => tx(s, x0 + ((x1 - x0) * i) / 4, h * 0.87, h * 0.05, '#8fa9c0', i === 0 ? 'left' : i === 4 ? 'right' : 'center')); tx('Seven times longer, ten times less', x1, h * 0.95, h * 0.05, '#5d7488', 'right');
};
/** Classic: the same clock in bakelite and enamel, on the command centre's south wall beside the radio room. Centred at the origin, +z out. */
export function falloutBoard(k: Kit): void {
  k.box(-0.62, -0.82, 0, 0.62, 0.82, 0.12, S.machine, 0.014); k.box(-0.57, -0.77, 0.115, 0.57, 0.77, 0.128, S.bakeliteBlack, 0.004); k.print(1.0, 0.11, 330, (g, w, h) => { text(g, 'FALLOUT', w / 2, h * 0.55, h * 0.86, '#e6d8b2', { spacing: 0.3, max: w * 0.9 }); }, 0, 0.69, 0.13, 0, 0, 0, undefined, { c: [1.8, 1.8, 1.8] });
  dial(k, -0.27, 0.34, 0.128, 0.22, 'R / HOUR', 0.02); dial(k, 0.27, 0.34, 0.128, 0.22, 'SURFACE', 0.03);
  // days on two drums behind a brass window
  k.box(-0.3, -0.19, 0.126, 0.3, 0.075, 0.15, S.brass, 0.01); k.print(0.54, 0.215, 420, (g, w, h) => { for (let i = 0; i < 3; i++) { const x = (w * i) / 3, l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#0d0b08'); l.addColorStop(0.5, '#2b2620'); l.addColorStop(1, '#0d0b08'); g.fillStyle = l; g.fillRect(x + 2, 0, w / 3 - 4, h); text(g, '090'[i]!, x + w / 6, h * 0.53, h * 0.82, i ? '#efe2bd' : '#8d8162', { spacing: 0 }); } }, 0, -0.0575, 0.1515, 0, 0, 0, undefined, { r: 0.8, c: [1.7, 1.7, 1.7] });
  k.print(0.9, 0.07, 330, (g, w, h) => text(g, 'DAYS TO ALL CLEAR   STARTS WHEN THE DOORS SEAL', w / 2, h / 2, h * 0.62, '#d8c9a4', { spacing: 0.08, max: w }), 0, -0.25, 0.13);
  k.print(0.98, 0.34, 330, (g, w, h) => { g.fillStyle = '#ddcfa9'; g.fillRect(0, 0, w, h); const ink = '#2a251c', x0 = w * 0.08, x1 = w * 0.95, y0 = h * 0.14, y1 = h * 0.72; g.strokeStyle = 'rgba(42,37,28,0.3)'; g.lineWidth = 1; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(x0 + ((x1 - x0) * i) / 8, y0); g.lineTo(x0 + ((x1 - x0) * i) / 8, y1); g.moveTo(x0, y0 + ((y1 - y0) * i) / 8); g.lineTo(x1, y0 + ((y1 - y0) * i) / 8); g.stroke(); } g.strokeStyle = '#8a2413'; g.lineWidth = h * 0.022; g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * (1 - 0.94 * Math.exp(-3.1 * t))); } g.stroke(); ['1 HR', '7 HRS', '2 DAYS', '2 WKS', '14 WKS'].forEach((s, i) => text(g, s, x0 + ((x1 - x0) * (0.03 + 0.94 * (i / 4))), h * 0.83, h * 0.085, ink, { weight: 500, max: w * 0.12 })); text(g, 'SEVEN TIMES LONGER, TEN TIMES LESS', w * 0.62, h * 0.25, h * 0.085, '#8a2413', { max: w * 0.62 }); }, 0, -0.49, 0.13, 0, 0, 0, undefined, { r: 0.85, c: [1.8, 1.8, 1.8] });
  for (let i = 0; i < 5; i++) jewel(k, -0.4 + i * 0.2, -0.72, 0.13, i === 0 ? [0.3, 0.9, 0.25] : i < 3 ? [1, 0.38, 0.07] : [1, 0.12, 0.05], i === 0); for (const a of [-0.59, 0.59]) for (const b of [-0.79, 0.79]) k.add(turn([[0.014, 0], [0.014, 0.004], [0, 0.009]], 8).rotateX(Math.PI / 2), S.brass, a, b, 0.12);
}
