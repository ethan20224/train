import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../core/types';
import {
  BRIDGE_BELLY, BRIDGE_GUARD, CANOPY_WALK, CAVERN, DISC, ESCALATOR, MERIDIAN, OCULUS, PLATFORM_KIT_FRAMES, PSD, SKY, METRO_TRAIN,
  bellyRibDrop, bellySkinY, bridgeSlotCentres, kitItems,
} from '../../layoutMetro';
import { doorOffsets, trackOf } from '../../metro/tracks';
import { formatTransomText } from '../../metro/choreography';
import { LINE_COLORS } from '../../metro/trainModel';
import { GeoBag, Soup, arcFrames, boxMM, latheMeters, sweep, v3, type Frame, type P2 } from '../concourse/geo';
import { bellyLineMaterial, installBellyWash } from './bridgeLight';
import { TERRAZZO, type MetroMaterials } from './materials';
import { LIFT_DETAIL, filleted, guideSlots, mastFrame, meridianKerbGeo, planSlab, rbox, slotLiners, wellBalustrade, wellHole } from './megaLift';
import { createPsdBank, type PsdController } from './psd';
import { buildSlabTracks } from './track';
import { solidSpans } from './trackside';

/**
 * The floating Meridian bridge (spec §2.6, §4; Phase 3 task P3-3).
 *
 * Builds:
 *  - White-painted steel box-girder bridge spanning the nave (z = 20..128), stopping 50 mm short of both end walls as a crisp expansion
 *    shadow gap everywhere except the two track beds, with fascia splice plates and warm 3200 K soffit coves along both long edges.
 *  - Its belly: a shallow vault of ribs in warm white, a ring beam round the disc well, one glazed slot per bay under each track, and two
 *    light lines per track that run ahead of an arriving train (`bridgeLight.ts`).
 *  - 22 instanced 30 mm polished stainless hanger assemblies (cast girder edge node + rod + 0.25 m flush sky rosette)
 *    every 9 m along both edges, hanging the bridge straight from the buried sky.
 *  - Pale fine-grain terrazzo island deck (y = -46) with thin brass strips on a 1.2 m grid, dark stone bands along both platform edges, the ink-blue satin enamel inlays
 *    running in them, and a low dark kerb round the disc well that frames the mega-lift masts. Cut for the well (with the
 *    guide-arm slots and mast openings) and F5, guarded everywhere by one low edge: dark stone kerb, clear glass, oak handrail with a warm line under it (BRIDGE_GUARD).
 *  - Full-height Meridian platform screen doors (`psd.ts`) and modern concrete slab tracks (`track.ts`).
 *
 * Budget: 17 draw calls (bridge, belly lines, oak rail, hangers, both PSD rows, both slab tracks).
 */

const BRIDGE_DETAIL = {
  /** Girder vertical profile (world Y): island stone top -46, box soffit -47.92, tapered outer wing -47.76. */
  stoneT: 0.06,
  wingTopY: MERIDIAN.railY - 0.58,     // -47.68 (matches track concrete plinth bottom cleanly)
  wingEdgeTopY: MERIDIAN.railY - 0.32, // -47.42 (outer curb lip rising beside track bed, clear of x = 11.54 plinth)
  wingBotY: -47.76,                    // aerodynamic outer wing underside
  spineBotY: -47.92,                   // central box girder underside
  girderChamfer: 0.03,
  /** Fascia splice plates: on every second rib of the belly. */
  splicePitch: 2 * BRIDGE_BELLY.ribPitch,
  spliceW: 0.34,
  spliceProud: 0.016,
  /** Warm 3200 K soffit cove pocket carved cleanly inside the solid outer curb (x = ±11.72..±12.14, 24 cm below curb top). */
  coveOuterLipW: 0.16,                 // lip at x = 12.14..12.30
  coveWidth: 0.42,                     // pocket at x = 11.72..12.14
  coveRecessY: -47.66,                 // 10 cm pocket above wingBotY (-47.76), 24 cm below wingEdgeTopY (-47.42)
  coveStripY: -47.685,                 // glowing 3200 K downward ribbon directly visible from Crossing & Skyhole
  /** Balustrade dimensions matching void Monolith language. */
  balH: 1.1,
  balGlassBot: 0.10,
  balGlassTop: 1.04,
  balPostPitch: 2.2,
  /** Hanger rod anchor Y on the girder outer edge & slight AA-safe visual radius (36 mm dia keeps hairline crisp at 40 m). */
  hangerBaseY: MERIDIAN.railY - 0.36,  // -47.46
  hangerVisualR: 0.018,
} as const;

/** Dark edge band inside the enamel inlay (m). */
const EDGE_BAND_IN = 0.3;

export interface MeridianBridgeBuild {
  group: THREE.Group;
  /** Screen door controllers indexed [track0 (northbound), track1 (southbound)], driven by Phase 4. */
  psdRows: [PsdController, PsdController];
  deepMaterials: THREE.Material[];
}

const ccw = (pts: readonly P2[]): P2[] => {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area < 0 ? [...pts].reverse() : [...pts];
};

function rectPts(x0: number, z0: number, x1: number, z1: number): Array<[number, number]> {
  return [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];
}

/** Emitter geometry reads positions and normals only. */
function bareLight(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  return g;
}

