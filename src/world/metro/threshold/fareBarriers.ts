import * as THREE from 'three';
import { SPEED_GATES as SG, THRESHOLD, fareLines, type FareFrame, type FareGlassRun, type GlassEnd } from '../../../layoutMetro';
import { boxMM } from '../../concourse/geo';
import { FARE_TINT, tinted, type RGB } from './fareTint';

/**
 * The fixed part of the fare lines: 12 mm ultra-clear glass between the cabinets (layout: fareLines() in src/layoutMetro.ts), slim
 * stainless posts at <= 1.5 m pitch, a top rail and a base shoe. Glass goes to the caller's glass sink, steel is returned as tinted parts.
 */
const Y0 = THRESHOLD.y;

function place(g: THREE.BufferGeometry, f: FareFrame): THREE.BufferGeometry {
  g.rotateY(-Math.atan2(f.uz, f.ux));
  g.translate(f.cx, 0, f.cz);
  return g;
}

/** Chamfered rectangular bar along local X from 0..len (width w, height y0..y1, bevel c): catches edge highlights instead of razor boxes. */
function chamferedBar(len: number, w: number, y0: number, y1: number, c: number): THREE.BufferGeometry {
  const hw = w / 2, k = Math.min(c, hw * 0.4, (y1 - y0) * 0.4);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + k, y0);
  shape.lineTo(hw - k, y0);
  shape.lineTo(hw, y0 + k);
  shape.lineTo(hw, y1 - k);
  shape.lineTo(hw - k, y1);
  shape.lineTo(-hw + k, y1);
  shape.lineTo(-hw, y1 - k);
  shape.lineTo(-hw, y0 + k);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: 1 });
  g.rotateY(Math.PI / 2); // extrusion +Z -> +X, profile X -> -Z (symmetric), Y -> Y
  return g;
}

export function buildFareBarriers(addGlass: (g: THREE.BufferGeometry) => void): THREE.BufferGeometry[] {
  const steel: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, rgb: RGB): void => { steel.push(tinted(g, rgb)); };
  const gH = SG.glassHeight, th = SG.glassThickness;
  const railH = 0.022, railW = 0.05, shoeH = 0.045, shoeW = 0.036, postR = 0.018, postGap = postR + 0.006, tuck = 0.012;
  const run = (g: FareGlassRun): void => {
    const len = Math.hypot(g.x1 - g.x0, g.z1 - g.z0);
    const f: FareFrame = { cx: g.x0, cz: g.z0, ux: (g.x1 - g.x0) / len, uz: (g.z1 - g.z0) / len };
    const box = (t0: number, t1: number, w: number, y0: number, y1: number): THREE.BufferGeometry => place(boxMM(Math.min(t0, t1), y0, -w / 2, Math.max(t0, t1), y1, w / 2), f);
    const n = Math.max(1, Math.ceil(len / SG.postPitchMax));
    const tAt = (k: number): number => (len * k) / n;
    const postEnd = (e: GlassEnd): boolean => e !== 'cabinet';
    // Wall ends reach 0.05 m into the drum: the end post stands just inside the wall face, not in it.
    const postT = (k: number): number => {
      const t = tAt(k);
      if (k === 0 && g.end0 === 'wall') return t + 0.04;
      if (k === n && g.end1 === 'wall') return t - 0.04;
      return t;
    };
    const railBar = (w: number, y0: number, y1: number, c: number): THREE.BufferGeometry => place(chamferedBar(len, w, y0, y1, c), f);
    for (let k = 0; k <= n; k++) {
      if ((k === 0 && !postEnd(g.end0)) || (k === n && !postEnd(g.end1))) continue;
      const cyl = new THREE.CylinderGeometry(postR, postR, gH, 14);
      cyl.translate(postT(k), Y0 + gH / 2, 0);
      add(place(cyl, f), FARE_TINT.post);
    }
    add(railBar(railW, Y0 + gH - railH, Y0 + gH, 0.004), FARE_TINT.post);
    add(railBar(shoeW, Y0, Y0 + shoeH, 0.003), FARE_TINT.post);
    for (let k = 0; k < n; k++) {
      // a pane runs from one post (or a cabinet face) to the next; panes tuck 12 mm into a cabinet and stand clear of every post
      const first = k === 0 && !postEnd(g.end0), last = k === n - 1 && !postEnd(g.end1);
      const a = first ? tAt(0) - tuck : postT(k) + postGap;
      const b = last ? tAt(n) + tuck : postT(k + 1) - postGap;
      addGlass(box(a, b, th, Y0 + shoeH - 0.004, Y0 + gH - railH + 0.004));
    }
  };
  for (const l of fareLines()) for (const g of l.glass) run(g);
  return steel;
}
