import { BATHS } from '../../../layoutMetro';
import { GLASS_S, SLOTS, SLOT_DEPTH, WET_STEPS } from './plan';

/**
 * Shared GLSL of the Baths. All positions are hall-local (s, y, t). The room is a set of boxes (uBoxMin / uBoxMax) with a lightmap, so
 * every shader can trace a ray and know what it would see: floors, water and bronze reflect the real room, and steam stops at the walls.
 * Lightmap channels: r = ceiling slots, g = pools, b = glass wall, a = near-field openness. Colours are applied at run time (time of day,
 * passing trains, reserve mode).
 */
const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(+n.toFixed(5)));
const v2 = (a: readonly number[]): string => `vec2(${f(a[0]!)}, ${f(a[1]!)})`;
const v4 = (a: readonly number[]): string => `vec4(${a.map(f).join(', ')})`;
const P = BATHS.pools, R = BATHS.room;

/** `up` boxes come first: the ones a ray leaving a floor or water upward can hit. */
export const boxesGlsl = (n: number, up = n): string => /* glsl */ `
#define NB ${n}
#define NUP ${up}
#define NS ${SLOTS.length}
#define NP ${P.length}
uniform vec3 uBoxMin[NB];
uniform vec3 uBoxMax[NB];
uniform highp sampler2D uChart;
const vec4 SLOT[NS] = vec4[NS](${SLOTS.map((s) => v4([s.s0, s.s1, s.t0, s.t1])).join(', ')});
const vec2 SLOTY[NS] = vec2[NS](${SLOTS.map((s) => v2([s.y, s.gain])).join(', ')});
const vec4 POOL[NP] = vec4[NP](${P.map((p) => v4([...p.s, ...p.t])).join(', ')});
const vec3 POOLY[NP] = vec3[NP](${P.map((p) => `vec3(${f(p.waterY)}, ${f(p.depth)}, ${f(p.heat)})`).join(', ')});
const vec4 GLASS = ${v4([GLASS_S[0], GLASS_S[1], BATHS.glass.y0, BATHS.glass.y1])};
const float GLASS_T = ${f(BATHS.glass.t)};

/** Nearest box hit from outside; returns the distance (1e9 = none), the box and the face (0 s-, 1 s+, 2 y-, 3 y+, 4 t-, 5 t+). */
float traceRoom(vec3 ro, vec3 rd, float tMax, out int id, out int face) {
  vec3 inv = 1.0 / (rd + vec3(1e-7) * step(abs(rd), vec3(1e-7)));
  float best = tMax; id = -1; face = 0;
  vec3 bn = vec3(0.0);
  int last = rd.y > 0.0 ? NUP : NB;
  for (int i = 0; i < last; i++) {
    vec3 a = (uBoxMin[i] - ro) * inv, b = (uBoxMax[i] - ro) * inv;
    vec3 mn = min(a, b), mx = max(a, b);
    float tn = max(mn.x, max(mn.y, mn.z)), tf = min(mx.x, min(mx.y, mx.z));
    if (tn > 1e-4 && tn < tf && tn < best) { best = tn; id = i; bn = mn; }
  }
  if (id < 0) return 1e9;
  if (bn.x >= best) face = rd.x > 0.0 ? 0 : 1;
  else if (bn.y >= best) face = rd.y > 0.0 ? 2 : 3;
  else face = rd.z > 0.0 ? 4 : 5;
  return best;
}
bool blocked(vec3 ro, vec3 rd, float tMax) {
  vec3 inv = 1.0 / (rd + vec3(1e-7) * step(abs(rd), vec3(1e-7)));
  int last = rd.y > 0.0 && ro.y > ${f(R.terraceY + 0.05)} ? NUP : NB;
  for (int i = 0; i < last; i++) {
    vec3 a = (uBoxMin[i] - ro) * inv, b = (uBoxMax[i] - ro) * inv;
    vec3 mn = min(a, b), mx = max(a, b);
    float tn = max(mn.x, max(mn.y, mn.z)), tf = min(mx.x, min(mx.y, mx.z));
    if (tn > 1e-4 && tn < tf && tn < tMax) return true;
  }
  return false;
}
/** Baked light at a point on a box face. */
vec4 bakedAt(sampler2D lm, int id, int face, vec3 p) {
  vec4 c = texelFetch(uChart, ivec2(face, id), 0);
  if (c.z <= 0.0) return vec4(0.04, 0.02, 0.02, 1.0);
  vec3 q = p - uBoxMin[id];
  vec2 m = face < 2 ? q.zy : face < 4 ? q.xz : q.xy;
  return textureLod(lm, c.xy + m * c.zw, 0.0);
}
`;

