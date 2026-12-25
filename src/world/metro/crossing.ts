import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary, MaterialName } from '../../core/types';
import {
  CAVERN, CROSSING, DISC, DOCK_RING, FUNICULAR, GANGWAY, GLASS_FLOOR, LIFTS, LIFT_SPINE, OCULUS, OCULUS_CONTROLS, OPENING_GUARD, PSD, TRENCH, VESPER, liftShaftOutline,
} from '../../layoutMetro';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { trackOf } from '../../metro/tracks';
import { formatTransomText } from '../../metro/choreography';
import { LINE_COLORS } from '../../metro/trainModel';
import { GeoBag, boxMM, sweep, v3, type Frame, type P2 } from '../concourse/geo';
import type { MetroAssets } from './assets';
import type { DiscDisplays } from './discDisplays';
import { GARDEN_TILE, type MetroMaterials } from './materials';
import { LIFT_DETAIL, cradleGeos, dockingRingGeo, gangwaySillGeo, slotLiners, wellBalustrade, wellHole } from './megaLift';
import { guardRun } from './openingGuard';
import { outlineFrames } from './machine';
import { createPsdBank, type PsdController } from './psd';
import { buildSlabTracks } from './track';

/**
 * The Crossing floor at -70 m (spec §2.6, §4; Phase 3 task P3-4).
 *
 * Builds:
 *  - 116 m × 20 m warm limestone floor in 1.8 m honed slabs (x ±58, z 64..84, y -70) with dark stone bands along both platform edges and round the
 *    glass floor (zero coplanar overlap, zero brass in cavern — Ruling 27) and flush satin enamel wayfinding inlays (jade along
 *    both Vesper PSDs, ink-blue from F5 foot, oxblood to F6 opening & glass panel — non-emissive per Ruling 8).
 *  - Full-height Vesper PSD bank (champagne mullions, jade accents) over x ±45 plus fixed full-height glass screens
 *    continuing to the x ±58 floor ends (`psd.ts`).
 *  - Vesper north/south rail trenches with dark charcoal lining, modern slab tracks (`track.ts`), and cool 4000 K
 *    trench-edge light lines.
 *  - Walkable laminated structural glass panel (x -30..-10, z 65..83) on a 1.5 m brushed-stainless T-grid with 0.10 m
 *    ceramic frit pane borders, lift-tube collars, `depthWrite: false` and explicit `renderOrder: 3`.
 *  - Ultra-clear glass with brushed-stainless caps: a barrier taller than a person around the -70 disc well ring (325° open at south
 *    for the curved sliding glass well gate in disc.ts), F6 opening, and east/west floor ends (open at funicular).
 *
 *  - The dark stone docking collar round the disc well (the mega-lift masts stand on it), the steel cradle in the pit below and
 *    the stone sill that carries the gangway to the docked disc.
 *
 * Budget: 15 draw calls here + 2 curved leaf calls in disc.ts = 17 calls total. Seating lives in platformKit.ts.
 */

const CROSSING_DETAIL = {
  stoneT: 0.06,
  balH: 1.1,
  balGlassBot: 0.10,
  balGlassTop: 1.04,
  balPostPitch: 2.2,
  trenchInvertY: VESPER.railY - 0.58, // -71.68 (matches track.ts slabDepth)
  trenchCurbTopY: -71.55,
} as const;

export interface CrossingPedestalState {
  press: number;   // 0..1 button plunge
  active: boolean; // countdown or en-route call
  sealed: boolean; // shelter drill hold
  paused?: boolean; // secret mid-shaft hold
  exhibition?: boolean; // secret slow observatory ride mode
}

export interface CrossingBuild {
  group: THREE.Group;
  /** Screen door controllers indexed [track0 (eastbound), track1 (westbound)], driven by Phase 4. */
  psdRows: [PsdController, PsdController];
  deepMaterials: THREE.Material[];
  /** Floor materials lying under the Meridian bridge: they take the flicker of a crossing train (bridgeLight.ts). */
  flickerMaterials: THREE.MeshStandardMaterial[];
  /** Mount the 2035 pure stainless Crossing-level lift call pedestal beside the well gate (zero bronze/brass). */
  mountPedestal(assets: MetroAssets, displays: DiscDisplays): THREE.Material[];
  /** Animate the Crossing pedestal button plunge and backlit halo ring. */
  updatePedestal(state: CrossingPedestalState, realClock: number): void;
}

interface Rect2 { x0: number; z0: number; x1: number; z1: number }
interface InlayRect extends Rect2 { rgb: readonly [number, number, number] }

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

function segBox(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, th: number, ext = 0): THREE.BufferGeometry {
  const len = Math.hypot(x1 - x0, z1 - z0) + 2 * ext;
  const g = new THREE.BoxGeometry(len, y1 - y0, th);
  g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

function flatQuadXZ(x0: number, z0: number, x1: number, z1: number, y: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    x0, y, z0, x0, y, z1, x1, y, z1,
    x0, y, z0, x1, y, z1, x1, y, z0,
  ], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([
    0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, 1, 0, 0, 1, 0, 0, 1, 0,
  ], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0,
  ], 2));
  return g;
}

