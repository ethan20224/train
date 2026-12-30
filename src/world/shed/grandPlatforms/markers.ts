import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext } from '../../../core/types';
import { weld } from '../../../core/farm/weld';
import { finish, mesh, plain, T } from '../common';
import { RangeCuller, type PackedSpan } from '../portalCull';
import { GRAND_CARRIAGE_MARKERS, GRAND_MARKER_GEOM } from './grandData';

/**
 * Carriage-zone overhead Beaux-Arts markers along FW & FE (Round 2):
 * Replaces raw grey concrete blocks with sculpted multi-stepped cast-iron & brass
 * octagonal pedestal bases and lifts cast-iron sheen so brackets catch golden highlights.
 */

const COLS = 2;
const ROWS = 6;
const CELL_W = 1024;
const CELL_H = 256;

function makeMarkerAtlas(aniso: number): THREE.CanvasTexture {
  // 1024x768 (512x128 per plaque, >260 px/m at 3 m height) via 0.5x scale saves 12.6 MB VRAM with identical layout.
  const c = document.createElement('canvas');
  c.width = (COLS * CELL_W) >> 1;
  c.height = (ROWS * CELL_H) >> 1;
  const g = c.getContext('2d');
  if (!g) throw new Error('grandPlatforms/markers: 2d canvas unavailable');
  g.scale(0.5, 0.5);

  GRAND_CARRIAGE_MARKERS.forEach((m, idx) => {
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const x0 = col * CELL_W;
    const y0 = row * CELL_H;

    const bg = g.createLinearGradient(0, y0, 0, y0 + CELL_H);
    bg.addColorStop(0, '#122923');
    bg.addColorStop(0.5, '#0b1b17');
    bg.addColorStop(1, '#081310');
    g.fillStyle = bg;
    g.fillRect(x0, y0, CELL_W, CELL_H);

    g.strokeStyle = '#d4a64c';
    g.lineWidth = 7;
    g.strokeRect(x0 + 16, y0 + 16, CELL_W - 32, CELL_H - 32);
    g.lineWidth = 2.5;
    g.strokeRect(x0 + 30, y0 + 30, CELL_W - 60, CELL_H - 60);

    g.fillStyle = '#d4a64c';
    for (const [cx, cy] of [
      [16, 16],
      [CELL_W - 16, 16],
      [16, CELL_H - 16],
      [CELL_W - 16, CELL_H - 16],
    ] as const) {
      g.beginPath();
      g.arc(x0 + cx, y0 + cy, 11, 0, Math.PI * 2);
      g.fill();
    }

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#cfa049';
    g.font = '600 24px Didot, "Bodoni 72", Georgia, serif';
    g.fillText('F L A G S H I P   ·   B O A R D I N G   Z O N E', x0 + CELL_W / 2, y0 + 66);

    let size = 76;
    const setFont = (): void => {
      g.font = `700 ${size}px Didot, "Bodoni 72", Georgia, serif`;
    };
    setFont();
    while (g.measureText(m.label).width > CELL_W - 130 && size > 42) {
      size -= 2;
      setFont();
    }
    g.fillStyle = 'rgba(0,0,0,0.65)';
    g.fillText(m.label, x0 + CELL_W / 2 + 2, y0 + 150 + 2);
    g.fillStyle = '#f5ebd1';
    g.fillText(m.label, x0 + CELL_W / 2, y0 + 150);

    const lx = x0 + CELL_W / 2;
    const ly = y0 + 206;
    g.fillStyle = '#c89b44';
    g.fillRect(x0 + 120, ly - 1.5, CELL_W / 2 - 140, 3);
    g.fillRect(lx + 20, ly - 1.5, CELL_W / 2 - 140, 3);
    g.beginPath();
    g.moveTo(lx, ly - 8);
    g.lineTo(lx + 9, ly);
    g.lineTo(lx, ly + 8);
    g.lineTo(lx - 9, ly);
    g.closePath();
    g.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function plaqueFace(w: number, h: number, idx: number, faceSign: 1 | -1): THREE.BufferGeometry {
  const col = idx % COLS;
  const row = Math.floor(idx / COLS);
  const p = new THREE.PlaneGeometry(w, h);
  const uv = p.getAttribute('uv');
  const u0 = col / COLS;
  const u1 = (col + 1) / COLS;
  const vTop = 1 - row / ROWS;
  const vBot = 1 - (row + 1) / ROWS;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), vBot + uv.getY(i) * (vTop - vBot));
  }
  if (faceSign < 0) p.rotateY(Math.PI);
  p.translate(0, 0, faceSign * 0.028);
  return plain(p);
}

