import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../../core/types';
import {
  FUNICULAR, GATE_ARC, LANDINGS, LIFTS, LIFT_LOBBY, OCULUS, SEAL, THRESHOLD, THRESHOLD_BENCHES, VOID, VOID_DETAIL,
  fareLines, funPortalHalfAng, liftShaftOutline, nameBayFrameAngles, thresholdRibAngles,
} from '../../../layoutMetro';
import { excludeDirectionalLight } from '../../../lighting/sunMask';
import { tagThresholdEnv } from '../../../lighting/looks';
import type { MetroAssets } from '../assets';
import { sweep, v3, type Frame } from '../../concourse/geo';
import { BAY_ARCH, bayArchPath, bayArchY, installBayLight, roundRect, tunnelCeilY } from '../machine';
import { installCapturedBandAmbient, installSharedVoidLight } from '../voidLight';
import { THRESHOLD_LOOK } from './thresholdLight';
import { cullMergedParts } from '../instanceCull';
import { rosePieces, roseCircle, ROSE_R } from './centrepieces/rose';
import { partsByMat, placed, triCountOf, voidMaterial, type MatPart } from './glbParts';

/**
 * The Threshold's "cathedral of light" architecture (Threshold v2): the drum ribs (variant B, leaning inward) with a seamless curved
 * opal wall and dark skirting behind them, three stone benches on the south arc, and the stone floor with its dark bands and the
 * three enamel line inlays. Everything is static world-space geometry merged per material (ribs and benches come from
 * public/metro/threshold/{rib,bench}.glb; materials are keyed off the node's `userData.mat`):
 *   ribs: paint 1, stone (rib cores + drum + skirting + portal returns + floor bands + bench feet) 1, opal 1; benches oak 1;
 *   floor: pale stone 1, enamel 1.
 * There is no baking: the diffuse parts take the shared analytic void light; the opal wall is an emitter with a vertical gradient.
 */

const { cx: CX, cz: CZ } = OCULUS;
const TAU = Math.PI * 2;

const Y0 = THRESHOLD.y;
const R_WALL = THRESHOLD.rOuter;
const R_PANEL = 19.95; // panel/skirting front radius (matches scripts/blender/assets/metro/rib.py panel_r)
const Y_SKIRT_TOP = Y0 + 0.4; // -29.6
const Y_PANEL_TOP = Y0 + 7.6; // -22.4
const OPAL_GRAD_LO = 0.62; // vertical luminous gradient at the panel foot (matches rib.py grad_lo)

/** Restrained non-emissive satin enamel tones (linear RGB) for the Threshold floor inlays (avoid neon glow under bright opal wall). */
const ENAMEL_COLORS = {
  blue: [0.014, 0.048, 0.24],
  green: [0.008, 0.145, 0.068],
  red: [0.24, 0.01, 0.016],
} as const satisfies Record<string, readonly [number, number, number]>;

export interface ThresholdArchitecture {
  group: THREE.Group;
  /** Per frame, once the camera has moved: draws only the span of ribs in view. */
  cull(camera: THREE.PerspectiveCamera): void;
  stats: { calls: number; triangles: number };
}

/** Floor layout (metres). */
export const FLOOR = {
  /** Radius the field runs out to (a hair into the drum wall, as the old deck did). */
  rOut: R_WALL + VOID_DETAIL.deck.wallOverlap,
  /** Dark band round the sky-hole edge (and along the bridge chord). */
  holeBand: 0.5,
  /** Dark skirting band under the ribs. */
  skirtInner: 19.6,
  /** Dark band on the unpaid side of the gate arc (cabinets end at r = arc r + 0.8). */
  arcBandWidth: 1.2,
  /** Enamel inlays: strip width, centre pitch (40 mm strips with 60 mm gaps), height above the stone (clears grazing depth precision). */
  inlayWidth: 0.04, inlayPitch: 0.1, inlayLift: 0.004,
} as const;

