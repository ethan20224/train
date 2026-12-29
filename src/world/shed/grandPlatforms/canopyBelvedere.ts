import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext } from '../../../core/types';
import { beam, box, finish, ironPaint, mesh, plain, T, zCylinder } from '../common';
import { GRAND_BELVEDERES, GRAND_CANOPY, type GrandBelvedereDef } from './grandData';

/**
 * 1) Shed-Roof-to-Open-Sky Transitional Bronze-and-Glass Canopy / Pergola (z 360..436 on FW & FE).
 *    Strictly outside Flagship envelope (|x| >= 3.25) and grounded on columns outside walkable +-9.4.
 *    Glazed arched bays (360..396) taper gracefully into open bronze pergola louvres (396..436)
 *    casting striped golden-hour sun shadows across the promenade.
 *
 * 2) Curved Beaux-Arts Stone-and-Brass Belvedere Observation Terrace (z 526..545 on FW & FE).
 *    Replaces the plain dead-end railing on FW/FE while keeping |x|=4.2 clear to z = 544.5.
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

  const bronzeG: THREE.BufferGeometry[] = [];
  const ironG: THREE.BufferGeometry[] = [];
  const stoneG: THREE.BufferGeometry[] = [];
  const glassG: THREE.BufferGeometry[] = [];

  const tipAtZ = (z: number): number => {
    if (z <= C.glassEndZ) return C.tipAbsX;
    const t = Math.min(1, (z - C.glassEndZ) / (C.zMax - C.glassEndZ));
    return C.tipAbsX + (C.taperEndAbsX - C.tipAbsX) * (t * t * (3 - 2 * t));
  };

  for (const side of [-1, 1] as const) {
    const colX = side * C.colAbsX;

    // --------------------------------------------------------------------------- Sculpted columns & spandrel brackets
    for (const z of C.colZs) {
      // Carved stone plinth base
      stoneG.push(box(colX - 0.34, colX + 0.34, 0, 0.28, z - 0.34, z + 0.34));
      stoneG.push(box(colX - 0.26, colX + 0.26, 0.28, 0.44, z - 0.26, z + 0.26));

      // Tapered cast-iron/bronze column shaft with moulded rings & ornate capital
      const col = lathe([
        [0.001, 0.44], [0.22, 0.44], [0.22, 0.56], [0.16, 0.72], [0.135, 1.3], [0.115, 4.4],
        [0.145, 4.55], [0.145, 4.65], [0.115, 4.74], [0.17, 4.96], [0.24, 5.1], [0.24, 5.24], [0.001, 5.24],
      ], 16);
      col.translate(colX, 0, z);
      ironG.push(col);
      // Brass base & capital rings
      const bRing = new THREE.CylinderGeometry(0.18, 0.21, 0.08, 16);
      bRing.translate(colX, 0.62, z);
      bronzeG.push(bRing);
      const cRing = new THREE.CylinderGeometry(0.25, 0.19, 0.09, 16);
      cRing.translate(colX, 5.16, z);
      bronzeG.push(cRing);

      // Ornate curved cantilever arch rib + spandrel scroll bracket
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

      // Decorative tip finial cap
      const [tx, ty] = ribPt(side, tipAbs, 1.0);
      const tipCap = new THREE.SphereGeometry(heavy ? 0.14 : 0.095, 10, 8);
      tipCap.translate(tx - side * 0.08, ty, z);
      bronzeG.push(tipCap);

      // Curved wrought-iron spandrel scroll beneath springing
      const spCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(colX - side * 0.12, 3.85, z),
        new THREE.Vector3(colX - side * 0.45, 4.35, z),
        new THREE.Vector3(colX - side * 1.15, 5.05, z),
        new THREE.Vector3(colX - side * 2.1, 5.65, z),
      ]);
      ironG.push(new THREE.TubeGeometry(spCurve, 14, 0.042, 6, false));
      const rosette = zCylinder(0.18, 0.08, colX - side * 0.56, 4.88, z, 12);
      bronzeG.push(rosette);
    }

    // Longitudinal fascia beams along outer eaves (|x|=9.55) and mid-ribs
    bronzeG.push(box(colX - 0.12, colX + 0.12, C.springY - 0.08, C.springY + 0.14, C.zMin, C.zMax));
    for (const frac of [0.32, 0.64, 0.96]) {
      const zStops = [360, 378, 396, 408, 420, 432, 436];
      for (let k = 0; k < zStops.length - 1; k++) {
        const za = zStops[k]!;
        const zb = zStops[k + 1]!;
        const pa = ribPt(side, tipAtZ(za), frac);
        const pb = ribPt(side, tipAtZ(zb), frac);
        const dx = pb[0] - pa[0];
        const dy = pb[1] - pa[1];
        const dz = zb - za;
        const len = Math.hypot(dx, dy, dz);
        const g = new THREE.BoxGeometry(0.085, 0.11, len + 0.04);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dx, dy, dz).normalize());
        g.applyQuaternion(q);
        g.translate((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (za + zb) / 2);
        bronzeG.push(g);
      }
    }

    // --------------------------------------------------------------------------- Glazed Arched Bays (z 360..396)
    const gSegs = 12;
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= gSegs; i++) {
      const t = i / gSegs;
      const [px, py] = ribPt(side, C.tipAbsX, t);
      const nx = side * 0.2;
      const ny = 0.98;
      pos.push(px, py + 0.09, C.zMin, px, py + 0.09, C.glassEndZ);
      nor.push(nx, ny, 0, nx, ny, 0);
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

    // Fine glazing bars every 3 m in glazed zone
    for (let z = C.zMin + 3; z < C.glassEndZ; z += 3) {
      if (C.colZs.includes(z as (typeof C.colZs)[number])) continue;
      for (let i = 0; i < 8; i++) {
        const p0 = ribPt(side, C.tipAbsX, i / 8);
        const p1 = ribPt(side, C.tipAbsX, (i + 1) / 8);
        ironG.push(beam(p0, p1, 0.055, 0.055, z, 0.01));
      }
    }

    // --------------------------------------------------------------------------- Open Bronze Pergola Louvres (z 396..436)
    // Dramatic open louvers cast striped golden-hour sun shadows across the promenade!
    for (let z = C.glassEndZ + C.louvreSpacing; z <= C.zMax + 0.01; z += C.louvreSpacing) {
      const tipAbs = tipAtZ(z);
      const segs = 6;
      for (let i = 0; i < segs; i++) {
        const p0 = ribPt(side, tipAbs, i / segs);
        const p1 = ribPt(side, tipAbs, (i + 1) / segs);
        bronzeG.push(beam(p0, p1, 0.085, 0.055, z, 0.01));
      }
    }
  }

  const bronzeMat = new THREE.MeshStandardMaterial({
    name: 'grandCanopyBronze',
    color: new THREE.Color(0x9a7846),
    metalness: 0.88,
    roughness: 0.36,
    envMapIntensity: 1.25,
  });
  const iron = ironPaint(ctx);
  const stoneMat = new THREE.MeshStandardMaterial({
    name: 'grandCanopyStone',
    color: new THREE.Color(0xe0d2b6),
    roughness: 0.58,
    metalness: 0.0,
    envMapIntensity: 0.65,
  });
  const glassMat = ctx.materials.get('glass').clone();
  glassMat.name = 'grandCanopyGlass';
  glassMat.side = THREE.DoubleSide;
  glassMat.color.set(0xf6ecd2);
  glassMat.opacity = 0.24;
  glassMat.roughness = 0.1;

  root.add(mesh(finish(ctx, bronzeG, 'brass'), bronzeMat, true, true));
  root.add(mesh(finish(ctx, ironG, 'castIron'), iron, true, true));
  root.add(mesh(finish(ctx, stoneG, 'wallStone'), stoneMat, true, true));
  const gm = mesh(mergeSimple(glassG), glassMat, false, false);
  gm.renderOrder = 2;
  root.add(gm);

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

  g.fillStyle = '#e6d8be';
  g.fillRect(0, 0, S, S);

  // Outer verde border ring
  g.beginPath();
  g.arc(cx, cy, 246, 0, Math.PI * 2);
  g.fillStyle = '#193026';
  g.fill();
  g.beginPath();
  g.arc(cx, cy, 214, 0, Math.PI * 2);
  g.fillStyle = '#efe3cb';
  g.fill();

  // Concentric brass rings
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

  // 8-point compass star in alternating verde & gilt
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
    g.fillStyle = '#193026';
    g.fill();
    g.restore();
  }

  // Cardinal letters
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

/** Turned classical stone vase baluster profile (height 0.64 m). */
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
  const sideSign = -b.towardF; // -1 on FW (outer west), +1 on FE (outer east)
  const flagEdgeX = b.towardF > 0 ? b.xMax - 0.35 : b.xMin + 0.35; // +-3.45 meeting barriers rail
  const northZ = b.balustradeNorthZ; // 544.82
  const sideX = b.balustradeSideX; // +-9.82
  const cr = b.cornerRadius; // 1.15
  const curveCx = sideX - sideSign * cr;
  const curveCz = northZ - cr;

  // Build ordered centerline points along the continuous curved balustrade:
  // Flagship corner -> north face -> curved apse corner -> sister edge -> entry pier (z = 526.0)
  const pts: [number, number][] = [];
  const straightEndX = curveCx;
  const nNorth = 10;
  for (let i = 0; i <= nNorth; i++) pts.push([flagEdgeX + ((straightEndX - flagEdgeX) * i) / nNorth, northZ]);
  const nArc = 10;
  for (let i = 1; i <= nArc; i++) {
    const th = (i / nArc) * (Math.PI / 2);
    pts.push([curveCx + sideSign * Math.sin(th) * cr, curveCz + Math.cos(th) * cr]);
  }
  const nSide = 14;
  for (let i = 1; i <= nSide; i++) pts.push([sideX, curveCz - ((curveCz - b.zMin) * i) / nSide]);

  // Continuous plinth (0..0.22), carved coping rail (0.86..1.00), gleaming brass top rail (1.00..1.07)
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

    // Turned limestone balusters every ~0.34 m along path
    const nBal = Math.max(1, Math.round(segLen / 0.34));
    for (let k = 0; k < nBal; k++) {
      const f = (k + 0.5) / nBal;
      const bx = x0 + dx * f;
      const bz = z0 + dz * f;
      if (accDist + segLen * f > 0.28) {
        stoneG.push(balProto.clone().translate(bx, 0.22, bz));
      }
    }
    accDist += segLen;
  }

  // Flagship-side low bronze newel meeting @barriers rail + stately carved stone entry & corner piers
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
  // Subtle brass outer trim ring
  const mRing = new THREE.TorusGeometry(0.92, 0.022, 8, 48);
  mRing.rotateX(Math.PI / 2);
  mRing.translate(b.telescopePad.x, b.telescopePad.y + 0.008, b.telescopePad.z);
  brassG.push(mRing);

  // Sculpted limestone plinth pads for @assets-west's cypress urns (exact top y = 0.24)
  for (const pad of b.urnPads) {
    const hs = pad.size / 2;
    stoneG.push(box(pad.x - hs - 0.06, pad.x + hs + 0.06, 0, 0.07, pad.z - hs - 0.06, pad.z + hs + 0.06));
    stoneG.push(box(pad.x - hs, pad.x + hs, 0.07, pad.y - 0.04, pad.z - hs, pad.z + hs));
    stoneG.push(box(pad.x - hs - 0.04, pad.x + hs + 0.04, pad.y - 0.04, pad.y, pad.z - hs - 0.04, pad.z + hs + 0.04));
    brassG.push(box(pad.x - hs - 0.02, pad.x + hs + 0.02, pad.y - 0.06, pad.y - 0.04, pad.z - hs - 0.02, pad.z + hs + 0.02));
  }

  // Built-in stone-and-walnut overlook bench along sister-side balustrade facing the Stern & tracks
  const bz0 = b.bench.zMin;
  const bz1 = b.bench.zMax;
  const fDir = b.bench.facing; // +1 on FW, -1 on FE
  for (const z of [bz0 + 0.3, (bz0 + bz1) / 2, bz1 - 0.3]) {
    stoneG.push(box(b.bench.x - 0.28, b.bench.x + 0.28, 0, 0.43, z - 0.09, z + 0.09));
  }
  for (const off of [-0.18, 0, 0.18]) {
    woodG.push(box(b.bench.x + off - 0.07, b.bench.x + off + 0.07, 0.43, 0.48, bz0, bz1));
  }
  // Backrest slats facing away from Stern toward outer balustrade
  const bxBack = b.bench.x - fDir * 0.26;
  for (const y of [0.66, 0.80, 0.94]) {
    woodG.push(box(bxBack - 0.035, bxBack + 0.035, y - 0.055, y + 0.055, bz0, bz1));
  }
  for (const z of [bz0 + 0.06, bz1 - 0.06]) {
    brassG.push(box(b.bench.x - 0.30, b.bench.x + 0.30, 0.64, 0.69, z - 0.04, z + 0.04));
  }

  // Twin-globe Beaux-Arts Belvedere lamp standards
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
  const stoneG: THREE.BufferGeometry[] = [];
  const brassG: THREE.BufferGeometry[] = [];
  const ironG: THREE.BufferGeometry[] = [];
  const woodG: THREE.BufferGeometry[] = [];
  const opalG: THREE.BufferGeometry[] = [];
  const medallionG: THREE.BufferGeometry[] = [];

  for (const b of GRAND_BELVEDERES) {
    buildOneBelvedere(b, stoneG, brassG, ironG, woodG, opalG, medallionG);
  }

  const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const roseTex = makeCompassRoseTexture(aniso);
  const medallionMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereRose',
    map: roseTex,
    roughness: 0.36,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const stoneMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereStone',
    map: ctx.materials.get('wallStone').map,
    color: new THREE.Color(0xf0e3cb),
    roughness: 0.54,
    metalness: 0.0,
    envMapIntensity: 0.72,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereWalnut',
    map: ctx.materials.get('wood').map,
    color: new THREE.Color(0x764c30),
    roughness: 0.44,
    metalness: 0.0,
  });
  const opalMat = new THREE.MeshStandardMaterial({
    name: 'grandBelvedereOpal',
    color: 0xfff1d6,
    emissive: 0xffc67e,
    emissiveIntensity: 2.3,
    roughness: 0.32,
  });

  root.add(mesh(finish(ctx, stoneG, 'wallStone'), stoneMat, true, true));
  root.add(mesh(finish(ctx, brassG, 'brass'), ctx.materials.get('brass'), true, true));
  root.add(mesh(finish(ctx, ironG, 'castIron'), ironPaint(ctx), true, true));
  root.add(mesh(finish(ctx, woodG, 'wood'), woodMat, true, true));
  root.add(mesh(mergeSimple(opalG), opalMat, false, false));
  root.add(mesh(mergeSimple(medallionG), medallionMat, false, true));

  return root;
}