/** Extruded XZ slab with holes, top at yTop, thickness t. */
function slabGeo(
  outer: ReadonlyArray<readonly [number, number]>,
  holes: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
  yTop: number,
  t: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape(outer.map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.holes = holes.map((h) => new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 48 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, yTop - t, 0);
  return g;
}

/** Horizontal segment box along (x0,z0)-(x1,z1), thickness `th` across, height y0..y1. */
function segBox(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, th: number, ext = 0): THREE.BufferGeometry {
  const len = Math.hypot(x1 - x0, z1 - z0) + 2 * ext;
  const g = new THREE.BoxGeometry(len, y1 - y0, th);
  g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

function quadGeo(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ref: THREE.Vector3): THREE.BufferGeometry {
  const n = b.clone().sub(a).cross(c.clone().sub(a));
  const pts = n.dot(ref) >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Single precision hanger assembly prototype in local space (origin = girder edge anchor at y = 0, rising to y = height):
 * cast clevis fork + pin node, tapered collar, 30 mm tension rod, upper turnbuckle sleeve, and 0.25 m flush sky rosette.
 */
function buildHangerPrototype(height: number): THREE.BufferGeometry {
  const r = BRIDGE_DETAIL.hangerVisualR; // 0.018 m (36 mm dia: razor-thin hairline with clean MSAA continuity at 40 m)
  const rr = MERIDIAN.rosetteR + 0.015;  // 0.14 m (28 cm dia flush sky anchor rosette)
  const parts: THREE.BufferGeometry[] = [];
  const normGeo = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const out = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
    if (!out.getAttribute('normal')) out.computeVertexNormals();
    return out;
  };

  // 1. Cast structural node gripping the girder edge (y = -0.18 .. +0.34)
  const nodeProf: P2[] = [
    [0, -0.18], [0.068, -0.18], [0.08, -0.14], [0.08, 0.05], [0.055, 0.11], [0.038, 0.16],
    [0.038, 0.26], [r * 1.45, 0.31], [r, 0.34], [0, 0.34],
  ];
  parts.push(normGeo(latheMeters(nodeProf, 14, 1, 1)));
  // Clevis pin running along Z through the node head
  const pin = new THREE.CylinderGeometry(0.034, 0.034, 0.19, 12);
  pin.rotateX(Math.PI / 2);
  pin.translate(0, -0.04, 0);
  parts.push(normGeo(pin));

  // 2. Hairline tension rod rising straight to the sky
  const rodLen = height - 0.50;
  const rod = new THREE.CylinderGeometry(r, r, rodLen, 10, 1, false);
  rod.translate(0, 0.34 + rodLen / 2, 0);
  parts.push(normGeo(rod));

  // 3. Upper turnbuckle sleeve + crisp stepped flush sky anchor rosette (flush at y = height)
  const rosProf: P2[] = [
    [0, height - 0.24], [r, height - 0.24], [r * 1.6, height - 0.18], [0.042, height - 0.14],
    [0.042, height - 0.048], [0.072, height - 0.032], [rr - 0.012, height - 0.022],
    [rr, height - 0.010], [rr, height], [0, height],
  ];
  parts.push(normGeo(latheMeters(rosProf, 22, 1, 1)));

  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/** Straight prism of a (lateral, up) profile between two plan points, its ends sheared by `m0` / `m1` (m along per m of lateral) for mitred corners. */
function mitredRun(prof: readonly P2[], p0: readonly [number, number], p1: readonly [number, number], y: number, m0: number, m1: number, closed = true): THREE.BufferGeometry {
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), tx = (p1[0] - p0[0]) / len, tz = (p1[1] - p0[1]) / len;
  const a = v3(-tz, 0, tx), b = v3(0, 1, 0);
  const g = sweep(prof, [{ o: v3(p0[0], y, p0[1]), a, b }, { o: v3(p1[0], y, p1[1]), a, b }], { closed, caps: closed, smooth: 50 });
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - p0[0], dz = pos.getZ(i) - p0[1];
    const u = dx * -tz + dz * tx, d = u * (dx * tx + dz * tz < len / 2 ? m0 : m1);
    pos.setX(i, pos.getX(i) + tx * d); pos.setZ(i, pos.getZ(i) + tz * d);
  }
  return g;
}

/** Tapered rib across the bridge at `z`, over [x0, x1]: top edge on the skin, `wTop` wide there and `wBot` at its lower edge. */
function ribGeo(z: number, x0: number, x1: number, deep: boolean): THREE.BufferGeometry {
  const [ht, hb] = deep ? [0.15, 0.085] : [0.09, 0.05];
  const n = Math.max(2, Math.ceil((x1 - x0) / 0.8));
  const soup = new Soup();
  const at = (x: number): { t: number; b: number } => { const y = bellySkinY(x); return { t: y + 0.03, b: y - bellyRibDrop(x, deep) }; };
  const slope = (x: number): THREE.Vector3 => { const e = 0.01; return v3((at(x + e).b - at(x - e).b) / (2 * e), -1, 0).normalize(); };
  for (let i = 0; i < n; i++) {
    const xa = x0 + ((x1 - x0) * i) / n, xb = x0 + ((x1 - x0) * (i + 1)) / n, A = at(xa), B = at(xb), na = slope(xa), nb = slope(xb);
    soup.quad(v3(xa, A.b, z - hb), v3(xb, B.b, z - hb), v3(xb, B.b, z + hb), v3(xa, A.b, z + hb), na, nb, nb, na);
    for (const s of [-1, 1]) {
      const nn = v3(0, -(ht - hb) / 0.3, s).normalize();
      soup.quad(v3(xa, A.t, z + s * ht), v3(xb, B.t, z + s * ht), v3(xb, B.b, z + s * hb), v3(xa, A.b, z + s * hb), nn, nn, nn, nn);
    }
  }
  for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
    const A = at(x), nn = v3(s, 0, 0);
    soup.quad(v3(x, A.t, z - ht), v3(x, A.t, z + ht), v3(x, A.b, z + hb), v3(x, A.b, z - hb), nn, nn, nn, nn);
  }
  return soup.build();
}

