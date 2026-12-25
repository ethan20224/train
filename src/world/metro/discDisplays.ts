import * as THREE from 'three';
import { keepLive } from '../../core/release';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { DISC, METRO_TRAIN } from '../../layoutMetro';
import { nextTrainFor, trackIndexOf } from '../../metro/choreography';
import type { DayNightMode } from '../../metro/dayNight';
import { destinationOf, lineLabelOf, METRO_NETWORK } from '../../metro/network';
import { TIMING, type TrainState } from '../../metro/timetable';
import { trackOf, type LineId } from '../../metro/tracks';
import { LINE_COLORS } from '../../metro/trainModel';

/**
 * Live ambient architectural display atlas for the Oculus Mega Lift.
 * Swiss-editorial, smoked obsidian glass, zero interaction, zero neon, zero spoilers of hidden areas.
 *
 * Single 1024 x 1024 CanvasTexture + single shared MeshStandardMaterial (1 draw call material budget).
 * Standard glTF / Three.js UV space (flipY = true): v = 0 is canvas bottom (y = 1024), v = 1 is canvas top (y = 0).
 *
 * Atlas layout (all boundaries are exact multiples of 64 px / dyadic fractions):
 * - screen0:     x:   0..448,  y:   0..1024  (u: 0.0000..0.4375, v: 0.000..1.000) — "THE CENTURY CROSSING"
 * - screen1:     x: 448..896,  y:   0..1024  (u: 0.4375..0.8750, v: 0.000..1.000) — "BELOW THE SKY"
 * - topStrip:    x: 896..1024, y:   0..384   (u: 0.8750..1.0000, v: 0.625..1.000) — Grand Hall 1910 pedestal
 * - bottomStrip: x: 896..1024, y: 384..768   (u: 0.8750..1.0000, v: 0.250..0.625) — Crossing 2035 pedestal
 * - helmDial:    x: 896..1024, y: 768..1024  (u: 0.8750..1.0000, v: 0.000..0.250) — Interior Helm readout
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

const ATLAS_W = 1024;
const ATLAS_H = 1024;
const UPDATE_PERIOD_SEC = 0.5;
const SKY_Y = -32;
const HALF_TRAIN_LEN = METRO_TRAIN.length / 2;

const REGIONS: Readonly<Record<DiscDisplayRegion, AtlasRect>> = {
  screen0: { x: 0, y: 0, w: 448, h: 1024 },
  screen1: { x: 448, y: 0, w: 448, h: 1024 },
  topStrip: { x: 896, y: 0, w: 128, h: 384 },
  bottomStrip: { x: 896, y: 384, w: 128, h: 384 },
  helmDial: { x: 896, y: 768, w: 128, h: 256 },
};

const ALL_REGIONS: readonly DiscDisplayRegion[] = ['screen0', 'screen1', 'topStrip', 'bottomStrip', 'helmDial'];
const LINES: readonly LineId[] = ['meridian', 'vesper', 'halcyon'];

const FONT_SANS = '"Inter", "SF Pro Display", "Helvetica Neue", Helvetica, Arial, sans-serif';
const FONT_MONO = '"SF Mono", "JetBrains Mono", "Menlo", "Monaco", monospace';

const MINUS = '\u2212';

const STRATA: ReadonlyArray<{ readonly y: number; readonly label: string; readonly sky?: boolean; readonly labelOffset?: number }> = [
  { y: 0, label: 'GRAND HALL' },
  { y: -10, label: 'STONE VAULT' },
  { y: -22, label: 'BEDROCK' },
  { y: -30, label: 'THRESHOLD', labelOffset: -10 },
  { y: -32, label: 'BURIED SKY', sky: true, labelOffset: 10 },
  { y: -46, label: 'MERIDIAN BRIDGE' },
  { y: -70, label: 'THE CROSSING' },
];

type RGB = readonly [number, number, number];
const PALETTE = {
  bgTop: '#080c12',
  bgBottom: '#05080d',
  bgCardTop: '#0d131b',
  bgCardBottom: '#080c12',
  frame: '#26303d',
  hairline: '#1c2430',
  slate: '#7e8b9b',
  slateMuted: '#536070',
  skyLine: '#6ca8d9',
  warmRgb: [229, 200, 136] as RGB,   // #e5c888 champagne ivory
  coolRgb: [244, 247, 250] as RGB,   // #f4f7fa crisp cool white
  warmSub: '#b89f6d',
  coolSub: '#8e9cad',
  warmFrame: '#3b3325',
  coolFrame: '#293442',
  shelterBgTop: '#1a1209',
  shelterBgBottom: '#100b05',
  shelterAccent: '#d89a45',
  shelterDim: '#8f6731',
  shelterFrame: '#4d371c',
} as const;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth01 = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

const lerpRgbCss = (a: RGB, b: RGB, t: number, alpha = 1): string => {
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return alpha >= 1 ? `rgb(${r},${g},${bl})` : `rgba(${r},${g},${bl},${alpha.toFixed(3)})`;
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
  minPx = 10,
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

function fillObsidian(
  ctx: CanvasRenderingContext2D,
  r: AtlasRect,
  frameColor: string = PALETTE.frame,
  top: string = PALETTE.bgTop,
  bottom: string = PALETTE.bgBottom,
): void {
  ctx.fillStyle = bottom;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
  // Inset frame leaves a 2 px dark edge around the atlas cell so bilinear filtering never bleeds across neighbors.
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5);
}

function drawChevron(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, dir: 'up' | 'down', color: string, lineWidth = 2): void {
  const s = dir === 'up' ? -1 : 1;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - size, cy - s * size * 0.48);
  ctx.lineTo(cx, cy + s * size * 0.48);
  ctx.lineTo(cx + size, cy - s * size * 0.48);
  ctx.stroke();
  ctx.restore();
}

function clampLabel(hallClamps: number): { text: string; engaged: boolean } {
  if (hallClamps >= 0.99) return { text: 'LOCKED', engaged: true };
  if (hallClamps <= 0.01) return { text: 'RELEASED', engaged: false };
  return { text: 'TRANSIT', engaged: false };
}

function liftStatusLabel(input: DiscDisplayInput): string {
  switch (input.state) {
    case 'countdown':
      return `DEPARTING \u00b7 ${Math.max(1, Math.ceil(input.countdown))}`;
    case 'closing':
      return 'DOORS CLOSING';
    case 'unlocking':
      return 'RELEASING';
    case 'locking':
      return 'LOCKING';
    case 'opening':
      return 'DOORS OPENING';
    case 'paused':
      return `HOLD \u00b7 OBSERVATORY`;
    case 'moving':
      return input.velocity < -0.02 ? 'DESCENDING' : input.velocity > 0.02 ? 'ASCENDING' : (input.target === 'bottom' ? 'DESCENDING' : 'ASCENDING');
    case 'idle':
      return input.queuedCall ? 'CALL QUEUED' : 'DOCKED';
  }
}

function helmPillLabel(input: DiscDisplayInput): string {
  switch (input.state) {
    case 'countdown':
      return `DEPART ${Math.max(1, Math.ceil(input.countdown))}`;
    case 'paused':
      return 'HOLD';
    case 'moving':
      return 'MOVING';
    case 'closing':
      return 'CLOSING';
    case 'unlocking':
      return 'RELEASE';
    case 'locking':
      return 'LOCKING';
    case 'opening':
      return 'OPENING';
    case 'idle':
      return 'DOCKED';
  }
}

function arrivalInfo(train: TrainState | null, forecastSec: number | null): { label: string; active: boolean; urgency: number } {
  if (train?.phase === 'stopped') return { label: 'BOARDING', active: true, urgency: 2 };
  const eta = train?.phase === 'approaching' ? train.eta : forecastSec;
  if (eta !== null && eta !== undefined && Number.isFinite(eta)) {
    if (eta <= 20) return { label: 'APPROACHING', active: true, urgency: 1 };
    return { label: `${Math.max(1, Math.ceil(eta / 60))} MIN`, active: false, urgency: 0 };
  }
  return { label: '--', active: false, urgency: -1 };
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

/** Normalized horizontal position [0..1] along the 9-station track diagram (0.5 = Meridian Deep interchange). */
function trainStripPos(train: TrainState): number {
  const tr = trackOf(train.line, train.track);
  const span = Math.max(tr.portalIn, tr.portalOut) + TIMING.spawnClearance + HALF_TRAIN_LEN;
  const norm = Math.max(-1, Math.min(1, train.s / span));
  return clamp01(0.5 + (train.track === 0 ? norm : -norm) * 0.5);
}

