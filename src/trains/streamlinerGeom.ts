import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type V2 = readonly [number, number];

/** Reduce to position/normal/uv, non-indexed so everything merges cleanly. */
export function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const r = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(r.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') r.deleteAttribute(k);
  }
  if (!r.getAttribute('normal')) r.computeVertexNormals();
  if (!r.getAttribute('uv')) {
    r.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(r.getAttribute('position').count * 2), 2));
  }
  return r;
}

/** Reduce window geometry while preserving interior-mapping attributes. */
function plainWindow(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const r = g.index ? g.toNonIndexed() : g;
  const keep = new Set(['position', 'normal', 'uv', 'aRoom', 'aRoom2', 'aRoomTan']);
  for (const k of Object.keys(r.attributes)) {
    if (!keep.has(k)) r.deleteAttribute(k);
  }
  const n = r.getAttribute('position').count;
  if (!r.getAttribute('normal')) r.computeVertexNormals();
  if (!r.getAttribute('uv')) r.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!r.getAttribute('aRoom')) r.setAttribute('aRoom', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  if (!r.getAttribute('aRoom2')) r.setAttribute('aRoom2', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!r.getAttribute('aRoomTan')) {
    const t = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) t[i * 3 + 2] = 1;
    r.setAttribute('aRoomTan', new THREE.BufferAttribute(t, 3));
  }
  return r;
}

export function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(gs.map(plain), false);
  if (!m) throw new Error('streamliner: merge failed');
  m.computeBoundingSphere();
  m.computeBoundingBox();
  return m;
}

export function mergeWindows(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(gs.map(plainWindow), false);
  if (!m) throw new Error('streamliner: window merge failed');
  m.computeBoundingSphere();
  m.computeBoundingBox();
  return m;
}

/**
 * Smooth lofted surface through closed rings (counter-clockwise seen from +z, ring k at increasing z).
 * Duplicate a point in the ring to get a hard crease there. Smooth normals via computeVertexNormals.
 */
