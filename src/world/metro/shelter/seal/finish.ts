import * as THREE from 'three';
import { hallVersion } from '../../../../core/hallVersion';
import { PAT, S, block, rivet, tint, type Bag, type Surf } from '../bag';

/**
 * Finish of the closures. The 1910 station gets what its shelter was built with: riveted plate, concrete cast into the frames, grey paint chipped to
 * the primer. The restored one has the same machine taken apart and done properly: dark bronze steel, brushed armour, brass on the seams.
 */
export const RESTORED = hallVersion === 'grand';
export const F: Readonly<Record<'body' | 'armour' | 'rib' | 'lip' | 'bolt' | 'bare', Surf>> = RESTORED
  ? {
    body: { c: [0.105, 0.098, 0.09], r: 0.44, m: 0.85, p: PAT.brushed }, armour: { c: [0.3, 0.27, 0.232], r: 0.4, m: 0.82, p: PAT.brushed }, rib: { c: [0.19, 0.172, 0.15], r: 0.36, m: 0.9, p: PAT.brushed },
    lip: { c: [0.6, 0.4, 0.17], r: 0.32, m: 1, p: PAT.brushed }, bolt: { c: [0.42, 0.37, 0.3], r: 0.3, m: 1 }, bare: S.satin,
  }
  : {
    body: { c: [0.115, 0.115, 0.108], r: 0.55, m: 0.55, p: PAT.chipped }, armour: { c: [0.3, 0.285, 0.26], r: 0.9, m: 0, p: PAT.board }, rib: { c: [0.17, 0.176, 0.162], r: 0.48, m: 0.2, p: PAT.chipped },
    lip: { c: [0.24, 0.245, 0.225], r: 0.44, m: 0.3, p: PAT.chipped }, bolt: { c: [0.2, 0.19, 0.175], r: 0.45, m: 0.6 }, bare: S.galv,
  };
/** Warning paint on the edges that meet: ochre and black. */
export const OCHRE: Surf = { c: RESTORED ? [0.6, 0.31, 0.055] : [0.5, 0.265, 0.05], r: 0.5, m: 0, p: PAT.chipped };
export const BLACK: Surf = { c: [0.022, 0.021, 0.02], r: 0.55, m: 0, p: PAT.chipped };

export const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Heavy machinery: a long soft start, steady, and a slow last hand's breadth. */
export const heavy = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (6 * t - 15) + 10); };

/** Diagonal warning stripes on a strip in the xy plane, facing +z: `w` wide, `h` high from (x, y), proud by `d`. */
export function stripes(b: Bag, x: number, y: number, w: number, h: number, m: THREE.Matrix4, d = 0.004, pitch = 0.34): void {
  const back = new THREE.PlaneGeometry(w, h).translate(x + w / 2, y + h / 2, d * 0.5);
  b.add(back, OCHRE, m);
  const n = Math.ceil((w + h) / pitch), clip = (px: number): number => Math.min(x + w, Math.max(x, px));
  for (let i = 0; i < n; i++) {
    const x0 = x - h + i * pitch, x1 = x0 + pitch / 2, at = (q: number, v: number): THREE.Vector3 => new THREE.Vector3(q, v, d);
    // the slanted band clipped to the strip: up to six corners
    const poly: THREE.Vector3[] = [];
    for (const [a, c] of [[x0, x0 + h], [x1 + h, x1]] as const) { // left edge going up, right edge coming down
      const up = c > a; const v = (q: number): number => y + (up ? q - a : q - c);
      const lo = clip(Math.min(a, c)), hi = clip(Math.max(a, c));
      if (up) poly.push(at(lo, Math.min(y + h, Math.max(y, v(lo)))), at(hi, Math.min(y + h, Math.max(y, v(hi))))); else poly.push(at(hi, Math.min(y + h, Math.max(y, v(hi)))), at(lo, Math.min(y + h, Math.max(y, v(lo)))));
    }
    const pos: number[] = [];
    for (let k = 1; k + 1 < poly.length; k++) for (const q of [poly[0]!, poly[k + 1]!, poly[k]!]) pos.push(q.x, q.y, q.z);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const nr = g.getAttribute('normal'); for (let k = 0; k < nr.count; k++) nr.setXYZ(k, 0, 0, 1);
    b.add(g, BLACK, m);
  }
}
/** Rows of bolt heads on the xy plane of `m`, facing +z. */
export function bolts(b: Bag, pts: ReadonlyArray<readonly [number, number]>, m: THREE.Matrix4, r = 0.03, s: Surf = F.bolt): void {
  const g = rivet(r); for (const [x, y] of pts) b.add(g, s, m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0)));
}
/** A raised armour panel on the xy plane of `m`: slab with a frame bar round it. */
export function panel(b: Bag, x0: number, y0: number, x1: number, y1: number, m: THREE.Matrix4, d = 0.05, bar = 0.09): void {
  b.add(block(x0, y0, -0.01, x1, y1, d, 0.012), F.armour, m);
  for (const [a, c, e, f] of [[x0, y0, x1, y0 + bar], [x0, y1 - bar, x1, y1], [x0, y0 + bar, x0 + bar, y1 - bar], [x1 - bar, y0 + bar, x1, y1 - bar]] as const) b.add(block(a, c, 0, e, f, d + 0.03, 0.008), F.rib, m);
}
export { tint };
