import * as THREE from 'three';
import { BAKE_FRAG, BAKE_VERT, boxesGlsl } from './shaders';
import { STAIR_FOOT_S, SOLIDS, type Face, type Solid } from './plan';
import { BATHS } from '../../../layoutMetro';

/**
 * Lightmap of the Baths: every visible box face gets a chart in one atlas, and a fragment shader ray-traces the light into it (area light
 * from slots, pools and the glass wall with real shadows, plus bounced light), a few samples per texel each frame until it is clean.
 */
const FACES: readonly Face[] = ['s-', 's+', 'y-', 'y+', 't-', 't+'];
const DENSITY = 11; // texels per metre
const WIDTH = 1024;
const PAD = 2;
/** Averaging stages: each one bounces the finished light of the stage before. */
const STAGES = [14, 26, 100] as const;
/** One pass over the atlas is split into this many draws of about equal area. */
const SLICES = 3;

/** Extra boxes that only block rays: the mass under the inner stair (no charts). */
const BLOCKERS: ReadonlyArray<Solid['b']> = Array.from({ length: 5 }, (_, i) => {
  const s1 = BATHS.entry.s[0], w = (s1 - STAIR_FOOT_S) / 5, rise = BATHS.entry.deckY - BATHS.room.floorY;
  return [STAIR_FOOT_S + i * w, STAIR_FOOT_S + (i + 1) * w, BATHS.room.floorY - 0.3, BATHS.room.floorY + (rise * i) / 5 + 0.05, BATHS.passage.tTurn[0], BATHS.passage.tTurn[1]];
});

interface Chart { x: number; y: number; w: number; h: number; o: THREE.Vector3; du: THREE.Vector3; dv: THREE.Vector3; n: THREE.Vector3; id: number; face: number; lu: number; lv: number }

export class BathsLightmap {
  readonly boxMin: THREE.Vector3[] = [];
  readonly boxMax: THREE.Vector3[] = [];
  readonly chartTex: THREE.DataTexture;
  /** Uniform value holder: always the best finished light so far. */
  readonly lm: { value: THREE.Texture };
  private readonly charts = new Map<string, Chart>();
  private readonly height: number;
  private targets: THREE.WebGLRenderTarget[] = [];
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mat: THREE.ShaderMaterial;
  private stage = 0;
  private sample = 0;
  private cur = 0;
  private slice = 0;
  private readonly ranges: Array<readonly [start: number, count: number]> = [];
  private readonly geo: THREE.BufferGeometry;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const boxes = [...SOLIDS.map((s) => s.b), ...BLOCKERS];
    for (const b of boxes) { this.boxMin.push(new THREE.Vector3(b[0], b[2], b[4])); this.boxMax.push(new THREE.Vector3(b[1], b[3], b[5])); }
    const list: Chart[] = [];
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    SOLIDS.forEach((s, id) => {
      const [s0, s1, y0, y1, t0, t1] = s.b;
      for (const f of s.faces) {
        const face = FACES.indexOf(f), hi = face % 2 === 1;
        const c: Omit<Chart, 'x' | 'y' | 'w' | 'h'> = face < 2
          ? { o: v(hi ? s1 : s0, y0, t0), du: v(0, 0, 1), dv: v(0, 1, 0), n: v(hi ? 1 : -1, 0, 0), id, face, lu: t1 - t0, lv: y1 - y0 }
          : face < 4
            ? { o: v(s0, hi ? y1 : y0, t0), du: v(1, 0, 0), dv: v(0, 0, 1), n: v(0, hi ? 1 : -1, 0), id, face, lu: s1 - s0, lv: t1 - t0 }
            : { o: v(s0, y0, hi ? t1 : t0), du: v(1, 0, 0), dv: v(0, 1, 0), n: v(0, 0, hi ? 1 : -1), id, face, lu: s1 - s0, lv: y1 - y0 };
        list.push({ ...c, x: 0, y: 0, w: 0, h: 0 });
        this.charts.set(`${s.id}:${f}`, list[list.length - 1]!);
      }
    });
    { // the inner stair as one slope
      const a = v(STAIR_FOOT_S, BATHS.room.floorY + 0.1, BATHS.passage.tTurn[0]), b = v(BATHS.entry.s[0], BATHS.entry.deckY + 0.1, BATHS.passage.tTurn[0]);
      const d = b.clone().sub(a), len = d.length(); d.normalize();
      list.push({ o: a, du: d, dv: v(0, 0, 1), n: v(-d.y, d.x, 0), id: -1, face: 3, lu: len, lv: BATHS.passage.tTurn[1] - BATHS.passage.tTurn[0], x: 0, y: 0, w: 0, h: 0 });
      this.charts.set('stair', list[list.length - 1]!);
    }
    // shelf packing, tallest first
    for (const c of list) { c.w = Math.max(2, Math.ceil(c.lu * DENSITY)); c.h = Math.max(2, Math.ceil(c.lv * DENSITY)); }
    let x = 0, y = 0, shelf = 0;
    for (const c of [...list].sort((a, b) => b.h - a.h)) {
      if (x + c.w + 2 * PAD > WIDTH) { x = 0; y += shelf; shelf = 0; }
      c.x = x + PAD; c.y = y + PAD; x += c.w + 2 * PAD; shelf = Math.max(shelf, c.h + 2 * PAD);
    }
    this.height = Math.ceil((y + shelf) / 4) * 4;

    const data = new Float32Array(6 * boxes.length * 4);
    for (const c of list) if (c.id >= 0) data.set([c.x / WIDTH, c.y / this.height, c.w / c.lu / WIDTH, c.h / c.lv / this.height], (c.id * 6 + c.face) * 4);
    this.chartTex = new THREE.DataTexture(data, 6, boxes.length, THREE.RGBAFormat, THREE.FloatType);
    this.chartTex.needsUpdate = true;

