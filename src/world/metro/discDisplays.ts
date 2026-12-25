import * as THREE from 'three';
import { keepLive } from '../../core/release';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { DISC, METRO_TRAIN, voidRadiusAt } from '../../layoutMetro';
import { nextTrainFor, trackIndexOf } from '../../metro/choreography';
import type { DayNightMode } from '../../metro/dayNight';
import { destinationOf, lineLabelOf, METRO_NETWORK } from '../../metro/network';
import { TIMING, type TrainState } from '../../metro/timetable';
import { trackOf, type LineId } from '../../metro/tracks';
import { LINE_COLORS } from '../../metro/trainModel';

/**
 * Living Century Metamorphosis display atlas for the Oculus Mega Lift (2048 x 2048).
 *
 * Above -32 m (Grand Hall to Threshold): 1910 Gilded Beaux-Arts Enamel — espresso-black glass,
 *   double gilded-brass borders with chamfered corners, Italiana serif typography, true architectural
 *   70 m shaft cutaway, open hairline timetable, and a brass-rimmed astronomical sky oculus.
 * Crossing -32 m (The Buried Sky): a luminous sapphire horizon beam sweeps smoothly across both
 *   tall blades and the interior lectern, dissolving 1910 enamel into 2035 Swiss architectural glass
 *   with crisp Gothic A1 typography, gliding train capsules, and a panoramic living sky window.
 *
 * Exterior pedestals stay locked to their own era:
 *  - topStrip:    pure 1910 gilded enamel
 *  - bottomStrip: pure 2035 platinum glass (zero gold/brass in the cavern)
 *
 * Zero interaction, zero rounded app cards, zero left-side accent bars, zero spoilers.
 * Normalized UV bounds match the previous 1024 x 1024 atlas identically (1 shared material / draw call).
 */

export type DiscDisplayRegion = 'screen0' | 'screen1' | 'topStrip' | 'bottomStrip' | 'helmDial';

