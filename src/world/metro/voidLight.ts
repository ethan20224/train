import * as THREE from 'three';

/**
 * Analytic light for the void (no real lights are allowed in `metroVoid`). The void's emissive light rings and cove
 * strips are line sources; this injects their illumination into the void materials as an emissive term evaluated per
 * fragment from the world position and normal: a wrapped-Lambert fall-off from the closest point of each ring / strip,
 * so ledges, overhangs and joints in the rock are picked out by the rings that pass them, and the deck soffits glow
 * next to their cove strips. Cost is a short fixed loop; nothing is baked and nothing moves.
 */

/** Circular ring about the void axis: centre (cx, cz) is shared; `y`, source radius `r`, HDR colour (intensity included). */
export interface RingSource { y: number; r: number; color: THREE.Color }
/** Straight strip A to B emitting toward `dir` (unit). */
export interface StripSource { a: THREE.Vector3; b: THREE.Vector3; dir: THREE.Vector3; color: THREE.Color }

/** Angular hole in a band (the wall is absent there): azimuth `center` (rad, atan2(z, x) about the band axis) +- `halfWidth`. */
export interface BandGap { center: number; halfWidth: number }
/**
 * Cylindrical emissive band lining the inside of a drum (the Threshold rib-gap panels): axis (cx, cz), `radius`, vertical extent
 * [yMin, yMax], linear `color` (hue) times `intensity` (HDR radiance), up to 2 angular `gaps`. Lit like a big area light: closed-form
 * in height, 4-tap Gauss-Legendre in azimuth; no per-panel loop.
 */
export interface VoidBandSource {
  cx: number; cz: number; radius: number; yMin: number; yMax: number;
  color: THREE.Color; intensity: number; gaps?: readonly BandGap[];
  /** Top of the solid deck the band stands on: its light fades out over BAND_DECK_FADE m below it (the deck blocks the wall). */
  deckY?: number;
}

export interface VoidLightSources {
  cx: number; cz: number;
  /** Wall rings, y strictly descending at a constant `pitch` from `y0` (each fragment evaluates only the pair around it). */
  rings: readonly RingSource[]; y0: number; pitch: number;
  /** Isolated rings (the Threshold rim cove): always evaluated. */
  extraRings?: readonly RingSource[];
  /** Strips are skipped cheaply when more than 6 m above or below the fragment. */
  strips: readonly StripSource[];
  wrap?: number; gain?: number; softness?: number;
  /** Wide, soft bounce of every ring and strip (the rock is never pure black between rings). */
  bounce?: number;
  /** The eclipse: a bright point-like source at the sky hole, lighting the void from below. */
  sky?: { pos: THREE.Vector3; color: THREE.Color; falloff: number };
  /** Cylindrical emissive bands (at most 3 are meaningful for cost; each costs 4 azimuth taps). */
  bands?: readonly VoidBandSource[];
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Cylindrical band source. `bandIrradiance` (TS) and `bandGlsl` (GLSL) are the same algorithm, written line for line:
//   per azimuth tap phi (4-point Gauss-Legendre over [-theta, theta] about the direction away from the axis, theta = PI at the axis
//   narrowing to PI/2 at the wall): hit the wall along u, kernel (Nu*D + Ny*y) * D2 / (D2 + y^2)^2 integrated over y in closed form
//   (D2 = d^2 + SOFT), wrap (the same integral with cos_P replaced by 1: y / sqrt(D2 + y^2)), gap mask (smoothstep feather), then * theta * weight / PI. The constants below are the single source: the
//   GLSL is generated from them, and the test asserts the generated text contains each. (Bands on one drum use an algebraically equal,
//   cheaper form: see `bandGlsl`.)
// ---------------------------------------------------------------------------------------------------------------------------------
export const BAND_NODES = [-0.861136, -0.339981, 0.339981, 0.861136] as const;
export const BAND_WEIGHTS = [0.347855, 0.652145, 0.652145, 0.347855] as const;
export const BAND_WRAP = 0.15;
export const BAND_SOFT = 0.6;
export const BAND_FEATHER = 0.12;
export const BAND_VFADE = [10.0, 18.0] as const;
export const BAND_DECK_FADE = 3.0;
const NO_DECK = -9999;
/** Share of the area-light terms (bands, sky) a pure metal drops: metals show those sources as reflections, not as an albedo wash. */
const METAL_DROP = 0.85;
const BAND_RFADE = [0.4, 1.2] as const;

const sstep = (e0: number, e1: number, x: number): number => { const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1); return t * t * (3 - 2 * t); };
const gmod = (x: number, y: number): number => x - y * Math.floor(x / y);
const bandF = (y: number, D2: number, D: number): number => y / (2 * D2 * (D2 + y * y)) + Math.atan(y / D) / (2 * D2 * D);
const q4 = (n: number): number => Number(n.toFixed(4)); // GLSL numbers are printed with 4 decimals

