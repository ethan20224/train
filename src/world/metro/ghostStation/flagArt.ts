/** Flags, drawn to their real construction. Canvas pixels, origin at the top left of a w x h field. Also used by the modern shelter. */
type G2 = CanvasRenderingContext2D;
const poly = (g: G2, pts: ReadonlyArray<readonly [number, number]>): void => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
const star5 = (g: G2, x: number, y: number, r: number): void => { poly(g, Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.381966 : r; return [x + q * Math.cos(a), y + q * Math.sin(a)] as const; })); g.fill(); };

export const FLAG_RATIO = { us: 1.9, army: 66 / 52, nato: 4 / 3 } as const;
export interface UsPalette { red: string; white: string; blue: string }
/** Wool bunting and cotton stars after years of lamp smoke; today's nylon. */
export const BUNTING: UsPalette = { red: '#b32c35', white: '#ece2c9', blue: '#35407a' }, NYLON: UsPalette = { red: '#b21f33', white: '#f4f2ec', blue: '#2b2f5c' };

/** United States: 48 stars in six even rows of eight (4 July 1912 to 1959), or today's 50 in nine staggered rows. */
export function drawUnitedStates(g: G2, w: number, h: number, stars: 48 | 50, c: UsPalette): void {
  for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? c.white : c.red; g.fillRect(0, (i * h) / 13, w, h / 13 + 1); }
  // sewn stripes: a felled seam along each join
  g.fillStyle = 'rgba(20,10,10,0.2)'; for (let i = 1; i < 13; i++) g.fillRect(0, (i * h) / 13 - 1, w, 1.6);
  const cw = 0.76 * h, ch = (7 * h) / 13, r = 0.0308 * h;
  g.fillStyle = c.blue; g.fillRect(0, 0, cw, ch);
  g.fillStyle = c.white;
  if (stars === 48) for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) star5(g, (cw * (x + 0.5)) / 8, (ch * (y + 0.5)) / 6, r);
  else for (let y = 0; y < 9; y++) for (let x = 0; x < (y % 2 ? 5 : 6); x++) star5(g, (cw * (2 * x + (y % 2 ? 2 : 1))) / 12, (ch * (y + 1)) / 10, r);
}

/** NATO (adopted 1953): compass rose and four rays on dark blue. Proportions of the specification: field 400 x 300, star 150, ring 115, rays from 10 off the points to 30 off the edge. */
export function drawNato(g: G2, w: number, h: number): void {
  const u = h / 300, R = 75 * u, blue = '#0b2f74', white = '#f4f3ee';
  g.fillStyle = blue; g.fillRect(0, 0, w, h);
  g.save(); g.translate(w / 2, h / 2);
  g.strokeStyle = white; g.lineWidth = 5 * u;
  g.beginPath(); g.arc(0, 0, 57.5 * u - 2.5 * u, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 4; i++) {
    g.save(); g.rotate((i * Math.PI) / 2);
    const q = 17 * u, end = (i % 2 ? 200 : 150) * u - 30 * u;
    poly(g, [[0, -R - 4 * u], [q + 3 * u, -q - 3 * u], [0, 0], [-q - 3 * u, -q - 3 * u]]); g.fillStyle = blue; g.fill(); // the ring stops short of the points
    poly(g, [[0, -R], [-q, -q], [0, 0]]); g.fillStyle = white; g.fill();
    poly(g, [[0, -R], [q, -q], [0, 0]]); g.fillStyle = blue; g.fill();
    g.lineWidth = 2.4 * u; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(0, -R + 3 * u); g.lineTo(q - 1.2 * u, -q); g.lineTo(0, 0); g.stroke();
    g.fillStyle = white; g.fillRect(-2 * u, -end, 4 * u, end - R - 10 * u);
    g.restore();
  }
  g.restore();
}

/**
 * The Army's device: the War Office seal of 1778 in blue on white, over a scarlet scroll. The Army had no flag of its own before 1956; what
 * hangs here in 1941 carries the old seal and the name, without the "1775" that belongs to the later pattern.
 */
