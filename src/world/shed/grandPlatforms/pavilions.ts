import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext } from '../../../core/types';
import { weld } from '../../../core/farm/weld';
import { arcSheet, beam, box, finish, mesh, plain, zCylinder } from '../common';
import { GRAND_PAVILIONS, type GrandPavilionDef } from './grandData';

/**
 * Two asymmetrical walk-through glass-and-iron Beaux-Arts waiting pavilions (Round 2):
 * - Fluted classical columns & moulded pilasters with stepped Attic bases, astragal collars,
 *   tiered Beaux-Arts capitals, and dentilled eaves cornices (replaces blocky square piers!).
 * - Smooth 24-segment curved roof arches with ornate iron spandrel filigree rings & tie turnbuckles.
 * - Calm honed marble wainscots (zero coarse ashlar grout lines).
 * - Lifted metallic sheen on patinated bronze (`conservatoryA`) and verdigris iron (`sleeperC`).
 * - Boxy procedural benches removed: `@wiring-life` mounts `@assets-west`'s sculpted
 *   `plat:pavilion_banquette` at `GRAND_PAVILION_BANQUETTES`.
 * - Fixed `conservatoryA` blown-white map (`emissiveIntensity: 0.02`, rich parchment).
 */

function mergeSimple(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(gs.map(plain), false);
  if (!m) throw new Error('grandPlatforms/pavilions: merge failed');
  m.computeBoundingSphere();
  return m;
}

