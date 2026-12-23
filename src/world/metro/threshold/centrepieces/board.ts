import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { THRESHOLD, THRESHOLD_CENTREPIECES } from '../../../../layoutMetro';
import { LINE_COLORS } from '../../../../metro/trainModel';
import { v3 } from '../../../concourse/geo';
import { Bag, BRASS, BRASS_SATIN, BRONZE, BRONZE_LIGHT, ENAMEL, LAMP, Letters, RECESS, hook, roomLit, still, swap, triangles } from './kit';
import { CELL_BLANK, CELL_COUNT, CHARS, COLUMNS, MODULES, PER_ROW, ROWS, boardRow, createFlapDrums, orderRows, rowCells, type BoardRow } from './flapModel';

/**
 * The departure board: a black-enamel case in bronze on two columns over the station name, with 174 split-flap modules in six rows, one per
 * platform, in order of arrival. Draw calls: frame, flaps (one instanced draw, turned in the vertex shader), lettering.
 */
const B = THRESHOLD_CENTREPIECES.board;
const Y0 = THRESHOLD.y;
/** Case edges above the floor, and the grid of flaps (local frame: x to the reader's right, y up from the floor, z toward the reader). */
const Y_LO = B.yBottom - Y0, Y_HI = B.yTop - Y0;
const GRID = { px: 0.262, py: 0.365, w: 0.236, h: 0.162, gap: 0.21, y0: Y_LO + 0.2, z: 0.1 } as const;
const WIN = { halfW: 4.27, y0: Y_LO + 0.15, y1: Y_LO + 0.25 + ROWS * GRID.py } as const;
const GRID_W = PER_ROW * GRID.px + (COLUMNS.length - 1) * GRID.gap;

/** Centre x of module `c` of a row, and the column spans. */
const colX: number[] = [], spans: Array<{ id: string; x0: number; x1: number }> = [];
{
  let x = -GRID_W / 2;
  for (const c of COLUMNS) { spans.push({ id: c.id, x0: x, x1: x + c.n * GRID.px }); for (let k = 0; k < c.n; k++) { colX.push(x + GRID.px / 2); x += GRID.px; } x += GRID.gap; }
}
const rowY = (r: number): number => GRID.y0 + (ROWS - r - 0.5) * GRID.py;

const lathe = (pts: ReadonlyArray<readonly [number, number]>, segs = 28): THREE.BufferGeometry => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);
const T = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);

function roundedRect(s: THREE.Shape | THREE.Path, x0: number, y0: number, x1: number, y1: number, r: number): void {
  s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false); s.lineTo(x1, y1 - r); s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, y1); s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false); s.lineTo(x0, y0 + r); s.absarc(x0 + r, y0 + r, r, Math.PI, 1.5 * Math.PI, false);
}
/** Rounded rectangular frame, or plate without a hole, `d` deep from z, bevelled. */
function plate(o: readonly [number, number, number, number, number], hole: readonly [number, number, number, number, number] | null, d: number, bevel: number): THREE.BufferGeometry {
  const s = new THREE.Shape(); roundedRect(s, ...o);
  if (hole) { const h = new THREE.Path(); roundedRect(h, ...hole); s.holes.push(h); }
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, bevel);
}

