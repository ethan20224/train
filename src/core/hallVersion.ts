/**
 * Which station this page load builds: `?hall=classic` is the 1910 original hall with the original Crossing cavern, `?hall=grand` (the
 * default, also for autostart and camera presets) the restored hall with the Living Cavern. Fixed for the life of the page: the start screen switches by reloading with the other value, so only one
 * hall is ever in memory. Geometry people can touch is the same in both; navigation does not read this. Dependency-free (layout.ts and the
 * Node tests import it).
 */
export const HALL_VERSIONS = ['classic', 'grand'] as const;
export type HallVersion = (typeof HALL_VERSIONS)[number];

export function parseHallVersion(search: string): HallVersion {
  return new URLSearchParams(search).get('hall') === 'classic' ? 'classic' : 'grand';
}
export const hallVersion: HallVersion = parseHallVersion((globalThis as { location?: { search?: string } }).location?.search ?? '');

/** The same page address with the other hall selected; every other parameter is kept. */
export function hallUrl(href: string, version: HallVersion): string {
  const u = new URL(href);
  u.searchParams.set('hall', version);
  return u.toString();
}
