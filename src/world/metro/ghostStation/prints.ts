import * as THREE from 'three';
import { rng } from '../../concourse/geo';
import { emblemStrokes } from './emblem';
import { ATLAS_SIZE as S, PRINT_RECTS as RECT, type PrintName } from './printBag';

/** Everything printed, painted or lettered, drawn into one 2048 atlas. Fictional names throughout. */
type G2 = CanvasRenderingContext2D;
const SERIF = '"Baskerville","Libre Baskerville",Georgia,serif', SANS = '"Gill Sans","Gill Sans MT","Trebuchet MS",sans-serif', COND = '"Avenir Next Condensed","Futura","Arial Narrow",sans-serif';
const rnd = rng(1941);
export function drawEmblem(g: G2, cx: number, cy: number, r: number, ink: string): void {
  g.save(); g.strokeStyle = ink; g.lineJoin = 'miter'; g.lineCap = 'butt';
  g.lineWidth = r * 0.12; g.beginPath(); g.arc(cx, cy, r * 0.94, 0, Math.PI * 2); g.stroke();
  for (const s of emblemStrokes()) { g.lineWidth = r * s.width; g.beginPath(); s.points.forEach(([x, y], i) => (i ? g.lineTo(cx + x * r, cy - y * r) : g.moveTo(cx + x * r, cy - y * r))); g.stroke(); }
  g.restore();
}
/** Foxing, folds and handling, over whatever has been drawn. */
function age(g: G2, w: number, h: number, k = 1): void {
  g.save();
  for (let i = 0; i < 90 * k; i++) { const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * 26; const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(92,58,22,${0.05 + rnd() * 0.08})`); q.addColorStop(1, 'rgba(92,58,22,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  const e = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.56); e.addColorStop(0, 'rgba(70,42,14,0)'); e.addColorStop(1, `rgba(70,42,14,${0.34 * k})`); g.fillStyle = e; g.fillRect(0, 0, w, h);
  g.restore();
}
const text = (g: G2, s: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = 'center', spacing = 0): void => { g.font = font; g.fillStyle = fill; g.textAlign = align; g.letterSpacing = `${spacing}px`; g.fillText(s, x + (align === 'center' ? spacing / 2 : 0), y); };
function para(g: G2, s: string, x: number, y: number, w: number, lh: number): number { let line = ''; for (const word of s.split(' ')) { const t = line ? `${line} ${word}` : word; if (g.measureText(t).width > w) { g.fillText(line, x, y); y += lh; line = word; } else line = t; } g.fillText(line, x, y); return y + lh; }

const DRAW: Record<PrintName, (g: G2, w: number, h: number) => void> = {
  map(g, w, h) {
    g.fillStyle = '#d9c9a0'; g.fillRect(0, 0, w, h);
    const ink = '#27303a', red = '#8f2a1c';
    g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(18, 18, w - 36, h - 36); g.lineWidth = 1; g.strokeRect(26, 26, w - 52, h - 52);
    drawEmblem(g, 92, 92, 44, ink);
    text(g, 'PUBLIC SHELTER', 160, 88, `600 46px ${SANS}`, ink, 'left', 6); text(g, 'MERIDIAN · OLD PLATFORM · FOR 400 PERSONS', 162, 122, `22px ${SANS}`, ink, 'left', 2);
    text(g, 'JANUARY 1941', w - 50, 84, `24px ${SANS}`, ink, 'right', 2); text(g, 'Sheet 3', w - 50, 116, `italic 22px ${SERIF}`, ink, 'right');
    // plan, north to the right
    const x0 = 110, x1 = 830, yT = 250, yB = 372, z = (m: number): number => x0 + ((m - 94.6) / 60) * (x1 - x0);
    g.fillStyle = '#cdbb8d'; g.fillRect(x0, yT, x1 - x0, yB - yT); g.fillStyle = '#b7a678'; g.fillRect(x0, yT, x1 - x0, 48);
    g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(x0, yT, x1 - x0, yB - yT); g.lineWidth = 1.5;
    for (const y of [yT + 15, yT + 33]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
    for (let x = x0 + 5; x < x1; x += 9) { g.beginPath(); g.moveTo(x, yT + 10); g.lineTo(x, yT + 38); g.stroke(); }
    g.fillStyle = '#efe4c4'; g.fillRect(z(104.5), yT + 7, z(119.5) - z(104.5), 34); g.strokeRect(z(104.5), yT + 7, z(119.5) - z(104.5), 34);
    text(g, 'FIRST AID', (z(104.5) + z(119.5)) / 2, yT + 31, `600 17px ${SANS}`, red, 'center', 1);
    const box = (a: number, b: number, d: number): void => { g.fillStyle = '#efe4c4'; g.fillRect(z(a), yB - d, z(b) - z(a), d - 3); g.strokeRect(z(a), yB - d, z(b) - z(a), d - 3); };
    for (const s of [104.3, 114.7]) for (let k = 0; k < 4; k++) box(s + k * 1.95, s + (k + 1) * 1.95, 18);
    box(126.2, 129.4, 40); box(131, 133.6, 18); box(136, 138.6, 13); box(141.2, 143.8, 13);
    const lab = (s: string, m: number, y: number): void => text(g, s, z(m), y, `19px ${SANS}`, ink, 'center', 1);
    lab('BUNKS 1–24', 113, yB + 34); lab('CANTEEN', 129.6, yB + 34); lab('MASKS', 140, yB + 34); text(g, 'WARDEN', z(100), yB + 34, `19px ${SANS}`, ink, 'left', 1);
    g.beginPath(); g.moveTo(z(97.6) - 12, yB); g.lineTo(z(97.6) - 12, yB + 40); g.moveTo(z(97.6) + 12, yB); g.lineTo(z(97.6) + 12, yB + 40); g.stroke(); text(g, 'way in', z(97.6) - 20, yB + 60, `italic 20px ${SERIF}`, ink, 'center');
    // the old way, added by hand: out of the north end, round, and down
    g.strokeStyle = red; g.lineWidth = 4; g.setLineDash([13, 9]); g.beginPath(); g.moveTo(x1, yT + 84); g.bezierCurveTo(900, yT + 84, 935, yT + 40, 948, yT - 10); g.bezierCurveTo(958, yT - 50, 905, yT - 72, 872, yT - 48); g.bezierCurveTo(842, yT - 22, 880, yT + 6, 960, yT + 150); g.lineTo(968, 470); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(956, 456); g.lineTo(969, 478); g.lineTo(980, 454); g.stroke();
    text(g, 'old service way', 806, yT - 48, `italic 26px ${SERIF}`, red, 'right'); text(g, 'wardens only', 806, yT - 22, `italic 21px ${SERIF}`, red, 'right');
    g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(880, 172); g.lineTo(950, 172); g.moveTo(938, 164); g.lineTo(952, 172); g.lineTo(938, 180); g.stroke(); text(g, 'N', 866, 180, `600 24px ${SERIF}`, ink);
    // section: how far down it goes
    const sy = 500; g.lineWidth = 2; g.beginPath(); g.moveTo(80, sy); g.lineTo(944, sy); g.stroke(); for (let x = 80; x < 944; x += 22) { g.beginPath(); g.moveTo(x, sy); g.lineTo(x - 9, sy + 9); g.stroke(); }
    text(g, 'SECTION LOOKING WEST', 82, sy - 12, `18px ${SANS}`, ink, 'left', 2); text(g, 'street', 930, sy - 10, `italic 19px ${SERIF}`, ink, 'right');
    g.fillStyle = '#efe4c4'; g.beginPath(); g.moveTo(130, sy + 62); g.lineTo(130, sy + 40); g.quadraticCurveTo(300, sy + 12, 470, sy + 40); g.lineTo(470, sy + 62); g.closePath(); g.fill(); g.stroke(); text(g, 'THIS PLATFORM  33 ft', 300, sy + 56, `18px ${SANS}`, ink);
    g.strokeStyle = red; g.lineWidth = 4; g.setLineDash([13, 9]); g.beginPath(); g.moveTo(470, sy + 56); g.lineTo(560, sy + 66); g.lineTo(640, sy + 104); g.lineTo(600, sy + 122); g.lineTo(720, sy + 158); g.lineTo(800, sy + 164); g.stroke(); g.setLineDash([]); text(g, '125 ft', 812, sy + 170, `italic 26px ${SERIF}`, red, 'left'); text(g, '?', 896, sy + 172, `italic 34px ${SERIF}`, red, 'left');
    g.strokeStyle = 'rgba(70,45,15,.28)'; g.lineWidth = 2; for (const x of [w / 3, (2 * w) / 3]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 3, h); g.stroke(); } g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2 + 2); g.stroke();
    age(g, w, h, 1.1);
  },
  paper(g, w, h) {
    g.fillStyle = '#d6cbad'; g.fillRect(0, 0, w, h); const k = '#1d1a16';
    text(g, 'The Meridian Courier', w / 2, 62, `700 50px "Old English Text MT","Luminari",${SERIF}`, k);
    g.fillStyle = k; g.fillRect(24, 78, w - 48, 2); g.fillRect(24, 104, w - 48, 1.5);
    text(g, 'No. 9,214', 28, 98, `15px ${SERIF}`, k, 'left'); text(g, 'TUESDAY, 14 JANUARY 1941', w / 2, 98, `15px ${SERIF}`, k, 'center', 1); text(g, 'One Penny', w - 28, 98, `15px ${SERIF}`, k, 'right');
    text(g, 'A QUIET NIGHT', w / 2, 164, `700 58px ${SERIF}`, k, 'center', 1); text(g, 'Trams running on all lines · Schools to open at ten', w / 2, 194, `italic 21px ${SERIF}`, k);
    const body = 'The city passed a second quiet night and wardens report every shelter in good order. At the old Meridian platform some three hundred slept in comfort, and the canteen served tea until past midnight. A piano has been promised. The Corporation reminds the public to carry masks and to keep the stairs clear. Snow lay in the parks this morning and the river was still. Mrs. Alder of Quay Street has knitted forty pairs of socks since November and asks only for more wool. The Orpheum will play at two and at five. Bread and milk as usual. Sunrise at three minutes past eight.';
    g.font = `13.5px ${SERIF}`; g.textAlign = 'left'; g.letterSpacing = '0px'; g.fillStyle = 'rgba(29,26,22,.86)';
    const cw = (w - 48 - 36) / 3;
    for (let c = 0; c < 3; c++) { let y = 226; const words = body.split(' '), off = c * 31; const s = [...words.slice(off), ...words.slice(0, off), ...words].join(' '); g.save(); g.beginPath(); g.rect(20, 208, w - 40, h - 232); if (c === 1) g.rect(0, 0, 0, 0); g.clip(); const x = 24 + c * (cw + 18); if (c === 1) { g.fillStyle = '#8d8268'; g.fillRect(x, 212, cw, 150); g.fillStyle = '#5a523f'; g.fillRect(x, 300, cw, 62); g.fillStyle = '#c4b893'; g.beginPath(); g.arc(x + cw * 0.7, 252, 16, 0, 7); g.fill(); g.fillStyle = '#3b3528'; for (let q = 0; q < 7; q++) g.fillRect(x + 6 + q * 23, 288 - (q * 37) % 40, 16, 60); g.fillStyle = 'rgba(29,26,22,.86)'; y = 382; } para(g, s, x, y, cw, 16.2); g.restore(); }
    g.fillStyle = 'rgba(40,28,10,.22)'; g.fillRect(0, h / 2 - 1, w, 3); age(g, w, h, 0.8);
  },
  rules(g, w, h) {
    g.fillStyle = '#d8cfb4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1f3b2c'; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24);
    text(g, 'SHELTER', w / 2, 82, `700 58px ${SANS}`, '#1f3b2c', 'center', 6); text(g, 'REGULATIONS', w / 2, 124, `600 34px ${SANS}`, '#1f3b2c', 'center', 6);
    g.fillStyle = '#1f3b2c'; g.fillRect(60, 142, w - 120, 3); g.textAlign = 'left'; g.letterSpacing = '0px';
    let y = 184; ['Bunks are allotted by the Warden.', 'Keep the platform edge clear.', 'Lamps are lowered at half past ten.', 'Carry your mask at all times.', 'Children sleep on the middle tier.', 'Tea at six. Please return your cup.', 'No one may use the old service way.'].forEach((s, i) => { g.font = `600 27px ${SANS}`; g.fillStyle = '#8f2a1c'; g.fillText(`${i + 1}`, 44, y); g.font = `25px ${SANS}`; g.fillStyle = '#26241e'; y = para(g, s, 78, y, w - 124, 29) + 17; });
    text(g, 'J. Hallam, Warden', w - 48, h - 46, `italic 30px ${SERIF}`, '#26303a', 'right'); age(g, w, h, 0.7);
  },
  tablet(g, w, h) {
    // mosaic name tablet: every stroke broken into small tesserae
    const field = (x: number, y: number): string => { const e = Math.min(x, y, w - x, h - y); return e < 14 ? '#d8cba4' : e < 26 ? '#8c6a24' : e < 34 ? '#d8cba4' : '#12402c'; };
    const t = document.createElement('canvas'); t.width = w; t.height = h; const q = t.getContext('2d')!; q.fillStyle = '#000'; q.fillRect(0, 0, w, h);
    text(q, 'MERIDIAN · 1910', w / 2, h / 2 + 34, `600 98px "Optima","Copperplate",${SERIF}`, '#fff', 'center', 12);
    const m = q.getImageData(0, 0, w, h).data, c = 8;
    g.fillStyle = '#4a4232'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += c) for (let x = 0; x < w; x += c) { const on = m[(Math.min(h - 1, y + 4) * w + Math.min(w - 1, x + 4)) * 4]! > 110; g.fillStyle = on ? '#e6dab5' : field(x + 4, y + 4); g.globalAlpha = 0.78 + 0.22 * rnd(); g.fillRect(x + 0.7, y + 0.7, c - 1.4, c - 1.4); } g.globalAlpha = 1;
  },
  carName(g, w, h) { g.fillStyle = '#c5b288'; g.fillRect(0, 0, w, h); text(g, 'MERIDIAN  RAILWAY', w / 2 + 2, h / 2 + 24, `600 66px "Copperplate",${SERIF}`, '#4e3410', 'center', 16); text(g, 'MERIDIAN  RAILWAY', w / 2, h / 2 + 22, `600 66px "Copperplate",${SERIF}`, '#8a6420', 'center', 16); },
  firstAid(g, w, h) { g.fillStyle = '#14573a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e6dfc8'; g.lineWidth = 7; g.strokeRect(12, 12, w - 24, h - 24); g.fillStyle = '#e6dfc8'; g.fillRect(w / 2 - 28, 50, 56, 168); g.fillRect(w / 2 - 84, 106, 168, 56); text(g, 'FIRST AID', w / 2, 282, `700 48px ${SANS}`, '#e6dfc8', 'center', 2); text(g, 'POST', w / 2, 336, `700 48px ${SANS}`, '#e6dfc8', 'center', 6); age(g, w, h, 0.5); },
  firstAidRules(g, w, h) { g.fillStyle = '#d8cfb4'; g.fillRect(0, 0, w, h); text(g, 'SISTER ON DUTY', w / 2, 48, `600 25px ${SANS}`, '#14573a', 'center', 1); g.fillStyle = '#26241e'; for (let i = 0; i < 9; i++) { g.globalAlpha = 0.55; g.fillRect(24, 84 + i * 30, w - 48, 1.5); } g.globalAlpha = 1; ['Mon  A. Reed', 'Tue  M. Osei', 'Wed  A. Reed', 'Thu  C. Lind', 'Fri  M. Osei', 'Sat  C. Lind', 'Sun  —'].forEach((s, i) => text(g, s, 30, 80 + i * 30, `italic 22px ${SERIF}`, '#26303a', 'left')); age(g, w, h, 0.7); },
  carEnd(g, w, h) { g.fillStyle = '#14573a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e6dfc8'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); text(g, 'FIRST AID POST', w / 2, 70, `700 56px ${SANS}`, '#e6dfc8', 'center', 5); },
  carNumber(g, w, h) { g.fillStyle = '#c5b288'; g.fillRect(0, 0, w, h); text(g, '47', w / 2, 78, `700 82px "Copperplate",${SERIF}`, '#8a6420', 'center', 4); },
  adTea(g, w, h) { g.fillStyle = '#9c3a1f'; g.fillRect(0, 0, w, h); g.fillStyle = '#e6d6a6'; g.beginPath(); g.ellipse(100, 100, 62, 30, 0, 0, 7); g.fill(); g.fillRect(58, 98, 84, 46); g.beginPath(); g.ellipse(100, 144, 42, 20, 0, 0, 7); g.fill(); text(g, 'ALDER’S TEA', 330, 96, `700 48px ${SERIF}`, '#f0e4bd'); text(g, 'warm to the last cup', 330, 140, `italic 29px ${SERIF}`, '#f0e4bd'); age(g, w, h, 0.5); },
  adMask(g, w, h) { g.fillStyle = '#d9c89a'; g.fillRect(0, 0, w, h); text(g, 'YOUR MASK', w / 2, 92, `800 66px ${COND}`, '#1f3b5a', 'center', 3); text(g, 'goes where you go', w / 2, 146, `italic 36px ${SERIF}`, '#8f2a1c'); age(g, w, h, 0.5); },
  adSoap(g, w, h) { g.fillStyle = '#23504e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#dccf9e'; g.lineWidth = 4; for (const r of [30, 46, 20]) { g.beginPath(); g.arc(80 + r, 60 + r, r, 0, 7); g.stroke(); } text(g, 'HARBOUR SOAP', 320, 96, `700 44px ${COND}`, '#e9dcb0', 'center', 2); text(g, 'a clean start', 320, 142, `italic 30px ${SERIF}`, '#e9dcb0'); age(g, w, h, 0.5); },
  adQuiet(g, w, h) { g.fillStyle = '#c9b27a'; g.fillRect(0, 0, w, h); text(g, 'Someone is sleeping.', w / 2, 94, `italic 46px ${SERIF}`, '#26303a'); text(g, 'QUIET PLEASE', w / 2, 146, `700 36px ${SANS}`, '#26303a', 'center', 6); age(g, w, h, 0.5); },
  shelterSign(g, w, h) { g.fillStyle = '#ddd2b2'; g.fillRect(0, 0, w, h); drawEmblem(g, 118, h / 2, 80, '#1b2a38'); text(g, 'SHELTER', 232, 118, `700 104px ${SANS}`, '#1b2a38', 'left', 8); text(g, 'BUNKS · CANTEEN · FIRST AID  →', 236, 178, `600 36px ${SANS}`, '#8f2a1c', 'left', 2); age(g, w, h, 0.7); },
  numbers(g, w, h) { for (let i = 0; i < 24; i++) { const c = w / 24; g.fillStyle = '#d9ceb0'; g.fillRect(i * c, 0, c, h); text(g, String(i + 1), (i + 0.5) * c, 62, `700 40px ${SANS}`, '#26303a'); } },
  maskNotice(g, w, h) { g.fillStyle = '#1b2a38'; g.fillRect(0, 0, w, h); text(g, 'HANG YOUR', w / 2, 100, `700 56px ${SANS}`, '#e3d8b6', 'center', 3); text(g, 'MASK HERE', w / 2, 164, `700 56px ${SANS}`, '#e3d8b6', 'center', 3); g.strokeStyle = '#e3d8b6'; g.lineWidth = 7; g.strokeRect(w / 2 - 70, 250, 140, 130); g.beginPath(); g.moveTo(w / 2 - 70, 256); g.quadraticCurveTo(w / 2, 180, w / 2 + 70, 256); g.stroke(); text(g, 'and take it when you go', w / 2, 438, `italic 34px ${SERIF}`, '#e3d8b6'); age(g, w, h, 0.4); },
  canteen(g, w, h) { g.fillStyle = '#20211d'; g.fillRect(0, 0, w, h); g.globalAlpha = 0.9; text(g, 'CANTEEN', 150, 66, `600 48px ${SANS}`, '#d9d6c8', 'center', 3); text(g, 'tea ½d   cocoa 1d   bun 1d', 370, 118, `italic 38px ${SERIF}`, '#d9d6c8'); g.globalAlpha = 0.1; g.fillStyle = '#d9d6c8'; for (let i = 0; i < 12; i++) g.fillRect(rnd() * w, rnd() * h, 90, 14); g.globalAlpha = 1; },
  tunnel(g, w, h) { g.fillStyle = '#ddd2b2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8f2a1c'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); text(g, 'OLD SERVICE WAY', w / 2, 66, `700 33px ${SANS}`, '#8f2a1c', 'center', 1); text(g, 'WARDENS ONLY', w / 2, 116, `600 32px ${SANS}`, '#8f2a1c', 'center', 4); age(g, w, h, 0.8); },
  logbook(g, w, h) { g.fillStyle = '#ded5ba'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(40,70,110,.35)'; g.lineWidth = 1; for (let y = 44; y < h; y += 26) { g.beginPath(); g.moveTo(12, y); g.lineTo(w - 12, y); g.stroke(); } ['14 Jan. 312 in by nine. All well.', 'Lamps down 10.30', 'Bunk 9 asks for another blanket', '02.15 quiet', '06.00 tea. All clear.'].forEach((s, i) => text(g, s, 20, 66 + i * 52, `italic 25px "Snell Roundhand","Apple Chancery",${SERIF}`, '#1c2c4a', 'left')); g.fillStyle = 'rgba(40,26,8,.3)'; g.fillRect(w / 2 - 3, 0, 6, h); age(g, w, h, 0.5); },
  emblem(g, w, h) { g.fillStyle = '#ddd2b2'; g.fillRect(0, 0, w, h); drawEmblem(g, w / 2, h / 2, w * 0.4, '#1b2a38'); age(g, w, h, 0.5); },
  tin(g, w, h) { g.fillStyle = '#7a2418'; g.fillRect(0, 0, w, h); g.fillStyle = '#d9c48a'; g.fillRect(0, 20, w, 5); g.fillRect(0, h - 25, w, 5); text(g, 'BISCUITS', w / 2, 96, `700 44px ${SERIF}`, '#e6d6a6', 'center', 1); },
  letter(g, w, h) { g.fillStyle = '#e0d8c0'; g.fillRect(0, 0, w, h); ['Dear Tom,', 'we are snug down here', 'and there is singing.', 'The little ones think', 'it is all a great', 'adventure. Come and', 'find us by the clock.', '', 'Always, E.'].forEach((s, i) => text(g, s, 26, 56 + i * 34, `italic 24px "Snell Roundhand","Apple Chancery",${SERIF}`, '#22304a', 'left')); age(g, w, h, 0.5); },
  bunks(g, w, h) { g.fillStyle = '#ddd2b2'; g.fillRect(0, 0, w, h); text(g, 'BUNKS', w / 2, 92, `700 70px ${SANS}`, '#1b2a38', 'center', 6); text(g, 'lights down 10.30', w / 2, 150, `italic 34px ${SERIF}`, '#8f2a1c'); age(g, w, h, 0.6); },
};

/** The atlas, and the steps that draw it (one picture each, to spread over frames). Upload it after the last. */
export function printAtlas(renderer: THREE.WebGLRenderer): { texture: THREE.CanvasTexture; steps: Array<() => void> } {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8a7a58'; g.fillRect(0, 0, S, S);
  const steps = (Object.entries(RECT) as Array<[PrintName, readonly [number, number, number, number]]>).map(([name, [x, y, w, h]]) => (): void => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.textBaseline = 'alphabetic';
    DRAW[name](g, w, h);
    g.restore();
  });
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return { texture, steps };
}
