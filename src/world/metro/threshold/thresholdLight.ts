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
  intensity: 2.5,
  /** Warm white (~3850 K linear RGB; b/r 0.35), reads ~3400 K on cream stone without going peach/orange. */
  color: new THREE.Color().setRGB(1.0, 0.64, 0.35, THREE.LinearSRGBColorSpace),
  /** Panel vertical extent. The lit extent starts at the floor: the 0.4 m plinth below the panels is bright with spill. */
  panelYMin: -29.6, panelYMax: -22.4,
  /** Exposure multiplier once fully below the seam (camera y <= seamY - seamRamp); 1 above the seam. Matches the descent at y -22. */
  exposureTrim: 0.86,
  seamY: -22, seamRamp: 4,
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
  const base = { cx: OCULUS.cx, cz: OCULUS.cz, radius: THRESHOLD.rOuter, color: THRESHOLD_LOOK.color.clone(), intensity };
  return [
    { ...base, yMin: THRESHOLD.y, yMax: portalTop, gaps: [{ center: 0, halfWidth: funPortalHalfAng }] },
    { ...base, yMin: portalTop, yMax: THRESHOLD_LOOK.panelYMax },
  ];
}

/** Exposure multiplier for camera height y: 1 at and above the -22 seam, easing to `exposureTrim` over `seamRamp` m below it. */
export function thresholdExposureTrim(y: number): number {
  const t = Math.min(Math.max((THRESHOLD_LOOK.seamY - y) / THRESHOLD_LOOK.seamRamp, 0), 1);
  return 1 + (THRESHOLD_LOOK.exposureTrim - 1) * t * t * (3 - 2 * t);
}

/** Cube-capture point for the Threshold reflection environment (over the sky hole, panel height; read by DepthLook.captureMetro). */
export const THRESHOLD_CAPTURE = [OCULUS.cx, -28.3, OCULUS.cz] as const satisfies readonly [number, number, number];
