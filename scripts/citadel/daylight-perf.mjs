// What the running day costs: node scripts/citadel/daylight-perf.mjs [views] [--rounds=120] [--frames=6]   (DEV_URL = a running dev server)
// One page, a virtual clock, frames drawn back to back without vsync: blocks with the day held at an hour and blocks with it running from that hour take turns, so a busy machine weighs on both alike;
// every frame is timed by itself to the last pixel, and the quiet quarter of them compared (other work only ever makes a frame slower).
import { launch, open } from '../lib.mjs';
const args = process.argv.slice(2), num = (n, d) => Number(args.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d), views = (args.find((a) => !a.startsWith('--')) ?? 'lockconcourse,sheltervillage,towerreveal').split(',');
function clock() {
  performance.setResourceTimingBufferSize(6000); let t = 0; const native = window.requestAnimationFrame.bind(window), queue = []; performance.now = () => t; window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  const run = () => { for (const cb of queue.splice(0)) cb(t); }, boot = () => { if (window.__meridian?.ready) { window.__stepFrame = () => { t += 1000 / 60; run(); }; return; } run(); native(boot); }; native(boot); window.__nativeRaf = native;
}
const b = await launch(); let bad = 0;
for (const v of views) {
  const { page, context, errors } = await open(b, `cam=${v}&autostart=1&q=high&hall=grand`, { noHmr: true, init: clock }); await page.waitForFunction(() => window.__stepFrame, undefined, { polling: 50 });
  const r = await page.evaluate(async ([rounds, n]) => {
    const { daylight: d } = await import(performance.getEntriesByType('resource').find((e) => e.name.split('?')[0].endsWith('daylight/state.ts')).name), gl = window.__meridian.renderer.getContext(), px = new Uint8Array(4), now = () => new Event('x').timeStamp, sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    for (let i = 0; i < 240; i++) { window.__stepFrame(); if (i % 4 === 3) await new Promise((g) => window.__nativeRaf(g)); }
    const out = { on: [], off: [] };
    for (let k = 0; k < rounds * 2; k++) {
      const on = (k + (k >> 1)) % 2 === 0; if (on) d.run(16); else { d.stage('noon'); d.stageHour(16); } await new Promise((g) => window.__nativeRaf(g)); window.__stepFrame(); window.__stepFrame(); sync(); const h = d.hour; for (let i = 0; i < n; i++) { const a = now(); window.__stepFrame(); const c = now(); sync(); out[on ? 'on' : 'off'].push([now() - a, c - a]); } if ((d.hour !== h) !== on) throw new Error('the day did not do as told');
    }
    return out;
  }, [num('rounds', 120), num('frames', 6)]);
  const quiet = (a) => { const q = [...a].sort((x, y) => x - y).slice(0, a.length >> 2); return q.reduce((x, y) => x + y, 0) / q.length; }, all = (k, i) => r[k].map((x) => x[i]), diff = quiet(all('on', 0)) - quiet(all('off', 0)), ok = Math.abs(diff) <= 0.3;
  // how far off chance alone puts it: the same sum for shuffled halves of the held frames
  const off = all('off', 0), by = Array.from({ length: 200 }, () => { const m = off.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]), h = m.length >> 1; return Math.abs(quiet(m.slice(0, h)) - quiet(m.slice(h))); }).sort((x, y) => x - y)[190]; if (!ok || errors.length) bad = 1;
  console.log(`${v.padEnd(16)} held ${quiet(off).toFixed(2)} ms  running ${quiet(all('on', 0)).toFixed(2)} ms  difference ${diff.toFixed(3)} ms (chance alone: up to ${by.toFixed(3)})  of it script ${(quiet(all('on', 1)) - quiet(all('off', 1))).toFixed(3)} ms  ${ok ? 'ok' : 'OVER 0.3'}  errors ${errors.length}`); await context.close();
}
await b.close(); process.exit(bad);
