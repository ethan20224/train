import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext } from '../../../core/types';
import { weld } from '../../../core/farm/weld';
import { beam, box, finish, mesh, plain, T, zCylinder } from '../common';
import { GRAND_BELVEDERES, GRAND_CANOPY, type GrandBelvedereDef } from './grandData';

/**
 * 1) Shed-Roof-to-Open-Sky Transitional Bronze-and-Glass Canopy / Pergola (z 360..436 on FW & FE).
 *    Round 2: continuous sculpted outer bronze fascia/gutter nose beam linking all rib tips
 *    (no bare floating sticks!), spandrel roundels, lifted cast-iron sheen, and thin upper
 *    pergola louvres split onto a non-shadow-casting mesh so `platcanopy` holds >= 45 fps!
 *
 * 2) Curved Beaux-Arts Stone-and-Brass Belvedere Observation Terrace (z 526..545 on FW & FE).
 *    Round 2: calm honed travertine stone texture (zero harsh ashlar grout), bronze contact
 *    recesses & stepped bevelled lips under cypress urn plinths, lifted lamp sheen.
 */

function mergeSimple(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(gs.map(plain), false);
  if (!m) throw new Error('grandPlatforms/canopyBelvedere: merge failed');
  m.computeBoundingSphere();
  return m;
}

