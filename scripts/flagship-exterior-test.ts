// Flagship exterior (Phase 2 Task 2): cross-section, opening table, body envelope, LOD budgets.
//   ./node_modules/.bin/tsx scripts/flagship-exterior-test.ts
import * as THREE from 'three';
import {
  FLAGSHIP,
  FLAGSHIP_DOORS,
  FLAGSHIP_EXTERIOR,
  FLAGSHIP_SECTION_IDS,
  flagshipLength,
  flagshipOpenings,
  flagshipSectionLocal,
  type Opening,
} from '../src/layout';
import type { MaterialLibrary } from '../src/core/types';
import { crossSection, halfProfile } from '../src/flagship/exterior/profile';
import { createFlagshipExteriorMaterials } from '../src/flagship/exterior/materials';
import { buildFlagshipBody, buildFlagshipSection, buildFlagshipModel } from '../src/flagship/exterior/body';

let failures = 0;
const check = (cond: boolean, msg: string): void => {
  if (!cond) {
    failures++;
    console.log(`FAIL ${msg}`);
  }
};
const near = (a: number, b: number, eps = 1e-3): boolean => Math.abs(a - b) <= eps;

// ------------------------------------------------------------------------------------------- cross-section
for (const decks of [2, 3] as const) {
  const cs = crossSection(decks);
  const roofY = decks === 3 ? FLAGSHIP_EXTERIOR.roofAboveRail.tower : FLAGSHIP_EXTERIOR.roofAboveRail.twoDeck;
  const maxX = Math.max(...cs.map(([x]) => Math.abs(x)));
  const maxY = Math.max(...cs.map(([, y]) => y));
  const minY = Math.min(...cs.map(([, y]) => y));
  check(near(maxX, 3.0, 1e-6), `crossSection(${decks}) max |x| ${maxX} (want 3.0)`);
  const atWaist = cs.filter(([, y]) => near(y, FLAGSHIP_EXTERIOR.waistY, 1e-6)).map(([x]) => Math.abs(x));
  check(atWaist.length >= 2 && atWaist.every((x) => near(x, 3.0, 1e-6)), `crossSection(${decks}) half-width at the waist ${atWaist} (want 3.0)`);
  const roofBand = cs.filter(([, y]) => y >= roofY - 1.2).map(([x]) => Math.abs(x));
  check(roofBand.every((x) => x <= 2.75 + 1e-9), `crossSection(${decks}) half-width at the roof ${Math.max(...roofBand)} (want <= 2.75)`);
  check(near(maxY, roofY, 1e-6), `crossSection(${decks}) roof y ${maxY} (want ${roofY})`);
  check(near(minY, FLAGSHIP_EXTERIOR.skirtBottomY, 1e-9), `crossSection(${decks}) underside y ${minY} (want 0.25)`);
  // closed, counter-clockwise (positive shoelace area)
  let area = 0;
  for (let k = 0; k < cs.length; k++) {
    const [x0, y0] = cs[k]!;
    const [x1, y1] = cs[(k + 1) % cs.length]!;
    area += x0 * y1 - x1 * y0;
  }
  check(area > 0, `crossSection(${decks}) is not counter-clockwise`);
}
{
  // two- and three-deck share the lower body exactly
  const h2 = halfProfile(2);
  const h3 = halfProfile(3);
  for (let t = 0; t <= h2.marks.waist; t += 0.05) {
    const a = h2.at(t);
    const b = h3.at(t);
    if (!near(a.x, b.x, 1e-9) || !near(a.y, b.y, 1e-9)) {
      check(false, `lower body differs between 2 and 3 decks at t=${t.toFixed(2)}`);
      break;
    }
  }
}

// ------------------------------------------------------------------------------------------- opening table
const L = flagshipLength();
const overlaps = (p: Opening, q: Opening): boolean => p.side === q.side && p.z0 < q.z1 && q.z0 < p.z1 && p.y0 < q.y1 && q.y0 < p.y1;
let openingCount = 0;
for (const id of FLAGSHIP_SECTION_IDS) {
  const os = flagshipOpenings(id);
  openingCount += os.length;
  const { z0, z1 } = flagshipSectionLocal(id);
  for (let a = 0; a < os.length; a++) {
    const o = os[a]!;
    check(o.z0 < o.z1 && o.y0 < o.y1, `${id} opening ${a} is empty`);
    // inside the section: never over the joint cover plates (which lie between sections)
    check(o.z0 >= z0 - 1e-9 && o.z1 <= z1 + 1e-9, `${id} opening ${a} (${o.kind} ${o.z0}-${o.z1}) leaves the section ${z0}-${z1}`);
    for (let b = a + 1; b < os.length; b++) check(!overlaps(o, os[b]!), `${id} openings ${a} and ${b} overlap`);
  }
}
check(openingCount > 400, `only ${openingCount} openings`);
for (const d of FLAGSHIP_DOORS) {
  const all = FLAGSHIP_SECTION_IDS.flatMap((id) => flagshipOpenings(id)).filter((o) => o.kind === 'door' && near((o.z0 + o.z1) / 2, d.offset, 1e-6));
  for (const side of ['west', 'east'] as const) {
    const o = all.find((x) => x.side === side);
    check(!!o && near(o.z1 - o.z0, d.width, 1e-6) && near(o.y0, FLAGSHIP.deckFloorAboveRail[0], 1e-9), `door ${d.id} ${side}: no matching opening`);
  }
}
check(FLAGSHIP_SECTION_IDS.flatMap((id) => flagshipOpenings(id)).filter((o) => o.kind === 'door').length === FLAGSHIP_DOORS.length * 2, 'door openings != doors x 2 sides');

