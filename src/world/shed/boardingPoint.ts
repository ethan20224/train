import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { MaterialLibrary } from '../../core/types';
import { BOARDING_POINTS, type BoardingPoint } from './layoutData';
import { plain } from './common';

/**
 * The Flagship boarding point at each Atrium portal (spec §8), on FW and FE: an oxblood wool runner bound with brass
 * edge rods from the walkway edge to the platform edge at the 4.0 m portal opening, two rows of polished brass stanchions with
 * braided rope swagged between them, and a walnut concierge lectern with a small brass desk lamp (emissive shade, no
 * real light). Placement and collision circles live in layoutData.ts (BOARDING_POINTS, shedObstacles).
 * Draw calls: carpet, brass, walnut, rope, leather, pages, shade = 7.
 */
const CARPET_TOP = 0.016;
const ROPE_Y = 0.86; // rope hook height on the post
const ROPE_SAG = 0.13;
const ROPE_R = 0.019;

type Bag = THREE.BufferGeometry[];

/** Rounded (bevelled) box by size, centred at the origin. */
function rbox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
}

function lathe(pts: readonly (readonly [number, number])[], seg = 20): THREE.BufferGeometry {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

/** Square frustum (tapered pedestal) with flat faces: bottom w0 x d0, top w1 x d1, height h, base at y = 0. */
function frustum(w0: number, d0: number, w1: number, d1: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, h, 4, 1, false);
  g.rotateY(Math.PI / 4);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setX(i, p.getX(i) * (top ? w1 : w0));
    p.setZ(i, p.getZ(i) * (top ? d1 : d0));
  }
  g.translate(0, h / 2, 0);
  const n = g.toNonIndexed();
  n.computeVertexNormals();
  return n;
}

function merge(gs: Bag): THREE.BufferGeometry {
  const m = mergeGeometries(gs.map((g) => plain(g)), false);
  if (!m) throw new Error('boardingPoint: merge failed');
  m.computeBoundingSphere();
  return m;
}