export function drawArmy(g: G2, w: number, h: number): void {
  const ground = '#ece2c9', blue = '#2f4488', scarlet = '#b0262d';
  g.fillStyle = ground; g.fillRect(0, 0, w, h);
  g.save(); g.translate(w / 2, h * 0.455); const k = h * 0.285; g.scale(k, k);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const line = (width: number, col: string, ...p: number[]): void => { g.strokeStyle = col; g.lineWidth = width; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.stroke(); };
  const fill = (col: string, path: () => void): void => { g.fillStyle = col; g.beginPath(); path(); g.fill(); };
  // two colours on crossed staffs, a musket and an esponton
  for (const s of [-1, 1]) {
    g.save(); g.scale(s, 1);
    line(0.03, blue, 0.08, 0.5, 0.78, -0.86);
    fill(blue, () => { g.moveTo(0.74, -0.8); g.bezierCurveTo(1.0, -0.86, 1.02, -0.6, 1.16, -0.52); g.bezierCurveTo(1.06, -0.3, 1.1, -0.1, 0.98, 0.1); g.bezierCurveTo(0.84, 0.0, 0.7, 0.02, 0.5, -0.1); g.closePath(); });
    for (let i = 0; i < 4; i++) { g.strokeStyle = ground; g.lineWidth = 0.018; g.beginPath(); g.moveTo(0.7 - i * 0.06, -0.66 + i * 0.15); g.bezierCurveTo(0.86, -0.62 + i * 0.15, 0.92, -0.44 + i * 0.14, 1.06 - i * 0.02, -0.4 + i * 0.14); g.stroke(); }
    fill(blue, () => { g.moveTo(0.78, -0.86); g.lineTo(0.75, -0.95); g.lineTo(0.84, -1.0); g.lineTo(0.85, -0.89); });
    line(s > 0 ? 0.045 : 0.026, blue, 0.05, 0.42, 0.45, -0.92);
    if (s > 0) line(0.018, blue, 0.45, -0.92, 0.5, -1.08); else fill(blue, () => { g.moveTo(0.42, -0.9); g.lineTo(0.5, -1.1); g.lineTo(0.51, -0.88); });
    g.restore();
  }
  // sword upright behind the cuirass, the cap of liberty on its point
  fill(blue, () => { g.moveTo(-0.035, -0.3); g.lineTo(-0.03, -0.86); g.lineTo(0, -0.93); g.lineTo(0.03, -0.86); g.lineTo(0.035, -0.3); });
  fill(blue, () => { g.moveTo(-0.12, -0.88); g.bezierCurveTo(-0.12, -1.08, 0.06, -1.14, 0.14, -1.04); g.bezierCurveTo(0.17, -1.0, 0.13, -0.97, 0.09, -0.99); g.lineTo(0.12, -0.88); });
  // rattlesnake above, holding its scroll
  g.strokeStyle = blue; g.lineWidth = 0.04; g.beginPath(); g.moveTo(-0.42, -1.18); g.bezierCurveTo(-0.3, -1.36, -0.1, -1.34, 0, -1.25); g.bezierCurveTo(0.12, -1.16, 0.32, -1.18, 0.42, -1.3); g.stroke();
  // cuirass
  fill(ground, () => g.ellipse(0, 0.02, 0.4, 0.5, 0, 0, 7));
  fill(blue, () => { g.moveTo(-0.13, -0.36); g.quadraticCurveTo(0, -0.24, 0.13, -0.36); g.lineTo(0.3, -0.32); g.quadraticCurveTo(0.27, -0.14, 0.33, 0.0); g.quadraticCurveTo(0.24, 0.16, 0.25, 0.3); g.lineTo(-0.25, 0.3); g.quadraticCurveTo(-0.24, 0.16, -0.33, 0.0); g.quadraticCurveTo(-0.27, -0.14, -0.3, -0.32); });
  for (const s of [-1, 1]) { g.strokeStyle = ground; g.lineWidth = 0.02; g.beginPath(); g.moveTo(0, -0.24); g.quadraticCurveTo(s * 0.02, 0, s * 0.02, 0.02); g.quadraticCurveTo(s * 0.17, 0.05, s * 0.25, -0.08); g.moveTo(s * 0.05, 0.13); g.lineTo(s * 0.19, 0.11); g.moveTo(s * 0.05, 0.21); g.lineTo(s * 0.19, 0.2); g.stroke(); }
  for (let i = -3; i <= 3; i++) line(0.055, blue, i * 0.075, 0.35, i * 0.085, 0.5);
  // drum and sticks, cannon, mortar, shot
  fill(blue, () => g.ellipse(-0.62, 0.42, 0.2, 0.2, 0, 0, 7)); fill(ground, () => g.ellipse(-0.62, 0.42, 0.135, 0.135, 0, 0, 7)); line(0.024, blue, -0.72, 0.5, -0.5, 0.34); line(0.024, blue, -0.74, 0.36, -0.5, 0.48);
  g.save(); g.translate(0.6, 0.4); g.rotate(-0.42); fill(blue, () => { g.moveTo(-0.34, -0.085); g.lineTo(0.42, -0.055); g.lineTo(0.42, 0.055); g.lineTo(-0.34, 0.085); g.arc(-0.36, 0, 0.05, 1, 5.2, false); }); for (const x of [-0.2, 0.08, 0.32]) line(0.018, ground, x, -0.07, x, 0.07); g.restore();
  fill(blue, () => g.ellipse(0.5, 0.52, 0.13, 0.13, 0, 0, 7)); fill(ground, () => g.ellipse(0.5, 0.52, 0.085, 0.085, 0, 0, 7)); for (let i = 0; i < 4; i++) line(0.02, blue, 0.5 + 0.12 * Math.cos(i * 0.785), 0.52 + 0.12 * Math.sin(i * 0.785), 0.5 - 0.12 * Math.cos(i * 0.785), 0.52 - 0.12 * Math.sin(i * 0.785));
  for (const [x, y] of [[-0.26, 0.63], [-0.14, 0.63], [-0.2, 0.53], [0.18, 0.63], [0.3, 0.63]] as const) fill(blue, () => g.arc(x, y, 0.056, 0, 7));
  line(0.022, blue, -0.86, 0.7, 0.86, 0.7);
  g.restore();
  // scroll
  const y = h * 0.765, sw = w * 0.4, sh = h * 0.062;
  g.fillStyle = '#841b22'; for (const s of [-1, 1]) { poly(g, [[w / 2 + s * sw * 0.86, y - sh * 0.2], [w / 2 + s * sw * 1.12, y - sh * 0.75], [w / 2 + s * sw * 1.05, y + sh * 0.35], [w / 2 + s * sw * 1.13, y + sh * 1.3], [w / 2 + s * sw * 0.86, y + sh * 1.7]]); g.fill(); }
  g.fillStyle = scarlet; g.beginPath(); g.moveTo(w / 2 - sw, y - sh * 0.4); g.quadraticCurveTo(w / 2, y + sh * 1.3, w / 2 + sw, y - sh * 0.4); g.lineTo(w / 2 + sw, y + sh * 1.6); g.quadraticCurveTo(w / 2, y + sh * 3.3, w / 2 - sw, y + sh * 1.6); g.closePath(); g.fill();
  const s = 'UNITED STATES ARMY', px = h * 0.068; g.font = `700 ${px}px "Gill Sans","Gill Sans MT","Trebuchet MS",sans-serif`; g.fillStyle = '#e8dec6'; g.textAlign = 'center'; g.textBaseline = 'middle';
  // set letter by letter along the curve
  const gap = px * 0.1, widths = [...s].map((ch) => g.measureText(ch).width + gap); let x = -widths.reduce((a, b) => a + b, 0) / 2;
  [...s].forEach((ch, i) => { const c = x + widths[i]! / 2, q = c / sw; x += widths[i]!; g.save(); g.translate(w / 2 + c, y + sh * 1.45 - sh * 0.85 * q * q); g.rotate((-1.7 * sh * q) / sw); g.fillText(ch, 0, 0); g.restore(); });
}

