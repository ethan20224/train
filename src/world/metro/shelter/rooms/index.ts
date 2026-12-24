import * as THREE from 'three';
import type { Bag } from '../bag';
import type { Lamp } from '../light';
import type { RoomId } from '../plan';
import { airlock, cotParts, cross, laneC, laneD, spine, stayParts } from './entrance';
import { command, radio } from './command';
import { WAY_IDS, buildWay } from './deepWay';
import { Kit, type Mood } from './kit';
import { dormA, dormB, family, gym, quiet } from './living';
import { makeKit } from '../tower/finish';
import { tunnel } from '../tower/ways';
import { eastStreet } from '../wings/street';
import { canteen, infirmary, kitchen, laundry, pantry, wash } from './services';
import { bakeVolume, type LightVolume } from '../volume';
import { airPlant, farm, generator, rotorParts, tanks, workshop } from './systems';

/** Everything of the refuge as plain arrays: made in the worker, or here where there is none (tests, fallback). */
export interface PackedGeo { position: Float32Array; normal: Int8Array; uv: Float32Array; color: Float32Array; aSurf: Float32Array; index: Uint32Array }
export interface PackedPiece {
  id: string;
  room: PackedGeo;
  print: PackedGeo | null;
  sheet: ImageBitmap | OffscreenCanvas | HTMLCanvasElement | null;
  many: Array<{ name: string; geo: PackedGeo; matrices: Float32Array; colors: Float32Array }>;
  lamps: Lamp[];
  mood?: Mood;
  /** Lamps that only light the baked bounce (hundreds of lanterns and windows cost the shader nothing). */
  glows?: Lamp[];
  /** Light and shade of the room, worked out in the worker (`light`). */
  volume?: LightVolume;
}
/** Works out the light and shade of a packed room. */
export function light(p: PackedPiece): PackedPiece { const v = bakeVolume(p); if (v) p.volume = v; return p; }
export type RoomKit = readonly [RoomId, number, (k: Kit) => void];
export const ROOM_KITS: readonly RoomKit[] = [
  ['airlock', 1024, airlock], ['spine', 2048, spine], ['cross', 1024, cross], ['laneC', 1024, laneC], ['laneD', 1024, laneD], ['command', 2560, command], ['radio', 1024, radio], ['canteen', 2048, canteen], ['kitchen', 1024, kitchen], ['pantry', 1024, pantry],
  ['dormA', 1024, dormA], ['dormB', 1024, dormB], ['family', 2048, family], ['quiet', 1024, quiet], ['gym', 1024, gym], ['infirmary', 1024, infirmary], ['wash', 512, wash], ['laundry', 512, laundry],
  ['generator', 1024, generator], ['plant', 1024, airPlant], ['tanks', 1024, tanks], ['farm', 1024, farm], ['workshop', 1024, workshop],
];
/** Pieces in the order people need them: the way in first. `way*` are the Deep Way, `down` the stairs to the dorm tower (tower/ways.ts), `east` the street to the four wings (wings/), `rotor` the plant's fan, `cot` and `stay` the folding cots of the main street. */
export const PIECE_IDS: readonly string[] = [...WAY_IDS, ...ROOM_KITS.map(([id]) => id), 'down', 'east', 'rotor', 'cot', 'stay'];

