/**
 * Lightmap unwrapping for the code-built interiors (pure TypeScript, no DOM, no three.js).
 *
 * Every `lightmap` mesh is a non-indexed soup of planar polygons. Triangles are grouped into charts: grown over shared
 * edges while the surface stays nearly flat (so a tumblehome wall is one chart), then coplanar neighbours that only meet
 * at T-junctions are merged (a whole wall face, or a row of panel fronts, becomes one chart). Each chart is projected on
 * its mean plane and packed into one atlas per section with a skyline packer.
 *
 * Texel-centre mapping: a chart's extreme vertices land exactly on the CENTRES of its first and last texels, so bilinear
 * filtering never reads outside the chart's own texel rectangle. That needs no padding and no bleed margins (the atlas
 * has no mip levels).
 */
export interface UvMesh {
  /** Non-indexed triangle positions / normals (3 floats per vertex). */
  pos: ArrayLike<number>;
  nor: ArrayLike<number>;
  /** Metres per texel; optionally by a chart's bounding box (min xyz, max xyz). */
  texel: number;
  texelAt?(box: readonly [number, number, number, number, number, number]): number;
}

export interface Chart {
  mesh: number;
  /** Triangle indices within the mesh. */
  tris: number[];
  /** Mean unit normal and the in-plane axes. */
  n: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  /** Projected bounds (metres). */
  u0: number;
  v0: number;
  du: number;
  dv: number;
  /** Texel rectangle (w x h texels at x, y). */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface UvResult {
  charts: Chart[];
  width: number;
  height: number;
  /** Per mesh: 2 floats per vertex, in texels (0 = the centre of texel 0). */
  uv: Float32Array[];
}

const COS_EDGE = Math.cos((14 * Math.PI) / 180);
const COS_SPREAD = Math.cos((34 * Math.PI) / 180);

function chartsOf(m: UvMesh, mesh: number): Chart[] {
  const { pos } = m;
  const n = pos.length / 9;
  const fn = new Float64Array(n * 3);
  const area = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    const ux = pos[o + 3]! - pos[o]!, uy = pos[o + 4]! - pos[o + 1]!, uz = pos[o + 5]! - pos[o + 2]!;
    const vx = pos[o + 6]! - pos[o]!, vy = pos[o + 7]! - pos[o + 1]!, vz = pos[o + 8]! - pos[o + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z) || 1;
    fn[i * 3] = x / l;
    fn[i * 3 + 1] = y / l;
    fn[i * 3 + 2] = z / l;
    area[i] = l / 2;
  }
  const dot = (a: number, b: number): number => fn[a * 3]! * fn[b * 3]! + fn[a * 3 + 1]! * fn[b * 3 + 1]! + fn[a * 3 + 2]! * fn[b * 3 + 2]!;
  // ---- welded edges
  const vid = new Map<string, number>();
  const idOf = (o: number): number => {
    const k = `${Math.round(pos[o]! * 5000)},${Math.round(pos[o + 1]! * 5000)},${Math.round(pos[o + 2]! * 5000)}`;
    let v = vid.get(k);
    if (v === undefined) vid.set(k, (v = vid.size));
    return v;
  };
  const edges = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const a = idOf(i * 9), b = idOf(i * 9 + 3), c = idOf(i * 9 + 6);
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const k = p < q ? `${p}_${q}` : `${q}_${p}`;
      const l = edges.get(k);
      if (l) l.push(i);
      else edges.set(k, [i]);
    }
  }
  const nbr: number[][] = Array.from({ length: n }, () => []);
  for (const l of edges.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
    nbr[l[a]!]!.push(l[b]!);
    nbr[l[b]!]!.push(l[a]!);
  }
  // ---- grow nearly-flat regions from the largest triangles
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => area[b]! - area[a]! || a - b);
  const group = new Int32Array(n).fill(-1);
  const groups: number[][] = [];
  for (const seed of order) {
    if (group[seed]! >= 0) continue;
    const g = groups.length;
    const list = [seed];
    group[seed] = g;
    for (let k = 0; k < list.length; k++) {
      for (const j of nbr[list[k]!]!) {
        if (group[j]! >= 0 || dot(list[k]!, j) < COS_EDGE || dot(seed, j) < COS_SPREAD) continue;
        group[j] = g;
        list.push(j);
      }
    }
    groups.push(list);
  }
  // ---- merge flat groups on one plane whose outlines nearly touch (T-junctions, panel rows)
  const flat = groups.map((l) => l.every((j) => dot(l[0]!, j) > 0.99999));
  const parent = groups.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const CELL = 0.12;
  const cells = new Map<string, number>();
  groups.forEach((l, g) => {
    if (!flat[g]) return;
    const t = l[0]! * 3;
    const nx = fn[t]!, ny = fn[t + 1]!, nz = fn[t + 2]!;
    const d = nx * pos[l[0]! * 9]! + ny * pos[l[0]! * 9 + 1]! + nz * pos[l[0]! * 9 + 2]!;
    const key = `${Math.round(nx * 500)},${Math.round(ny * 500)},${Math.round(nz * 500)},${Math.round(d * 500)}`;
    for (const i of l) {
      // conservative: the triangle's own sample points at the cell pitch
      const o = i * 9;
      const e = Math.max(
        Math.hypot(pos[o + 3]! - pos[o]!, pos[o + 4]! - pos[o + 1]!, pos[o + 5]! - pos[o + 2]!),
        Math.hypot(pos[o + 6]! - pos[o]!, pos[o + 7]! - pos[o + 1]!, pos[o + 8]! - pos[o + 2]!),
        Math.hypot(pos[o + 6]! - pos[o + 3]!, pos[o + 7]! - pos[o + 4]!, pos[o + 8]! - pos[o + 5]!),
      );
      const s = Math.min(300, Math.max(1, Math.ceil(e / (CELL * 0.7))));
      for (let a = 0; a <= s; a++) for (let b = 0; a + b <= s; b++) {
        const p = a / s, q = b / s, r = 1 - p - q;
        const x = pos[o]! * r + pos[o + 3]! * p + pos[o + 6]! * q;
        const y = pos[o + 1]! * r + pos[o + 4]! * p + pos[o + 7]! * q;
        const z = pos[o + 2]! * r + pos[o + 5]! * p + pos[o + 8]! * q;
        const k = `${key}|${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
        const h = cells.get(k);
        if (h === undefined) cells.set(k, g);
        else parent[find(h)] = find(g);
      }
    }
  });
  const merged = new Map<number, number[]>();
  groups.forEach((l, g) => {
    const r = flat[g] ? find(g) : g;
    const m2 = merged.get(r);
    if (m2) m2.push(...l);
    else merged.set(r, [...l]);
  });
  // ---- project
  const out: Chart[] = [];
  for (const tris of merged.values()) {
    let nx = 0, ny = 0, nz = 0;
    for (const i of tris) {
      nx += fn[i * 3]! * area[i]!;
      ny += fn[i * 3 + 1]! * area[i]!;
      nz += fn[i * 3 + 2]! * area[i]!;
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    // u along the train where possible (charts are long that way), v completes the frame
    let ax = 0, az = 1;
    if (Math.abs(nz) > 0.9) {
      ax = 1;
      az = 0;
    }
    const k = ax * nx + az * nz;
    let ux = ax - nx * k, uy = -ny * k, uz = az - nz * k;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    const bb: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const i of tris) for (let c = 0; c < 3; c++) {
      const o = i * 9 + c * 3;
      for (let a = 0; a < 3; a++) {
        bb[a] = Math.min(bb[a]!, pos[o + a]!);
        bb[a + 3] = Math.max(bb[a + 3]!, pos[o + a]!);
      }
      const pu = pos[o]! * ux + pos[o + 1]! * uy + pos[o + 2]! * uz;
      const pv = pos[o]! * vx + pos[o + 1]! * vy + pos[o + 2]! * vz;
      u0 = Math.min(u0, pu);
      u1 = Math.max(u1, pu);
      v0 = Math.min(v0, pv);
      v1 = Math.max(v1, pv);
    }
    const c: Chart = { mesh, tris, n: [nx, ny, nz], u: [ux, uy, uz], v: [vx, vy, vz], u0, v0, du: u1 - u0, dv: v1 - v0, x: 0, y: 0, w: 0, h: 0 };
    if (c.dv > c.du) {
      // long side along the atlas width
      [c.u, c.v] = [c.v, c.u];
      [c.u0, c.v0] = [c.v0, c.u0];
      [c.du, c.dv] = [c.dv, c.du];
    }
    const texel = m.texelAt ? m.texelAt(bb) : m.texel;
    const texels = (len: number): number => Math.max(2, Math.round(len / texel) + 1);
    c.w = texels(c.du);
    c.h = c.dv < texel * 0.35 ? 1 : texels(c.dv);
    out.push(c);
  }
  return out;
}

/** Skyline bottom-left packing into a fixed width; returns the used height. */
function pack(charts: Chart[], width: number): number {
  const sky: [number, number, number][] = [[0, 0, width]]; // x, y, w
  let height = 0;
  for (const c of [...charts].sort((a, b) => b.h - a.h || b.w - a.w)) {
    let best = Infinity;
    let bi = -1;
    for (let i = 0; i < sky.length; i++) {
      const x = sky[i]![0];
      if (x + c.w > width) break;
      let y = 0;
      let left = c.w;
      for (let j = i; left > 0 && j < sky.length; j++) {
        y = Math.max(y, sky[j]![1]);
        left -= sky[j]![2];
      }
      if (y < best) {
        best = y;
        bi = i;
      }
    }
    if (bi < 0) throw new Error(`lightmapUv: chart ${c.w} x ${c.h} does not fit width ${width}`);
    c.x = sky[bi]![0];
    c.y = best;
    height = Math.max(height, best + c.h);
    // replace the covered skyline
    const x1 = c.x + c.w;
    const rest: [number, number, number][] = [];
    for (const s of sky) {
      if (s[0] + s[2] <= c.x || s[0] >= x1) rest.push(s);
      else {
        if (s[0] < c.x) rest.push([s[0], s[1], c.x - s[0]]);
        if (s[0] + s[2] > x1) rest.push([x1, s[1], s[0] + s[2] - x1]);
      }
    }
    rest.push([c.x, best + c.h, c.w]);
    rest.sort((a, b) => a[0] - b[0]);
    sky.length = 0;
    for (const s of rest) {
      const last = sky[sky.length - 1];
      if (last && last[1] === s[1]) last[2] += s[2];
      else sky.push(s);
    }
  }
  return height;
}

export function unwrap(meshes: readonly UvMesh[], width: number): UvResult {
  const charts = meshes.flatMap((m, i) => chartsOf(m, i));
  for (const c of charts) if (c.w > width) c.w = width;
  const height = Math.ceil(pack(charts, width) / 4) * 4;
  const uv = meshes.map((m) => new Float32Array((m.pos.length / 3) * 2));
  for (const c of charts) {
    const p = meshes[c.mesh]!.pos;
    const out = uv[c.mesh]!;
    const su = c.du > 1e-9 ? (c.w - 1) / c.du : 0;
    const sv = c.dv > 1e-9 ? (c.h - 1) / c.dv : 0;
    for (const t of c.tris) for (let k = 0; k < 3; k++) {
      const i = t * 3 + k;
      const x = p[i * 3]!, y = p[i * 3 + 1]!, z = p[i * 3 + 2]!;
      out[i * 2] = c.x + (x * c.u[0] + y * c.u[1] + z * c.u[2] - c.u0) * su;
      out[i * 2 + 1] = c.y + (x * c.v[0] + y * c.v[1] + z * c.v[2] - c.v0) * sv;
    }
  }
  return { charts, width, height, uv };
}