/** Wool runner texture: oxblood field with a faint lattice, a darker border band, double gilt pinstripe. */
function carpetTexture(lengthM: number, widthM: number): THREE.CanvasTexture {
  const ppm = 256; // pixels per metre
  const W = Math.round(lengthM * ppm);
  const H = Math.round(widthM * ppm);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');
  g.fillStyle = '#3a080d';
  g.fillRect(0, 0, W, H);
  // lattice of slim diamonds, a shade darker
  g.strokeStyle = 'rgba(20,2,4,0.35)';
  g.lineWidth = 3;
  const s = 0.3 * ppm;
  for (let x = -H; x < W + H; x += s) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + H, H);
    g.stroke();
    g.beginPath();
    g.moveTo(x, H);
    g.lineTo(x + H, 0);
    g.stroke();
  }
  // a small gilt-thread knot at each lattice crossing
  g.fillStyle = 'rgba(176,128,58,0.55)';
  for (let x = 0; x < W + s; x += s) {
    for (let y = 0; y < H + s; y += s) {
      for (const [ox, oy] of [[0, 0], [s / 2, s / 2]] as const) {
        const px = x + ox - ((H / 2) % s);
        const py = y + oy;
        g.beginPath();
        g.moveTo(px, py - 5);
        g.lineTo(px + 5, py);
        g.lineTo(px, py + 5);
        g.lineTo(px - 5, py);
        g.closePath();
        g.fill();
      }
    }
  }
  // border band (long sides; the short ends run under the nosing / to the sill)
  const band = 0.16 * ppm;
  g.fillStyle = '#2c0609';
  g.fillRect(0, 0, W, band);
  g.fillRect(0, H - band, W, band);
  g.fillStyle = '#b8893e';
  for (const y of [band - 10, band - 4, H - band + 2, H - band + 8]) g.fillRect(0, y, W, 2);
  // wool: fine fibre noise
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  let seed = 1234567;
  const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 18;
    d[i] = Math.max(0, Math.min(255, d[i]! + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1]! + n * 0.4));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2]! + n * 0.4));
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Braid: diagonal strands round the rope (u along the rope, v around it). Tiles every BRAID_PITCH metres. */
const BRAID_PITCH = 0.06;
function ropeTexture(): THREE.CanvasTexture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d canvas');
  g.fillStyle = '#3a080d';
  g.fillRect(0, 0, S, S);
  for (let k = -2; k < 4; k++) {
    const grad = g.createLinearGradient(0, 0, S / 2, S / 2);
    grad.addColorStop(0, '#2a0508');
    grad.addColorStop(0.5, '#8a2a2e');
    grad.addColorStop(1, '#2a0508');
    g.fillStyle = grad;
    g.beginPath();
    const o = k * (S / 2);
    g.moveTo(o, 0);
    g.lineTo(o + S / 2 - 6, 0);
    g.lineTo(o + S - 6, S);
    g.lineTo(o + S / 2, S);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Local frame of a boarding point: +x toward the door, origin at the head of the runner at the door's z. */
function frameOf(b: BoardingPoint): THREE.Matrix4 {
  const m = new THREE.Matrix4().makeRotationY(b.dir > 0 ? 0 : Math.PI);
  m.setPosition(b.runnerX0, 0, b.doorZ);
  return m;
}

export function buildBoardingPoint(lib: MaterialLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'boardingPoint';
  const brass: Bag = [];
  const walnut: Bag = [];
  const rope: Bag = [];
  const leather: Bag = [];
  const pages: Bag = [];
  const shade: Bag = [];
  const carpet: Bag = [];
  const put = (bag: Bag, g: THREE.BufferGeometry, m: THREE.Matrix4): void => {
    bag.push(plain(g.index ? g.toNonIndexed() : g).applyMatrix4(m));
  };

  // ---------------------------------------------------------------- shared prototypes
  // Stanchion: weighted domed base, waisted neck, slim shaft, collar with rope eye, urn finial. Profile (r, y) in m.
  const stanchion = lathe([
    [0.001, 0], [0.163, 0], [0.168, 0.008], [0.166, 0.018], [0.152, 0.034], [0.124, 0.052], [0.088, 0.066],
    [0.058, 0.08], [0.042, 0.1], [0.036, 0.12], [0.044, 0.132], [0.044, 0.144], [0.026, 0.156], [0.021, 0.18],
    [0.019, 0.82], [0.026, 0.83], [0.034, 0.845], [0.034, 0.875], [0.026, 0.89], [0.02, 0.9], [0.03, 0.915],
    [0.046, 0.94], [0.05, 0.962], [0.044, 0.985], [0.028, 1.0], [0.012, 1.01], [0.014, 1.022], [0.008, 1.032], [0.001, 1.034],
  ], 24);

  const ropeTex = ropeTexture();

  for (const b of BOARDING_POINTS) {
    const F = frameOf(b);
    const L = Math.abs(b.runnerX1 - b.runnerX0);
    const hw = b.runnerHalfW;

    // -------------------------------------------------------------- carpet runner (own UVs: the texture is laid to size)
    {
      const g = rbox(L, CARPET_TOP, hw * 2, 0.006);
      g.translate(L / 2, CARPET_TOP / 2, 0);
      const p = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / L, 0.5 + p.getZ(i) / (hw * 2));
      put(carpet, g, F);
    }
    // brass edge rods along both long sides, ball ends, and clips every ~0.6 m
    for (const s of [-1, 1]) {
      const z = s * (hw + 0.004);
      const rod = new THREE.CylinderGeometry(0.011, 0.011, L - 0.06, 12);
      rod.rotateZ(Math.PI / 2);
      rod.translate(L / 2, 0.013, z);
      put(brass, rod, F);
      for (const x of [0.03, L - 0.03]) {
        const k = new THREE.SphereGeometry(0.018, 12, 8);
        k.translate(x, 0.016, z);
        put(brass, k, F);
      }
      const nClip = Math.max(2, Math.round(L / 0.6));
      for (let i = 0; i <= nClip; i++) {
        const x = 0.12 + ((L - 0.24) * i) / nClip;
        const clip = rbox(0.03, 0.012, 0.05, 0.004);
        clip.translate(x, 0.006, z + s * 0.012);
        put(brass, clip, F);
      }
    }
    // brass nosing across the head of the runner and a slim threshold strip at the platform edge
    {
      for (const x of [0.012, L - 0.012]) {
        const nose = new THREE.CylinderGeometry(0.022, 0.022, hw * 2 + 0.05, 18, 1, false, Math.PI / 2, Math.PI);
        nose.rotateX(Math.PI / 2); // half-round dome up, axis along z
        nose.scale(1, 0.9, 1);
        nose.translate(x, 0, 0);
        put(brass, nose, F);
      }
    }

    // -------------------------------------------------------------- stanchions and swagged braided rope
    for (const s of [-1, 1]) {
      const z = s * b.rowDz;
      const xs = b.postXs.map((x) => Math.abs(x - b.runnerX0));
      for (const x of xs) put(brass, stanchion, new THREE.Matrix4().makeTranslation(x, 0, z).premultiply(F));
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i]! + 0.04;
        const c = xs[i + 1]! - 0.04;
        const span = c - a;
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 24; k++) {
          const t = k / 24;
          // catenary-like swag: deepest at mid-span
          pts.push(new THREE.Vector3(a + span * t, ROPE_Y - ROPE_SAG * Math.sin(Math.PI * t) ** 1.15, z));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.TubeGeometry(curve, 40, ROPE_R, 10, false);
        const len = curve.getLength();
        const uv = tube.getAttribute('uv');
        for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * len) / BRAID_PITCH, uv.getY(k));
        put(rope, tube, F);
        // brass end caps and snap hooks into the post eyes
        for (const [x0, dirx] of [[a, 1], [c, -1]] as const) {
          const cap = new THREE.CylinderGeometry(ROPE_R + 0.006, ROPE_R + 0.004, 0.07, 14);
          cap.rotateZ(Math.PI / 2);
          cap.translate(x0 + dirx * 0.03, ROPE_Y - 0.006, z);
          put(brass, cap, F);
          const hook = new THREE.TorusGeometry(0.016, 0.0045, 6, 14, Math.PI * 1.4);
          hook.rotateY(Math.PI / 2);
          hook.translate(x0 - dirx * 0.012, ROPE_Y + 0.004, z);
          put(brass, hook, F);
        }
      }
    }

    // -------------------------------------------------------------- walnut concierge lectern
    {
      const M = new THREE.Matrix4().makeRotationY(b.lectern.yaw);
      M.setPosition(b.lectern.x, 0, b.lectern.z);
      const W = (g: THREE.BufferGeometry): void => put(walnut, g, M);
      const B = (g: THREE.BufferGeometry): void => put(brass, g, M);
      // plinth on a brass kick plate
      B(rbox(0.66, 0.025, 0.52, 0.006).translate(0, 0.0125, 0));
      W(rbox(0.62, 0.07, 0.48, 0.012).translate(0, 0.06, 0));
      W(rbox(0.58, 0.03, 0.44, 0.01).translate(0, 0.105, 0));
      // tapered pedestal
      W(frustum(0.44, 0.34, 0.54, 0.4, 0.84).translate(0, 0.12, 0));
      // raised & fielded panel on the guest face (-z) and the two sides, brass bead round the guest panel
      const fz = -(0.17 + (0.2 - 0.17) * 0.5) - 0.012; // mid-height face position (frustum leans out ~0.03)
      W(rbox(0.36, 0.52, 0.03, 0.01).translate(0, 0.55, fz));
      W(rbox(0.28, 0.42, 0.03, 0.012).translate(0, 0.55, fz - 0.012));
      for (const sx of [-1, 1]) {
        const side = rbox(0.03, 0.5, 0.24, 0.01);
        side.translate(sx * (0.245 + 0.006), 0.55, 0);
        W(side);
      }
      for (const y of [0.28, 0.82]) B(rbox(0.38, 0.008, 0.012, 0.003).translate(0, y, fz - 0.006));
      // engraved brass name plate on the guest panel
      B(rbox(0.2, 0.055, 0.006, 0.002).translate(0, 0.66, fz - 0.03));
      // cornice: two stepped mouldings
      W(rbox(0.6, 0.04, 0.46, 0.01).translate(0, 0.98, 0));
      W(rbox(0.66, 0.035, 0.5, 0.012).translate(0, 1.015, 0));
      // sloped desk: high at the guest side (-z), falling toward the concierge (+z), with a brass book ledge
      const slope = 0.2;
      const desk = rbox(0.7, 0.04, 0.54, 0.012);
      desk.rotateX(slope);
      desk.translate(0, 1.07, 0);
      W(desk);
      const lipZ = 0.27 * Math.cos(slope);
      const lipY = 1.07 - 0.27 * Math.sin(slope);
      B(rbox(0.66, 0.035, 0.014, 0.004).translate(0, lipY + 0.03, lipZ - 0.004));
      // guest ledger lying open-ready (closed, leather-bound) on the slope
      const book = new THREE.Matrix4().makeRotationX(slope).setPosition(0.06, 1.07 + 0.02 * Math.cos(slope), 0.02);
      const bk = new THREE.Matrix4().multiplyMatrices(M, book);
      put(leather, rbox(0.34, 0.04, 0.25, 0.006).translate(0, 0.02, 0), bk);
      put(pages, new THREE.BoxGeometry(0.325, 0.032, 0.235).translate(0.006, 0.02, 0), bk);
      put(brass, rbox(0.05, 0.006, 0.05, 0.002).translate(-0.15, 0.041, -0.1), bk);
      // brass desk lamp on the high back corner: weighted foot, stem, swan-neck arm, emissive opal shade
      const lx = -0.25;
      const lz = -0.2;
      const ly = 1.07 + 0.2 * Math.sin(slope) + 0.012;
      B(lathe([[0.001, 0], [0.052, 0], [0.052, 0.012], [0.04, 0.02], [0.014, 0.03], [0.009, 0.04], [0.001, 0.04]], 20).translate(lx, ly, lz));
      B(new THREE.CylinderGeometry(0.007, 0.008, 0.26, 10).translate(lx, ly + 0.17, lz));
      const neck = new THREE.CatmullRomCurve3([
        new THREE.Vector3(lx, ly + 0.29, lz),
        new THREE.Vector3(lx, ly + 0.33, lz + 0.02),
        new THREE.Vector3(lx + 0.06, ly + 0.36, lz + 0.08),
        new THREE.Vector3(lx + 0.13, ly + 0.34, lz + 0.14),
      ]);
      B(new THREE.TubeGeometry(neck, 16, 0.006, 8, false));
      const sx = lx + 0.13;
      const sy = ly + 0.34;
      const sz = lz + 0.14;
      B(lathe([[0.001, 0.02], [0.014, 0.02], [0.016, 0.0], [0.001, 0.0]], 14).translate(sx, sy - 0.01, sz));
      put(shade, lathe([[0.012, 0.0], [0.03, -0.012], [0.052, -0.048], [0.058, -0.066], [0.05, -0.066], [0.001, -0.066]], 24).translate(sx, sy, sz), M);
      B(new THREE.TorusGeometry(0.057, 0.003, 6, 24).rotateX(Math.PI / 2).translate(sx, sy - 0.066, sz));
    }
  }

  // ---------------------------------------------------------------- materials + meshes
  const L0 = Math.abs(BOARDING_POINTS[0]!.runnerX1 - BOARDING_POINTS[0]!.runnerX0);
  const carpetMap = carpetTexture(L0, BOARDING_POINTS[0]!.runnerHalfW * 2);
  const carpetMat = new THREE.MeshPhysicalMaterial({
    name: 'boardingCarpet',
    map: carpetMap,
    roughness: 0.96,
    metalness: 0,
    sheen: 0.6,
    sheenColor: new THREE.Color(0x6a2226),
    sheenRoughness: 0.6,
  });
  const walnutMat = lib.get('flagshipWalnut').clone();
  walnutMat.name = 'lecternWalnut';
  walnutMat.roughness = 0.42;
  walnutMat.color.multiply(new THREE.Color(0x9a7a68));
  const ropeMat = new THREE.MeshStandardMaterial({ name: 'stanchionRope', map: ropeTex, roughness: 0.72, metalness: 0 });
  const leatherMat = new THREE.MeshStandardMaterial({ name: 'ledgerLeather', color: 0x2a1410, roughness: 0.55 });
  const pagesMat = new THREE.MeshStandardMaterial({ name: 'ledgerPages', color: 0xe8dcc0, roughness: 0.9 });
  const shadeMat = new THREE.MeshStandardMaterial({ name: 'lecternShade', color: 0xfff0d0, emissive: 0xffc070, emissiveIntensity: 2.4, roughness: 0.35, side: THREE.DoubleSide });

  const add = (bag: Bag, mat: THREE.Material, cast: boolean, worldUV?: Parameters<MaterialLibrary['tileSize']>[0]): void => {
    let g = merge(bag);
    if (worldUV) g = lib.applyWorldUVs(g, lib.tileSize(worldUV));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    root.add(m);
  };
  add(carpet, carpetMat, false);
  add(brass, lib.get('brass'), true, 'brass');
  add(walnut, walnutMat, true, 'flagshipWalnut');
  add(rope, ropeMat, true);
  add(leather, leatherMat, true);
  add(pages, pagesMat, false);
  add(shade, shadeMat, false);
  return root;
}