/** Irradiance-derived diffuse radiance factor (times colour * intensity) that one band adds at world point `P` with normal `N`. */
export function bandIrradiance(b: VoidBandSource, P: THREE.Vector3, N: THREE.Vector3): THREE.Color {
  const out = new THREE.Color(0, 0, 0);
  const R = q4(b.radius), cx = q4(b.cx), cz = q4(b.cz), y0 = q4(b.yMin), y1 = q4(b.yMax);
  const prx = P.x - cx, prz = P.z - cz;
  const rho = Math.hypot(prx, prz);
  const deck = q4(b.deckY ?? NO_DECK);
  const vf = (1 - sstep(BAND_VFADE[0], BAND_VFADE[1], Math.abs(P.y - 0.5 * (y0 + y1)))) * sstep(deck - BAND_DECK_FADE, deck, P.y);
  const rf = 1 - sstep(R + BAND_RFADE[0], R + BAND_RFADE[1], rho);
  if (vf * rf <= 0) return out;
  const phiC = rho > 1e-3 ? Math.atan2(prz, prx) : 0;
  const th = Math.PI - 0.5 * Math.PI * Math.min(Math.max(rho / R, 0), 1);
  const a = y0 - P.y, c = y1 - P.y;
  const gaps = (b.gaps ?? []).slice(0, 2).map((g) => [q4(g.center), q4(g.halfWidth)] as const);
  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const phi = phiC + th * BAND_NODES[k]!;
    const ux = Math.cos(phi), uz = Math.sin(phi);
    const bb = prx * ux + prz * uz;
    const d = -bb + Math.sqrt(Math.max(bb * bb + R * R - rho * rho, 0));
    const tw = Math.atan2(prz + d * uz, prx + d * ux);
    let mask = 1;
    for (const [gc, gh] of gaps) {
      if (gh > 0) mask *= sstep(gh, gh + BAND_FEATHER, Math.abs(gmod(tw - gc + Math.PI, 2 * Math.PI) - Math.PI));
    }
    const D2 = d * d + BAND_SOFT, D = Math.sqrt(D2);
    const I0 = bandF(c, D2, D) - bandF(a, D2, D);
    const I1 = 0.5 * (1 / (D2 + a * a) - 1 / (D2 + c * c));
    const Nu = N.x * ux + N.z * uz;
    const g = Nu * D * D2 * I0 + N.y * D2 * I1;
    const gref = c / Math.sqrt(D2 + c * c) - a / Math.sqrt(D2 + a * a);
    sum += BAND_WEIGHTS[k]! * (Math.max(g + BAND_WRAP * gref, 0) / (1 + BAND_WRAP)) * mask;
  }
  const s = (th * sum * vf * rf * b.intensity) / Math.PI;
  return out.setRGB(b.color.r * s, b.color.g * s, b.color.b * s);
}

const fl = (n: number): string => n.toFixed(6);