function lathe(pts: readonly (readonly [number, number])[], seg = 16): THREE.BufferGeometry {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

function makeHonedStoneTex(aniso: number): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');
  g.fillStyle = '#e5d8bf';
  g.fillRect(0, 0, S, S);
  let seed = 7731;
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 28; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 45 + rnd() * 110;
    const gr = g.createRadialGradient(x, y, r * 0.1, x, y, r);
    const dk = rnd() > 0.5 ? 255 : 42;
    gr.addColorStop(0, `rgba(${dk},${dk},${dk},0.038)`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  g.strokeStyle = 'rgba(130,112,88,0.09)';
  for (let v = 0; v < 10; v++) {
    const y = rnd() * S;
    g.lineWidth = 1 + rnd() * 3.5;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(S * 0.35, y + (rnd() - 0.5) * 40, S * 0.65, y + (rnd() - 0.5) * 40, S, y + (rnd() - 0.5) * 30);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/** Graceful concave-up cantilevered arch rib point from outer column (t=0) to inner tip (t=1). */
function ribPt(side: -1 | 1, tipAbsX: number, t: number): [number, number] {
  const C = GRAND_CANOPY;
  const x = side * (C.colAbsX + (tipAbsX - C.colAbsX) * t);
  const y = C.springY + (C.tipY - C.springY) * Math.sin((t * Math.PI) / 2) * (0.86 + 0.14 * t);
  return [x, y];
}

export function buildGrandCanopy(ctx: BuildContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'grandTransitionalCanopy';
  const C = GRAND_CANOPY;
  const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());

  const bronzeMat = new THREE.MeshStandardMaterial({
    name: 'grandCanopyBronze',
    color: new THREE.Color(0x9e7d4a),
    metalness: 0.88,
    roughness: 0.30,
    envMapIntensity: 1.32,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    name: 'grandCanopyIron',
    color: new THREE.Color(0x35443c),
    metalness: 0.72,
    roughness: 0.36,
    envMapIntensity: 1.24,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    name: 'grandCanopyStone',
    map: makeHonedStoneTex(aniso),
    roughness: 0.48,
    metalness: 0.0,
    envMapIntensity: 0.78,
  });
  const glassMat = ctx.materials.get('glass').clone();
  glassMat.name = 'grandCanopyGlass';
  glassMat.side = THREE.DoubleSide;
  glassMat.color.set(0xf6ecd2);
  glassMat.opacity = 0.22;
  glassMat.roughness = 0.09;

  const tipAtZ = (z: number): number => {
    if (z <= C.glassEndZ) return C.tipAbsX;
    const t = Math.min(1, (z - C.glassEndZ) / (C.zMax - C.glassEndZ));
    return C.tipAbsX + (C.taperEndAbsX - C.tipAbsX) * (t * t * (3 - 2 * t));
  };

  for (const side of [-1, 1] as const) {
    const bronzeG: THREE.BufferGeometry[] = [];
    const louvreG: THREE.BufferGeometry[] = [];
    const ironG: THREE.BufferGeometry[] = [];
    const stoneG: THREE.BufferGeometry[] = [];
    const glassG: THREE.BufferGeometry[] = [];
    const colX = side * C.colAbsX;

    for (const z of C.colZs) {
      // Bevelled stone plinth with dark bronze contact skirt
      bronzeG.push(box(colX - 0.36, colX + 0.36, 0, 0.03, z - 0.36, z + 0.36));
      stoneG.push(box(colX - 0.34, colX + 0.34, 0.03, 0.28, z - 0.34, z + 0.34));
      stoneG.push(box(colX - 0.27, colX + 0.27, 0.28, 0.42, z - 0.27, z + 0.27));
      stoneG.push(box(colX - 0.29, colX + 0.29, 0.42, 0.47, z - 0.29, z + 0.29));

      const col = lathe([
        [0.001, 0.47], [0.22, 0.47], [0.22, 0.58], [0.16, 0.72], [0.135, 1.3], [0.115, 4.4],
        [0.145, 4.55], [0.145, 4.65], [0.115, 4.74], [0.17, 4.96], [0.24, 5.1], [0.24, 5.24], [0.001, 5.24],
      ], 16);
      col.translate(colX, 0, z);
      ironG.push(col);

      const bRing = new THREE.CylinderGeometry(0.18, 0.21, 0.08, 16);
      bRing.translate(colX, 0.62, z);
      bronzeG.push(bRing);
      const cRing = new THREE.CylinderGeometry(0.25, 0.19, 0.09, 16);
      cRing.translate(colX, 5.16, z);
      bronzeG.push(cRing);

      const tipAbs = tipAtZ(z);
      const heavy = z === C.zMin || z === C.glassEndZ || z === C.colZs[C.colZs.length - 1];
      const ribW = heavy ? 0.22 : 0.15;
      const ribD = heavy ? 0.24 : 0.16;
      const segs = 12;
      for (let i = 0; i < segs; i++) {
        const p0 = ribPt(side, tipAbs, i / segs);
        const p1 = ribPt(side, tipAbs, (i + 1) / segs);
        bronzeG.push(beam(p0, p1, ribW, ribD, z, 0.02));
      }

      // Sculpted tip finial cap & pendant drop boss
      const [tx, ty] = ribPt(side, tipAbs, 1.0);
      const tipCap = new THREE.SphereGeometry(heavy ? 0.14 : 0.095, 10, 8);
      tipCap.translate(tx - side * 0.05, ty, z);
      bronzeG.push(tipCap);
      const drop = new THREE.CylinderGeometry(0.032, 0.014, 0.16, 8);
      drop.translate(tx - side * 0.05, ty - 0.14, z);
      bronzeG.push(drop);

      // Curved wrought-iron spandrel scroll beneath springing + concentric bronze roundel
      const spCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(colX - side * 0.12, 3.85, z),
        new THREE.Vector3(colX - side * 0.45, 4.35, z),
        new THREE.Vector3(colX - side * 1.15, 5.05, z),
        new THREE.Vector3(colX - side * 2.1, 5.65, z),
      ]);
      ironG.push(new THREE.TubeGeometry(spCurve, 14, 0.042, 6, false));
      bronzeG.push(zCylinder(0.18, 0.08, colX - side * 0.56, 4.88, z, 12));
      const spRing = new THREE.TorusGeometry(0.24, 0.022, 6, 16);
      spRing.translate(colX - side * 0.56, 4.88, z);
      ironG.push(spRing);
    }

    // Outer eaves fascia beam
    bronzeG.push(box(colX - 0.13, colX + 0.13, C.springY - 0.10, C.springY + 0.16, C.zMin, C.zMax));
    // Longitudinal purlins AND continuous sculpted outer nose/gutter fascia beam tying ALL rib tips cleanly!
    const zStops = [360, 369, 378, 387, 396, 404, 412, 420, 428, 436];
    for (const frac of [0.32, 0.64, 1.0]) {
      const isNose = frac === 1.0;
      const bw = isNose ? 0.14 : 0.085;
      const bh = isNose ? 0.20 : 0.11;
      for (let k = 0; k < zStops.length - 1; k++) {
        const za = zStops[k]!;
        const zb = zStops[k + 1]!;
        const pa = ribPt(side, tipAtZ(za), frac);
        const pb = ribPt(side, tipAtZ(zb), frac);
        const dx = pb[0] - pa[0];
        const dy = pb[1] - pa[1];
        const dz = zb - za;
        const len = Math.hypot(dx, dy, dz);
        const g = new THREE.BoxGeometry(bw, bh, len + 0.06);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dx, dy, dz).normalize());
        g.applyQuaternion(q);
        g.translate((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (za + zb) / 2);
        bronzeG.push(g);
        if (isNose) {
          // Fine brass upper lip bead along outer gutter edge
          const lip = new THREE.BoxGeometry(0.18, 0.045, len + 0.06);
          lip.applyQuaternion(q);
          lip.translate((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2 + 0.11, (za + zb) / 2);
          bronzeG.push(lip);
        }
      }
    }

    // Glazed Arched Bays (z 360..396)
    const gSegs = 12;
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= gSegs; i++) {
      const t = i / gSegs;
      const [px, py] = ribPt(side, C.tipAbsX, t);
      pos.push(px, py + 0.09, C.zMin, px, py + 0.09, C.glassEndZ);
      nor.push(side * 0.2, 0.98, 0, side * 0.2, 0.98, 0);
      uv.push(t, 0, t, 1);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const gl = new THREE.BufferGeometry();
    gl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gl.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    gl.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    gl.setIndex(idx);
    glassG.push(gl);

    for (let z = C.zMin + 3; z < C.glassEndZ; z += 3) {
      if (C.colZs.includes(z as (typeof C.colZs)[number])) continue;
      for (let i = 0; i < 8; i++) {
        const p0 = ribPt(side, C.tipAbsX, i / 8);
        const p1 = ribPt(side, C.tipAbsX, (i + 1) / 8);
        ironG.push(beam(p0, p1, 0.055, 0.055, z, 0.01));
      }
    }

    // Open Bronze Pergola Louvres (z 396..436) — non-shadow-casting mesh to hold >= 45 fps!
    for (let z = C.glassEndZ + C.louvreSpacing; z <= C.zMax + 0.01; z += C.louvreSpacing) {
      const tipAbs = tipAtZ(z);
      const segs = 6;
      for (let i = 0; i < segs; i++) {
        const p0 = ribPt(side, tipAbs, i / segs);
        const p1 = ribPt(side, tipAbs, (i + 1) / segs);
        louvreG.push(beam(p0, p1, 0.085, 0.055, z, 0.01));
      }
    }

    // Separate FW/FE wings so each side culls independently by frustum & North-Wall portals.
    // Note: canopy starts at z = 360 (sun shadow map ends at z = 362), so only structural bronze/iron/stone cast.
    const wing = new THREE.Group();
    wing.name = side < 0 ? 'canopyFW' : 'canopyFE';
    wing.add(mesh(weld(finish(ctx, bronzeG, 'brass')), bronzeMat, true, true));
    const lv = mesh(weld(finish(ctx, louvreG, 'brass')), bronzeMat, false, true);
    lv.userData.noShadow = true;
    wing.add(lv);
    wing.add(mesh(weld(finish(ctx, ironG, 'castIron')), ironMat, true, true));
    wing.add(mesh(weld(finish(ctx, stoneG, 'wallStone')), stoneMat, true, true));
    const gm = mesh(weld(mergeSimple(glassG)), glassMat, false, false);
    gm.userData.noShadow = true;
    gm.renderOrder = 2;
    wing.add(gm);
    root.add(wing);
  }

  return root;
}

