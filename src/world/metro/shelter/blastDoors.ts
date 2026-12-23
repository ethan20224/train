import * as THREE from 'three';
import { PORTAL, PORTALS, SHELTER } from '../../../layoutMetro';
import type { P2 } from '../../concourse/geo';
import { S, Bag, block, plate, tint, T } from './bag';
import { mouthClosed01 } from './control';
import { emblemGeometry } from './emblem';

/**
 * Blast doors of the twelve tunnel mouths (spec 7.10): two leaves per bore slide out of pockets behind the wall panels, inside the portal
 * reveal, and meet on the centre line. The foot is cut to the slab track: over the plinths, around each rail, down into the channel.
 * Fully open they are inside the rock and not drawn, so the station is unchanged until a drill.
 */
const B = SHELTER.blast, HW = PORTAL.w / 2, H = PORTAL.h, D = B.d1 - B.d0;
/** Leaf width: covers its half, plus `lap` that stays in the pocket when shut. */
const LEAF = HW + B.lap;
export const BLAST_TRAVEL = HW + 0.03;

/** Half outline of the door foot for x from the centre line outwards (x, y above the track bed): clears the slab track by 12 mm. */
const FOOT: readonly P2[] = [[0, 0.28], [0.44, 0.28], [0.462, 0.415], [0.628, 0.415], [0.632, 0.615], [0.806, 0.615], [0.81, 0.415], [0.995, 0.415], [1.005, 0.012]];

const mats = {
  /** Satin steel frame and edges. */
  steel: (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ name: 'metroDeepBlastSteel', vertexColors: true, metalness: 0.62, roughness: 0.42, envMapIntensity: 1.2 }),
};

/** Outline of a leaf face, `out` = distance grown (+) or shrunk (-) at the free edges; x = 0 is the meeting edge, positive into the pocket. */
function outline(inset: number): P2[] {
  const foot = FOOT.map(([x, y]): P2 => [Math.max(inset, x + (y > 0.5 ? (x < 0.7 ? -inset : inset) : 0)), y + inset]);
  return [...foot, [LEAF - inset, 0.012 + inset], [LEAF - inset, H - 0.02 - inset], [inset, H - 0.02 - inset]];
}

export interface BlastDoors {
  group: THREE.Group;
  deepMaterials: THREE.Material[];
  update(blast01: number): void;
  /** Largest number of leaves drawn (tests). */
  readonly leaves: number;
}

