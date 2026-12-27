/**
 * Pattern of a ceiling panel that is the day: opal glass, a little brighter toward its middle, with the colour every other panel has. uv in metres from
 * the panel's middle; the surface's colour gives half its size (x, y) and its brightness (z). The lower the indoor sun (less blue in its light), the more
 * the glass keeps to its middle, and the deeper its rim.
 */
export const DAY_PANEL = 48;
export const PANEL_GLSL = /* glsl */ `
vec3 shDayPanel(vec2 uv, vec3 c) {
  vec2 q = uv / max(c.xy, vec2(0.01)); float e = max(abs(q.x), abs(q.y)), rim = smoothstep(0.25, 1.0, e), low = clamp(1.0 - uShDay.b / max(uShDay.r, 0.001), 0.0, 1.0), n = shNoise(uv * 7.0);
  shGlow = uShDay * c.z * ((1.0 - 0.3 * rim) * (0.97 + 0.06 * n)) * mix(vec3(1.0), vec3(0.8, 0.55, 0.4), low * rim); shRough = -0.1; return vec3(0.5, 0.49, 0.46); }
`;