// =================================================================================================
// Belvedere Observation Terrace (z 526..545 on FW & FE)
// =================================================================================================

function makeCompassRoseTexture(aniso: number): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');
  const cx = S / 2;
  const cy = S / 2;

  g.fillStyle = '#e0d2b6';
  g.fillRect(0, 0, S, S);

  g.beginPath();
  g.arc(cx, cy, 246, 0, Math.PI * 2);
  g.fillStyle = '#183026';
  g.fill();
  g.beginPath();
  g.arc(cx, cy, 214, 0, Math.PI * 2);
  g.fillStyle = '#e8dcc2';
  g.fill();

  g.strokeStyle = '#c89b44';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(cx, cy, 242, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, 214, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, 152, 0, Math.PI * 2);
  g.stroke();

  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4;
    const len = k % 2 === 0 ? 186 : 122;
    const w = k % 2 === 0 ? 28 : 20;
    g.save();
    g.translate(cx, cy);
    g.rotate(ang);
    g.beginPath();
    g.moveTo(0, -len);
    g.lineTo(w, 0);
    g.lineTo(0, 0);
    g.closePath();
    g.fillStyle = '#c89b44';
    g.fill();
    g.beginPath();
    g.moveTo(0, -len);
    g.lineTo(-w, 0);
    g.lineTo(0, 0);
    g.closePath();
    g.fillStyle = '#183026';
    g.fill();
    g.restore();
  }

  g.fillStyle = '#efe3cb';
  g.font = '700 28px Didot, Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('N', cx, 24);
  g.fillText('S', cx, S - 24);
  g.fillText('E', S - 26, cy);
  g.fillText('W', 26, cy);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