function buildBox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** Build scrolled iron/brass cantilevered post geometry with sculpted cast-iron pedestal base. */
function buildBracketParts(): { iron: THREE.BufferGeometry[]; brass: THREE.BufferGeometry[] } {
  const G = GRAND_MARKER_GEOM;
  const armLen = G.postAbsX - G.signAbsX + G.signWidth / 2 + 0.14;
  const signMidLocalX = G.postAbsX - G.signAbsX;
  const iron: THREE.BufferGeometry[] = [];
  const brass: THREE.BufferGeometry[] = [];

  // Sculpted Beaux-Arts octagonal cast-iron & brass pedestal base (replaces raw grey concrete block!)
  const baseProf: [number, number][] = [
    [0.001, 0], [0.22, 0], [0.22, 0.05], [0.185, 0.09], [0.15, 0.14],
    [0.14, 0.36], [0.16, 0.40], [0.125, 0.46], [0.095, 0.56], [0.072, 0.68], [0.068, 0.72], [0.001, 0.72],
  ];
  iron.push(new THREE.LatheGeometry(baseProf.map(([r, y]) => new THREE.Vector2(r, y)), 8));
  const footCollar = new THREE.CylinderGeometry(0.155, 0.175, 0.045, 8);
  footCollar.translate(0, 0.39, 0);
  brass.push(footCollar);
  const footBaseRing = new THREE.CylinderGeometry(0.20, 0.215, 0.03, 8);
  footBaseRing.translate(0, 0.065, 0);
  brass.push(footBaseRing);

  // Tapered cast-iron post shaft
  const shaft = new THREE.CylinderGeometry(0.042, 0.066, G.topBracketY - 0.68, 12);
  shaft.translate(0, 0.70 + (G.topBracketY - 0.70) / 2, 0);
  iron.push(shaft);
  const collar1 = new THREE.CylinderGeometry(0.074, 0.074, 0.055, 12);
  collar1.translate(0, 1.15, 0);
  brass.push(collar1);
  const collar2 = new THREE.CylinderGeometry(0.064, 0.064, 0.055, 12);
  collar2.translate(0, G.topBracketY - 0.65, 0);
  brass.push(collar2);

  // Brass acorn finial atop post
  const finial = new THREE.SphereGeometry(0.068, 12, 8);
  finial.scale(1, 1.3, 1);
  finial.translate(0, G.topBracketY + 0.16, 0);
  brass.push(finial);
  const cap = new THREE.CylinderGeometry(0.075, 0.09, 0.06, 12);
  cap.translate(0, G.topBracketY + 0.04, 0);
  brass.push(cap);

  // Horizontal cantilevered arm
  iron.push(buildBox(-0.04, armLen, G.topBracketY - 0.045, G.topBracketY + 0.045, -0.04, 0.04));
  brass.push(buildBox(armLen - 0.03, armLen + 0.08, G.topBracketY - 0.05, G.topBracketY + 0.05, -0.05, 0.05));
  const tipBall = new THREE.SphereGeometry(0.052, 10, 8);
  tipBall.translate(armLen + 0.09, G.topBracketY, 0);
  brass.push(tipBall);

  // Curved wrought-iron diagonal scroll brace
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.04, G.topBracketY - 0.88, 0),
    new THREE.Vector3(0.32, G.topBracketY - 0.68, 0),
    new THREE.Vector3(0.75, G.topBracketY - 0.25, 0),
    new THREE.Vector3(1.18, G.topBracketY - 0.03, 0),
  ]);
  iron.push(new THREE.TubeGeometry(curve, 16, 0.024, 6, false));

  const ring = new THREE.TorusGeometry(0.16, 0.015, 6, 16);
  ring.translate(0.28, G.topBracketY - 0.28, 0);
  brass.push(ring);

  const topBezelY = G.signBottomY + G.signHeight + 0.03;
  for (const dx of [-G.signWidth * 0.34, G.signWidth * 0.34]) {
    const rod = new THREE.CylinderGeometry(0.014, 0.014, G.topBracketY - topBezelY, 8);
    rod.translate(signMidLocalX + dx, (G.topBracketY + topBezelY) / 2, 0);
    brass.push(rod);
  }

  iron.push(
    buildBox(
      signMidLocalX - G.signWidth / 2 - 0.03,
      signMidLocalX + G.signWidth / 2 + 0.03,
      G.signBottomY - 0.03,
      G.signBottomY + G.signHeight + 0.03,
      -0.024,
      0.024,
    ),
  );
  brass.push(
    buildBox(
      signMidLocalX - G.signWidth / 2 - 0.045,
      signMidLocalX + G.signWidth / 2 + 0.045,
      G.signBottomY + G.signHeight + 0.02,
      G.signBottomY + G.signHeight + 0.055,
      -0.036,
      0.036,
    ),
    buildBox(
      signMidLocalX - G.signWidth / 2 - 0.045,
      signMidLocalX + G.signWidth / 2 + 0.045,
      G.signBottomY - 0.055,
      G.signBottomY - 0.02,
      -0.036,
      0.036,
    ),
  );

  return { iron, brass };
}

