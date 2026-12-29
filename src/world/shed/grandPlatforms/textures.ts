import * as THREE from 'three';
import { keepLive } from '../../../core/release';

/**
 * Museum-grade CanvasTextures for the Restored Grandeur upstairs platforms.
 * All textures use `flipY = false` to match glTF UV exports (v=0 at top, v=1 at bottom).
 */

const SERIF = '"Didot", "Bodoni 72", "Bodoni MT", "Georgia", "Times New Roman", serif';
const SANS = '"Helvetica Neue", "Arial Narrow", Arial, sans-serif';

export type PlatformBoardTier = 'A' | 'FW' | 'FE' | 'C';

export interface SplitFlapEntry {
  time: string;
  dest: string;
  plat: string;
  rem: string;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  return [c, g];
}

function finishTexture(
  c: HTMLCanvasElement,
  renderer: THREE.WebGLRenderer,
  live = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.flipY = false;
  tex.needsUpdate = true;
  return live ? keepLive(tex) : tex;
}

function drawDecoBorder(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  outerW = 5,
  innerInset = 12,
): void {
  g.strokeStyle = color;
  g.lineWidth = outerW;
  g.strokeRect(x, y, w, h);
  g.lineWidth = Math.max(1.5, outerW * 0.4);
  g.strokeRect(x + innerInset, y + innerInset, w - innerInset * 2, h - innerInset * 2);
  g.fillStyle = color;
  const r = Math.max(4, innerInset * 0.55);
  for (const [cx, cy] of [
    [x + innerInset, y + innerInset],
    [x + w - innerInset, y + innerInset],
    [x + innerInset, y + h - innerInset],
    [x + w - innerInset, y + h - innerInset],
  ] as const) {
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
}

// ---------------------------------------------------------------------------------------------
// 1. Live Per-Platform Split-Flap Departure Board (`platSplitFlap`)
// ---------------------------------------------------------------------------------------------

const BOARD_W = 1024;
const BOARD_H = 768;
const C_TIME = 5;
const C_DEST = 14;
const C_PLAT = 3;
const C_REM = 8;
const TOTAL_CELLS = C_TIME + C_DEST + C_PLAT + C_REM;

function padCell(s: string, n: number): string {
  return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length);
}

export function splitFlapRowChars(e: SplitFlapEntry): string[] {
  return (padCell(e.time, C_TIME) + padCell(e.dest, C_DEST) + padCell(e.plat, C_PLAT) + padCell(e.rem, C_REM)).split('');
}

interface BoardTheme {
  title: string;
  subtitle: string;
  bg: string;
  headerAccent: string;
  rule: string;
  subText: string;
  flapBody: string;
  platHead: string;
}

const BOARD_THEMES: Record<PlatformBoardTier, BoardTheme> = {
  FW: {
    title: 'FLAGSHIP WEST',
    subtitle: 'THE SUN PROMENADE  ·  DEPARTURES',
    bg: '#0c1210',
    headerAccent: '#f0cf80',
    rule: '#c9a24e',
    subText: '#c8b17b',
    flapBody: '#20211d',
    platHead: 'CAR',
  },
  FE: {
    title: 'FLAGSHIP EAST',
    subtitle: 'ARRIVALS & PORTER GALLERY',
    bg: '#0d1316',
    headerAccent: '#e8d098',
    rule: '#b89448',
    subText: '#9fb1b6',
    flapBody: '#1b2022',
    platHead: 'CAR',
  },
  A: {
    title: 'PLATFORMS 1 & 2',
    subtitle: 'CONTINENTAL EXPRESS',
    bg: '#14110c',
    headerAccent: '#f2d38a',
    rule: '#d2aa54',
    subText: '#c9b482',
    flapBody: '#262119',
    platHead: 'PLT',
  },
  C: {
    title: 'PLATFORMS 3 & 4',
    subtitle: 'OVERNIGHT SLEEPER & MAIL',
    bg: '#0a1411',
    headerAccent: '#e6c372',
    rule: '#ad8940',
    subText: '#95b2a4',
    flapBody: '#18211d',
    platHead: 'PLT',
  },
};

export interface SplitFlapCanvas {
  tier: PlatformBoardTier;
  texture: THREE.CanvasTexture;
  drawRow(rowIdx: number, chars: readonly string[] | null, entry: SplitFlapEntry): void;
  markDirty(): void;
}