const BALUSTER_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0], [0.072, 0], [0.072, 0.05], [0.052, 0.08], [0.068, 0.16], [0.078, 0.24],
  [0.056, 0.36], [0.044, 0.44], [0.058, 0.52], [0.068, 0.58], [0.074, 0.64], [0.001, 0.64],
];

function buildOneBelvedere(
  b: GrandBelvedereDef,
  stoneG: THREE.BufferGeometry[],
  brassG: THREE.BufferGeometry[],
  ironG: THREE.BufferGeometry[],
  woodG: THREE.BufferGeometry[],
  opalG: THREE.BufferGeometry[],
  medallionG: THREE.BufferGeometry[],
): void {
  const balProto = lathe(BALUSTER_PROFILE, 12);
  const sideSign = -b.towardF;
  const flagEdgeX = b.towardF > 0 ? b.xMax - 0.35 : b.xMin + 0.35;
  const northZ = b.balustradeNorthZ;
  const sideX = b.balustradeSideX;
  const cr = b.cornerRadius;
  const curveCx = sideX - sideSign * cr;
  const curveCz = northZ - cr;

  const pts: [number, number][] = [];
  for (let i = 0; i <= 10; i++) pts.push([flagEdgeX + ((curveCx - flagEdgeX) * i) / 10, northZ]);
  for (let i = 1; i <= 10; i++) {
    const th = (i / 10) * (Math.PI / 2);
    pts.push([curveCx + sideSign * Math.sin(th) * cr, curveCz + Math.cos(th) * cr]);
  }
  for (let i = 1; i <= 14; i++) pts.push([sideX, curveCz - ((curveCz - b.zMin) * i) / 14]);

  let accDist = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i]!;
    const [x1, z1] = pts[i + 1]!;
    const dx = x1 - x0;
    const dz = z1 - z0;
    const segLen = Math.hypot(dx, dz);
    const ry = Math.atan2(dx, dz);
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;

    const plinth = new THREE.BoxGeometry(0.28, 0.22, segLen + 0.06);
    plinth.rotateY(ry);
    plinth.translate(mx, 0.11, mz);
    stoneG.push(plinth);

    const cope = new THREE.BoxGeometry(0.30, 0.14, segLen + 0.06);
    cope.rotateY(ry);
    cope.translate(mx, 0.93, mz);
    stoneG.push(cope);

    const brassRail = new THREE.CylinderGeometry(0.036, 0.036, segLen + 0.06, 10);
    brassRail.rotateX(Math.PI / 2);
    brassRail.rotateY(ry);
    brassRail.translate(mx, 1.07, mz);
    brassG.push(brassRail);

    const nBal = Math.max(1, Math.round(segLen / 0.34));
    for (let k = 0; k < nBal; k++) {
      const f = (k + 0.5) / nBal;
      if (accDist + segLen * f > 0.28) {
        stoneG.push(balProto.clone().translate(x0 + dx * f, 0.22, z0 + dz * f));
      }
    }
    accDist += segLen;
  }

  stoneG.push(box(flagEdgeX - 0.16, flagEdgeX + 0.16, 0, 1.06, northZ - 0.16, northZ + 0.16));
  const fBall = new THREE.SphereGeometry(0.085, 12, 8);
  fBall.translate(flagEdgeX, 1.18, northZ);
  brassG.push(fBall);

  for (const [px, pz, h] of [
    [sideX, b.zMin, 1.38],
    [sideX, 539.5, 1.24],
  ] as const) {
    stoneG.push(box(px - 0.24, px + 0.24, 0, h, pz - 0.24, pz + 0.24));
    stoneG.push(box(px - 0.29, px + 0.29, h, h + 0.09, pz - 0.29, pz + 0.29));
    brassG.push(box(px - 0.26, px + 0.26, h - 0.04, h, pz - 0.26, pz + 0.26));
    const fin = new THREE.SphereGeometry(0.11, 14, 10);
    fin.translate(px, h + 0.22, pz);
    brassG.push(fin);
  }

  // Compass-rose marble medallion flush under the telescope pedestal
  const disc = new THREE.CircleGeometry(0.92, 48);
  disc.rotateX(-Math.PI / 2);
  disc.translate(b.telescopePad.x, b.telescopePad.y, b.telescopePad.z);
  medallionG.push(plain(disc));
  const mRing = new THREE.TorusGeometry(0.92, 0.022, 8, 48);
  mRing.rotateX(Math.PI / 2);
  mRing.translate(b.telescopePad.x, b.telescopePad.y + 0.008, b.telescopePad.z);
  brassG.push(mRing);

  // Sculpted limestone plinth pads with recessed bronze contact skirt & bevelled lip (top y = 0.24)
  for (const pad of b.urnPads) {
    const hs = pad.size / 2;
    ironG.push(box(pad.x - hs - 0.07, pad.x + hs + 0.07, 0, 0.025, pad.z - hs - 0.07, pad.z + hs + 0.07));
    stoneG.push(box(pad.x - hs - 0.06, pad.x + hs + 0.06, 0.025, 0.075, pad.z - hs - 0.06, pad.z + hs + 0.06));
    stoneG.push(box(pad.x - hs, pad.x + hs, 0.075, pad.y - 0.045, pad.z - hs, pad.z + hs));
    stoneG.push(box(pad.x - hs - 0.035, pad.x + hs + 0.035, pad.y - 0.045, pad.y - 0.015, pad.z - hs - 0.035, pad.z + hs + 0.035));
    stoneG.push(box(pad.x - hs - 0.018, pad.x + hs + 0.018, pad.y - 0.015, pad.y, pad.z - hs - 0.018, pad.z + hs + 0.018));
    brassG.push(box(pad.x - hs - 0.022, pad.x + hs + 0.022, pad.y - 0.06, pad.y - 0.042, pad.z - hs - 0.022, pad.z + hs + 0.022));
  }

  // Built-in stone-and-walnut overlook bench
  const bz0 = b.bench.zMin;
  const bz1 = b.bench.zMax;
  const fDir = b.bench.facing;
  for (const z of [bz0 + 0.3, (bz0 + bz1) / 2, bz1 - 0.3]) {
    ironG.push(box(b.bench.x - 0.29, b.bench.x + 0.29, 0, 0.025, z - 0.1, z + 0.1));
    stoneG.push(box(b.bench.x - 0.28, b.bench.x + 0.28, 0.025, 0.43, z - 0.09, z + 0.09));
  }
  for (const off of [-0.18, 0, 0.18]) {
    woodG.push(box(b.bench.x + off - 0.07, b.bench.x + off + 0.07, 0.43, 0.48, bz0, bz1));
  }
  const bxBack = b.bench.x - fDir * 0.26;
  for (const y of [0.66, 0.80, 0.94]) {
    woodG.push(box(bxBack - 0.035, bxBack + 0.035, y - 0.055, y + 0.055, bz0, bz1));
  }
  for (const z of [bz0 + 0.06, bz1 - 0.06]) {
    brassG.push(box(b.bench.x - 0.30, b.bench.x + 0.30, 0.64, 0.69, z - 0.04, z + 0.04));
  }

  const lampProf: [number, number][] = [
    [0.001, 0], [0.28, 0], [0.28, 0.14], [0.2, 0.26], [0.11, 0.55], [0.08, 1.1], [0.068, 3.65], [0.11, 3.74], [0.065, 3.88], [0.001, 3.88],
  ];
  for (const l of b.lamps) {
    const m = T(l.x, 0, l.z, 0);
    ironG.push(plain(lathe(lampProf, 14)).applyMatrix4(m));
    const cap = new THREE.SphereGeometry(0.085, 10, 8);
    cap.translate(l.x, 4.0, l.z);
    brassG.push(cap);
    for (const s of [-1, 1]) {
      ironG.push(beam([0, 3.55], [s * 0.52, 3.86], 0.05, 0.05, 0, 0.02).applyMatrix4(m));
      const g = new THREE.SphereGeometry(0.22, 14, 10);
      g.translate(l.x + s * 0.52, 4.06, l.z);
      opalG.push(g);
      const collar = new THREE.CylinderGeometry(0.11, 0.08, 0.08, 12);
      collar.translate(l.x + s * 0.52, 3.84, l.z);
      brassG.push(collar);
    }
  }
}

