/**
 * Pattern of a ceiling panel that is the day: opal glass, a little brighter toward its middle, with the colour every other panel has. uv in metres from
 * the panel's middle; the surface's colour gives half its size (x, y) and its brightness (z).
 */
export const DAY_PANEL = 48;
export const PANEL_GLSL = /* glsl */ `
vec3 shDayPanel(vec2 uv, vec3 c) {
  vec2 q = uv / max(c.xy, vec2(0.01)); float e = max(abs(q.x), abs(q.y)), body = 1.0 - 0.3 * smoothstep(0.25, 1.0, e), n = shNoise(uv * 7.0);
  shGlow = uShDay * c.z * (body * (0.97 + 0.06 * n)); shRough = -0.1; return vec3(0.5, 0.49, 0.46); }
`;
