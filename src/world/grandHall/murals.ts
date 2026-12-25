import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildContext } from '../../core/types';
import { hallVersion } from '../../core/hallVersion';
import { hallKit } from '../../materials/hallKit';

/**
 * Restored Grandeur lounge doorway lanterns.
 * All blind-arch murals, sill uplight bars, upper pier sconces, and the center sunburst lunette
 * have been removed per user direction so every wall and arch displays the original warm
 * limestone and honey-Siena marble architecture.
 */

/** Merge helper for static brass/opal/bulb fixtures. */
function mergeBag(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const clean = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    return g;
  });
  return clean.length === 1 ? clean[0]! : mergeGeometries(clean, false);
}

/** Sculpted Beaux-Arts hexagonal brass wall lantern flanking the lounge doorway (world coords). */
function addDoorLantern(
  brassParts: THREE.BufferGeometry[],
  opalParts: THREE.BufferGeometry[],
  bulbParts: THREE.BufferGeometry[],
  x: number,
  y: number,
  zOut: number,
): void {
  // backplate anchored inside the stone recess at z = -0.55
  brassParts.push(new THREE.BoxGeometry(0.24, 0.48, 0.08).translate(x, y, -0.51));
  brassParts.push(new THREE.BoxGeometry(0.18, 0.42, 0.06).translate(x, y, -0.44));
  // horizontal scrolled bracket arm spanning z = -0.44 to zOut
  brassParts.push(new THREE.BoxGeometry(0.05, 0.055, zOut + 0.44).translate(x, y, (zOut - 0.44) / 2));
  brassParts.push(new THREE.BoxGeometry(0.04, 0.04, 0.46).rotateX(0.55).translate(x, y - 0.14, (zOut - 0.44) / 2));
  // hexagonal brass cage & domed cupola
  const ly = y + 0.18;
  brassParts.push(new THREE.CylinderGeometry(0.22, 0.15, 0.05, 6).translate(x, ly - 0.24, zOut));
  brassParts.push(new THREE.ConeGeometry(0.25, 0.2, 6).translate(x, ly + 0.34, zOut));
  brassParts.push(new THREE.SphereGeometry(0.05, 10, 8).translate(x, ly + 0.45, zOut));
  brassParts.push(new THREE.ConeGeometry(0.08, 0.16, 6).rotateX(Math.PI).translate(x, ly - 0.34, zOut));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    brassParts.push(
      new THREE.CylinderGeometry(0.011, 0.011, 0.5, 6).translate(x + Math.cos(a) * 0.19, ly + 0.02, zOut + Math.sin(a) * 0.19),
    );
  }
  // glowing frosted opal cylinder + inner bulb
  opalParts.push(new THREE.CylinderGeometry(0.14, 0.125, 0.44, 12).translate(x, ly + 0.01, zOut));
  bulbParts.push(new THREE.SphereGeometry(0.075, 10, 8).translate(x, ly + 0.01, zOut));
}

export function buildGrandMurals(ctx: BuildContext): THREE.Group {
  const root = new THREE.Group();
  root.name = 'grandMurals';
  if (hallVersion !== 'grand') return root;

  const { renderer, materials } = ctx;
  const kit = hallKit(renderer, materials.get('brass'));

  const brassParts: THREE.BufferGeometry[] = [];
  const opalParts: THREE.BufferGeometry[] = [];
  const bulbParts: THREE.BufferGeometry[] = [];

  // Keep only the twin warm brass wall lanterns flanking the First-Class Lounge doorway
  addDoorLantern(brassParts, opalParts, bulbParts, -2.55, 8.6, 0.25);
  addDoorLantern(brassParts, opalParts, bulbParts, 2.55, 8.6, 0.25);

  const brassGeo = mergeBag(brassParts);
  if (brassGeo) {
    const m = new THREE.Mesh(brassGeo, kit.gilt);
    m.name = 'grandMuralsGilt';
    m.castShadow = false;
    m.receiveShadow = true;
    root.add(m);
  }
  const opalGeo = mergeBag(opalParts);
  if (opalGeo) {
    const m = new THREE.Mesh(opalGeo, kit.opal);
    m.name = 'grandMuralsOpal';
    root.add(m);
  }
  const bulbGeo = mergeBag(bulbParts);
  if (bulbGeo) {
    const m = new THREE.Mesh(bulbGeo, kit.bulb);
    m.name = 'grandMuralsBulbs';
    root.add(m);
  }

  return root;
}