function frame(): THREE.BufferGeometry {
  const bag = new Bag(), hw = B.halfW, half = B.depth / 2, rbox = (w: number, h: number, d: number, r: number): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, 2, r);
  // case: enamel shell round the window, back plate, dark tray behind the flaps
  bag.add(plate([-hw, Y_LO, hw, Y_HI, 0.1], [-WIN.halfW, WIN.y0, WIN.halfW, WIN.y1, 0.03], B.depth, 0.016), ENAMEL, T(0, 0, -half));
  bag.add(new THREE.PlaneGeometry(2 * WIN.halfW + 0.02, WIN.y1 - WIN.y0 + 0.02), RECESS, T(0, (WIN.y0 + WIN.y1) / 2, 0.02));
  bag.add(plate([-hw + 0.12, Y_LO + 0.12, hw - 0.12, Y_HI - 0.12, 0.06], null, 0.02, 0.006), BRONZE, T(0, 0, -half - 0.016));
  for (let k = -3; k <= 3; k++) bag.add(rbox(0.05, Y_HI - Y_LO - 0.3, 0.03, 0.01), BRONZE_LIGHT, T(k * 1.36, (Y_LO + Y_HI) / 2, -half - 0.02));
  // bronze mouldings: one round the case, a finer one round the window
  bag.add(plate([-hw - 0.035, Y_LO - 0.035, hw + 0.035, Y_HI + 0.035, 0.13], [-hw + 0.035, Y_LO + 0.035, hw - 0.035, Y_HI - 0.035, 0.07], 0.05, 0.014), BRONZE_LIGHT, T(0, 0, half - 0.028));
  bag.add(plate([-WIN.halfW - 0.04, WIN.y0 - 0.04, WIN.halfW + 0.04, WIN.y1 + 0.04, 0.05], [-WIN.halfW, WIN.y0, WIN.halfW, WIN.y1, 0.02], 0.03, 0.009), BRASS_SATIN, T(0, 0, half - 0.012));
  // stepped cornice and a plain sill
  ([[hw + 0.11, 0.075, 0.27], [hw + 0.02, 0.075, 0.23], [hw - 0.12, 0.06, 0.19]] as const).reduce((y, [w, h, d], i) => { bag.add(rbox(2 * w, h, 2 * d, 0.016), i === 1 ? BRONZE : BRONZE_LIGHT, T(0, y + h / 2, 0)); return y + h; }, Y_HI + 0.03);
  bag.add(rbox(2 * hw + 0.12, 0.05, 0.07, 0.016), BRONZE_LIGHT, T(0, Y_LO - 0.045, half - 0.01)); bag.add(rbox(2 * hw + 0.12, 0.05, 0.07, 0.016), BRONZE_LIGHT, T(0, Y_LO - 0.045, 0.01 - half));
  for (let k = -9; k <= 9; k++) bag.add(rbox(0.045, 0.035, 0.34, 0.01), BRONZE, T(k * 0.512, Y_LO - 0.012, 0));
  // grille: bars between the rows, thin blades between the modules, enamel fillets between the columns
  for (let r = 0; r <= ROWS; r++) { const y = GRID.y0 + r * GRID.py; bag.add(rbox(2 * WIN.halfW, 0.026, 0.11, 0.006), ENAMEL, T(0, y, 0.082)); }
  const h = ROWS * GRID.py;
  for (const s of spans) {
    for (let x = s.x0; x < s.x1 + 1e-6; x += GRID.px) bag.add(new THREE.BoxGeometry(0.01, h, 0.09), ENAMEL, T(x, GRID.y0 + h / 2, 0.075));
  }
  const edges = [-WIN.halfW, ...spans.flatMap((s) => [s.x0, s.x1]), WIN.halfW];
  for (let k = 0; k < edges.length; k += 2) { const a = edges[k]!, b = edges[k + 1]!; bag.add(rbox(b - a, h, 0.1, 0.006), ENAMEL, T((a + b) / 2, GRID.y0 + h / 2, 0.075)); }
  // lamp trough over the window: the row of tubes that lights the flaps
  bag.add(rbox(2 * WIN.halfW + 0.1, 0.05, 0.075, 0.014), BRONZE_LIGHT, T(0, WIN.y1 + 0.075, half + 0.03));
  bag.add(new THREE.BoxGeometry(2 * WIN.halfW, 0.01, 0.034), LAMP, T(0, WIN.y1 + 0.048, half + 0.036));
  // rules either side of the title
  for (const s of [-1, 1]) for (const [y, t] of [[-0.032, 0.024], [0.022, 0.012]] as const) bag.add(rbox(2.35, t, 0.02, 0.003), BRASS, T(s * 2.95, Y_HI - 0.2 + y, half + 0.006));
  // columns: fluted shafts on turned bases, clamped to the case
  const flutes = 12, shaft = new THREE.Shape(Array.from({ length: flutes * 6 }, (_, i) => {
    const a = (i / (flutes * 6)) * Math.PI * 2, d = -0.013 * Math.abs(Math.sin((a * flutes) / 2)) ** 0.8;
    return new THREE.Vector2((0.096 + d) * Math.cos(a), (0.096 + d) * Math.sin(a));
  }));
  const top = Y_HI + 0.02, sh = new THREE.ExtrudeGeometry(shaft, { depth: top - 0.42, bevelEnabled: false }); sh.rotateX(-Math.PI / 2);
  const base = lathe([[B.footR, 0], [B.footR, 0.05], [B.footR - 0.012, 0.062], [0.165, 0.07], [0.16, 0.12], [0.172, 0.135], [0.178, 0.16], [0.172, 0.185], [0.15, 0.2], [0.118, 0.215], [0.108, 0.26], [0.112, 0.285], [0.125, 0.3], [0.125, 0.325], [0.115, 0.34], [0.107, 0.36], [0.104, 0.42], [0.08, 0.42]], 40);
  const cap = lathe([[0.08, 0], [0.106, 0], [0.11, 0.02], [0.106, 0.04], [0.094, 0.05], [0.1, 0.1], [0.122, 0.135], [0.13, 0.15], [0.13, 0.185], [0.115, 0.2], [0.05, 0.215], [0.04, 0.24], [0.062, 0.285], [0.066, 0.32], [0.05, 0.365], [0.02, 0.395], [0, 0.4]], 32);
  for (const s of [-1, 1]) {
    const x = s * B.columnX;
    bag.add(sh, BRONZE, T(x, 0.42, 0)); bag.add(base, BRONZE_LIGHT, T(x, 0, 0)); bag.add(cap, BRONZE_LIGHT, T(x, top, 0));
    for (const y of [Y_LO + 0.4, Y_HI - 0.4]) {
      bag.add(lathe([[0.09, -0.06], [0.108, -0.055], [0.112, -0.045], [0.112, 0.045], [0.108, 0.055], [0.09, 0.06]], 32), BRASS_SATIN, T(x, y, 0));
      bag.add(rbox(0.16, 0.075, 0.09, 0.014), BRONZE_LIGHT, T(x - s * 0.17, y, 0));
    }
  }
  return bag.build();
}