function withVertexColor(geo: THREE.BufferGeometry, rgb: readonly [number, number, number]): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = rgb[0]; col[i * 3 + 1] = rgb[1]; col[i * 3 + 2] = rgb[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Procedural 256x256 tileable ceramic frit texture for one laminated structural glass pane:
 * 0.10 m frosted dot-matrix frit border around all 4 edges (walkable visual safety cue), crystal-clear centre.
 */
function makeGlassFritTextures(renderer?: THREE.WebGLRenderer): { map: THREE.CanvasTexture; alphaMap: THREE.CanvasTexture } {
  const S = 256;
  const cCol = document.createElement('canvas'); cCol.width = S; cCol.height = S;
  const gCol = cCol.getContext('2d')!;
  const cAlp = document.createElement('canvas'); cAlp.width = S; cAlp.height = S;
  const gAlp = cAlp.getContext('2d')!;

  const fritPx = Math.round((CROSSING.glassFritWidth / 1.5) * S); // ~17 px border
  const imgC = gCol.createImageData(S, S);
  const imgA = gAlp.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const edgeDist = Math.min(x, S - 1 - x, y, S - 1 - y);
      // Outer 4 px solid hairline seal + 13 px architectural ceramic dot-matrix frit fading smoothly inward
      let frit = 0;
      if (edgeDist < 4) {
        frit = 0.85;
      } else if (edgeDist < fritPx) {
        const fade = 1 - (edgeDist - 4) / (fritPx - 4);
        // Subtle fine 4 px dot matrix inside the frit band
        const dx = ((x % 4) - 1.5) / 1.8, dy = ((y % 4) - 1.5) / 1.8;
        const dot = dx * dx + dy * dy < 0.85 ? 1.0 : 0.45;
        frit = (0.28 + 0.50 * fade) * dot;
      }
      // Clear centre: alpha 0.065 (crystal-clear view 12 m down into Halcyon); frit border: alpha up to 0.52
      const alpha = Math.min(1, 0.065 + frit * 0.48);
      // Restrained low-iron glass tint in centre (avoids milky glare at grazing angles), crisp cool ceramic white on frit
      const r = Math.round((152 + 88 * frit));
      const g = Math.round((178 + 68 * frit));
      const b = Math.round((176 + 70 * frit));
      const i = (y * S + x) * 4;
      imgC.data[i] = r; imgC.data[i + 1] = g; imgC.data[i + 2] = b; imgC.data[i + 3] = 255;
      const ab = Math.round(alpha * 255);
      imgA.data[i] = ab; imgA.data[i + 1] = ab; imgA.data[i + 2] = ab; imgA.data[i + 3] = 255;
    }
  }
  gCol.putImageData(imgC, 0, 0);
  gAlp.putImageData(imgA, 0, 0);

  const cfg = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 8;
    t.needsUpdate = true;
    return t;
  };
  return { map: cfg(cCol, true), alphaMap: cfg(cAlp, false) };
}