/** GLSL declaring `vec3 <prefix>BandLight(vec3 P, vec3 N)` for the bands (empty string for none). Mirrors `bandIrradiance`. */
export function bandGlsl(bands: readonly VoidBandSource[], prefix: string): string {
  const n = bands.length;
  if (n === 0) return '';
  const U = prefix.toUpperCase();
  const gp = (b: VoidBandSource, i: number): [number, number] => { const g = b.gaps?.[i]; return g ? [g.center, g.halfWidth] : [0, 0]; };
  const BG = bands.map((b) => `vec3(${f(b.cx)},${f(b.cz)},${f(b.radius)})`).join(',');
  const BY = bands.map((b) => `vec3(${f(b.yMin)},${f(b.yMax)},${f(b.deckY ?? NO_DECK)})`).join(',');
  const BGAP = bands.map((b) => { const [c0, h0] = gp(b, 0); const [c1, h1] = gp(b, 1); return `vec4(${f(c0)},${f(h0)},${f(c1)},${f(h1)})`; }).join(',');
  const BC = bands.map((b) => v3s(new THREE.Color(b.color.r * b.intensity, b.color.g * b.intensity, b.color.b * b.intensity))).join(',');
  const gapTerm = (v: string): string => `if (${v}.y > 0.0) mask *= smoothstep(${v}.y, ${v}.y + ${f(BAND_FEATHER)}, abs(mod(tw - ${v}.x + 3.14159265, 6.28318531) - 3.14159265));`;
  const sameDrum = bands.every((b) => q4(b.cx) === q4(bands[0]!.cx) && q4(b.cz) === q4(bands[0]!.cz) && q4(b.radius) === q4(bands[0]!.radius));
  // Same drum: the taps come in +- pairs about the outward direction, so everything but N.u and the gap mask is shared by a pair, and the
  // bands are unrolled. With ra = 1 / (D2 + a^2), rc = 1 / (D2 + c^2): D D2 I0 = (D (c rc - a ra) + atan(c/D) - atan(a/D)) / 2, the atan
  // difference folded into one two-argument atan (c > a), and D2 I1 = D2 (ra - rc) / 2.
  const gapMask = (g: BandGap | undefined, v: string, side: string): string => {
    if (!g || g.halfWidth <= 0) return '';
    const near = Math.cos(Math.min(g.halfWidth + BAND_FEATHER, Math.PI)) - 1e-3;
    return `
      { vec2 q = pr + d * ${side}; // the angle is only needed close to the gap
        if (dot(q, vec2(${fl(Math.cos(g.center))}, ${fl(Math.sin(g.center))})) > ${fl(near)} * length(q)) { float tw = atan(q.y, q.x); ${v} *= smoothstep(${f(g.halfWidth)}, ${f(g.halfWidth)} + ${f(BAND_FEATHER)}, abs(mod(tw - ${f(g.center)} + 3.14159265, 6.28318531) - 3.14159265)); } }`;
  };
  const pairTerm = (b: VoidBandSource, j: number): string => `
    if (vf${j} > 0.0) {
      vec2 mask = vec2(1.0);${[0, 1].map((i) => gapMask(b.gaps?.[i], 'mask.x', 'u0') + gapMask(b.gaps?.[i], 'mask.y', 'u1')).join('')}
      float a = ${f(b.yMin)} - P.y;
      float c = ${f(b.yMax)} - P.y;
      float ra = 1.0 / (D2 + a * a);
      float rc = 1.0 / (D2 + c * c);
      float side = 0.5 * (D * (c * rc - a * ra) + atan((c - a) * D, D2 + a * c));
      float rest = N.y * 0.5 * D2 * (ra - rc) + ${f(BAND_WRAP)} * (c * sqrt(rc) - a * sqrt(ra));
      sum${j} += ${U}_WT[k] * dot(max(Nu * side + rest, 0.0), mask);
    }`;
  const body = sameDrum ? `
  vec3 bg0 = ${U}_BG[0];
  float R = bg0.z;
  vec2 pr = P.xz - bg0.xy;
  float rho = length(pr);
  float rf = 1.0 - smoothstep(R + ${f(BAND_RFADE[0])}, R + ${f(BAND_RFADE[1])}, rho);
  if (rf <= 0.0) return vec3(0.0);
${bands.map((_, j) => `  float vf${j} = ${prefix}BandVf(${U}_BY[${j}], P.y);\n  float sum${j} = 0.0;`).join('\n')}
  if (${bands.map((_, j) => `vf${j} <= 0.0`).join(' && ')}) return vec3(0.0);
  vec2 e = rho > 1e-3 ? pr / rho : vec2(1.0, 0.0);
  float th = 3.14159265 - 0.5 * 3.14159265 * clamp(rho / R, 0.0, 1.0);
  for (int k = 0; k < 2; k++) {
    float ang = th * ${U}_NODE[k];
    float ca = cos(ang), sa = sin(ang);
    vec2 u0 = vec2(e.x * ca - e.y * sa, e.y * ca + e.x * sa);
    vec2 u1 = vec2(e.x * ca + e.y * sa, e.y * ca - e.x * sa);
    float bb = rho * ca;
    float d = -bb + sqrt(max(bb * bb + R * R - rho * rho, 0.0));
    float D2 = d * d + ${f(BAND_SOFT)};
    float D = sqrt(D2);
    vec2 Nu = vec2(dot(N.xz, u0), dot(N.xz, u1));${bands.map(pairTerm).join('')}
  }
  acc = (${bands.map((_, j) => `${U}_BC[${j}] * (vf${j} * sum${j})`).join(' + ')}) * (th * rf / (3.14159265 * (1.0 + ${f(BAND_WRAP)})));` : `
  for (int j = 0; j < ${U}_NB; j++) {
    vec3 bg = ${U}_BG[j]; vec3 by = ${U}_BY[j]; vec4 bgap = ${U}_BGAP[j];
    float R = bg.z;
    vec2 pr = P.xz - bg.xy;
    float rho = length(pr);
    float vf = ${prefix}BandVf(by, P.y);
    float rf = 1.0 - smoothstep(R + ${f(BAND_RFADE[0])}, R + ${f(BAND_RFADE[1])}, rho);
    if (vf * rf <= 0.0) continue;
    float phiC = rho > 1e-3 ? atan(pr.y, pr.x) : 0.0;
    float th = 3.14159265 - 0.5 * 3.14159265 * clamp(rho / R, 0.0, 1.0);
    float a = by.x - P.y;
    float c = by.y - P.y;
    vec2 g0 = bgap.xy; vec2 g1 = bgap.zw;
    float sum = 0.0;
    for (int k = 0; k < 4; k++) {
      float phi = phiC + th * ${U}_NODE[k];
      vec2 u = vec2(cos(phi), sin(phi));
      float bb = dot(pr, u);
      float d = -bb + sqrt(max(bb * bb + R * R - rho * rho, 0.0));
      vec2 q = pr + d * u;
      float tw = atan(q.y, q.x);
      float mask = 1.0;
      ${gapTerm('g0')}
      ${gapTerm('g1')}
      float D2 = d * d + ${f(BAND_SOFT)};
      float D = sqrt(D2);
      float I0 = ${prefix}BandF(c, D2, D) - ${prefix}BandF(a, D2, D);
      float I1 = 0.5 * (1.0 / (D2 + a * a) - 1.0 / (D2 + c * c));
      float Nu = dot(N.xz, u);
      float g = Nu * D * D2 * I0 + N.y * D2 * I1;
      float gref = c / sqrt(D2 + c * c) - a / sqrt(D2 + a * a);
      sum += ${U}_WT[k] * (max(g + ${f(BAND_WRAP)} * gref, 0.0) / (1.0 + ${f(BAND_WRAP)})) * mask;
    }
    acc += ${U}_BC[j] * (th * sum * vf * rf / 3.14159265);
  }`;
  return `
#define ${U}_NB ${n}
const float ${U}_NODE[4] = float[4](${BAND_NODES.map(fl).join(',')});
const float ${U}_WT[4] = float[4](${BAND_WEIGHTS.map(fl).join(',')});
const vec3 ${U}_BG[${U}_NB] = vec3[${U}_NB](${BG});
const vec3 ${U}_BY[${U}_NB] = vec3[${U}_NB](${BY});
const vec4 ${U}_BGAP[${U}_NB] = vec4[${U}_NB](${BGAP});
const vec3 ${U}_BC[${U}_NB] = vec3[${U}_NB](${BC});
float ${prefix}BandF(float y, float D2, float D) { return y / (2.0 * D2 * (D2 + y * y)) + atan(y / D) / (2.0 * D2 * D); }
float ${prefix}BandVf(vec3 by, float y) { return (1.0 - smoothstep(${f(BAND_VFADE[0])}, ${f(BAND_VFADE[1])}, abs(y - 0.5 * (by.x + by.y)))) * smoothstep(by.z - ${f(BAND_DECK_FADE)}, by.z, y); }
vec3 ${prefix}BandLight(vec3 P, vec3 N) {
  vec3 acc = vec3(0.0);${body}
  return acc;
}`;
}

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : n.toFixed(4));
const v3s = (v: THREE.Vector3 | THREE.Color): string => {
  const [x, y, z] = v instanceof THREE.Color ? [v.r, v.g, v.b] : [v.x, v.y, v.z];
  return `vec3(${f(x)},${f(y)},${f(z)})`;
};