const CELL = { w: 128, h: 176, cols: 8 } as const;
const srgb = (v: number): number => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
/** One canvas with every flap face: cream capitals on black, then the blank and the three line colours. */
function flapAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), rows = Math.ceil(CELL_COUNT / CELL.cols);
  c.width = CELL.cols * CELL.w; c.height = rows * CELL.h;
  const g = c.getContext('2d')!;
  for (let i = 0; i < CELL_COUNT; i++) {
    const x = (i % CELL.cols) * CELL.w, y = Math.floor(i / CELL.cols) * CELL.h, line = i - CELL_BLANK - 1;
    g.fillStyle = '#12100e';
    if (line >= 0) { const k = LINE_COLORS[(['meridian', 'vesper', 'halcyon'] as const)[line]!]; g.fillStyle = `rgb(${srgb(k[0] * 0.7)},${srgb(k[1] * 0.7)},${srgb(k[2] * 0.7)})`; }
    g.fillRect(x, y, CELL.w, CELL.h);
    if (i >= CHARS.length) continue;
    g.save();
    g.translate(x + CELL.w / 2, y + CELL.h / 2);
    g.fillStyle = '#efe5c9'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = '600 166px "Helvetica Neue", Helvetica, "Inter", Arial, sans-serif';
    const ch = CHARS[i]!, w = g.measureText(ch).width; // condensed to the flap, as the painted letters were
    g.scale(Math.min(0.8, (CELL.w - 26) / Math.max(1, w)), 1);
    g.fillText(ch, 0, 59);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** One module: two fixed half flaps, the falling leaf (front and back), and the edges of the flaps stacked behind it. */
function moduleGeometry(): THREE.InstancedBufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = [], uv: number[] = [];
  const w = GRID.w / 2, h = GRID.h, e = 0.0025;
  const quad = (y0: number, y1: number, z: number, nz: 1 | -1, id: number, v0: number, v1: number, inset = 0): void => {
    const c = [[-w + inset, y0, 0, v0], [w - inset, y0, 1, v0], [w - inset, y1, 1, v1], [-w + inset, y1, 0, v1]] as const;
    for (const k of nz > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { const q = c[k]!; pos.push(q[0], q[1], z); nor.push(0, 0, nz); part.push(id); uv.push(q[2], q[3]); }
  };
  const vAt = (y: number): number => 0.5 + (0.5 * y) / h;
  quad(e, h, 0, 1, 0, vAt(e), 1);             // top: the flap that will show
  quad(-h, -e, 0, 1, 1, 0, vAt(-e));          // foot: the flap that shows now
  quad(e, h, 0.0005, 1, 2, vAt(e), 1);        // leaf, front: the present top half
  quad(e, h, -0.0005, -1, 3, vAt(-e), 0);      // leaf, back: the foot of the next flap, upside down until it lands
  for (let k = 1; k <= 3; k++) { quad(-h - 0.004 * k, -h, -0.004 * k, 1, 4, 0, 0, 0.002 * k); quad(h, h + 0.0035 * k, -0.004 * k, 1, 4, 0, 0, 0.002 * k); }
  for (const s of [-1, 1]) { const x = s * (w - 0.006); for (const q of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) { pos.push(x + q[0] * 0.005, q[1] * 0.009, 0.0062); nor.push(0, 0, 1); part.push(5); uv.push(0, 0); } }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(uv, 2));
  g.instanceCount = MODULES;
  const at = new Float32Array(MODULES * 2);
  for (let i = 0; i < MODULES; i++) { at[i * 2] = colX[i % PER_ROW]!; at[i * 2 + 1] = rowY(Math.floor(i / PER_ROW)); }
  g.setAttribute('iAt', new THREE.InstancedBufferAttribute(at, 2));
  return g;
}

