import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext, FrameInfo } from '../../core/types';
import { hallKit } from '../../materials/hallKit';
import { NO_HALL_CAPTURE, tagHallEnv } from '../../lighting/hallEnv';
import { makeLeatherTexture } from '../hotel/textures';
import {
  ObjectCuller,
  RangeCuller,
  ShedInstanceCuller,
  computeSubtreeBox,
  hallVisible,
  subtreeCastsShadow,
  type CulledInstancedEntry,
  type PackedSpan,
} from '../shed/portalCull';
import { GRAND_PLACEMENTS, type GrandAssetId, type GrandPlacement } from './layoutData';
import { buildGrandMurals } from './murals';
import { applyPalmDraftSway, buildCafeSteam } from './motion';

/**
 * Restored Grandeur Grand Hall dressing: loads the three Blender GLB packs (`furniture.glb`,
 * `botany.glb`, `vignettes.glb`), binds every mesh's `userData.mat` to shared `hallKit` +
 * hall-env-tagged PBR materials and bespoke CanvasTextures (`hallMapPanel`, `hallPaperNews`),
 * renders repeated props via GPU `InstancedMesh`, and wires murals, palm draft sway, and café steam.
 */

const FILES = [
  'hall/furniture.glb',
  'hall/botany.glb',
  'hall/vignettes.glb',
  'hall/lounge_threshold.glb',
  'hall/lounge_foyer.glb',
] as const;

/** Exact glTF-local espresso cup top positions on `hall:cafe_terrace` (reported by @vignettes). */
const CAFE_CUP_LOCALS: ReadonlyArray<readonly [number, number, number]> = [
  [-1.64, 0.808, 0.20],
  [1.65, 0.808, 0.20],
];

/** Steam anchor above the espresso machine inside Coffee & Pastries (east bay x=30, z=38). */
const SHOP_ESPRESSO_STEAM: ReadonlyArray<readonly [number, number, number]> = [
  [28.55, 1.38, 37.35],
];

const SERIF = '"Didot", "Bodoni 72", "Bodoni MT", "Georgia", "Times New Roman", serif';

export interface GrandHallDressing {
  object: THREE.Group;
  update(f: FrameInfo): void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  return [c, g];
}