export function buildMeridianBridge(lib: MaterialLibrary, kit: MetroMaterials, oak: THREE.Texture): MeridianBridgeBuild {
  const group = new THREE.Group();
  group.name = 'metroMeridianBridge';

  const { cx, cz } = OCULUS;
  const isl = MERIDIAN.island;
  const yTop = MERIDIAN.topY; // -46.0
  const hw = MERIDIAN.railDeckHalfWidth; // 12.3
  const zGapS = CAVERN.nave.zMin + MERIDIAN.expansionGap; // 20.05
  const zGapN = CAVERN.nave.zMax - MERIDIAN.expansionGap; // 127.95

  const steelBag = new GeoBag(lib, 'wallStone', kit.metersPerTile.whiteSteel);
  const paleBag = new GeoBag(lib, 'metroStonePale', TERRAZZO.cell);
  const darkBag = new GeoBag(lib, 'metroStoneDark');
  const inlayBag = new GeoBag(lib, 'wallStone', 1);
  const coveParts: THREE.BufferGeometry[] = [];
  const balMetalBag = new GeoBag(lib, 'castIron', kit.metersPerTile.stainless);
  const balGlassGeos: THREE.BufferGeometry[] = [];
  const oakGeos: THREE.BufferGeometry[] = [];
  const lineGeos: THREE.BufferGeometry[] = [];
  /** Lids over the slots that only the shadow camera sees: the garden below never gets sun patches from them. */
  const lidGeos: THREE.BufferGeometry[] = [];
  const slotS = bridgeSlotCentres(), slotRanges = slotS.map((c) => [c - BRIDGE_BELLY.slot.halfLength, c + BRIDGE_BELLY.slot.halfLength] as const);

  // ---- 1. White-painted steel box-girder bridge (z = 20.05 .. 127.95; 50 mm expansion gap at nave walls) ----
  {
    const D = BRIDGE_DETAIL;
    const ch = D.girderChamfer;
    const xIsl = isl.xMax; // 9.0
    const yGirderTop = yTop - D.stoneT; // -46.06

    // A. Central island structural box girder (z = 29 .. 119, x = -9 .. +9) cut cleanly for disc well + F5 openings.
    const islandHoles = [
      wellHole(true),
      ...MERIDIAN.f5OpeningX.map(([a, b]) => rectPts(a, MERIDIAN.f5OpeningZ[0], b, MERIDIAN.f5OpeningZ[1])),
    ];
    steelBag.add(slabGeo(rectPts(isl.xMin, isl.zMin, isl.xMax, isl.zMax), islandHoles, yGirderTop, yGirderTop - D.spineBotY));

    // Chamfered nose fascias closing the south (z = 29) and north (z = 119) ends of the island deck cleanly.
    const noseProf = ccw([
      [0, D.wingBotY], [0.18, D.wingBotY], [0.18, yGirderTop - ch], [0.18 - ch, yGirderTop], [0, yGirderTop],
    ]);
    for (const [zEnd, dirZ] of [[isl.zMin, -1], [isl.zMax, +1]] as const) {
      const fr: Frame[] = [
        { o: v3(isl.xMin, 0, zEnd), a: v3(0, 0, dirZ), b: v3(0, 1, 0) },
        { o: v3(isl.xMax, 0, zEnd), a: v3(0, 0, dirZ), b: v3(0, 1, 0) },
      ];
      steelBag.add(sweep(noseProf, fr, { closed: true, caps: true }));
    }

    // B. Full-nave steel track wings + recessed 3200 K soffit cove channel (z = 20.05 .. 127.95). The underside continues the belly's vault out
    // to the cove pocket inside the outer curb; under each track the plate is cut open for the glazed slots.
    const coveLipInnerX = hw - D.coveOuterLipW;              // 12.14
    const coveInnerX = coveLipInnerX - D.coveWidth;          // 11.72
    const curbInnerX = coveInnerX - 0.06;                    // 11.66 (clear of track plinth outer edge 11.54)
    for (const side of [-1, 1] as const) {
      const tx = side * MERIDIAN.trackX[1], hs = BRIDGE_BELLY.slot.halfWidth;
      const under = (xa: number, xb: number): P2[] => Array.from({ length: 5 }, (_, i) => { const x = xa + ((xb - xa) * i) / 4; return [side * x, bellySkinY(x)] as P2; });
      const xIn = xIsl - 0.1, xT = MERIDIAN.trackX[1];
      const outer: P2[] = [
        [side * coveInnerX, D.coveRecessY], [side * coveLipInnerX, D.coveRecessY], [side * coveLipInnerX, D.wingBotY],
        [side * (hw - ch), D.wingBotY], [side * hw, D.wingBotY + ch], [side * hw, D.wingEdgeTopY - ch], [side * (hw - ch), D.wingEdgeTopY],
        [side * curbInnerX, D.wingEdgeTopY], [side * (curbInnerX - 0.02), D.wingTopY],
      ];
      const full = ccw([...under(xIn, coveInnerX), ...outer, [side * xIn, D.wingTopY]]);
      const inboard = ccw([...under(xIn, xT - hs), [side * (xT - hs), D.wingTopY], [side * xIn, D.wingTopY]]);
      const outboard = ccw([...under(xT + hs, coveInnerX), ...outer, [side * (xT + hs), D.wingTopY]]);
      const run = (prof: P2[], za: number, zb: number): void => {
        steelBag.add(sweep(prof, [{ o: v3(0, 0, za), a: v3(1, 0, 0), b: v3(0, 1, 0) }, { o: v3(0, 0, zb), a: v3(1, 0, 0), b: v3(0, 1, 0) }], { closed: true, caps: true }));
      };
      const zSlots = slotRanges.map(([a, b]) => [cz + a, cz + b] as const); // the slot row is symmetric about the platform centre
      for (const [za, zb] of solidSpans(zGapS, zGapN, zSlots)) run(full, za, zb);
      for (const [za, zb] of zSlots) {
        run(inboard, za, zb); run(outboard, za, zb);
        // stainless lip round the slot and its laminated pane, set a little up the shaft
        const L = 0.034, lip = (x0: number, x1: number, a: number, b: number): void => { // follows the vault, 20 mm proud of it
          const y = (x: number): number => bellySkinY(x), prof = ccw([[x0, y(x0) - 0.02], [x1, y(x1) - 0.02], [x1, y(x1) + 0.03], [x0, y(x0) + 0.03]]);
          balMetalBag.add(sweep(prof, [{ o: v3(0, 0, a), a: v3(1, 0, 0), b: v3(0, 1, 0) }, { o: v3(0, 0, b), a: v3(1, 0, 0), b: v3(0, 1, 0) }], { closed: true, caps: true }));
        };
        lip(tx - hs - L, tx - hs, za - L, zb + L); lip(tx + hs, tx + hs + L, za - L, zb + L); lip(tx - hs, tx + hs, za - L, za); lip(tx - hs, tx + hs, zb, zb + L);
        balGlassGeos.push(boxMM(tx - hs, -47.855, za, tx + hs, -47.837, zb));
        const [lx0, lx1, ly, lz0, lz1] = [tx - hs - 0.05, tx + hs + 0.05, D.wingTopY - 0.02, za - 0.05, zb + 0.05];
        for (const n of [-1, 1]) lidGeos.push(quadGeo(v3(lx0, ly, lz0), v3(lx1, ly, lz0), v3(lx1, ly, lz1), v3(lx0, ly, lz1), v3(0, n, 0))); // both faces: the shadow pass draws back faces
      }

      // architectural bolt/splice-plate rhythm along the outer fascia (x = ±12.3)
      for (let z = cz - 8 * D.splicePitch; z <= cz + 8 * D.splicePitch + 0.01; z += D.splicePitch) {
        if (z < zGapS + 0.5 || z > zGapN - 0.5) continue;
        const x0 = side > 0 ? hw : -hw - D.spliceProud;
        const x1 = side > 0 ? hw + D.spliceProud : -hw;
        steelBag.add(boxMM(x0, D.wingBotY + 0.03, z - D.spliceW / 2, x1, D.wingEdgeTopY - 0.03, z + D.spliceW / 2));
      }

      // Warm 3200 K soffit cove ribbon cleanly exposed inside the carved outer pocket (runs full 108 m bridge length)
      const cx0 = side > 0 ? coveInnerX + 0.02 : -coveLipInnerX + 0.02;
      const cx1 = side > 0 ? coveLipInnerX - 0.02 : -(coveInnerX + 0.02);
      coveParts.push(quadGeo(
        v3(cx0, D.coveStripY, zGapS + 0.08), v3(cx1, D.coveStripY, zGapS + 0.08),
        v3(cx1, D.coveStripY, zGapN - 0.08), v3(cx0, D.coveStripY, zGapN - 0.08),
        v3(0, -1, 0),
      ));
      // Subtle angled warm diffuser on the inner cove wall facing outward so shallow views (crossing/skyhole) catch the warm wash
      const innerWallX = side > 0 ? coveInnerX + 0.015 : -(coveInnerX + 0.015);
      coveParts.push(quadGeo(
        v3(innerWallX, D.coveRecessY, zGapS + 0.08), v3(innerWallX, D.wingBotY + 0.01, zGapS + 0.08),
        v3(innerWallX, D.wingBotY + 0.01, zGapN - 0.08), v3(innerWallX, D.coveRecessY, zGapN - 0.08),
        v3(side, 0, 0),
      ));
    }

    // B2. Belly between the tracks: skin, ribs right across the bridge, ring beam round the disc well, flat recess round the F5 openings
    {
      const B = BRIDGE_BELLY, R = B.ring, [rx0, rx1] = B.f5Recess.x, [rz0, rz1] = B.f5Recess.z, xE = xIsl - 0.1;
      const inRecess = (x: number, z: number): boolean => Math.abs(x) > rx0 && Math.abs(x) < rx1 && z > rz0 && z < rz1;
      const steps = (a: number, b: number, d: number, extra: readonly number[] = []): number[] => {
        const n = Math.max(1, Math.round((b - a) / d));
        return [...new Set([...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), ...extra])].sort((p, q) => p - q);
      };
      const skin = new Soup();
      const down = (x: number): THREE.Vector3 => v3(((B.yEdge - B.yMid) * 2 * x) / B.edgeX ** 2, -1, 0).normalize();
      const patch = (xs: readonly number[], zs: readonly number[], skip: (x: number, z: number) => boolean): void => {
        for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
          const xa = xs[i]!, xb = xs[i + 1]!, za = zs[j]!, zb = zs[j + 1]!;
          if (skip((xa + xb) / 2, (za + zb) / 2)) continue;
          const ya = bellySkinY(xa), yb = bellySkinY(xb), na = down(xa), nb = down(xb);
          skin.quad(v3(xa, ya, za), v3(xb, yb, za), v3(xb, yb, zb), v3(xa, ya, zb), na, nb, nb, na);
        }
      };
      const zW0 = cz - R.rOuter - 0.2, zW1 = cz + R.rOuter + 0.2, coarse = steps(-xE, xE, 0.75, [-rx1, -rx0, rx0, rx1]);
      patch(coarse, [zGapS, zW0], () => false);
      patch(steps(-xE, xE, 0.3), steps(zW0, zW1, 0.3), (x, z) => Math.hypot(x - cx, z - cz) < R.rOuter - 0.32); // the ragged edge lies on the ring beam
      patch(coarse, [zW1, rz0, rz1, zGapN], inRecess);
      steelBag.add(skin.build());

      const ribEnds = B.edgeX - 0.1;
      const kMax = Math.floor((zGapN - cz) / B.ribPitch);
      const ribs = [zGapS + 0.17, ...Array.from({ length: 2 * kMax + 1 }, (_, i) => cz + (i - kMax) * B.ribPitch), zGapN - 0.17];
      ribs.forEach((z, i) => {
        const deep = i === 0 || i === ribs.length - 1 || Math.round((z - cz) / B.ribPitch) % 2 === 0;
        const dz = Math.abs(z - cz), cuts: Array<[number, number]> = [];
        if (dz < R.rOuter - 0.1) { const xr = Math.sqrt(R.rOuter ** 2 - dz ** 2) - 0.05; cuts.push([-xr, xr]); }
        if (z > rz0 - 0.15 && z < rz1 + 0.15) cuts.push([-rx1, -rx0], [rx0, rx1]);
        for (const [a, b] of solidSpans(-ribEnds, ribEnds, cuts)) if (b - a > 0.1) steelBag.add(ribGeo(z, a, b, deep));
      });

      const circle: P2[] = Array.from({ length: 96 }, (_, i) => { const t = (i / 96) * Math.PI * 2; return [cx + R.rOuter * Math.cos(t), cz + R.rOuter * Math.sin(t)]; });
      steelBag.add(planSlab(circle, R.yBottom, D.spineBotY + 0.02, 0.035, [wellHole(true)]));
      const up = v3(0, 1, 0), full = (r: number): Frame[] => arcFrames(v3(cx, R.yBottom - 0.003, cz), v3(1, 0, 0), v3(0, 0, 1), r, 0, Math.PI * 2, 96, up);
      coveParts.push(bareLight(sweep([[-0.025, 0], [0.025, 0]], full(5.56))));

      // recess frame: 60 mm plates standing 50 mm proud of the skin
      for (const sd of [-1, 1] as const) {
        const T = 0.06, lip = 0.05;
        for (const [x, dir] of [[rx0, -1], [rx1, 1]] as const) steelBag.add(boxMM(Math.min(sd * x, sd * (x + dir * T)), bellySkinY(x) - lip, rz0 - T, Math.max(sd * x, sd * (x + dir * T)), D.spineBotY + 0.01, rz1 + T));
        const xs = steps(rx0, rx1, 0.7);
        const prof = ccw([...xs.map((x): P2 => [sd * x, bellySkinY(x) - lip]), [sd * rx1, D.spineBotY + 0.01], [sd * rx0, D.spineBotY + 0.01]]);
        for (const [za, zb] of [[rz0 - T, rz0], [rz1, rz1 + T]] as const) steelBag.add(sweep(prof, [{ o: v3(0, 0, za), a: v3(1, 0, 0), b: up }, { o: v3(0, 0, zb), a: v3(1, 0, 0), b: up }], { closed: true, caps: true }));
      }

      // slim beams either side of each slot row carry the running light lines
      for (const tx of MERIDIAN.trackX) for (const o of [-1, 1]) {
        const x = tx + o * B.line.offset, y = bellySkinY(x) - bellyRibDrop(x, true) - 0.014, h = 0.07;
        const prof: P2[] = filleted([[-h, 0.16], [-h, 0, 0.02], [h, 0, 0.02], [h, 0.16]], 3);
        steelBag.add(sweep(ccw(prof), [{ o: v3(x, y, zGapS + 0.02), a: v3(1, 0, 0), b: up }, { o: v3(x, y, zGapN - 0.02), a: v3(1, 0, 0), b: up }], { closed: true, caps: true }));
        const w = B.line.width / 2;
        lineGeos.push(quadGeo(v3(x - w, y - 0.002, zGapS + 0.06), v3(x + w, y - 0.002, zGapS + 0.06), v3(x + w, y - 0.002, zGapN - 0.06), v3(x - w, y - 0.002, zGapN - 0.06), v3(0, -1, 0)));
      }
    }

    // C. Central spine deck between tracks beyond the island ends (z = 20.05..29.0 and 119.0..127.95, 50 mm short of walls)
    for (const [za, zb] of [[zGapS, isl.zMin], [isl.zMax, zGapN]] as const) {
      steelBag.add(boxMM(-xIsl + 0.1, D.spineBotY, za, xIsl - 0.1, D.wingTopY, zb));
    }

    // D. Track-bed invert plates extending cleanly from zGapS/N into all 4 Meridian portal bores (flush with bore sill -47.7)
    for (const tx of MERIDIAN.trackX) {
      steelBag.add(boxMM(tx - 1.75, MERIDIAN.railY - 0.6, CAVERN.nave.zMin - 0.4, tx + 1.75, D.wingTopY, zGapS + 0.05));
      steelBag.add(boxMM(tx - 1.75, MERIDIAN.railY - 0.6, zGapN - 0.05, tx + 1.75, D.wingTopY, CAVERN.nave.zMax + 0.4));
    }
  }

  // ---- 2. Island deck top: pale terrazzo field with brass strips, dark edge bands, flush ink-blue satin enamel inlays in them ----
  {
    // 0.08 m ink-blue enamel wayfinding line 0.5 m inside each PSD line (x = ±8.15), inlaid flush in the stone:
    // it lies in the dark band that borders the pale field.
    const inlayX = isl.xMax - PSD.inset - MERIDIAN.inlayOffset; // 8.15
    const hwI = MERIDIAN.inlayWidth / 2;
    const iz0 = isl.zMin + 0.35, iz1 = isl.zMax - 0.35;
    // the band shows 0.3 m inside the inlay (up to the car plaques) and runs on under the tactile strip and the screen doors
    const T = BRIDGE_DETAIL.stoneT, xb = inlayX - hwI - EDGE_BAND_IN, zb0 = iz0 + EDGE_BAND_IN, zb1 = iz1 - EDGE_BAND_IN;
    paleBag.add(slabGeo(rectPts(-xb, zb0, xb, zb1), [
      wellHole(true),
      ...MERIDIAN.f5OpeningX.map(([a, b]) => rectPts(a, MERIDIAN.f5OpeningZ[0], b, MERIDIAN.f5OpeningZ[1])),
    ], yTop, T));
    for (const side of [-1, 1]) {
      const [xa, xc] = side < 0 ? [isl.xMin, -inlayX - hwI] : [inlayX + hwI, isl.xMax];
      darkBag.add(slabGeo(rectPts(xa, isl.zMin, xc, isl.zMax), [], yTop, T));
      const [xd, xe] = side < 0 ? [-inlayX + hwI, -xb] : [xb, inlayX - hwI];
      darkBag.add(slabGeo(rectPts(xd, iz0, xe, iz1), [], yTop, T));
    }
    // the bands close across both island ends
    darkBag.add(slabGeo(rectPts(-inlayX - hwI, isl.zMin, inlayX + hwI, iz0), [], yTop, T));
    darkBag.add(slabGeo(rectPts(-inlayX - hwI, iz1, inlayX + hwI, isl.zMax), [], yTop, T));
    darkBag.add(slabGeo(rectPts(-xb, iz0, xb, zb0), [], yTop, T));
    darkBag.add(slabGeo(rectPts(-xb, zb1, xb, iz1), [], yTop, T));
    darkBag.add(meridianKerbGeo());

    for (const side of [-1, 1] as const) {
      const ix = side * inlayX;
      inlayBag.add(boxMM(ix - hwI, yTop - BRIDGE_DETAIL.stoneT, iz0, ix + hwI, yTop, iz1));
    }
  }

  // ---- 3. The low protective edge: dark stone kerb, clear glass, oak handrail with a warm line under it ----
  {
    const B = BRIDGE_DETAIL, G = BRIDGE_GUARD;
    const railProf = (y0: number): P2[] => filleted([[-G.railW / 2, y0, 0.016], [G.railW / 2, y0, 0.016], [G.railW / 2, y0 + G.railH, 0.014], [-G.railW / 2, y0 + G.railH, 0.014]], 3);
    const flat = G.railTop - G.railH; // underside of the oak
    const kerbProf = filleted([[-G.kerbW / 2, 0], [G.kerbW / 2, 0], [G.kerbW / 2, G.kerbH, 0.012], [-G.kerbW / 2, G.kerbH, 0.012]], 2);
    const oak = (g: THREE.BufferGeometry): void => { // the sweep's own UVs are metres along and round the rail: the plank texture is 2.4 x 1.12 m
      const uv = g.getAttribute('uv') as THREE.BufferAttribute, ou = oakGeos.length * 0.37;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.4 + ou, uv.getY(i) / 1.12 + ou * 0.6);
      oakGeos.push(g);
    };
    /** Handrail (and its light) along plan points; corners mitred. */
    const addRailLine = (pts: ReadonlyArray<readonly [number, number]>, full: boolean): void => {
      const turn = (i: number): number => {
        if (i <= 0 || i >= pts.length - 1) return 0;
        const [a, b, c] = [pts[i - 1]!, pts[i]!, pts[i + 1]!];
        const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
        return Math.tan(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) / 2);
      };
      for (let i = 0; i + 1 < pts.length; i++) {
        const p0 = pts[i]!, p1 = pts[i + 1]!, m0 = turn(i), m1 = -turn(i + 1);
        oak(mitredRun(railProf(flat), p0, p1, yTop, m0, m1));
        if (!full) continue;
        darkBag.add(mitredRun(kerbProf, p0, p1, yTop, m0, m1));
        balMetalBag.add(mitredRun([[-0.02, flat - 0.008], [0.02, flat - 0.008], [0.02, flat], [-0.02, flat]], p0, p1, yTop, m0, m1));
        for (const u of [-0.027, 0.027]) coveParts.push(bareLight(mitredRun([[u - 0.005, flat - 0.001], [u + 0.005, flat - 0.001]], p0, p1, yTop, m0, m1, false)));
      }
    };
    const addGlassRun = (pts: ReadonlyArray<readonly [number, number]>): void => {
      addRailLine(pts, true);
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, z0] = pts[i]!, [x1, z1] = pts[i + 1]!;
        const len = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.ceil(len / B.balPostPitch));
        const at = (k: number): [number, number] => [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n];
        for (let k = i === 0 ? 0 : 1; k <= n; k++) {
          const [px, pz] = at(k);
          balMetalBag.add(boxMM(px - 0.02, yTop, pz - 0.02, px + 0.02, yTop + flat, pz + 0.02));
        }
        for (let k = 0; k < n; k++) {
          const [ax, az] = at(k), [bx, bz] = at(k + 1), gl = Math.hypot(bx - ax, bz - az);
          if (gl <= 0.09) continue;
          const gx = (bx - ax) / gl, gz = (bz - az) / gl;
          balGlassGeos.push(segBox(ax + gx * 0.028, az + gz * 0.028, bx - gx * 0.028, bz - gz * 0.028, yTop + G.kerbH - 0.01, yTop + flat - 0.02, 0.012));
        }
      }
    };

    // Curved glass ring round the disc well (r = 4.06; the disc passes through without stopping here), open only at the four
    // steel-lined slots the lift's guide arms run through.
    const ring = wellBalustrade(yTop, G.kerbH, false);
    for (const g of ring.metal) balMetalBag.add(g);
    balGlassGeos.push(...ring.glass);
    for (const g of slotLiners(BRIDGE_BELLY.ring.yBottom - 0.006, yTop + LIFT_DETAIL.meridianKerb.raise + 0.002, LIFT_DETAIL.hole.r0, false)) balMetalBag.add(g);

    // the bridge's oak rail runs round it at hand height on stand-offs, open at the masts
    {
      const rRail = DISC.wellR + 0.15, cut = Math.asin(0.19 / rRail), az = guideSlots().map((q) => q.angle).sort((a, b) => a - b);
      az.forEach((a, i) => {
        const b = i + 1 < az.length ? az[i + 1]! : az[0]! + Math.PI * 2;
        oak(sweep(railProf(flat + 0.022), arcFrames(v3(cx, yTop, cz), v3(1, 0, 0), v3(0, 0, 1), rRail, a + cut, b - cut, 30, v3(0, 1, 0)), { closed: true, caps: true, smooth: 50 }));
        for (let k = 0; k < 5; k++) balMetalBag.add(rbox(0.075, 0.012, 0.03, DISC.wellR + 0.1025, flat + 0.018, 0, 0.004).applyMatrix4(mastFrame(a + cut + 0.05 + ((b - a - 2 * cut - 0.1) * k) / 4, yTop)));
      });
    }

    // F5 openings (x in ±[4.2, 7.8], z in [107.0, 113.6]): glass on E/S/W, and at the north mouth across the gap between the two units
    const [fz0, fz1] = MERIDIAN.f5OpeningZ, o = G.offset;
    for (const [xa, xb] of MERIDIAN.f5OpeningX) {
      addGlassRun([[xa - o, fz1], [xa - o, fz0 - o], [xb + o, fz0 - o], [xb + o, fz1]]);
      const mid = (xa + xb) / 2, hg = (xb - xa) / 2 - ESCALATOR.unitWidth + 0.02;
      addGlassRun([[mid - hg, fz1 + G.mouthInset], [mid + hg, fz1 + G.mouthInset]]);
    }
    // Low guard behind and beside the foot of F4, where the truss comes down to head height
    for (const [xa, xb] of MERIDIAN.f5OpeningX) {
      const zb = MERIDIAN.f4FootprintZ[1] + o;
      addGlassRun([[xa - o, G.f4From], [xa - o, zb], [xb + o, zb], [xb + o, G.f4From]]);
    }

    // Island south and north ends (spanning between the two PSD lines x = ±8.65)
    const xPsd = isl.xMax - PSD.inset;
    // The south end is open for the canopy walk (CANOPY_WALK.gapHalf either side of x = 0, src/metro/walks.ts), between two stone posts
    const gap = CANOPY_WALK.gapHalf, zS = isl.zMin + 0.06, zN = isl.zMax - 0.06, hp = 0.075;
    addGlassRun([[-xPsd, zS], [-gap - 2 * hp, zS]]);
    addGlassRun([[gap + 2 * hp, zS], [xPsd, zS]]);
    addGlassRun([[-xPsd, zN], [xPsd, zN]]);
    for (const sd of [-1, 1]) {
      const c = sd * (gap + hp), post = filleted([[c - hp, zS - hp, 0.02], [c + hp, zS - hp, 0.02], [c + hp, zS + hp, 0.02], [c - hp, zS + hp, 0.02]], 3);
      darkBag.add(planSlab(post, yTop - 0.02, yTop + G.railTop + 0.03, 0.01));
    }

    // Along both platform edges the clear fixed panes of the screen doors get the kerb and the rail; doorways and staff gates stay clear
    {
      const P = G.psd, dh = METRO_TRAIN.doorHalf + PSD.doorHalfPad + P.doorClear;
      const gates = kitItems().filter((k) => k.kind === 'gate' && k.platform === 'meridian');
      for (const sd of [-1, 1] as const) {
        const closed = [
          ...doorOffsets().map((d): [number, number] => [d - dh, d + dh]),
          ...gates.filter((k) => Math.sign(k.v) === sd).map((k): [number, number] => [k.u - P.gateHalf, k.u + P.gateHalf]),
        ].sort((a, b) => a[0] - b[0]);
        for (const [a, b] of solidSpans(-PLATFORM_KIT_FRAMES.meridian.halfLen + 0.1, PLATFORM_KIT_FRAMES.meridian.halfLen - 0.1, closed)) {
          if (b - a < 0.6) continue;
          const x = sd * (xPsd - P.railD), k0 = sd * (xPsd - P.kerbD[1]), k1 = sd * (xPsd - P.kerbD[0]);
          addRailLine([[x, cz + a], [x, cz + b]], false);
          coveParts.push(bareLight(mitredRun([[-0.006, flat - 0.001], [0.006, flat - 0.001]], [x, cz + a], [x, cz + b], yTop, 0, 0, false)));
          darkBag.add(boxMM(Math.min(k0, k1), yTop - 0.01, cz + a, Math.max(k0, k1), yTop + G.kerbH, cz + b));
          const n = Math.max(1, Math.round((b - a - 0.4) / 1.3));
          for (let i = 0; i <= n; i++) { // stand-offs clamped through the glass
            const z = cz + a + 0.2 + ((b - a - 0.4) * i) / n, w = sd * (xPsd - 0.016);
            balMetalBag.add(boxMM(Math.min(x, w), yTop + flat - 0.014, z - 0.008, Math.max(x, w), yTop + flat + 0.004, z + 0.008));
            balMetalBag.add(boxMM(Math.min(w, w - sd * 0.012), yTop + flat - 0.032, z - 0.025, Math.max(w, w - sd * 0.012), yTop + flat + 0.022, z + 0.025));
          }
        }
      }
    }

    // Precision brushed-stainless soffit collar ring on the underside of the disc well opening (0 extra draw calls)
    const collarProf = ccw([[0, 0], [0.05, 0], [0.05, -0.05], [0, -0.05]]);
    const collarFr: Frame[] = [];
    const cn = 16, slotA = Math.asin(0.075 / DISC.wellR);
    for (let q = 0; q < 4; q++) { // four arcs between the guide slots
      collarFr.length = 0;
      const a0 = Math.PI / 4 + (q * Math.PI) / 2 + slotA, a1 = a0 + Math.PI / 2 - 2 * slotA;
      for (let i = 0; i <= cn; i++) {
        const phi = a0 + ((a1 - a0) * i) / cn;
        const rad = v3(Math.cos(phi), 0, Math.sin(phi));
        collarFr.push({ o: v3(cx + DISC.wellR * rad.x, BRIDGE_BELLY.ring.yBottom, cz + DISC.wellR * rad.z), a: rad.clone(), b: v3(0, 1, 0) });
      }
      balMetalBag.add(sweep(collarProf, collarFr, { closed: true, caps: true }));
    }
  }

  // ---- 4. 22 instanced hairline stainless hangers (every 9 m along both bridge edges up to SKY.y = -32) ----
  // Slightly richer steel albedo & controlled envMapIntensity so the slender rods hold crisp dark-silver contrast
  // against the bright buried noon sky without vanishing or breaking into MSAA dots.
  const hangerMat = new THREE.MeshStandardMaterial({
    name: 'metroDeepBridgeHanger',
    color: 0x8a95a0,
    metalness: 0.92,
    roughness: 0.24,
    envMapIntensity: 0.80,
  });
  const hangerPositions: Array<[number, number, number]> = [];
  for (let k = -5; k <= 5; k++) {
    const z = cz + k * MERIDIAN.hangerPitch; // 29, 38, ..., 119
    for (const side of [-1, 1] as const) {
      hangerPositions.push([side * MERIDIAN.hangerX, BRIDGE_DETAIL.hangerBaseY, z]);
    }
  }
  const hangerH = SKY.y - BRIDGE_DETAIL.hangerBaseY; // 15.46 m straight up to the buried sky
  const hangerMesh = new THREE.InstancedMesh(buildHangerPrototype(hangerH), hangerMat, hangerPositions.length);
  hangerMesh.name = 'meridianHangers';
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < hangerPositions.length; i++) {
    const [hx, hy, hz] = hangerPositions[i]!;
    m4.makeTranslation(hx, hy, hz);
    hangerMesh.setMatrixAt(i, m4);
  }
  hangerMesh.instanceMatrix.needsUpdate = true;
  hangerMesh.computeBoundingSphere();

  // ---- 5. Platform screen doors (both 90 m Meridian edges batched into 5 calls, incl. balustrade glass) ----
  const t0 = trackOf('meridian', 0);
  const t1 = trackOf('meridian', 1);
  const psdBank = createPsdBank(
    [
      { track: t0, side: -1, platformY: yTop, platformHalfLen: 45, initialDisplay: formatTransomText('meridian', 0, null, false) },
      { track: t1, side: -1, platformY: yTop, platformHalfLen: 45, initialDisplay: formatTransomText('meridian', 1, null, false) },
    ],
    lib,
    kit,
    { name: 'meridianPsd', extraFixedGlass: balGlassGeos },
  );

  // ---- 6. Modern slab tracks (entering all 4 Meridian bores cleanly and receding 24 m into the dark tunnels) ----
  const tracks = buildSlabTracks(
    [
      { track: t0, sMin: -78, sMax: 78, slots: { halfWidth: BRIDGE_BELLY.slot.halfWidth, ranges: slotRanges } },
      { track: t1, sMin: -78, sMax: 78, slots: { halfWidth: BRIDGE_BELLY.slot.halfWidth, ranges: slotRanges } },
    ],
    lib,
    kit,
    'meridianTracks',
  );

  // ---- Assemble meshes ----
  const inlayCol = LINE_COLORS.meridian;
  const inlayMat = new THREE.MeshStandardMaterial({
    name: 'metroDeepMeridianInlay',
    color: new THREE.Color().setRGB(inlayCol[0] * 0.85, inlayCol[1] * 0.85, inlayCol[2] * 0.85),
    roughness: 0.34,
    metalness: 0.08,
  });
  // Plain satin stainless for balustrade caps & posts (crisp architectural steel without stretched streaks).
  const balStainlessMat = new THREE.MeshStandardMaterial({
    name: 'metroDeepBridgeStainless',
    color: 0xd0d5d9,
    metalness: 1.0,
    roughness: 0.24,
    envMapIntensity: 1.2,
  });

  const addM = (geo: THREE.BufferGeometry | null, mat: THREE.Material, name: string, noShadow = false): void => {
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    if (noShadow) m.userData.noShadow = true;
    group.add(m);
  };

  const steelMat = kit.deep.whiteSteel.clone();
  steelMat.name = 'metroDeepMeridianSteel';
  steelMat.color.setHex(0xf3f0e8);
  installBellyWash(steelMat);
  {
    const steel = steelBag.merge()!, lids = lidGeos.map((g) => lib.applyWorldUVs(g, 1));
    const seen = steel.getAttribute('position').count;
    const geo = mergeGeometries([steel, ...lids], false)!;
    steel.dispose();
    geo.setDrawRange(0, seen);
    const m = new THREE.Mesh(geo, steelMat);
    m.name = 'meridianGirder';
    m.onBeforeShadow = () => { geo.setDrawRange(0, Infinity); };
    m.onAfterShadow = () => { geo.setDrawRange(0, seen); };
    group.add(m);
  }
  const lineMat = bellyLineMaterial();
  addM(mergeGeometries(lineGeos, false), lineMat, 'meridianBellyLines', true);
  const oakMat = new THREE.MeshStandardMaterial({ name: 'metroDeepBridgeOak', map: oak, color: 0xffffff, roughness: 0.5, metalness: 0, envMapIntensity: 0.8 });
  addM(mergeGeometries(oakGeos, false), oakMat, 'meridianHandrail');
  addM(paleBag.merge(), kit.deepStone.terrazzo, 'meridianFloor');
  addM(darkBag.merge(), kit.deepStone.dark, 'meridianFloorBands');
  addM(inlayBag.merge(), inlayMat, 'meridianInlay', true);
  if (coveParts.length > 0) {
    const mergedCove = mergeGeometries(coveParts, false)!;
    for (const p of coveParts) p.dispose();
    addM(mergedCove, kit.deep.emissive.coveStrip, 'meridianCove', true);
  }
  addM(balMetalBag.merge(), balStainlessMat, 'meridianBalustradeMetal');
  group.add(hangerMesh, psdBank.group, tracks.group);

  return {
    group,
    psdRows: [psdBank.rows[0]!, psdBank.rows[1]!],
    deepMaterials: [hangerMat, inlayMat, balStainlessMat, steelMat, lineMat, oakMat, ...psdBank.deepMaterials, ...tracks.deepMaterials],
  };
}