function lathe(pts: readonly (readonly [number, number])[], seg = 16): THREE.BufferGeometry {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/** Smooth calm marble canvas (subtle mineral clouding, zero dark grout blocks). */
function makeCalmStoneTexture(
  baseRGB: readonly [number, number, number],
  veinRGB: readonly [number, number, number],
  veinAlpha: number,
  aniso: number,
): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');
  g.fillStyle = `rgb(${baseRGB[0]},${baseRGB[1]},${baseRGB[2]})`;
  g.fillRect(0, 0, S, S);
  let seed = baseRGB[0] * 131 + baseRGB[2] * 977;
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 24; i++) {
    const cx = rnd() * S;
    const cy = rnd() * S;
    const r = 60 + rnd() * 140;
    const gr = g.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    const dk = rnd() > 0.5 ? 255 : 16;
    gr.addColorStop(0, `rgba(${dk},${dk},${dk},0.045)`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  g.strokeStyle = `rgba(${veinRGB[0]},${veinRGB[1]},${veinRGB[2]},${veinAlpha.toFixed(3)})`;
  for (let v = 0; v < 14; v++) {
    const y = rnd() * S;
    g.lineWidth = 1.2 + rnd() * 4.2;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(S * 0.33, y + (rnd() - 0.5) * 90, S * 0.66, y + (rnd() - 0.5) * 90, S, y + (rnd() - 0.5) * 60);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

function makeHeaderTexture(title: string, subtitle: string, theme: 'sunlit' | 'sleeper', aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 160;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');

  g.fillStyle = theme === 'sunlit' ? '#132720' : '#0f1c18';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#d4a64e';
  g.lineWidth = 6;
  g.strokeRect(12, 12, c.width - 24, c.height - 24);
  g.lineWidth = 2;
  g.strokeRect(24, 24, c.width - 48, c.height - 48);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f5ebd1';
  g.font = '700 54px Didot, "Bodoni 72", Georgia, serif';
  g.fillText(title, c.width / 2, 66);
  g.fillStyle = '#cfa14b';
  g.font = '600 24px Didot, "Bodoni 72", Georgia, serif';
  g.fillText(subtitle, c.width / 2, 118);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

function makeRouteMapTexture(theme: 'sunlit' | 'sleeper', aniso: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 640;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');

  const bg = g.createRadialGradient(W * 0.5, H * 0.45, 50, W * 0.5, H * 0.5, W * 0.65);
  if (theme === 'sunlit') {
    // Rich warm archival parchment so direct sunlight never blows it to white!
    bg.addColorStop(0, '#d9c59d');
    bg.addColorStop(1, '#baa072');
  } else {
    bg.addColorStop(0, '#132a33');
    bg.addColorStop(1, '#09141a');
  }
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  const ink = theme === 'sunlit' ? '#192226' : '#f4ead2';
  const gold = theme === 'sunlit' ? '#6d4b18' : '#e0b75e';
  const grid = theme === 'sunlit' ? 'rgba(62,48,28,0.18)' : 'rgba(224,183,94,0.16)';
  g.strokeStyle = grid;
  g.lineWidth = 1.5;
  for (let x = 64; x < W - 40; x += 64) {
    g.beginPath();
    g.moveTo(x, 96);
    g.lineTo(x, H - 60);
    g.stroke();
  }
  for (let y = 96; y < H - 40; y += 64) {
    g.beginPath();
    g.moveTo(40, y);
    g.lineTo(W - 40, y);
    g.stroke();
  }

  g.strokeStyle = gold;
  g.lineWidth = 7;
  g.strokeRect(18, 18, W - 36, H - 36);
  g.lineWidth = 2.5;
  g.strokeRect(30, 30, W - 60, H - 60);

  g.textAlign = 'center';
  g.fillStyle = ink;
  g.font = '700 36px Didot, "Bodoni 72", Georgia, serif';
  g.fillText(theme === 'sunlit' ? 'CONTINENTAL EXPRESS SYSTEM' : 'OVERNIGHT SLEEPER NETWORK', W / 2, 68);

  const lines =
    theme === 'sunlit'
      ? [
          { color: '#7a1f18', pts: [[130, 390], [310, 340], [512, 310], [720, 265], [890, 200]] },
          { color: '#144434', pts: [[160, 220], [360, 260], [512, 310], [690, 385], [880, 445]] },
          { color: '#8f5d16', pts: [[240, 495], [390, 415], [512, 310], [625, 195], [790, 150]] },
        ]
      : [
          { color: '#f0be5e', pts: [[120, 420], [300, 370], [512, 315], [715, 250], [900, 175]] },
          { color: '#db7450', pts: [[155, 190], [340, 255], [512, 315], [685, 390], [875, 470]] },
          { color: '#82c4bc', pts: [[220, 505], [400, 430], [512, 315], [640, 210], [810, 145]] },
        ];

  const stations: readonly [number, number, string][] =
    theme === 'sunlit'
      ? [
          [130, 390, 'HOLLOW BAY'],
          [310, 340, 'IRONBRIDGE'],
          [512, 310, 'GRAND MERIDIAN'],
          [720, 265, 'AURELIA'],
          [890, 200, 'SOLIS COAST'],
          [160, 220, 'HIGHGATE'],
          [690, 385, 'MARLOW'],
          [880, 445, 'PORT VESTA'],
        ]
      : [
          [120, 420, 'WESTPORT'],
          [300, 370, 'NORTHGATE'],
          [512, 315, 'GRAND MERIDIAN'],
          [715, 250, 'BELVEDERE PASS'],
          [900, 175, 'MIDNIGHT TERMINUS'],
          [155, 190, 'SILVER FIR'],
          [685, 390, 'IRON FOUNDRY'],
          [875, 470, 'EAST HARBOUR'],
        ];

  for (const ln of lines) {
    g.strokeStyle = ln.color;
    g.lineWidth = 12;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    ln.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x!, y!) : g.lineTo(x!, y!)));
    g.stroke();
  }

  for (const [x, y, label] of stations) {
    const hero = label === 'GRAND MERIDIAN';
    g.fillStyle = hero ? gold : theme === 'sunlit' ? '#e8d7b6' : '#0f2028';
    g.strokeStyle = ink;
    g.lineWidth = hero ? 5 : 3.5;
    g.beginPath();
    g.arc(x, y, hero ? 14 : 9, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.fillStyle = ink;
    g.font = hero ? '700 22px Didot, Georgia, serif' : '700 18px Didot, Georgia, serif';
    g.fillText(label, x, y + (hero ? -24 : 26));
  }

  g.fillStyle = gold;
  g.font = 'italic 20px Georgia, serif';
  g.fillText(
    theme === 'sunlit' ? 'Daily Daylight Express Service · Platforms 1 & 2' : 'Sleeping Car & Royal Mail Service · Platforms 3 & 4',
    W / 2,
    H - 52,
  );

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

function makeClockDial(aniso: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');
  const r = s / 2;
  g.fillStyle = '#c8a048';
  g.beginPath();
  g.arc(r, r, r - 2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f3ebd8';
  g.beginPath();
  g.arc(r, r, r - 30, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#181816';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(r, r, r - 42, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#181816';
  g.font = '600 48px Didot, "Bodoni 72", Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let h = 1; h <= 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    g.fillText(String(h), r + Math.sin(a) * (r - 92), r - Math.cos(a) * (r - 92));
  }
  const hand = (ang: number, len: number, w: number): void => {
    g.lineWidth = w;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(r - Math.sin(ang) * 20, r + Math.cos(ang) * 20);
    g.lineTo(r + Math.sin(ang) * len, r - Math.cos(ang) * len);
    g.stroke();
  };
  hand(((6 + 47 / 60) / 12) * Math.PI * 2, r * 0.5, 13);
  hand((47 / 60) * Math.PI * 2, r * 0.74, 8);
  g.fillStyle = '#181816';
  g.beginPath();
  g.arc(r, r, 12, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/** Add a sculpted fluted classical Beaux-Arts column standing from y0 to y1 at (x, z). */
function addFlutedColumn(
  frameG: THREE.BufferGeometry[],
  brassG: THREE.BufferGeometry[],
  x: number,
  z: number,
  y0: number,
  y1: number,
  r: number,
): void {
  const h = y1 - y0;
  // Stepped Attic base + tapered shaft + flared capital via LatheGeometry
  const prof: [number, number][] = [
    [0.001, 0],
    [r * 1.48, 0],
    [r * 1.48, 0.08],
    [r * 1.32, 0.13],
    [r * 1.36, 0.19],
    [r * 1.06, 0.28],
    [r * 1.0, 0.34],
    [r * 0.9, h - 0.34],
    [r * 1.12, h - 0.29],
    [r * 1.04, h - 0.24],
    [r * 1.24, h - 0.14],
    [r * 1.48, h - 0.07],
    [r * 1.52, h],
    [0.001, h],
  ];
  const col = lathe(prof, 16);
  col.translate(x, y0, z);
  frameG.push(col);

  // Subtle vertical bronze flute ribs catching golden sunset highlights around the shaft
  const nRibs = 8;
  for (let k = 0; k < nRibs; k++) {
    const a = (k / nRibs) * Math.PI * 2;
    const rib = new THREE.CylinderGeometry(r * 0.10, r * 0.12, h - 0.68, 6);
    rib.translate(x + Math.cos(a) * r * 0.92, y0 + 0.34 + (h - 0.68) / 2, z + Math.sin(a) * r * 0.92);
    brassG.push(rib);
  }
  // Base & necking brass collar rings
  const bRing = new THREE.CylinderGeometry(r * 1.36, r * 1.42, 0.045, 16);
  bRing.translate(x, y0 + 0.20, z);
  brassG.push(bRing);
  const cRing = new THREE.CylinderGeometry(r * 1.18, r * 1.12, 0.05, 16);
  cRing.translate(x, y1 - 0.26, z);
  brassG.push(cRing);
}

/** Build one Beaux-Arts arched waiting pavilion cleanly grounded at y = 0. */
function buildOnePavilion(ctx: BuildContext, p: GrandPavilionDef, aniso: number): THREE.Group {
  const grp = new THREE.Group();
  grp.name = p.id;
  const cx = p.centerX;
  const hw = p.width / 2; // 2.6
  const iw = p.aisleHalfWidth; // 1.9
  const len = p.zMax - p.zMin; // 22.0
  const bayLen = len / p.bays; // 5.5
  const sunlit = p.theme === 'sunlit';

  const frameG: THREE.BufferGeometry[] = [];
  const brassG: THREE.BufferGeometry[] = [];
  const wainscotG: THREE.BufferGeometry[] = [];
  const woodG: THREE.BufferGeometry[] = [];
  const glassG: THREE.BufferGeometry[] = [];
  const opalG: THREE.BufferGeometry[] = [];
  const shadeG: THREE.BufferGeometry[] = [];
  const headerG: THREE.BufferGeometry[] = [];
  const mapG: THREE.BufferGeometry[] = [];
  const clockG: THREE.BufferGeometry[] = [];

  const wallY = sunlit ? 0.88 : 1.04;
  const z0 = p.zMin;
  const z1 = p.zMax;

  const rise = p.crownY - p.eavesY;
  const R = (hw * hw + rise * rise) / (2 * rise);
  const arcCy = p.crownY - R;
  const thMax = Math.asin(hw / R);
  const archPt = (th: number, rOff = 0): [number, number] => [cx + (R + rOff) * Math.sin(th), arcCy + (R + rOff) * Math.cos(th)];

  // --------------------------------------------------------------------------- Side walls, fluted pilasters & glazed transoms
  for (const s of [-1, 1] as const) {
    const outerX = cx + s * hw;
    const innerX = cx + s * (hw - p.wallThickness);
    const xLo = Math.min(outerX, innerX);
    const xHi = Math.max(outerX, innerX);

    // Calm honed marble base shoe, bevelled dado wainscot & brass kickplate
    wainscotG.push(box(xLo - 0.06, xHi + 0.06, 0, 0.16, z0 - 0.04, z1 + 0.04));
    brassG.push(box(xLo - 0.065, xHi + 0.065, 0.0, 0.04, z0 - 0.04, z1 + 0.04));
    wainscotG.push(box(xLo, xHi, 0.16, wallY - 0.10, z0, z1));
    wainscotG.push(box(xLo - 0.06, xHi + 0.06, wallY - 0.10, wallY + 0.01, z0 - 0.05, z1 + 0.05));
    brassG.push(box(xLo - 0.07, xHi + 0.07, wallY - 0.13, wallY - 0.10, z0, z1));

    // Interior warm wood wainscoting liner (mahogany in Sleeper C, walnut backing in Conservatory A)
    const linerX = s < 0 ? xHi : xLo - 0.04;
    woodG.push(box(linerX, linerX + 0.04, 0.16, wallY - 0.10, z0 + 0.35, z1 - 0.35));

    // Structural bay pilasters with fluted classical half-columns + raised bevelled dado panels
    for (let b = 0; b <= p.bays; b++) {
      const z = z0 + b * bayLen;
      const midX = (xLo + xHi) / 2;
      if (b > 0 && b < p.bays) {
        // Slimmer structural core framed by twin fluted columns (inside & outside!)
        frameG.push(box(xLo - 0.02, xHi + 0.02, wallY, p.eavesY, z - 0.14, z + 0.14));
        addFlutedColumn(frameG, brassG, xLo - 0.02, z, wallY, p.eavesY - 0.14, 0.105);
        addFlutedColumn(frameG, brassG, xHi + 0.02, z, wallY, p.eavesY - 0.14, 0.105);
        // Sculpted bracketed opal wall sconce inside pavilion
        const sx = s < 0 ? xHi + 0.18 : xLo - 0.18;
        brassG.push(box(sx - 0.035, sx + 0.035, 2.04, 2.24, z - 0.04, z + 0.04));
        const sg = new THREE.SphereGeometry(0.105, 10, 8);
        sg.translate(sx + (s < 0 ? 0.09 : -0.09), 2.31, z);
        opalG.push(sg);
      }

      if (b < p.bays) {
        const bz0 = z + (b === 0 ? 0.34 : 0.2);
        const bz1 = z + bayLen - (b === p.bays - 1 ? 0.34 : 0.2);
        // Raised framed wainscot panel bead on exterior & interior
        const bzMid = (bz0 + bz1) / 2;
        brassG.push(box(xLo - 0.015, xLo + 0.005, 0.28, wallY - 0.22, bzMid - 1.85, bzMid - 1.82));
        brassG.push(box(xLo - 0.015, xLo + 0.005, 0.28, wallY - 0.22, bzMid + 1.82, bzMid + 1.85));
        brassG.push(box(xHi - 0.005, xHi + 0.015, 0.28, wallY - 0.22, bzMid - 1.85, bzMid - 1.82));
        brassG.push(box(xHi - 0.005, xHi + 0.015, 0.28, wallY - 0.22, bzMid + 1.82, bzMid + 1.85));

        const pane = new THREE.PlaneGeometry(bz1 - bz0, p.eavesY - wallY - 0.24);
        pane.rotateY(Math.PI / 2);
        pane.translate(midX, wallY + 0.01 + (p.eavesY - wallY - 0.24) / 2, bzMid);
        glassG.push(pane);

        const nVert = sunlit ? 3 : 4;
        for (let mv = 1; mv < nVert; mv++) {
          const mz = bz0 + ((bz1 - bz0) * mv) / nVert;
          frameG.push(box(midX - 0.03, midX + 0.03, wallY + 0.01, p.eavesY - 0.24, mz - 0.022, mz + 0.022));
        }
        const transY = sunlit ? p.eavesY - 0.78 : p.eavesY - 0.90;
        frameG.push(box(midX - 0.035, midX + 0.035, transY - 0.028, transY + 0.028, bz0, bz1));
        // Subtle Beaux-Arts transom rings across top frieze window band
        const ringY = (transY + (p.eavesY - 0.24)) / 2;
        const ringR = Math.min(0.20, (p.eavesY - 0.24 - transY) * 0.34);
        for (let rv = 0; rv < nVert; rv++) {
          const rz = bz0 + ((bz1 - bz0) * (rv + 0.5)) / nVert;
          const tr = new THREE.TorusGeometry(ringR, 0.016, 6, 16);
          tr.rotateY(Math.PI / 2);
          tr.translate(midX, ringY, rz);
          brassG.push(tr);
        }
      }
    }

    // Stepped dentilled eaves cornice running full length
    frameG.push(box(xLo - 0.14, xHi + 0.14, p.eavesY - 0.22, p.eavesY + 0.14, z0 - 0.24, z1 + 0.24));
    brassG.push(box(xLo - 0.18, xHi + 0.18, p.eavesY + 0.14, p.eavesY + 0.20, z0 - 0.26, z1 + 0.26));
    brassG.push(box(xLo - 0.15, xHi + 0.15, p.eavesY - 0.25, p.eavesY - 0.21, z0 - 0.24, z1 + 0.24));
    for (let dz = z0 + 0.3; dz < z1 - 0.2; dz += 0.55) {
      brassG.push(box(xLo - 0.16, xHi + 0.16, p.eavesY - 0.14, p.eavesY - 0.04, dz - 0.08, dz + 0.08));
    }
  }

  // --------------------------------------------------------------------------- Open Walk-Through Sculpted Arched End Portals
  for (const ez of [z0, z1] as const) {
    const outSign = ez === z0 ? -1 : 1;
    for (const s of [-1, 1] as const) {
      const px0 = cx + s * iw;
      const px1 = cx + s * hw;
      const pLo = Math.min(px0, px1);
      const pHi = Math.max(px0, px1);
      const pMidX = (pLo + pHi) / 2;

      // Stepped calm marble plinth base
      wainscotG.push(box(pLo - 0.06, pHi + 0.06, 0, 0.16, ez - 0.30, ez + 0.30));
      wainscotG.push(box(pLo - 0.03, pHi + 0.03, 0.16, wallY - 0.08, ez - 0.26, ez + 0.26));
      wainscotG.push(box(pLo - 0.07, pHi + 0.07, wallY - 0.08, wallY + 0.02, ez - 0.31, ez + 0.31));
      brassG.push(box(pLo - 0.075, pHi + 0.075, wallY + 0.02, wallY + 0.08, ez - 0.32, ez + 0.32));

      // Recessed framed iron pier core + PAIRED fluted classical Beaux-Arts columns framing the opening!
      frameG.push(box(pLo + 0.12, pHi - 0.12, wallY + 0.02, p.eavesY - 0.14, ez - 0.18, ez + 0.18));
      addFlutedColumn(frameG, brassG, cx + s * (iw + 0.14), ez + outSign * 0.16, wallY + 0.02, p.eavesY - 0.14, 0.13);
      addFlutedColumn(frameG, brassG, cx + s * (hw - 0.14), ez + outSign * 0.16, wallY + 0.02, p.eavesY - 0.14, 0.13);
      addFlutedColumn(frameG, brassG, cx + s * (iw + 0.14), ez - outSign * 0.16, wallY + 0.02, p.eavesY - 0.14, 0.11);
      // Stepped bevelled gilt rosette ring on pier front between paired fluted columns
      const rz = ez + outSign * 0.205;
      const ry = wallY + 1.25;
      const outerRosette = new THREE.TorusGeometry(0.105, 0.016, 8, 20);
      outerRosette.translate(pMidX, ry, rz);
      brassG.push(outerRosette);
      const innerRosette = new THREE.TorusGeometry(0.062, 0.011, 8, 16);
      innerRosette.translate(pMidX, ry, rz + outSign * 0.012);
      brassG.push(innerRosette);
      const boss = new THREE.BoxGeometry(0.042, 0.042, 0.024);
      boss.rotateZ(Math.PI / 4);
      boss.translate(pMidX, ry, rz + outSign * 0.016);
      brassG.push(boss);
    }

    // Smooth 24-segment curved Beaux-Arts arch with moulded bronze inner bead & spandrel filigree rings
    const segs = 24;
    for (let i = 0; i < segs; i++) {
      const a0 = -thMax + (2 * thMax * i) / segs;
      const a1 = -thMax + (2 * thMax * (i + 1)) / segs;
      frameG.push(beam(archPt(a0, 0), archPt(a1, 0), 0.24, 0.34, ez, 0.02));
      brassG.push(beam(archPt(a0, -0.14), archPt(a1, -0.14), 0.055, 0.38, ez, 0.02));
      brassG.push(beam(archPt(a0, 0.14), archPt(a1, 0.14), 0.045, 0.38, ez, 0.02));
    }
    // Decorative spandrel rings nestled between arch haunches and eaves cornice
    for (const s of [-1, 1] as const) {
      const rx = cx + s * (iw - 0.18);
      const ry = p.eavesY + 0.72;
      const ring = new THREE.TorusGeometry(0.19, 0.02, 6, 18);
      ring.translate(rx, ry, ez + outSign * 0.04);
      brassG.push(ring);
    }
    // Sculpted gilded keystone cartouche at crown
    brassG.push(box(cx - 0.18, cx + 0.18, p.crownY - 0.26, p.crownY + 0.20, ez - 0.26, ez + 0.26));
    brassG.push(box(cx - 0.11, cx + 0.11, p.crownY - 0.32, p.crownY + 0.28, ez - 0.29, ez + 0.29));

    // Suspended Beaux-Arts enamel frieze header (safe sorted Z extents!)
    const hz = ez + outSign * 0.24;
    const hZ0 = Math.min(ez - 0.09, hz + outSign * 0.05);
    const hZ1 = Math.max(ez + 0.09, hz + outSign * 0.05);
    const bZ0 = Math.min(ez - 0.12, hz + outSign * 0.08);
    const bZ1 = Math.max(ez + 0.12, hz + outSign * 0.08);
    frameG.push(box(cx - iw - 0.1, cx + iw + 0.1, p.eavesY - 0.16, p.eavesY + 0.44, hZ0, hZ1));
    brassG.push(box(cx - iw - 0.13, cx + iw + 0.13, p.eavesY + 0.44, p.eavesY + 0.49, bZ0, bZ1));
    brassG.push(box(cx - iw - 0.13, cx + iw + 0.13, p.eavesY - 0.20, p.eavesY - 0.16, bZ0, bZ1));
    const hPlane = new THREE.PlaneGeometry(3.48, 0.54);
    if (outSign < 0) hPlane.rotateY(Math.PI);
    hPlane.translate(cx, p.eavesY + 0.14, hz + outSign * 0.06);
    headerG.push(plain(hPlane));
  }

  // --------------------------------------------------------------------------- Smooth Vaulted Glass Roof & Filigree Ribs
  for (let b = 0; b <= p.bays; b++) {
    const z = z0 + b * bayLen;
    const segs = 24;
    for (let i = 0; i < segs; i++) {
      const a0 = -thMax + (2 * thMax * i) / segs;
      const a1 = -thMax + (2 * thMax * (i + 1)) / segs;
      frameG.push(beam(archPt(a0, -0.04), archPt(a1, -0.04), 0.14, 0.18, z, 0.015));
      if (b > 0 && b < p.bays) {
        brassG.push(beam(archPt(a0, -0.13), archPt(a1, -0.13), 0.032, 0.14, z, 0.015));
      }
    }
    // Delicate spandrel rings under haunches of each rib
    for (const s of [-1, 1] as const) {
      const sr = new THREE.TorusGeometry(0.18, 0.018, 6, 16);
      sr.translate(cx + s * (hw - 0.48), p.eavesY + 0.22, z);
      brassG.push(sr);
    }
    // Slender tie rod with central gilded turnbuckle boss
    brassG.push(box(cx - hw + 0.12, cx + hw - 0.12, p.eavesY - 0.035, p.eavesY + 0.015, z - 0.018, z + 0.018));
    brassG.push(zCylinder(0.055, 0.09, cx, p.eavesY - 0.01, z, 10));
  }
  for (const frac of [-0.68, -0.34, 0.0, 0.34, 0.68]) {
    const [px, py] = archPt(frac * thMax, 0.02);
    frameG.push(box(px - 0.045, px + 0.045, py - 0.05, py + 0.05, z0 - 0.15, z1 + 0.15));
  }
  // Ornate bronze ridge cresting
  brassG.push(box(cx - 0.07, cx + 0.07, p.crownY + 0.08, p.crownY + 0.26, z0 - 0.18, z1 + 0.18));
  for (let cz = z0 + 0.5; cz < z1 - 0.4; cz += 1.0) {
    const cr = new THREE.TorusGeometry(0.09, 0.014, 5, 10);
    cr.rotateY(Math.PI / 2);
    cr.translate(cx, p.crownY + 0.29, cz);
    brassG.push(cr);
  }
  for (const fz of [z0, z1]) {
    const fin = new THREE.SphereGeometry(0.11, 10, 8);
    fin.translate(cx, p.crownY + 0.38, fz);
    brassG.push(fin);
  }
  const vGlass = arcSheet(arcCy, R + 0.06, -thMax, thMax, 28, z0 - 0.12, z1 + 0.12);
  vGlass.translate(cx, 0, 0);
  glassG.push(vGlass);

  // --------------------------------------------------------------------------- Interior Pendants (opal globes / green shades)
  for (let b = 0; b < p.bays; b++) {
    const pz = z0 + (b + 0.5) * bayLen;
    const dropY = 3.82;
    brassG.push(box(cx - 0.018, cx + 0.018, dropY + 0.2, p.crownY, pz - 0.018, pz + 0.018));
    brassG.push(zCylinder(0.12, 0.05, cx, p.crownY - 0.05, pz, 12));
    if (sunlit) {
      const globe = new THREE.SphereGeometry(0.22, 14, 10);
      globe.translate(cx, dropY, pz);
      opalG.push(globe);
      brassG.push(box(cx - 0.1, cx + 0.1, dropY + 0.2, dropY + 0.26, pz - 0.1, pz + 0.1));
    } else {
      const shade = new THREE.ConeGeometry(0.32, 0.22, 16, 1, true);
      shade.translate(cx, dropY + 0.08, pz);
      shadeG.push(shade);
      const bulb = new THREE.SphereGeometry(0.13, 12, 8);
      bulb.translate(cx, dropY - 0.02, pz);
      opalG.push(bulb);
    }
  }

  // --------------------------------------------------------------------------- Framed Route Map / Sleeper Network Diagram (East bay 1)
  const mapZ = z0 + 1.5 * bayLen;
  const mapX = cx + hw - p.wallThickness - 0.08;
  const mw = 2.6;
  const mh = 1.62;
  const mcY = 2.02;
  woodG.push(box(mapX - 0.08, mapX + 0.04, mcY - mh / 2 - 0.12, mcY + mh / 2 + 0.12, mapZ - mw / 2 - 0.12, mapZ + mw / 2 + 0.12));
  brassG.push(box(mapX - 0.095, mapX - 0.06, mcY - mh / 2 - 0.04, mcY + mh / 2 + 0.04, mapZ - mw / 2 - 0.04, mapZ + mw / 2 + 0.04));
  const mapFace = new THREE.PlaneGeometry(mw, mh);
  mapFace.rotateY(-Math.PI / 2);
  mapFace.translate(mapX - 0.10, mcY, mapZ);
  mapG.push(plain(mapFace));

  brassG.push(box(mapX - 0.26, mapX - 0.14, mcY + mh / 2 + 0.15, mcY + mh / 2 + 0.22, mapZ - 0.55, mapZ + 0.55));
  opalG.push(box(mapX - 0.24, mapX - 0.16, mcY + mh / 2 + 0.13, mcY + mh / 2 + 0.16, mapZ - 0.48, mapZ + 0.48));

  // --------------------------------------------------------------------------- Frozen 6:47 Interior Brass Wall Clock
  const clkX = cx - iw + 0.36;
  const clkZ = z0 + 2.5 * bayLen;
  const clkY = 2.95;
  brassG.push(zCylinder(0.36, 0.14, clkX, clkY, clkZ, 24));
  const dialF = new THREE.CircleGeometry(0.31, 24);
  dialF.rotateY(Math.PI);
  dialF.translate(clkX, clkY, clkZ - 0.08);
  clockG.push(plain(dialF));
  const dialB = new THREE.CircleGeometry(0.31, 24);
  dialB.translate(clkX, clkY, clkZ + 0.08);
  clockG.push(plain(dialB));

  // --------------------------------------------------------------------------- Materials & Meshes (lifted sheen, zero black crush!)
  const frameMat = sunlit
    ? new THREE.MeshStandardMaterial({
        name: 'pavSunlitFrame',
        color: new THREE.Color(0x4b4032),
        metalness: 0.72,
        roughness: 0.34,
        envMapIntensity: 1.25,
      })
    : new THREE.MeshStandardMaterial({
        name: 'pavSleeperIron',
        color: new THREE.Color(0x42564c),
        metalness: 0.72,
        roughness: 0.34,
        envMapIntensity: 1.40,
      });

  const wainscotTex = sunlit
    ? makeCalmStoneTexture([232, 220, 198], [186, 168, 138], 0.16, aniso)
    : makeCalmStoneTexture([42, 74, 60], [102, 136, 114], 0.14, aniso);

  const wainscotMat = new THREE.MeshStandardMaterial({
    name: sunlit ? 'pavSunlitLimestone' : 'pavSleeperVerde',
    map: wainscotTex,
    roughness: sunlit ? 0.44 : 0.22,
    metalness: 0.0,
    envMapIntensity: sunlit ? 0.80 : 1.18,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    name: 'pavBrass',
    color: new THREE.Color(0xcfa65a),
    metalness: 0.92,
    roughness: 0.26,
    envMapIntensity: 1.38,
  });

  const woodMat = sunlit
    ? new THREE.MeshStandardMaterial({
        name: 'pavWalnut',
        map: ctx.materials.get('wood').map,
        color: new THREE.Color(0x885c3a),
        roughness: 0.42,
        metalness: 0.0,
      })
    : new THREE.MeshStandardMaterial({
        name: 'pavMahogany',
        map: ctx.materials.get('wood').map,
        color: new THREE.Color(0x6e3224),
        roughness: 0.34,
        metalness: 0.0,
      });

  const glassMat = ctx.materials.get('glass').clone();
  glassMat.name = sunlit ? 'pavSunlitGlass' : 'pavSleeperGlass';
  glassMat.side = THREE.DoubleSide;
  glassMat.color.set(sunlit ? 0xf8f0dc : 0xffdfad);
  glassMat.opacity = sunlit ? 0.18 : 0.28;
  glassMat.roughness = 0.08;
  glassMat.emissive = new THREE.Color(sunlit ? 0x000000 : 0x5c3614);
  glassMat.emissiveIntensity = sunlit ? 0.0 : 0.28;

  const opalMat = new THREE.MeshStandardMaterial({
    name: 'pavOpal',
    color: 0xfff1d6,
    emissive: 0xffc67c,
    emissiveIntensity: sunlit ? 1.7 : 2.3,
    roughness: 0.32,
  });

  const shadeMat = new THREE.MeshStandardMaterial({
    name: 'pavGreenShade',
    color: 0x155138,
    roughness: 0.24,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });

  const headerTex = makeHeaderTexture(p.title, sunlit ? 'PLATFORMS 1 & 2' : 'PLATFORMS 3 & 4', p.theme, aniso);
  const headerMat = new THREE.MeshStandardMaterial({
    name: `${p.id}Header`,
    map: headerTex,
    emissiveMap: headerTex,
    emissive: 0xfff0d0,
    emissiveIntensity: 0.20,
    roughness: 0.38,
  });

  const mapTex = makeRouteMapTexture(p.theme, aniso);
  const mapMat = new THREE.MeshStandardMaterial({
    name: `${p.id}Map`,
    map: mapTex,
    emissiveMap: mapTex,
    emissive: sunlit ? 0xfff2d6 : 0xffe4b8,
    // Fix Conservatory A blown-white map! Keep sunlit emissive tiny (0.02); boost sleeper diagram to 0.58.
    emissiveIntensity: sunlit ? 0.02 : 0.58,
    roughness: sunlit ? 0.58 : 0.36,
  });

  const clockTex = makeClockDial(aniso);
  const clockMat = new THREE.MeshStandardMaterial({
    name: `${p.id}Clock`,
    map: clockTex,
    emissiveMap: clockTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.16,
    roughness: 0.36,
  });

  const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, receive: boolean, renderOrder = 0): void => {
    const m = mesh(weld(geo), mat, cast, receive);
    if (!cast) m.userData.noShadow = true;
    if (renderOrder) m.renderOrder = renderOrder;
    grp.add(m);
  };
  addPart(finish(ctx, frameG, 'castIron'), frameMat, true, true);
  addPart(finish(ctx, brassG, 'brass'), brassMat, false, true);
  addPart(finish(ctx, wainscotG, 'wallStone'), wainscotMat, true, true);
  addPart(finish(ctx, woodG, 'wood'), woodMat, false, true);
  addPart(mergeSimple(glassG), glassMat, false, false, 2);
  addPart(mergeSimple(opalG), opalMat, false, false);
  if (shadeG.length > 0) addPart(mergeSimple(shadeG), shadeMat, false, false);
  addPart(mergeSimple(headerG), headerMat, false, true);
  addPart(mergeSimple(mapG), mapMat, false, true);
  addPart(mergeSimple(clockG), clockMat, false, false);

  return grp;
}

export function buildGrandPavilions(ctx: BuildContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'grandWaitingPavilions';
  const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  for (const p of GRAND_PAVILIONS) {
    root.add(buildOnePavilion(ctx, p, aniso));
  }
  return root;
}