// ---- Shelter override renderer ------------------------------------------------------------------------------------

function drawShelterRegion(ctx: CanvasRenderingContext2D, r: AtlasRect, region: DiscDisplayRegion): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  fillObsidian(ctx, r, PALETTE.shelterFrame, PALETTE.shelterBgTop, PALETTE.shelterBgBottom);

  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (region === 'screen0' || region === 'screen1') {
    const pad = 34;
    // Minimal architectural seal mark (double horizontal hairline flanking an open diamond)
    const my = cy - 92;
    ctx.strokeStyle = PALETTE.shelterDim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r.x + pad, my);
    ctx.lineTo(cx - 26, my);
    ctx.moveTo(cx + 26, my);
    ctx.lineTo(r.x + r.w - pad, my);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.shelterAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, my - 13);
    ctx.lineTo(cx + 13, my);
    ctx.lineTo(cx, my + 13);
    ctx.lineTo(cx - 13, my);
    ctx.closePath();
    ctx.stroke();

    setSpacing(ctx, 4.5);
    ctx.fillStyle = PALETTE.shelterDim;
    ctx.font = `600 12px ${FONT_SANS}`;
    ctx.fillText(region === 'screen0' ? 'OCULUS LIFT \u00b7 SHAFT I' : 'MERIDIAN DEEP \u00b7 SYSTEM', cx, r.y + 62);

    setSpacing(ctx, 3.2);
    ctx.fillStyle = PALETTE.shelterAccent;
    ctx.font = `600 30px ${FONT_SANS}`;
    ctx.fillText('STATION SEALED', cx, cy - 18);

    setSpacing(ctx, 5);
    ctx.fillStyle = '#e5bd7b';
    ctx.font = `500 18px ${FONT_MONO}`;
    ctx.fillText('STANDBY', cx, cy + 28);

    ctx.strokeStyle = PALETTE.shelterFrame;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 64, cy + 62);
    ctx.lineTo(cx + 64, cy + 62);
    ctx.stroke();

    setSpacing(ctx, 2.8);
    ctx.fillStyle = PALETTE.shelterDim;
    ctx.font = `500 12px ${FONT_SANS}`;
    ctx.fillText('SERVICE SUSPENDED', cx, cy + 92);
  } else if (region === 'helmDial') {
    // helmDial is stored rotated 90 deg CW inside the 128x256 atlas slot -> true 256x128 (2:1 landscape) for oculus:helm_dial.
    ctx.translate(r.x + r.w, r.y);
    ctx.rotate(Math.PI / 2);
    const lr: AtlasRect = { x: 0, y: 0, w: r.h, h: r.w };
    fillObsidian(ctx, lr, PALETTE.shelterFrame, PALETTE.shelterBgTop, PALETTE.shelterBgBottom);
    const lcx = lr.w / 2;
    const lcy = lr.h / 2;
    ctx.strokeStyle = PALETTE.shelterAccent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(lcx - 86, lcy - 22);
    ctx.lineTo(lcx - 76, lcy - 12);
    ctx.lineTo(lcx - 86, lcy - 2);
    ctx.lineTo(lcx - 96, lcy - 12);
    ctx.closePath();
    ctx.stroke();

    ctx.textAlign = 'left';
    setSpacing(ctx, 2.2);
    ctx.fillStyle = PALETTE.shelterAccent;
    ctx.font = `600 15px ${FONT_SANS}`;
    ctx.fillText('STATION SEALED', lcx - 60, lcy - 12);

    ctx.strokeStyle = PALETTE.shelterFrame;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(28, lcy + 14);
    ctx.lineTo(lr.w - 28, lcy + 14);
    ctx.stroke();

    ctx.textAlign = 'center';
    setSpacing(ctx, 3.2);
    ctx.fillStyle = PALETTE.shelterDim;
    ctx.font = `500 11px ${FONT_MONO}`;
    ctx.fillText('STANDBY', lcx, lcy + 34);
  } else {
    const d = 12;
    ctx.strokeStyle = PALETTE.shelterAccent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 42 - d);
    ctx.lineTo(cx + d, cy - 42);
    ctx.lineTo(cx, cy - 42 + d);
    ctx.lineTo(cx - d, cy - 42);
    ctx.closePath();
    ctx.stroke();

    setSpacing(ctx, 1.8);
    ctx.fillStyle = PALETTE.shelterAccent;
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.fillText('STATION', cx, cy - 2);
    ctx.fillText('SEALED', cx, cy + 14);

    ctx.strokeStyle = PALETTE.shelterFrame;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r.x + 22, cy + 32);
    ctx.lineTo(r.x + r.w - 22, cy + 32);
    ctx.stroke();

    setSpacing(ctx, 2.2);
    ctx.fillStyle = PALETTE.shelterDim;
    ctx.font = `500 10px ${FONT_MONO}`;
    ctx.fillText('STANDBY', cx, cy + 50);
  }
  ctx.restore();
}

