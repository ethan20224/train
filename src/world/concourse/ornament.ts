import * as THREE from 'three';
import { GeoBag, arcFrames, at, sweep, v3, type P2 } from './geo';

/** Carved Beaux-Arts ornament shared by the capitals, keystones, friezes, chandeliers and the kiosk. */

const TAU = Math.PI * 2;

/** Maps leaf coordinates (x along the wall or drum, y up, out = away from the surface) to space. */
export type Place = (x: number, y: number, out: number) => THREE.Vector3;
export const flat = (cx: number, y0: number, w0: number): Place => (x, y, o) => v3(cx + x, y0 + y, w0 + o);
/** Wraps a leaf around a vertical drum whose radius may vary with height. */
export const onDrum = (phi0: number, y0: number, r: (y: number) => number): Place => (x, y, o) => {
  const R = r(y);
  const a = phi0 + x / R;
  return v3(Math.cos(a) * (R + o), y0 + y, Math.sin(a) * (R + o));
};

function gridGeo(nu: number, nv: number, f: (u: number, v: number) => THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = f(i / nu, j / nv);
      pos.push(p.x, p.y, p.z);
      uv.push(i / nu, j / nv);
    }
  }
  const s = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) idx.push(j * s + i, j * s + i + 1, (j + 1) * s + i + 1, j * s + i, (j + 1) * s + i + 1, (j + 1) * s + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** One acanthus leaf: lobed outline, raised midrib with fluted folds, tip rolled forward. Open surface: use a double-sided material. */
export function acanthus(w: number, h: number, place: Place, curl = 0.17, nu = 8, nv = 11): THREE.BufferGeometry {
  const c = h * curl;
  const stem = h - c;
  return gridGeo(nu, nv, (u, v) => {
    const s = u * 2 - 1;
    const lobes = 1 - 0.3 * Math.pow(Math.abs(Math.sin(v * Math.PI * 3.5)), 1.5) * (1 - v * 0.35);
    const half = (w / 2) * (0.74 + 0.3 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1))) * (v > 0.72 ? 1 - 0.55 * ((v - 0.72) / 0.28) ** 1.6 : 1) * lobes;
    const fold = (0.075 * Math.pow(1 - Math.abs(s), 1.6) + 0.022 * Math.cos(s * Math.PI * 4)) * w * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, v + 0.08)));
    let y: number;
    let o: number;
    if (v < 0.66) {
      y = stem * (v / 0.66);
      o = 0.07 * h * (v / 0.66) ** 2;
    } else {
      const a = ((v - 0.66) / 0.34) * 3.5;
      y = stem + c * Math.sin(a) * 0.95;
      o = 0.07 * h + c * (1 - Math.cos(a));
    }
    return place(s * half, y, 0.015 + o + fold - 0.05 * w * s * s);
  });
}

/** Flat spiral ribbon (Ionic volute) in the plane spanned by `ex` and `y`, centred at c. */
export function volute(c: THREE.Vector3, ex: THREE.Vector3, r: number, thick: number, turns = 1.6, start = -0.4, seg = 34, radial = 5): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const a = start * Math.PI + t * turns * TAU;
    const rr = r * Math.pow(1 - t, 0.8) + r * 0.06;
    pts.push(c.clone().addScaledVector(ex, Math.cos(a) * rr).add(v3(0, Math.sin(a) * rr, 0)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, thick, radial, false);
}

/** Eight-petalled double rosette facing +z, about r across from the centre. */
export function rosette(r: number, h: number, nPhi = 24): THREE.BufferGeometry {
  const rings = [0, 0.26, 0.72, 1];
  const g = gridGeo(nPhi, rings.length - 1, (u, v) => {
    const t = at(rings, Math.round(v * (rings.length - 1)));
    const a = u * TAU;
    const petal = Math.abs(Math.cos(a * 4));
    const edge = t > 0.6 ? 0.66 + 0.34 * Math.sqrt(petal) : 1;
    const dome = t < 0.1 ? 1 : t < 0.3 ? 0.42 : t < 0.9 ? 0.2 + 0.52 * petal : 0.04;
    return v3(Math.cos(a) * r * t * edge, Math.sin(a) * r * t * edge, Math.max(0, dome) * h);
  });
  return g;
}

/** Laurel swag hanging between two knots `span` apart, sagging `drop`, in the plane z = 0 (facing +z): leaf pairs with berries between. */
export function festoon(span: number, drop: number, fat: number, pairs = 13): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.5) / pairs;
    const x = (t - 0.5) * span;
    const y = -drop * 4 * t * (1 - t);
    const s = fat * (0.62 + 0.5 * Math.sin(Math.PI * t));
    const slope = Math.atan2(-drop * 4 * (1 - 2 * t), span);
    // leaves point outward from the lowest point, like a wreath bound at the middle
    const dir = t < 0.5 ? Math.PI : 0;
    for (const sg of [-1, 1]) {
      const g = new THREE.SphereGeometry(1, 5, 3);
      g.scale(s * 1.35, s * 0.46, s * 0.4);
      g.translate(s * 0.9, 0, 0);
      g.rotateZ(slope + dir + sg * 0.55);
      g.translate(x, y, s * 0.4);
      out.push(g);
    }
    if (i % 2 === 0) out.push(new THREE.SphereGeometry(s * 0.42, 5, 3).translate(x, y, s * 0.75));
  }
  return out;
}

/** Oval cartouche with scrolled shoulders and a leaf below, centred at the origin of `m`, facing +z. Stone body, gilt shield. */
export function cartouche(stone: GeoBag, gilt: GeoBag, m: THREE.Matrix4, s: number): void {
  const plate = new THREE.SphereGeometry(1, 16, 5, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2);
  stone.add(plate.clone().scale(0.62 * s, 0.78 * s, 0.24 * s), m);
  gilt.add(plate.clone().scale(0.4 * s, 0.54 * s, 0.34 * s), m, 'keep');
  gilt.add(new THREE.TorusGeometry(1, 0.075, 6, 32).scale(0.47 * s, 0.61 * s, 0.6 * s).translate(0, 0, 0.17 * s), m, 'keep');
  for (const sg of [-1, 1]) {
    const ex = v3(sg, 0, 0);
    stone.add(volute(v3(sg * 0.66 * s, 0.5 * s, 0.12 * s), ex, 0.3 * s, 0.075 * s, 1.5, 0.9, 20, 4), m);
    stone.add(volute(v3(sg * 0.6 * s, -0.56 * s, 0.1 * s), ex, 0.23 * s, 0.06 * s, 1.4, -0.7, 16, 4), m);
  }
  gilt.add(acanthus(0.5 * s, 0.62 * s, flat(0, 0.62 * s, 0.05 * s), 0.2, 6, 9), m, 'keep');
  const drop = new THREE.Matrix4().makeRotationZ(Math.PI);
  gilt.add(acanthus(0.42 * s, 0.66 * s, flat(0, 0.6 * s, 0.05 * s), 0.12, 6, 9).applyMatrix4(drop), m, 'keep');
}

/** Raised gilt bead running along an arc or circle of radius r in the xy-plane (facing +z). */
export function beadArc(cx: number, cy: number, r: number, half: number, z: number, a0: number, a1: number, seg: number): THREE.BufferGeometry {
  const p: P2[] = [[-half, z], [-half * 0.7, z + half * 0.7], [half * 0.7, z + half * 0.7], [half, z]];
  return sweep(p, arcFrames(v3(cx, cy, 0), v3(1, 0, 0), v3(0, 1, 0), r, a0, a1, seg, v3(0, 0, 1), 1), { smooth: 60 });
}