/** Rib indices (into the kept-rib list) that are portal ribs (1.5 times wider). */
function portalRibIndices(angles: readonly number[]): Set<number> {
  const out = new Set<number>();
  const n = angles.length;
  // the two nearest each side of the funicular portal skip: the list runs from just after the skip round to just before it
  out.add(0); out.add(1); out.add(n - 1); out.add(n - 2);
  // the two ribs framing the north name bay
  for (const f of nameBayFrameAngles()) out.add(angles.findIndex((b) => Math.abs(b - f) < 1e-9));
  // the two nearest each end of the lift-lobby sector (west wall between the lobby cross screens z = zMin and zMax)
  for (const z of [LIFT_LOBBY.zMin, LIFT_LOBBY.zMax]) {
    const a = ((Math.atan2(z - CZ, -Math.sqrt(R_WALL * R_WALL - (z - CZ) * (z - CZ))) % TAU) + TAU) % TAU;
    const dist = (b: number): number => { const d = Math.abs(b - a); return Math.min(d, TAU - d); };
    angles.map((b, i) => ({ i, d: dist(b) })).sort((p, q) => p.d - q.d).slice(0, 2).forEach((p) => out.add(p.i));
  }
  return out;
}

/** Matrix of a rib-frame node (origin on the wall face at angle `a`, +X into the room, Y up). */
function wallFrame(a: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(CX + R_WALL * Math.cos(a), Y0, CZ + R_WALL * Math.sin(a)).multiply(new THREE.Matrix4().makeRotationY(Math.PI - a));
}

/** Flat polygon (x, z) with holes as an upward-facing mesh at height y, UVs projected from world position at `tile` metres. */
function flat(lib: MaterialLibrary, outer: ReadonlyArray<readonly [number, number]>, holes: ReadonlyArray<ReadonlyArray<readonly [number, number]>>, y: number, tile: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(outer.map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.holes = holes.map((h) => new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  g.deleteAttribute('uv');
  return lib.applyWorldUVs(g, tile);
}

const circle = (r: number, n: number, a0 = 0, a1 = TAU): Array<[number, number]> =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [CX + r * Math.cos(a), CZ + r * Math.sin(a)] as [number, number]; });