/** `kits` and `make`: the same pieces in another dress (lodge/). */
export function buildPiece(id: string, kits: readonly RoomKit[] = ROOM_KITS, make: (id: string, sheet: number, seed: number) => Kit = (n, s, q) => new Kit(n, s, q), maxLamps = 8): Kit {
  if (id.startsWith('way')) { const w = buildWay(Number(id.slice(3))); w.finish(); return w; }
  if (id === 'down') { const d = makeKit(id, 512, 97); d.prime(); tunnel(d); d.finish(); return d; }
  if (id === 'east') { const e = makeKit(id, 2048, 98); e.prime(); eastStreet(e); e.finish(); return e; }
  const r = kits.find(([n]) => n === id), k = make(id, r?.[1] ?? 64, 100 + PIECE_IDS.indexOf(id));
  if (r) { k.prime(); r[2](k); } else ({ rotor: rotorParts, cot: cotParts, stay: stayParts } as Record<string, (k: Kit) => void>)[id]!(k);
  k.finish();
  if (k.lamps.length > maxLamps) throw new Error(`shelter: ${id} has ${k.lamps.length} lamps`);
  return k;
}
/** `bake`: repeated things of fewer triangles than this in all go into the room's own mesh instead of a draw of their own. */
export function packPiece(k: Kit, bake = 0): PackedPiece {
  if (bake) for (const [name, e] of k.insts) { const g = e.geo.geometry(), tris = (g.getAttribute('position').count / 3) * (e.mats.length / 16); if (tris <= bake) { k.bag.bake(g, e.mats, e.cols); k.insts.delete(name); } else e.geo.take(g); }
  const printed = k.sheet.bag.size > 0;
  return {
    id: k.name, room: weld(k.bag), print: printed ? weld(k.sheet.bag) : null, sheet: printed ? k.sheet.canvas : null, lamps: k.lamps, ...(k.mood ? { mood: k.mood } : {}), ...(k.glows.length ? { glows: k.glows } : {}),
    many: [...k.insts].map(([name, e]) => ({ name, geo: weld(e.geo), matrices: new Float32Array(e.mats), colors: new Float32Array(e.cols) })),
  };
}
export const buffersOf = (p: PackedPiece): ArrayBuffer[] => [p.room, ...(p.print ? [p.print] : []), ...p.many.map((m) => m.geo)].flatMap((g) => Object.values(g).map((a) => (a as Float32Array).buffer as ArrayBuffer)).concat(p.many.flatMap((m) => [m.matrices.buffer as ArrayBuffer, m.colors.buffer as ArrayBuffer]), p.volume ? [p.volume.data.buffer as ArrayBuffer] : []);

/** Merge equal corners into an index: about a third of the vertices of the triangle soup, and the vertex cache works again. */
function weld(bag: Bag): PackedGeo {
  const g = bag.geometry(), P = g.getAttribute('position').array as Float32Array, N = g.getAttribute('normal').array as Float32Array, U = g.getAttribute('uv').array as Float32Array, C = g.getAttribute('color').array as Float32Array, A = g.getAttribute('aSurf').array as Float32Array, n = P.length / 3;
  let size = 1024; while (size < n * 2) size *= 2;
  const slot = new Int32Array(size).fill(-1), from = new Uint32Array(n), index = new Uint32Array(n), q = new Int32Array(n * 5);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.round(P[i * 3]! * 8192), b = Math.round(P[i * 3 + 1]! * 8192), c = Math.round(P[i * 3 + 2]! * 8192);
    const d = ((Math.round(N[i * 3]! * 60) + 64) << 14) | ((Math.round(N[i * 3 + 1]! * 60) + 64) << 7) | (Math.round(N[i * 3 + 2]! * 60) + 64);
    const e = (Math.imul(Math.round(U[i * 2]! * 4096), 73856093) ^ Math.imul(Math.round(U[i * 2 + 1]! * 4096), 19349663) ^ Math.imul(Math.round((C[i * 3]! + C[i * 3 + 1]! * 3 + C[i * 3 + 2]! * 7) * 4096), 83492791) ^ Math.imul(Math.round((A[i * 4]! + A[i * 4 + 1]! * 3 + A[i * 4 + 2]! * 5 + A[i * 4 + 3]! * 11) * 512), 2654435)) | 0;
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(d, 1299709) ^ e) & (size - 1);
    for (;;) {
      const s = slot[h]!;
      if (s < 0) { slot[h] = count; from[count] = i; q.set([a, b, c, d, e], count * 5); index[i] = count++; break; }
      if (q[s * 5] === a && q[s * 5 + 1] === b && q[s * 5 + 2] === c && q[s * 5 + 3] === d && q[s * 5 + 4] === e) { index[i] = s; break; }
      h = (h + 1) & (size - 1);
    }
  }
  const pick = (src: Float32Array, m: number): Float32Array => { const o = new Float32Array(count * m); for (let i = 0; i < count; i++) for (let j = 0; j < m; j++) o[i * m + j] = src[from[i]! * m + j]!; return o; };
  const normal = new Int8Array(count * 4); for (let i = 0; i < count; i++) for (let j = 0; j < 3; j++) normal[i * 4 + j] = Math.round(Math.max(-1, Math.min(1, N[from[i]! * 3 + j]!)) * 127);
  g.dispose();
  return { position: pick(P, 3), normal, uv: pick(U, 2), color: pick(C, 3), aSurf: pick(A, 4), index };
}
export function unpackGeo(p: PackedGeo): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(p.color, 3)); g.setAttribute('aSurf', new THREE.BufferAttribute(p.aSurf, 4)); g.setIndex(new THREE.BufferAttribute(p.index, 1));
  return g;
}
