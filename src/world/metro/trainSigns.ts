import * as THREE from 'three';
import { METRO_NETWORK } from '../../metro/network';
import { SIGN_ATLAS, SIGN_RECTS } from '../../metro/trainInterior';
import type { LineId } from '../../metro/tracks';

/** Printed matter inside the metro trains (route strips, framed route maps, hanging signs, notices), all three lines in one atlas. */
type G2 = CanvasRenderingContext2D;
interface Look { ground: string; ink: string; soft: string; line: string; font: string; notice: string }
const LOOK: Record<LineId, Look> = {
  meridian: { ground: '#efece4', ink: '#1a2230', soft: '#7d8490', line: '#1d4fae', font: '"Avenir Next", "Helvetica Neue", Helvetica, Arial, sans-serif', notice: 'Please stand clear of the doors' },
  vesper: { ground: '#efe3c6', ink: '#20301f', soft: '#75795c', line: '#1f7a4a', font: '"Gill Sans", "Gill Sans MT", "Avenir Next", Arial, sans-serif', notice: 'Mind the doors, please' },
  halcyon: { ground: '#160b0a', ink: '#e4bd84', soft: '#a07a4c', line: '#b3202a', font: '"Futura", "Avenir Next", "Helvetica Neue", Arial, sans-serif', notice: 'Stand clear of the doors' },
};
const text = (g: G2, s: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = 'left', spacing = 0): void => { g.font = font; g.fillStyle = fill; g.textAlign = align; g.letterSpacing = `${spacing}px`; g.fillText(s, x, y); };
const dot = (g: G2, x: number, y: number, r: number, fill: string, ring: string, w: number): void => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = w; g.strokeStyle = ring; g.stroke(); };

function strip(g: G2, line: LineId, w: number, h: number): void {
  const L = LOOK[line], N = METRO_NETWORK[line], x0 = 372, x1 = w - 120, y = h * 0.68;
  g.fillStyle = L.line; g.fillRect(0, 0, 236, h);
  text(g, N.label, 118, h * 0.6, `600 40px ${L.font}`, '#f4efe4', 'center', 3);
  g.strokeStyle = L.line; g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
  N.stations.forEach((s, i) => {
    const x = x0 + ((x1 - x0) * i) / (N.stations.length - 1), hub = i === N.interchangeIndex;
    dot(g, x, y, hub ? 17 : 10, L.ground, hub ? L.ink : L.line, hub ? 7 : 6);
    text(g, s, x, h * 0.34, `${hub ? 700 : 500} ${hub ? 31 : 28}px ${L.font}`, L.ink, 'center');
  });
}
function map(g: G2, line: LineId, w: number, h: number): void {
  const L = LOOK[line], N = METRO_NETWORK[line], y0 = 122, y1 = h - 58, x = 62;
  g.fillStyle = L.line; g.fillRect(0, 0, w, 62);
  text(g, `${N.label} LINE`, 24, 43, `600 32px ${L.font}`, '#f4efe4', 'left', 3);
  g.strokeStyle = L.line; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke();
  N.stations.forEach((s, i) => {
    const y = y0 + ((y1 - y0) * i) / (N.stations.length - 1), hub = i === N.interchangeIndex;
    if (hub) { // the other two lines cross here
      const others = (Object.keys(LOOK) as LineId[]).filter((o) => o !== line);
      others.forEach((o, k) => { g.strokeStyle = LOOK[o].line; g.lineWidth = 8; g.beginPath(); g.moveTo(x - 38, y + (k ? 9 : -9)); g.lineTo(x + 38, y + (k ? 9 : -9)); g.stroke(); });
      text(g, others.map((o) => METRO_NETWORK[o].label).join('  ·  '), 116, y + 30, `500 15px ${L.font}`, L.soft, 'left', 1);
    }
    dot(g, x, y, hub ? 15 : 9, L.ground, hub ? L.ink : L.line, hub ? 6 : 5);
    text(g, s, 116, y + 9, `${hub ? 700 : 500} ${hub ? 28 : 25}px ${L.font}`, L.ink);
  });
}
function blade(g: G2, line: LineId, w: number, h: number): void {
  const L = LOOK[line], N = METRO_NETWORK[line];
  dot(g, 52, h / 2, 26, L.line, L.ink, 4);
  text(g, N.stations[N.interchangeIndex]!, 104, h * 0.63, `600 42px ${L.font}`, L.ink);
  text(g, 'change here for all lines', w - 26, h * 0.6, `400 24px ${L.font}`, L.soft, 'right');
}

let atlas: THREE.CanvasTexture | null = null;
/** The atlas, drawn once and shared by every train. Null where there is no canvas (tests). */
export function trainSigns(): THREE.Texture | null {
  if (atlas || typeof document === 'undefined') return atlas;
  const c = document.createElement('canvas');
  c.width = SIGN_ATLAS.w; c.height = SIGN_ATLAS.h;
  const g = c.getContext('2d')!;
  const put = (r: readonly [number, number, number, number], ground: string, draw: (w: number, h: number) => void): void => { g.save(); g.beginPath(); g.rect(...r); g.clip(); g.translate(r[0], r[1]); g.fillStyle = ground; g.fillRect(0, 0, r[2], r[3]); draw(r[2], r[3]); g.restore(); };
  for (const line of Object.keys(LOOK) as LineId[]) {
    const L = LOOK[line];
    put(SIGN_RECTS.strip[line], L.ground, (w, h) => strip(g, line, w, h));
    put(SIGN_RECTS.map[line], L.ground, (w, h) => map(g, line, w, h));
    put(SIGN_RECTS.blade[line], L.ground, (w, h) => blade(g, line, w, h));
    put(SIGN_RECTS.notice[line], L.ground, (w, h) => text(g, L.notice, w / 2, h * 0.64, `500 29px ${L.font}`, L.ink, 'center', 0.5));
  }
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; atlas.name = 'metroTrainSigns';
  return atlas;
}