/** Weave, a sewn hem, and (for old cloth) handling, smoke and faded folds. `age` 0..1. */
export function finishCloth(g: G2, w: number, h: number, age: number, seed = 7): void {
  let s = seed; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  g.save();
  g.globalAlpha = 0.035; g.fillStyle = '#000'; for (let x = 0; x < w; x += 2) g.fillRect(x, 0, 1, h); for (let y = 0; y < h; y += 2) g.fillRect(0, y, w, 1);
  g.globalAlpha = 0.28; g.strokeStyle = '#1a120c'; g.lineWidth = 1.5; g.strokeRect(9, 9, w - 18, h - 18);
  g.globalAlpha = 1;
  for (let i = 0; i < 120 * age; i++) { const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 130, q = g.createRadialGradient(x, y, 0, x, y, r), a = 0.03 + rnd() * 0.06; q.addColorStop(0, `rgba(74,48,20,${a})`); q.addColorStop(1, 'rgba(74,48,20,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  // it was kept folded in eight
  if (age > 0.2) for (const [x0, y0, x1, y1] of [[w / 4, 0, w / 4, h], [w / 2, 0, w / 2, h], [(3 * w) / 4, 0, (3 * w) / 4, h], [0, h / 2, w, h / 2]] as const) { g.strokeStyle = 'rgba(255,240,205,0.10)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.strokeStyle = 'rgba(30,16,6,0.16)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + 3, y0 + 3); g.lineTo(x1 + 3, y1 + 3); g.stroke(); }
  g.restore();
}