// ---- screen0: "THE CENTURY CROSSING" ------------------------------------------------------------------------------

function drawScreen0(ctx: CanvasRenderingContext2D, r: AtlasRect, input: DiscDisplayInput, localTime: string): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();

  // Smooth cross-tint from 1910 champagne ivory (y >= -30) to 2035 crisp cool white (y <= -34).
  const tintT = smooth01((-30 - input.discY) / 4);
  const belowSky = input.discY <= SKY_Y;
  const accentCss = lerpRgbCss(PALETTE.warmRgb, PALETTE.coolRgb, tintT);
  const accentSoft = lerpRgbCss(PALETTE.warmRgb, PALETTE.coolRgb, tintT, 0.22);
  const subCss = belowSky ? PALETTE.coolSub : PALETTE.warmSub;
  const frameCss = belowSky ? PALETTE.coolFrame : PALETTE.warmFrame;

  fillObsidian(ctx, r, frameCss);

  const pad = 32;
  const xL = r.x + pad;
  const xR = r.x + r.w - pad;
  const contentW = xR - xL;

  // Eyebrow header
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  setSpacing(ctx, 2.8);
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slate;
  ctx.fillText('OCULUS LIFT \u00b7 SHAFT I', xL, r.y + 38);
  ctx.textAlign = 'right';
  ctx.fillStyle = subCss;
  ctx.fillText(belowSky ? 'DEEP' : 'HALL', xR, r.y + 38);
  setSpacing(ctx, 0);

  ctx.strokeStyle = PALETTE.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xL, r.y + 58);
  ctx.lineTo(xR, r.y + 58);
  ctx.stroke();

  // Era Clock Header
  const eraYear = belowSky ? '2035' : '1910';
  const eraClock = belowSky ? localTime : '06:47';
  const eraSubtitle = belowSky ? 'MERIDIAN DEEP \u00b7 LOCAL' : 'GRAND HALL TIME';

  ctx.textAlign = 'left';
  ctx.fillStyle = accentCss;
  ctx.font = `300 74px ${FONT_SANS}`;
  ctx.fillText(eraYear, xL - 2, r.y + 112);

  ctx.textAlign = 'right';
  ctx.font = `400 36px ${FONT_MONO}`;
  ctx.fillStyle = accentCss;
  ctx.fillText(eraClock, xR, r.y + 104);

  setSpacing(ctx, 2.4);
  ctx.textAlign = 'left';
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillStyle = subCss;
  ctx.fillText(eraSubtitle, xL, r.y + 162);
  setSpacing(ctx, 0);

  // Subtle accent bar under header
  ctx.fillStyle = PALETTE.hairline;
  ctx.fillRect(xL, r.y + 184, contentW, 1);
  ctx.fillStyle = accentCss;
  ctx.fillRect(xL, r.y + 183, Math.round(lerp(56, 92, tintT)), 2);

  // Section label above architectural shaft diagram
  setSpacing(ctx, 2.6);
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slateMuted;
  ctx.fillText('VERTICAL SECTION \u00b7 70 m', xL, r.y + 212);
  setSpacing(ctx, 0);

  // Hero 70 m Vertical Architectural Cross-Section
  const shaftTop = r.y + 244;
  const shaftBot = r.y + 738;
  const shaftH = shaftBot - shaftTop;
  const shaftX = r.x + 148;
  const shaftW = 24;
  const yToPx = (y: number): number => {
    const f = (DISC.topY - y) / (DISC.topY - DISC.bottomY);
    return shaftTop + clamp01(f) * shaftH;
  };

  // Faint shaft interior wash
  const shaftGrad = ctx.createLinearGradient(0, shaftTop, 0, shaftBot);
  shaftGrad.addColorStop(0, 'rgba(229, 200, 136, 0.05)');
  shaftGrad.addColorStop(0.457, 'rgba(108, 168, 217, 0.09)');
  shaftGrad.addColorStop(1, 'rgba(244, 247, 250, 0.04)');
  ctx.fillStyle = shaftGrad;
  ctx.fillRect(shaftX - shaftW / 2, shaftTop, shaftW, shaftH);

  // Vertical drafting rails
  ctx.strokeStyle = '#2d3948';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(shaftX - shaftW / 2 + 0.5, shaftTop);
  ctx.lineTo(shaftX - shaftW / 2 + 0.5, shaftBot);
  ctx.moveTo(shaftX + shaftW / 2 - 0.5, shaftTop);
  ctx.lineTo(shaftX + shaftW / 2 - 0.5, shaftBot);
  ctx.stroke();

  // Minor 2 m drafting ticks along the right rail edge
  ctx.strokeStyle = '#1f2936';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let m = 0; m <= 70; m += 2) {
    const ty = Math.round(yToPx(-m)) + 0.5;
    const len = m % 10 === 0 ? 7 : 3.5;
    ctx.moveTo(shaftX + shaftW / 2, ty);
    ctx.lineTo(shaftX + shaftW / 2 + len, ty);
  }
  ctx.stroke();

  // Horizontal strata ticks & labels
  for (const s of STRATA) {
    const sy = Math.round(yToPx(s.y)) + 0.5;
    const ly = sy + (s.labelOffset ?? 0);
    const depthText = s.y === 0 ? '0 m' : `${MINUS}${Math.abs(s.y)} m`;

    if (s.sky) {
      // Luminous Buried Sky hairline datum across the entire section
      ctx.strokeStyle = 'rgba(108, 168, 217, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xL, sy);
      ctx.lineTo(xR, sy);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#222d3a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(shaftX - shaftW / 2 - 18, sy);
      ctx.lineTo(shaftX - shaftW / 2, sy);
      ctx.moveTo(shaftX + shaftW / 2, sy);
      ctx.lineTo(shaftX + shaftW / 2 + 18, sy);
      ctx.stroke();
    }

    // Leader line if label nudged for legibility (THRESHOLD / BURIED SKY)
    if (s.labelOffset) {
      ctx.strokeStyle = s.sky ? 'rgba(108, 168, 217, 0.4)' : '#2b3746';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(shaftX + shaftW / 2 + 18, sy);
      ctx.lineTo(shaftX + shaftW / 2 + 28, ly);
      ctx.moveTo(shaftX - shaftW / 2 - 18, sy);
      ctx.lineTo(shaftX - shaftW / 2 - 28, ly);
      ctx.stroke();
    }

    // Left depth numeral
    ctx.textAlign = 'right';
    ctx.font = `${s.sky ? 600 : 400} 12px ${FONT_MONO}`;
    ctx.fillStyle = s.sky ? PALETTE.skyLine : PALETTE.slate;
    ctx.fillText(depthText, shaftX - shaftW / 2 - (s.labelOffset ? 33 : 24), ly);

    // Right architectural level label
    setSpacing(ctx, 1.8);
    ctx.textAlign = 'left';
    ctx.font = `${s.sky || s.y === 0 || s.y === -70 ? 600 : 500} 11px ${FONT_SANS}`;
    ctx.fillStyle = s.sky ? '#9bc5e8' : (s.y === 0 || s.y === -70 ? '#cfd8e3' : '#7d8a99');
    ctx.fillText(s.label, shaftX + shaftW / 2 + (s.labelOffset ? 33 : 24), ly);
    setSpacing(ctx, 0);
  }

  // Opposing counterweight tick mirrored at (-70 - discY)
  const cwY = Math.max(DISC.bottomY, Math.min(DISC.topY, -70 - input.discY));
  const cwPx = yToPx(cwY);
  const cwX = shaftX - shaftW / 2 - 7;
  ctx.fillStyle = '#536478';
  ctx.fillRect(cwX - 2, cwPx - 11, 4, 22);
  ctx.strokeStyle = '#7e90a6';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cwX, shaftTop);
  ctx.lineTo(cwX, cwPx - 11);
  ctx.stroke();

  // Subtle vertical travelled line inside shaft
  const carPx = yToPx(input.discY);
  ctx.strokeStyle = accentSoft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(shaftX, shaftTop);
  ctx.lineTo(shaftX, carPx);
  ctx.stroke();

  // Sliding car indicator bar (crisp datum + solid capsule)
  ctx.strokeStyle = lerpRgbCss(PALETTE.warmRgb, PALETTE.coolRgb, tintT, 0.55);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(shaftX - shaftW / 2 - 14, carPx);
  ctx.lineTo(shaftX + shaftW / 2 + 14, carPx);
  ctx.stroke();

  ctx.fillStyle = accentCss;
  roundRectPath(ctx, shaftX - shaftW / 2 - 4, carPx - 7, shaftW + 8, 14, 3);
  ctx.fill();
  ctx.fillStyle = '#080c12';
  ctx.fillRect(shaftX - shaftW / 2 + 2, carPx - 1.5, shaftW - 4, 3);

  // Subtle motion chevron inside shaft column adjacent to car
  if (Math.abs(input.velocity) > 0.04) {
    const dir = input.velocity < 0 ? 'down' : 'up';
    const cyArrow = dir === 'down' ? Math.min(shaftBot + 14, carPx + 18) : Math.max(shaftTop - 14, carPx - 18);
    drawChevron(ctx, shaftX, cyArrow, 5, dir, accentCss, 1.8);
  }

  // Live Numeric Readout
  const readTop = r.y + 768;
  ctx.strokeStyle = PALETTE.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xL, readTop);
  ctx.lineTo(xR, readTop);
  ctx.stroke();

  setSpacing(ctx, 2.4);
  ctx.textAlign = 'left';
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slateMuted;
  ctx.fillText('ELEVATION', xL, readTop + 24);
  ctx.textAlign = 'right';
  ctx.fillText('VELOCITY', xR, readTop + 24);
  setSpacing(ctx, 0);

  ctx.textAlign = 'left';
  ctx.fillStyle = accentCss;
  ctx.font = `300 58px ${FONT_MONO}`;
  const depthStr = formatDepth(input.discY, 1);
  fitFont(ctx, depthStr, 300, 58, contentW - 130, 34, FONT_MONO);
  ctx.fillText(depthStr, xL - 2, readTop + 74);

  const spd = Math.abs(input.velocity);
  ctx.textAlign = 'right';
  ctx.font = `400 28px ${FONT_MONO}`;
  ctx.fillStyle = spd > 0.04 ? accentCss : '#c2cdd9';
  ctx.fillText(`${spd.toFixed(1)}`, xR, readTop + 68);
  ctx.font = `500 12px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.slate;
  ctx.fillText('m/s', xR, readTop + 94);

  // Footer Telemetry
  const footTop = r.y + 902;
  ctx.strokeStyle = PALETTE.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xL, footTop);
  ctx.lineTo(xR, footTop);
  ctx.stroke();

  const cl = clampLabel(input.hallClamps);
  setSpacing(ctx, 2.2);
  ctx.textAlign = 'left';
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slateMuted;
  ctx.fillText('HALL CLAMPS', xL, footTop + 26);
  ctx.textAlign = 'right';
  ctx.fillText('STATUS', xR, footTop + 26);
  setSpacing(ctx, 0);

  // Clamp dot + label
  ctx.fillStyle = cl.engaged ? accentCss : '#58697c';
  ctx.beginPath();
  ctx.arc(xL + 4, footTop + 56, 4, 0, Math.PI * 2);
  ctx.fill();
  setSpacing(ctx, 1.8);
  ctx.textAlign = 'left';
  ctx.font = `600 14px ${FONT_SANS}`;
  ctx.fillStyle = cl.engaged ? '#e8eef5' : '#96a5b6';
  ctx.fillText(cl.text, xL + 16, footTop + 56);

  const statusText = liftStatusLabel(input);
  ctx.textAlign = 'right';
  ctx.fillStyle = input.state === 'countdown' || input.state === 'paused' || input.queuedCall ? accentCss : '#e8eef5';
  fitFont(ctx, statusText, 600, 14, contentW - 140, 10, FONT_SANS);
  ctx.fillText(statusText, xR, footTop + 56);
  setSpacing(ctx, 0);

  ctx.restore();
}

// ---- screen1: "BELOW THE SKY" -------------------------------------------------------------------------------------

function drawAtmosphereGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, mode: DayNightMode): void {
  ctx.save();
  if (mode === 'day') {
    ctx.fillStyle = '#e8eef4';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 238, 244, 0.55)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12);
      ctx.lineTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16);
      ctx.stroke();
    }
  } else if (mode === 'golden') {
    ctx.strokeStyle = '#d9b171';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 17, cy + 5);
    ctx.lineTo(cx + 17, cy + 5);
    ctx.stroke();
    ctx.fillStyle = '#e5be7e';
    ctx.beginPath();
    ctx.arc(cx, cy + 4, 10, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#d6e3f2';
    ctx.beginPath();
    ctx.arc(cx - 2, cy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b1119';
    ctx.beginPath();
    ctx.arc(cx + 4, cy - 3, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a8c6e8';
    ctx.beginPath();
    ctx.arc(cx + 11, cy - 7, 1.5, 0, Math.PI * 2);
    ctx.arc(cx + 14, cy + 2, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawScreen1(ctx: CanvasRenderingContext2D, r: AtlasRect, input: DiscDisplayInput, localTime: string): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();

  fillObsidian(ctx, r, PALETTE.coolFrame);

  const pad = 32;
  const xL = r.x + pad;
  const xR = r.x + r.w - pad;
  const contentW = xR - xL;

  ctx.textBaseline = 'middle';

  // Header
  ctx.textAlign = 'left';
  setSpacing(ctx, 2.8);
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slate;
  ctx.fillText(`MERIDIAN DEEP \u00b7 ${MINUS}70 m`, xL, r.y + 38);

  setSpacing(ctx, 2.6);
  ctx.font = `300 32px ${FONT_SANS}`;
  ctx.fillStyle = '#f4f7fa';
  ctx.fillText('BELOW THE SKY', xL, r.y + 78);

  setSpacing(ctx, 2.2);
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slateMuted;
  ctx.fillText('LIVE ARRIVALS & ATMOSPHERE', xL, r.y + 108);
  setSpacing(ctx, 0);

  ctx.strokeStyle = PALETTE.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xL, r.y + 128);
  ctx.lineTo(xR, r.y + 128);
  ctx.stroke();

  // 3 Line Arrival Cards
  const cardGap = 16;
  const cardH = 178;
  let cy = r.y + 148;

  for (const line of LINES) {
    const rgb = lineRgb(line);
    const accent = rgbCss(rgb);
    const softAccent = rgbCss(rgb, 0.45);
    const net = METRO_NETWORK[line];
    const t0Idx = trackIndexOf(line, 0);
    const t1Idx = trackIndexOf(line, 1);
    const a0 = arrivalInfo(nextTrainFor(input.trains, t0Idx), input.etas[t0Idx] ?? null);
    const a1 = arrivalInfo(nextTrainFor(input.trains, t1Idx), input.etas[t1Idx] ?? null);
    const best = a0.urgency > a1.urgency ? a0 : (a1.urgency > a0.urgency ? a1 : (a0.label !== '--' ? a0 : a1));

    // Card background
    const cg = ctx.createLinearGradient(0, cy, 0, cy + cardH);
    cg.addColorStop(0, PALETTE.bgCardTop);
    cg.addColorStop(1, PALETTE.bgCardBottom);
    ctx.fillStyle = cg;
    roundRectPath(ctx, xL, cy, contentW, cardH, 3);
    ctx.fill();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Crisp left architectural accent bar
    ctx.fillStyle = accent;
    ctx.fillRect(xL, cy + 1, 3.5, cardH - 2);

    // Line roundel + label
    const rx = xL + 26;
    const ry = cy + 29;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(rx, ry, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lineLabelOf(line)[0]!, rx, ry + 0.5);

    ctx.textAlign = 'left';
    setSpacing(ctx, 2.2);
    ctx.font = `600 13px ${FONT_SANS}`;
    ctx.fillStyle = '#f0f4f8';
    ctx.fillText(lineLabelOf(line), xL + 47, ry);

    // Summary badge on right
    setSpacing(ctx, 1.5);
    ctx.textAlign = 'right';
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillStyle = best.active ? '#f4f7fa' : PALETTE.slate;
    ctx.fillText(best.label, xR - 16, ry);
    setSpacing(ctx, 0);

    // Divider under card header
    ctx.strokeStyle = '#18212d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xL + 16, cy + 52);
    ctx.lineTo(xR - 16, cy + 52);
    ctx.stroke();

    // Two track rows
    const rows: ReadonlyArray<{ dest: string; info: typeof a0; rowY: number; dir: 'right' | 'left' }> = [
      { dest: destinationOf(line, 0), info: a0, rowY: cy + 74, dir: 'right' },
      { dest: destinationOf(line, 1), info: a1, rowY: cy + 102, dir: 'left' },
    ];
    for (const row of rows) {
      ctx.textAlign = 'left';
      ctx.font = `500 11px ${FONT_MONO}`;
      ctx.fillStyle = PALETTE.slateMuted;
      ctx.fillText(row.dir === 'right' ? '\u2192' : '\u2190', xL + 16, row.rowY);

      ctx.fillStyle = '#d3dce6';
      fitFont(ctx, row.dest, 500, 14, contentW - 155, 11, FONT_SANS);
      ctx.fillText(row.dest, xL + 36, row.rowY);

      ctx.textAlign = 'right';
      ctx.font = `${row.info.active ? 600 : 500} 12px ${FONT_MONO}`;
      ctx.fillStyle = row.info.active ? '#f4f7fa' : (row.info.label === '--' ? PALETTE.slateMuted : '#b4c0cf');
      ctx.fillText(row.info.label, xR - 16, row.rowY);
    }

    // Minimalist 9-station track line with live moving train dot markers
    const sx0 = xL + 22;
    const sx1 = xR - 22;
    const my = cy + 141;
    const n = net.stations.length;

    ctx.strokeStyle = softAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx0, my);
    ctx.lineTo(sx1, my);
    ctx.stroke();

    for (let i = 0; i < n; i++) {
      const px = sx0 + ((sx1 - sx0) * i) / (n - 1);
      const isMid = i === net.interchangeIndex;
      ctx.fillStyle = '#0a0f16';
      ctx.beginPath();
      ctx.arc(px, my, isMid ? 4.8 : 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isMid ? '#f4f7fa' : '#738294';
      ctx.lineWidth = isMid ? 1.8 : 1.1;
      ctx.stroke();
    }

    // Live moving train dots on this line
    for (let i = 0; i < input.trains.length; i++) {
      const tr = input.trains[i]!;
      if (tr.line !== line || tr.phase === 'gone') continue;
      const frac = trainStripPos(tr);
      const dx = sx0 + (sx1 - sx0) * frac;
      const dy = my + (tr.track === 0 ? -8 : 8);
      ctx.fillStyle = tr.phase === 'stopped' ? '#f4f7fa' : rgbCss(rgb, 0.95);
      ctx.beginPath();
      ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f4f7fa';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Termini micro labels
    ctx.font = `500 9px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.slateMuted;
    ctx.textAlign = 'left';
    fitFont(ctx, net.stations[0]!.toUpperCase(), 500, 9, (contentW - 60) / 2, 8, FONT_SANS);
    ctx.fillText(net.stations[0]!.toUpperCase(), sx0, cy + 164);
    ctx.textAlign = 'right';
    fitFont(ctx, net.stations[n - 1]!.toUpperCase(), 500, 9, (contentW - 60) / 2, 8, FONT_SANS);
    ctx.fillText(net.stations[n - 1]!.toUpperCase(), sx1, cy + 164);

    cy += cardH + cardGap;
  }

  // Lower Panel: BURIED SKY Atmosphere Module
  const atmTop = r.y + 734;
  const atmH = 176;
  const ag = ctx.createLinearGradient(0, atmTop, 0, atmTop + atmH);
  ag.addColorStop(0, '#0c131c');
  ag.addColorStop(1, '#080c12');
  ctx.fillStyle = ag;
  roundRectPath(ctx, xL, atmTop, contentW, atmH, 3);
  ctx.fill();
  ctx.strokeStyle = '#202c3b';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Subtle sky-blue top rule
  ctx.fillStyle = 'rgba(108, 168, 217, 0.55)';
  ctx.fillRect(xL + 1, atmTop, contentW - 2, 1.5);

  setSpacing(ctx, 2.5);
  ctx.textAlign = 'left';
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.skyLine;
  ctx.fillText(`BURIED SKY \u00b7 ${MINUS}32 m`, xL + 18, atmTop + 28);
  setSpacing(ctx, 0);

  drawAtmosphereGlyph(ctx, xR - 36, atmTop + 58, input.dayNightMode);

  setSpacing(ctx, 1.6);
  ctx.font = `300 24px ${FONT_SANS}`;
  ctx.fillStyle = '#f4f7fa';
  ctx.fillText(modeLabel(input.dayNightMode), xL + 18, atmTop + 62);
  setSpacing(ctx, 0);

  // Cloud cover bar
  const occ = clamp01(input.sunOcclusion);
  const pct = Math.round(occ * 100);
  const barX = xL + 18;
  const barW = contentW - 36;
  const barY = atmTop + 126;

  setSpacing(ctx, 2);
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slateMuted;
  ctx.fillText('CLOUD COVER', barX, atmTop + 106);

  ctx.textAlign = 'right';
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillStyle = '#c8d4e2';
  ctx.fillText(`${cloudLabel(occ)}  ${pct}%`, barX + barW, atmTop + 106);
  setSpacing(ctx, 0);

  // Bar track
  ctx.fillStyle = '#141d28';
  roundRectPath(ctx, barX, barY, barW, 8, 2);
  ctx.fill();

  const fillW = Math.max(pct > 0 ? 4 : 0, Math.round(barW * occ));
  if (fillW > 0) {
    ctx.fillStyle = input.dayNightMode === 'golden' ? '#c8a36d' : (input.dayNightMode === 'night' ? '#6c8eb5' : '#8cb8de');
    roundRectPath(ctx, barX, barY, fillW, 8, 2);
    ctx.fill();
  }

  // Subtle quartile ticks
  ctx.strokeStyle = '#253244';
  ctx.lineWidth = 1;
  for (let q = 1; q <= 3; q++) {
    const qx = Math.round(barX + (barW * q) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(qx, barY + 11);
    ctx.lineTo(qx, barY + 16);
    ctx.stroke();
  }

  ctx.font = `500 9px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.slateMuted;
  ctx.textAlign = 'left';
  ctx.fillText('0%', barX, barY + 26);
  ctx.textAlign = 'right';
  ctx.fillText('100%', barX + barW, barY + 26);

  // Compact footer
  const footY = r.y + 936;
  ctx.strokeStyle = PALETTE.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xL, footY);
  ctx.lineTo(xR, footY);
  ctx.stroke();

  setSpacing(ctx, 2.2);
  ctx.textAlign = 'left';
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slate;
  ctx.fillText(`THE CROSSING \u00b7 ${MINUS}70 m`, xL, footY + 32);

  // Subtle live pulse dot (quiet breathing opacity, no harsh blink)
  const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(input.realClock * 2.1));
  ctx.fillStyle = `rgba(142, 200, 232, ${pulse.toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(xR - 58, footY + 32, 3.2, 0, Math.PI * 2);
  ctx.fill();

  setSpacing(ctx, 1.4);
  ctx.textAlign = 'right';
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillStyle = '#c2cedb';
  ctx.fillText(localTime, xR, footY + 32);
  setSpacing(ctx, 0);

  ctx.restore();
}

// ---- topStrip & bottomStrip (128 x 384) ---------------------------------------------------------------------------

function drawPedestalStrip(
  ctx: CanvasRenderingContext2D,
  r: AtlasRect,
  input: DiscDisplayInput,
  end: 'top' | 'bottom',
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();

  // topStrip = warm champagne/ivory (1910 Grand Hall); bottomStrip = pure crisp cool white (2035 Crossing, zero warm tint!)
  const isTop = end === 'top';
  const primary = isTop ? '#f0d79c' : '#ffffff';
  const secondary = isTop ? '#cbb17b' : '#b2c2d4';
  const frameCss = isTop ? PALETTE.warmFrame : PALETTE.coolFrame;
  const railCss = isTop ? '#4d4330' : '#39495c';
  const glowCss = isTop ? 'rgba(240, 215, 156, 0.36)' : 'rgba(255, 255, 255, 0.34)';

  fillObsidian(ctx, r, frameCss, isTop ? '#0c0b0e' : '#080c12', isTop ? '#070709' : '#05080d');

  const cx = r.x + r.w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Top label
  setSpacing(ctx, 2);
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillStyle = secondary;
  ctx.fillText(isTop ? 'HALL \u00b7 0 m' : `DEEP \u00b7 ${MINUS}70 m`, cx, r.y + 24);
  setSpacing(ctx, 0);

  ctx.strokeStyle = isTop ? '#2e271c' : '#243140';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(r.x + 16, r.y + 42);
  ctx.lineTo(r.x + r.w - 16, r.y + 42);
  ctx.stroke();

  // Hero indicator zone (y + 52 .. y + 134): countdown digit, HOLD, chevron, or dock state
  const isCountdown = input.state === 'countdown' && (input.countdownEnd === end || input.countdownEnd === null);
  const heroCy = r.y + 92;
  if (isCountdown) {
    const digit = String(Math.max(1, Math.ceil(input.countdown)));
    ctx.fillStyle = primary;
    ctx.font = `400 62px ${FONT_MONO}`;
    ctx.fillText(digit, cx, heroCy - 4);
    setSpacing(ctx, 1.8);
    ctx.font = `600 10px ${FONT_SANS}`;
    ctx.fillStyle = secondary;
    ctx.fillText('DEPART', cx, heroCy + 34);
    setSpacing(ctx, 0);
  } else if (input.state === 'paused') {
    setSpacing(ctx, 2.2);
    ctx.fillStyle = primary;
    ctx.font = `600 25px ${FONT_SANS}`;
    ctx.fillText('HOLD', cx, heroCy - 4);
    setSpacing(ctx, 1.4);
    ctx.font = `600 10px ${FONT_SANS}`;
    ctx.fillStyle = secondary;
    ctx.fillText('MID-SHAFT', cx, heroCy + 22);
    setSpacing(ctx, 0);
  } else if (Math.abs(input.velocity) > 0.04) {
    const dir = input.velocity < 0 ? 'down' : 'up';
    drawChevron(ctx, cx, heroCy - 8, 17, dir, primary, 3.2);
    setSpacing(ctx, 1.6);
    ctx.font = `600 10px ${FONT_SANS}`;
    ctx.fillStyle = secondary;
    ctx.fillText(dir === 'down' ? 'DOWN' : 'UP', cx, heroCy + 26);
    setSpacing(ctx, 0);
  } else if (input.state === 'closing' || input.state === 'unlocking' || input.state === 'locking' || input.state === 'opening') {
    setSpacing(ctx, 1.6);
    ctx.font = `600 12px ${FONT_SANS}`;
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
    ctx.fillStyle = here ? primary : secondary;
    ctx.beginPath();
    ctx.arc(cx, heroCy - 10, here ? 7.5 : 5, 0, Math.PI * 2);
    ctx.fill();
    setSpacing(ctx, 1.8);
    ctx.font = `600 12px ${FONT_SANS}`;
    ctx.fillStyle = here ? primary : secondary;
    ctx.fillText(here ? 'READY' : 'CALL', cx, heroCy + 18);
    setSpacing(ctx, 0);
  }

  // Vertical shaft track bar (0 .. -70)
  const barTop = r.y + 150;
  const barBot = r.y + 322;
  const barH = barBot - barTop;
  const trackW = 14;
  const yToPx = (y: number): number => barTop + clamp01((DISC.topY - y) / (DISC.topY - DISC.bottomY)) * barH;

  ctx.strokeStyle = railCss;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(cx - trackW / 2 + 0.5, barTop);
  ctx.lineTo(cx - trackW / 2 + 0.5, barBot);
  ctx.moveTo(cx + trackW / 2 - 0.5, barTop);
  ctx.lineTo(cx + trackW / 2 - 0.5, barBot);
  ctx.stroke();

  // Buried Sky -32 m tick
  const skyPx = Math.round(yToPx(SKY_Y)) + 0.5;
  ctx.strokeStyle = isTop ? 'rgba(155, 195, 228, 0.58)' : 'rgba(122, 184, 232, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 24, skyPx);
  ctx.lineTo(cx + 24, skyPx);
  ctx.stroke();

  // Endpoint cap ticks
  ctx.strokeStyle = secondary;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 18, barTop + 0.5);
  ctx.lineTo(cx + 18, barTop + 0.5);
  ctx.moveTo(cx - 18, barBot - 0.5);
  ctx.lineTo(cx + 18, barBot - 0.5);
  ctx.stroke();

  // Glowing car marker
  const carPx = yToPx(input.discY);
  ctx.fillStyle = glowCss;
  roundRectPath(ctx, cx - trackW / 2 - 12, carPx - 11, trackW + 24, 22, 4);
  ctx.fill();

  ctx.fillStyle = primary;
  roundRectPath(ctx, cx - trackW / 2 - 6, carPx - 7, trackW + 12, 14, 3);
  ctx.fill();

  // Compact bottom depth readout
  ctx.font = `600 17px ${FONT_MONO}`;
  ctx.fillStyle = primary;
  ctx.fillText(formatDepth(input.discY, 0), cx, r.y + 356);

  ctx.restore();
}

// ---- helmDial (256 x 128 logical 2:1 landscape, rotated 90 deg CW into 128 x 256 atlas slot) --------------------

function drawHelmDial(ctx: CanvasRenderingContext2D, r: AtlasRect, input: DiscDisplayInput): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();

  // Map logical 256x128 (left=0, right=256, top=0, bottom=128) rotated 90 deg CW into atlas rect r (128x256).
  // applyRegionUVs('helmDial') performs the matching inverse UV rotation so oculus:helm_dial (0.144x0.072 m) is crisp 2:1.
  ctx.translate(r.x + r.w, r.y);
  ctx.rotate(Math.PI / 2);
  const lr: AtlasRect = { x: 0, y: 0, w: r.h, h: r.w };

  const tintT = smooth01((-30 - input.discY) / 4);
  const accent = lerpRgbCss(PALETTE.warmRgb, PALETTE.coolRgb, tintT);
  const frameCss = input.discY <= SKY_Y ? PALETTE.coolFrame : PALETTE.warmFrame;

  fillObsidian(ctx, lr, frameCss, '#080c12', '#04060a');

  ctx.textBaseline = 'middle';

  // Left column: depth eyebrow + razor-sharp numeric readout
  const xL = 18;
  setSpacing(ctx, 2.2);
  ctx.textAlign = 'left';
  ctx.font = `600 9px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slate;
  ctx.fillText('DEPTH', xL, 26);
  setSpacing(ctx, 0);

  const dText = formatDepth(input.discY, 0);
  ctx.fillStyle = accent;
  fitFont(ctx, dText, 300, 42, 128, 24, FONT_MONO);
  ctx.fillText(dText, xL - 1, 68);

  const spd = Math.abs(input.velocity);
  const arrow = input.velocity < -0.04 ? '\u2193 ' : input.velocity > 0.04 ? '\u2191 ' : '';
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillStyle = spd > 0.04 ? accent : PALETTE.slateMuted;
  ctx.fillText(`${arrow}${spd.toFixed(1)} m/s`, xL, 104);

  // Subtle vertical divider
  ctx.strokeStyle = PALETTE.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(148.5, 18);
  ctx.lineTo(148.5, lr.h - 18);
  ctx.stroke();

  // Right column: state pill + clamp status
  const rx = 160;
  const rw = lr.w - rx - 14;
  const rcx = rx + rw / 2;

  const pill = helmPillLabel(input);
  const active = input.state === 'moving' || input.state === 'paused' || input.state === 'countdown';
  const ph = 28;
  const py = 24;
  ctx.fillStyle = active ? 'rgba(244, 247, 250, 0.12)' : '#101620';
  roundRectPath(ctx, rx, py, rw, ph, 14);
  ctx.fill();
  ctx.strokeStyle = active ? accent : '#2b3646';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'center';
  setSpacing(ctx, 1.4);
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = active ? accent : '#c6d1de';
  fitFont(ctx, pill, 600, 10, rw - 10, 8, FONT_SANS);
  ctx.fillText(pill, rcx, py + ph / 2 + 0.5);
  setSpacing(ctx, 0);

  // Hairline rule
  ctx.strokeStyle = PALETTE.hairline;
  ctx.beginPath();
  ctx.moveTo(rx + 4, 68.5);
  ctx.lineTo(rx + rw - 4, 68.5);
  ctx.stroke();

  // Clamps status
  setSpacing(ctx, 1.8);
  ctx.font = `600 9px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.slateMuted;
  ctx.fillText('CLAMPS', rcx, 84);

  const locked = input.hallClamps >= 0.99;
  const cLabel = locked ? 'LOCKED' : 'FREE';
  ctx.fillStyle = locked ? accent : '#5a6b7f';
  ctx.beginPath();
  ctx.arc(rcx - 28, 104, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.fillStyle = locked ? '#e8eef5' : '#8d9cae';
  ctx.fillText(cLabel, rcx - 19, 104);
  setSpacing(ctx, 0);

  ctx.restore();
}

// ---- Public factory -----------------------------------------------------------------------------------------------

export function createDiscDisplays(renderer: THREE.WebGLRenderer): DiscDisplays {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = PALETTE.bgBottom;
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
    emissiveIntensity: 0.92,
    roughness: 0.16,
    metalness: 0.08,
    envMapIntensity: 0.7,
  });
  excludeDirectionalLight(material);

  const uvRegion = (region: DiscDisplayRegion): DiscUVRegion => {
    const r = REGIONS[region];
    // Canvas y = 0 is TOP (v = 1); canvas y = ATLAS_H is BOTTOM (v = 0).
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
      // glTF 2.0 UVs have v=0 at top, v=1 at bottom, while CanvasTexture keeps flipY=true (v=1 top, v=0 bottom).
      const v = 1 - clamp01(uv.getY(i));
      if (region === 'helmDial') {
        // Inverse of 90 deg CW canvas draw: quad (0,1) TL -> (u1,v1), (1,1) TR -> (u1,v0), (0,0) BL -> (u0,v1), (1,0) BR -> (u0,v0).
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
    const cdSec = input.state === 'countdown' ? Math.max(0, Math.ceil(input.countdown)) : 0;
    const urgent =
      force ||
      lastDrawAt < -1e8 ||
      input.realClock < lastDrawAt ||
      input.state !== lastState ||
      cdSec !== lastCdSec ||
      input.shelterEngaged !== lastShelter;

    if (!urgent && input.realClock - lastDrawAt < UPDATE_PERIOD_SEC) return;

    lastDrawAt = input.realClock;
    lastState = input.state;
    lastCdSec = cdSec;
    lastShelter = input.shelterEngaged;

    const now = input.now ?? new Date();
    const localTime = formatHHMM(now);
    const yQ = Math.round(input.discY * 10); // 0.1 m resolution
    const yInt = Math.round(input.discY);
    const vQ = Math.round(input.velocity * 10); // 0.1 m/s resolution
    const clQ = input.hallClamps >= 0.99 ? 2 : input.hallClamps <= 0.01 ? 0 : 1;
    const pulseQ = Math.round((0.5 + 0.5 * Math.sin(input.realClock * 2.1)) * 8);
    const occQ = Math.round(clamp01(input.sunOcclusion) * 100);

    const trainSigParts: string[] = [];
    for (let i = 0; i < input.trains.length; i++) {
      const tr = input.trains[i]!;
      if (tr.phase === 'gone') continue;
      trainSigParts.push(`${tr.id}:${tr.phase}:${Math.round(trainStripPos(tr) * 200)}:${Math.round(tr.eta)}`);
    }
    const etaSig = input.etas.map((e) => (e === null || e === undefined ? '-' : e <= 20 ? 'A' : Math.ceil(e / 60))).join(',');

    const nextSigs: Record<DiscDisplayRegion, string> = input.shelterEngaged
      ? {
          screen0: 'SHELTER',
          screen1: 'SHELTER',
          topStrip: 'SHELTER',
          bottomStrip: 'SHELTER',
          helmDial: 'SHELTER',
        }
      : {
          screen0: `0|${yQ}|${vQ}|${input.state}|${input.target}|${cdSec}|${input.queuedCall ?? '-'}|${clQ}|${input.discY <= SKY_Y ? localTime : 'H'}`,
          screen1: `1|${input.dayNightMode}|${occQ}|${localTime}|${pulseQ}|${etaSig}|${trainSigParts.join(',')}`,
          topStrip: `T|${yInt}|${vQ > 0 ? 1 : vQ < 0 ? -1 : 0}|${input.state}|${cdSec}|${input.countdownEnd ?? '-'}`,
          bottomStrip: `B|${yInt}|${vQ > 0 ? 1 : vQ < 0 ? -1 : 0}|${input.state}|${cdSec}|${input.countdownEnd ?? '-'}`,
          helmDial: `H|${yInt}|${vQ}|${input.state}|${cdSec}|${clQ}`,
        };

    let dirty = false;
    for (const region of ALL_REGIONS) {
      if (!force && sigs[region] === nextSigs[region]) continue;
      sigs[region] = nextSigs[region];
      const rect = REGIONS[region];
      if (input.shelterEngaged) {
        drawShelterRegion(ctx, rect, region);
      } else if (region === 'screen0') {
        drawScreen0(ctx, rect, input, localTime);
      } else if (region === 'screen1') {
        drawScreen1(ctx, rect, input, localTime);
      } else if (region === 'topStrip') {
        drawPedestalStrip(ctx, rect, input, 'top');
      } else if (region === 'bottomStrip') {
        drawPedestalStrip(ctx, rect, input, 'bottom');
      } else {
        drawHelmDial(ctx, rect, input);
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