function finishTexture(c: HTMLCanvasElement, renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  // glTF exports UVs with v=0 at top, v=1 at bottom, so keep flipY = false for upright textures.
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** Gilded Beaux-Arts Grand Meridian Terminal route & hall directory map on dark Prussian-verde ground. */
function makeMapPanelTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 1024;
  const H = 1600;
  const [c, g] = makeCanvas(W, H);

  // Rich navy-verdigris background gradient
  const bg = g.createRadialGradient(W / 2, H * 0.48, 80, W / 2, H * 0.5, H * 0.65);
  bg.addColorStop(0, '#173836');
  bg.addColorStop(0.55, '#0f2326');
  bg.addColorStop(1, '#091419');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Fine cartographic meridian grid
  g.strokeStyle = 'rgba(218, 179, 98, 0.12)';
  g.lineWidth = 1.5;
  for (let x = 96; x < W - 64; x += 64) {
    g.beginPath();
    g.moveTo(x, 220);
    g.lineTo(x, H - 240);
    g.stroke();
  }
  for (let y = 260; y < H - 220; y += 64) {
    g.beginPath();
    g.moveTo(64, y);
    g.lineTo(W - 64, y);
    g.stroke();
  }

  // Stepped Art Deco double gilt border
  g.strokeStyle = '#d9b362';
  g.lineWidth = 6;
  g.strokeRect(28, 28, W - 56, H - 56);
  g.lineWidth = 2;
  g.strokeRect(44, 44, W - 88, H - 88);
  for (const [cx, cy] of [[44, 44], [W - 44, 44], [44, H - 44], [W - 44, H - 44]] as const) {
    g.fillStyle = '#e8c97a';
    g.beginPath();
    g.arc(cx, cy, 10, 0, Math.PI * 2);
    g.fill();
  }

  // Title block
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#e8c97a';
  g.font = `600 54px ${SERIF}`;
  g.fillText('GRAND MERIDIAN', W / 2, 108);
  g.fillStyle = '#c29b4d';
  g.font = `500 28px ${SERIF}`;
  g.fillText('MAIN CONCOURSE  ·  ROUTES & SERVICES', W / 2, 162);
  g.fillStyle = '#d9b362';
  g.fillRect(140, 198, W - 280, 3);
  g.fillRect(220, 208, W - 440, 1.5);

  // Subtle radiating meridian sunburst behind the center
  const ox = W / 2;
  const oy = 735;
  g.save();
  g.strokeStyle = 'rgba(232, 201, 122, 0.14)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.beginPath();
    g.moveTo(ox + Math.cos(a) * 110, oy + Math.sin(a) * 110);
    g.lineTo(ox + Math.cos(a) * 440, oy + Math.sin(a) * 440);
    g.stroke();
  }
  for (const r of [165, 290, 415]) {
    g.beginPath();
    g.arc(ox, oy, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();

  // Simplified Grand Hall Beaux-Arts floor plan frame
  g.strokeStyle = 'rgba(234, 218, 192, 0.42)';
  g.lineWidth = 3;
  g.strokeRect(180, 280, W - 360, 880);
  // Central nave dashes
  g.setLineDash([12, 10]);
  g.strokeStyle = 'rgba(217, 179, 98, 0.35)';
  g.strokeRect(320, 340, W - 640, 760);
  g.setLineDash([]);

  // Poetic gilded route lines radiating from Meridian Hub
  const routes: Array<{ pts: Array<[number, number]>; label: string; sub: string; lx: number; ly: number; align: CanvasTextAlign; color: string }> = [
    { pts: [[ox, oy], [ox, 450], [ox, 330]], label: 'THE FLAGSHIP', sub: 'PLATFORMS FW · FE', lx: ox, ly: 298, align: 'center', color: '#f3d284' },
    { pts: [[ox, oy], [310, 610], [185, 480]], label: 'HOLLOW BAY', sub: 'PLATFORM 1', lx: 185, ly: 446, align: 'left', color: '#d8b468' },
    { pts: [[ox, oy], [710, 610], [835, 470]], label: 'HALCYON', sub: 'PLATFORM 4', lx: 835, ly: 436, align: 'right', color: '#8cc9bc' },
    { pts: [[ox, oy], [285, 815], [160, 920]], label: 'VESPER FALLS', sub: 'PLATFORM 2', lx: 160, ly: 956, align: 'left', color: '#a2c1cf' },
    { pts: [[ox, oy], [735, 815], [860, 920]], label: 'ASHGROVE', sub: 'PLATFORM 3', lx: 860, ly: 956, align: 'right', color: '#d9a46c' },
    { pts: [[ox, oy], [360, 995], [295, 1110]], label: 'LANTERN SOUND', sub: 'EVENING EXPRESS', lx: 295, ly: 1142, align: 'center', color: '#e2bd78' },
    { pts: [[ox, oy], [665, 995], [730, 1110]], label: 'ELSEWHERE', sub: 'SLEEPER LINE', lx: 730, ly: 1142, align: 'center', color: '#d5a87a' },
  ];

  for (const r of routes) {
    g.strokeStyle = r.color;
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    r.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.stroke();

    const end = r.pts[r.pts.length - 1]!;
    g.fillStyle = '#0f2326';
    g.beginPath();
    g.arc(end[0], end[1], 14, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#f3d284';
    g.lineWidth = 4;
    g.stroke();

    g.textAlign = r.align;
    g.fillStyle = '#f6e7c6';
    g.font = `600 26px ${SERIF}`;
    g.fillText(r.label, r.lx, r.ly);
    g.fillStyle = '#c8a962';
    g.font = `500 18px ${SERIF}`;
    g.fillText(r.sub, r.lx, r.ly + 24);
  }

  // Central Meridian Hub compass rose / Oculus medallion
  g.fillStyle = '#0d1f22';
  g.beginPath();
  g.arc(ox, oy, 76, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#f0cc79';
  g.lineWidth = 6;
  g.stroke();
  g.lineWidth = 2;
  g.beginPath();
  g.arc(ox, oy, 60, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const len = i % 2 === 0 ? 52 : 34;
    g.fillStyle = i % 2 === 0 ? '#f0cc79' : '#b88d42';
    g.beginPath();
    g.moveTo(ox + Math.cos(a) * len, oy + Math.sin(a) * len);
    g.lineTo(ox + Math.cos(a + 0.25) * 14, oy + Math.sin(a + 0.25) * 14);
    g.lineTo(ox + Math.cos(a - 0.25) * 14, oy + Math.sin(a - 0.25) * 14);
    g.closePath();
    g.fill();
  }
  g.fillStyle = '#0d1f22';
  g.beginPath();
  g.arc(ox, oy, 11, 0, Math.PI * 2);
  g.fill();

  // Directory legend box at the bottom
  const ly0 = 1235;
  g.fillStyle = 'rgba(10, 22, 24, 0.72)';
  g.fillRect(108, ly0, W - 216, 265);
  g.strokeStyle = '#d9b362';
  g.lineWidth = 2.5;
  g.strokeRect(108, ly0, W - 216, 265);

  const items: Array<[string, string]> = [
    ['BOOKING OFFICE', 'SOUTH-WEST ARCADE'],
    ['CONCIERGE DESK', 'SOUTH-EAST ARCADE'],
    ['FIRST CLASS LOUNGE', 'SOUTH BALCONY'],
    ['NEWSAGENT & FLORIST', 'WEST COLONNADE'],
    ['CAFÉ & CONVENIENCES', 'EAST COLONNADE'],
    ['MERIDIAN DEEP METRO', 'NORTH OCULUS'],
  ];
  items.forEach(([left, right], i) => {
    const rowY = ly0 + 36 + i * 38;
    g.textAlign = 'left';
    g.fillStyle = '#f3e1b8';
    g.font = `600 22px ${SERIF}`;
    g.fillText(left, 146, rowY);
    g.textAlign = 'right';
    g.fillStyle = '#c8a55c';
    g.font = `500 20px ${SERIF}`;
    g.fillText(right, W - 146, rowY);
  });

  // Cardinal footer
  g.textAlign = 'center';
  g.fillStyle = '#b9934a';
  g.font = `600 22px ${SERIF}`;
  g.fillText('N   ·   EST. 1910   ·   MERIDIAN TERMINAL', W / 2, H - 68);

  return finishTexture(c, renderer);
}

/** Period 1910s broadsheet front page for `hallPaperNews`. */
function makePaperNewsTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 1024;
  const H = 768;
  const [c, g] = makeCanvas(W, H);

  // Warm aged newsprint ground
  g.fillStyle = '#e5dbc2';
  g.fillRect(0, 0, W, H);
  // Subtle fold shadow across the center
  const fold = g.createLinearGradient(0, H * 0.47, 0, H * 0.53);
  fold.addColorStop(0, 'rgba(60,44,24,0)');
  fold.addColorStop(0.5, 'rgba(60,44,24,0.14)');
  fold.addColorStop(1, 'rgba(60,44,24,0)');
  g.fillStyle = fold;
  g.fillRect(0, 0, W, H);

  // Masthead rules
  g.fillStyle = '#1b1610';
  g.fillRect(36, 28, W - 72, 5);
  g.fillRect(36, 37, W - 72, 1.5);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 68px ${SERIF}`;
  g.fillText('THE MERIDIAN CHRONICLE', W / 2, 84);
  g.fillRect(36, 126, W - 72, 2);
  g.font = `600 18px ${SERIF}`;
  g.fillStyle = '#3a3022';
  g.fillText('MORNING EDITION   ·   OCTOBER 1910   ·   GRAND MERIDIAN TERMINAL   ·   ONE PENNY', W / 2, 148);
  g.fillStyle = '#1b1610';
  g.fillRect(36, 166, W - 72, 3);

  // Lead headline
  g.textAlign = 'left';
  g.font = `700 42px ${SERIF}`;
  g.fillText('FLAGSHIP PREPARES FOR', 48, 212);
  g.fillText('GOLDEN HOUR DEPARTURE', 48, 258);
  g.fillStyle = '#4a3d2b';
  g.font = `italic 22px ${SERIF}`;
  g.fillText('Grand Hall restored in honeyed limestone, gilt bronze, and sunlit marble', 48, 294);
  g.fillStyle = '#1b1610';
  g.fillRect(48, 314, 580, 2);

  // Vintage engraving box (right side)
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
  // Viaduct arches & locomotive silhouette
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
  g.fillText('The Flagship crossing the west viaduct', ex + ew / 2, ey + eh + 20);

  // Multi-column crisp typeset body lines
  let seed = 1910;
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const cols: Array<[number, number, number]> = [
    [48, 336, 182],
    [248, 336, 182],
    [448, 336, 182],
    [656, 464, 320],
  ];
  g.textAlign = 'left';
  for (const [cx, cy0, cw] of cols) {
    let y = cy0;
    while (y < H - 48) {
      const gap = rnd() < 0.08;
      if (gap) { y += 10; continue; }
      const lw = cw * (0.72 + rnd() * 0.27);
      g.fillStyle = `rgba(32, 26, 18, ${0.52 + rnd() * 0.25})`;
      g.fillRect(cx, y, lw, 5.5);
      y += 13;
    }
  }
  // Vertical column rules
  g.fillStyle = 'rgba(27, 22, 16, 0.35)';
  g.fillRect(238, 332, 1.5, H - 376);
  g.fillRect(438, 332, 1.5, H - 376);
  g.fillRect(640, 186, 1.5, H - 230);

  // Decorative border frame
  g.strokeStyle = 'rgba(27, 22, 16, 0.45)';
  g.lineWidth = 2;
  g.strokeRect(20, 20, W - 40, H - 40);

  return finishTexture(c, renderer);
}

/** Warm backlit alabaster-glass Beaux-Arts transom sign for the First-Class Lounge doorway. */
function makeLoungeSignTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 1536;
  const H = 256;
  const [c, g] = makeCanvas(W, H);

  // Soft warm alabaster backlit glass harmonizing with honey limestone & brass lanterns (matte so no hotspot obscures lettering)
  const bg = g.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.56);
  bg.addColorStop(0, '#f3e5c6');
  bg.addColorStop(0.55, '#e8d5ae');
  bg.addColorStop(1, '#d3ba88');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Refined double antique-bronze/gold hairline border
  g.strokeStyle = '#6f4f1c';
  g.lineWidth = 4;
  g.strokeRect(18, 18, W - 36, H - 36);
  g.strokeStyle = 'rgba(130, 96, 36, 0.72)';
  g.lineWidth = 2;
  g.strokeRect(30, 30, W - 60, H - 60);

  // Subtle Art Deco corner chevrons
  for (const [cx, cy, sx, sy] of [[30, 30, 1, 1], [W - 30, 30, -1, 1], [30, H - 30, 1, -1], [W - 30, H - 30, -1, -1]] as const) {
    g.strokeStyle = '#7c5820';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(cx + sx * 36, cy);
    g.lineTo(cx, cy + sy * 36);
    g.stroke();
    g.fillStyle = '#9a7028';
    g.beginPath();
    g.arc(cx + sx * 16, cy + sy * 16, 4.5, 0, Math.PI * 2);
    g.fill();
  }

  // Main title + small-caps subtitle (deep espresso-bronze ink for crisp legibility at distance)
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#1d1206';
  g.font = `700 84px ${SERIF}`;
  g.fillText('FIRST CLASS LOUNGE', W / 2, H * 0.44);

  g.fillStyle = '#533915';
  g.font = `600 24px ${SERIF}`;
  g.fillText('G R A N D   M E R I D I A N   ·   P R I V A T E   S A L O N', W / 2, H * 0.74);

  return finishTexture(c, renderer);
}

/** Subtle antique beveled mirror reflection evoking the warm coffered lounge parlor & chandelier glow behind the guest. */
function makeMirrorParlorTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 512;
  const H = 512;
  const [c, g] = makeCanvas(W, H);

  // Warm shadowed antique mercury-glass ground reflecting the parlor interior
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#5a432a');
  bg.addColorStop(0.28, '#7a5c38');
  bg.addColorStop(0.58, '#4a3520');
  bg.addColorStop(0.70, '#2a1a0e');
  bg.addColorStop(1, '#1a1109');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Softly reflected coffered ceiling ribs
  g.strokeStyle = 'rgba(218, 184, 128, 0.22)';
  g.lineWidth = 6;
  for (const ry of [52, 118]) {
    g.beginPath();
    g.moveTo(0, ry);
    g.lineTo(W, ry);
    g.stroke();
  }
  for (const rx of [128, 256, 384]) {
    g.beginPath();
    g.moveTo(rx, 0);
    g.lineTo(rx, 148);
    g.stroke();
  }

  // Softly reflected arched golden sunlit window & warm chandelier bokeh
  const wg = g.createRadialGradient(340, 210, 12, 340, 210, 145);
  wg.addColorStop(0, 'rgba(255, 224, 166, 0.42)');
  wg.addColorStop(0.5, 'rgba(235, 188, 118, 0.16)');
  wg.addColorStop(1, 'rgba(235, 188, 118, 0)');
  g.fillStyle = wg;
  g.fillRect(0, 0, W, H);

  for (const [bx, by, br, a] of [[156, 98, 42, 0.34], [190, 92, 22, 0.28], [122, 108, 22, 0.26], [380, 165, 28, 0.24]] as const) {
    const cg = g.createRadialGradient(bx, by, 2, bx, by, br);
    cg.addColorStop(0, `rgba(255, 232, 178, ${a})`);
    cg.addColorStop(1, 'rgba(255, 200, 120, 0)');
    g.fillStyle = cg;
    g.beginPath();
    g.arc(bx, by, br, 0, Math.PI * 2);
    g.fill();
  }

  // Reflected dark walnut wainscot rail line
  g.fillStyle = 'rgba(225, 188, 116, 0.22)';
  g.fillRect(0, 345, W, 3);

  // Subtle diagonal glass sheen + beveled antique edge vignette
  const sh = g.createLinearGradient(0, 0, W, H);
  sh.addColorStop(0.0, 'rgba(255, 248, 230, 0.09)');
  sh.addColorStop(0.32, 'rgba(255, 248, 230, 0.0)');
  sh.addColorStop(0.50, 'rgba(255, 248, 230, 0.07)');
  sh.addColorStop(0.66, 'rgba(255, 248, 230, 0.0)');
  sh.addColorStop(1.0, 'rgba(255, 248, 230, 0.04)');
  g.fillStyle = sh;
  g.fillRect(0, 0, W, H);

  g.strokeStyle = 'rgba(240, 226, 198, 0.24)';
  g.lineWidth = 10;
  g.strokeRect(5, 5, W - 10, H - 10);

  return finishTexture(c, renderer);
}

/** Open two-page aged parchment First-Class guest register for `hallLedgerPage`. */
function makeLedgerPageTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const W = 1024;
  const H = 768;
  const [c, g] = makeCanvas(W, H);

  g.fillStyle = '#f2e6cc';
  g.fillRect(0, 0, W, H);

  // Subtle central gutter shadow
  const gut = g.createLinearGradient(W / 2 - 48, 0, W / 2 + 48, 0);
  gut.addColorStop(0, 'rgba(72, 48, 22, 0)');
  gut.addColorStop(0.5, 'rgba(54, 34, 14, 0.28)');
  gut.addColorStop(1, 'rgba(72, 48, 22, 0)');
  g.fillStyle = gut;
  g.fillRect(W / 2 - 48, 0, 96, H);

  // Double page frame rules
  for (const px of [24, W / 2 + 24]) {
    const pw = W / 2 - 48;
    g.strokeStyle = 'rgba(116, 40, 36, 0.55)';
    g.lineWidth = 3;
    g.strokeRect(px, 30, pw, H - 60);
    g.strokeStyle = 'rgba(168, 128, 52, 0.55)';
    g.lineWidth = 1.5;
    g.strokeRect(px + 8, 38, pw - 16, H - 76);
  }

  // Left page heading & entries
  const lx = W * 0.25;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#5a1e1d';
  g.font = `600 24px ${SERIF}`;
  g.fillText('GRAND MERIDIAN', lx, 82);
  g.fillStyle = '#3d2c19';
  g.font = `500 17px ${SERIF}`;
  g.fillText('FIRST CLASS REGISTER', lx, 110);
  g.fillStyle = '#8b662c';
  g.fillRect(68, 132, W / 2 - 136, 2);

  g.textAlign = 'left';
  g.fillStyle = '#6c4d28';
  g.font = `600 14px ${SERIF}`;
  g.fillText('TIME', 62, 160);
  g.fillText('GUEST', 132, 160);
  g.fillText('SUITE', 328, 160);

  const entries: Array<[string, string, string]> = [
    ['6:18', 'E. Vance', 'Grand Suite 2'],
    ['6:29', 'H. Mercer', 'Suite 5'],
    ['6:38', 'C. Valois', 'Grand Suite 1'],
    ['6:41', 'M. Holloway', 'Suite 8'],
    ['6:44', 'A. Delacroix', 'Grand Suite 4'],
  ];
  for (let i = 0; i < 11; i++) {
    const ry = 204 + i * 44;
    g.strokeStyle = 'rgba(120, 94, 58, 0.28)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(54, ry + 14);
    g.lineTo(W / 2 - 54, ry + 14);
    g.stroke();
    const row = entries[i];
    if (row) {
      g.fillStyle = '#322416';
      g.font = `italic 19px ${SERIF}`;
      g.fillText(row[0], 62, ry);
      g.fillText(row[1], 132, ry);
      g.fillText(row[2], 328, ry);
    }
  }

  // Right page fresh ruled guest lines
  const rx = W * 0.75;
  g.textAlign = 'center';
  g.fillStyle = '#5a1e1d';
  g.font = `600 22px ${SERIF}`;
  g.fillText('EVENING DEPARTURES', rx, 82);
  g.fillStyle = '#3d2c19';
  g.font = `italic 16px ${SERIF}`;
  g.fillText('The Flagship · Platform FW & FE · 6:55', rx, 110);
  g.fillStyle = '#8b662c';
  g.fillRect(W / 2 + 68, 132, W / 2 - 136, 2);

  for (let i = 0; i < 11; i++) {
    const ry = 204 + i * 44;
    g.strokeStyle = 'rgba(120, 94, 58, 0.28)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(W / 2 + 54, ry + 14);
    g.lineTo(W - 54, ry + 14);
    g.stroke();
  }

  return finishTexture(c, renderer);
}

/** Builds the complete shared material dictionary covering furniture, botany, vignettes, and lounge assets. */
function makeHallMaterialMap(ctx: BuildContext): {
  mats: Record<string, THREE.MeshStandardMaterial>;
  palmMat: THREE.MeshStandardMaterial;
} {
  const { renderer, materials: lib } = ctx;
  const kit = hallKit(renderer, lib.get('brass'));
  const woodBase = lib.get('wood');
  const brassBase = lib.get('brass');
  const leatherTex = makeLeatherTexture(renderer);
  const mapTex = makeMapPanelTexture(renderer);
  const newsTex = makePaperNewsTexture(renderer);
  const loungeSignTex = makeLoungeSignTexture(renderer);
  const ledgerTex = makeLedgerPageTexture(renderer);
  const mirrorTex = makeMirrorParlorTexture(renderer);

  const env = (name: string, p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
    tagHallEnv(new THREE.MeshStandardMaterial({ name, ...p }));

  // Clone walnut so we keep its wood texture maps while tuning for rich rubbed French-polish tone.
  const hallWalnut = tagHallEnv(woodBase.clone());
  hallWalnut.name = 'hallWalnut';
  hallWalnut.color.setHex(0xc8a47c);
  hallWalnut.roughness = 0.38;
  hallWalnut.metalness = 0;
  hallWalnut.envMapIntensity = 0.9;

  const hallBrass = env('hallBrass', {
    color: 0xdcb45c,
    metalness: 1,
    roughness: 0.24,
    roughnessMap: brassBase.roughnessMap,
    envMapIntensity: 1.35,
  });

  const hallCastIron = env('hallCastIron', {
    color: 0x26282a,
    metalness: 0.85,
    roughness: 0.48,
    envMapIntensity: 0.95,
  });

  const leather = (name: string, color: number, roughness = 0.38): THREE.MeshStandardMaterial =>
    env(name, {
      color,
      map: leatherTex,
      roughnessMap: leatherTex,
      roughness,
      metalness: 0,
      envMapIntensity: 1.05,
    });

  const hallGlass = new THREE.MeshStandardMaterial({
    name: 'hallGlass',
    color: 0xeaf4f6,
    transparent: true,
    opacity: 0.18,
    roughness: 0.05,
    metalness: 0.1,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const hallGreenGlass = new THREE.MeshStandardMaterial({
    name: 'hallGreenGlass',
    color: 0x0f7543,
    emissive: new THREE.Color(0x138f52),
    emissiveIntensity: 1.1,
    roughness: 0.16,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const hallPalmFrond = env('hallPalmFrond', {
    color: 0x3b6e32,
    roughness: 0.56,
    metalness: 0,
    envMapIntensity: 0.55,
    side: THREE.DoubleSide,
  });

  const mats: Record<string, THREE.MeshStandardMaterial> = {
    hallWalnut,
    hallGilt: kit.gilt,
    hallBrass,
    hallBronze: kit.bronze,
    hallCastIron,
    hallVerde: kit.verde,
    hallCream: kit.cream,
    hallOpal: kit.opal,
    hallBulb: kit.bulb,
    hallGlass,
    hallGreenGlass,
    hallLeatherOxblood: leather('hallLeatherOxblood', 0x5c1a1e, 0.36),
    hallLeatherGreen: leather('hallLeatherGreen', 0x22563c, 0.38),
    hallLeatherCognac: leather('hallLeatherCognac', 0x9c5a2c, 0.40),
    hallLeatherDark: leather('hallLeatherDark', 0x2c2018, 0.44),
    hallFabricCream: env('hallFabricCream', { color: 0xe9dec4, roughness: 0.86, metalness: 0, envMapIntensity: 0.4 }),
    hallFabricBurgundy: env('hallFabricBurgundy', { color: 0x5d141c, roughness: 0.88, metalness: 0, envMapIntensity: 0.4 }),
    hallPorcelain: env('hallPorcelain', { color: 0xf4eee0, roughness: 0.18, metalness: 0, envMapIntensity: 1.15 }),
    hallSoil: env('hallSoil', { color: 0x2a1e14, roughness: 0.96, metalness: 0, envMapIntensity: 0.25 }),
    hallPalmStem: env('hallPalmStem', { color: 0x4b5c2c, roughness: 0.72, metalness: 0, envMapIntensity: 0.35 }),
    hallPalmFrond,
    hallFlowerWarm: env('hallFlowerWarm', { color: 0xf2dfc0, roughness: 0.62, metalness: 0, envMapIntensity: 0.45, side: THREE.DoubleSide }),
    hallFlowerCrimson: env('hallFlowerCrimson', { color: 0x8a1c28, roughness: 0.60, metalness: 0, envMapIntensity: 0.45, side: THREE.DoubleSide }),
    hallMapPanel: new THREE.MeshStandardMaterial({
      name: 'hallMapPanel',
      map: mapTex,
      emissiveMap: mapTex,
      emissive: new THREE.Color(0xffe0aa),
      emissiveIntensity: 0.55,
      roughness: 0.42,
      metalness: 0.15,
    }),
    hallPaperNews: env('hallPaperNews', {
      map: newsTex,
      roughness: 0.88,
      metalness: 0,
      envMapIntensity: 0.3,
    }),
    hallLoungeSign: new THREE.MeshStandardMaterial({
      name: 'hallLoungeSign',
      map: loungeSignTex,
      emissiveMap: loungeSignTex,
      emissive: new THREE.Color(0xffe0a8),
      emissiveIntensity: 0.36,
      roughness: 0.78,
      metalness: 0.0,
    }),
    hallLedgerPage: env('hallLedgerPage', {
      map: ledgerTex,
      roughness: 0.88,
      metalness: 0,
      envMapIntensity: 0.25,
    }),
    hallVelvet: env('hallVelvet', { color: 0x6c141d, roughness: 0.90, metalness: 0, envMapIntensity: 0.35 }),
    hallSilver: env('hallSilver', { color: 0xe6e8ec, metalness: 1.0, roughness: 0.24, envMapIntensity: 1.15 }),
    hallCrystal: new THREE.MeshStandardMaterial({
      name: 'hallCrystal',
      color: 0xf6fbff,
      transparent: true,
      opacity: 0.38,
      roughness: 0.08,
      metalness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    hallMirror: env('hallMirror', {
      map: mirrorTex,
      emissiveMap: mirrorTex,
      emissive: new THREE.Color(0xffdfa8),
      emissiveIntensity: 0.32,
      color: 0xd8cdb8,
      metalness: 0.45,
      roughness: 0.14,
      envMapIntensity: 0.9,
    }),
    hallWoolCharcoal: env('hallWoolCharcoal', { color: 0x42464f, roughness: 0.88, metalness: 0, envMapIntensity: 0.42 }),
    hallWoolCamel: env('hallWoolCamel', { color: 0xa67c4f, roughness: 0.88, metalness: 0, envMapIntensity: 0.32 }),
    hallWoolNavy: env('hallWoolNavy', { color: 0x283a5e, roughness: 0.88, metalness: 0, envMapIntensity: 0.36 }),
  };

  // Satin-honed cream marble for sunlit interior lounge foyer pieces (prevents blinding low-sun specular bloom)
  const hallCreamInterior = kit.cream.clone();
  hallCreamInterior.name = 'hallCreamInterior';
  hallCreamInterior.roughness = 0.52;
  hallCreamInterior.metalness = 0;
  hallCreamInterior.envMapIntensity = 0.38;
  mats.hallCreamInterior = hallCreamInterior;

  return { mats, palmMat: hallPalmFrond };
}

const NO_SHADOW_MATS = new Set(['hallOpal', 'hallBulb', 'hallGlass', 'hallGreenGlass', 'hallMapPanel', 'hallCrystal', 'hallLoungeSign']);

/** Transforms local `(lx, ly, lz)` by a `GrandPlacement` to world `[x, y, z]`. */
function localToWorld(p: GrandPlacement, local: readonly [number, number, number]): [number, number, number] {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const baseY = p.y ?? p.level;
  return [
    p.x + local[0] * c + local[2] * s,
    baseY + local[1],
    p.z - local[0] * s + local[2] * c,
  ];
}

/** Prepares an indexed clone with uniform Float32 position/normal/uv attributes for static batch merging. */
function prepHallMerge(src: THREE.BufferGeometry, worldMat: THREE.Matrix4): THREE.BufferGeometry {
  const g = src.clone();
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  }
  const ensureF32 = (name: 'position' | 'normal' | 'uv', itemSize: number): void => {
    const a = g.getAttribute(name);
    if (!a) return;
    if (!(a instanceof THREE.BufferAttribute) || !(a.array instanceof Float32Array) || a.normalized) {
      const out = new Float32Array(a.count * itemSize);
      for (let i = 0; i < a.count; i++) {
        out[i * itemSize] = a.getX(i);
        out[i * itemSize + 1] = a.getY(i);
        if (itemSize === 3) out[i * itemSize + 2] = a.getZ(i);
      }
      g.setAttribute(name, new THREE.BufferAttribute(out, itemSize));
    }
  };
  ensureF32('position', 3);
  const vCount = g.getAttribute('position').count;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  else ensureF32('normal', 3);
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
  else ensureF32('uv', 2);
  if (!g.index) {
    const idx = vCount < 65536 ? new Uint16Array(vCount) : new Uint32Array(vCount);
    for (let i = 0; i < vCount; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.applyMatrix4(worldMat);
  g.computeBoundingBox();
  return g;
}

const HALL_Z_BANDS = [16, 36, 56, 76, 92] as const;
const hallBandOfZ = (z: number): number => {
  for (let i = 0; i < HALL_Z_BANDS.length; i++) if (z <= HALL_Z_BANDS[i]!) return i;
  return HALL_Z_BANDS.length;
};

/** Collects every Mesh descendant of a GLB node along with its transform relative to `root`. */
function collectMeshes(root: THREE.Object3D): Array<{ mesh: THREE.Mesh; relMatrix: THREE.Matrix4 }> {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out: Array<{ mesh: THREE.Mesh; relMatrix: THREE.Matrix4 }> = [];
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const rel = new THREE.Matrix4().multiplyMatrices(rootInv, m.matrixWorld);
    out.push({ mesh: m, relMatrix: rel });
  });
  return out;
}

export async function buildGrandHallDressing(ctx: BuildContext): Promise<GrandHallDressing> {
  const root = new THREE.Group();
  root.name = 'grandHallDressing';
  root.userData[NO_HALL_CAPTURE] = true;

  const updaters: Array<(f: FrameInfo) => void> = [];
  const hallCullers: Array<{ update(camera: THREE.PerspectiveCamera, shadowRefresh: boolean): void }> = [];

  // 1. Monumental gilded murals & south balcony sconces (independent of GLB loading)
  try {
    const murals = buildGrandMurals(ctx);
    root.add(murals);
    const mb = computeSubtreeBox(murals);
    if (!mb.isEmpty()) hallCullers.push(new ObjectCuller(murals, mb, 'hall', subtreeCastsShadow(murals)));
  } catch (e) {
    console.error('[grandHall] murals failed', e);
  }

  // 2. Materials + subtle palm draft sway
  const { mats, palmMat } = makeHallMaterialMap(ctx);
  try {
    const sway = applyPalmDraftSway(palmMat);
    updaters.push((f) => sway.update(f.time));
  } catch (e) {
    console.error('[grandHall] palm sway failed', e);
  }

  // 3. Load all 3 Blender GLB packs in parallel
  const base = import.meta.env.BASE_URL;
  const loader = new GLTFLoader();
  const nodes = new Map<string, THREE.Object3D>();
  await Promise.all(
    FILES.map(async (file) => {
      try {
        const gltf = await loader.loadAsync(`${base}${file}`);
        for (const child of gltf.scene.children) {
          const id = String(child.userData.name ?? child.name);
          nodes.set(id, child);
        }
      } catch (e) {
        console.error(`[grandHall] failed to load ${file}`, e);
      }
    }),
  );

  // 4. Group placements by (asset ID, interior foyer cull bucket) and emit GPU InstancedMeshes
  const loungeFoyerGroup = new THREE.Group();
  loungeFoyerGroup.name = 'loungeFoyerDressing';
  loungeFoyerGroup.userData[NO_HALL_CAPTURE] = true;
  root.add(loungeFoyerGroup);

  const byBucket = new Map<string, { asset: GrandAssetId; interior: boolean; list: GrandPlacement[] }>();
  for (const p of GRAND_PLACEMENTS) {
    const interior = p.z < -1.5;
    const key = `${interior ? 'in' : 'out'}:${p.asset}`;
    const entry = byBucket.get(key) ?? { asset: p.asset, interior, list: [] };
    entry.list.push(p);
    byBucket.set(key, entry);
  }

  const dummy = new THREE.Matrix4();
  const instMat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  // Merge all non-swaying static Grand Hall dressing by material (~134 instanced calls -> ~25 Z-banded RangeCuller calls!).
  // Keep `hallPalmFrond` instanced so per-instance vertex sway keeps its exact local-space pivot and phase.
  const mergedBuckets = new Map<string, THREE.BufferGeometry[]>();

  for (const { asset: assetId, interior, list } of byBucket.values()) {
    const src = nodes.get(assetId);
    if (!src) {
      console.warn(`[grandHall] missing GLB node "${assetId}" (have: ${[...nodes.keys()].join(', ')})`);
      continue;
    }
    const parts = collectMeshes(src);
    const assetGroup = new THREE.Group();
    assetGroup.name = assetId;
    assetGroup.userData[NO_HALL_CAPTURE] = true;
    const instEntries: CulledInstancedEntry[] = [];

    for (const { mesh, relMatrix } of parts) {
      const matName = String(mesh.userData.mat ?? (mesh.material as THREE.Material)?.name ?? '');
      const keepInstanced = interior || matName === 'hallPalmFrond';

      if (!keepInstanced) {
        const key = mats[matName] ? matName : 'hallWalnut';
        if (!mats[matName]) {
          console.warn(`[grandHall] unknown mat "${matName}" on ${assetId}/${mesh.userData.name ?? mesh.name}; using hallWalnut`);
        }
        let arr = mergedBuckets.get(key);
        if (!arr) {
          arr = [];
          mergedBuckets.set(key, arr);
        }
        for (let i = 0; i < list.length; i++) {
          const p = list[i]!;
          pos.set(p.x, p.y ?? p.level, p.z);
          quat.setFromAxisAngle(yAxis, p.yaw);
          dummy.compose(pos, quat, scale);
          instMat.multiplyMatrices(dummy, relMatrix);
          arr.push(prepHallMerge(mesh.geometry, instMat));
        }
        continue;
      }

      const resolvedMat = interior && matName === 'hallCream' ? mats.hallCreamInterior! : (mats[matName] ?? mats.hallWalnut!);
      if (!mats[matName]) {
        console.warn(`[grandHall] unknown mat "${matName}" on ${assetId}/${mesh.userData.name ?? mesh.name}; using hallWalnut`);
      }

      const inst = new THREE.InstancedMesh(mesh.geometry, resolvedMat, list.length);
      inst.name = `${assetId}:${mesh.userData.name ?? mesh.name}`;
      inst.userData[NO_HALL_CAPTURE] = true;
      const casts = !NO_SHADOW_MATS.has(matName);
      inst.castShadow = casts;
      if (!casts) inst.userData.noShadow = true;
      inst.receiveShadow = matName !== 'hallBulb' && matName !== 'hallOpal';

      const matrices: THREE.Matrix4[] = [];
      for (let i = 0; i < list.length; i++) {
        const p = list[i]!;
        pos.set(p.x, p.y ?? p.level, p.z);
        quat.setFromAxisAngle(yAxis, p.yaw);
        dummy.compose(pos, quat, scale);
        const mWorld = new THREE.Matrix4().multiplyMatrices(dummy, relMatrix);
        inst.setMatrixAt(i, mWorld);
        matrices.push(mWorld);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.computeBoundingBox();
      assetGroup.add(inst);
      if (!interior) instEntries.push({ mesh: inst, matrices });
    }

    if (assetGroup.children.length > 0) {
      (interior ? loungeFoyerGroup : root).add(assetGroup);
    }
    if (!interior && instEntries.length > 0) {
      hallCullers.push(new ShedInstanceCuller(instEntries, { pad: 0.4, mode: 'hall' }));
    }
  }

  for (const [matName, geos] of mergedBuckets.entries()) {
    if (geos.length === 0) continue;
    const buckets: Array<{ geos: THREE.BufferGeometry[]; box: THREE.Box3 }> = Array.from(
      { length: HALL_Z_BANDS.length + 1 },
      () => ({ geos: [], box: new THREE.Box3() }),
    );
    for (const g of geos) {
      const bb = g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!);
      const b = buckets[hallBandOfZ((bb.min.z + bb.max.z) * 0.5)]!;
      b.geos.push(g);
      b.box.union(bb);
    }
    const ordered: THREE.BufferGeometry[] = [];
    const spans: PackedSpan[] = [];
    let cursor = 0;
    for (const b of buckets) {
      if (b.geos.length === 0) continue;
      const start = cursor;
      for (const g of b.geos) {
        ordered.push(g);
        cursor += g.index ? g.index.count : g.getAttribute('position').count;
      }
      spans.push({
        s: start,
        e: cursor,
        b: [b.box.min.x, b.box.min.y, b.box.min.z, b.box.max.x, b.box.max.y, b.box.max.z],
      });
    }
    const merged = mergeGeometries(ordered, false);
    if (!merged) {
      console.warn(`[grandHall] mergeGeometries failed for ${matName}`);
      continue;
    }
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const casts = !NO_SHADOW_MATS.has(matName);
    const m = new THREE.Mesh(merged, mats[matName]!);
    m.name = `hallMerged:${matName}`;
    m.userData[NO_HALL_CAPTURE] = true;
    m.castShadow = casts;
    if (!casts) m.userData.noShadow = true;
    m.receiveShadow = matName !== 'hallBulb' && matName !== 'hallOpal';
    m.matrixAutoUpdate = false;
    root.add(m);
    hallCullers.push(new RangeCuller(m, spans, casts, 'hall'));
  }

  const foyerBox = computeSubtreeBox(loungeFoyerGroup).expandByScalar(0.5);
  const foyerCasts = subtreeCastsShadow(loungeFoyerGroup);
  updaters.push((f) => {
    const sr = ctx.renderer.shadowMap.needsUpdate;
    loungeFoyerGroup.visible = (sr && foyerCasts) || (f.camera.position.z < 40 && (foyerBox.isEmpty() || hallVisible(f.camera, foyerBox)));
  });

  // 5. Rising sunlit coffee steam wisps above café terrace cups + Coffee & Pastries espresso machine
  try {
    const terrace = GRAND_PLACEMENTS.find((p) => p.asset === 'hall:cafe_terrace');
    const steamAnchors: Array<readonly [number, number, number]> = [...SHOP_ESPRESSO_STEAM];
    if (terrace) {
      for (const local of CAFE_CUP_LOCALS) steamAnchors.push(localToWorld(terrace, local));
    }
    const steam = buildCafeSteam(steamAnchors);
    root.add(steam.object);
    updaters.push((f) => steam.update(f));
  } catch (e) {
    console.error('[grandHall] cafe steam failed', e);
  }

  return {
    object: root,
    update(f: FrameInfo): void {
      const shadowRefresh = ctx.renderer.shadowMap.needsUpdate;
      for (let i = 0; i < hallCullers.length; i++) hallCullers[i]!.update(f.camera, shadowRefresh);
      for (const u of updaters) u(f);
    },
  };
}