/** Ribbon along a smooth path through `pts` (x, z): upward-facing, width `w`, y = `y`, vertex colour `rgb`. */
function ribbon(pts: ReadonlyArray<readonly [number, number]>, w: number, y: number, rgb: readonly [number, number, number]): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
  const n = Math.max(8, Math.ceil(curve.getLength() / 0.1));
  const p = curve.getSpacedPoints(n);
  const pos: number[] = [], col: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = p[Math.max(0, i - 1)]!, b = p[Math.min(n, i + 1)]!;
    let tx = b.x - a.x, tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz, nz = tx;
    pos.push(p[i]!.x + nx * w / 2, y, p[i]!.z + nz * w / 2, p[i]!.x - nx * w / 2, y, p[i]!.z - nz * w / 2);
    for (let k = 0; k < 2; k++) { col.push(...rgb); nor.push(0, 1, 0); }
    if (i < n) { const L = i * 2, R = L + 1; idx.push(L, L + 2, R, R, L + 2, R + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export function buildThresholdArchitecture(assets: MetroAssets, lib: MaterialLibrary): ThresholdArchitecture {
  const group = new THREE.Group();
  group.name = 'thresholdArchitecture';
  let calls = 0, triangles = 0;
  const mk = (geos: THREE.BufferGeometry[], mat: THREE.Material, name: string, order = 0): THREE.Mesh => {
    const geo = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false)!;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name; mesh.renderOrder = order; mesh.userData.noShadow = true;
    group.add(mesh);
    calls++; triangles += triCountOf(geo);
    return mesh;
  };

  // ---- materials ---------------------------------------------------------------------------------------------------------------
  const paint = voidMaterial(lib, 'metroWhitePaint', { voidLight: true, tag: 'arch', thrEnv: true });
  const marble = voidMaterial(lib, 'metroMarbleWhite', { voidLight: true, tag: 'arch', thrEnv: true });
  const stoneDark = voidMaterial(lib, 'metroStoneDark', { voidLight: true, tag: 'arch', thrEnv: true });
  const oak = voidMaterial(lib, 'metroOakPale', { voidLight: true, tag: 'arch', thrEnv: true });
  const ambient = (m: THREE.MeshStandardMaterial): void => installCapturedBandAmbient(m, { cx: CX, cz: CZ, radius: R_WALL, holeR: THRESHOLD.rInner }, THRESHOLD_LOOK.fill);
  for (const m of [paint, marble, stoneDark, oak]) ambient(m);
  for (const m of [paint, marble, stoneDark]) installBayLight(m); // the funicular bay, outside the drum, has its own glowing vault
  // the opal panels are emitters: the GLB's vertex colour grades the glow from the foot (dim) to the top (full)
  const opal = voidMaterial(lib, 'metroOpal', { tag: 'arch' });
  opal.vertexColors = true;
  opal.emissiveIntensity = 1.16; // peak luminance 0.88: under both bloom thresholds (0.9 surface, 1.0 deep), so the wall glows without haloing
  {
    const prev = opal.onBeforeCompile.bind(opal);
    opal.onBeforeCompile = (shader, renderer) => {
      prev(shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
    };
    const key = opal.customProgramCacheKey.bind(opal);
    opal.customProgramCacheKey = () => `${key()}|opalGrade`;
  }
  // ---- ribs, seamless curved opal wall, skirting -----------------------------------------------------------------------------
  const ribA = thresholdRibAngles();
  const portal = portalRibIndices(ribA);
  const parts = (name: string, color = false): Map<string, THREE.BufferGeometry> => new Map(partsByMat(assets.node(name), color).map((p: MatPart) => [p.mat, p.geo]));
  const rib = parts('rib:b'), ribP = parts('rib:portal_b');
  const need = (m: Map<string, THREE.BufferGeometry>, k: string, from: string): THREE.BufferGeometry => {
    const g = m.get(k);
    if (!g) throw new Error(`threshold architecture: ${from} has no "${k}" part`);
    return g;
  };
  const paintGeos: THREE.BufferGeometry[] = [], stoneGeos: THREE.BufferGeometry[] = [], opalGeos: THREE.BufferGeometry[] = [];
  ribA.forEach((a, i) => {
    const M = wallFrame(a), src = portal.has(i) ? ribP : rib, label = portal.has(i) ? 'rib:portal_b' : 'rib:b';
    paintGeos.push(placed(need(src, 'metroWhitePaint', label), M));
    stoneGeos.push(placed(need(src, 'metroStoneDark', label), M));
  });
  // Continuous inward-facing cylindrical wall at R_PANEL: eliminates the 0.22->0.12 m dark rib-slot stripes across the north name bay
  // and the 8 mm sub-pixel sub-panel slits that shimmered into vertical dashes in every bay.
  const yPortalTop = Y0 + FUNICULAR.topStation.portalHeight;
  const arcWall = (r: number, y0: number, y1: number, a0: number, a1: number, vGrad = false): THREE.BufferGeometry => {
    const n = Math.max(4, Math.ceil(((a1 - a0) / TAU) * 192));
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n, c = Math.cos(a), s = Math.sin(a);
      pos.push(CX + r * c, y0, CZ + r * s, CX + r * c, y1, CZ + r * s);
      nor.push(-c, 0, -s, -c, 0, -s);
      if (vGrad) {
        const g0 = OPAL_GRAD_LO + (1 - OPAL_GRAD_LO) * Math.min(1, Math.max(0, (y0 - Y_SKIRT_TOP) / (Y_PANEL_TOP - Y_SKIRT_TOP)));
        const g1 = OPAL_GRAD_LO + (1 - OPAL_GRAD_LO) * Math.min(1, Math.max(0, (y1 - Y_SKIRT_TOP) / (Y_PANEL_TOP - Y_SKIRT_TOP)));
        col.push(g0, g0, g0, g1, g1, g1);
      }
      if (i < n) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 2, b + 3, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (vGrad) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return vGrad ? g : lib.applyWorldUVs(g, lib.tileSize('metroStoneDark'));
  };
  // Horizontal return ring closing the 5 cm step between R_PANEL and R_WALL (`ny`: +1 facing up, -1 facing down).
  const arcCap = (y: number, a0: number, a1: number, ny: 1 | -1): THREE.BufferGeometry => {
    const n = Math.max(4, Math.ceil(((a1 - a0) / TAU) * 192));
    const pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n, c = Math.cos(a), s = Math.sin(a);
      pos.push(CX + R_PANEL * c, y, CZ + R_PANEL * s, CX + R_WALL * c, y, CZ + R_WALL * s);
      nor.push(0, ny, 0, 0, ny, 0);
      if (i < n) {
        const b = i * 2;
        if (ny > 0) idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        else idx.push(b, b + 2, b + 1, b + 2, b + 3, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return lib.applyWorldUVs(g, lib.tileSize('metroStoneDark'));
  };
  // Vertical jamb closing the 5 cm step at the funicular portal edges (`side`: +1 at +halfAng, -1 at -halfAng).
  const portalJamb = (a: number, side: 1 | -1): THREE.BufferGeometry => {
    const c = Math.cos(a), s = Math.sin(a);
    const nx = s * side, nz = -c * side; // toward the portal interior (a = 0)
    const p0 = [CX + R_PANEL * c, Y0, CZ + R_PANEL * s], p1 = [CX + R_WALL * c, Y0, CZ + R_WALL * s];
    const p2 = [CX + R_WALL * c, yPortalTop, CZ + R_WALL * s], p3 = [CX + R_PANEL * c, yPortalTop, CZ + R_PANEL * s];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p3], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz], 3));
    g.setIndex(side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    return lib.applyWorldUVs(g, lib.tileSize('metroStoneDark'));
  };
  // the wall runs round from one side of the funicular's portal to the other, with one doorway in it: the escape stair's (shelter/seal/stairView.ts)
  const DOOR = SEAL.stair.door, doorHalf = Math.asin((DOOR.half + 0.03) / R_PANEL), yDoor = Y0 + DOOR.height + 0.05;
  const round = (f: (a0: number, a1: number) => THREE.BufferGeometry): THREE.BufferGeometry[] => [f(funPortalHalfAng, SEAL.stair.azimuth - doorHalf), f(SEAL.stair.azimuth + doorHalf, TAU - funPortalHalfAng)];
  const over = [SEAL.stair.azimuth - doorHalf, SEAL.stair.azimuth + doorHalf] as const;
  opalGeos.push(
    ...round((a, b) => arcWall(R_PANEL, Y_SKIRT_TOP, yPortalTop, a, b, true)), arcWall(R_PANEL, yDoor, yPortalTop, ...over, true),
    arcWall(R_PANEL, yPortalTop, Y_PANEL_TOP, 0, TAU, true),
  );
  stoneGeos.push(
    ...round((a, b) => arcWall(R_PANEL, Y0, Y_SKIRT_TOP, a, b, false)),
    ...round((a, b) => arcCap(Y_SKIRT_TOP, a, b, 1)),
    arcCap(Y_PANEL_TOP, 0, TAU, -1),
    arcCap(yPortalTop, -funPortalHalfAng, funPortalHalfAng, -1),
    portalJamb(funPortalHalfAng, 1),
    portalJamb(TAU - funPortalHalfAng, -1),
  );

  // ---- floor -------------------------------------------------------------------------------------------------------------------
  const tilePale = lib.tileSize('metroMarbleWhite'), tileDark = lib.tileSize('metroStoneDark');
  const rH = THRESHOLD.rInner;
  const zChord = LANDINGS.thresholdBridge.zMin;
  const phiC = Math.asin((zChord - CZ) / rH);
  const holePts = circle(rH, 96, phiC, -Math.PI - phiC);
  const liftHoles = LIFTS.positions.map((_, i) => liftShaftOutline(i));
  // Dark regions are CUT OUT of the pale field (shared edges, no coplanar overlap): hole band + chord strip, gate-arc band, skirting ring.
  const xo = (rH + FLOOR.holeBand) * Math.cos(phiC);
  const holeBand: Array<[number, number]> = [
    [-xo, zChord + FLOOR.holeBand], [xo, zChord + FLOOR.holeBand], ...circle(rH + FLOOR.holeBand, 96, phiC, -Math.PI - phiC),
  ];
  const arcBand: Array<[number, number]> = [];
  {
    const r0 = GATE_ARC.r + 0.8, r1 = r0 + FLOOR.arcBandWidth, rm = (r0 + r1) / 2, rc = FLOOR.arcBandWidth / 2;
    const n = 64, nc = 12, h = GATE_ARC.halfAngle;
    const at = (r: number, t: number): [number, number] => [CX + r * Math.sin(t), CZ + r * Math.cos(t)];
    const cap = (th: number, sgn: 1 | -1): void => {
      const cx = CX + rm * Math.sin(th), cz = CZ + rm * Math.cos(th);
      const urx = Math.sin(th), urz = Math.cos(th);
      const utx = Math.cos(th) * sgn, utz = -Math.sin(th) * sgn;
      for (let i = 1; i < nc; i++) {
        const a = (i / nc) * Math.PI;
        const rr = sgn < 0 ? Math.cos(a) : -Math.cos(a);
        arcBand.push([cx + rc * (rr * urx + Math.sin(a) * utx), cz + rc * (rr * urz + Math.sin(a) * utz)]);
      }
    };
    for (let i = 0; i <= n; i++) arcBand.push(at(r1, h - (2 * h * i) / n));
    cap(-h, -1); // west semicircular end (r1 -> r0, echoing the rounded gate cabinet ends)
    for (let i = n; i >= 0; i--) arcBand.push(at(r0, h - (2 * h * i) / n));
    cap(h, 1); // east semicircular end (r0 -> r1)
  }
  const skirtIn = circle(FLOOR.skirtInner, 256, 0, TAU).slice(0, 256);
  const paleGeos: THREE.BufferGeometry[] = [flat(lib, skirtIn, [holeBand, arcBand, roseCircle(ROSE_R.out), ...liftHoles], Y0, tilePale)];
  const darkGeos: THREE.BufferGeometry[] = [
    flat(lib, circle(FLOOR.rOut, 256, 0, TAU).slice(0, 256), [skirtIn.slice().reverse()], Y0, tileDark), // 0.4 m skirting band under the ribs
    flat(lib, holeBand, [holePts], Y0, tileDark), // 0.5 m band round the sky-hole edge, widening to the bridge chord strip
    flat(lib, arcBand, [], Y0, tileDark), // 1.2 m band along the gate arc's unpaid side (cabinets reach 0.8 m either side of r)
  ];
  // compass rose under the pendulum: marble and dark stone here, its brass with the pendulum (centrepieces/pendulum.ts)
  const rose = rosePieces();
  for (const p of rose.pale) paleGeos.push(flat(lib, p.outer, p.holes, Y0, tilePale));
  for (const p of rose.dark) darkGeos.push(flat(lib, p.outer, p.holes, Y0, tileDark));
  // benches: stone joins the pale floor mesh, the foot the dark stone, the seat is the one oak draw call
  const oakGeos: THREE.BufferGeometry[] = [];
  {
    const bench = parts('bench:south');
    for (const b of THRESHOLD_BENCHES) {
      const M = new THREE.Matrix4().makeTranslation(CX, Y0, CZ).multiply(new THREE.Matrix4().makeRotationY(-b.bearing));
      paleGeos.push(placed(need(bench, 'metroStonePale', 'bench:south'), M));
      darkGeos.push(placed(need(bench, 'metroStoneDark', 'bench:south'), M));
      oakGeos.push(placed(need(bench, 'metroOakPale', 'bench:south'), M));
    }
  }
  // the drum behind the panels: dark stone from the floor to the strata, open only where the funicular portal is
  {
    const yTop = VOID.eras[2].yTop;
    stoneGeos.push(arcWall(R_WALL, yPortalTop, yTop, 0, TAU, false));
    stoneGeos.push(...round((a, b) => arcWall(R_WALL, Y0, yPortalTop, a, b, false)), arcWall(R_WALL, yDoor, yPortalTop, ...over, false));
  }
  buildFunicularBay({ lib, paint: paintGeos, pale: paleGeos, dark: darkGeos, opal: opalGeos, tilePale, tileDark });
  // draw calls: white marble (floor + bench stone), dark stone (wall, drum, skirting, floor bands, bench foot), paint ribs, opal wall, oak
  const merged = (g: THREE.BufferGeometry[]): THREE.BufferGeometry[] => {
    const m = mergeGeometries(g.map(uniformAttrs), false);
    if (!m) throw new Error('threshold architecture: mergeGeometries failed');
    return [m];
  };
  mk(merged(paleGeos), marble, 'thresholdPaleStone');
  mk(merged([...stoneGeos, ...darkGeos]), stoneDark, 'thresholdDarkStone');
  const ribCull = cullMergedParts(mk(merged(paintGeos), paint, 'thresholdRibs'), paintGeos);
  mk(opalGeos.length === 1 ? opalGeos : [mergeGeometries(opalGeos, false)!], opal, 'thresholdPanels');
  mk(merged(oakGeos), oak, 'thresholdBenchSeat');

  // ---- enamel inlays -------------------------------------------------------------------------------------------------------------
  {
    const lines = fareLines();
    const arc = lines.find((l) => l.id === 'arc')!;
    const lane = arc.lanes[Math.floor(arc.lanes.length / 2) - 1]!; // the centre lane (west of the middle cabinet)
    const f = lane.frame;
    const along = (s: number, off: number): [number, number] => [f.cx + f.ux * s - f.uz * off, f.cz + f.uz * s + f.ux * off];
    const sStart = -(0.8 + FLOOR.arcBandWidth) - 0.001; // outer edge of the unpaid band
    const sEnd = (zChord + FLOOR.holeBand - f.cz) / f.uz;
    const rBand = GATE_ARC.r + 0.8 + FLOOR.arcBandWidth / 2;
    const onArc = (t: number, r: number): [number, number] => [CX + r * Math.sin(t), CZ + r * Math.cos(t)];
    const lobby = lines.find((l) => l.id === 'lobby')!, fun = lines.find((l) => l.id === 'funicular')!;
    const lobbyZ = lobby.lanes.reduce((s, l) => s + l.z, 0) / lobby.lanes.length;
    const funLane = fun.lanes[fun.lanes.length - 1]!;
    const P = FLOOR.inlayPitch;
    const C = ENAMEL_COLORS;
    const west = (off: number): Array<[number, number]> => [
      along(sStart, off), along(sStart + 0.9, off), onArc(-0.12, rBand + off * 0.5), onArc(-0.4, rBand + off * 0.5), onArc(-0.7, rBand + off * 0.5),
      [LIFT_LOBBY.x + 1.4, lobbyZ + off], [LIFT_LOBBY.x - 0.6, lobbyZ + off], [LIFT_LOBBY.x - 1.2, lobbyZ + off],
    ];
    const east = (off: number): Array<[number, number]> => [
      along(sStart, off), along(sStart + 0.9, off), onArc(0.12, rBand + off * 0.5), onArc(0.4, rBand + off * 0.5), onArc(0.7, rBand + off * 0.5),
      [funLane.frame.cx - 2.8, funLane.z + 1.8 + off], [funLane.frame.cx - 1.4, funLane.z + off], [funLane.frame.cx + 0.9, funLane.z + off],
    ];
    const lift = FLOOR.inlayLift;
    const inl: THREE.BufferGeometry[] = [
      ribbon([along(sStart, P), along(sEnd, P)], FLOOR.inlayWidth, Y0 + lift, C.blue),
      ribbon(west(0), FLOOR.inlayWidth, Y0 + lift, C.green),
      ribbon(west(-P), FLOOR.inlayWidth, Y0 + lift, C.red),
      ribbon(east(0), FLOOR.inlayWidth, Y0 + lift + 0.0006, C.green),
    ];
    const enamel = new THREE.MeshStandardMaterial({
      name: 'arch:enamelInlay', color: 0xffffff, vertexColors: true, roughness: 0.28, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    installSharedVoidLight(enamel, 'arch:enamelInlay');
    ambient(enamel);
    excludeDirectionalLight(enamel);
    tagThresholdEnv(enamel);
    mk(inl, enamel, 'thresholdInlays');
  }

  return { group, cull: ribCull.update, stats: { calls, triangles } };
}

/**
 * The funicular's top station as a lit rib bay of the Threshold: the portal opening becomes an arch cut in the glowing wall with one heavy
 * white rib round it, and the bay behind it (outside the drum, x 20 to 24.9) repeats rib, opal and dark skirting as a vault. The tunnel,
 * screens and track belong to funicularView.ts.
 */
function buildFunicularBay(o: {
  lib: MaterialLibrary; tilePale: number; tileDark: number;
  paint: THREE.BufferGeometry[]; pale: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[]; opal: THREE.BufferGeometry[];
}): void {
  const xEnd = FUNICULAR.topStation.xMax + 0.12, H = BAY_ARCH.half, edge = FUNICULAR.pit.zMax - FUNICULAR.z, yTop = Y0 + FUNICULAR.topStation.portalHeight;
  const glow = (y: number): number => OPAL_GRAD_LO + (1 - OPAL_GRAD_LO) * Math.min(1, Math.max(0, (y - Y_SKIRT_TOP) / (Y_PANEL_TOP - Y_SKIRT_TOP)));
  const drumX = (r: number, dz: number): number => CX + Math.sqrt(r * r - dz * dz);
  /** Quad strip between two rows of points, facing `n(i)`; with the opal's vertical glow when `g` is given. */
  const strip = (a: THREE.Vector3[], b: THREE.Vector3[], n: (i: number) => THREE.Vector3, g?: (y: number) => number): THREE.BufferGeometry => {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
    a.forEach((p, i) => {
      const q = b[i]!, k = n(i);
      pos.push(p.x, p.y, p.z, q.x, q.y, q.z); nor.push(k.x, k.y, k.z, k.x, k.y, k.z);
      if (g) for (const y of [p.y, q.y]) { const v = g(y); col.push(v, v, v); }
      if (i + 1 < a.length) {
        const j = i * 2, e1 = b[i]!.clone().sub(p), e2 = a[i + 1]!.clone().sub(p);
        if (e1.cross(e2).dot(k) > 0) idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); else idx.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (g) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return g ? geo : o.lib.applyWorldUVs(geo, o.tileDark);
  };

  // spandrel: the drum's opal wall runs down to the arch
  {
    const n = 40, lo: THREE.Vector3[] = [], hi: THREE.Vector3[] = [];
    const hz = R_PANEL * Math.sin(funPortalHalfAng);
    for (let i = 0; i <= n; i++) { const dz = -hz + (2 * hz * i) / n, x = drumX(R_PANEL, dz); lo.push(v3(x, bayArchY(Math.min(H, Math.abs(dz))), CZ + dz)); hi.push(v3(x, yTop, CZ + dz)); }
    o.opal.push(strip(lo, hi, (i) => v3(CX - lo[i]!.x, 0, CZ - lo[i]!.z).normalize(), glow));
  }
  // vault and side walls: opal between the ribs, dark skirting below
  const path = bayArchPath(-0.02, 32).slice(1, -1);
  const wall: Array<readonly [number, number]> = [[-H - 0.02, Y_SKIRT_TOP], ...path, [H + 0.02, Y_SKIRT_TOP]];
  const inward = (i: number): THREE.Vector3 => {
    const p = wall[Math.max(0, i - 1)]!, q = wall[Math.min(wall.length - 1, i + 1)]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return v3(0, -(q[0] - p[0]) / l, (q[1] - p[1]) / l);
  };
  // the glow swells between the ribs and falls off toward each of them, so the vault reads as bays rather than one flat field
  const ribX = [21.25, 22.45, 23.65, xEnd - 0.07];
  for (let b = 0; b < ribX.length; b++) for (let k = 0; k < 6; k++) {
    const at = (q: number) => wall.map(([z, y]) => { const x0 = b === 0 ? drumX(R_WALL, Math.min(H, Math.abs(z))) - 0.02 : ribX[b - 1]!; return v3(x0 + ((ribX[b]! - x0) * q) / 6, y, CZ + z); });
    const swell = (q: number): number => 0.42 + 0.4 * Math.sin((Math.PI * q) / 6) ** 0.7;
    const g = strip(at(k), at(k + 1), inward, glow), c = g.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < c.count; i++) { const v = c.getX(i) * swell(k + (i % 2)); c.setXYZ(i, v, v, v); }
    o.opal.push(g);
  }
  for (const s of [-1, 1] as const) {
    const z = CZ + s * (H + 0.02), x0 = drumX(R_WALL, H) - 0.02;
    o.dark.push(strip([v3(x0, Y0, z), v3(xEnd, Y0, z)], [v3(x0, Y_SKIRT_TOP, z), v3(xEnd, Y_SKIRT_TOP, z)], () => v3(0, 0, -s)));
    // end wall either side of the tunnel
    const zi = CZ + s * 1.6;
    o.dark.push(strip([v3(xEnd, Y0, zi), v3(xEnd, Y0, z)], [v3(xEnd, Y_SKIRT_TOP, zi), v3(xEnd, Y_SKIRT_TOP, z)], () => v3(-1, 0, 0)));
  }
  {
    const n = 48, yc = tunnelCeilY(xEnd), zs = [...Array.from({ length: n + 1 }, (_, i) => -H + (2 * H * i) / n), -1.6001, -1.5999, 1.5999, 1.6001].sort((a, b) => a - b);
    const lo = zs.map((z) => v3(xEnd, Math.abs(z) < 1.6 ? yc : Y_SKIRT_TOP, CZ + z)), hi = zs.map((z) => v3(xEnd, bayArchY(z), CZ + z));
    o.opal.push(strip(lo, hi, () => v3(-1, 0, 0), (y) => 0.7 * glow(y)));
  }
  // ribs: the heavy one on the drum round the opening, then one every 1.2 m
  const archFrames = (xAt: (dz: number) => number): Frame[] => {
    const p = bayArchPath(0, 36);
    return p.map(([z, y], i) => {
      const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { o: v3(xAt(z), y, CZ + z), a: v3(0, (b[0] - a[0]) / l, -(b[1] - a[1]) / l), b: v3(1, 0, 0) }; // a = away from the opening
    });
  };
  o.paint.push(sweep(roundRect(-0.1, 0.2, -0.42, 0.14, 0.05, 4), archFrames((dz) => drumX(R_PANEL, dz)), { closed: true, caps: true }));
  for (const x of ribX) o.paint.push(sweep(roundRect(-0.22, 0.04, -0.075, 0.075, 0.03, 3), archFrames(() => x), { closed: true, caps: true }));
  // landings: pale stone with a dark band along the platform edge, meeting the drum's floor on its round edge
  for (const s of [-1, 1] as const) {
    const poly = (d0: number, d1: number): Array<[number, number]> => {
      const out: Array<[number, number]> = [[xEnd, CZ + s * d0], [xEnd, CZ + s * d1]];
      for (let i = 0; i <= 12; i++) { const d = d1 + ((d0 - d1) * i) / 12; out.push([drumX(FLOOR.rOut, d), CZ + s * d]); }
      return s > 0 ? out : out.reverse();
    };
    o.dark.push(flat(o.lib, poly(edge, edge + 0.36), [], Y0, o.tileDark));
    o.pale.push(flat(o.lib, poly(edge + 0.36, H + 0.02), [], Y0, o.tilePale));
  }
}

/** Same attribute set (position, normal, uv), indexed, so mixed parts merge. */
function uniformAttrs(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const pos = g.getAttribute('position');
  out.setAttribute('position', pos);
  if (g.getAttribute('normal')) out.setAttribute('normal', g.getAttribute('normal')); else { const t = g.clone(); t.computeVertexNormals(); out.setAttribute('normal', t.getAttribute('normal')); }
  out.setAttribute('uv', g.getAttribute('uv') ?? new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  out.setIndex(g.index ? g.index : [...Array(pos.count).keys()]);
  return out;
}
