import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../../core/types';
import {
  FUNICULAR, GATE_ARC, LANDINGS, LIFTS, LIFT_LOBBY, OCULUS, THRESHOLD, THRESHOLD_BENCHES, VOID, VOID_DETAIL,
  fareLines, funPortalHalfAng, thresholdRibAngles,
} from '../../../layoutMetro';
import { LINE_COLORS } from '../../../metro/trainModel';
import type { MetroAssets } from '../assets';
import { partsByMat, placed, triCountOf, voidMaterial, type MatPart } from './glbParts';

/**
 * The Threshold's "cathedral of light" architecture (Threshold v2): the drum ribs (variant B, leaning inward) with the glowing opal
 * panels and dark skirting between them, three stone benches on the south arc, and the stone floor with its dark bands and the
 * three enamel line inlays. Everything is static world-space geometry merged per material (the ribs, panels and benches come from
 * public/metro/threshold/{rib,bench}.glb; materials are keyed off the node's `userData.mat`):
 *   ribs: paint 1, stone (rib cores + panel trays + skirting) 1, opal 1; benches 3; floor: pale stone 1, dark stone 1, enamel 1.
 * There is no baking: the diffuse parts take the shared analytic void light; the opal panels are emitters.
 */

const { cx: CX, cz: CZ } = OCULUS;
const TAU = Math.PI * 2;

const Y0 = THRESHOLD.y;
const R_WALL = THRESHOLD.rOuter;
const STEP = TAU / 60; // the rib pitch (6 degrees)

export interface ThresholdArchitecture {
  group: THREE.Group;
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
  /** Enamel inlays: strip width, centre pitch (40 mm strips with 60 mm gaps), height above the stone. */
  inlayWidth: 0.04, inlayPitch: 0.1, inlayLift: 0.001,
} as const;

