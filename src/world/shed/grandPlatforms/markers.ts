import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext } from '../../../core/types';
import { box, finish, ironPaint, mesh, plain, T } from '../common';
import { GRAND_CARRIAGE_MARKERS, GRAND_MARKER_GEOM } from './grandData';

/**
 * Carriage-zone overhead Beaux-Arts markers along FW & FE, derived from `flagshipSectionZ()`.
 * Mounted on scrolled wrought-iron posts at |x| = 9.48 (outside walkable +-9.4) cantilevered
 * inward at y = 2.92..3.36 m with double-sided Prussian-verde & gilt enamel plaques.
 * Draw calls: iron, brass, stone plinth, enamel atlas = 4 total for all 24 overhead markers.
 */

const COLS = 2;
const ROWS = 6;
const CELL_W = 1024;
const CELL_H = 256;

function makeMarkerAtlas(aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = COLS * CELL_W;
  c.height = ROWS * CELL_H;
  const g = c.getContext('2d');
  if (!g) throw new Error('grandPlatforms/markers: 2d canvas unavailable');

  GRAND_CARRIAGE_MARKERS.forEach((m, idx) => {
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const x0 = col * CELL_W;
    const y0 = row * CELL_H;

    // Deep Prussian-verde enamel field with subtle vertical lustre gradient
    const bg = g.createLinearGradient(0, y0, 0, y0 + CELL_H);
    bg.addColorStop(0, '#122923');
    bg.addColorStop(0.5, '#0b1b17');
    bg.addColorStop(1, '#081310');
    g.fillStyle = bg;
    g.fillRect(x0, y0, CELL_W, CELL_H);

    // Double gilt Beaux-Arts rule border + corner rosettes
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

    // Small gilt eyebrow rule & caption
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#cfa049';
    g.font = '600 24px Didot, "Bodoni 72", Georgia, serif';
    g.fillText('F L A G S H I P   ·   B O A R D I N G   Z O N E', x0 + CELL_W / 2, y0 + 66);

    // Crisp neighborhood title, dynamically shrunk if needed so wide labels fit comfortably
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

    // Lower hairline rule with central lozenge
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

/** Build scrolled iron/brass cantilevered post geometry pointing toward local +X. */
function buildBracketParts(): { iron: THREE.BufferGeometry[]; brass: THREE.BufferGeometry[]; stone: THREE.BufferGeometry[] } {
  const G = GRAND_MARKER_GEOM;
  const armLen = G.postAbsX - G.signAbsX + G.signWidth / 2 + 0.14; // extends across sign top
  const signMidLocalX = G.postAbsX - G.signAbsX; // inward offset toward +X
  const iron: THREE.BufferGeometry[] = [];
  const brass: THREE.BufferGeometry[] = [];
  const stone: THREE.BufferGeometry[] = [];

  // Carved stone plinth shoe seated cleanly at y = 0
  stone.push(box(-0.18, 0.18, 0, 0.24, -0.18, 0.18));
  stone.push(box(-0.14, 0.14, 0.24, 0.34, -0.14, 0.14));

  // Tapered cast-iron post
  const shaft = new THREE.CylinderGeometry(0.042, 0.068, G.topBracketY - 0.12, 12);
  shaft.translate(0, 0.34 + (G.topBracketY - 0.34) / 2, 0);
  iron.push(shaft);
  const collar1 = new THREE.CylinderGeometry(0.072, 0.072, 0.06, 12);
  collar1.translate(0, 0.95, 0);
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
  iron.push(box(-0.04, armLen, G.topBracketY - 0.045, G.topBracketY + 0.045, -0.04, 0.04));
  brass.push(box(armLen - 0.03, armLen + 0.08, G.topBracketY - 0.05, G.topBracketY + 0.05, -0.05, 0.05));
  const tipBall = new THREE.SphereGeometry(0.052, 10, 8);
  tipBall.translate(armLen + 0.09, G.topBracketY, 0);
  brass.push(tipBall);

  // Curved wrought-iron diagonal scroll brace from post (0, 2.75) up to cantilever arm (1.05, topBracketY)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.04, G.topBracketY - 0.88, 0),
    new THREE.Vector3(0.32, G.topBracketY - 0.68, 0),
    new THREE.Vector3(0.75, G.topBracketY - 0.25, 0),
    new THREE.Vector3(1.18, G.topBracketY - 0.03, 0),
  ]);
  iron.push(new THREE.TubeGeometry(curve, 16, 0.024, 6, false));

  // Decorative brass scroll ring nested in spandrel
  const ring = new THREE.TorusGeometry(0.16, 0.015, 6, 16);
  ring.translate(0.28, G.topBracketY - 0.28, 0);
  brass.push(ring);

  // Two brass hanger rods dropping to the plaque bezel
  const topBezelY = G.signBottomY + G.signHeight + 0.03;
  for (const dx of [-G.signWidth * 0.34, G.signWidth * 0.34]) {
    const rod = new THREE.CylinderGeometry(0.014, 0.014, G.topBracketY - topBezelY, 8);
    rod.translate(signMidLocalX + dx, (G.topBracketY + topBezelY) / 2, 0);
    brass.push(rod);
  }

  // Moulded iron/brass casing bezel behind the enamel faces
  iron.push(
    box(
      signMidLocalX - G.signWidth / 2 - 0.03,
      signMidLocalX + G.signWidth / 2 + 0.03,
      G.signBottomY - 0.03,
      G.signBottomY + G.signHeight + 0.03,
      -0.024,
      0.024,
    ),
  );
  // Top & bottom brass beading
  brass.push(
    box(
      signMidLocalX - G.signWidth / 2 - 0.045,
      signMidLocalX + G.signWidth / 2 + 0.045,
      G.signBottomY + G.signHeight + 0.02,
      G.signBottomY + G.signHeight + 0.055,
      -0.036,
      0.036,
    ),
    box(
      signMidLocalX - G.signWidth / 2 - 0.045,
      signMidLocalX + G.signWidth / 2 + 0.045,
      G.signBottomY - 0.055,
      G.signBottomY - 0.02,
      -0.036,
      0.036,
    ),
  );

  return { iron, brass, stone };
}

export function buildCarriageMarkers(ctx: BuildContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'grandCarriageMarkers';
  const G = GRAND_MARKER_GEOM;
  const proto = buildBracketParts();

  const ironG: THREE.BufferGeometry[] = [];
  const brassG: THREE.BufferGeometry[] = [];
  const stoneG: THREE.BufferGeometry[] = [];
  const enamelG: THREE.BufferGeometry[] = [];

  const signMidLocalX = G.postAbsX - G.signAbsX;
  const signCy = G.signBottomY + G.signHeight / 2;

  for (const side of [-1, 1] as const) {
    // side = -1 => FW (post at -9.48, arm points +X => ry = 0)
    // side = +1 => FE (post at +9.48, arm points -X => ry = PI)
    const ry = side < 0 ? 0 : Math.PI;
    const x = side * G.postAbsX;
    GRAND_CARRIAGE_MARKERS.forEach((m, idx) => {
      const mat = T(x, 0, m.postZ, ry);
      for (const g of proto.iron) ironG.push(plain(g.clone()).applyMatrix4(mat));
      for (const g of proto.brass) brassG.push(plain(g.clone()).applyMatrix4(mat));
      for (const g of proto.stone) stoneG.push(plain(g.clone()).applyMatrix4(mat));

      // Double-sided enamel faces (always upright and facing +-Z so text never mirrors!)
      const signX = x + (side < 0 ? signMidLocalX : -signMidLocalX);
      const sm = T(signX, signCy, m.postZ, 0);
      enamelG.push(plaqueFace(G.signWidth, G.signHeight, idx, 1).applyMatrix4(sm));
      enamelG.push(plaqueFace(G.signWidth, G.signHeight, idx, -1).applyMatrix4(sm));
    });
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

  const stoneMat = new THREE.MeshStandardMaterial({
    name: 'grandMarkerStone',
    color: new THREE.Color(0xdccdb0),
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.65,
  });

  const iron = ironPaint(ctx);
  root.add(mesh(finish(ctx, ironG, 'castIron'), iron, true, true));
  root.add(mesh(finish(ctx, brassG, 'brass'), ctx.materials.get('brass'), true, true));
  root.add(mesh(finish(ctx, stoneG, 'wallStone'), stoneMat, true, true));
  const eGeo = mergeGeometries(enamelG, false);
  if (!eGeo) throw new Error('grandPlatforms/markers: enamel merge failed');
  eGeo.computeBoundingSphere();
  const eMesh = mesh(eGeo, enamelMat, false, true);
  eMesh.name = 'carriageMarkerPlaques';
  root.add(eMesh);

  return root;
}