/** GLSL for `vec3 voidLight(vec3 P, vec3 N, float metal)`. */
function glsl(s: VoidLightSources): string {
  const nr = s.rings.length, ns = s.strips.length;
  const extra = s.extraRings ?? [];
  const wrap = s.wrap ?? 0.45, gain = s.gain ?? 1, soft = s.softness ?? 0.3, bounce = s.bounce ?? 0;
  const all = [...s.rings, ...extra];
  const ringP = all.map((r) => `vec2(${f(r.y)},${f(r.r)})`).join(',');
  const ringC = all.map((r) => v3s(r.color)).join(',');
  const sA = s.strips.map((q) => v3s(q.a)).join(',');
  const sB = s.strips.map((q) => v3s(q.b)).join(',');
  const sD = s.strips.map((q) => v3s(q.dir)).join(',');
  const sC = s.strips.map((q) => v3s(q.color)).join(',');
  const ringTerm = (idx: string): string => `{
    vec3 Q = vec3(${f(s.cx)} + e.x * VOID_RP[${idx}].y, VOID_RP[${idx}].x, ${f(s.cz)} + e.y * VOID_RP[${idx}].y);
    vec3 L = Q - P;
    float d2 = dot(L, L);
    vec3 Lh = L * inversesqrt(max(d2, 1e-6));
    float lam = clamp((dot(N, Lh) + ${f(wrap)}) / (1.0 + ${f(wrap)}), 0.0, 1.0);
    float emit = 0.3 + 0.7 * clamp(dot(Lh, e3), 0.0, 1.0);
    acc += VOID_RC[${idx}] * (lam * emit / (d2 + ${f(soft)}) + ${f(bounce)} * (dot(N, Lh) * 0.5 + 0.5) / (1.0 + d2 * 0.2));
  }`;
  const bandCode = bandGlsl(s.bands ?? [], 'void');
  return `${bandCode}
varying vec3 vVoidW;
varying vec3 vVoidN;
#define VOID_NS ${ns}
const vec2 VOID_RP[${all.length}] = vec2[${all.length}](${ringP});
const vec3 VOID_RC[${all.length}] = vec3[${all.length}](${ringC});
const vec3 VOID_SA[VOID_NS] = vec3[VOID_NS](${sA});
const vec3 VOID_SB[VOID_NS] = vec3[VOID_NS](${sB});
const vec3 VOID_SD[VOID_NS] = vec3[VOID_NS](${sD});
const vec3 VOID_SC[VOID_NS] = vec3[VOID_NS](${sC});
vec3 voidLight(vec3 P, vec3 N, float metal) {
  float area = 1.0 - ${f(METAL_DROP)} * metal;
  vec3 acc = vec3(0.0);
  vec2 pr = P.xz - vec2(${f(s.cx)}, ${f(s.cz)});
  float rr = length(pr);
  vec2 e = pr / max(rr, 1e-3);
  vec3 e3 = vec3(e.x, 0.0, e.y);
  // the pair of wall rings around this fragment (constant pitch: no search)
  int i0 = int(clamp(floor((${f(s.y0)} - P.y) / ${f(s.pitch)}), 0.0, ${nr - 2}.0));
  ${ringTerm('i0')}
  ${ringTerm('i0 + 1')}
  for (int k = 0; k < ${extra.length}; k++) {
    int i = ${nr} + k;
    ${ringTerm('i')}
  }
  for (int j = 0; j < VOID_NS; j++) {
    if (abs(VOID_SA[j].y - P.y) > 6.0) continue;
    vec3 ab = VOID_SB[j] - VOID_SA[j];
    float t = clamp(dot(P - VOID_SA[j], ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    vec3 L = VOID_SA[j] + ab * t - P;
    float d2 = dot(L, L);
    if (d2 > 36.0) continue;
    vec3 Lh = L * inversesqrt(max(d2, 1e-6));
    float lam = clamp((dot(N, Lh) + ${f(wrap)}) / (1.0 + ${f(wrap)}), 0.0, 1.0);
    float emit = 0.3 + 0.7 * clamp(dot(-Lh, VOID_SD[j]), 0.0, 1.0);
    acc += VOID_SC[j] * (lam * emit / (d2 + ${f(soft)}));
  }
${s.sky ? `  vec3 Ls = ${v3s(s.sky.pos)} - P;
  float ds2 = dot(Ls, Ls);
  vec3 Lsh = Ls * inversesqrt(max(ds2, 1e-6));
  float lamS = clamp((dot(N, Lsh) + 0.6) / 1.6, 0.0, 1.0);
  acc += ${v3s(s.sky.color)} * (area * lamS / (1.0 + ds2 * ${f(s.sky.falloff)}));` : ''}
  return acc * ${f(gain)}${bandCode ? ' + area * voidBandLight(P, N)' : ''};
}`;
}