export function buildGrandBelvederes(ctx: BuildContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'grandBelvederes';

  const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const roseTex = makeCompassRoseTexture(aniso);
  const medallionMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereRose',
    map: roseTex,
    roughness: 0.34,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const stoneMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereStone',
    map: makeHonedStoneTex(aniso),
    roughness: 0.46,
    metalness: 0.0,
    envMapIntensity: 0.80,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereIron',
    color: new THREE.Color(0x35443c),
    metalness: 0.72,
    roughness: 0.36,
    envMapIntensity: 1.24,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereBrass',
    color: new THREE.Color(0xd0a85a),
    metalness: 0.92,
    roughness: 0.25,
    envMapIntensity: 1.40,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereWalnut',
    map: ctx.materials.get('wood').map,
    color: new THREE.Color(0x825536),
    roughness: 0.42,
    metalness: 0.0,
  });
  const opalMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereOpal',
    color: 0xfff1d6,
    emissive: 0xffc67e,
    emissiveIntensity: 2.3,
    roughness: 0.32,
  });

  // Belvederes sit at z 526..545 (164 m outside the static sun shadow frustum z <= 362),
  // so every mesh sets userData.noShadow = true and splits into FW/FE wings for independent culling.
  for (const b of GRAND_BELVEDERES) {
    const stoneG: THREE.BufferGeometry[] = [];
    const brassG: THREE.BufferGeometry[] = [];
    const ironG: THREE.BufferGeometry[] = [];
    const woodG: THREE.BufferGeometry[] = [];
    const opalG: THREE.BufferGeometry[] = [];
    const medallionG: THREE.BufferGeometry[] = [];
    buildOneBelvedere(b, stoneG, brassG, ironG, woodG, opalG, medallionG);

    const wing = new THREE.Group();
    wing.name = `belvedere${b.island}`;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, receive: boolean): void => {
      const m = mesh(weld(geo), mat, false, receive);
      m.userData.noShadow = true;
      wing.add(m);
    };
    add(finish(ctx, stoneG, 'wallStone'), stoneMat, true);
    add(finish(ctx, brassG, 'brass'), brassMat, true);
    add(finish(ctx, ironG, 'castIron'), ironMat, true);
    add(finish(ctx, woodG, 'wood'), woodMat, true);
    add(mergeSimple(opalG), opalMat, false);
    add(mergeSimple(medallionG), medallionMat, true);
    root.add(wing);
  }

  return root;
}