export function createSplitFlapCanvas(
  renderer: THREE.WebGLRenderer,
  tier: PlatformBoardTier,
  initialRows: readonly SplitFlapEntry[],
): SplitFlapCanvas {
  const theme = BOARD_THEMES[tier];
  const [c, g] = makeCanvas(BOARD_W, BOARD_H);

  const marginX = 36;
  const colGap = 16;
  const availW = BOARD_W - marginX * 2 - colGap * 3;
  const cellW = Math.floor(availW / TOTAL_CELLS);
  const cellH = 66;
  const rowPitch = 78;
  const topY = 232;

  const colX = [
    marginX,
    marginX + C_TIME * cellW + colGap,
    marginX + (C_TIME + C_DEST) * cellW + colGap * 2,
    marginX + (C_TIME + C_DEST + C_PLAT) * cellW + colGap * 3,
  ] as const;

  const drawStatic = (): void => {
    g.fillStyle = theme.bg;
    g.fillRect(0, 0, BOARD_W, BOARD_H);
    drawDecoBorder(g, 14, 14, BOARD_W - 28, BOARD_H - 28, theme.rule, 4, 10);

    // Header title
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = theme.headerAccent;
    g.font = `600 58px ${SERIF}`;
    g.fillText(theme.title, BOARD_W / 2, 82);

    g.fillStyle = theme.subText;
    g.font = `500 22px ${SERIF}`;
    g.fillText(theme.subtitle, BOARD_W / 2, 130);

    // Double brass rule
    g.fillStyle = theme.rule;
    g.fillRect(marginX, 158, BOARD_W - marginX * 2, 3.5);
    g.fillRect(marginX + 36, 166, BOARD_W - (marginX + 36) * 2, 1.5);

    // Column headings
    g.textAlign = 'left';
    g.fillStyle = theme.subText;
    g.font = `600 20px ${SANS}`;
    g.fillText('TIME', colX[0], 202);
    g.fillText('DESTINATION / SERVICE', colX[1], 202);
    g.fillText(theme.platHead, colX[2], 202);
    g.fillText('STATUS', colX[3], 202);

    // Bottom footer rule
    const footY = BOARD_H - 52;
    g.fillStyle = theme.rule;
    g.fillRect(marginX + 48, footY - 16, BOARD_W - (marginX + 48) * 2, 1.5);
    g.textAlign = 'center';
    g.fillStyle = theme.subText;
    g.font = `500 18px ${SERIF}`;
    g.fillText('GRAND MERIDIAN TERMINAL  ·  EST. 1910', BOARD_W / 2, footY + 6);
  };

  const remColor = (rem: string): string => {
    const up = rem.trim().toUpperCase();
    if (up === 'DELAYED' || up === 'HOLD') return '#f09454';
    if (up === 'BOARDING' || up === 'ARRIVING' || up === 'AT PLT') return '#ffe7a2';
    if (up === 'DEPARTED' || up === 'DUE') return '#d4b882';
    return '#f4e6c4';
  };

  const drawCell = (x: number, y: number, ch: string, color: string): void => {
    g.fillStyle = theme.flapBody;
    g.beginPath();
    g.roundRect(x + 1, y, cellW - 2, cellH, 4);
    g.fill();
    g.strokeStyle = '#070605';
    g.lineWidth = 1.5;
    g.stroke();

    // Subtle upper flap specular lift
    g.fillStyle = 'rgba(255, 240, 208, 0.06)';
    g.fillRect(x + 2, y + 2, cellW - 4, cellH / 2 - 2);

    if (ch.trim()) {
      g.fillStyle = color;
      g.font = `700 38px ${SANS}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(ch, x + cellW / 2, y + cellH / 2 + 2);
    }

    // Center mechanical split hairline & pins
    g.fillStyle = '#050403';
    g.fillRect(x + 1, y + cellH / 2 - 1, cellW - 2, 2);
    g.fillStyle = 'rgba(255, 232, 192, 0.12)';
    g.fillRect(x + 1, y + cellH / 2 + 1, cellW - 2, 1);
  };

  const drawRow = (rowIdx: number, chars: readonly string[] | null, entry: SplitFlapEntry): void => {
    const y = topY + rowIdx * rowPitch;
    g.fillStyle = theme.bg;
    g.fillRect(marginX - 4, y - 4, BOARD_W - (marginX - 4) * 2, rowPitch);
    const list = chars ?? splitFlapRowChars(entry);
    const statusCol = remColor(entry.rem);
    for (let i = 0; i < TOTAL_CELLS; i++) {
      let cx: number;
      let color = '#f4e6c4';
      if (i < C_TIME) cx = colX[0] + i * cellW;
      else if (i < C_TIME + C_DEST) cx = colX[1] + (i - C_TIME) * cellW;
      else if (i < C_TIME + C_DEST + C_PLAT) cx = colX[2] + (i - C_TIME - C_DEST) * cellW;
      else {
        cx = colX[3] + (i - C_TIME - C_DEST - C_PLAT) * cellW;
        color = statusCol;
      }
      drawCell(cx, y, list[i] ?? ' ', color);
    }
  };

  drawStatic();
  for (let i = 0; i < initialRows.length; i++) {
    drawRow(i, null, initialRows[i]!);
  }

  const texture = finishTexture(c, renderer, true);

  return {
    tier,
    texture,
    drawRow,
    markDirty(): void {
      texture.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// 2. Departure Terrace Brass Standing Menu (`platMenuBoard`)
// ---------------------------------------------------------------------------------------------

export function makeMenuBoardTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 768;
  const H = 1024;
  const [c, g] = makeCanvas(W, H);

  // Warm cream vellum ground with gentle vignette
  const bg = g.createRadialGradient(W / 2, H * 0.45, 60, W / 2, H * 0.5, H * 0.65);
  bg.addColorStop(0, '#f7efdc');
  bg.addColorStop(0.7, '#efe1c2');
  bg.addColorStop(1, '#dfd0ab');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  drawDecoBorder(g, 24, 24, W - 48, H - 48, '#6a4b1f', 5, 14);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#4e3514';
  g.font = `600 22px ${SERIF}`;
  g.fillText('GRAND MERIDIAN  ·  PLATFORM FW', W / 2, 86);

  g.fillStyle = '#1b140c';
  g.font = `700 50px ${SERIF}`;
  g.fillText('THE SUN PROMENADE', W / 2, 138);

  g.fillStyle = '#735325';
  g.font = `italic 24px ${SERIF}`;
  g.fillText('Departure Terrace & Tea Service', W / 2, 178);

  // Decorative diamond divider
  g.strokeStyle = '#8b6830';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(120, 214);
  g.lineTo(W / 2 - 22, 214);
  g.moveTo(W / 2 + 22, 214);
  g.lineTo(W - 120, 214);
  g.stroke();
  g.fillStyle = '#8b6830';
  g.beginPath();
  g.moveTo(W / 2, 204);
  g.lineTo(W / 2 + 12, 214);
  g.lineTo(W / 2, 224);
  g.lineTo(W / 2 - 12, 214);
  g.closePath();
  g.fill();

  const sections: Array<{ heading: string; items: ReadonlyArray<readonly [string, string]> }> = [
    {
      heading: 'TEAS & INFUSIONS',
      items: [
        ['Darjeeling First Flush', '2s'],
        ['Earl Grey Imperial', '1s 6d'],
        ['Silver Needle Oolong', '2s 6d'],
        ['Lemon Verbena Tisane', '1s 6d'],
      ],
    },
    {
      heading: 'COFFEE & ESPRESSO',
      items: [
        ['Promenade Espresso', '1s'],
        ['Café au Lait', '1s 6d'],
        ['Vienna Melange', '2s'],
        ['Turkish Brass Pot', '2s 6d'],
      ],
    },
    {
      heading: 'MORNING PASTRIES',
      items: [
        ['Warm Almond Croissant', '1s 3d'],
        ['Lemon Tartlet', '1s 6d'],
        ['Sultana Brioche', '1s'],
        ['Honey Madeleine Trio', '1s 9d'],
      ],
    },
  ];

  let y = 268;
  for (const sec of sections) {
    g.textAlign = 'center';
    g.fillStyle = '#5c1a1e';
    g.font = `700 28px ${SERIF}`;
    g.fillText(sec.heading, W / 2, y);
    g.fillStyle = '#a07a38';
    g.fillRect(W / 2 - 95, y + 20, 190, 1.5);
    y += 58;

    for (const [name, price] of sec.items) {
      g.textAlign = 'left';
      g.fillStyle = '#24190e';
      g.font = `500 25px ${SERIF}`;
      g.fillText(name, 88, y);

      // Subtle dot leader
      g.fillStyle = 'rgba(110, 82, 42, 0.35)';
      for (let dx = 450; dx < 596; dx += 12) {
        g.fillRect(dx, y + 4, 3, 3);
      }

      g.textAlign = 'right';
      g.fillStyle = '#3f2d15';
      g.font = `600 24px ${SERIF}`;
      g.fillText(price, W - 88, y);
      y += 42;
    }
    y += 28;
  }

  g.textAlign = 'center';
  g.fillStyle = '#6f5122';
  g.font = `italic 21px ${SERIF}`;
  g.fillText('Served daily until the 6:55 Flagship departure', W / 2, H - 84);

  return finishTexture(c, renderer);
}

// ---------------------------------------------------------------------------------------------
// 3. Heritage Vitrine Engraved Flagship Route Map (`platVitrineMap`)
// ---------------------------------------------------------------------------------------------

export function makeVitrineMapTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 1280;
  const H = 896;
  const [c, g] = makeCanvas(W, H);

  // Deep Prussian-verde museum enamel ground
  const bg = g.createRadialGradient(W / 2, H * 0.45, 70, W / 2, H * 0.5, W * 0.62);
  bg.addColorStop(0, '#183735');
  bg.addColorStop(0.6, '#0f2325');
  bg.addColorStop(1, '#091418');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Cartographic latitude/longitude hairlines
  g.strokeStyle = 'rgba(218, 179, 98, 0.11)';
  g.lineWidth = 1.2;
  for (let x = 80; x < W - 60; x += 64) {
    g.beginPath();
    g.moveTo(x, 140);
    g.lineTo(x, H - 110);
    g.stroke();
  }
  for (let y = 140; y < H - 100; y += 64) {
    g.beginPath();
    g.moveTo(64, y);
    g.lineTo(W - 64, y);
    g.stroke();
  }

  drawDecoBorder(g, 26, 26, W - 52, H - 52, '#d8b464', 5, 14);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#efd082';
  g.font = `600 48px ${SERIF}`;
  g.fillText('THE FLAGSHIP  ·  HERITAGE & CONSIST', W / 2, 86);
  g.fillStyle = '#bfa05a';
  g.font = `500 22px ${SERIF}`;
  g.fillText('GRAND MERIDIAN TERMINAL   ·   THREE-STOREY CONTINENTAL EXPRESS   ·   EST. 1910', W / 2, 128);
  g.fillStyle = '#d8b464';
  g.fillRect(110, 154, W - 220, 2.5);

  // Engraved elevation profile of the 15-section Flagship consist
  const trainX0 = 96;
  const trainW = W - 192;
  const railY = 398;
  const secCount = 15;
  const secW = trainW / secCount;
  const decks = [3, 2, 3, 3, 2, 3, 3, 2, 2, 2, 3, 2, 2, 2, 3] as const;
  const labels = [
    'BOW', 'LIB', 'GS I', 'GS II', 'SPA', 'GRV', 'ATR', 'DN I', 'DN II', 'CIN', 'RAC', 'NGT', 'ST I', 'ST II', 'STRN',
  ] as const;

  // Rail line
  g.strokeStyle = 'rgba(235, 206, 134, 0.55)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(trainX0 - 20, railY);
  g.lineTo(trainX0 + trainW + 20, railY);
  g.stroke();

  for (let i = 0; i < secCount; i++) {
    const sx = trainX0 + i * secW;
    const sw = secW - 4;
    const h = decks[i] === 3 ? 114 : 82;
    const sy = railY - h - 10;
    const highlight = i === 0 || i === 5 || i === 6 || i === 11;

    g.fillStyle = highlight ? 'rgba(220, 178, 92, 0.24)' : 'rgba(235, 218, 178, 0.10)';
    g.strokeStyle = highlight ? '#f0cf80' : '#c8a65a';
    g.lineWidth = highlight ? 2.5 : 1.5;

    g.beginPath();
    if (i === 0) {
      g.moveTo(sx + sw, sy);
      g.lineTo(sx + 20, sy);
      g.quadraticCurveTo(sx, sy + 18, sx + 4, sy + h);
      g.lineTo(sx + sw, sy + h);
    } else if (i === secCount - 1) {
      g.moveTo(sx, sy);
      g.lineTo(sx + sw - 12, sy);
      g.quadraticCurveTo(sx + sw, sy + 18, sx + sw, sy + h);
      g.lineTo(sx, sy + h);
    } else {
      g.rect(sx, sy, sw, h);
    }
    g.closePath();
    g.fill();
    g.stroke();

    // Night Lounge dome arch
    if (i === 11) {
      g.beginPath();
      g.arc(sx + sw / 2, sy, sw * 0.36, Math.PI, 0);
      g.stroke();
    }

    // Window dots
    g.fillStyle = 'rgba(248, 224, 162, 0.65)';
    for (let d = 0; d < decks[i]!; d++) {
      const wy = railY - 26 - d * 32;
      g.fillRect(sx + 8, wy, sw - 16, 8);
    }

    // Label below rail
    g.textAlign = 'center';
    g.fillStyle = highlight ? '#f6e0a2' : '#bfa878';
    g.font = `600 13px ${SANS}`;
    g.fillText(labels[i]!, sx + sw / 2, railY + 26);
  }

  g.textAlign = 'center';
  g.fillStyle = '#c8aa66';
  g.font = `italic 20px ${SERIF}`;
  g.fillText('428.4 Metres  ·  Wide 3.0 m Meridian Gauge  ·  15 Articulated Salons', W / 2, 466);

  // Lower route schematic
  const rY = 635;
  const stops: ReadonlyArray<readonly [number, string, string]> = [
    [160, 'GRAND MERIDIAN', 'DEP. 6:55'],
    [400, 'ASHGROVE', 'MILE 118'],
    [640, 'HOLLOW BAY', 'MILE 274'],
    [880, 'VESPER FALLS', 'MILE 412'],
    [1120, 'HALCYON', 'TERMINUS'],
  ];

  g.strokeStyle = '#e8c572';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(160, rY);
  g.lineTo(1120, rY);
  g.stroke();
  g.strokeStyle = 'rgba(138, 200, 188, 0.48)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(400, rY);
  g.quadraticCurveTo(560, rY + 88, 760, rY + 88);
  g.lineTo(1000, rY + 88);
  g.stroke();

  for (const [sx, name, sub] of stops) {
    g.fillStyle = '#0f2325';
    g.beginPath();
    g.arc(sx, rY, 15, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#f2d282';
    g.lineWidth = 4;
    g.stroke();

    g.textAlign = 'center';
    g.fillStyle = '#f4e6c6';
    g.font = `600 21px ${SERIF}`;
    g.fillText(name, sx, rY - 38);
    g.fillStyle = '#b99c58';
    g.font = `500 16px ${SANS}`;
    g.fillText(sub, sx, rY + 34);
  }

  g.textAlign = 'center';
  g.fillStyle = '#8cc6ba';
  g.font = `500 18px ${SERIF}`;
  g.fillText('SLEEPER SPUR  →  ELSEWHERE & LANTERN SOUND', 760, rY + 118);

  g.fillStyle = '#b39048';
  g.font = `600 18px ${SERIF}`;
  g.fillText('HERITAGE ARCHIVE  ·  COMMISSIONED OCTOBER 1910', W / 2, H - 70);

  return finishTexture(c, renderer);
}

// ---------------------------------------------------------------------------------------------
// 4. Sleeper Carriage-Number Enamel Plaques (`CAR I`..`CAR VI`, `platCarriageSign`)
// ---------------------------------------------------------------------------------------------

export const CARRIAGE_LABELS = ['CAR I', 'CAR II', 'CAR III', 'CAR IV', 'CAR V', 'CAR VI'] as const;

export function makeCarriageSignTexture(
  renderer: THREE.WebGLRenderer,
  label: string,
): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const [c, g] = makeCanvas(W, H);

  // Heritage deep green-black cast enamel
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#162922');
  bg.addColorStop(0.5, '#0c1813');
  bg.addColorStop(1, '#09120e');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  drawDecoBorder(g, 16, 16, W - 32, H - 32, '#cfa652', 5, 10);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#b8944a';
  g.font = `600 26px ${SERIF}`;
  g.fillText('SLEEPER & MAIL EXPRESS', W / 2, 74);

  g.fillStyle = '#f4e6c6';
  g.font = `700 88px ${SERIF}`;
  g.fillText(label, W / 2, 152);

  g.fillStyle = '#cfa652';
  g.fillRect(116, 206, W - 232, 2.5);

  return finishTexture(c, renderer);
}

// ---------------------------------------------------------------------------------------------
// 5. Customs / Porter Dispatch Ledger (`hallLedgerPage`)
// ---------------------------------------------------------------------------------------------

export function makePlatformLedgerTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 1024;
  const H = 768;
  const [c, g] = makeCanvas(W, H);

  g.fillStyle = '#f0e4c8';
  g.fillRect(0, 0, W, H);

  const gut = g.createLinearGradient(W / 2 - 44, 0, W / 2 + 44, 0);
  gut.addColorStop(0, 'rgba(72, 48, 22, 0)');
  gut.addColorStop(0.5, 'rgba(54, 34, 14, 0.30)');
  gut.addColorStop(1, 'rgba(72, 48, 22, 0)');
  g.fillStyle = gut;
  g.fillRect(W / 2 - 44, 0, 88, H);

  for (const px of [24, W / 2 + 24]) {
    const pw = W / 2 - 48;
    g.strokeStyle = 'rgba(116, 40, 36, 0.52)';
    g.lineWidth = 3;
    g.strokeRect(px, 28, pw, H - 56);
    g.strokeStyle = 'rgba(168, 128, 52, 0.50)';
    g.lineWidth = 1.5;
    g.strokeRect(px + 8, 36, pw - 16, H - 72);
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#5a1e1d';
  g.font = `600 22px ${SERIF}`;
  g.fillText('CUSTOMS & LUGGAGE MANIFEST', W * 0.25, 78);
  g.fillText('MAIL & DISPATCH LOG', W * 0.75, 78);
  g.fillStyle = '#8b662c';
  g.fillRect(68, 108, W / 2 - 136, 2);
  g.fillRect(W / 2 + 68, 108, W / 2 - 136, 2);

  const leftRows: ReadonlyArray<readonly [string, string, string]> = [
    ['6:08', 'Steamer Trunk ×2', 'CAR II'],
    ['6:19', 'Hatbox · Leather', 'ATR'],
    ['6:31', 'Cedar Valise', 'GRV'],
    ['6:40', 'Royal Mail Sack', 'PLT 3'],
    ['6:44', 'Diplomatic Case', 'BOW'],
  ];
  const rightRows: ReadonlyArray<readonly [string, string, string]> = [
    ['08:12', 'Elsewhere Pouch', 'SEALED'],
    ['08:20', 'Hollow Bay Crates', 'READY'],
    ['08:34', 'Sleeper Express', 'AT PLT'],
    ['08:47', 'Vesper Night Bag', 'SORTED'],
  ];

  const renderPage = (x0: number, rows: ReadonlyArray<readonly [string, string, string]>): void => {
    for (let i = 0; i < 11; i++) {
      const ry = 166 + i * 48;
      g.strokeStyle = 'rgba(120, 94, 58, 0.28)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x0, ry + 16);
      g.lineTo(x0 + 404, ry + 16);
      g.stroke();
      const row = rows[i];
      if (row) {
        g.textAlign = 'left';
        g.fillStyle = '#322416';
        g.font = `italic 19px ${SERIF}`;
        g.fillText(row[0], x0 + 4, ry);
        g.fillText(row[1], x0 + 82, ry);
        g.textAlign = 'right';
        g.font = `600 16px ${SANS}`;
        g.fillStyle = '#5f3f1d';
        g.fillText(row[2], x0 + 398, ry);
      }
    }
  };
  renderPage(54, leftRows);
  renderPage(W / 2 + 54, rightRows);

  return finishTexture(c, renderer);
}

// ---------------------------------------------------------------------------------------------
// 6. Period Broadsheet Front Page (`hallPaperNews`)
// ---------------------------------------------------------------------------------------------

export function makePaperNewsTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 1024;
  const H = 768;
  const [c, g] = makeCanvas(W, H);

  g.fillStyle = '#e5dbc2';
  g.fillRect(0, 0, W, H);
  const fold = g.createLinearGradient(0, H * 0.47, 0, H * 0.53);
  fold.addColorStop(0, 'rgba(60,44,24,0)');
  fold.addColorStop(0.5, 'rgba(60,44,24,0.14)');
  fold.addColorStop(1, 'rgba(60,44,24,0)');
  g.fillStyle = fold;
  g.fillRect(0, 0, W, H);

  g.fillStyle = '#1b1610';
  g.fillRect(36, 28, W - 72, 5);
  g.fillRect(36, 37, W - 72, 1.5);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 66px ${SERIF}`;
  g.fillText('THE MERIDIAN CHRONICLE', W / 2, 84);
  g.fillRect(36, 126, W - 72, 2);
  g.font = `600 18px ${SERIF}`;
  g.fillStyle = '#3a3022';
  g.fillText('MORNING EDITION   ·   OCTOBER 1910   ·   GRAND MERIDIAN TERMINAL   ·   ONE PENNY', W / 2, 148);
  g.fillStyle = '#1b1610';
  g.fillRect(36, 166, W - 72, 3);

  g.textAlign = 'left';
  g.font = `700 40px ${SERIF}`;
  g.fillText('FLAGSHIP PREPARES FOR', 48, 212);
  g.fillText('GOLDEN HOUR DEPARTURE', 48, 256);
  g.fillStyle = '#4a3d2b';
  g.font = `italic 21px ${SERIF}`;
  g.fillText('Promenade platforms restored in travertine, slate, bronze and glass', 48, 294);
  g.fillStyle = '#1b1610';
  g.fillRect(48, 314, 580, 2);

  // Vintage engraving box
  const ex = 656;
  const ey = 190;
  const ew = 320;
  const eh = 230;
  const eg = g.createLinearGradient(ex, ey, ex, ey + eh);
  eg.addColorStop(0, '#c8b896');
  eg.addColorStop(0.65, '#8f7d5e');
  eg.addColorStop(1, '#3d3326');
  g.fillStyle = eg;
  g.fillRect(ex, ey, ew, eh);
  g.fillStyle = '#241d15';
  g.fillRect(ex, ey + 118, ew, 14);
  for (let i = 0; i < 4; i++) {
    g.fillRect(ex + i * 82, ey + 132, 18, 98);
    g.beginPath();
    g.arc(ex + 50 + i * 82, ey + 150, 32, Math.PI, 0, false);
    g.fill();
  }
  g.fillRect(ex + 76, ey + 96, 160, 22);
  g.beginPath();
  g.arc(ex + 236, ey + 107, 11, -Math.PI / 2, Math.PI / 2);
  g.fill();
  g.strokeStyle = '#1b1610';
  g.lineWidth = 3;
  g.strokeRect(ex, ey, ew, eh);
  g.font = `italic 15px ${SERIF}`;
  g.fillStyle = '#2a2218';
  g.textAlign = 'center';
  g.fillText('The Flagship at Platform FW', ex + ew / 2, ey + eh + 20);

  let seed = 1910;
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const cols: ReadonlyArray<readonly [number, number, number]> = [
    [48, 336, 182],
    [248, 336, 182],
    [448, 336, 182],
    [656, 464, 320],
  ];
  g.textAlign = 'left';
  for (const [cx, cy0, cw] of cols) {
    let y = cy0;
    while (y < H - 48) {
      if (rnd() < 0.08) {
        y += 10;
        continue;
      }
      const lw = cw * (0.72 + rnd() * 0.27);
      g.fillStyle = `rgba(32, 26, 18, ${0.52 + rnd() * 0.25})`;
      g.fillRect(cx, y, lw, 5.5);
      y += 13;
    }
  }
  g.fillStyle = 'rgba(27, 22, 16, 0.35)';
  g.fillRect(238, 332, 1.5, H - 376);
  g.fillRect(438, 332, 1.5, H - 376);
  g.fillRect(640, 186, 1.5, H - 230);
  g.strokeStyle = 'rgba(27, 22, 16, 0.45)';
  g.lineWidth = 2;
  g.strokeRect(20, 20, W - 40, H - 40);

  return finishTexture(c, renderer);
}