function flapMaterial(atlas: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'boardFlaps', color: 0xffffff, metalness: 0, roughness: 0.46, envMapIntensity: 0.7 });
  const rows = Math.ceil(CELL_COUNT / CELL.cols);
  hook(m, 'splitFlap', (s) => {
    s.uniforms.uFlaps = { value: atlas };
    s.vertexShader = swap(s.vertexShader, 'void main() {', `attribute float aPart;
attribute vec2 aCell;
attribute vec2 iAt;
attribute vec3 iFlap; // flap that shows, flap it brings, travel of the leaf
varying vec2 vFlapUv;
varying vec4 vFlap; // part, travel, height in the case, height on the flap
void main() {
  float fT = 3.14159265 * pow(clamp(iFlap.z, 0.0, 1.0), 1.7); // it falls: slow off the top, fast onto the stop
  float fC = cos(fT), fS = sin(fT);
  bool leaf = aPart > 1.5 && aPart < 3.5;
  float cell = (aPart < 0.5 || (aPart > 2.5 && aPart < 3.5)) ? iFlap.y : iFlap.x;
  vec2 cr = vec2(mod(cell + 0.5, ${CELL.cols}.0) - 0.5, floor((cell + 0.5) / ${CELL.cols}.0));
  vFlapUv = vec2((floor(cr.x + 0.5) + mix(0.012, 0.988, aCell.x)) / ${CELL.cols}.0, 1.0 - (cr.y + 1.0 - mix(0.01, 0.99, aCell.y)) / ${rows}.0);
  vFlap = vec4(aPart, iFlap.z, iAt.y, position.y);`);
    s.vertexShader = swap(s.vertexShader, '#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  if (leaf) objectNormal = vec3(objectNormal.x, objectNormal.y * fC - objectNormal.z * fS, objectNormal.y * fS + objectNormal.z * fC);');
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
  if (leaf) transformed = vec3(transformed.x, transformed.y * fC - transformed.z * fS, transformed.y * fS + transformed.z * fC + 0.003); // the axle stands proud, so the landed leaf lies on the foot
  transformed.xy += iAt;`);
    s.fragmentShader = swap(s.fragmentShader, 'void main() {', 'uniform sampler2D uFlaps;\nvarying vec2 vFlapUv;\nvarying vec4 vFlap;\nvoid main() {');
    s.fragmentShader = swap(s.fragmentShader, '#include <map_fragment>', `diffuseColor.rgb = texture2D(uFlaps, vFlapUv).rgb;
  float fk = 1.0;
  if (vFlap.x < 0.5) fk = 0.35 + 0.65 * smoothstep(0.05, 0.75, vFlap.y);              // the new top half comes out from behind the leaf
  else if (vFlap.x < 1.5) fk = 1.0 - 0.5 * smoothstep(0.45, 0.95, vFlap.y) * step(vFlap.y, 0.995); // the leaf's shadow runs down the foot
  if (vFlap.x < 3.5) fk *= 0.8 + 0.2 * smoothstep(0.0, 0.012, abs(vFlap.w));             // the fold at the axle
  if (vFlap.x > 3.5) diffuseColor.rgb = vFlap.x > 4.5 ? vec3(0.11, 0.08, 0.045) : vec3(0.05, 0.046, 0.04);
  diffuseColor.rgb *= fk;`);
    // the lamp trough over the window washes the rows from above
    s.fragmentShader = swap(s.fragmentShader, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { float drop = ${(WIN.y1 + 0.05).toFixed(3)} - vFlap.z; totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.58) * (0.16 + 0.62 / (1.0 + 1.1 * drop * drop)); }`);
  });
  return roomLit(m, 'boardFlaps');
}