/** Look of the room: light colours, stone patterns, what a traced ray sees. Needs boxesGlsl. */
export const LOOK_GLSL = /* glsl */ `
uniform sampler2D uLm;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uReserve;
uniform vec3 uDay;        // daylight coming through the slots
uniform vec3 uHallGlow;   // the Halcyon hall behind the glass
uniform float uTrainGlow; // light its windows throw
uniform vec2 uTrain;      // near-track train centre (s), presence 0..1

float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

vec3 poolColor(float heat) {
  vec3 calm = mix(vec3(1.0, 0.81, 0.60), vec3(1.0, 0.64, 0.35), heat);
  return mix(calm, vec3(1.18, 0.44, 0.115), uReserve * 0.9);
}
float trainCover(float s, float soft) {
  return uTrain.y * smoothstep(-soft, soft, 40.75 - abs(s - uTrain.x));
}
/** Lit window band of a passing train (0..1) at hall position s, height y. */
float trainWindows(float s, float y, float soft) {
  float band = smoothstep(-81.35 - soft, -81.35 + soft, y) * smoothstep(-79.95 + soft, -79.95 - soft, y);
  float u = s - uTrain.x;
  float car = abs(mod(u + 40.75, 20.5) - 10.0);
  return band * smoothstep(-soft, soft, 9.6 - car) * trainCover(s, soft);
}
/** Radiance of the fluted glass seen from the Baths where the frame itself is not available. */
vec3 glassRadiance(float s, float y) {
  float up = clamp((y - GLASS.z) / (GLASS.w - GLASS.z), 0.0, 1.0);
  vec3 hall = uHallGlow * mix(0.45, 1.0, up) * (1.0 + 0.6 * exp(-pow((y + 79.6) / 0.16, 2.0)));
  float c = trainCover(s, 0.6);
  float body = c * smoothstep(-79.0, -79.3, y);
  return mix(hall, vec3(0.03, 0.026, 0.022), body * 0.92) + vec3(1.0, 0.72, 0.42) * 0.5 * uTrainGlow * trainWindows(s, y, 0.22);
}
/** Colour of the light the glass wall throws into the room at hall position s: the hall's, or the train's as it slides past. */
vec3 glassLight(float s) {
  s = clamp(s, GLASS.x + 3.0, GLASS.y - 3.0); // only what stands behind the glass itself throws light in
  float c = trainCover(s, 3.5);
  float u = s - uTrain.x;
  float ripple = 1.0 + 0.16 * sin(u * 4.7) * c + 0.22 * sin(u * 0.306 * 6.2832 / 2.0) * c;
  return mix(uHallGlow * 1.25, vec3(1.0, 0.70, 0.40) * uTrainGlow * ripple, c);
}
/** Slow net of light that moving water throws up onto stone. */
float waterLight(vec2 p) {
  vec2 a = p * 0.16 + vec2(uTime * 0.011, -uTime * 0.008), b = p * 0.21 + vec2(-uTime * 0.009, uTime * 0.012);
  float x = textureLod(uNoise, a, 1.0).r + textureLod(uNoise, b + 0.37, 1.0).r - 1.0;
  float y = textureLod(uNoise, a * 2.1 + 0.5, 1.0).g + textureLod(uNoise, b * 1.9, 1.0).g - 1.0;
  return exp(-abs(x) * 13.0) * 1.1 + exp(-abs(y) * 11.0) * 0.55;
}
vec3 litBy(vec4 lm, vec3 p, float n_y) {
  float slotDir = 1.0 + 0.25 * n_y, poolDir = 1.0 - 0.3 * n_y;
  float near = exp(-max(p.y + 82.1, 0.0) / 3.2);
  float net = mix(1.0, 0.58 + 1.1 * waterLight(p.xz + p.y * vec2(0.55, 0.35)), 0.62 * near + 0.07);
  return vec3(0.075, 0.084, 0.082) * lm.a * (uDay.g * 0.7 + 0.42) + 5.2 * lm.r * uDay * slotDir + 4.2 * lm.g * poolColor(0.35) * poolDir * net * (1.0 + 0.35 * uReserve) + 3.0 * lm.b * glassLight(p.x);
}
/** Slot seen from below: bright sky at the top of a deep narrow gap, its sides lit down to the edge. */
float slotSeen(vec3 p, float soft) {
  float e = 0.0;
  for (int i = 0; i < NS; i++) {
    if (abs(p.y - SLOTY[i].x) > 0.06) continue;
    vec2 c = 0.5 * vec2(SLOT[i].x + SLOT[i].y, SLOT[i].z + SLOT[i].w), h = 0.5 * vec2(SLOT[i].y - SLOT[i].x, SLOT[i].w - SLOT[i].z);
    vec2 d = abs(p.xz - c) - h;
    float w = min(h.x, h.y);
    vec2 k = smoothstep(vec2(soft), vec2(-soft), d);
    e += SLOTY[i].y * k.x * k.y * min(1.0, w / (soft * 0.5 + 1e-3));
  }
  return e;
}
const vec3 STONE_MEAN = vec3(0.152, 0.163, 0.153);
/** What a ray leaving p in direction rd sees. soft (m) = blur of the light slots. Returns the hit point too. */
vec3 roomSeen(vec3 p, vec3 rd, float soft, out vec3 hit, out bool onGlass) {
  int id, fc;
  float t = traceRoom(p, rd, 80.0, id, fc);
  onGlass = false;
  vec4 pane = vec4(0.0);
  if (rd.z < -1e-4) {
    float tg = (GLASS_T - p.z) / rd.z;
    vec3 g = p + rd * tg;
    if (tg > 0.0 && tg < t + 0.7) {
      float sf = 0.02 + soft * 0.12 * tg;
      vec4 e = smoothstep(vec4(-sf), vec4(sf), vec4(g.x - GLASS.x, GLASS.y - g.x, g.y + 82.05, GLASS.w - g.y));
      pane = vec4(glassRadiance(clamp(g.x, GLASS.x, GLASS.y), clamp(g.y, GLASS.z, GLASS.w)), e.x * e.y * e.z * e.w);
      if (pane.a > 0.5) { hit = g; onGlass = true; if (pane.a > 0.995) return pane.rgb; }
    }
  }
  if (id < 0) { if (!onGlass) hit = p + rd * 40.0; return pane.rgb * pane.a; }
  vec3 h = p + rd * t;
  if (!onGlass) hit = h;
  vec3 seen;
  float ny = fc == 2 ? -1.0 : fc == 3 ? 1.0 : 0.0;
  seen = (fc == 2 ? vec3(0.27, 0.27, 0.255) : STONE_MEAN) * litBy(bakedAt(uLm, id, fc, h), h, ny);
  if (fc == 2) seen += uDay * slotSeen(h, soft) * 2.8;
  return mix(seen, pane.rgb, pane.a);
}

struct Stone { vec3 alb; float lip; float foot; float joint; vec2 bump; float wet; };
float line(float d, float w, float px) { return clamp((0.5 * (w + px) - abs(d)) / px, 0.0, 1.0) * min(1.0, w / px); }
const vec3 COURSE[6] = vec3[6](vec3(0.031, 0.047, 0.063), vec3(0.047, 0.063, 0.031), vec3(0.063, 0.031, 0.047), vec3(0.063, 0.047, 0.031), vec3(0.031, 0.063, 0.047), vec3(0.047, 0.031, 0.063));

vec3 slabTone(float r, float r2) {
  vec3 c = mix(vec3(0.140, 0.155, 0.143), vec3(0.178, 0.186, 0.180), smoothstep(0.1, 0.9, r));   // green schist .. silver grey
  c = mix(c, vec3(0.108, 0.119, 0.112), step(0.82, r2));                                          // dark layers
  c = mix(c, vec3(0.180, 0.168, 0.145), step(0.965, r2));                                         // a rare iron-stained slab
  return c * mix(0.74, 1.26, fract(r2 * 7.31));
}
/** Stacked quartzite: 31 / 47 / 63 mm courses adding up to 150 mm, long thin slabs, layered grain. u along the wall, v height. */
Stone wallStone(float u, float v, float seed) {
  Stone o;
  float px = max(fwidth(v), 1e-4), pu = max(fwidth(u), 1e-4);
  float m = floor(v / 0.15), fv = v - m * 0.15;
  vec3 h = COURSE[int(h11(m + 17.0) * 5.999)];
  float b1 = h.x + 0.003, b2 = b1 + h.y + 0.003, c, lo, hc;
  if (fv < b1) { c = 0.0; lo = 0.0; hc = h.x; } else if (fv < b2) { c = 1.0; lo = b1; hc = h.y; } else { c = 2.0; lo = b2; hc = h.z; }
  float id = m * 3.0 + c + 400.0, lv = fv - lo;
  float L = mix(0.38, 1.55, h21(vec2(id, 3.1))), x = u + h21(vec2(id, 9.7 + seed)) * L, k = floor(x / L), lu = x - k * L;
  float r = h21(vec2(id, k + seed * 3.0)), r2 = h21(vec2(k * 1.7 + 5.0, id + seed));
  float far = smoothstep(0.012, 0.05, px);
  vec4 g1 = texture(uNoise, vec2(u * 0.9 + r * 5.0, v * 3.1 + r2 * 3.0)), g2 = texture(uNoise, vec2(u * 5.5 + r2, v * 11.0 + r));
  float vein = smoothstep(0.035, 0.0, abs(g1.b - 0.5)) * step(0.72, fract(r * 13.7)) * (1.0 - far);
  float grain = 0.66 + 0.56 * g1.r + 0.46 * (g2.g - 0.5) * (1.0 - far) + 0.32 * vein;
  o.alb = mix(slabTone(r, r2), STONE_MEAN, far * 0.72) * grain;
  float mica = smoothstep(0.80, 0.93, g2.b) * (1.0 - far);
  o.alb += mica * 0.05;
  o.joint = max(line(lv - hc - 0.0015, 0.0034, px), line(lu, 0.003, pu) * (1.0 - far));
  o.lip = line(lv - hc + 0.0035, 0.005, px) * (0.25 + 0.75 * h21(vec2(id * 1.3, k))) ;
  o.foot = line(lv - 0.003, 0.005, px) * (0.25 + 0.75 * h21(vec2(id * 2.1, k)));
  o.bump = (1.0 - far) * vec2(g2.r - 0.5, (g1.g - 0.5) * 0.8 + (g2.r - 0.5) * 0.7 + (r - 0.5) * 1.1) * 0.20;
  o.wet = 0.0;
  return o;
}
/** Honed floor: long strips of the same stone, three widths, laid along the hall. */
Stone floorStone(vec2 p) {
  Stone o;
  float px = max(fwidth(p.y), 1e-4), pu = max(fwidth(p.x), 1e-4);
  float m = floor(p.y / 2.3), fv = p.y - m * 2.3;
  float w0 = h11(m + 3.0) > 0.5 ? 0.62 : 0.94, w1 = 0.78, id, lo, w;
  if (fv < w0) { id = 0.0; lo = 0.0; w = w0; } else if (fv < w0 + w1) { id = 1.0; lo = w0; w = w1; } else { id = 2.0; lo = w0 + w1; w = 2.3 - w0 - w1; }
  id += m * 3.0 + 200.0;
  float L = mix(1.0, 2.1, h21(vec2(id, 1.3))), x = p.x + h21(vec2(id, 7.9)) * L, k = floor(x / L), lu = x - k * L;
  float r = h21(vec2(id, k)), r2 = h21(vec2(k + 3.0, id));
  vec4 g1 = texture(uNoise, p * vec2(0.31, 0.47) + r * 7.0), g2 = texture(uNoise, p * vec2(2.3, 3.1) + r2), big = texture(uNoise, p * 0.045);
  o.alb = mix(slabTone(r, min(r2, 0.95)), STONE_MEAN, 0.45) * (0.70 + 0.46 * g1.r + 0.34 * (g2.g - 0.5)) * 0.95;
  o.joint = max(line(fv - lo, 0.004, px), line(lu, 0.004, pu));
  o.lip = 0.0; o.foot = 0.0;
  o.bump = (vec2(g1.r, g1.b) - 0.5) * 0.010 + (vec2(r, r2) - 0.5) * 0.004;
  o.wet = smoothstep(0.42, 0.62, big.r * 0.6 + g1.b * 0.4);
  return o;
}
`;

