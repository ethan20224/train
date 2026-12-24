import * as THREE from 'three';
import { farmed } from '../../../core/farm';
import { CAVERN } from '../../../layoutMetro';
import { OPENINGS, ROCK_ROWS, ROCK_STEPS, STATIONS, WALLS, collarWidth, insetAt, noise2, rockColumn, rockRelief, type Opening } from '../../../metro/cavernShell';
import { antiTile } from '../../../materials/antiTile';
import type { MetroMaterials } from '../materials';

/**
 * The cavern's own rock: a ragged skirting a few metres high that the living shell grows out of, and rough collars round the eight tunnel
 * mouths, as if each had been driven through it. Same stone as the void above (the kit's strata), warmer, with moss on its ledges.
 *
 * Budget: 1 draw call, about 36 k triangles.
 */
const TILE = 2.6;
const MOSS = [0.3, 0.5, 0.17] as const;

export function rockShape(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], shade: number[] = [];
  const vert = (x: number, y: number, z: number, u: number, v: number, r: number): number => { pos.push(x, y, z); uv.push(u / TILE, v / TILE); shade.push(r); return pos.length / 3 - 1; };

  // ---- skirting
  const mouths = OPENINGS.filter((o) => o.kind === 'mouth'), n = STATIONS.length * ROCK_STEPS;
  const cols = Array.from({ length: n + 1 }, (_, k) => rockColumn(k % n));
  const ids = cols.map((c, k) => c.map((q) => vert(q.x, q.y, q.z, k * 0.45, q.y, q.r)));
  /** Inside a tunnel's opening (the collar closes the rest). */
  const inMouth = (wall: number, a: number, y: number): boolean => mouths.some((o) => { if (o.wall !== wall) return false; const as = o.rim.map((p) => p[0]), top = Math.max(...o.rim.map((p) => p[1])); return a > Math.min(...as) - 0.45 && a < Math.max(...as) + 0.45 && y < top + 0.4; });
  for (let k = 0; k < n; k++) for (let j = 0; j + 1 < ROCK_ROWS; j++) {
    const q = [cols[k]![j]!, cols[k + 1]![j]!, cols[k + 1]![j + 1]!, cols[k]![j + 1]!];
    if (q.some((p) => p.wall >= 0 && inMouth(p.wall, p.a, p.y))) continue;
    const [a, b, c, d] = [ids[k]![j]!, ids[k + 1]![j]!, ids[k + 1]![j + 1]!, ids[k]![j + 1]!];
    idx.push(a, b, c, a, c, d);
  }

  // ---- collars
  const collar = (o: Opening): void => {
    const w = WALLS[o.wall]!, M = 96, J = 10, seg = o.rim.length - 1, len = [0];
    for (let i = 1; i <= seg; i++) len.push(len[i - 1]! + Math.hypot(o.rim[i]![0] - o.rim[i - 1]![0], o.rim[i]![1] - o.rim[i - 1]![1]));
    const grid: number[][] = [];
    for (let m = 0; m <= M; m++) {
      const f = m / M, d = f * len[seg]!;
      let i = 0;
      while (i < seg - 1 && len[i + 1]! < d) i++;
      const t = (d - len[i]!) / (len[i + 1]! - len[i]!), mix = (p: number, q: number): number => p + (q - p) * t;
      const a = mix(o.rim[i]![0], o.rim[i + 1]![0]), y = mix(o.rim[i]![1], o.rim[i + 1]![1]), ox = mix(o.out[i]![0], o.out[i + 1]![0]), oy = mix(o.out[i]![1], o.out[i + 1]![1]), W = collarWidth(o, f);
      const row: number[] = [];
      for (let j = 0; j <= J; j++) {
        const s = j < 2 ? 0 : W * ((j - 1) / (J - 1)), aa = a + ox * s, yy = y + oy * s, r = rockRelief(d * 1.1 + o.bore * 31 + s * 0.3, yy + s * 0.7);
        // the soft lip underneath is a quarter ellipse (shell.ts lipOf): stay in front of it
        const skin = s < o.lip ? insetAt(o.wall, a + ox * o.lip, y + oy * o.lip) * Math.sqrt(1 - (1 - s / o.lip) ** 2) : insetAt(o.wall, aa, yy), e = s / W;
        // broken edge at the opening, belly, then back under the skin
        const i2 = j === 0 ? -0.03 : j === 1 ? 0.05 + 0.3 * r : skin + (0.2 + 0.72 * r) * (1 - e ** 3) - 0.14 * e ** 4;
        row.push(vert(w.a[0] + w.t[0] * aa + w.n[0] * i2, yy, w.a[1] + w.t[1] * aa + w.n[1] * i2, d, s + (j === 0 ? -0.3 : 0), r));
      }
      grid.push(row);
    }
    // the rim runs counter-clockwise seen from the cavern (right jamb, over the crown, left jamb), or the other way on mirrored walls
    for (let m = 0; m < M; m++) for (let j = 0; j < J; j++) {
      const a = grid[m]![j]!, b = grid[m + 1]![j]!, c = grid[m + 1]![j + 1]!, d = grid[m]![j + 1]!;
      idx.push(a, c, b, a, d, c);
    }
  };
  mouths.forEach(collar);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nor = g.getAttribute('normal');
  for (let i = 0; i < shade.length; i++) {
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!, r = shade[i]!, up = THREE.MathUtils.smoothstep(nor.getY(i), 0.12, 0.6);
    const damp = THREE.MathUtils.smoothstep(noise2(x * 0.3 + 9, z * 0.3 + y * 0.35), 0.35, 0.7), moss = Math.min(1, up * 0.95 + damp * 0.38) * 0.9, k = 0.5 + 0.75 * r - 0.16 * (1 - THREE.MathUtils.smoothstep(y, CAVERN.baseFloorY, CAVERN.baseFloorY + 1.2)), warm = 0.92 + 0.16 * noise2(x * 0.12, z * 0.12 + y * 0.4);
    col.push(k * warm * (1 - moss) + MOSS[0] * k * moss, k * (1 - moss) + MOSS[1] * k * moss, (k / warm) * (1 - moss) + MOSS[2] * k * moss);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // a vertex no face uses has no normal; keep it finite
  for (let i = 0; i < nor.count; i++) if (Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) < 1e-6) nor.setXYZ(i, 0, 1, 0);
  g.computeBoundingSphere();

  return g;
}

export function buildRock(kit: MetroMaterials): { mesh: THREE.Mesh; material: THREE.MeshStandardMaterial } {
  const material = kit.deep.strata.clone();
  material.name = 'metroDeepCavernRock';
  material.vertexColors = true;
  material.color.setRGB(6.6, 5.7, 4.6);
  material.envMapIntensity = 0.7;
  antiTile(material, 0.5, 0.2);
  const mesh = new THREE.Mesh(farmed('cavern/rock', rockShape), material);
  mesh.name = 'cavernRock';
  return { mesh, material };
}
