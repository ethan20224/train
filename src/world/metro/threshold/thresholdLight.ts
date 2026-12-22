import * as THREE from 'three';
import { FUNICULAR, OCULUS, THRESHOLD, THRESHOLD_RIBS, funPortalHalfAng, thresholdRibAngles } from '../../../layoutMetro';
import type { VoidBandSource } from '../voidLight';

/**
 * Threshold (y -30) code lighting. The rib-gap panels on the drum wall (r = THRESHOLD.rOuter, between the ribs, y -29.6 to -22.4) are
 * the room's light: here they become analytic cylindrical band sources for the void-light system (see `bandIrradiance` in
 * voidLight.ts). No real lights, no bake. Everything derives from layout data.
 */
export const THRESHOLD_LOOK = {
  /** Panel emissive radiance (HDR; > 1.2 reads as an emitter). Drives the warm wash across the limestone floor and leaning ribs. */
  intensity: 2.4,
  /** Warm white, the same hue as the visible panels (library.ts metroOpal); redder values turn the cream limestone honey-brown. */
  color: new THREE.Color().setRGB(1.0, 0.72, 0.47, THREE.LinearSRGBColorSpace),
  /** Panel vertical extent. The lit extent starts at the floor: the 0.4 m plinth below the panels is bright with spill. */
  panelYMin: -29.6, panelYMax: -22.4,
  /** Exposure multiplier at the Threshold; 1 above `seamY`, eased in over `seamRamp` m below it. */
  exposureTrim: 0.96,
  seamY: -22, seamRamp: 4,
  /** The trim eases back to 1 between these camera heights (below eye level on the deck, above the sky plane): the Crossing keeps its own look. */
  releaseY: [-30.5, -33],
  /** Share of the global hemisphere and probe fill (cool daylight) kept on the stone, ribs and oak: RGB at the sky hole, scalar at the wall. */
  fill: { hole: [0.3, 0.46, 0.66], wall: 0.08 },
} as const;

/** Share of the wall circumference that the ribs occlude (the panels sit between them); derived from the rib layout. */
export function ribOcclusion(): number {
  const meanW = 0.5 * (THRESHOLD_RIBS.footWidth + THRESHOLD_RIBS.topWidth);
  return Math.min((thresholdRibAngles().length * meanW) / (2 * Math.PI * THRESHOLD.rOuter), 0.5);
}

/**
 * Two bands (cost bound <= 3): the low band to the funicular portal's top carries the portal as an angular gap (no wall there);
 * the upper band is whole. Computed from layout data only.
 */
export function thresholdLightSources(): VoidBandSource[] {
  const intensity = THRESHOLD_LOOK.intensity * (1 - ribOcclusion());
  const portalTop = THRESHOLD.y + FUNICULAR.topStation.portalHeight;
  const base = { cx: OCULUS.cx, cz: OCULUS.cz, radius: THRESHOLD.rOuter, color: THRESHOLD_LOOK.color.clone(), intensity, deckY: THRESHOLD.y };
  return [
    { ...base, yMin: THRESHOLD.y, yMax: portalTop, gaps: [{ center: 0, halfWidth: funPortalHalfAng }] },
    { ...base, yMin: portalTop, yMax: THRESHOLD_LOOK.panelYMax },
  ];
}

const ease = (t: number): number => { const c = Math.min(Math.max(t, 0), 1); return c * c * (3 - 2 * c); };
/** Exposure multiplier for camera height y: 1 at and above the -22 seam, `exposureTrim` at the Threshold, back to 1 below the deck. */
export function thresholdExposureTrim(y: number): number {
  const L = THRESHOLD_LOOK, [r0, r1] = L.releaseY;
  return 1 + (L.exposureTrim - 1) * ease((L.seamY - y) / L.seamRamp) * (1 - ease((r0 - y) / (r0 - r1)));
}

/** Cube-capture point for the Threshold reflection environment (over the sky hole, panel height; read by DepthLook.captureMetro). */
export const THRESHOLD_CAPTURE = [OCULUS.cx, -28.3, OCULUS.cz] as const satisfies readonly [number, number, number];