export interface DiscUVRegion {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface DiscDisplayInput {
  discY: number;
  velocity: number; // signed m/s
  state: 'idle' | 'countdown' | 'closing' | 'unlocking' | 'moving' | 'paused' | 'locking' | 'opening';
  target: 'top' | 'bottom';
  countdown: number;
  countdownEnd: 'top' | 'bottom' | null;
  queuedCall: 'top' | 'bottom' | null;
  hallClamps: number; // 0..1
  trains: readonly TrainState[];
  etas: ReadonlyArray<number | null>; // 6 TRACKS order
  dayNightMode: DayNightMode;
  sunOcclusion: number; // 0..1 cloud cover
  shelterEngaged: boolean;
  exhibition?: boolean;
  realClock: number;
  now?: Date;
}

export interface DiscDisplays {
  material: THREE.MeshStandardMaterial;
  texture: THREE.CanvasTexture;
  uvRegion(region: DiscDisplayRegion): DiscUVRegion;
  applyRegionUVs(geo: THREE.BufferGeometry, region: DiscDisplayRegion): THREE.BufferGeometry;
  update(input: DiscDisplayInput, force?: boolean): void;
  dispose(): void;
}

interface AtlasRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ATLAS_W = 2048;
const ATLAS_H = 2048;
const FAST_PERIOD_SEC = 0.055; // ~18 Hz silky motion while moving, counting down, or wiping across -32 m
const IDLE_PERIOD_SEC = 0.35;
const SKY_Y = -32;
const HALF_TRAIN_LEN = METRO_TRAIN.length / 2;

const REGIONS: Readonly<Record<DiscDisplayRegion, AtlasRect>> = {
  screen0: { x: 0, y: 0, w: 896, h: 2048 },
  screen1: { x: 896, y: 0, w: 896, h: 2048 },
  topStrip: { x: 1792, y: 0, w: 256, h: 768 },
  bottomStrip: { x: 1792, y: 768, w: 256, h: 768 },
  helmDial: { x: 1792, y: 1536, w: 256, h: 512 },
};

const ALL_REGIONS: readonly DiscDisplayRegion[] = ['screen0', 'screen1', 'topStrip', 'bottomStrip', 'helmDial'];
const LINES: readonly LineId[] = ['meridian', 'vesper', 'halcyon'];

const FONT_SERIF = '"Italiana", "Didot", "Bodoni 72", Georgia, serif';
const FONT_SANS = '"Gothic A1", "Helvetica Neue", Helvetica, Arial, sans-serif';
const MINUS = '\u2212';

type RGB = readonly [number, number, number];
const E1910 = {
  bgTop: '#16110b',
  bgBottom: '#090705',
  wash: 'rgba(222, 182, 108, 0.085)',
  gold: '#f3d89c',
  goldMid: '#cfa963',
  goldDim: '#8e7343',
  goldLine: 'rgba(218, 178, 102, 0.42)',
  goldHair: 'rgba(218, 178, 102, 0.22)',
  ivory: '#faf2e1',
  muted: '#ab946b',
  stoneFill: 'rgba(214, 179, 114, 0.075)',
  stoneStroke: 'rgba(218, 178, 102, 0.36)',
  amber: '#e5a952',
} as const;

const E2035 = {
  bgTop: '#0b121b',
  bgBottom: '#05080d',
  wash: 'rgba(108, 182, 240, 0.10)',
  white: '#f6f9fc',
  silver: '#cfd9e5',
  slate: '#8091a4',
  muted: '#5d6e82',
  line: 'rgba(210, 224, 240, 0.34)',
  hair: 'rgba(210, 224, 240, 0.16)',
  sky: '#7fc2f5',
  skySoft: 'rgba(127, 194, 245, 0.52)',
  stoneFill: 'rgba(190, 212, 236, 0.055)',
  stoneStroke: 'rgba(196, 216, 236, 0.28)',
  amber: '#e5a952',
} as const;

const SHELTER = {
  bgTop: '#1a1209',
  bgBottom: '#0f0a05',
  accent: '#e0a24b',
  dim: '#9a6e34',
  frame: '#59401f',
} as const;

const STRATA: ReadonlyArray<{ readonly y: number; readonly label: string; readonly sky?: boolean; readonly labelOffset?: number }> = [
  { y: 0, label: 'GRAND HALL' },
  { y: -10, label: 'STONE VAULT' },
  { y: -22, label: 'BEDROCK' },
  { y: -30, label: 'THRESHOLD', labelOffset: -22 },
  { y: -32, label: 'BURIED SKY', sky: true, labelOffset: 24 },
  { y: -46, label: 'MERIDIAN BRIDGE' },
  { y: -70, label: 'THE CROSSING' },
];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

const srgbByte = (v: number): number => {
  const c = clamp01(v);
  return Math.round((c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255);
};

const lineRgb = (line: LineId): RGB => {
  const c = LINE_COLORS[line];
  return [srgbByte(c[0]), srgbByte(c[1]), srgbByte(c[2])];
};

const rgbCss = (c: RGB, alpha = 1): string =>
  alpha >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha.toFixed(3)})`;

const formatDepth = (y: number, decimals: number): string => {
  const clamped = Math.max(DISC.bottomY, Math.min(DISC.topY, y));
  const abs = Math.abs(clamped);
  const rounded = Number(abs.toFixed(decimals));
  const sign = rounded === 0 ? '' : MINUS;
  return `${sign}${rounded.toFixed(decimals)} m`;
};

const formatHHMM = (d: Date): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function setSpacing(ctx: CanvasRenderingContext2D, px: number): void {
  (ctx as unknown as { letterSpacing?: string }).letterSpacing = `${px}px`;
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  maxPx: number,
  maxW: number,
  minPx = 14,
  family = FONT_SANS,
): void {
  for (let px = maxPx; px > minPx; px--) {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxW) return;
  }
  ctx.font = `${weight} ${minPx}px ${family}`;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/** Draw crisp vector hairline chevron (replaces Unicode arrows). */
function drawChevron(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, dir: 'up' | 'down' | 'left' | 'right', color: string, lw = 2.6): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (dir === 'up' || dir === 'down') {
    const s = dir === 'up' ? -1 : 1;
    ctx.moveTo(cx - size, cy - s * size * 0.46);
    ctx.lineTo(cx, cy + s * size * 0.46);
    ctx.lineTo(cx + size, cy - s * size * 0.46);
  } else {
    const s = dir === 'left' ? -1 : 1;
    ctx.moveTo(cx - s * size * 0.44, cy - size * 0.85);
    ctx.lineTo(cx + s * size * 0.44, cy);
    ctx.lineTo(cx - s * size * 0.44, cy + size * 0.85);
  }
  ctx.stroke();
  ctx.restore();
}

/** 1910 gilded enamel chamfered Beaux-Arts plate frame. */
function drawEnamelBackground(ctx: CanvasRenderingContext2D, r: AtlasRect, doubleBorder = true, pad = 16): void {
  ctx.fillStyle = E1910.bgBottom;
  ctx.fillRect(r.x, r.y, r.w, r.h);

  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  g.addColorStop(0, E1910.bgTop);
  g.addColorStop(0.55, '#0e0b07');
  g.addColorStop(1, E1910.bgBottom);
  ctx.fillStyle = g;
  ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);

  const rg = ctx.createRadialGradient(r.x + r.w * 0.5, r.y + r.h * 0.14, 10, r.x + r.w * 0.5, r.y + r.h * 0.14, r.w * 0.72);
  rg.addColorStop(0, E1910.wash);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);

  const chamferedRect = (inset: number, ch: number): void => {
    const x0 = r.x + inset;
    const y0 = r.y + inset;
    const x1 = r.x + r.w - inset;
    const y1 = r.y + r.h - inset;
    ctx.beginPath();
    ctx.moveTo(x0 + ch, y0);
    ctx.lineTo(x1 - ch, y0);
    ctx.lineTo(x1, y0 + ch);
    ctx.lineTo(x1, y1 - ch);
    ctx.lineTo(x1 - ch, y1);
    ctx.lineTo(x0 + ch, y1);
    ctx.lineTo(x0, y1 - ch);
    ctx.lineTo(x0, y0 + ch);
    ctx.closePath();
    ctx.stroke();
  };

  ctx.strokeStyle = E1910.goldLine;
  ctx.lineWidth = doubleBorder ? 2.0 : 1.5;
  chamferedRect(pad, doubleBorder ? 20 : 12);

  if (doubleBorder) {
    ctx.strokeStyle = E1910.goldHair;
    ctx.lineWidth = 1.0;
    chamferedRect(pad + 10, 14);
  }
}

/** 2035 Swiss architectural glass background with crisp corner registration ticks. */
function drawSwissBackground(ctx: CanvasRenderingContext2D, r: AtlasRect, pad = 16): void {
  ctx.fillStyle = E2035.bgBottom;
  ctx.fillRect(r.x, r.y, r.w, r.h);

  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  g.addColorStop(0, E2035.bgTop);
  g.addColorStop(0.55, '#070c13');
  g.addColorStop(1, E2035.bgBottom);
  ctx.fillStyle = g;
  ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);

  const rg = ctx.createRadialGradient(r.x + r.w * 0.5, r.y + r.h * 0.14, 10, r.x + r.w * 0.5, r.y + r.h * 0.14, r.w * 0.72);
  rg.addColorStop(0, E2035.wash);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);

  const x0 = r.x + pad;
  const y0 = r.y + pad;
  const x1 = r.x + r.w - pad;
  const y1 = r.y + r.h - pad;

  ctx.strokeStyle = E2035.hair;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);

  // Subtle Swiss corner registration brackets
  const len = Math.min(26, (x1 - x0) * 0.12);
  ctx.strokeStyle = E2035.line;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(x0, y0 + len); ctx.lineTo(x0, y0); ctx.lineTo(x0 + len, y0);
  ctx.moveTo(x1 - len, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + len);
  ctx.moveTo(x0, y1 - len); ctx.lineTo(x0, y1); ctx.lineTo(x0 + len, y1);
  ctx.moveTo(x1 - len, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - len);
  ctx.stroke();
}

function drawDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, fill?: string, stroke?: string, lw = 1.8): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.lineTo(cx + size, cy);
  ctx.lineTo(cx, cy + size);
  ctx.lineTo(cx - size, cy);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function clampLabel(hallClamps: number): { text: string; engaged: boolean } {
  if (hallClamps >= 0.99) return { text: 'CLAMPS LOCKED', engaged: true };
  if (hallClamps <= 0.01) return { text: 'CLAMPS RELEASED', engaged: false };
  return { text: 'CLAMPS MOVING', engaged: false };
}

function liftStatusLabel(input: DiscDisplayInput): string {
  switch (input.state) {
    case 'countdown': return `DEPARTING · ${Math.max(1, Math.ceil(input.countdown))}`;
    case 'closing': return 'DOORS CLOSING';
    case 'unlocking': return 'RELEASING';
    case 'locking': return 'LOCKING';
    case 'opening': return 'DOORS OPENING';
    case 'paused': return 'HOLD · OBSERVATORY';
    case 'moving':
      if (input.exhibition) return input.velocity < -0.02 ? 'OBSERVATORY · DOWN' : 'OBSERVATORY · UP';
      return input.velocity < -0.02 ? 'DESCENDING' : input.velocity > 0.02 ? 'ASCENDING' : (input.target === 'bottom' ? 'DESCENDING' : 'ASCENDING');
    case 'idle':
      if (input.queuedCall) return 'CALL QUEUED';
      return input.exhibition ? 'OBSERVATORY READY' : 'DOCKED';
  }
}

function helmPillLabel(input: DiscDisplayInput): string {
  switch (input.state) {
    case 'countdown': return `DEPART ${Math.max(1, Math.ceil(input.countdown))}`;
    case 'paused': return 'HOLD';
    case 'moving': return input.exhibition ? 'OBSERVATORY' : 'MOVING';
    case 'closing': return 'CLOSING';
    case 'unlocking': return 'RELEASE';
    case 'locking': return 'LOCKING';
    case 'opening': return 'OPENING';
    case 'idle': return input.exhibition ? 'OBSERVATORY' : 'DOCKED';
  }
}

function arrivalInfo(train: TrainState | null, forecastSec: number | null): { label: string; active: boolean; urgency: number } {
  if (train?.phase === 'stopped') return { label: 'BOARDING', active: true, urgency: 2 };
  const eta = train?.phase === 'approaching' ? train.eta : forecastSec;
  if (eta !== null && eta !== undefined && Number.isFinite(eta)) {
    if (eta <= 20) return { label: 'APPROACHING', active: true, urgency: 1 };
    return { label: `${Math.max(1, Math.ceil(eta / 60))} MIN`, active: false, urgency: 0 };
  }
  return { label: '—', active: false, urgency: -1 };
}

function cloudLabel(occ: number): string {
  if (occ < 0.12) return 'CLEAR';
  if (occ < 0.38) return 'LIGHT CLOUD';
  if (occ < 0.70) return 'PARTLY CLOUDY';
  return 'OVERCAST';
}

function modeLabel(mode: DayNightMode): string {
  if (mode === 'golden') return 'GOLDEN HOUR';
  if (mode === 'night') return 'STARLIT NIGHT';
  return 'NOON DAYLIGHT';
}

function trainStripPos(train: TrainState): number {
  const tr = trackOf(train.line, train.track);
  const span = Math.max(tr.portalIn, tr.portalOut) + TIMING.spawnClearance + HALF_TRAIN_LEN;
  const norm = Math.max(-1, Math.min(1, train.s / span));
  return clamp01(0.5 + (train.track === 0 ? norm : -norm) * 0.5);
}

/** Composite a region with a silky 1910 -> 2035 Sapphire Horizon Wipe centered on -32 m Buried Sky. */
function renderWithWipe(
  ctx: CanvasRenderingContext2D,
  r: AtlasRect,
  wipeT: number,
  draw1910: () => void,
  draw2035: () => void,
  seamGlow = true,
): void {
  if (wipeT <= 0.001) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    draw1910();
    ctx.restore();
    return;
  }
  if (wipeT >= 0.999) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    draw2035();
    ctx.restore();
    return;
  }

  const wipeY = r.y + r.h * (1 - wipeT);

  // Upper region: 1910 gilded enamel
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, wipeY - r.y);
  ctx.clip();
  draw1910();
  ctx.restore();

  // Lower region: 2035 Swiss glass rising smoothly upward
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, wipeY, r.w, r.y + r.h - wipeY);
  ctx.clip();
  draw2035();
  ctx.restore();

  // Luminous sapphire horizon seam across the wipe line
  if (seamGlow) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();

    const band = Math.max(24, r.h * 0.045);
    const sg = ctx.createLinearGradient(0, wipeY - band, 0, wipeY + band);
    sg.addColorStop(0, 'rgba(110, 186, 248, 0)');
    sg.addColorStop(0.42, 'rgba(110, 186, 248, 0.24)');
    sg.addColorStop(0.5, 'rgba(218, 242, 255, 0.62)');
    sg.addColorStop(0.58, 'rgba(110, 186, 248, 0.24)');
    sg.addColorStop(1, 'rgba(110, 186, 248, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(r.x, wipeY - band, r.w, band * 2);

    ctx.fillStyle = '#e8f5ff';
    ctx.fillRect(r.x + 8, wipeY - 1.5, r.w - 16, 3);
    drawDiamond(ctx, r.x + r.w / 2, wipeY, 8, '#e8f5ff', '#7fc2f5', 1.5);
    ctx.restore();
  }
}

// ---- Shelter override renderer (2048 x 2048) ----------------------------------------------------------------------

function drawShelterRegion(ctx: CanvasRenderingContext2D, r: AtlasRect, region: DiscDisplayRegion): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();

  const fillAmber = (lr: AtlasRect, pad: number): void => {
    ctx.fillStyle = SHELTER.bgBottom;
    ctx.fillRect(lr.x, lr.y, lr.w, lr.h);
    const g = ctx.createLinearGradient(0, lr.y, 0, lr.y + lr.h);
    g.addColorStop(0, SHELTER.bgTop);
    g.addColorStop(1, SHELTER.bgBottom);
    ctx.fillStyle = g;
    ctx.fillRect(lr.x + 2, lr.y + 2, lr.w - 4, lr.h - 4);
    ctx.strokeStyle = SHELTER.frame;
    ctx.lineWidth = 2;
    ctx.strokeRect(lr.x + pad, lr.y + pad, lr.w - pad * 2, lr.h - pad * 2);
  };

  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (region === 'screen0' || region === 'screen1') {
    fillAmber(r, 22);
    const my = cy - 190;
    ctx.strokeStyle = SHELTER.dim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r.x + 90, my); ctx.lineTo(cx - 56, my);
    ctx.moveTo(cx + 56, my); ctx.lineTo(r.x + r.w - 90, my);
    ctx.stroke();
    drawDiamond(ctx, cx, my, 28, undefined, SHELTER.accent, 3.5);

    setSpacing(ctx, 5);
    ctx.fillStyle = SHELTER.accent;
    ctx.font = `400 72px ${FONT_SERIF}`;
    ctx.fillText('STATION SEALED', cx, cy - 30);

    setSpacing(ctx, 9);
    ctx.fillStyle = '#ebca91';
    ctx.font = `500 32px ${FONT_SANS}`;
    ctx.fillText('STANDBY', cx, cy + 58);

    ctx.strokeStyle = SHELTER.frame;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 120, cy + 124);
    ctx.lineTo(cx + 120, cy + 124);
    ctx.stroke();

    setSpacing(ctx, 5);
    ctx.fillStyle = SHELTER.dim;
    ctx.font = `400 22px ${FONT_SANS}`;
    ctx.fillText('SERVICE SUSPENDED', cx, cy + 178);
  } else if (region === 'helmDial') {
    ctx.translate(r.x + r.w, r.y);
    ctx.rotate(Math.PI / 2);
    const lr: AtlasRect = { x: 0, y: 0, w: r.h, h: r.w };
    fillAmber(lr, 14);
    const lcx = lr.w / 2;
    const lcy = lr.h / 2;
    drawDiamond(ctx, lcx - 156, lcy - 24, 16, undefined, SHELTER.accent, 2.8);
    ctx.textAlign = 'left';
    setSpacing(ctx, 3);
    ctx.fillStyle = SHELTER.accent;
    ctx.font = `400 36px ${FONT_SERIF}`;
    ctx.fillText('STATION SEALED', lcx - 120, lcy - 22);
    ctx.strokeStyle = SHELTER.frame;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(64, lcy + 30);
    ctx.lineTo(lr.w - 64, lcy + 30);
    ctx.stroke();
    ctx.textAlign = 'center';
    setSpacing(ctx, 6);
    ctx.fillStyle = SHELTER.dim;
    ctx.font = `500 20px ${FONT_SANS}`;
    ctx.fillText('STANDBY', lcx, lcy + 66);
  } else {
    fillAmber(r, 12);
    drawDiamond(ctx, cx, cy - 86, 22, undefined, SHELTER.accent, 3);
    setSpacing(ctx, 3);
    ctx.fillStyle = SHELTER.accent;
    ctx.font = `400 32px ${FONT_SERIF}`;
    ctx.fillText('SEALED', cx, cy + 6);
    ctx.strokeStyle = SHELTER.frame;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(r.x + 48, cy + 56);
    ctx.lineTo(r.x + r.w - 48, cy + 56);
    ctx.stroke();
    setSpacing(ctx, 4.5);
    ctx.fillStyle = SHELTER.dim;
    ctx.font = `500 18px ${FONT_SANS}`;
    ctx.fillText('STANDBY', cx, cy + 96);
  }

  ctx.restore();
}

// ---- screen0: "THE CENTURY CROSSING" (896 x 2048) -----------------------------------------------------------------

function drawScreen0Era(ctx: CanvasRenderingContext2D, r: AtlasRect, input: DiscDisplayInput, localTime: string, is2035: boolean): void {
  if (is2035) drawSwissBackground(ctx, r, 20);
  else drawEnamelBackground(ctx, r, true, 20);

  const pad = 68;
  const xL = r.x + pad;
  const xR = r.x + r.w - pad;
  const contentW = xR - xL;
  const accent = is2035 ? E2035.white : E1910.gold;
  const sub = is2035 ? E2035.slate : E1910.muted;
  const rule = is2035 ? E2035.hair : E1910.goldHair;
  const strongRule = is2035 ? E2035.line : E1910.goldLine;
  const headFont = is2035 ? FONT_SANS : FONT_SERIF;
  const isPaused = input.state === 'paused';
  const statusColor = isPaused ? '#e5a952' : accent;

  // Monumental Era Year & Clock (zero eyebrow label!)
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = `${is2035 ? 300 : 400} ${is2035 ? 162 : 172}px ${headFont}`;
  ctx.fillText(is2035 ? '2035' : '1910', xL - 4, r.y + 178);

  ctx.textAlign = 'right';
  ctx.fillStyle = is2035 ? E2035.silver : E1910.ivory;
  ctx.font = `${is2035 ? 300 : 400} ${is2035 ? 72 : 80}px ${headFont}`;
  ctx.fillText(is2035 ? localTime : '06:47', xR, r.y + 150);

  setSpacing(ctx, 4.5);
  ctx.font = `500 20px ${FONT_SANS}`;
  ctx.fillStyle = sub;
  ctx.fillText(is2035 ? 'MERIDIAN DEEP' : 'GRAND HALL', xR, r.y + 216);
  setSpacing(ctx, 0);

  // Ornamental divider rule
  const divY = r.y + 296;
  ctx.strokeStyle = strongRule;
  ctx.lineWidth = is2035 ? 1.5 : 1.8;
  ctx.beginPath();
  ctx.moveTo(xL, divY);
  ctx.lineTo(r.x + r.w / 2 - (is2035 ? 0 : 18), divY);
  if (!is2035) {
    ctx.moveTo(r.x + r.w / 2 + 18, divY);
    ctx.lineTo(xR, divY);
  }
  ctx.stroke();
  if (!is2035) {
    ctx.strokeStyle = E1910.goldHair;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xL, divY + 8);
    ctx.lineTo(xR, divY + 8);
    ctx.stroke();
    drawDiamond(ctx, r.x + r.w / 2, divY + 4, 8, undefined, E1910.goldMid, 1.8);
  }

  // ---- Centerpiece: True Architectural 70 m Shaft Cutaway Silhouette ----
  const shaftTop = r.y + 392;
  const shaftBot = r.y + 1486;
  const shaftH = shaftBot - shaftTop;
  const shaftX = r.x + 292;
  const pxPerR = 6.2; // maps VOID.rWide (20 m) -> ~124 px half-width
  const yToPx = (y: number): number => shaftTop + clamp01((DISC.topY - y) / (DISC.topY - DISC.bottomY)) * shaftH;

  // Real stone bell-dome & drum silhouette (derived from voidRadiusAt in layoutMetro.ts!)
  const domeFill = is2035 ? E2035.stoneFill : E1910.stoneFill;
  const domeStroke = is2035 ? E2035.stoneStroke : E1910.stoneStroke;
  ctx.fillStyle = domeFill;
  ctx.beginPath();
  ctx.moveTo(shaftX - voidRadiusAt(0) * pxPerR, yToPx(0));
  for (let y = 0; y >= -30; y -= 0.75) {
    ctx.lineTo(shaftX - voidRadiusAt(y) * pxPerR, yToPx(y));
  }
  // Open across Threshold to Crossing cavern walls
  ctx.lineTo(shaftX - 152, yToPx(-32));
  ctx.lineTo(shaftX - 152, yToPx(-70));
  ctx.lineTo(shaftX + 152, yToPx(-70));
  ctx.lineTo(shaftX + 152, yToPx(-32));
  for (let y = -30; y <= 0; y += 0.75) {
    ctx.lineTo(shaftX + voidRadiusAt(y) * pxPerR, yToPx(y));
  }
  ctx.closePath();
  ctx.fill();

  // Architectural wall contours: smooth bell dome + ashlar stone vault + subtle bedrock strata notches
  ctx.strokeStyle = domeStroke;
  ctx.lineWidth = 1.8;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    for (let y = 0; y >= -22; y -= 0.75) {
      let rWall = voidRadiusAt(y);
      if (y <= -10 && y >= -22) {
        // Subtle deterministic stepped bedrock strata relief (-10 to -22 m)
        rWall -= 0.8 + 0.75 * Math.sin(y * 1.9 + side) + 0.35 * Math.cos(y * 4.3);
      }
      const px = shaftX + side * rWall * pxPerR;
      const py = yToPx(y);
      if (y === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineTo(shaftX + side * voidRadiusAt(-30) * pxPerR, yToPx(-30));
    ctx.stroke();

    // Threshold overhanging deck lip at -30 m
    ctx.beginPath();
    ctx.moveTo(shaftX + side * 62, yToPx(-30));
    ctx.lineTo(shaftX + side * voidRadiusAt(-30) * pxPerR, yToPx(-30));
    ctx.stroke();
  }

  // Subtle horizontal ashlar stone lines inside upper Stone Vault (-2 to -10 m)
  ctx.strokeStyle = is2035 ? 'rgba(196,216,236,0.08)' : 'rgba(218,178,102,0.12)';
  ctx.lineWidth = 1;
  for (let y = -3.0; y >= -9.5; y -= 1.8) {
    const hw = voidRadiusAt(y) * pxPerR - 4;
    ctx.beginPath();
    ctx.moveTo(shaftX - hw, yToPx(y));
    ctx.lineTo(shaftX + hw, yToPx(y));
    ctx.stroke();
  }

  // Subtle Meridian Bridge span crossing the cutaway at -46 m
  const bridgeY = yToPx(-46);
  ctx.fillStyle = is2035 ? 'rgba(210, 224, 240, 0.16)' : 'rgba(218, 178, 102, 0.14)';
  ctx.fillRect(shaftX - 150, bridgeY - 5, 300, 10);
  ctx.strokeStyle = is2035 ? 'rgba(210, 224, 240, 0.42)' : 'rgba(218, 178, 102, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(shaftX - 150, bridgeY - 5, 300, 10);

  // Luminous sapphire Buried Sky band spanning the shaft at -32 m
  const skyY = yToPx(SKY_Y);
  const skyGlow = ctx.createLinearGradient(0, skyY - 36, 0, skyY + 36);
  skyGlow.addColorStop(0, 'rgba(108, 184, 245, 0)');
  skyGlow.addColorStop(0.5, is2035 ? 'rgba(108, 184, 245, 0.32)' : 'rgba(116, 178, 232, 0.24)');
  skyGlow.addColorStop(1, 'rgba(108, 184, 245, 0)');
  ctx.fillStyle = skyGlow;
  ctx.fillRect(xL, skyY - 36, contentW, 72);
  ctx.strokeStyle = is2035 ? E2035.sky : '#9ec4e8';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(xL, skyY);
  ctx.lineTo(xR, skyY);
  ctx.stroke();

  // Four-mast core glass hoistway rails
  const mastW = 30;
  ctx.strokeStyle = strongRule;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(shaftX - mastW, shaftTop);
  ctx.lineTo(shaftX - mastW, shaftBot);
  ctx.moveTo(shaftX + mastW, shaftTop);
  ctx.lineTo(shaftX + mastW, shaftBot);
  ctx.stroke();

  // Fine 2 m graduated drafting ruler ticks along right mast rail
  ctx.strokeStyle = rule;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let m = 0; m <= 70; m += 2) {
    const ty = Math.round(yToPx(-m)) + 0.5;
    const len = m % 10 === 0 ? 15 : 7;
    ctx.moveTo(shaftX + mastW, ty);
    ctx.lineTo(shaftX + mastW + len, ty);
  }
  ctx.stroke();

  // Travelled shaft axis line above car
  const carPx = yToPx(input.discY);
  ctx.strokeStyle = is2035 ? 'rgba(246, 249, 252, 0.35)' : 'rgba(243, 216, 156, 0.42)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(shaftX, shaftTop);
  ctx.lineTo(shaftX, carPx);
  ctx.stroke();

  // Opposing counterweight gliding opposite the car at (-70 - discY)
  const cwY = Math.max(DISC.bottomY, Math.min(DISC.topY, -70 - input.discY));
  const cwPx = yToPx(cwY);
  const cwX = shaftX - mastW - 14;
  ctx.strokeStyle = is2035 ? 'rgba(180,198,218,0.45)' : 'rgba(218,178,102,0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cwX, shaftTop);
  ctx.lineTo(cwX, cwPx - 20);
  ctx.stroke();
  ctx.fillStyle = is2035 ? '#75889e' : '#b89456';
  roundRectPath(ctx, cwX - 5, cwPx - 22, 10, 44, 2);
  ctx.fill();

  // Level strata markers & labels (nearest stratum illuminates smoothly!)
  for (const s of STRATA) {
    const sy = yToPx(s.y);
    const ly = sy + (s.labelOffset ?? 0);
    const near = Math.abs(input.discY - s.y) < 3.5;
    const depthText = s.y === 0 ? '0 m' : `${MINUS}${Math.abs(s.y)} m`;

    if (s.labelOffset) {
      ctx.strokeStyle = s.sky ? (is2035 ? E2035.skySoft : 'rgba(158,196,232,0.45)') : rule;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(shaftX - 156, sy);
      ctx.lineTo(shaftX - 178, ly);
      ctx.moveTo(shaftX + 156, sy);
      ctx.lineTo(shaftX + 178, ly);
      ctx.stroke();
    }

    ctx.textAlign = 'right';
    ctx.font = `${near || s.sky ? 500 : 400} 23px ${FONT_SANS}`;
    ctx.fillStyle = s.sky ? (is2035 ? E2035.sky : '#b5d5f2') : (near ? accent : sub);
    ctx.fillText(depthText, shaftX - (s.labelOffset ? 186 : 164), ly);

    setSpacing(ctx, 3.0);
    ctx.textAlign = 'left';
    ctx.font = `${near || s.sky || s.y === 0 || s.y === -70 ? 500 : 400} 22px ${FONT_SANS}`;
    ctx.fillStyle = s.sky ? (is2035 ? '#bae0fc' : '#cbe2f5') : (near ? accent : (s.y === 0 || s.y === -70 ? (is2035 ? E2035.silver : E1910.ivory) : sub));
    ctx.fillText(s.label, shaftX + (s.labelOffset ? 186 : 164), ly);
    setSpacing(ctx, 0);
  }

  // Sculpted car elevation caliper & glowing cross-datum
  ctx.strokeStyle = isPaused ? 'rgba(229, 169, 82, 0.55)' : (is2035 ? 'rgba(246, 249, 252, 0.55)' : 'rgba(243, 216, 156, 0.62)');
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(shaftX - mastW - 32, carPx);
  ctx.lineTo(shaftX + mastW + 32, carPx);
  ctx.stroke();

  const carHalo = ctx.createRadialGradient(shaftX, carPx, 6, shaftX, carPx, 68);
  carHalo.addColorStop(0, isPaused ? 'rgba(229,169,82,0.45)' : (is2035 ? 'rgba(246,249,252,0.34)' : 'rgba(243,216,156,0.38)'));
  carHalo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = carHalo;
  ctx.fillRect(shaftX - 70, carPx - 70, 140, 140);

  ctx.fillStyle = statusColor;
  roundRectPath(ctx, shaftX - mastW - 10, carPx - 14, (mastW + 10) * 2, 28, 4);
  ctx.fill();
  ctx.fillStyle = is2035 ? '#070c13' : '#0e0a06';
  ctx.fillRect(shaftX - mastW + 4, carPx - 3, (mastW - 4) * 2, 6);

  if (Math.abs(input.velocity) > 0.04) {
    const dir = input.velocity < 0 ? 'down' : 'up';
    const cyA = dir === 'down' ? Math.min(shaftBot + 26, carPx + 38) : Math.max(shaftTop - 26, carPx - 38);
    drawChevron(ctx, shaftX, cyA, 11, dir, statusColor, 3.2);
  }

  // ---- Monumental Footer Elevation Readout (zero eyebrows!) ----
  const readTop = r.y + 1572;
  ctx.strokeStyle = strongRule;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(xL, readTop);
  ctx.lineTo(xR, readTop);
  ctx.stroke();

  const depthStr = formatDepth(input.discY, 1);
  ctx.textAlign = 'left';
  ctx.fillStyle = statusColor;
  fitFont(ctx, depthStr, is2035 ? 300 : 400, is2035 ? 116 : 124, contentW - 220, 72, headFont);
  ctx.fillText(depthStr, xL - 2, readTop + 126);

  const spd = Math.abs(input.velocity);
  ctx.textAlign = 'right';
  ctx.fillStyle = spd > 0.04 ? statusColor : (is2035 ? E2035.silver : E1910.ivory);
  ctx.font = `${is2035 ? 300 : 400} 62px ${headFont}`;
  ctx.fillText(spd.toFixed(1), xR, readTop + 108);
  setSpacing(ctx, 2);
  ctx.font = `500 22px ${FONT_SANS}`;
  ctx.fillStyle = sub;
  ctx.fillText('m / s', xR, readTop + 162);
  setSpacing(ctx, 0);

  // Bottom status bar
  const footY = r.y + 1838;
  ctx.strokeStyle = rule;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(xL, footY);
  ctx.lineTo(xR, footY);
  ctx.stroke();

  const cl = clampLabel(input.hallClamps);
  ctx.fillStyle = cl.engaged ? statusColor : (is2035 ? '#556577' : '#6c5a3a');
  ctx.beginPath();
  ctx.arc(xL + 8, footY + 62, 7.5, 0, Math.PI * 2);
  ctx.fill();

  setSpacing(ctx, 3.0);
  ctx.textAlign = 'left';
  ctx.font = `500 22px ${FONT_SANS}`;
  ctx.fillStyle = cl.engaged ? (is2035 ? E2035.white : E1910.ivory) : sub;
  ctx.fillText(cl.text, xL + 30, footY + 62);

  const statusText = liftStatusLabel(input);
  ctx.textAlign = 'right';
  ctx.fillStyle = input.state === 'countdown' || isPaused || input.queuedCall ? statusColor : (is2035 ? E2035.white : E1910.ivory);
  fitFont(ctx, statusText, 500, 24, contentW - 320, 18, FONT_SANS);
  ctx.fillText(statusText, xR, footY + 62);
  setSpacing(ctx, 0);
}

// ---- screen1: "BELOW THE SKY" (896 x 2048) — Zero boxes, zero left bars, live painted sky dome ---------------------

function drawLiveSkyDome(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  mode: DayNightMode,
  occ: number,
  realClock: number,
  circular: boolean,
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.save();

  if (circular) {
    const rad = Math.min(w, h) / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();
  } else {
    roundRectPath(ctx, x, y, w, h, h * 0.16);
    ctx.clip();
  }

  // Painted sky gradient matching the real Buried Sky atmosphere
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  if (mode === 'day') {
    g.addColorStop(0, '#0f3f9e');
    g.addColorStop(0.55, '#3b7ed6');
    g.addColorStop(1, '#c3ddf7');
  } else if (mode === 'golden') {
    g.addColorStop(0, '#1e2748');
    g.addColorStop(0.48, '#6e4959');
    g.addColorStop(0.80, '#d88f4c');
    g.addColorStop(1, '#f7cf86');
  } else {
    g.addColorStop(0, '#060c1a');
    g.addColorStop(0.55, '#0e1d36');
    g.addColorStop(1, '#1d3454');
  }
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  // Celestial body (sun, low sunset orb, or crescent moon + star pinpoints)
  if (mode === 'day') {
    const sx = x + w * 0.62;
    const sy = y + h * 0.34;
    const glow = ctx.createRadialGradient(sx, sy, 6, sx, sy, w * 0.42);
    glow.addColorStop(0, 'rgba(255, 253, 244, 0.95)');
    glow.addColorStop(0.18, 'rgba(255, 248, 224, 0.55)');
    glow.addColorStop(0.5, 'rgba(182, 220, 255, 0.18)');
    glow.addColorStop(1, 'rgba(182, 220, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#fffdf4';
    ctx.beginPath();
    ctx.arc(sx, sy, circular ? 15 : 13, 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'golden') {
    const sx = x + w * 0.54;
    const sy = y + h * 0.72;
    const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, w * 0.5);
    glow.addColorStop(0, 'rgba(255, 232, 174, 0.95)');
    glow.addColorStop(0.25, 'rgba(246, 170, 92, 0.52)');
    glow.addColorStop(1, 'rgba(214, 110, 62, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#ffeab8';
    ctx.beginPath();
    ctx.arc(sx, sy, circular ? 22 : 20, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Crisp deterministic star field
    for (let i = 0; i < 34; i++) {
      const fx = ((i * 73.1 + 17) % 100) / 100;
      const fy = ((i * 41.7 + 11) % 72) / 100;
      const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(realClock * 1.1 + i * 2.3));
      const sr = i % 7 === 0 ? 2.4 : i % 3 === 0 ? 1.6 : 1.1;
      ctx.fillStyle = `rgba(226, 238, 255, ${(twinkle * (1 - occ * 0.7)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x + fx * w, y + fy * h, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    const mx = x + w * 0.64;
    const my = y + h * 0.34;
    ctx.fillStyle = '#e7effa';
    ctx.beginPath();
    ctx.arc(mx, my, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0c182d';
    ctx.beginPath();
    ctx.arc(mx + 8, my - 5, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drifting translucent cloud wisps scaled smoothly by sunOcclusion
  if (occ > 0.03) {
    const cloudCount = Math.max(2, Math.round(occ * 7));
    const drift = (realClock * 6) % (w + 220);
    for (let i = 0; i < cloudCount; i++) {
      const cw = 90 + ((i * 47) % 90) + occ * 80;
      const ch = 22 + ((i * 23) % 24) + occ * 18;
      const ox = ((i * 137 + drift) % (w + 220)) - 110;
      const oy = y + h * (0.24 + ((i * 29) % 52) / 100);
      const a = clamp01(0.14 + occ * 0.42) * (i % 2 === 0 ? 1 : 0.75);
      ctx.fillStyle =
        mode === 'golden'
          ? `rgba(255, 224, 186, ${a.toFixed(3)})`
          : mode === 'night'
            ? `rgba(148, 174, 212, ${(a * 0.55).toFixed(3)})`
            : `rgba(246, 250, 255, ${a.toFixed(3)})`;
      roundRectPath(ctx, x + ox - cw / 2, oy - ch / 2, cw, ch, ch / 2);
      ctx.fill();
    }
  }

  // Soft interior rim vignette so the aperture reads recessed behind glass
  const vig = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.30, cx, cy, Math.max(w, h) * 0.62);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(x, y, w, h);

  ctx.restore();

  // Architectural aperture bezel
  ctx.save();
  if (circular) {
    const rad = Math.min(w, h) / 2;
    ctx.strokeStyle = E1910.goldMid;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = E1910.goldHair;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rad + 12, 0, Math.PI * 2);
    ctx.stroke();

    // Fine astronomical bezel degree ticks
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const major = i % 3 === 0;
      ctx.strokeStyle = major ? E1910.goldMid : E1910.goldHair;
      ctx.lineWidth = major ? 1.8 : 1.0;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (rad + 4), cy + Math.sin(a) * (rad + 4));
      ctx.lineTo(cx + Math.cos(a) * (rad + (major ? 19 : 11)), cy + Math.sin(a) * (rad + (major ? 19 : 11)));
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = E2035.line;
    ctx.lineWidth = 2.0;
    roundRectPath(ctx, x, y, w, h, h * 0.16);
    ctx.stroke();

    // Fine horizon graduation ticks beneath the skylight frame
    ctx.strokeStyle = E2035.hair;
    ctx.lineWidth = 1.2;
    for (let i = 1; i <= 7; i++) {
      const tx = x + (w * i) / 8;
      ctx.beginPath();
      ctx.moveTo(tx, y + h + 8);
      ctx.lineTo(tx, y + h + (i === 4 ? 20 : 14));
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawScreen1Era(ctx: CanvasRenderingContext2D, r: AtlasRect, input: DiscDisplayInput, localTime: string, is2035: boolean): void {
  if (is2035) drawSwissBackground(ctx, r, 20);
  else drawEnamelBackground(ctx, r, true, 20);

  const pad = 68;
  const xL = r.x + pad;
  const xR = r.x + r.w - pad;
  const contentW = xR - xL;
  const accent = is2035 ? E2035.white : E1910.gold;
  const sub = is2035 ? E2035.slate : E1910.muted;
  const rule = is2035 ? E2035.hair : E1910.goldHair;
  const strongRule = is2035 ? E2035.line : E1910.goldLine;
  const headFont = is2035 ? FONT_SANS : FONT_SERIF;

  // Clean Monumental Header (zero eyebrows!)
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  setSpacing(ctx, is2035 ? 4.0 : 2.5);
  ctx.fillStyle = accent;
  ctx.font = `${is2035 ? 300 : 400} ${is2035 ? 64 : 74}px ${headFont}`;
  ctx.fillText('BELOW THE SKY', xL, r.y + 126);
  setSpacing(ctx, 0);

  ctx.textAlign = 'right';
  ctx.fillStyle = is2035 ? E2035.silver : E1910.ivory;
  ctx.font = `${is2035 ? 300 : 400} 36px ${headFont}`;
  ctx.fillText(is2035 ? localTime : '06:47', xR, r.y + 188);

  ctx.textAlign = 'left';
  setSpacing(ctx, 4.0);
  ctx.font = `500 20px ${FONT_SANS}`;
  ctx.fillStyle = sub;
  ctx.fillText(`THE CROSSING · ${MINUS}70 m`, xL, r.y + 188);
  setSpacing(ctx, 0);

  const divY = r.y + 240;
  ctx.strokeStyle = strongRule;
  ctx.lineWidth = is2035 ? 1.5 : 1.8;
  ctx.beginPath();
  ctx.moveTo(xL, divY);
  ctx.lineTo(xR, divY);
  ctx.stroke();

  // ---- Three Open Editorial Transit Line Bands (NO boxes, NO left bars!) ----
  const bandH = 372;
  let cy = r.y + 266;

  LINES.forEach((line, li) => {
    const rgb = lineRgb(line);
    const lineCss = rgbCss(rgb);
    const lineSoft = rgbCss(rgb, 0.44);
    const net = METRO_NETWORK[line];
    const t0Idx = trackIndexOf(line, 0);
    const t1Idx = trackIndexOf(line, 1);
    const a0 = arrivalInfo(nextTrainFor(input.trains, t0Idx), input.etas[t0Idx] ?? null);
    const a1 = arrivalInfo(nextTrainFor(input.trains, t1Idx), input.etas[t1Idx] ?? null);

    // Line medallion + line name (no rounded card wrapper!)
    const rx = xL + 26;
    const ry = cy + 54;
    const halo = ctx.createRadialGradient(rx, ry, 14, rx, ry, 42);
    halo.addColorStop(0, rgbCss(rgb, 0.34));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(rx, ry, 42, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = lineCss;
    ctx.beginPath();
    ctx.arc(rx, ry, 24, 0, Math.PI * 2);
    ctx.fill();
    if (!is2035) {
      ctx.strokeStyle = E1910.goldMid;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.font = `600 28px ${headFont}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lineLabelOf(line)[0]!, rx, ry + 1);

    ctx.textAlign = 'left';
    setSpacing(ctx, 5.0);
    ctx.font = `${is2035 ? 400 : 400} 34px ${headFont}`;
    ctx.fillStyle = accent;
    ctx.fillText(lineLabelOf(line), xL + 72, ry);
    setSpacing(ctx, 0);

    // Two clean directional arrival rows using vector chevrons
    const rows: ReadonlyArray<{ dest: string; info: typeof a0; rowY: number; dir: 'right' | 'left' }> = [
      { dest: destinationOf(line, 0), info: a0, rowY: cy + 124, dir: 'right' },
      { dest: destinationOf(line, 1), info: a1, rowY: cy + 184, dir: 'left' },
    ];
    for (const row of rows) {
      drawChevron(ctx, xL + 16, row.rowY, 9, row.dir, sub, 2.2);

      ctx.textAlign = 'left';
      ctx.fillStyle = is2035 ? E2035.silver : E1910.ivory;
      fitFont(ctx, row.dest, 400, 32, contentW - 320, 22, FONT_SANS);
      ctx.fillText(row.dest, xL + 44, row.rowY);

      ctx.textAlign = 'right';
      setSpacing(ctx, 1.8);
      ctx.font = `${row.info.active ? 500 : 400} 30px ${FONT_SANS}`;
      ctx.fillStyle = row.info.active ? accent : (row.info.label === '—' ? sub : (is2035 ? E2035.silver : E1910.goldMid));
      ctx.fillText(row.info.label, xR, row.rowY);
      setSpacing(ctx, 0);
    }

    // Minimalist 9-station hairline rail ribbon with gliding train light capsules
    const sx0 = xL + 16;
    const sx1 = xR - 16;
    const my = cy + 266;
    const n = net.stations.length;

    ctx.strokeStyle = lineSoft;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(sx0, my);
    ctx.lineTo(sx1, my);
    ctx.stroke();

    for (let i = 0; i < n; i++) {
      const px = sx0 + ((sx1 - sx0) * i) / (n - 1);
      const isMid = i === net.interchangeIndex;
      ctx.fillStyle = is2035 ? '#070c13' : '#0e0a06';
      ctx.beginPath();
      ctx.arc(px, my, isMid ? 10 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isMid ? accent : (is2035 ? E2035.slate : E1910.goldDim);
      ctx.lineWidth = isMid ? 2.8 : 1.8;
      ctx.stroke();
    }

    // Live gliding train capsules with faint fading directional trails
    for (let i = 0; i < input.trains.length; i++) {
      const tr = input.trains[i]!;
      if (tr.line !== line || tr.phase === 'gone') continue;
      const frac = trainStripPos(tr);
      const dx = sx0 + (sx1 - sx0) * frac;
      const dy = my + (tr.track === 0 ? -18 : 18);
      const dir = tr.track === 0 ? 1 : -1;

      if (tr.phase !== 'stopped') {
        const tg = ctx.createLinearGradient(dx - dir * 56, dy, dx, dy);
        tg.addColorStop(0, rgbCss(rgb, 0));
        tg.addColorStop(1, rgbCss(rgb, 0.72));
        ctx.strokeStyle = tg;
        ctx.lineWidth = 4.0;
        ctx.beginPath();
        ctx.moveTo(dx - dir * 56, dy);
        ctx.lineTo(dx, dy);
        ctx.stroke();
      }

      ctx.fillStyle = tr.phase === 'stopped' ? accent : lineCss;
      roundRectPath(ctx, dx - 11, dy - 6, 22, 12, 6);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Termini names
    setSpacing(ctx, 2.2);
    ctx.font = `400 18px ${FONT_SANS}`;
    ctx.fillStyle = sub;
    ctx.textAlign = 'left';
    fitFont(ctx, net.stations[0]!.toUpperCase(), 400, 18, (contentW - 100) / 2, 14, FONT_SANS);
    ctx.fillText(net.stations[0]!.toUpperCase(), sx0, cy + 314);
    ctx.textAlign = 'right';
    fitFont(ctx, net.stations[n - 1]!.toUpperCase(), 400, 18, (contentW - 100) / 2, 14, FONT_SANS);
    ctx.fillText(net.stations[n - 1]!.toUpperCase(), sx1, cy + 314);
    setSpacing(ctx, 0);

    // Hairline separator between bands
    if (li < LINES.length - 1) {
      ctx.strokeStyle = rule;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(xL, cy + bandH - 6);
      ctx.lineTo(xR, cy + bandH - 6);
      ctx.stroke();
    }

    cy += bandH;
  });

  // ---- Lower Feature: Live Painted Miniature Buried Sky Dome ----
  const skyRuleY = r.y + 1412;
  ctx.strokeStyle = strongRule;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(xL, skyRuleY);
  ctx.lineTo(xR, skyRuleY);
  ctx.stroke();

  const occ = clamp01(input.sunOcclusion);
  const pct = Math.round(occ * 100);

  if (!is2035) {
    // 1910: Brass-rimmed circular astronomical oculus aperture on left + serif readout on right
    drawLiveSkyDome(ctx, xL + 8, skyRuleY + 88, 300, 300, input.dayNightMode, occ, input.realClock, true);

    const tx = xL + 372;
    setSpacing(ctx, 3.6);
    ctx.textAlign = 'left';
    ctx.font = `500 20px ${FONT_SANS}`;
    ctx.fillStyle = E1910.muted;
    ctx.fillText(`BURIED SKY · ${MINUS}32 m`, tx, skyRuleY + 158);
    setSpacing(ctx, 0);

    ctx.fillStyle = E1910.gold;
    fitFont(ctx, modeLabel(input.dayNightMode), 400, 56, xR - tx, 34, FONT_SERIF);
    ctx.fillText(modeLabel(input.dayNightMode), tx, skyRuleY + 236);

    setSpacing(ctx, 2.8);
    ctx.font = `400 24px ${FONT_SANS}`;
    ctx.fillStyle = E1910.ivory;
    ctx.fillText(`${cloudLabel(occ)}  ·  ${pct}%`, tx, skyRuleY + 312);
    setSpacing(ctx, 0);
  } else {
    // 2035: Wide panoramic skylight horizon window + crisp Swiss readout below
    drawLiveSkyDome(ctx, xL, skyRuleY + 68, contentW, 252, input.dayNightMode, occ, input.realClock, false);

    ctx.textAlign = 'left';
    ctx.fillStyle = E2035.white;
    fitFont(ctx, modeLabel(input.dayNightMode), 300, 52, contentW - 220, 34, FONT_SANS);
    ctx.fillText(modeLabel(input.dayNightMode), xL, skyRuleY + 404);

    setSpacing(ctx, 3.0);
    ctx.textAlign = 'right';
    ctx.font = `400 22px ${FONT_SANS}`;
    ctx.fillStyle = E2035.sky;
    ctx.fillText(`BURIED SKY · ${MINUS}32 m`, xR, skyRuleY + 404);

    ctx.textAlign = 'left';
    setSpacing(ctx, 2.6);
    ctx.font = `400 22px ${FONT_SANS}`;
    ctx.fillStyle = E2035.slate;
    ctx.fillText(`${cloudLabel(occ)}  ·  ${pct}% CLOUD COVER`, xL, skyRuleY + 462);
    setSpacing(ctx, 0);
  }
}

// ---- topStrip (pure 1910 gilded enamel) & bottomStrip (pure 2035 platinum glass) — 256 x 768 ----------------------

function drawPedestalStrip(ctx: CanvasRenderingContext2D, r: AtlasRect, input: DiscDisplayInput, end: 'top' | 'bottom'): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();

  const isTop = end === 'top';
  if (isTop) drawEnamelBackground(ctx, r, true, 12);
  else drawSwissBackground(ctx, r, 12);

  const cx = r.x + r.w / 2;
  const isPaused = input.state === 'paused';
  const primary = isPaused ? '#e5a952' : (isTop ? E1910.gold : E2035.white);
  const secondary = isTop ? E1910.muted : E2035.slate;
  const railCss = isTop ? 'rgba(218, 178, 102, 0.45)' : 'rgba(210, 224, 240, 0.36)';
  const haloCss = isPaused ? 'rgba(229, 169, 82, 0.44)' : (isTop ? 'rgba(243, 216, 156, 0.42)' : 'rgba(246, 249, 252, 0.40)');
  const headFont = isTop ? FONT_SERIF : FONT_SANS;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Floor identity
  setSpacing(ctx, 3.0);
  ctx.font = `${isTop ? 400 : 500} ${isTop ? 24 : 20}px ${headFont}`;
  ctx.fillStyle = secondary;
  ctx.fillText(isTop ? 'GRAND HALL' : 'CROSSING', cx, r.y + 56);
  setSpacing(ctx, 0);

  ctx.strokeStyle = isTop ? E1910.goldHair : E2035.hair;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(r.x + 36, r.y + 88);
  ctx.lineTo(r.x + r.w - 36, r.y + 88);
  ctx.stroke();

  // Hero indicator zone (y + 100 .. y + 276)
  const isCountdown = input.state === 'countdown' && (input.countdownEnd === end || input.countdownEnd === null);
  const heroCy = r.y + 188;
  if (isCountdown) {
    const digit = String(Math.max(1, Math.ceil(input.countdown)));
    ctx.fillStyle = primary;
    ctx.font = `${isTop ? 400 : 300} 136px ${headFont}`;
    ctx.fillText(digit, cx, heroCy - 8);
    setSpacing(ctx, 3.6);
    ctx.font = `500 18px ${FONT_SANS}`;
    ctx.fillStyle = secondary;
    ctx.fillText('DEPARTING', cx, heroCy + 68);
    setSpacing(ctx, 0);
  } else if (isPaused) {
    setSpacing(ctx, 4.0);
    ctx.fillStyle = primary;
    ctx.font = `${isTop ? 400 : 500} 52px ${headFont}`;
    ctx.fillText('HOLD', cx, heroCy - 10);
    setSpacing(ctx, 2.5);
    ctx.font = `500 16px ${FONT_SANS}`;
    ctx.fillStyle = '#d3a261';
    ctx.fillText('OBSERVATORY', cx, heroCy + 44);
    setSpacing(ctx, 0);
  } else if (Math.abs(input.velocity) > 0.04) {
    const dir = input.velocity < 0 ? 'down' : 'up';
    drawChevron(ctx, cx, heroCy - 24, 34, dir, primary, 5.5);
    drawChevron(ctx, cx, heroCy + 12, 22, dir, secondary, 3.2);
    setSpacing(ctx, 3.6);
    ctx.font = `500 18px ${FONT_SANS}`;
    ctx.fillStyle = secondary;
    ctx.fillText(dir === 'down' ? 'DOWN' : 'UP', cx, heroCy + 62);
    setSpacing(ctx, 0);
  } else if (input.state === 'closing' || input.state === 'unlocking' || input.state === 'locking' || input.state === 'opening') {
    setSpacing(ctx, 3.0);
    ctx.font = `500 26px ${headFont}`;
    ctx.fillStyle = primary;
    ctx.fillText(
      input.state === 'closing' ? 'CLOSING'
        : input.state === 'opening' ? 'OPENING'
          : input.state === 'unlocking' ? 'RELEASE'
            : 'LOCKING',
      cx,
      heroCy,
    );
    setSpacing(ctx, 0);
  } else {
    const here = Math.abs(input.discY - (isTop ? DISC.topY : DISC.bottomY)) < 0.5;
    if (isTop) {
      drawDiamond(ctx, cx, heroCy - 22, here ? 20 : 14, here ? primary : undefined, primary, 3.0);
    } else {
      ctx.beginPath();
      ctx.arc(cx, heroCy - 22, here ? 17 : 13, 0, Math.PI * 2);
      if (here) { ctx.fillStyle = primary; ctx.fill(); }
      else { ctx.strokeStyle = primary; ctx.lineWidth = 3.0; ctx.stroke(); }
    }
    setSpacing(ctx, 4.0);
    ctx.font = `${isTop ? 400 : 500} 26px ${headFont}`;
    ctx.fillStyle = here ? primary : secondary;
    ctx.fillText(here ? 'READY' : 'CALL', cx, heroCy + 34);
    if (input.exhibition) {
      setSpacing(ctx, 2.2);
      ctx.font = `500 13px ${FONT_SANS}`;
      ctx.fillStyle = isTop ? '#9ec4e8' : E2035.sky;
      ctx.fillText('OBSERVATORY', cx, heroCy + 64);
    }
    setSpacing(ctx, 0);
  }

  // Tall, bright vertical shaft position bar (y + 306 .. y + 638)
  const barTop = r.y + 306;
  const barBot = r.y + 638;
  const barH = barBot - barTop;
  const trackW = 26;
  const yToPx = (y: number): number => barTop + clamp01((DISC.topY - y) / (DISC.topY - DISC.bottomY)) * barH;

  ctx.strokeStyle = railCss;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(cx - trackW / 2, barTop);
  ctx.lineTo(cx - trackW / 2, barBot);
  ctx.moveTo(cx + trackW / 2, barTop);
  ctx.lineTo(cx + trackW / 2, barBot);
  ctx.stroke();

  // Ruler ticks
  ctx.strokeStyle = isTop ? E1910.goldHair : E2035.hair;
  ctx.lineWidth = 1.2;
  for (let m = 10; m <= 60; m += 10) {
    const ty = yToPx(-m);
    ctx.beginPath();
    ctx.moveTo(cx - trackW / 2 - 12, ty);
    ctx.lineTo(cx - trackW / 2, ty);
    ctx.moveTo(cx + trackW / 2, ty);
    ctx.lineTo(cx + trackW / 2 + 12, ty);
    ctx.stroke();
  }

  // Sapphire Buried Sky datum tick at -32 m
  const skyPx = yToPx(SKY_Y);
  ctx.strokeStyle = isTop ? '#9ec4e8' : E2035.sky;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 46, skyPx);
  ctx.lineTo(cx + 46, skyPx);
  ctx.stroke();

  // Endpoint caps
  ctx.strokeStyle = secondary;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 34, barTop); ctx.lineTo(cx + 34, barTop);
  ctx.moveTo(cx - 34, barBot); ctx.lineTo(cx + 34, barBot);
  ctx.stroke();

  // Radiant car marker with soft halo
  const carPx = yToPx(input.discY);
  const g = ctx.createRadialGradient(cx, carPx, 4, cx, carPx, 52);
  g.addColorStop(0, haloCss);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - 56, carPx - 56, 112, 112);

  ctx.fillStyle = primary;
  roundRectPath(ctx, cx - trackW / 2 - 14, carPx - 14, trackW + 28, 28, 5);
  ctx.fill();

  // Large high-contrast elevation numeral at base
  ctx.fillStyle = primary;
  ctx.font = `${isTop ? 400 : 300} 48px ${headFont}`;
  ctx.fillText(formatDepth(input.discY, 0), cx, r.y + 706);

  ctx.restore();
}

// ---- helmDial (512 x 256 logical 2:1 landscape, rotated 90 deg CW into 256 x 512 atlas slot) ---------------------

function drawHelmDialEra(ctx: CanvasRenderingContext2D, lr: AtlasRect, input: DiscDisplayInput, is2035: boolean): void {
  if (is2035) drawSwissBackground(ctx, lr, 10);
  else drawEnamelBackground(ctx, lr, true, 10);

  const isPaused = input.state === 'paused';
  const accent = isPaused ? '#e5a952' : (is2035 ? E2035.white : E1910.gold);
  const sub = is2035 ? E2035.slate : E1910.muted;
  const rule = is2035 ? E2035.hair : E1910.goldHair;
  const headFont = is2035 ? FONT_SANS : FONT_SERIF;

  ctx.textBaseline = 'middle';

  // Left: monumental elevation numeral (no eyebrow!) + velocity vector
  const xL = 34;
  const dText = formatDepth(input.discY, 0);
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  fitFont(ctx, dText, is2035 ? 300 : 400, is2035 ? 88 : 96, 248, 52, headFont);
  ctx.fillText(dText, xL, 106);

  const spd = Math.abs(input.velocity);
  if (spd > 0.04) {
    drawChevron(ctx, xL + 10, 184, 8, input.velocity < 0 ? 'down' : 'up', accent, 2.4);
  }
  ctx.font = `400 24px ${FONT_SANS}`;
  ctx.fillStyle = spd > 0.04 ? accent : sub;
  ctx.fillText(`${spd.toFixed(1)} m / s`, spd > 0.04 ? xL + 30 : xL, 184);

  // Vertical hairline divider
  ctx.strokeStyle = rule;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(304, 34);
  ctx.lineTo(304, lr.h - 34);
  ctx.stroke();

  // Right: status & clamps
  const rx = 326;
  const rw = lr.w - rx - 24;
  const rcx = rx + rw / 2;

  const pill = helmPillLabel(input);
  const active = input.state === 'moving' || isPaused || input.state === 'countdown';
  ctx.fillStyle = isPaused ? 'rgba(229, 169, 82, 0.16)' : (active ? (is2035 ? 'rgba(246, 249, 252, 0.10)' : 'rgba(243, 216, 156, 0.10)') : 'transparent');
  roundRectPath(ctx, rx, 56, rw, 58, 6);
  ctx.fill();
  ctx.strokeStyle = active ? accent : rule;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.textAlign = 'center';
  setSpacing(ctx, 2.8);
  ctx.font = `500 22px ${FONT_SANS}`;
  ctx.fillStyle = active ? accent : (is2035 ? E2035.silver : E1910.ivory);
  fitFont(ctx, pill, 500, 22, rw - 16, 16, FONT_SANS);
  ctx.fillText(pill, rcx, 85);
  setSpacing(ctx, 0);

  ctx.strokeStyle = rule;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(rx + 8, 140);
  ctx.lineTo(rx + rw - 8, 140);
  ctx.stroke();

  const locked = input.hallClamps >= 0.99;
  ctx.fillStyle = locked ? accent : (is2035 ? '#556577' : '#6c5a3a');
  ctx.beginPath();
  ctx.arc(rcx - 56, 184, 6, 0, Math.PI * 2);
  ctx.fill();

  setSpacing(ctx, 2.2);
  ctx.textAlign = 'left';
  ctx.font = `500 18px ${FONT_SANS}`;
  ctx.fillStyle = locked ? (is2035 ? E2035.white : E1910.ivory) : sub;
  ctx.fillText(locked ? 'LOCKED' : 'RELEASED', rcx - 40, 184);
  setSpacing(ctx, 0);
}

// ---- Public factory -----------------------------------------------------------------------------------------------

export function createDiscDisplays(renderer: THREE.WebGLRenderer): DiscDisplays {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = E2035.bgBottom;
  ctx.fillRect(0, 0, ATLAS_W, ATLAS_H);

  const texture = keepLive(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const material = new THREE.MeshStandardMaterial({
    name: 'oculusDiscDisplays',
    color: 0xffffff,
    map: texture,
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: 1.05,
    roughness: 0.14,
    metalness: 0.06,
    envMapIntensity: 0.65,
  });
  excludeDirectionalLight(material);

  let fontsDirty = false;
  if (typeof document !== 'undefined' && document.fonts) {
    void Promise.allSettled([
      document.fonts.load('400 172px "Italiana"'),
      document.fonts.load('300 162px "Gothic A1"'),
      document.fonts.load('400 48px "Gothic A1"'),
      document.fonts.load('500 32px "Gothic A1"'),
    ]).then(() => { fontsDirty = true; });
  }

  const uvRegion = (region: DiscDisplayRegion): DiscUVRegion => {
    const r = REGIONS[region];
    return {
      u0: r.x / ATLAS_W,
      u1: (r.x + r.w) / ATLAS_W,
      v0: 1 - (r.y + r.h) / ATLAS_H,
      v1: 1 - r.y / ATLAS_H,
    };
  };

  const applyRegionUVs = (geo: THREE.BufferGeometry, region: DiscDisplayRegion): THREE.BufferGeometry => {
    const uv = geo.getAttribute('uv');
    if (!uv) return geo;
    const { u0, v0, u1, v1 } = uvRegion(region);
    const du = u1 - u0;
    const dv = v1 - v0;
    for (let i = 0; i < uv.count; i++) {
      const u = clamp01(uv.getX(i));
      const v = 1 - clamp01(uv.getY(i));
      if (region === 'helmDial') {
        uv.setXY(i, u0 + v * du, v1 - u * dv);
      } else {
        uv.setXY(i, u0 + u * du, v0 + v * dv);
      }
    }
    uv.needsUpdate = true;
    return geo;
  };

  const sigs: Record<DiscDisplayRegion, string> = {
    screen0: '',
    screen1: '',
    topStrip: '',
    bottomStrip: '',
    helmDial: '',
  };

  let lastDrawAt = -1e9;
  let lastState: DiscDisplayInput['state'] | null = null;
  let lastCdSec = -1;
  let lastShelter: boolean | null = null;

  const update = (input: DiscDisplayInput, force = false): void => {
    const wipeActive = input.discY <= -30.0 && input.discY >= -34.0;
    const fast =
      wipeActive ||
      input.state === 'moving' ||
      input.state === 'countdown' ||
      input.state === 'closing' ||
      input.state === 'opening' ||
      input.state === 'unlocking' ||
      input.state === 'locking';
    const minPeriod = fast ? FAST_PERIOD_SEC : IDLE_PERIOD_SEC;

    const cdSec = input.state === 'countdown' ? Math.max(0, Math.ceil(input.countdown)) : 0;
    const needFontRedraw = fontsDirty;
    const urgent =
      force ||
      needFontRedraw ||
      lastDrawAt < -1e8 ||
      input.realClock < lastDrawAt ||
      input.state !== lastState ||
      cdSec !== lastCdSec ||
      input.shelterEngaged !== lastShelter;

    if (!urgent && input.realClock - lastDrawAt < minPeriod) return;

    fontsDirty = false;
    lastDrawAt = input.realClock;
    lastState = input.state;
    lastCdSec = cdSec;
    lastShelter = input.shelterEngaged;

    const now = input.now ?? new Date();
    const localTime = formatHHMM(now);
    const yQ = Math.round(input.discY * 50); // 2 cm resolution for silky caliper & wipe sweep
    const yInt = Math.round(input.discY);
    const vQ = Math.round(input.velocity * 10);
    const clQ = input.hallClamps >= 0.99 ? 2 : input.hallClamps <= 0.01 ? 0 : 1;
    const occQ = Math.round(clamp01(input.sunOcclusion) * 100);
    const skyDriftQ = Math.round(input.realClock * 3);
    const wipeT = smooth01((-30.5 - input.discY) / 3.0);
    const wipeQ = Math.round(wipeT * 1000);

    const trainSigParts: string[] = [];
    for (let i = 0; i < input.trains.length; i++) {
      const tr = input.trains[i]!;
      if (tr.phase === 'gone') continue;
      trainSigParts.push(`${tr.id}:${tr.phase}:${Math.round(trainStripPos(tr) * 400)}:${Math.round(tr.eta)}`);
    }
    const etaSig = input.etas.map((e) => (e === null || e === undefined ? '-' : e <= 20 ? 'A' : Math.ceil(e / 60))).join(',');

    const exQ = input.exhibition ? 1 : 0;
    const nextSigs: Record<DiscDisplayRegion, string> = input.shelterEngaged
      ? {
          screen0: 'SHELTER',
          screen1: 'SHELTER',
          topStrip: 'SHELTER',
          bottomStrip: 'SHELTER',
          helmDial: 'SHELTER',
        }
      : {
          screen0: `0|${yQ}|${wipeQ}|${vQ}|${input.state}|${input.target}|${cdSec}|${input.queuedCall ?? '-'}|${clQ}|${exQ}|${localTime}`,
          screen1: `1|${wipeQ}|${input.dayNightMode}|${occQ}|${skyDriftQ}|${localTime}|${etaSig}|${trainSigParts.join(',')}`,
          topStrip: `T|${yQ}|${vQ > 0 ? 1 : vQ < 0 ? -1 : 0}|${input.state}|${cdSec}|${exQ}|${input.countdownEnd ?? '-'}`,
          bottomStrip: `B|${yQ}|${vQ > 0 ? 1 : vQ < 0 ? -1 : 0}|${input.state}|${cdSec}|${exQ}|${input.countdownEnd ?? '-'}`,
          helmDial: `H|${yInt}|${wipeQ}|${vQ}|${input.state}|${cdSec}|${clQ}|${exQ}`,
        };

    let dirty = false;
    const mustRedraw = force || needFontRedraw;
    for (const region of ALL_REGIONS) {
      if (!mustRedraw && sigs[region] === nextSigs[region]) continue;
      sigs[region] = nextSigs[region];
      const rect = REGIONS[region];
      if (input.shelterEngaged) {
        drawShelterRegion(ctx, rect, region);
      } else if (region === 'screen0') {
        renderWithWipe(
          ctx,
          rect,
          wipeT,
          () => drawScreen0Era(ctx, rect, input, localTime, false),
          () => drawScreen0Era(ctx, rect, input, localTime, true),
        );
      } else if (region === 'screen1') {
        renderWithWipe(
          ctx,
          rect,
          wipeT,
          () => drawScreen1Era(ctx, rect, input, localTime, false),
          () => drawScreen1Era(ctx, rect, input, localTime, true),
        );
      } else if (region === 'topStrip') {
        drawPedestalStrip(ctx, rect, input, 'top');
      } else if (region === 'bottomStrip') {
        drawPedestalStrip(ctx, rect, input, 'bottom');
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.rect(rect.x, rect.y, rect.w, rect.h);
        ctx.clip();
        ctx.translate(rect.x + rect.w, rect.y);
        ctx.rotate(Math.PI / 2);
        const lr: AtlasRect = { x: 0, y: 0, w: rect.h, h: rect.w };
        renderWithWipe(
          ctx,
          lr,
          wipeT,
          () => drawHelmDialEra(ctx, lr, input, false),
          () => drawHelmDialEra(ctx, lr, input, true),
          false,
        );
        ctx.restore();
      }
      dirty = true;
    }

    if (dirty) texture.needsUpdate = true;
  };

  const dispose = (): void => {
    texture.dispose();
    material.dispose();
  };

  return {
    material,
    texture,
    uvRegion,
    applyRegionUVs,
    update,
    dispose,
  };
}
