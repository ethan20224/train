import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext } from '../../../core/types';
import { arcSheet, beam, box, finish, ironPaint, mesh, plain, zCylinder } from '../common';
import { GRAND_PAVILIONS, type GrandPavilionDef } from './grandData';

/**
 * Two asymmetrical walk-through glass-and-iron Beaux-Arts waiting pavilions (Restored Grandeur):
 * - Island A ("Sunlit Conservatory Waiting Pavilion", z 146..168): cream limestone wainscot,
 *   bronze-and-iron arched pilasters, vaulted clear skylight glass roof, opal pendants, tufted
 *   cognac leather banquettes, frozen 6:47 brass wall clock, and illuminated Continental Route Map.
 * - Island C ("Overnight Sleeper Waiting Room", z 292..314): deep green-black iron & verde-marble
 *   wainscot, glazed multi-pane transom walls glowing warmly, rich mahogany paneling, oxblood
 *   velvet banquettes, wall sconces, green-shaded lamps, and framed Sleeper Network Diagram.
 *
 * Both leave >= 3.0 m clear open arched walk-through centre aisles. Zero new real Three.js lights.
 */

function mergeSimple(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(gs.map(plain), false);
  if (!m) throw new Error('grandPlatforms/pavilions: merge failed');
  m.computeBoundingSphere();
  return m;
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
  g.fillText(title, c.width / 2, 68);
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
    bg.addColorStop(0, '#f4ead2');
    bg.addColorStop(1, '#dfd0af');
  } else {
    bg.addColorStop(0, '#132830');
    bg.addColorStop(1, '#09141a');
  }
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  const ink = theme === 'sunlit' ? '#242018' : '#efe3c6';
  const gold = theme === 'sunlit' ? '#8c6222' : '#d8ae58';
  const grid = theme === 'sunlit' ? 'rgba(90,72,44,0.12)' : 'rgba(216,174,88,0.12)';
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
  g.lineWidth = 6;
  g.strokeRect(18, 18, W - 36, H - 36);
  g.lineWidth = 2;
  g.strokeRect(30, 30, W - 60, H - 60);

  g.textAlign = 'center';
  g.fillStyle = ink;
  g.font = '700 34px Didot, "Bodoni 72", Georgia, serif';
  g.fillText(theme === 'sunlit' ? 'CONTINENTAL EXPRESS SYSTEM' : 'OVERNIGHT SLEEPER NETWORK', W / 2, 68);

  // Stylized rail lines + stations
  const lines =
    theme === 'sunlit'
      ? [
          { color: '#9c2c24', pts: [[130, 390], [310, 340], [512, 310], [720, 265], [890, 200]] },
          { color: '#1b5040', pts: [[160, 220], [360, 260], [512, 310], [690, 385], [880, 445]] },
          { color: '#b47f2a', pts: [[240, 495], [390, 415], [512, 310], [625, 195], [790, 150]] },
        ]
      : [
          { color: '#e6b252', pts: [[120, 420], [300, 370], [512, 315], [715, 250], [900, 175]] },
          { color: '#d06a48', pts: [[155, 190], [340, 255], [512, 315], [685, 390], [875, 470]] },
          { color: '#78b0a8', pts: [[220, 505], [400, 430], [512, 315], [640, 210], [810, 145]] },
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
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    ln.pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x!, y!) : g.lineTo(x!, y!)));
    g.stroke();
  }

  for (const [x, y, label] of stations) {
    const hero = label === 'GRAND MERIDIAN';
    g.fillStyle = hero ? gold : theme === 'sunlit' ? '#f4ead2' : '#0f2028';
    g.strokeStyle = ink;
    g.lineWidth = hero ? 5 : 3;
    g.beginPath();
    g.arc(x, y, hero ? 14 : 9, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.fillStyle = ink;
    g.font = hero ? '700 21px Didot, Georgia, serif' : '600 17px Didot, Georgia, serif';
    g.fillText(label, x, y + (hero ? -24 : 26));
  }

  g.fillStyle = gold;
  g.font = 'italic 20px Georgia, serif';
  g.fillText(
    theme === 'sunlit' ? 'Daily Daylight Express Service · Departs Platforms 1 & 2' : 'Sleeping Car & Royal Mail Service · Departs Platforms 3 & 4',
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

  // Material bags
  const frameG: THREE.BufferGeometry[] = [];
  const brassG: THREE.BufferGeometry[] = [];
  const wainscotG: THREE.BufferGeometry[] = [];
  const woodG: THREE.BufferGeometry[] = [];
  const cushionG: THREE.BufferGeometry[] = [];
  const glassG: THREE.BufferGeometry[] = [];
  const opalG: THREE.BufferGeometry[] = [];
  const shadeG: THREE.BufferGeometry[] = [];
  const headerG: THREE.BufferGeometry[] = [];
  const mapG: THREE.BufferGeometry[] = [];
  const clockG: THREE.BufferGeometry[] = [];

  const wallY = sunlit ? 0.88 : 1.04;
  const z0 = p.zMin;
  const z1 = p.zMax;

  // Vaulted barrel skylight roof profile (circular arc passing through (+-hw, eavesY) and (0, crownY))
  const rise = p.crownY - p.eavesY;
  const R = (hw * hw + rise * rise) / (2 * rise);
  const arcCy = p.crownY - R;
  const thMax = Math.asin(hw / R);
  const archPt = (th: number, rOff = 0): [number, number] => [cx + (R + rOff) * Math.sin(th), arcCy + (R + rOff) * Math.cos(th)];

  // --------------------------------------------------------------------------- Side walls, pilasters & arched transom glazing
  for (const s of [-1, 1] as const) {
    const outerX = cx + s * hw;
    const innerX = cx + s * (hw - p.wallThickness);
    const xLo = Math.min(outerX, innerX);
    const xHi = Math.max(outerX, innerX);

    // Base plinth shoe & moulded wainscot wall running the full length
    wainscotG.push(box(xLo - 0.04, xHi + 0.04, 0, 0.18, z0, z1));
    wainscotG.push(box(xLo, xHi, 0.18, wallY - 0.09, z0, z1));
    // Sill cornice cap
    wainscotG.push(box(xLo - 0.05, xHi + 0.05, wallY - 0.09, wallY + 0.01, z0 - 0.04, z1 + 0.04));
    brassG.push(box(xLo - 0.06, xHi + 0.06, wallY - 0.12, wallY - 0.09, z0, z1));

    // Interior warm wood wainscoting liner (mahogany in Sleeper C, walnut backing in Conservatory A)
    const linerX = s < 0 ? xHi : xLo - 0.04;
    woodG.push(box(linerX, linerX + 0.04, 0.18, wallY - 0.09, z0 + 0.35, z1 - 0.35));

    // Structural bay pilasters & multi-pane glazed transom windows
    for (let b = 0; b <= p.bays; b++) {
      const z = z0 + b * bayLen;
      const pilW = b === 0 || b === p.bays ? 0.56 : 0.36;
      const pz0 = Math.max(z0, z - pilW / 2);
      const pz1 = Math.min(z1, z + pilW / 2);
      frameG.push(box(xLo - 0.06, xHi + 0.06, 0.0, p.eavesY, pz0, pz1));
      brassG.push(box(xLo - 0.08, xHi + 0.08, wallY + 0.02, wallY + 0.1, pz0 - 0.02, pz1 + 0.02));
      brassG.push(box(xLo - 0.08, xHi + 0.08, p.eavesY - 0.22, p.eavesY - 0.12, pz0 - 0.02, pz1 + 0.02));

      // Arched interior sconce on interior face of intermediate pilasters
      if (b > 0 && b < p.bays) {
        const sx = s < 0 ? xHi + 0.1 : xLo - 0.1;
        brassG.push(box(sx - 0.04, sx + 0.04, 2.05, 2.28, z - 0.05, z + 0.05));
        const sg = new THREE.SphereGeometry(0.11, 10, 8);
        sg.translate(sx + (s < 0 ? 0.09 : -0.09), 2.34, z);
        opalG.push(sg);
      }

      if (b < p.bays) {
        const bz0 = z + pilW / 2;
        const bz1 = z + bayLen - pilW / 2;
        // Glazed pane along wall centerline
        const midX = (xLo + xHi) / 2;
        const pane = new THREE.PlaneGeometry(bz1 - bz0, p.eavesY - wallY - 0.24);
        pane.rotateY(Math.PI / 2);
        pane.translate(midX, wallY + 0.01 + (p.eavesY - wallY - 0.24) / 2, (bz0 + bz1) / 2);
        glassG.push(pane);

        // Multi-pane iron mullions (vertical + horizontal transom bar)
        const nVert = sunlit ? 3 : 4;
        for (let mv = 1; mv < nVert; mv++) {
          const mz = bz0 + ((bz1 - bz0) * mv) / nVert;
          frameG.push(box(midX - 0.03, midX + 0.03, wallY + 0.01, p.eavesY - 0.24, mz - 0.025, mz + 0.025));
        }
        const transY = sunlit ? p.eavesY - 0.78 : p.eavesY - 0.92;
        frameG.push(box(midX - 0.035, midX + 0.035, transY - 0.03, transY + 0.03, bz0, bz1));
        if (!sunlit) {
          // Sleeper extra horizontal muntin for lantern-like Victorian window rhythm
          const midY = (wallY + transY) / 2;
          frameG.push(box(midX - 0.025, midX + 0.025, midY - 0.02, midY + 0.02, bz0, bz1));
        }
      }
    }

    // Eaves cornice beam running full length
    frameG.push(box(xLo - 0.14, xHi + 0.14, p.eavesY - 0.18, p.eavesY + 0.16, z0 - 0.22, z1 + 0.22));
    brassG.push(box(xLo - 0.18, xHi + 0.18, p.eavesY + 0.14, p.eavesY + 0.19, z0 - 0.24, z1 + 0.24));

    // Built-in side banquettes (tucked cleanly inside bays 1 and 2, keeping aisle wide open >= 3.0 m!)
    for (const bIdx of [0, 1, 2, 3]) {
      const bz0 = z0 + bIdx * bayLen + 0.65;
      const bz1 = z0 + (bIdx + 1) * bayLen - 0.65;
      // Leave bay 2 east side free of bench for the framed Route Map viewing recess!
      if (s === 1 && bIdx === 1) continue;
      const backX = s < 0 ? xHi + 0.04 : xLo - 0.04;
      const frontX = s < 0 ? backX + p.banquetteDepth : backX - p.banquetteDepth;
      const bLo = Math.min(backX, frontX);
      const bHi = Math.max(backX, frontX);
      // Walnut plinth base
      woodG.push(box(bLo, bHi, 0, 0.36, bz0, bz1));
      // Plush seat cushion & angled backrest cushion
      cushionG.push(box(bLo + (s < 0 ? 0 : 0.02), bHi - (s < 0 ? 0.02 : 0), 0.36, 0.49, bz0 + 0.02, bz1 - 0.02));
      cushionG.push(box(s < 0 ? backX : backX - 0.13, s < 0 ? backX + 0.13 : backX, 0.49, 0.96, bz0 + 0.02, bz1 - 0.02));
      // Carved walnut armrests dividing each banquette into generous seats
      for (const az of [bz0, (bz0 + bz1) / 2, bz1]) {
        woodG.push(box(bLo, bHi, 0.36, 0.68, az - 0.04, az + 0.04));
        brassG.push(box(bLo, bHi, 0.68, 0.70, az - 0.045, az + 0.045));
      }
    }
  }

  // --------------------------------------------------------------------------- Open Walk-Through Arched End Portals (south & north)
  for (const ez of [z0, z1] as const) {
    const outSign = ez === z0 ? -1 : 1;
    // Deep paired jamb piers flanking the 3.8 m wide open aisle
    for (const s of [-1, 1] as const) {
      const px0 = cx + s * iw;
      const px1 = cx + s * hw;
      wainscotG.push(box(Math.min(px0, px1) - 0.04, Math.max(px0, px1) + 0.04, 0, wallY, ez - 0.24, ez + 0.24));
      frameG.push(box(Math.min(px0, px1) - 0.02, Math.max(px0, px1) + 0.02, wallY, p.eavesY, ez - 0.22, ez + 0.22));
      brassG.push(box(Math.min(px0, px1) - 0.06, Math.max(px0, px1) + 0.06, wallY, wallY + 0.09, ez - 0.26, ez + 0.26));
    }

    // Semicircular iron & brass arch framing the open barrel vault end
    const segs = 16;
    for (let i = 0; i < segs; i++) {
      const a0 = -thMax + (2 * thMax * i) / segs;
      const a1 = -thMax + (2 * thMax * (i + 1)) / segs;
      frameG.push(beam(archPt(a0, 0), archPt(a1, 0), 0.26, 0.36, ez));
      brassG.push(beam(archPt(a0, -0.14), archPt(a1, -0.14), 0.055, 0.40, ez));
    }
    // Keystone boss at crown
    brassG.push(box(cx - 0.18, cx + 0.18, p.crownY - 0.22, p.crownY + 0.18, ez - 0.26, ez + 0.26));

    // Suspended Beaux-Arts enamel frieze header spanning the portal at eaves height
    const hz = ez + outSign * 0.22;
    const hZ0 = Math.min(ez - 0.09, hz + outSign * 0.05);
    const hZ1 = Math.max(ez + 0.09, hz + outSign * 0.05);
    const bZ0 = Math.min(ez - 0.12, hz + outSign * 0.08);
    const bZ1 = Math.max(ez + 0.12, hz + outSign * 0.08);
    frameG.push(box(cx - iw - 0.1, cx + iw + 0.1, p.eavesY - 0.16, p.eavesY + 0.42, hZ0, hZ1));
    brassG.push(box(cx - iw - 0.12, cx + iw + 0.12, p.eavesY + 0.42, p.eavesY + 0.47, bZ0, bZ1));
    const hPlane = new THREE.PlaneGeometry(3.45, 0.52);
    if (outSign < 0) hPlane.rotateY(Math.PI);
    hPlane.translate(cx, p.eavesY + 0.13, hz + outSign * 0.06);
    headerG.push(plain(hPlane));
  }

  // --------------------------------------------------------------------------- Vaulted Glass Skylight Roof & Iron Ribs
  for (let b = 0; b <= p.bays; b++) {
    const z = z0 + b * bayLen;
    const segs = 14;
    for (let i = 0; i < segs; i++) {
      const a0 = -thMax + (2 * thMax * i) / segs;
      const a1 = -thMax + (2 * thMax * (i + 1)) / segs;
      frameG.push(beam(archPt(a0, -0.04), archPt(a1, -0.04), 0.16, 0.22, z));
    }
    // Delicate horizontal tie rod across the aisle at eaves level (keeps full 3.65 m headroom!)
    brassG.push(box(cx - hw + 0.12, cx + hw - 0.12, p.eavesY - 0.04, p.eavesY + 0.02, z - 0.02, z + 0.02));
  }
  // Longitudinal purlins & ornamental bronze ridge crest
  for (const frac of [-0.66, -0.33, 0.0, 0.33, 0.66]) {
    const [px, py] = archPt(frac * thMax, 0.02);
    frameG.push(box(px - 0.05, px + 0.05, py - 0.06, py + 0.06, z0 - 0.15, z1 + 0.15));
  }
  brassG.push(box(cx - 0.08, cx + 0.08, p.crownY + 0.08, p.crownY + 0.28, z0 - 0.18, z1 + 0.18));
  for (const fz of [z0, z1]) {
    const fin = new THREE.SphereGeometry(0.11, 10, 8);
    fin.translate(cx, p.crownY + 0.36, fz);
    brassG.push(fin);
  }
  // Curved glass vault sheet (no shadow casting so sunlight streams right through!)
  const vGlass = arcSheet(arcCy, R + 0.06, -thMax, thMax, 24, z0 - 0.12, z1 + 0.12);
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
      // Classic green-enamel domed station shade with warm inner opal globe
      const shade = new THREE.ConeGeometry(0.32, 0.22, 16, 1, true);
      shade.translate(cx, dropY + 0.08, pz);
      shadeG.push(shade);
      const bulb = new THREE.SphereGeometry(0.13, 12, 8);
      bulb.translate(cx, dropY - 0.02, pz);
      opalG.push(bulb);
    }
  }

  // --------------------------------------------------------------------------- Framed Route Map / Sleeper Network Diagram (East interior bay 1)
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

  // Brass picture light bar above map
  brassG.push(box(mapX - 0.26, mapX - 0.14, mcY + mh / 2 + 0.15, mcY + mh / 2 + 0.22, mapZ - 0.55, mapZ + 0.55));
  opalG.push(box(mapX - 0.24, mapX - 0.16, mcY + mh / 2 + 0.13, mcY + mh / 2 + 0.16, mapZ - 0.48, mapZ + 0.48));

  // --------------------------------------------------------------------------- Frozen 6:47 Interior Brass Wall Clock (West interior pier facing south)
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

  // --------------------------------------------------------------------------- Materials & Meshes
  const frameMat = sunlit
    ? new THREE.MeshStandardMaterial({
        name: 'pavSunlitFrame',
        color: new THREE.Color(0x3a3228),
        metalness: 0.72,
        roughness: 0.42,
        envMapIntensity: 1.0,
      })
    : ironPaint(ctx);

  const wainscotMat = sunlit
    ? new THREE.MeshStandardMaterial({
        name: 'pavSunlitLimestone',
        map: ctx.materials.get('wallStone').map,
        color: new THREE.Color(0xf0e3cb),
        roughness: 0.56,
        metalness: 0.0,
        envMapIntensity: 0.65,
      })
    : new THREE.MeshStandardMaterial({
        name: 'pavSleeperVerde',
        color: new THREE.Color(0x1b3329),
        roughness: 0.24,
        metalness: 0.0,
        envMapIntensity: 0.95,
      });

  const woodMat = sunlit
    ? new THREE.MeshStandardMaterial({
        name: 'pavWalnut',
        map: ctx.materials.get('wood').map,
        color: new THREE.Color(0x7c5032),
        roughness: 0.46,
        metalness: 0.0,
      })
    : new THREE.MeshStandardMaterial({
        name: 'pavMahogany',
        map: ctx.materials.get('wood').map,
        color: new THREE.Color(0x522118),
        roughness: 0.36,
        metalness: 0.0,
      });

  const cushionMat = sunlit
    ? new THREE.MeshStandardMaterial({
        name: 'pavCognacLeather',
        color: new THREE.Color(0x8c4e2a),
        roughness: 0.54,
        metalness: 0.0,
      })
    : new THREE.MeshPhysicalMaterial({
        name: 'pavOxbloodVelvet',
        color: new THREE.Color(0x56161c),
        roughness: 0.85,
        metalness: 0.0,
        sheen: 0.7,
        sheenColor: new THREE.Color(0x9a3038),
      });

  const glassMat = ctx.materials.get('glass').clone();
  glassMat.name = sunlit ? 'pavSunlitGlass' : 'pavSleeperGlass';
  glassMat.side = THREE.DoubleSide;
  glassMat.color.set(sunlit ? 0xf8f0dc : 0xffdfad);
  glassMat.opacity = sunlit ? 0.22 : 0.34;
  glassMat.roughness = 0.1;
  glassMat.emissive = new THREE.Color(sunlit ? 0x000000 : 0x5c3614);
  glassMat.emissiveIntensity = sunlit ? 0.0 : 0.35;

  const opalMat = new THREE.MeshStandardMaterial({
    name: 'pavOpal',
    color: 0xfff1d6,
    emissive: 0xffc67c,
    emissiveIntensity: sunlit ? 1.8 : 2.3,
    roughness: 0.32,
  });

  const shadeMat = new THREE.MeshStandardMaterial({
    name: 'pavGreenShade',
    color: 0x155138,
    roughness: 0.26,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });

  const headerTex = makeHeaderTexture(p.title, sunlit ? 'PLATFORMS 1 & 2' : 'PLATFORMS 3 & 4', p.theme, aniso);
  const headerMat = new THREE.MeshStandardMaterial({
    name: `${p.id}Header`,
    map: headerTex,
    emissiveMap: headerTex,
    emissive: 0xfff0d0,
    emissiveIntensity: 0.22,
    roughness: 0.4,
  });

  const mapTex = makeRouteMapTexture(p.theme, aniso);
  const mapMat = new THREE.MeshStandardMaterial({
    name: `${p.id}Map`,
    map: mapTex,
    emissiveMap: mapTex,
    emissive: sunlit ? 0xfff6e2 : 0xffe4b8,
    emissiveIntensity: sunlit ? 0.28 : 0.48,
    roughness: 0.38,
  });

  const clockTex = makeClockDial(aniso);
  const clockMat = new THREE.MeshStandardMaterial({
    name: `${p.id}Clock`,
    map: clockTex,
    emissiveMap: clockTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.16,
    roughness: 0.38,
  });

  grp.add(mesh(finish(ctx, frameG, 'castIron'), frameMat, true, true));
  grp.add(mesh(finish(ctx, brassG, 'brass'), ctx.materials.get('brass'), true, true));
  grp.add(mesh(finish(ctx, wainscotG, 'wallStone'), wainscotMat, true, true));
  grp.add(mesh(finish(ctx, woodG, 'wood'), woodMat, true, true));
  grp.add(mesh(mergeSimple(cushionG), cushionMat, true, true));
  const glMesh = mesh(mergeSimple(glassG), glassMat, false, false);
  glMesh.renderOrder = 2;
  grp.add(glMesh);
  grp.add(mesh(mergeSimple(opalG), opalMat, false, false));
  if (shadeG.length > 0) grp.add(mesh(mergeSimple(shadeG), shadeMat, true, false));
  grp.add(mesh(mergeSimple(headerG), headerMat, false, true));
  grp.add(mesh(mergeSimple(mapG), mapMat, false, true));
  grp.add(mesh(mergeSimple(clockG), clockMat, false, false));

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