export function buildBlastDoors(limestone: THREE.MeshStandardMaterial): BlastDoors {
  const group = new THREE.Group();
  group.name = 'shelterBlastDoors';
  const steelMat = mats.steel();
  // stone cassettes: the wall's own limestone, without its panel tones
  const stoneMat = limestone;
  const meshes: Array<{ mesh: THREE.InstancedMesh; side: 1 | -1 }> = [];
  for (const side of [-1, 1] as const) {
    const flip = new THREE.Matrix4().makeScale(side, 1, 1);
    const steel = new Bag(), stone = new Bag();
    const put = (b: Bag, g: THREE.BufferGeometry, s: (typeof S)[keyof typeof S] | ReturnType<typeof tint>, m = new THREE.Matrix4()): void => {
      const o = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m).applyMatrix4(flip);
      if (side < 0) for (const n of ['position', 'normal', 'uv']) { // mirrored: restore the winding
        const a = o.getAttribute(n) as THREE.BufferAttribute | undefined;
        if (a) for (let t = 0; t + 2 < a.count; t += 3) for (let k = 0; k < a.itemSize; k++) { const v = a.getComponent(t + 1, k); a.setComponent(t + 1, k, a.getComponent(t + 2, k)); a.setComponent(t + 2, k, v); }
      }
      b.add(o, s);
    };
    // body: a full-section steel leaf, faces 20 mm behind the cassettes
    put(steel, plate(outline(0), D - 0.04, 0.006), tint(S.satin, 0.62), T(0, 0, B.d0 + 0.02));
    // raised steel border along the meeting edge, head and foot, with a tongue that interlocks at the centre
    put(steel, block(0.0, 0.32, B.d0 + 0.002, 0.17, H - 0.03, B.d1 - 0.002, 0.008), S.satin);
    put(steel, block(0.16, H - 0.2, B.d0 + 0.004, LEAF, H - 0.03, B.d1 - 0.004, 0.008), S.satin);
    put(steel, block(0.16, 0.66, B.d0 + 0.004, LEAF, 0.8, B.d1 - 0.004, 0.008), S.satin);
    for (let i = 0; i < 4; i++) { // shear teeth: alternate ones belong to each leaf, so the pair locks like fingers
      const y = 1.05 + i * 1.12 + (side < 0 ? 0.56 : 0);
      if (y < H - 0.7) put(steel, block(-0.05, y, B.d0 + 0.05, 0.02, y + 0.5, B.d1 - 0.05, 0.008), tint(S.satin, 0.8));
    }
    // bolt heads down the border
    for (let i = 0; i < 9; i++) put(steel, new THREE.CylinderGeometry(0.021, 0.024, 0.012, 14).rotateX(Math.PI / 2), tint(S.satin, 0.5), T(0.085, 0.86 + i * 0.53, B.d0 - 0.002));
    // stone cassettes on the wall's 1.525 m rhythm, hairline joints
    const rows = [0.812, 2.337, 3.862, H - 0.212], cols = [0.182, LEAF - 0.01];
    for (let r = 0; r + 1 < rows.length; r++) {
      const t = 0.9 + 0.06 * ((r * 7 + (side > 0 ? 3 : 0)) % 3) / 2;
      put(stone, block(cols[0]!, rows[r]! + 0.006, B.d0 + 0.004, cols[1]!, rows[r + 1]! - 0.006, B.d0 + 0.03, 0.006), { c: [t, t, t], r: 0.6, m: 0 });
      put(stone, block(cols[0]!, rows[r]! + 0.006, B.d1 - 0.03, cols[1]!, rows[r + 1]! - 0.006, B.d1 - 0.004, 0.006), { c: [t, t, t], r: 0.6, m: 0 });
    }
    // foot panel over the track
    put(steel, block(1.02, 0.03, B.d0 + 0.004, LEAF, 0.655, B.d0 + 0.03, 0.006), tint(S.satin, 0.8));
    // half an emblem on each leaf: the ring closes when the doors do
    const half = clipX(emblemGeometry(0.62).rotateY(Math.PI), side); // seen from the station the door's x runs the other way
    const e = half.applyMatrix4(T(0, 3.1, B.d0 - 0.002));
    steel.add(e, tint(S.satin, 0.17));
    // brushed steel disc behind it, so it reads on stone
    const disc = clipX(new THREE.RingGeometry(0, 0.72, 64, 1).toNonIndexed().rotateY(Math.PI), side).applyMatrix4(T(0, 3.1, B.d0 - 0.0005));
    steel.add(disc, tint(S.satin, 0.9));
    for (const [bag, mat, name] of [[steel, steelMat, 'Steel'], [stone, stoneMat, 'Stone']] as const) {
      const g = bag.geometry();
      g.deleteAttribute('aSurf');
      if (name === 'Stone') { const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 6, uv.getY(i) / 6); }
      const mesh = new THREE.InstancedMesh(g, mat, PORTALS.length);
      mesh.name = `shelterBlast${name}${side > 0 ? 'R' : 'L'}`;
      mesh.userData.noShadow = true;
      mesh.userData.warmupVisible = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      group.add(mesh);
      meshes.push({ mesh, side });
    }
  }
  const basis = PORTALS.map((p) => {
    const [fx, fz] = p.facing, m = new THREE.Matrix4().makeBasis(new THREE.Vector3(-fz, 0, fx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-fx, 0, -fz));
    return m.setPosition(p.centre[0], p.bedY, p.centre[2]);
  });
  const m4 = new THREE.Matrix4();
  let last = -1;
  const update = (blast01: number): void => {
    if (blast01 === last) return;
    last = blast01;
    for (const { mesh, side } of meshes) {
      mesh.visible = blast01 > 0;
      for (let i = 0; i < PORTALS.length; i++) {
        const c = mouthClosed01(i, blast01), e = c * c * (3 - 2 * c); // slow to start, slow to meet
        mesh.setMatrixAt(i, m4.makeTranslation(side * (1 - e) * BLAST_TRAVEL, 0, 0).premultiply(basis[i]!));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  update(0);
  return { group, deepMaterials: [steelMat], update, leaves: PORTALS.length * 2 };
}

/** The part of a flat triangle soup on one side of x = 0. */
function clipX(g: THREE.BufferGeometry, side: 1 | -1): THREE.BufferGeometry {
  const p = g.getAttribute('position'), pos: number[] = [];
  for (let t = 0; t + 2 < p.count; t += 3) {
    const tri = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, t + k)), poly: THREE.Vector3[] = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k]!, b = tri[(k + 1) % 3]!, ia = a.x * side >= 0, ib = b.x * side >= 0;
      if (ia) poly.push(a);
      if (ia !== ib) poly.push(a.clone().lerp(b, a.x / (a.x - b.x)));
    }
    for (let k = 1; k + 1 < poly.length; k++) for (const q of [poly[0]!, poly[k]!, poly[k + 1]!]) pos.push(q.x, q.y, q.z);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}