/** Rib indices (into the kept-rib list) that are portal ribs (1.5 times wider). */
function portalRibIndices(angles: readonly number[]): Set<number> {
  const out = new Set<number>();
  const n = angles.length;
  // the two nearest each side of the funicular portal skip: the list runs from just after the skip round to just before it
  out.add(0); out.add(1); out.add(n - 1); out.add(n - 2);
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
  const paint = voidMaterial(lib, 'metroWhitePaint', { voidLight: true, tag: 'arch' });
  const stonePale = voidMaterial(lib, 'metroStonePale', { voidLight: true, tag: 'arch' });
  const stoneDark = voidMaterial(lib, 'metroStoneDark', { voidLight: true, tag: 'arch' });
  const oak = voidMaterial(lib, 'metroOakPale', { voidLight: true, tag: 'arch' });
  // the opal panels are emitters: the GLB's vertex colour grades the glow from the foot (dim) to the top (full)
  const opal = voidMaterial(lib, 'metroOpal', { tag: 'arch' });
  opal.vertexColors = true;
  opal.emissiveIntensity = 0.75; // HDR 1.6 clips to white on screen; the rib silhouettes need the panel just under that
  {
    const prev = opal.onBeforeCompile.bind(opal);
    opal.onBeforeCompile = (shader, renderer) => {
      prev(shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
    };
    const key = opal.customProgramCacheKey.bind(opal);
    opal.customProgramCacheKey = () => `${key()}|opalGrade`;
  }
  // bands and inlays are coplanar with the stone field: pull them toward the camera in depth
  const bandMat = (m: THREE.MeshStandardMaterial, f: number, tag: string): THREE.MeshStandardMaterial => {
    const c = m.clone();
    c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey;
    c.name = tag; c.polygonOffset = true; c.polygonOffsetFactor = f; c.polygonOffsetUnits = f;
    return c;
  };

  // ---- ribs, panels, skirting -------------------------------------------------------------------------------------------------
  const ribA = thresholdRibAngles();
  const portal = portalRibIndices(ribA);
  const parts = (name: string, color = false): Map<string, THREE.BufferGeometry> => new Map(partsByMat(assets.node(name), color).map((p: MatPart) => [p.mat, p.geo]));
  const rib = parts('rib:b'), ribP = parts('rib:portal_b');
  const panel = parts('rib:panel', true), skirt = parts('rib:skirting');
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
  // one panel + skirting per 6 degree gap, except the gaps the funicular portal opens into
  for (let k = 0; k < 60; k++) {
    const a0 = k * STEP, a1 = a0 + STEP;
    // the gap [a0, a1] is dropped when it overlaps the portal [-halfAng, +halfAng] about east
    if (a0 < funPortalHalfAng || a1 > TAU - funPortalHalfAng) continue;
    const M = wallFrame(a0 + STEP / 2);
    opalGeos.push(placed(need(panel, 'metroOpal', 'rib:panel'), M));
    stoneGeos.push(placed(need(panel, 'metroStoneDark', 'rib:panel'), M), placed(need(skirt, 'metroStoneDark', 'rib:skirting'), M));
  }

  // ---- floor -------------------------------------------------------------------------------------------------------------------
  const tilePale = lib.tileSize('metroStonePale'), tileDark = lib.tileSize('metroStoneDark');
  const rH = THRESHOLD.rInner;
  const zChord = LANDINGS.thresholdBridge.zMin;
  const phiC = Math.asin((zChord - CZ) / rH);
  const holePts = circle(rH, 96, phiC, -Math.PI - phiC);
  const liftHoles = LIFTS.positions.map(([lx, lz]) => Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * TAU; return [lx + LIFTS.tubeR * Math.cos(a), lz + LIFTS.tubeR * Math.sin(a)] as [number, number]; }));
  const field = flat(lib, circle(FLOOR.rOut, 256, 0, TAU).slice(0, 256), [holePts, ...liftHoles], Y0, tilePale);
  mk([field], stonePale, 'thresholdFloor');

  const darkGeos: THREE.BufferGeometry[] = [];
  // 0.4 m skirting band under the ribs
  darkGeos.push(flat(lib, circle(FLOOR.rOut, 256, 0, TAU).slice(0, 256), [circle(FLOOR.skirtInner, 256, 0, TAU).slice(0, 256).reverse()], Y0, tileDark));
  // 0.5 m band round the sky-hole edge and along the bridge chord
  {
    const outerArc = circle(rH + FLOOR.holeBand, 96, phiC, -Math.PI - phiC);
    const sector = [...outerArc, ...holePts.slice().reverse()];
    darkGeos.push(flat(lib, sector, [], Y0, tileDark));
    const xo = (rH + FLOOR.holeBand) * Math.cos(phiC);
    darkGeos.push(flat(lib, [[-xo, zChord], [xo, zChord], [xo, zChord + FLOOR.holeBand], [-xo, zChord + FLOOR.holeBand]], [], Y0, tileDark));
  }
  // 1.2 m band along the gate arc's unpaid side (cabinets reach 0.8 m either side of r)
  {
    const r0 = GATE_ARC.r + 0.8, r1 = r0 + FLOOR.arcBandWidth, n = 64, h = GATE_ARC.halfAngle;
    const at = (r: number, t: number): [number, number] => [CX + r * Math.sin(t), CZ + r * Math.cos(t)];
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= n; i++) pts.push(at(r1, h - (2 * h * i) / n));
    for (let i = n; i >= 0; i--) pts.push(at(r0, h - (2 * h * i) / n));
    darkGeos.push(flat(lib, pts, [], Y0, tileDark));
  }
  // the drum behind the panels: dark stone from the floor to the strata, open only where the funicular portal is
  {
    const R = R_WALL, yTop = VOID.eras[2].yTop, yPortalTop = Y0 + FUNICULAR.topStation.portalHeight;
    const strip = (y0: number, y1: number, a0: number, a1: number): THREE.BufferGeometry => {
      const n = Math.max(2, Math.ceil(((a1 - a0) / TAU) * 192));
      const pos: number[] = [], nor: number[] = [], idx: number[] = [];
      for (let i = 0; i <= n; i++) {
        const a = a0 + ((a1 - a0) * i) / n, c = Math.cos(a), s = Math.sin(a);
        pos.push(CX + R * c, y0, CZ + R * s, CX + R * c, y1, CZ + R * s);
        nor.push(-c, 0, -s, -c, 0, -s);
        if (i < n) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setIndex(idx);
      return lib.applyWorldUVs(g, tileDark);
    };
    stoneGeos.push(strip(yPortalTop, yTop, 0, TAU));
    stoneGeos.push(strip(Y0, yPortalTop, funPortalHalfAng, TAU - funPortalHalfAng));
  }
  // the stone of ribs, panels and skirting joins the floor bands in one dark-stone mesh (same material, same stone)
  // (the wall stone must NOT take the floor bands' depth pull, or the drum would show through the panels)
  mk([mergeGeometries(stoneGeos.map(uniformAttrs), false)!], stoneDark, 'thresholdWallStone');
  mk([mergeGeometries(darkGeos.map(uniformAttrs), false)!], bandMat(stoneDark, -1, 'arch:metroStoneDarkBand'), 'thresholdDarkBands');
  mk([paintGeos.length === 1 ? paintGeos[0]! : mergeGeometries(paintGeos.map(uniformAttrs), false)!], paint, 'thresholdRibs');
  mk(opalGeos.map((g) => g), opal, 'thresholdPanels');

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
    // colours: Meridian blue, Vesper green, Halcyon red (the line colours of the layout), one lane of the bundle each
    const C = { blue: LINE_COLORS.meridian, green: LINE_COLORS.vesper, red: LINE_COLORS.halcyon };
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
      ribbon(west(0), FLOOR.inlayWidth, Y0 + lift * 1.5, C.green),
      ribbon(west(-P), FLOOR.inlayWidth, Y0 + lift * 2, C.red),
      ribbon(east(0), FLOOR.inlayWidth, Y0 + lift * 1.5, C.green),
    ];
    const enamel = new THREE.MeshStandardMaterial({ name: 'arch:enamelInlay', color: 0xffffff, vertexColors: true, roughness: 0.22, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    mk(inl, enamel, 'thresholdInlays');
  }

  // ---- benches -------------------------------------------------------------------------------------------------------------------
  {
    const bench = parts('bench:south');
    const geos: Record<string, THREE.BufferGeometry[]> = { metroStonePale: [], metroStoneDark: [], metroOakPale: [] };
    for (const b of THRESHOLD_BENCHES) {
      const M = new THREE.Matrix4().makeTranslation(CX, Y0, CZ).multiply(new THREE.Matrix4().makeRotationY(-b.bearing));
      for (const k of Object.keys(geos)) geos[k]!.push(placed(need(bench, k, 'bench:south'), M));
    }
    mk(geos.metroStonePale!, stonePale, 'thresholdBenchStone');
    mk(geos.metroStoneDark!, stoneDark, 'thresholdBenchFoot');
    mk(geos.metroOakPale!, oak, 'thresholdBenchSeat');
  }

  return { group, stats: { calls, triangles } };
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
