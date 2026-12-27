import type { RigMore } from '../light';
import { LODGE } from '../lodge/patterns';
import { LOCK_GLSL, lockUniforms } from '../greatLock/patterns';
import { LIFE_GLSL, LIFE_UNIFORMS } from '../lifePlant/patterns';
import { STORE_GLSL, STORE_UNIFORMS } from '../store/patterns';
import { CAVE_GLSL, CAVE_UNIFORMS } from '../undercroft/patterns';

/** One material for all of the citadel: the refuge's surfaces (lodge/patterns.ts) and each space's own, ten numbers to a space from 70 up. */
export const CITADEL_MORE: RigMore = {
  key: '|citadel', lamps: 12, day: LODGE.day!, uniforms: { ...LODGE.uniforms, ...lockUniforms, ...LIFE_UNIFORMS, ...CAVE_UNIFORMS, ...STORE_UNIFORMS },
  glsl: `${LODGE.glsl.replace('vec3 shMore(', 'vec3 shRefuge(')}
${LOCK_GLSL}${LIFE_GLSL}${CAVE_GLSL}${STORE_GLSL}
vec3 shMore(int id, vec2 uv, vec3 c) {
  if (id < 70) return shRefuge(id, uv, c); if (id < 80) return shLock(id, uv, c); if (id < 90) return shLife(id, uv, c); if (id < 100) return shCave(id, uv, c); if (id >= 110) return shTrap(id, uv, c); return shStore(id, uv, c); }`,
};