function lettering(): THREE.Mesh {
  const L = new Letters(1024), right = v3(1, 0, 0), up = v3(0, 1, 0), z = B.depth / 2 + 0.002;
  L.word('DEPARTURES', { at: v3(0, Y_HI - 0.2, z), right, up, capH: 0.2, px: 76, track: 0.34 });
  const heads: Record<string, string> = { line: 'LINE', dest: 'DESTINATION', platform: 'PLATFORM', min: 'MIN' };
  for (const s of spans) {
    const t = heads[s.id];
    if (!t) continue;
    const short = s.id === 'platform' || s.id === 'min';
    L.word(t, { at: v3(short ? (s.x0 + s.x1) / 2 : s.x0, WIN.y1 + 0.235, z), right, up, capH: 0.085, px: 50, track: 0.2, align: short ? 'centre' : 'left' });
  }
  return L.mesh('boardLettering', { color: 0xe2b566, metalness: 0.35, roughness: 0.4 });
}

export interface DepartureBoard {
  group: THREE.Group;
  /** `etas`: seconds to the next arrival per track, in TRACKS order (0 = a train stands in). */
  update(dt: number, etas: () => ReadonlyArray<number | null>): void;
  /** Shows the present times at once (scene staging). */
  snap(etas: ReadonlyArray<number | null>): void;
  snapshot(): { rows: BoardRow[]; text: string[]; moving: number };
  stats: { calls: number; triangles: number };
}

export function buildBoard(material: THREE.Material): DepartureBoard {
  const group = new THREE.Group();
  group.name = 'thresholdBoard';
  group.position.set(0, Y0, B.z);
  group.rotation.y = Math.PI; // it faces south
  const drums = createFlapDrums(), geo = moduleGeometry(), flaps = new THREE.InstancedBufferAttribute(drums.state, 3);
  flaps.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iFlap', flaps);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (WIN.y0 + WIN.y1) / 2, 0), Math.hypot(WIN.halfW, (WIN.y1 - WIN.y0) / 2) + 0.2);
  const frameMesh = still(new THREE.Mesh(frame(), material), 'boardFrame'), flapMesh = still(new THREE.Mesh(geo, flapMaterial(flapAtlas())), 'boardFlaps');
  flapMesh.position.z = GRID.z;
  group.add(frameMesh, flapMesh, lettering());

  let order: number[] = [], rows: BoardRow[] = [], wait = 0;
  const show = (etas: ReadonlyArray<number | null>): void => {
    order = orderRows(order, etas);
    rows = order.map((t) => boardRow(t, etas[t] ?? null));
    drums.setTargets(rows.flatMap(rowCells));
  };
  return {
    group,
    update(dt, etas) {
      wait -= dt;
      if (wait <= 0) { const first = order.length === 0; wait = 0.5; show(etas()); if (first) { drums.snap(); flaps.needsUpdate = true; } }
      if (drums.step(dt)) flaps.needsUpdate = true;
    },
    snap(etas) { order = []; show(etas); drums.snap(); flaps.needsUpdate = true; },
    snapshot() {
      const cells = drums.shown();
      return { rows, moving: drums.moving(), text: Array.from({ length: ROWS }, (_, r) => cells.slice(r * PER_ROW + 1, (r + 1) * PER_ROW).map((c) => CHARS[c] ?? '#').join('')) };
    },
    stats: { calls: 3, triangles: triangles(frameMesh.geometry) + (MODULES * geo.getAttribute('position').count) / 3 },
  };
}