export function buildCarriageMarkers(ctx: BuildContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'grandCarriageMarkers';
  const G = GRAND_MARKER_GEOM;
  const proto = buildBracketParts();

  const ironG: THREE.BufferGeometry[] = [];
  const brassG: THREE.BufferGeometry[] = [];
  const enamelG: THREE.BufferGeometry[] = [];

  const signMidLocalX = G.postAbsX - G.signAbsX;
  const signCy = G.signBottomY + G.signHeight / 2;

  // Order placements strictly by ascending postZ so RangeCuller can clip behind-camera / wall-occluded markers!
  const ironSpans: PackedSpan[] = [];
  const brassSpans: PackedSpan[] = [];
  const enamelSpans: PackedSpan[] = [];
  let ironCur = 0;
  let brassCur = 0;
  let enamelCur = 0;
  const pushSpan = (
    geos: THREE.BufferGeometry[],
    spans: PackedSpan[],
    cursor: number,
    added: THREE.BufferGeometry[],
  ): number => {
    const start = cursor;
    const bb = new THREE.Box3();
    for (const g of added) {
      g.computeBoundingBox();
      bb.union(g.boundingBox!);
      geos.push(g);
      cursor += g.getAttribute('position').count;
    }
    spans.push({ s: start, e: cursor, b: [bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z] });
    return cursor;
  };

  const ordered = GRAND_CARRIAGE_MARKERS.map((m, idx) => ({ m, idx })).sort((a, b) => a.m.postZ - b.m.postZ);
  for (const { m, idx } of ordered) {
    const iAdd: THREE.BufferGeometry[] = [];
    const bAdd: THREE.BufferGeometry[] = [];
    const eAdd: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1] as const) {
      const ry = side < 0 ? 0 : Math.PI;
      const x = side * G.postAbsX;
      const mat = T(x, 0, m.postZ, ry);
      for (const g of proto.iron) iAdd.push(plain(g.clone()).applyMatrix4(mat));
      for (const g of proto.brass) bAdd.push(plain(g.clone()).applyMatrix4(mat));

      const signX = x + (side < 0 ? signMidLocalX : -signMidLocalX);
      const sm = T(signX, signCy, m.postZ, 0);
      eAdd.push(plaqueFace(G.signWidth, G.signHeight, idx, 1).applyMatrix4(sm));
      eAdd.push(plaqueFace(G.signWidth, G.signHeight, idx, -1).applyMatrix4(sm));
    }
    ironCur = pushSpan(ironG, ironSpans, ironCur, iAdd);
    brassCur = pushSpan(brassG, brassSpans, brassCur, bAdd);
    enamelCur = pushSpan(enamelG, enamelSpans, enamelCur, eAdd);
  }

  const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const atlas = makeMarkerAtlas(aniso);
  const enamelMat = new THREE.MeshStandardMaterial({
    name: 'grandCarriageMarkerEnamel',
    map: atlas,
    emissiveMap: atlas,
    emissive: new THREE.Color(0xfff1d2),
    emissiveIntensity: 0.22,
    roughness: 0.34,
    metalness: 0.08,
  });

  const ironMat = new THREE.MeshStandardMaterial({
    name: 'grandMarkerIron',
    color: new THREE.Color(0x35443c),
    metalness: 0.72,
    roughness: 0.36,
    envMapIntensity: 1.25,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    name: 'grandMarkerBrass',
    color: new THREE.Color(0xd0a85a),
    metalness: 0.92,
    roughness: 0.25,
    envMapIntensity: 1.40,
  });

  // 3 welded draw calls total with exact Z-range + North-Wall culling
  const ironMesh = mesh(weld(finish(ctx, ironG, 'castIron')), ironMat, true, true);
  const brassMesh = mesh(weld(finish(ctx, brassG, 'brass')), brassMat, false, true);
  brassMesh.userData.noShadow = true;
  const eGeo = mergeGeometries(enamelG, false);
  if (!eGeo) throw new Error('grandPlatforms/markers: enamel merge failed');
  eGeo.computeBoundingSphere();
  const eMesh = mesh(weld(eGeo), enamelMat, false, true);
  eMesh.name = 'carriageMarkerPlaques';
  eMesh.userData.noShadow = true;
  root.add(ironMesh, brassMesh, eMesh);
  root.userData.cullers = [
    new RangeCuller(ironMesh, ironSpans, true),
    new RangeCuller(brassMesh, brassSpans, false),
    new RangeCuller(eMesh, enamelSpans, false),
  ];

  return root;
}