export const STONE_VERT = /* glsl */ `
attribute vec2 aLm;
attribute vec2 aKind;   // surface kind, parameter
attribute vec3 aSpin;   // hub (y, t) of a hand wheel, 1 = turns with the reserve
uniform float uReserve;
varying vec3 vP;
varying vec3 vN;
varying vec2 vLm;
varying vec2 vKind;
varying vec3 vCam;
void main() {
  vec3 p = position, n = normal;
  if (aSpin.z > 0.5) {
    float a = uReserve * 4.71;
    mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    p.yz = r * (p.yz - aSpin.xy) + aSpin.xy;
    n.yz = r * n.yz;
  }
  vP = p; vN = n; vLm = aLm; vKind = aKind;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

/** Surface kinds of the merged mesh (attribute aKind.x). */
export const KIND = { wall: 0, floor: 1, ceil: 2, bronze: 3, sky: 4, slotSide: 5, tick: 6, plain: 7 } as const;

export const STONE_FRAG = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec2 vLm;
varying vec2 vKind;
varying vec3 vCam;
uniform vec3 uHallTop;
void main() {
  vec3 n = normalize(vN), V = normalize(vCam - vP);
  int kind = int(vKind.x + 0.5);
#ifdef HALL_LIT
  // the stair and bridge stand in the Halcyon hall: its warm ceiling lines from above, pale walls around, little from below
  float hUp = 0.5 + 0.5 * n.y;
  float hLow = smoothstep(-82.05, -80.9, vP.y);
  vec3 E = uHallTop * mix(0.30, 1.1, hUp * hUp) * mix(0.62, 1.0, max(hLow, n.y));
  vec4 lm = vec4(0.0, 0.0, 0.0, 1.0);
#else
  vec4 lm = texture2D(uLm, vLm);
  vec3 E = litBy(lm, vP, n.y);
#endif
  if (kind == ${KIND.sky}) { gl_FragColor = vec4(uDay * vKind.y * 3.4, 1.0); return; }
  if (kind == ${KIND.slotSide}) {
    float k = clamp((vP.y - vKind.y) / ${f(SLOT_DEPTH)}, 0.0, 1.0);
    gl_FragColor = vec4(uDay * mix(0.45, 2.2, k * k) + vec3(0.004), 1.0); return;
  }
  if (kind == ${KIND.tick}) {
    float on = smoothstep(vKind.y - 0.5, vKind.y + 0.5, uReserve * 12.0);
    vec3 off = vec3(0.10, 0.075, 0.045) * E;
    gl_FragColor = vec4(mix(off, vec3(1.0, 0.50, 0.13) * 2.6, on), 1.0); return;
  }
  vec3 hit; bool og;
  if (kind == ${KIND.bronze}) {
    vec3 R = reflect(-V, n);
#ifdef HALL_LIT
    vec3 seen = uHallTop * mix(0.10, 0.5, smoothstep(-0.4, 0.9, R.y));
#else
    vec3 seen = roomSeen(vP + n * 0.02, R, 0.35, hit, og);
#endif
    float fr = pow(1.0 - max(dot(n, V), 0.0), 5.0);
    float patina = texture2D(uNoise, vP.xy * vec2(0.31, 0.23) + vP.z * 0.37).r * 0.6 + 0.2;
    vec3 bz = mix(vec3(0.15, 0.098, 0.058), vec3(0.32, 0.208, 0.118), patina) * (vKind.y > 0.0 ? vKind.y : 1.0);
    #ifdef HALL_LIT
    gl_FragColor = vec4(bz * (E * 0.22 + seen * 1.7) + fr * seen * 0.8, 1.0); return;
#else
    gl_FragColor = vec4(bz * (E * 0.75 + seen * 3.0) + fr * seen, 1.0); return;
#endif
  }
  Stone st;
  float rough = 0.0;
  if (kind == ${KIND.wall}) {
    float u = abs(n.x) > 0.5 ? vP.z : vP.x;
    if (abs(n.y) > 0.5) { st = floorStone(vP.xz); st.wet = 0.0; }
    else st = wallStone(u + 0.37 * sign(n.x + n.z), vP.y + 82.0, abs(n.x) > 0.5 ? 2.0 : 5.0);
  } else if (kind == ${KIND.ceil}) {
    // board-marked concrete slabs, boards across the hall
    float b = vP.x / 0.12, id = floor(b);
    float g = texture2D(uNoise, vec2(vP.z * 0.35 + h11(id) * 3.0, vP.x * 2.1)).g, blot = texture2D(uNoise, vP.xz * 0.06).r;
    st.alb = vec3(0.245, 0.248, 0.232) * (0.80 + 0.12 * h11(id) + 0.22 * (g - 0.5) + 0.26 * blot);
    st.joint = 0.55 * line(fract(b) - 0.5, 0.02, max(fwidth(b), 1e-4)); st.lip = 0.0; st.foot = 0.0; st.bump = vec2(0.0); st.wet = 0.0;
  } else if (abs(n.y) > 0.5) {
    st = floorStone(vP.xz);
    rough = 1.0;
  } else {
    // rims and step fronts: solid slabs
    float u = abs(n.x) > 0.5 ? vP.z : vP.x;
    vec4 g = texture2D(uNoise, vec2(u * 0.22, vP.y * 3.0)), g2 = texture2D(uNoise, vec2(u * 1.9, vP.y * 17.0));
    st.alb = STONE_MEAN * (0.62 + 0.5 * g.r + 0.3 * (g2.g - 0.5)); st.joint = 0.0; st.lip = 0.0; st.foot = 0.0; st.bump = vec2(0.0); st.wet = 0.0;
  }
  vec3 alb = st.alb;
  float wet = 0.0;
#ifndef HALL_LIT
  if (rough > 0.5) {
    float d = 9.0;
    for (int i = 0; i < NP; i++) {
      vec2 e = max(max(vec2(POOL[i].x, POOL[i].z) - vP.xz, vP.xz - vec2(POOL[i].y, POOL[i].w)), 0.0);
      if (abs(vP.y - POOLY[i].x) < 0.5) d = min(d, length(e));
    }
    wet = clamp(smoothstep(1.25, 0.05, d + (0.5 - st.wet) * 1.1) + 0.25 * st.wet, 0.0, 1.0);
    alb *= mix(1.0, 0.62, wet);
  }
#endif
  float shade = 1.0 - 0.86 * st.joint;
  vec3 col = alb * E * shade;
#ifndef HALL_LIT
  col += alb * (st.lip * lm.r * uDay * 6.0 + st.foot * lm.g * poolColor(0.4) * 4.6);
  col += alb * st.bump.y * lm.r * uDay * 7.0;
#else
  col += alb * E * (st.lip * 0.7 + st.bump.y * 0.8);
#endif
  if (rough > 0.5) {
    vec3 nb = normalize(n + vec3(st.bump.x, 0.0, st.bump.y) * mix(1.0, 0.45, wet));
    vec3 R = reflect(-V, nb);
    float fr = 0.03 + 0.97 * pow(1.0 - max(dot(nb, V), 0.0), 5.0);
#ifdef HALL_LIT
    vec3 seen = uHallTop * mix(0.12, 0.5, smoothstep(0.0, 0.8, R.y));
    col += seen * fr * 0.5;
#else
    vec3 seen = roomSeen(vP + n * 0.02, R, mix(0.75, 0.30, wet), hit, og);
    col += seen * fr * mix(0.42, 0.95, wet) * (1.0 - 0.8 * st.joint);
#endif
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const SCREEN_GLSL = /* glsl */ `
uniform sampler2D uFrame;   // copy of the frame drawn so far
uniform mat4 uToClip;       // hall-local -> clip
uniform float uFrameOn;
vec3 toScreen(vec3 p) { vec4 c = uToClip * vec4(p, 1.0); return vec3(c.xy / max(c.w, 1e-4) * 0.5 + 0.5, c.w); }
float onScreen(vec3 q, float m) { vec2 e = smoothstep(vec2(0.0), vec2(m), q.xy) * smoothstep(vec2(0.0), vec2(m), 1.0 - q.xy); return q.z > 0.05 ? e.x * e.y : 0.0; }
vec3 frameAt(vec2 uv) { return min(texture2D(uFrame, clamp(uv, 0.002, 0.998)).rgb, vec3(12.0)); }
`;

export const WATER_VERT = /* glsl */ `
attribute float aPool;
uniform float uReserve;
varying vec3 vP;
varying float vPool;
varying vec3 vCam;
void main() {
  vP = position; vP.y += uReserve * ${f(BATHS.reserveRise)}; vPool = aPool;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`;

export const WATER_FRAG = /* glsl */ `
varying vec3 vP;
varying float vPool;
varying vec3 vCam;
uniform float uMask;
${SCREEN_GLSL}
const vec3 WSTEP[${WET_STEPS.length}] = vec3[${WET_STEPS.length}](${WET_STEPS.map((s) => `vec3(${s.map(f).join(', ')})`).join(', ')});
vec2 slope(vec2 p) {
  // three slow swells of different size; still water, only just alive
  vec2 a = texture2D(uNoise, p * 0.055 + vec2(uTime * 0.0042, uTime * 0.0031)).rg - 0.5;
  vec2 b = texture2D(uNoise, p * 0.13 + vec2(-uTime * 0.0061, uTime * 0.0047)).gb - 0.5;
  vec2 c = texture2D(uNoise, p * 0.41 + vec2(uTime * 0.011, -uTime * 0.013)).br - 0.5;
  return a * 0.015 + b * 0.017 + c * 0.012;
}
/** Light from the lamp line under the rim, on a basin surface at depth d below the water. */
float rimLight(vec2 p, vec4 r, float d, float isFloor) {
  vec4 e = max(vec4(p.x - r.x, r.y - p.x, p.y - r.z, r.w - p.y), 0.02);
  float h = max(d - 0.10, 0.02);
  vec4 l = isFloor > 0.5 ? vec4(h * h) / pow(vec4(h * h) + e * e, vec4(1.6)) : vec4(0.0);
  float floorE = dot(l, vec4(1.0));
  float m = min(min(e.x, e.y), min(e.z, e.w));
  float wallE = 0.75 / (0.16 + h) + 0.30 / (0.5 + h);
  return isFloor > 0.5 ? floorE * 1.6 + 0.004 : wallE * 1.15 * smoothstep(-0.02, 0.05, d - 0.05) + 0.02 * m;
}
void main() {
  if (uMask > 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  int pi = int(vPool + 0.5);
  vec4 r = POOL[pi]; vec3 pd = POOLY[pi];
  float heat = pd.z, depth = pd.y + uReserve * ${f(BATHS.reserveRise)};
  vec3 V = normalize(vP - vCam);
  float dist = length(vP - vCam);
  // surface: calmer against the rim (it clings to the stone), a little livelier where the hot spring feeds
  vec2 sl = slope(vP.xz + vec2(vPool * 7.3, 0.0)) * (1.0 + 1.3 * heat) * mix(1.0, 0.55, smoothstep(6.0, 26.0, dist));
  vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y));

  // ---- below: refracted ray against the basin ----
  vec3 rr = refract(V, N, 0.7519);
  float tF = depth / max(-rr.y, 1e-3);
  float tS = rr.x > 0.0 ? (r.y - vP.x) / rr.x : (r.x - vP.x) / min(rr.x, -1e-5);
  float tT = rr.z > 0.0 ? (r.w - vP.z) / rr.z : (r.z - vP.z) / min(rr.z, -1e-5);
  float tb = min(tF, min(tS, tT));
  float isFloor = tF <= min(tS, tT) ? 1.0 : 0.0;
  vec3 nb = isFloor > 0.5 ? vec3(0.0, 1.0, 0.0) : tS < tT ? vec3(-sign(rr.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(rr.z));
  if (pi == 1) for (int i = 0; i < ${WET_STEPS.length}; i++) {
    float dy = WSTEP[i].z + uReserve * ${f(BATHS.reserveRise)};
    float ta = dy / max(-rr.y, 1e-3); vec3 q = vP + rr * ta;
    if (ta < tb && q.x > WSTEP[i].x && q.x < WSTEP[i].y) { tb = ta; isFloor = 1.0; nb = vec3(0.0, 1.0, 0.0); }
    float tx = (WSTEP[i].x - vP.x) / max(rr.x, 1e-5); q = vP + rr * tx;
    if (rr.x > 0.0 && tx > 0.0 && tx < tb && vP.y - q.y > dy) { tb = tx; isFloor = 0.0; nb = vec3(-1.0, 0.0, 0.0); }
  }
  vec3 q = vP + rr * tb;
  float d = vP.y - q.y;
  vec2 uvw = isFloor > 0.5 ? q.xz : abs(nb.x) > 0.5 ? vec2(q.z, q.y * 2.2) : vec2(q.x, q.y * 2.2);
  Stone st = floorStone(uvw);
  float light = rimLight(q.xz, r, d, isFloor);
  float ca = waterLight(q.xz * 2.3 + q.y);
  vec3 lamp = poolColor(heat) * (1.55 + 0.95 * heat) * (1.0 + 0.5 * uReserve);
  vec3 bedAlb = mix(st.alb, vec3(dot(st.alb, vec3(0.3333))), 0.8) * vec3(1.03, 1.0, 0.98);
  vec3 bed = bedAlb * 1.5 * (1.0 - 0.7 * st.joint) * lamp * light * mix(1.0, 0.62 + 1.1 * ca, exp(-d * 0.35) * 0.65);
  // daylight falling through the slots onto the bed
  bed += st.alb * uDay * 0.10;
  vec3 path = exp(-(tb + d * 0.6) * vec3(0.34, 0.285, 0.33));
  float glowEdge = 0.0;
  { vec4 e = vec4(vP.x - r.x, r.y - vP.x, vP.z - r.z, r.w - vP.z); glowEdge = dot(exp(-max(e, 0.0) * 1.7), vec4(1.0)); }
  vec3 murk = lamp * vec3(0.72, 0.74, 0.60) * (0.010 + 0.034 * glowEdge) * (1.0 - exp(-tb * 0.8));
  vec3 below = bed * path + murk;

  // ---- above: the room mirrored in the surface ----
  vec3 R = reflect(V, N); R.y = abs(R.y) + 1e-3; R = normalize(R);
  vec3 hit; bool og;
  vec3 up = roomSeen(vP + vec3(0.0, 0.01, 0.0), R, 0.03 + dist * 0.003, hit, og);
  if (uFrameOn > 0.5) {
    vec3 s = toScreen(hit);
    float k = onScreen(s, 0.07);
    if (k > 0.0) {
      vec3 dv = hit - vCam; float dl = length(dv);
      if (!blocked(vCam, dv / dl, dl - 0.12)) up = mix(up, frameAt(s.xy), k);
    }
  }
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
  vec3 col = mix(below, up, F);
  // a thin bright meniscus where water meets stone
  vec4 e = vec4(vP.x - r.x, r.y - vP.x, vP.z - r.z, r.w - vP.z);
  float rim = min(min(e.x, e.y), min(e.z, e.w));
  col += lamp * 0.10 * smoothstep(0.03, 0.0, rim);
  gl_FragColor = vec4(col, 1.0);
}`;

/** The steam is traced at half resolution into its own target (it never needs the depth buffer: rays stop at the room's boxes) ... */
export const STEAM_VERT = /* glsl */ `
varying vec2 vNdc;
void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** ... and laid over the frame through the volume's box. */
export const STEAM_LAY_VERT = /* glsl */ `
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const STEAM_LAY_FRAG = /* glsl */ `
uniform sampler2D uSteam;
uniform vec2 uRes;
uniform float uMask;
void main() {
  if (uMask > 0.5) discard;
  vec2 uv = gl_FragCoord.xy / uRes, h = 0.9 / uRes;
  gl_FragColor = 0.25 * (texture2D(uSteam, uv + h) + texture2D(uSteam, uv - h) + texture2D(uSteam, uv + vec2(h.x, -h.y)) + texture2D(uSteam, uv + vec2(-h.x, h.y)));
}`;

/** Steam volume bounds (s, y, t). */
export const STEAM_BOX = { min: [R.s[0], R.floorY - 0.4, R.t[0]] as const, max: [R.s[1] + 7, R.ceilingY, R.t[1]] as const };

export const STEAM_FRAG = /* glsl */ `
varying vec2 vNdc;
uniform vec3 uEye;
uniform mat4 uFromClip;
uniform highp sampler3D uVol;
#define STEPS 11
float vol(vec3 p) { return texture(uVol, p).r; }
void main() {
  vec4 far4 = uFromClip * vec4(vNdc, 1.0, 1.0);
  vec3 ro = uEye, rd = normalize(far4.xyz / far4.w - uEye);
  vec3 lo = vec3(${STEAM_BOX.min.map(f).join(', ')}), hi = vec3(${STEAM_BOX.max.map(f).join(', ')});
  vec3 inv = 1.0 / (rd + vec3(1e-7) * step(abs(rd), vec3(1e-7)));
  vec3 a = (lo - ro) * inv, b = (hi - ro) * inv, mn = min(a, b), mx = max(a, b);
  float t0 = max(0.0, max(mn.x, max(mn.y, mn.z))), t1 = min(mx.x, min(mx.y, mx.z));
  int id, fc;
  t1 = min(t1, t0 + traceRoom(ro + rd * (t0 + 1e-3), rd, 60.0, id, fc));
  if (t1 <= t0) { gl_FragColor = vec4(0.0); return; }
  t1 = min(t1, t0 + 34.0);
  float dt = (t1 - t0) / float(STEPS);
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 acc = vec3(0.0); float T = 1.0;
  float thick = 1.0 + 0.9 * uReserve;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + 0.25 + 0.5 * ign) * dt);
    vec3 w = p * vec3(0.105, 0.16, 0.105);
    float curl = vol(w * 0.6 + vec3(uTime * 0.006, -uTime * 0.010, uTime * 0.004));
    float n = vol(w + vec3(curl * 0.35, -uTime * 0.022, uTime * 0.007)) * 0.62 + vol(w * 2.7 + vec3(-uTime * 0.012, -uTime * 0.050, curl * 0.5)) * 0.38;
    float wisps = smoothstep(0.46, 0.70, n);
    float den = 0.0; vec3 glow = vec3(0.0);
    for (int k = 0; k < NP; k++) {
      vec2 e = max(max(vec2(POOL[k].x, POOL[k].z) - p.xz, p.xz - vec2(POOL[k].y, POOL[k].w)), 0.0);
      float h = p.y - POOLY[k].x, heat = POOLY[k].z;
      if (h < 0.0) continue;
      float side = exp(-dot(e, e) * 0.55);
      float lay = side * exp(-h / (0.45 + 1.15 * heat));
      den += lay * (0.11 + 0.36 * heat) * (0.05 + 2.6 * wisps);
      glow += side * exp(-h / 1.5) * poolColor(heat) * (0.34 + 0.62 * heat) * (1.0 + 0.4 * uReserve);
    }
    float haze = 0.0045 + 0.016 * wisps * smoothstep(-75.0, -81.0, p.y);
    den = den * thick + haze;
    // daylight sheets under the slots
    float shaft = 0.0;
    for (int k = 0; k < NS; k++) {
      vec4 sl = SLOT[k]; float dy = SLOTY[k].x - p.y;
      if (dy < 0.0) continue;
      vec2 hw = 0.5 * vec2(sl.y - sl.x, sl.w - sl.z), c = vec2(sl.x + sl.y, sl.z + sl.w) * 0.5;
      vec2 o = max(abs(p.xz - c) - hw, 0.0) / (0.05 + 0.10 * dy);
      shaft += SLOTY[k].y * exp(-dot(o, o)) / (0.45 + 0.55 * dy);
    }
    vec3 L = glow + uDay * (0.05 + 1.05 * shaft) + glassLight(p.x) * 0.20 * exp(-(p.z - GLASS_T) * 0.20);
    float st = 1.0 - exp(-den * dt);
    acc += T * st * L * 0.62;
    T *= 1.0 - st;
  }
  gl_FragColor = vec4(acc, 1.0 - T);
}`;

export const GLASS_VERT = /* glsl */ `
varying vec3 vP;
varying vec3 vCam;
void main() {
  vP = position;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Fluted glass: every reed is a cylindrical lens that shows a squeezed slice of what is really behind it (the frame drawn so far). */
export const REED = 0.058;
export const GLASS_FRAG = /* glsl */ `
varying vec3 vP;
varying vec3 vCam;
uniform float uMask;
uniform float uTime;
uniform float uReserve;
uniform float uInside;    // 1 = seen from the Baths
uniform float uLive;      // 1 = the room behind is built and lit
uniform vec3 uHallGlow;
uniform vec3 uDay;
${SCREEN_GLSL}
void main() {
  if (uMask > 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec3 V = normalize(vP - vCam);
  float x = vP.x / ${f(REED)}, id = floor(x), fx = fract(x) - 0.5;
  float w = fwidth(x), fine = 1.0 - smoothstep(0.09, 0.34, w);
  float lens = fx * 2.0;                                  // -1 .. 1 across the reed
  float curve = lens * (1.0 + 0.55 * lens * lens);
  float irr = fract(sin(id * 12.9898) * 43758.5453) - 0.5;  // no two reeds quite alike
  // the picture plane: the near track from inside, the pools from the platform
  float D = mix(4.2, 3.4, uInside);
  float k = D / max(abs(V.z), 0.18);
  vec3 base = vP + V * k;
  float spread = mix(1.0, 0.95, uInside);
  vec3 col = vec3(0.0); float sum = 0.0;
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  for (int i = 0; i < 9; i++) {
    float o = (float(i) + 0.5 + jit * 0.8) / 9.0 * 2.0 - 1.0;
    float c = mix(o * 1.15, curve + o * 0.24, fine);
    vec3 q = base + vec3(-(c * spread + irr * 0.12 * fine), o * 0.05 * ((i & 1) == 0 ? 1.0 : -1.0), 0.0);
    vec3 s = toScreen(q);
    float wt = (1.0 - 0.45 * o * o) * (0.02 + onScreen(s, 0.02));
    col += frameAt(s.xy) * wt; sum += wt;
  }
  col /= max(sum, 1e-4);
  float up = clamp((vP.y + 82.35) / 4.55, 0.0, 1.0);
  vec3 warm = mix(vec3(1.0, 0.70, 0.38), vec3(1.15, 0.45, 0.12), uReserve);
  vec3 far = uInside > 0.5 ? uHallGlow * mix(0.45, 1.0, up) : warm * (0.05 + 0.34 * exp(-up * 3.4)) + uDay * 0.05 * up;
  col = mix(far, col, uFrameOn * mix(1.0, uLive, 1.0 - uInside));
  // light caught inside the reeds: thickness tint, a soft glow, dark valleys and a thin highlight on every crown
  col *= vec3(0.90, 0.965, 0.93);
  if (uInside < 0.5) col = col * mix(vec3(1.10, 0.76, 0.44), vec3(0.95, 0.55, 0.30), uReserve) + warm * (0.008 + 0.30 * exp(-up * 3.6)) * uLive;
  float valley = smoothstep(0.86, 1.0, abs(lens)) * fine;
  col *= 1.0 - 0.55 * valley;
  float F = 0.04 + 0.5 * pow(1.0 - abs(V.z), 4.0);
  vec3 lit = uInside > 0.5 ? uDay * 0.35 + warm * 0.16 * exp(-up * 2.0) : uHallGlow * 0.30;
  float crown = exp(-pow((lens - 0.42) / 0.10, 2.0)) * 0.8 + exp(-pow((lens + 0.55) / 0.07, 2.0)) * 0.45;
  col += lit * (F * mix(0.55, crown, fine) + 0.020);
  gl_FragColor = vec4(col, 1.0);
}`;

/** Lightmap baker: one progressive pass. Needs boxesGlsl. */
export const BAKE_VERT = /* glsl */ `
attribute vec3 aP;
attribute vec3 aN;
attribute vec3 aLo;
attribute vec3 aHi;
varying vec3 vP;
varying vec3 vN;
varying vec3 vLo;
varying vec3 vHi;
void main() { vP = aP; vN = aN; vLo = aLo; vHi = aHi; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const BAKE_FRAG = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec3 vLo;
varying vec3 vHi;
uniform sampler2D uPrev;   // running average of this stage
uniform sampler2D uSource; // finished light of the stage before (the light that bounces)
uniform float uSample;
vec3 cosDir(vec3 n, vec2 u) {
  float a = 6.2831853 * u.x, z = sqrt(1.0 - u.y), r = sqrt(u.y);
  vec3 t = abs(n.y) > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), b = cross(n, t);
  return normalize(t * cos(a) * r + b * sin(a) * r + n * z);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 seq(float k) { // low-discrepancy sequence, shifted per texel
  vec2 s = vec2(hash(gl_FragCoord.xy + k * 17.3), hash(gl_FragCoord.yx + k * 31.7 + 5.0));
  return fract(s + (uSample + 1.0) * vec2(0.7548776662, 0.5698402910));
}
void main() {
  vec3 n = normalize(vN), p = clamp(vP, vLo, vHi) + n * 0.012;
  vec4 e = vec4(0.0);
  for (int i = 0; i < NS; i++) {
    vec2 u = seq(float(i));
    vec3 q = vec3(mix(SLOT[i].x, SLOT[i].y, u.x), SLOTY[i].x - 0.004, mix(SLOT[i].z, SLOT[i].w, u.y)), d = q - p;
    float l2 = dot(d, d), l = sqrt(l2); d /= l;
    float cn = dot(n, d);
    if (cn <= 0.0 || d.y <= 0.0) continue;
    // deep narrow gap: a collimated sheet across it, wide along it
    float cross_ = (SLOT[i].y - SLOT[i].x > SLOT[i].w - SLOT[i].z ? d.z : d.x) / d.y;
    float lobe = 5.0 * exp(-cross_ * cross_ / 0.055) + 0.55;
    float gain = SLOTY[i].y * lobe * cn * d.y / max(l2, 0.02) * (SLOT[i].y - SLOT[i].x) * (SLOT[i].w - SLOT[i].z);
    if (gain < 2e-4 || blocked(p, d, l - 0.02)) continue;
    e.r += gain;
  }
  for (int i = 0; i < NP; i++) {
    vec2 u = seq(40.0 + float(i));
    vec3 q = vec3(mix(POOL[i].x, POOL[i].y, u.x), POOLY[i].x + 0.01, mix(POOL[i].z, POOL[i].w, u.y)), d = q - p;
    float l2 = dot(d, d), l = sqrt(l2); d /= l;
    float cn = dot(n, d);
    if (cn <= 0.0 || d.y >= 0.0 || blocked(p, d, l - 0.02)) continue;
    e.g += (0.045 + 0.10 * POOLY[i].z) * cn * -d.y / max(l2, 0.05) * (POOL[i].y - POOL[i].x) * (POOL[i].w - POOL[i].z);
  }
  {
    vec2 u = seq(60.0);
    vec3 q = vec3(mix(GLASS.x, GLASS.y, u.x), mix(-82.0, GLASS.w, u.y), GLASS_T + 0.02), d = q - p;
    float l2 = dot(d, d), l = sqrt(l2); d /= l;
    float cn = dot(n, d);
    if (cn > 0.0 && d.z < 0.0 && !blocked(p, d, l - 0.02)) e.b += 0.085 * cn * -d.z / max(l2, 0.1) * (GLASS.y - GLASS.x) * (GLASS.w + 82.0);
  }
  vec3 bounce = vec3(0.0); float open_ = 0.0;
  for (int k = 0; k < 2; k++) {
    vec3 d = cosDir(n, seq(80.0 + float(k)));
    int id, fc;
    float t = traceRoom(p, d, 60.0, id, fc);
    open_ += clamp(t / 1.4, 0.0, 1.0);
    if (id >= 0) bounce += 0.30 * bakedAt(uSource, id, fc, p + d * t).rgb;
  }
  e.rgb += bounce * 0.5; e.a = open_ * 0.5;
  vec4 prev = texelFetch(uPrev, ivec2(gl_FragCoord.xy), 0);
  gl_FragColor = uSample < 0.5 ? e : mix(prev, e, 1.0 / (uSample + 1.0));
}`;
