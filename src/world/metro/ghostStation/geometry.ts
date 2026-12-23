import * as THREE from 'three';
import { PropBag } from './bag';
import { buildCar } from './car';
import { dressPlatform, passageSign } from './dressing';
import { flagCloth } from './flags';
import { hallLamps, passageLamps } from './lamps';
import type { GhostMaterialName } from './materials';
import { historyQuads } from './historyBoards';
import { PrintBag } from './printBag';
import { storedSize, vertexKind, type VertexKind } from './unpack';
import { backdrop, doorChamber, hallFabric, hallWalls, passageLining, platformFloor, tunnelMouth, vaultGeometry, windowSplay } from './shell';

/** All geometry of the station (about half a second of work: run in a worker). */
export interface GhostPart { name: string; material: GhostMaterialName; /** Also drawn when seen through the grille. */ far: boolean; order?: number; geometry: THREE.BufferGeometry }

/** Triangles of a non-indexed geometry either side of the plane z = `at`: two meshes that cull separately. */
function splitZ(g: THREE.BufferGeometry, at: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const p = g.getAttribute('position'), pick: [number[], number[]] = [[], []];
  for (let i = 0; i < p.count; i += 3) pick[p.getZ(i) < at ? 0 : 1].push(i);
  return pick.map((tris) => {
    const out = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const n = a.itemSize * 3, src = a.array as Float32Array, dst = new Float32Array(tris.length * n);
      tris.forEach((t, k) => dst.set(src.subarray(t * a.itemSize, t * a.itemSize + n), k * n));
      out.setAttribute(name, new THREE.BufferAttribute(dst, a.itemSize));
    }
    return out;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry];
}

export function ghostGeometry(): GhostPart[] {
  const parts: GhostPart[] = [], bag = (...fill: Array<(b: PropBag) => void>): THREE.BufferGeometry => { const b = new PropBag(); for (const f of fill) f(b); return b.merge(); };
  const add = (name: string, material: GhostMaterialName, far: boolean, geometry: THREE.BufferGeometry, order?: number): void => { parts.push({ name, material, far, geometry, order }); };
  const prints = new PrintBag(), carPrints = new PrintBag(), sign = new PrintBag();
  add('ghostBackdrop', 'black', true, backdrop());
  add('ghostVault', 'vault', true, vaultGeometry());
  add('ghostWalls', 'wall', true, hallWalls());
  add('ghostFloor', 'floor', true, platformFloor());
  add('ghostFabric', 'props', true, bag(hallFabric, windowSplay, tunnelMouth, hallLamps));
  const car = buildCar(prints, carPrints);
  add('ghostCar', 'carOuter', true, car.outer);
  add('ghostCarInside', 'carInner', true, car.inner);
  add('ghostCarGlass', 'carGlass', false, car.glass, 6);
  splitZ(bag((b) => dressPlatform(b, prints)), 124).forEach((g, i) => add(`ghostDressing${i}`, 'props', true, g));
  add('ghostPrints', 'prints', true, prints.merge());
  add('ghostHistory', 'history', true, historyQuads());
  add('ghostFlags', 'flags', false, flagCloth());
  add('ghostCarPrints', 'carPrints', false, carPrints.merge());
  const lining = passageLining();
  add('ghostPassage', 'passageWall', false, lining.walls);
  add('ghostPassageFloor', 'passageFloor', false, lining.floor);
  add('ghostPassageProps', 'passageProps', false, bag(doorChamber, passageLamps));
  sign.quad('shelterSign', passageSign, 1.0);
  add('ghostPassageSign', 'passagePrints', false, sign.merge());
  return parts;
}

/** Plain form for postMessage. */
export type PackedPart = Omit<GhostPart, 'geometry'> & { attributes: Record<string, { array: Float32Array | Uint16Array | Int8Array; size: number; kind: VertexKind }> };
export function pack(p: GhostPart): PackedPart {
  const { geometry, ...rest } = p, attributes: PackedPart['attributes'] = {}, flat = geometry.index ? geometry.toNonIndexed() : geometry, prop = !!flat.getAttribute('aSurf');
  for (const [name, a] of Object.entries(flat.attributes)) {
    const kind = vertexKind(name, prop), size = storedSize(a.itemSize, kind), n = a.count, src = a.array as Float32Array;
    if (kind === 'f32') { attributes[name] = { array: src, size, kind }; continue; }
    const array = kind === 'i8n' ? new Int8Array(n * size) : new Uint16Array(n * size);
    for (let i = 0; i < n; i++) for (let k = 0; k < a.itemSize; k++) { const v = src[i * a.itemSize + k]!; array[i * size + k] = kind === 'i8n' ? Math.round(Math.max(-1, Math.min(1, v)) * 127) : THREE.DataUtils.toHalfFloat(v); }
    if (name === 'color') for (let i = 0; i < n; i++) array[i * size + 3] = THREE.DataUtils.toHalfFloat(1); // three reads a fourth colour component as alpha
    attributes[name] = { array, size, kind };
  }
  return { ...rest, attributes };
}
