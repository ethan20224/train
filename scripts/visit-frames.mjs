// Frames of an ordinary visit (start screen, click, places reached on foot), on a first and a return visit in the same browser profile:
//   DEV_URL=http://localhost:5191 node scripts/visit-frames.mjs <out dir> [--visits=1] [--hall=classic]
// Same virtual clock as perf-frozen.mjs, so two builds, or the two visits of one build, can be compared with pixel-diff.mjs: the return visit
// takes its geometry and reflections from the store, and the cavern is warmed up after the start screen; neither may show.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { BASE, GPU_ARGS } from './lib.mjs';
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = process.argv[2], hall = arg('hall', 'grand'), visits = Number(arg('visits', 2)), settle = Number(arg('settle', 6000));
/** Feet, and where to look. */
const PLACES = { start: null, hall: [0, 0, 40], rim: [6, 0, 64], threshold: [8, -28, 86], crossing: [10, -71.8, 66], platform: [-20, 0, 130] };
function virtualClock() {
  let t = 0, seed = 1;
  const native = window.requestAnimationFrame.bind(window), queue = [];
  performance.now = () => t; Date.now = () => 1.7e12 + t;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  const step = () => { t += 1000 / 60; for (const cb of queue.splice(0)) cb(t); };
  const boot = () => { if (window.__meridian?.ready) { window.__stepFrame = step; return; } for (const cb of queue.splice(0)) cb(t); native(boot); };
  native(boot); window.__nativeRaf = native;
}
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-visit-'));
for (let v = 1; v <= visits; v++) {
  const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, args: GPU_ARGS, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(virtualClock);
  await page.goto(`${BASE}/?hall=${hall}&q=high`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__stepFrame, undefined, { polling: 100 });
  const dir = path.join(out, `visit${v}`);
  fs.mkdirSync(dir, { recursive: true });
  const steps = (n) => page.evaluate(async (k) => { for (let i = 0; i < k; i++) { window.__stepFrame(); if (i % 2) await new Promise((r) => window.__nativeRaf(r)); } }, n);
  await steps(4);
  await page.waitForTimeout(settle); // workers and the driver work in real time
  await steps(116);
  for (const [name, at] of Object.entries(PLACES)) {
    if (at) await page.evaluate((p) => window.__meridian.feet.set(...p), at);
    await steps(60);
    const url = await page.evaluate(() => { window.__stepFrame(); return document.getElementById('scene').toDataURL('image/png'); });
    fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
  const info = await page.evaluate(() => { const m = window.__meridian; return { programs: m.renderer.info.programs.length, geometries: m.renderer.info.memory.geometries, at: m.feet.toArray().map((x) => +x.toFixed(1)) }; });
  console.log(`visit ${v}`, JSON.stringify(info), errors.length ? `ERRORS ${errors.slice(0, 3).join(' | ')}` : 'no errors');
  await page.waitForTimeout(settle); // let the captures be written down
  await context.close();
}
fs.rmSync(profile, { recursive: true, force: true });