export function buildCrossing(lib: MaterialLibrary, kit: MetroMaterials, renderer?: THREE.WebGLRenderer): CrossingBuild {
  const group = new THREE.Group();
  group.name = 'metroCrossing';

  const { cx, cz } = OCULUS;
  const fl = VESPER.floor;
  const yTop = VESPER.topY; // -70.0
  const yUnder = yTop - VESPER.slabThickness; // -71.5
  const yBase = CAVERN.baseFloorY; // -72.5

  const paleBag = new GeoBag(lib, 'metroStonePale', GARDEN_TILE);
  const darkBag = new GeoBag(lib, 'metroStoneDark');
  const stainlessBag = new GeoBag(lib, 'castIron', kit.metersPerTile.stainless);
  const inlayParts: THREE.BufferGeometry[] = [];
  const slabBodyBag = new GeoBag(lib, 'wallStone', 3.0);
  const balGlassGeos: THREE.BufferGeometry[] = [];

  // ---- 1. Partitioned Crossing stone floor + dark bands + satin enamel inlays ----
  // Zero coplanar overlap: exact 1D breakpoint partitioning; the slab joints come from the stone itself.
  {
    const hw = CROSSING.inlayWidth / 2;
    // Calibrated for direct 7.0 DEEP_SUN on a horizontal floor so each satin enamel path reads as deep architectural
    // forest-jade, Prussian ink-blue, and burgundy oxblood inlaid in the limestone (never bright neon paint).
    const jadeCol: [number, number, number] = [LINE_COLORS.vesper[0] * 0.36, LINE_COLORS.vesper[1] * 0.36, LINE_COLORS.vesper[2] * 0.36];
    const blueCol: [number, number, number] = [LINE_COLORS.meridian[0] * 0.36, LINE_COLORS.meridian[1] * 0.36, LINE_COLORS.meridian[2] * 0.36];
    const oxCol: [number, number, number] = [LINE_COLORS.halcyon[0] * 0.34, LINE_COLORS.halcyon[1] * 0.34, LINE_COLORS.halcyon[2] * 0.34];

    const zJadeN = fl.zMin + PSD.inset + CROSSING.inlayOffset; // 64.85
    const zJadeS = fl.zMax - PSD.inset - CROSSING.inlayOffset; // 83.15

    const xOx = VESPER.f6OpeningX[0] - 1.8; // the oxblood path turns to F6 here
    const inlays: InlayRect[] = [
      // Jade along both Vesper PSD lines (boarding zone x ±45, 0.5 m inside PSD line, outside GLASS_FLOOR z 65..83)
      { x0: VESPER.platformXMin, z0: zJadeN - hw, x1: VESPER.platformXMax, z1: zJadeN + hw, rgb: jadeCol },
      { x0: VESPER.platformXMin, z0: zJadeS - hw, x1: VESPER.platformXMax, z1: zJadeS + hw, rgb: jadeCol },
      // Ink-blue path from both F5 escalator feet (x = ±6.0, z = 72.03) connecting south to the Crossing spine (z = 67.5)
      { x0: -6.0 - hw, z0: 67.5 - hw, x1: -6.0 + hw, z1: 71.8, rgb: blueCol },
      { x0: +6.0 - hw, z0: 67.5 - hw, x1: +6.0 + hw, z1: 71.8, rgb: blueCol },
      { x0: -8.5, z0: 67.5 - hw, x1: +12.0, z1: 67.5 + hw, rgb: blueCol },
      // Oxblood path leading from the central axis to the glass panel (x = -10) and west from the glass panel to F6 mouth
      { x0: GLASS_FLOOR.xMax, z0: 74.0 - hw, x1: -4.4, z1: 74.0 + hw, rgb: oxCol },
      { x0: xOx - hw, z0: 71.2 - hw, x1: GLASS_FLOOR.xMin, z1: 71.2 + hw, rgb: oxCol },
      { x0: xOx - hw, z0: 67.8 - hw, x1: xOx + hw, z1: 71.2 + hw, rgb: oxCol },
      { x0: xOx - hw, z0: 67.8 - hw, x1: VESPER.f6OpeningX[0] - 0.45, z1: 67.8 + hw, rgb: oxCol },
    ];

    // The square round the disc well is one shape with the well (and its guide-arm slots) cut out; the partition below skips it.
    const well: Rect2 = { x0: cx - 5.25, z0: cz - 5.2, x1: cx + 5.25, z1: cz + 5.2 };
    const rectHoles: Rect2[] = [
      { x0: GLASS_FLOOR.xMin, z0: GLASS_FLOOR.zMin, x1: GLASS_FLOOR.xMax, z1: GLASS_FLOOR.zMax },
      { x0: VESPER.f6OpeningX[0], z0: VESPER.f6OpeningZ[0], x1: VESPER.f6OpeningX[1], z1: VESPER.f6OpeningZ[1] },
      { x0: FUNICULAR.pit.xMin, z0: FUNICULAR.pit.zMin, x1: FUNICULAR.pit.xMax, z1: FUNICULAR.pit.zMax },
      well,
    ];
    // Dark bands: from the floor edge under each screen-door line to 0.3 m inside the jade inlay, and 0.5 m round the glass floor.
    const gb = 0.5, bandIn = 0.3;
    const bands: Rect2[] = [
      { x0: fl.xMin, z0: fl.zMin, x1: fl.xMax, z1: zJadeN + hw + bandIn },
      { x0: fl.xMin, z0: zJadeS - hw - bandIn, x1: fl.xMax, z1: fl.zMax },
      { x0: GLASS_FLOOR.xMin - gb, z0: fl.zMin, x1: GLASS_FLOOR.xMax + gb, z1: fl.zMax },
    ];

    const xsRaw: number[] = [fl.xMin, fl.xMax];
    const zsRaw: number[] = [fl.zMin, fl.zMax];
    for (const h of [...rectHoles, ...bands, ...inlays]) { xsRaw.push(h.x0, h.x1); zsRaw.push(h.z0, h.z1); }

    const dedup = (vals: number[], lo: number, hi: number): number[] => {
      vals.sort((a, b) => a - b);
      const out: number[] = [];
      for (const v of vals) {
        if (v < lo - 1e-6 || v > hi + 1e-6) continue;
        const c = Math.max(lo, Math.min(hi, v));
        if (out.length === 0 || c - out[out.length - 1]! > 1e-4) out.push(c);
      }
      return out;
    };
    const xs = dedup(xsRaw, fl.xMin, fl.xMax);
    const zs = dedup(zsRaw, fl.zMin, fl.zMax);

    const inAny = (mx: number, mz: number, list: readonly Rect2[]): boolean =>
      list.some((r) => mx > r.x0 && mx < r.x1 && mz > r.z0 && mz < r.z1);
    const findInlay = (mx: number, mz: number): InlayRect | undefined =>
      inlays.find((r) => mx > r.x0 && mx < r.x1 && mz > r.z0 && mz < r.z1);

    for (let ix = 0; ix + 1 < xs.length; ix++) {
      const x0 = xs[ix]!, x1 = xs[ix + 1]!;
      const mx = (x0 + x1) / 2;
      for (let iz = 0; iz + 1 < zs.length; iz++) {
        const z0 = zs[iz]!, z1 = zs[iz + 1]!;
        const mz = (z0 + z1) / 2;
        const geo = flatQuadXZ(x0, z0, x1, z1, yTop);
        const inl = findInlay(mx, mz);
        if (inl) {
          if (!inAny(mx, mz, rectHoles) || inAny(mx, mz, [well])) inlayParts.push(withVertexColor(geo, inl.rgb));
        } else if (inAny(mx, mz, rectHoles)) {
          geo.dispose();
        } else {
          (inAny(mx, mz, bands) ? darkBag : paleBag).add(geo);
        }
      }
    }

    // The well square: its border carries every partition breakpoint (no T-junctions), and the oxblood inlay's end is notched out of it.
    {
      const ox = inlays.find((r) => r.x1 === -4.4)!;
      const xb = xs.filter((x) => x > well.x0 + 1e-4 && x < well.x1 - 1e-4), zb = zs.filter((z) => z > well.z0 + 1e-4 && z < well.z1 - 1e-4);
      const border: Array<[number, number]> = [[well.x0, well.z0], ...xb.map((x): [number, number] => [x, well.z0]), [well.x1, well.z0],
        ...zb.map((z): [number, number] => [well.x1, z]), [well.x1, well.z1], ...[...xb].reverse().map((x): [number, number] => [x, well.z1]), [well.x0, well.z1]];
      for (const z of [...zb].reverse()) {
        if (z < ox.z1 - 1e-4 && z > ox.z0 + 1e-4) continue;
        if (Math.abs(z - ox.z1) < 1e-4) border.push([well.x0, z], [ox.x1, z]);
        else if (Math.abs(z - ox.z0) < 1e-4) border.push([ox.x1, z], [well.x0, z]);
        else border.push([well.x0, z]);
      }
      const shape = new THREE.Shape(border.map(([x, z]) => new THREE.Vector2(x, -z)));
      shape.holes = [new THREE.Path(wellHole(false).map(([x, z]) => new THREE.Vector2(x, -z)))];
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      g.translate(0, yTop, 0);
      paleBag.add(g);
    }
    // Docking collar: the masts' plinth and the seat of the well glass. The gangway sill carries the walking surface to the docked disc.
    darkBag.add(dockingRingGeo());
    darkBag.add(gangwaySillGeo(GANGWAY.halfWidth));
  }

  // ---- 2. Crossing slab body/fascia + Vesper dark charcoal trenches + well liner ----
  {
    const D = CROSSING_DETAIL;
    const wellHoles = [
      wellHole(false),
      rectPts(GLASS_FLOOR.xMin, GLASS_FLOOR.zMin, GLASS_FLOOR.xMax, GLASS_FLOOR.zMax),
      rectPts(VESPER.f6OpeningX[0], VESPER.f6OpeningZ[0], VESPER.f6OpeningX[1], VESPER.f6OpeningZ[1]),
      rectPts(FUNICULAR.pit.xMin, FUNICULAR.pit.zMin, FUNICULAR.pit.xMax, FUNICULAR.pit.zMax),
    ];
    // Solid architectural floor slab below the top stone finish (60 mm below yTop so zero grazing-angle z-fighting)
    slabBodyBag.add(slabGeo(rectPts(fl.xMin, fl.zMin, fl.xMax, fl.zMax), wellHoles, yTop - D.stoneT, VESPER.slabThickness - D.stoneT));

    // Disc well vertical dark monolith liner continuing from slab underside (-71.5) down to pit base floor (-72.5)
    const wellLiner = new THREE.CylinderGeometry(DISC.wellR, DISC.wellR, yUnder - yBase + 0.05, 64, 1, true);
    wellLiner.scale(-1, 1, 1); // inward-facing wall
    wellLiner.translate(cx, (yUnder + yBase) / 2, cz);
    slabBodyBag.add(wellLiner);

    // Slim brushed-stainless coping edges framing the Crossing slab perimeter (x = ±58, z = 64/84) and disc well rim
    stainlessBag.add(boxMM(fl.xMin - 0.015, yTop - 0.06, fl.zMin, fl.xMin + 0.015, yTop + 0.002, fl.zMax));
    stainlessBag.add(boxMM(fl.xMax - 0.015, yTop - 0.06, fl.zMin, fl.xMax + 0.015, yTop + 0.002, fl.zMax));
    stainlessBag.add(boxMM(fl.xMin, yTop - 0.06, fl.zMin - 0.015, fl.xMax, yTop + 0.002, fl.zMin + 0.015));
    stainlessBag.add(boxMM(fl.xMin, yTop - 0.06, fl.zMax - 0.015, fl.xMax, yTop + 0.002, fl.zMax + 0.015));

    // Vesper north (z = 62.45) and south (z = 85.55) trenches: dark charcoal floor bed, retaining walls, outer coping
    const xT0 = CAVERN.transept.xMin;
    const xT1 = CAVERN.transept.xMax;
    for (const [idx, tz] of VESPER.trackZ.entries()) {
      const zLo = tz - TRENCH.halfWidth; // 60.85 / 83.95
      const zHi = tz + TRENCH.halfWidth; // 64.05 / 87.15
      // Dark charcoal trench invert slab supporting the concrete track plinths (y = -72.5 .. -71.68)
      slabBodyBag.add(boxMM(xT0, yBase, zLo, xT1, D.trenchInvertY, zHi));
      // Platform-side retaining wall down to base floor (x = ±58 under Crossing slab)
      const zPlat = idx === 0 ? fl.zMin : fl.zMax;
      slabBodyBag.add(boxMM(fl.xMin, yBase, zPlat - 0.08, fl.xMax, yUnder + 0.02, zPlat + 0.08));
      // Outer trench low retaining kerb separating the dark trench from the base floor
      const zOut = idx === 0 ? zLo : zHi;
      slabBodyBag.add(boxMM(xT0, yBase, zOut - 0.14, xT1, D.trenchCurbTopY, zOut + 0.14));
      stainlessBag.add(boxMM(xT0, D.trenchCurbTopY - 0.015, zOut - 0.15, xT1, D.trenchCurbTopY + 0.01, zOut + 0.15));
    }
  }

  // ---- 3. Walkable laminated structural glass panel (x -30..-10, z 65..83) + 1.5 m stainless T-grid + lift collars ----
  let glassPanelMat: THREE.MeshStandardMaterial;
  {
    const gx0 = GLASS_FLOOR.xMin, gx1 = GLASS_FLOOR.xMax;
    const gz0 = GLASS_FLOOR.zMin, gz1 = GLASS_FLOOR.zMax;
    const nx = CROSSING.glassPanesX, nz = CROSSING.glassPanesZ;
    const paneW = (gx1 - gx0) / nx; // 1.5385 m
    const paneD = (gz1 - gz0) / nz; // 1.5000 m

    // Structural perimeter frame around the glass panel recess
    const pW = 0.08, pH = 0.16;
    stainlessBag.add(boxMM(gx0 - pW, yTop - pH, gz0 - pW, gx1 + pW, yTop + 0.002, gz0 + 0.03));
    stainlessBag.add(boxMM(gx0 - pW, yTop - pH, gz1 - 0.03, gx1 + pW, yTop + 0.002, gz1 + pW));
    stainlessBag.add(boxMM(gx0 - pW, yTop - pH, gz0, gx0 + 0.03, yTop + 0.002, gz1));
    stainlessBag.add(boxMM(gx1 - 0.03, yTop - pH, gz0, gx1 + pW, yTop + 0.002, gz1));

    // Helper: split a 1D interval [a, b] along a beam line to cleanly exclude both lift shafts (tube circle r = tubeR + 0.06 and spine rectangle)
    const rEx = LIFTS.tubeR + 0.06;
    const splitLiftTube = (fixed: number, a: number, b: number, alongZ: boolean): Array<[number, number]> => {
      let segs: Array<[number, number]> = [[a, b]];
      const cuts: Array<[number, number]> = [];
      LIFTS.positions.forEach(([lx, lz], i) => {
        const dPerp = alongZ ? fixed - lx : fixed - lz, c = alongZ ? lz : lx;
        if (Math.abs(dPerp) < rEx) { const half = Math.sqrt(rEx * rEx - dPerp * dPerp); cuts.push([c - half, c + half]); }
        const g = LIFT_SPINE.guard, hv = g.halfV + 0.06, far = LIFT_SPINE.side[i]! * (g.u + 0.06);
        if (alongZ ? Math.abs(dPerp) < hv : dPerp * far > 0 && Math.abs(dPerp) < Math.abs(far)) cuts.push(alongZ ? [lz + Math.min(0, far), lz + Math.max(0, far)] : [lx - hv, lx + hv]);
      });
      for (const [lo, hi] of cuts) {
        const next: Array<[number, number]> = [];
        for (const [s0, s1] of segs) {
          if (hi <= s0 || lo >= s1) { next.push([s0, s1]); continue; }
          if (lo > s0 + 0.03) next.push([s0, lo]);
          if (hi < s1 - 0.03) next.push([hi, s1]);
        }
        segs = next;
      }
      return segs;
    };

    // Internal stainless T-grid (50 mm flush top flange + 120 mm deep structural web)
    for (let i = 1; i < nx; i++) {
      const bx = gx0 + i * paneW;
      for (const [s0, s1] of splitLiftTube(bx, gz0, gz1, true)) {
        stainlessBag.add(boxMM(bx - 0.025, yTop - 0.032, s0, bx + 0.025, yTop + 0.001, s1));
        stainlessBag.add(boxMM(bx - 0.012, yTop - 0.145, s0, bx + 0.012, yTop - 0.032, s1));
      }
    }
    for (let j = 1; j < nz; j++) {
      const bz = gz0 + j * paneD;
      for (const [s0, s1] of splitLiftTube(bz, gx0, gx1, false)) {
        stainlessBag.add(boxMM(s0, yTop - 0.032, bz - 0.025, s1, yTop + 0.001, bz + 0.025));
        stainlessBag.add(boxMM(s0, yTop - 0.145, bz - 0.012, s1, yTop - 0.032, bz + 0.012));
      }
    }

    // Brushed stainless collars where the two lift shafts (tube and spine) pass cleanly through the glass panel
    const collarProf = ccw([
      [0, -0.15], [0.16, -0.15], [0.16, 0.018], [0.14, 0.032], [0.02, 0.032], [0, 0.018],
    ]);
    for (let i = 0; i < LIFTS.positions.length; i++) stainlessBag.add(sweep(collarProf, outlineFrames(liftShaftOutline(i), yTop), { closed: true }));

    // Single-surface laminated structural glass pane sheet (DoubleSide -> zero self-overdraw, exact pane-grid UVs for 0.1 m frit)
    const shape = new THREE.Shape(rectPts(gx0, gz0, gx1, gz1).map(([x, z]) => new THREE.Vector2(x, -z)));
    shape.holes = LIFTS.positions.map((_, i) => new THREE.Path(liftShaftOutline(i, 0.04).map(([x, z]) => new THREE.Vector2(x, -z))));
    const panelGeo = new THREE.ShapeGeometry(shape, 48);
    panelGeo.rotateX(-Math.PI / 2);
    panelGeo.translate(0, yTop - 0.005, 0);
    // Assign exact per-pane UVs [0..nx] x [0..nz] so every 1.54 x 1.50 m pane gets a crisp 0.10 m ceramic frit border
    const pos = panelGeo.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) - gx0) / paneW;
      uvs[i * 2 + 1] = (pos.getZ(i) - gz0) / paneD;
    }
    panelGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const frit = makeGlassFritTextures(renderer);
    glassPanelMat = new THREE.MeshStandardMaterial({
      name: 'metroDeepGlassFloorPanel',
      color: 0xffffff,
      map: frit.map,
      alphaMap: frit.alphaMap,
      transparent: true,
      depthWrite: false,
      roughness: 0.06,
      metalness: 0.05,
      envMapIntensity: 1.45,
      side: THREE.DoubleSide,
    });
    const panelMesh = new THREE.Mesh(panelGeo, glassPanelMat);
    panelMesh.name = 'crossingGlassPanel';
    panelMesh.renderOrder = 3;
    panelMesh.userData.noShadow = true;
    group.add(panelMesh);
  }

  // ---- 4. Ultra-clear glass: 1.1 m balustrades and the 2.2 m well barrier (disc well 325° ring, F6 opening, east/west floor ends) ----
  {
    const B = CROSSING_DETAIL;
    const addGlassRun = (pts: ReadonlyArray<readonly [number, number]>, postEnd0 = true, postEnd1 = true): void => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, z0] = pts[i]!, [x1, z1] = pts[i + 1]!;
        const len = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.ceil(len / B.balPostPitch));
        const at = (k: number): [number, number] => [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n];
        for (let k = i === 0 ? 0 : 1; k <= n; k++) {
          if (i === 0 && k === 0 && !postEnd0) continue;
          if (i === pts.length - 2 && k === n && !postEnd1) continue;
          const [px, pz] = at(k);
          stainlessBag.add(boxMM(px - 0.022, yTop, pz - 0.022, px + 0.022, yTop + B.balH, pz + 0.022));
        }
        for (let k = 0; k < n; k++) {
          const [ax, az] = at(k), [bx, bz] = at(k + 1);
          stainlessBag.add(segBox(ax, az, bx, bz, yTop + B.balH - 0.042, yTop + B.balH, 0.048, 0.022));
          stainlessBag.add(segBox(ax, az, bx, bz, yTop, yTop + B.balGlassBot, 0.056));
          const gl = Math.hypot(bx - ax, bz - az);
          if (gl > 0.09) {
            const gx = (bx - ax) / gl, gz = (bz - az) / gl;
            balGlassGeos.push(segBox(
              ax + gx * 0.028, az + gz * 0.028, bx - gx * 0.028, bz - gz * 0.028,
              yTop + B.balGlassBot, yTop + B.balGlassTop, 0.012,
            ));
          }
        }
      }
    };

    // A. Crossing-floor -70 disc well ring (r = 4.06, open at SOUTH +-17.5 deg for the sliding leaves in disc.ts and at the four guide-arm
    // slots, which glass fins close off out to the masts). It stands on the inner edge of the docking collar.
    const south = -Math.PI / 2;
    const gap = CROSSING.wellGateHalfAngle;
    const ring = wellBalustrade(yTop, 0.1, true);
    for (const g of ring.metal) stainlessBag.add(g);
    balGlassGeos.push(...ring.glass);
    for (const g of slotLiners(LIFT_DETAIL.slotBottom, yTop + DOCK_RING.raise + 0.002, LIFT_DETAIL.slotEndR, true)) stainlessBag.add(g);
    for (const g of cradleGeos()) stainlessBag.add(g);
    // Flush brushed-stainless threshold arc across the south gangway opening
    const thrFrames: Frame[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = south - gap + ((2 * gap) * i) / 10;
      const rad = v3(Math.cos(a), 0, Math.sin(a));
      thrFrames.push({ o: v3(cx + (DISC.wellR + 0.04) * rad.x, yTop, cz + (DISC.wellR + 0.04) * rad.z), a: rad, b: v3(0, 1, 0) });
    }
    stainlessBag.add(sweep(ccw([[-0.06, -0.005], [0.06, -0.005], [0.06, 0.010], [-0.06, 0.010]]), thrFrames, { closed: true, caps: true }));

    // B. F6 escalator opening : open at its west mouth, guarded N/E/S
    const [fx0, fx1] = VESPER.f6OpeningX;
    const [fz0, fz1] = VESPER.f6OpeningZ;
    // dark stone kerb (the floor bands' stone), clear glass, satin rail, carried on beside the newels at the mouth; the slab's cut edge is lined
    // with the floor's limestone
    {
      const o = OPENING_GUARD.offset, xw = fx0 - OPENING_GUARD.mouthRun;
      const g = guardRun([[xw, fz0 - o], [fx1 + o, fz0 - o], [fx1 + o, fz1 + o], [xw, fz1 + o]], yTop);
      for (const k of g.kerb) darkBag.add(k);
      for (const k of [...g.steel, ...g.rail]) stainlessBag.add(k);
      balGlassGeos.push(...g.glass);
      const t = 0.008, y0 = yTop - VESPER.slabThickness, y1 = yTop - CROSSING_DETAIL.stoneT;
      paleBag.add(boxMM(fx0, y0, fz0, fx1, y1, fz0 + t));
      paleBag.add(boxMM(fx0, y0, fz1 - t, fx1, y1, fz1));
      paleBag.add(boxMM(fx1 - t, y0, fz0 + t, fx1, y1, fz1 - t));
    }

    // C. West floor end (x = -57.94, guarding the 2.5 m drop into the water-wall trough)
    const zPsdN = fl.zMin + PSD.inset; // 64.35
    const zPsdS = fl.zMax - PSD.inset; // 83.65
    addGlassRun([[fl.xMin + 0.06, zPsdN + 0.06], [fl.xMin + 0.06, zPsdS - 0.06]]);

    // D. East floor end (x = +57.94, continuous glass balustrade guarding the onyx reveal; funicular bottom station sits inside it)
    addGlassRun([[fl.xMax - 0.06, zPsdN + 0.06], [fl.xMax - 0.06, zPsdS - 0.06]]);
  }

  // ---- 5. Vesper platform screen doors (x ±45) + fixed full-height glass screens continuing to x ±58 (5 calls) ----
  const t0 = trackOf('vesper', 0); // z = 62.45, dir = [+1, 0], side = +1 -> psd at z = 64.35 facing +z
  const t1 = trackOf('vesper', 1); // z = 85.55, dir = [-1, 0], side = +1 -> psd at z = 83.65 facing -z
  const psdBank = createPsdBank(
    [
      {
        track: t0, side: +1, platformY: yTop, platformHalfLen: VESPER.platformXMax,
        extendSMin: fl.xMin, extendSMax: fl.xMax, initialDisplay: formatTransomText('vesper', 0, null, false),
      },
      {
        track: t1, side: +1, platformY: yTop, platformHalfLen: VESPER.platformXMax,
        extendSMin: fl.xMin, extendSMax: fl.xMax, initialDisplay: formatTransomText('vesper', 1, null, false),
      },
    ],
    lib,
    kit,
    { name: 'vesperPsd', extraFixedGlass: balGlassGeos },
  );

  // ---- 6. Vesper modern slab tracks (continuing 24 m inside all 4 bores) + thin cool 4000 K trench-edge light lines ----
  const tracks = buildSlabTracks(
    [
      {
        track: t0, sMin: CAVERN.transept.xMin - 24, sMax: CAVERN.transept.xMax + 24,
        edgeLights: [
          // Under the north Crossing platform overhang (z = 64.0) facing into the trench
          { perpOffset: +1.53, y: yTop - 0.16, facing: [0, -0.35, -0.94], sMin: fl.xMin, sMax: fl.xMax },
          // Along the outer trench coping (z = 60.88) angled up-inward so visible from Crossing through PSDs
          { perpOffset: -1.56, y: CROSSING_DETAIL.trenchCurbTopY - 0.03, facing: [0, 0.5, 0.866], sMin: fl.xMin, sMax: fl.xMax },
        ],
      },
      {
        track: t1, sMin: CAVERN.transept.xMin - 24, sMax: CAVERN.transept.xMax + 24,
        edgeLights: [
          // Under the south Crossing platform overhang (z = 84.0) facing into the trench
          { perpOffset: +1.53, y: yTop - 0.16, facing: [0, -0.35, +0.94], sMin: fl.xMin, sMax: fl.xMax },
          // Along the outer trench coping (z = 87.12) angled up-inward
          { perpOffset: -1.56, y: CROSSING_DETAIL.trenchCurbTopY - 0.03, facing: [0, 0.5, -0.866], sMin: fl.xMin, sMax: fl.xMax },
        ],
      },
    ],
    lib,
    kit,
    'vesperTracks',
  );

  // ---- Assemble meshes (15 draw calls here + 2 curved leaf calls in disc.ts = 17 total) ----
  const stainlessMat = new THREE.MeshStandardMaterial({
    name: 'metroDeepCrossingStainless',
    color: 0xcfd5db,
    metalness: 1.0,
    roughness: 0.24,
    envMapIntensity: 1.2,
  });
  const inlayMat = new THREE.MeshStandardMaterial({
    name: 'metroDeepCrossingInlay',
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.08,
  });
  const slabBodyMat = new THREE.MeshStandardMaterial({
    name: 'metroDeepCrossingSlabBody',
    color: 0x1a1d22,
    roughness: 0.80,
    metalness: 0.04,
  });

  const addM = (geo: THREE.BufferGeometry | null, mat: THREE.Material, name: string, noShadow = false): void => {
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    if (noShadow) m.userData.noShadow = true;
    group.add(m);
  };

  addM(paleBag.merge(), kit.deepStone.garden, 'crossingFloor');
  addM(darkBag.merge(), kit.deepStone.dark, 'crossingFloorBands');
  addM(stainlessBag.merge(), stainlessMat, 'crossingStainless');
  if (inlayParts.length > 0) {
    const mergedInlay = mergeGeometries(inlayParts, false)!;
    for (const p of inlayParts) p.dispose();
    addM(mergedInlay, inlayMat, 'crossingInlay', true);
  }
  addM(slabBodyBag.merge(), slabBodyMat, 'crossingSlabBody');
  group.add(psdBank.group, tracks.group);

  const deepMaterials: THREE.Material[] = [stainlessMat, inlayMat, slabBodyMat, glassPanelMat, ...psdBank.deepMaterials, ...tracks.deepMaterials];
  const BOT_BTN_NORMAL = v3(0, 0.8290, 0.5592).normalize();
  const BTN_PLUNGE_M = 0.0025;
  let pedBtn: THREE.Object3D | null = null;
  let pedBtnBase: THREE.Vector3 | null = null;
  let pedRingMat: THREE.MeshStandardMaterial | null = null;
  let pedMounted = false;

  const mountPedestal = (assets: MetroAssets, displays: DiscDisplays): THREE.Material[] => {
    if (pedMounted) return [];
    pedMounted = true;
    const P = OCULUS_CONTROLS.bottomPedestal;
    const ped = assets.node('oculus:pedestal_bottom').clone(true);
    ped.name = 'crossingPedestalBottom';
    ped.position.set(P.x, P.y, P.z);
    // glTF front is +Z; rotateY(PI - yaw) with yaw=0.42 faces (+sin 0.42, 0, -cos 0.42) toward the approaching walker at z = 66.
    ped.rotation.set(0, Math.PI - P.yaw, 0);

    const satinMat = (lib.get('metroSteelSatin' as MaterialName) as THREE.MeshStandardMaterial).clone();
    satinMat.name = 'metroDeepPedestalSatin';
    const glassBlackMat = (lib.get('metroGlassBlack' as MaterialName) as THREE.MeshStandardMaterial).clone();
    glassBlackMat.name = 'metroDeepPedestalGlass';
    pedRingMat = new THREE.MeshStandardMaterial({
      name: 'metroDeepPedestalRing',
      color: 0x101419,
      emissive: 0xe6f1fc,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.0,
    });
    excludeDirectionalLight(pedRingMat);

    const added: THREE.Material[] = [satinMat, glassBlackMat, pedRingMat];
    deepMaterials.push(...added);

    ped.traverse((o) => {
      const n = String(o.userData.name ?? o.name);
      if (n === 'oculus:pedestal_bottom_button') {
        pedBtn = o;
        pedBtnBase = o.position.clone();
      }
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.userData.noShadow = true;
      if (n === 'oculus:pedestal_bottom_screen') {
        mesh.geometry = mesh.geometry.clone();
        displays.applyRegionUVs(mesh.geometry, 'bottomStrip');
        mesh.material = displays.material;
      } else if (n === 'oculus:pedestal_bottom_ring') {
        mesh.material = pedRingMat!;
      } else {
        const matName = String(mesh.userData.mat ?? '');
        // Pure 2035 vocabulary: brushed stainless, satin button, dark stone foot, obsidian glass — zero bronze/brass.
        if (matName === 'metroSteelBrushed') mesh.material = kit.deep.stainless;
        else if (matName === 'metroSteelSatin') mesh.material = satinMat;
        else if (matName === 'metroStoneDark') mesh.material = kit.deepStone.dark;
        else if (matName === 'metroGlassBlack') mesh.material = glassBlackMat;
      }
    });
    group.add(ped);
    return added;
  };

  return {
    group,
    psdRows: [psdBank.rows[0]!, psdBank.rows[1]!],
    deepMaterials,
    flickerMaterials: [kit.deepStone.garden, kit.deepStone.dark, inlayMat, glassPanelMat],
    mountPedestal,
    updatePedestal(state: CrossingPedestalState, realClock: number): void {
      if (!pedBtn || !pedBtnBase || !pedRingMat) return;
      pedBtn.position.copy(pedBtnBase).addScaledVector(BOT_BTN_NORMAL, -BTN_PLUNGE_M * state.press);
      if (state.sealed) {
        pedRingMat.emissive.setHex(0xd89a45);
        pedRingMat.emissiveIntensity = 0.55;
      } else if (state.paused) {
        pedRingMat.emissive.setHex(0xd89a45);
        pedRingMat.emissiveIntensity = 0.80 + 0.55 * (0.5 + 0.5 * Math.sin(realClock * 3.0));
      } else if (state.exhibition) {
        pedRingMat.emissive.setHex(0x9ec4e8);
        pedRingMat.emissiveIntensity = 0.62 + 0.30 * (0.5 + 0.5 * Math.sin(realClock * 1.6));
      } else if (state.active) {
        pedRingMat.emissive.setHex(0xe6f1fc);
        pedRingMat.emissiveIntensity = 0.85 + 0.75 * (0.5 + 0.5 * Math.sin(realClock * 3.8));
      } else {
        pedRingMat.emissive.setHex(0xe6f1fc);
        pedRingMat.emissiveIntensity = 0.85;
      }
    },
  };
}
