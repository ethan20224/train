import * as THREE from 'three';
import type { BuildContext } from '../../core/types';
import { makeBaked } from '../../lighting/bakedLight';
import type { LabAnchors } from '../lab/labRoom';

/**
 * Visible light sources for the baked lab: the room skeleton has no lamp or cove geometry (the bake used invisible
 * lights at `anchors.lamps` / `anchors.cove`), so the shades and cove strips are built here. Emissive 2700 K diffuser
 * (unlit, HDR colour so the bloom catches it) plus a little baked-lit brass.
 */

/** 2700 K warm white, linear, > 1 so the diffuser blooms; the shade/cove glow is a look choice, not photometric. */
const EMISSIVE = new THREE.Color(3.0, 1.35, 0.42);
/** Floor-lamp light centre above the anchor (matches LAMP_HEIGHT in scripts/blender/bake_lab.py). */
export const LAMP_HEIGHT = 1.45;
/** Floor lamp proportions: 1.55 m overall, 0.42 m drum shade, slim stem. */
const LAMP = { shadeH: 0.28, shadeR: 0.21, shadeTopR: 0.17, stemR: 0.008, baseR: 0.12 } as const;

function brassMaterial(ctx: BuildContext): THREE.MeshStandardMaterial {
  // constant warm irradiance per vertex (small hardware, no bake)
  return makeBaked(ctx.materials.get('brass') as THREE.MeshStandardMaterial, { vertexIrradiance: true });
}

function withIrr(geo: THREE.BufferGeometry, rgb: readonly [number, number, number]): THREE.BufferGeometry {
  const n = geo.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set(rgb, i * 3);
  geo.setAttribute('bakedIrr', new THREE.BufferAttribute(a, 3));
  return geo;
}

export function buildLightSources(ctx: BuildContext, anchors: LabAnchors): { group: THREE.Group; materials: THREE.MeshStandardMaterial[] } {
  const g = new THREE.Group();
  g.name = 'flagshipLabLights';
  const brass = brassMaterial(ctx);
  const glow = new THREE.MeshBasicMaterial({ color: EMISSIVE, side: THREE.DoubleSide, toneMapped: true });
  glow.name = 'labGlow';
  const irr = [1.4, 1.0, 0.65] as const;

  anchors.lamps.forEach((p, i) => {
    const lamp = new THREE.Group();
    lamp.name = `lab:lamp${i}`;
    lamp.position.set(p[0], p[1], p[2]);
    const top = LAMP_HEIGHT + 0.1; // 1.55 m overall: the shade is centred on the light, top rim 0.1 m above it
    const shadeY = top - LAMP.shadeH / 2;
    const base = new THREE.Mesh(withIrr(new THREE.CylinderGeometry(LAMP.baseR - 0.01, LAMP.baseR, 0.02, 32), irr), brass);
    base.position.y = 0.01;
    const pole = new THREE.Mesh(withIrr(new THREE.CylinderGeometry(LAMP.stemR, LAMP.stemR, shadeY - 0.02, 12), irr), brass);
    pole.position.y = 0.02 + (shadeY - 0.02) / 2;
    // drum diffuser, open at both ends (0.42 m across the bottom rim)
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(LAMP.shadeTopR, LAMP.shadeR, LAMP.shadeH, 48, 1, true), glow);
    shade.position.y = shadeY;
    const cap = new THREE.Mesh(withIrr(new THREE.TorusGeometry(LAMP.shadeTopR, 0.004, 8, 48), irr), brass);
    cap.rotation.x = Math.PI / 2;
    cap.position.y = top;
    lamp.add(base, pole, shade, cap);
    g.add(lamp);
  });

  anchors.cove.forEach(([a, b], i) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.008, len), glow);
    strip.name = `lab:cove${i}`;
    strip.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    g.add(strip);
  });
  return { group: g, materials: [brass] };
}
