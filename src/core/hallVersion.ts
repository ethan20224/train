/**
 * Which station this page load builds: `?hall=classic` is the 1910 original hall with the original Crossing cavern, `?hall=grand` (the
 * default, also for autostart and camera presets) the restored hall with the Living Cavern. Fixed for the life of the page: the start screen switches by reloading with the other value, so only one
 * hall is ever in memory. Geometry people can touch is the same in both but for one walk: the canopy walk's west arm (CANOPY_WALK
 * in layoutMetro.ts) exists only with the Living Cavern, for the eye and for navigation alike. Dependency-free (layout.ts and the
 * Node tests import it).
 */
export const HALL_VERSIONS = ['classic', 'grand'] as const;
export type HallVersion = (typeof HALL_VERSIONS)[number];

export function parseHallVersion(search: string): HallVersion {
  return new URLSearchParams(search).get('hall') === 'classic' ? 'classic' : 'grand';
}
const here = globalThis as { location?: { search?: string }; name?: string; document?: unknown };
/** A worker has no page address: the farm's (core/farm) carry the choice in their name. */
export const hallVersion: HallVersion = parseHallVersion((here.document === undefined && here.name?.startsWith('farm?') ? here.name.slice(4) : here.location?.search) ?? '');

/** The same page address with the other hall selected; every other parameter is kept. */
export function hallUrl(href: string, version: HallVersion): string {
  const u = new URL(href);
  u.searchParams.set('hall', version);
  return u.toString();
}