    const pos: number[] = [], aP: number[] = [], aN: number[] = [], lo: number[] = [], hi: number[] = [];
    for (const c of list) {
      const at = (u: number, w: number): THREE.Vector3 => c.o.clone().addScaledVector(c.du, u).addScaledVector(c.dv, w);
      const m = 0.02, e = [at(m, m), at(c.lu - m, c.lv - m)];
      const L = e[0]!.clone().min(e[1]!), H = e[0]!.clone().max(e[1]!);
      const corner = (i: number, j: number): void => {
        const px = c.x + (i ? c.w + 1 : -1), py = c.y + (j ? c.h + 1 : -1);
        pos.push((px / WIDTH) * 2 - 1, (py / this.height) * 2 - 1, 0);
        const q = at(((px - c.x) / c.w) * c.lu, ((py - c.y) / c.h) * c.lv);
        aP.push(q.x, q.y, q.z); aN.push(c.n.x, c.n.y, c.n.z); lo.push(L.x, L.y, L.z); hi.push(H.x, H.y, H.z);
      };
      for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) corner(i, j);
    }
    const total = list.reduce((a, c) => a + c.w * c.h, 0);
    for (let i = 0, from = 0, area = 0; i < list.length; i++) {
      area += list[i]!.w * list[i]!.h;
      if (i === list.length - 1 || area >= (total * (this.ranges.length + 1)) / SLICES) { this.ranges.push([from * 6, (i + 1 - from) * 6]); from = i + 1; }
    }
    const g = this.geo = new THREE.BufferGeometry();
    for (const [name, arr] of [['position', pos], ['aP', aP], ['aN', aN], ['aLo', lo], ['aHi', hi]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(arr, 3));
    this.mat = new THREE.ShaderMaterial({
      name: 'bathsBake', vertexShader: BAKE_VERT, fragmentShader: boxesGlsl(boxes.length) + BAKE_FRAG, side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      uniforms: { uBoxMin: { value: this.boxMin }, uBoxMax: { value: this.boxMax }, uChart: { value: this.chartTex }, uPrev: { value: null }, uSource: { value: null }, uSample: { value: 0 } },
    });
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.lm = { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) };
    this.lm.value.needsUpdate = true;
  }

  get boxCount(): number { return this.boxMin.length; }
  get done(): boolean { return this.stage >= STAGES.length; }
  get progress(): number { let n = this.sample; for (let i = 0; i < this.stage; i++) n += STAGES[i]!; return n / STAGES.reduce((a, b) => a + b, 0); }
  get size(): readonly [number, number] { return [WIDTH, this.height]; }

  /** Lightmap uv of a point on a chart. */
  uv(key: string, p: THREE.Vector3): [number, number] {
    const c = this.charts.get(key);
    if (!c) throw new Error(`BathsLightmap: no chart ${key}`);
    const d = p.clone().sub(c.o);
    const u = THREE.MathUtils.clamp(d.dot(c.du) / c.lu, 0, 1), w = THREE.MathUtils.clamp(d.dot(c.dv) / c.lv, 0, 1);
    return [(c.x + u * c.w) / WIDTH, (c.y + w * c.h) / this.height];
  }

  private with(fn: () => void): void {
    const r = this.renderer, rt = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), auto = r.autoClear;
    const col = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.autoClear = false;
    try { fn(); } finally { r.setRenderTarget(rt, face, mip); r.autoClear = auto; r.setClearColor(col, alpha); }
  }

  private target(w: number, h: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  }

  /** Creates the (black) atlases; `step` fills them. */
  allocate(): void {
    const r = this.renderer;
    this.targets = [0, 1, 2].map(() => this.target(WIDTH, this.height));
    this.with(() => { for (const t of this.targets) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(true, false, false); } });
    this.lm.value.dispose();
    this.lm.value = this.targets[2]!.texture;
  }

  /** Compiles and draws the baker once into a throw-away pixel (start-up warm-up). */
  warm(): void {
    if (this.warmed) return;
    this.warmed = true;
    const t = this.target(1, 1), src = this.target(1, 1);
    this.mat.uniforms.uPrev!.value = this.mat.uniforms.uSource!.value = src.texture;
    this.with(() => { this.renderer.setRenderTarget(t); this.renderer.render(this.scene, this.cam); });
    t.dispose(); src.dispose();
  }
  private warmed = false;

  /** Traces `slices` more thirds of a sample per texel. */
  step(slices: number): void {
    if (this.done) return;
    this.with(() => {
      for (let i = 0; i < slices && !this.done; i++) {
        const src = this.targets[2]!, prev = this.targets[this.cur]!, next = this.targets[1 - this.cur]!;
        const u = this.mat.uniforms;
        u.uPrev!.value = prev.texture; u.uSource!.value = src.texture; u.uSample!.value = this.sample;
        this.geo.setDrawRange(...(this.ranges[this.slice]! as [number, number]));
        this.renderer.setRenderTarget(next);
        this.renderer.render(this.scene, this.cam);
        if (++this.slice < this.ranges.length) continue;
        this.slice = 0;
        this.cur = 1 - this.cur;
        this.sample++;
        if (this.sample >= STAGES[this.stage]!) { // the finished average becomes the light that bounces next
          this.targets[2] = this.targets[this.cur]!; this.targets[this.cur] = src;
          this.stage++; this.sample = 0;
        }
      }
    });
    this.lm.value = !this.done && (this.stage === 0 || this.sample > 40) ? this.targets[this.cur]!.texture : this.targets[2]!.texture;
    if (this.done) { this.targets[0]!.dispose(); this.targets[1]!.dispose(); this.geo.dispose(); }
  }
}