// ------------------------------------------------------------------------------------------- body
const stubLib = { get: () => new THREE.MeshStandardMaterial(), tileSize: () => 1, applyWorldUVs: (g: THREE.BufferGeometry) => g, ready: Promise.resolve(), estimatedTextureMB: () => 0 } as unknown as MaterialLibrary;
const mats = createFlagshipExteriorMaterials(stubLib, null);

const stats = (root: THREE.Object3D): { tris: number; materials: Set<THREE.Material>; box: THREE.Box3 } => {
  let tris = 0;
  const materials = new Set<THREE.Material>();
  const box = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    materials.add(m.material as THREE.Material);
    g.computeBoundingBox();
    box.union(g.boundingBox!.clone().applyMatrix4(m.matrixWorld));
  });
  return { tris, materials, box };
};

const budgets = [900_000, 250_000, 40_000];
for (const lod of [0, 1, 2] as const) {
  const body = buildFlagshipBody(mats, lod);
  const s = stats(body);
  console.log(`LOD${lod}: ${s.tris.toLocaleString()} triangles, ${s.materials.size} materials (draw calls per section group <= that)`);
  check(s.tris <= budgets[lod]!, `LOD${lod} triangles ${s.tris} > ${budgets[lod]}`);
  check(s.tris > budgets[lod]! / 40, `LOD${lod} suspiciously few triangles (${s.tris})`);
  check(s.materials.size <= 8, `LOD${lod} uses ${s.materials.size} materials (want <= 8)`);
  check(near(s.box.min.z, 0, 1e-3) && near(s.box.max.z, L, 1e-3), `LOD${lod} body z ${s.box.min.z.toFixed(4)}..${s.box.max.z.toFixed(4)} (want 0..${L})`);
  check(near(s.box.max.x, 3.0, 0.03) && near(s.box.min.x, -3.0, 0.03), `LOD${lod} body x ${s.box.min.x.toFixed(3)}..${s.box.max.x.toFixed(3)}`);
  check(s.box.min.y >= FLAGSHIP_EXTERIOR.skirtBottomY - 1e-3, `LOD${lod} body bottom ${s.box.min.y} below the skirt hem`);
  check(s.box.max.y <= FLAGSHIP_EXTERIOR.roofAboveRail.dome + 1e-3 && s.box.max.y > FLAGSHIP_EXTERIOR.roofAboveRail.dome - 0.6, `LOD${lod} dome top ${s.box.max.y} (want <= 11.8)`);
}

// every section inside its envelope (LOD0, vertex by vertex)
FLAGSHIP_SECTION_IDS.forEach((id, i) => {
  const sec = FLAGSHIP.sections[i]!;
  const h = halfProfile(sec.decks);
  const g = buildFlagshipSection(i, mats, 0);
  const { z0, z1 } = flagshipSectionLocal(id);
  const zMax = i === FLAGSHIP_SECTION_IDS.length - 1 ? L : z1 + FLAGSHIP.jointLength;
  let worst = '';
  let bad = 0;
  g.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld);
      const inDome = !!sec.dome && Math.abs(v.z - (z0 + z1) / 2) <= 10.2 && v.y >= h.roofY - 0.5;
      let ok = v.z >= z0 - 0.01 && v.z <= zMax + 0.01 && v.y >= FLAGSHIP_EXTERIOR.skirtBottomY - 0.01;
      if (inDome) ok &&= v.y <= FLAGSHIP_EXTERIOR.roofAboveRail.dome + 1e-3 && Math.abs(v.x) <= 2.6;
      else if (v.y <= h.roofY + 0.03) {
        // over the joint plate after the section the flank may loft to the next section's width
        const nextDecks = FLAGSHIP.sections[i + 1]?.decks ?? sec.decks;
        const hh = v.z > z1 + 1e-3 && nextDecks > sec.decks ? halfProfile(3) : h;
        ok &&= Math.abs(v.x) <= Math.max(hh.halfWidthAt(Math.max(FLAGSHIP_EXTERIOR.bodyBottomY, v.y)), 0) + 0.03;
      }
      else ok = false;
      if (!ok) {
        bad++;
        if (!worst) worst = `(${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}) in ${m.name}`;
      }
    }
  });
  check(bad === 0, `${id}: ${bad} vertices outside the body envelope, e.g. ${worst}`);
});

// runtime model: one LOD per section with three levels
{
  const model = buildFlagshipModel(mats);
  const lods: THREE.LOD[] = [];
  model.group.traverse((o) => {
    if ((o as THREE.LOD).isLOD) lods.push(o as THREE.LOD);
  });
  check(lods.length === FLAGSHIP_SECTION_IDS.length, `model has ${lods.length} LOD nodes (want ${FLAGSHIP_SECTION_IDS.length})`);
  check(lods.every((l) => l.levels.length === 3), 'every section LOD needs 3 levels');
  check(model.vehicles.length === FLAGSHIP_SECTION_IDS.length, 'vehicles table length');
}

console.log(failures === 0 ? 'FLAGSHIP EXTERIOR TEST PASS' : `FLAGSHIP EXTERIOR TEST FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