export function loft(rings: number[][]): THREE.BufferGeometry {
  const n = (rings[0]?.length ?? 0) / 3;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  rings.forEach((r, k) => {
    for (let j = 0; j < n; j++) {
      pos.push(r[j * 3]!, r[j * 3 + 1]!, r[j * 3 + 2]!);
      uv.push(j / n, k / Math.max(1, rings.length - 1));
    }
  });
  for (let k = 0; k < rings.length - 1; k++) {
    for (let j = 0; j < n; j++) {
      const a = k * n + j;
      const b = k * n + ((j + 1) % n);
      const c = (k + 1) * n + j;
      const d = (k + 1) * n + ((j + 1) % n);
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Assign livery-band UVs: u runs along train z, v maps world height y into [0, 1] between keel and roof. */
export function applyBodyHeightUV(g: THREE.BufferGeometry, keel: number, roof: number, uScale = 0.25): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const invH = 1 / Math.max(1e-4, roof - keel);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getZ(i) * uScale;
    uv[i * 2 + 1] = Math.max(0, Math.min(1, (pos.getY(i) - keel) * invH));
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Flat cap closing a ring (facing +z when `facePlus`). */
export function cap(ring: number[], facePlus: boolean): THREE.BufferGeometry {
  const n = ring.length / 3;
  let cx = 0;
  let cy = 0;
  const z = ring[2]!;
  for (let j = 0; j < n; j++) {
    cx += ring[j * 3]!;
    cy += ring[j * 3 + 1]!;
  }
  cx /= n;
  cy /= n;
  const pos: number[] = [];
  for (let j = 0; j < n; j++) {
    const j2 = (j + 1) % n;
    const x1 = ring[j * 3]!;
    const y1 = ring[j * 3 + 1]!;
    const x2 = ring[j2 * 3]!;
    const y2 = ring[j2 * 3 + 1]!;
    if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) continue; // skip duplicate crease vertices (zero-area cap fan)
    const t = [cx, cy, z, x1, y1, z, x2, y2, z];
    if (facePlus) pos.push(...t);
    else pos.push(t[0]!, t[1]!, t[2]!, t[6]!, t[7]!, t[8]!, t[3]!, t[4]!, t[5]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Annular cap leaving a circular aperture around (cx, cy) of radius `rIn` (used for the recessed headlamp barrel). */
export function annulusCap(ring: number[], cx: number, cy: number, rIn: number, facePlus: boolean): THREE.BufferGeometry {
  const n = ring.length / 3;
  const z = ring[2]!;
  const pos: number[] = [];
  for (let j = 0; j < n; j++) {
    const j2 = (j + 1) % n;
    const ox0 = ring[j * 3]!;
    const oy0 = ring[j * 3 + 1]!;
    const ox1 = ring[j2 * 3]!;
    const oy1 = ring[j2 * 3 + 1]!;
    const a0 = Math.atan2(oy0 - cy, ox0 - cx);
    const a1 = Math.atan2(oy1 - cy, ox1 - cx);
    const ix0 = cx + Math.cos(a0) * rIn;
    const iy0 = cy + Math.sin(a0) * rIn;
    const ix1 = cx + Math.cos(a1) * rIn;
    const iy1 = cy + Math.sin(a1) * rIn;
    if (facePlus) {
      pos.push(ix0, iy0, z, ox0, oy0, z, ox1, oy1, z);
      pos.push(ix0, iy0, z, ox1, oy1, z, ix1, iy1, z);
    } else {
      pos.push(ix0, iy0, z, ox1, oy1, z, ox0, oy0, z);
      pos.push(ix0, iy0, z, ix1, iy1, z, ox1, oy1, z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** Subtle chamfered horizontal extrusion along z for skirts, sills, headers and underbody boxes. */
export function bevelStripZ(
  xIn: number,
  xOut: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  bevel: number,
  uvScaleZ = 0.75,
): THREE.BufferGeometry {
  const b = Math.min(bevel, Math.abs(xOut - xIn) * 0.45, (y1 - y0) * 0.35);
  const s = new THREE.Shape();
  // Cross-section in (x, y) extruded along +z
  s.moveTo(xIn, y0);
  s.lineTo(xOut - b, y0);
  s.lineTo(xOut, y0 + b);
  s.lineTo(xOut, y1 - b);
  s.lineTo(xOut - b, y1);
  s.lineTo(xIn, y1);
  s.closePath();
  const len = z1 - z0;
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(0, 0, z0);
  // Assign clean world-scaled (u = z, v = y) so fluted normals stretch seamlessly nose-to-tail.
  const r = plain(g);
  const pos = r.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const invH = 1 / Math.max(1e-4, y1 - y0);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getZ(i) * uvScaleZ;
    uv[i * 2 + 1] = Math.max(0, Math.min(1, (pos.getY(i) - y0) * invH));
  }
  r.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return r;
}

/** Cylinder with axis along x. */
export function xCyl(r: number, len: number, x: number, y: number, z: number, seg = 24): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** Cylinder with axis along y. */
export function yCyl(rTop: number, rBot: number, len: number, x: number, y: number, z: number, seg = 16): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg);
  g.translate(x, y, z);
  return g;
}

/** Cylinder with axis along z. */
export function zCyl(rTop: number, rBot: number, len: number, x: number, y: number, z: number, seg = 24, openEnded = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, seg, 1, openEnded);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** Flat polygon shape (in the z/y plane of the train) extruded across x (centred on x = 0). */
export function sideShape(pts: V2[], thickness: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  pts.forEach(([z, y], i) => (i === 0 ? s.moveTo(z, y) : s.lineTo(z, y)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false });
  g.translate(0, 0, -thickness / 2);
  g.rotateY(-Math.PI / 2); // shape x -> world +z, extrusion -> x
  return g;
}

/** Mirror a geometry through x = 0 (flipping winding so normals stay outward). */
export function mirrorX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const hasRoom = Boolean(g.getAttribute('aRoom'));
  const m = hasRoom ? plainWindow(g.clone()) : plain(g.clone());
  const p = m.getAttribute('position');
  const n = m.getAttribute('normal');
  const tan = m.getAttribute('aRoomTan');
  for (let i = 0; i < p.count; i++) {
    p.setX(i, -p.getX(i));
    n.setX(i, -n.getX(i));
    if (tan) tan.setX(i, -tan.getX(i));
  }
  const attrs = Object.values(m.attributes);
  for (let i = 0; i + 2 < p.count; i += 3) {
    for (const a of attrs) {
      const sz = a.itemSize;
      for (let c = 0; c < sz; c++) {
        const t = a.getComponent(i + 1, c);
        a.setComponent(i + 1, c, a.getComponent(i + 2, c));
        a.setComponent(i + 2, c, t);
      }
    }
  }
  return m;
}
