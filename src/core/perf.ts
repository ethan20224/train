/**
 * Startup phases on the browser's performance timeline: each `phase(name)` closes the stretch since the previous one as a `gm:<name>`
 * measure (scripts/load-test.mjs prints them; they also show in a DevTools trace).
 */
let last = 0;
export function phase(name: string): void {
  const now = performance.now();
  performance.measure(`gm:${name}`, { start: Math.min(last, now), end: now });
  last = now;
}