/**
 * Adds the void light to a standard material (call before `excludeDirectionalLight`, or after: both chain). World position and normal
 * go through `modelMatrix`, so any mesh transform is honoured.
 */
export function installVoidLight(mat: THREE.MeshStandardMaterial, sources: VoidLightSources, tag: string): void {
  install(mat, () => glsl(sources), tag, () => sources.bands);
}

let shared: VoidLightSources | null = null;
/** The void shell registers its sources here; materials made elsewhere (escalators) install them lazily at first compile. */
export function setSharedVoidLight(s: VoidLightSources): void { shared = s; }
export function installSharedVoidLight(mat: THREE.MeshStandardMaterial, tag: string): void {
  install(mat, () => { if (!shared) throw new Error('voidLight: shared sources not set before first compile'); return glsl(shared); }, tag, () => shared?.bands);
}

/**
 * Installs ONLY the band sources on a standard material (floor, benches, gates, escalators: anything that is not a void-light material).
 * Same emissive convention as `installVoidLight` (albedo * irradiance). Own varyings/names, so it can coexist with `installVoidLight`.
 */
export function installBandLight(mat: THREE.MeshStandardMaterial, bands: readonly VoidBandSource[], tag: string): void {
  const code = `varying vec3 vThrW;\nvarying vec3 vThrN;${bandGlsl(bands, 'thr')}`;
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vThrW;\nvarying vec3 vThrN;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vThrW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vThrN = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${code}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * thrBandLight(vThrW, normalize(vThrN) * (gl_FrontFacing ? 1.0 : -1.0));');
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|thrBand:${tag}:${bandHash(bands)}`;
}

/** Short hash of band parameters, folded into program cache keys so a retuned band never reuses a stale program. */
export function bandHash(bands: readonly VoidBandSource[] | undefined): string {
  if (!bands || bands.length === 0) return '0';
  const s = JSON.stringify(bands.map((b) => [b.cx, b.cz, b.radius, b.yMin, b.yMax, b.deckY ?? NO_DECK, b.color.r, b.color.g, b.color.b, b.intensity, b.gaps ?? []]));
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * Indirect light for a void-lit material that ALSO carries the capture of the same bands as its envMap: without this the wall would light
 * it twice. The bands sample azimuths about the outward direction only (all round at the axis, the near half at the wall), so the
 * capture's diffuse part is kept just where they are blind: surfaces facing back into the room near the wall. Its specular part is
 * untouched. `fill` scales the global hemisphere and probe light at the hole edge and at the wall: it is cool daylight, and here it only
 * comes up through the sky hole, so stone by the hole reads neutral and stone by the wall warm.
 * Call after installSharedVoidLight / installVoidLight (it reads their varyings).
 */
export function installCapturedBandAmbient(mat: THREE.MeshStandardMaterial, drum: { cx: number; cz: number; radius: number; holeR: number }, fill: { hole: readonly [number, number, number]; wall: number }): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `irradiance *= mix(vec3(${fill.hole.map(f).join()}), vec3(${f(fill.wall)}), smoothstep(${f(drum.holeR)}, ${f(drum.radius)}, length(vVoidW.xz - vec2(${f(drum.cx)}, ${f(drum.cz)}))));
  #include <lights_fragment_maps>
  {
    vec2 cbR = vVoidW.xz - vec2(${f(drum.cx)}, ${f(drum.cz)});
    vec3 cbN = normalize(vVoidN) * (gl_FrontFacing ? 1.0 : -1.0);
    iblIrradiance *= clamp(-dot(cbN.xz, cbR) / ${f(drum.radius)}, 0.0, 1.0);
  }`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|capBand:${fill.hole.join()},${fill.wall}:${f(drum.radius)}`;
}

function install(mat: THREE.MeshStandardMaterial, getCode: () => string, tag: string, getBands?: () => readonly VoidBandSource[] | undefined): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    const code = getCode();
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vVoidW;\nvarying vec3 vVoidN;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vVoidW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vVoidN = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${code}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * voidLight(vVoidW, normalize(vVoidN) * (gl_FrontFacing ? 1.0 : -1.0), metalnessFactor);');
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|voidLight:${tag}:${bandHash(getBands?.())}`;
}
