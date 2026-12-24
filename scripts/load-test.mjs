// Start-up timings of a built station, first visit and return visit (same browser profile):
//   DEV_URL=http://localhost:5191 node scripts/load-test.mjs [grand|classic] [--rounds=1] [--headed]     (`vite preview`, not the dev server: it keeps nothing)
// Prints: time to "Click to enter", the phases behind it (gm:* measures, src/core/perf.ts), the click's first frame, when frames stay
// under 50 ms, slow frames and fps over the first 15 s, and the memory the page holds.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { BASE, GPU_ARGS } from './lib.mjs';
const hall = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'grand', rounds = Number(process.argv.find((a) => a.startsWith('--rounds='))?.slice(9) ?? 1);
for (let k = 0; k < rounds; k++) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-load-'));
  for (const visit of ['first visit', 'return visit']) {
    const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: !process.argv.includes('--headed'), args: GPU_ARGS, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${BASE}/?hall=${hall}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => document.querySelector('#intro.ready'), undefined, { timeout: 300000, polling: 50 });
    const r = await page.evaluate(() => new Promise((done) => {
      const ready = performance.now(), phases = performance.getEntriesByType('measure').map((m) => `${m.name.slice(3)} ${Math.round(m.duration)}`), programs = window.__meridian.renderer.info.programs.length, d = [];
      let last = performance.now();
      const t0 = last;
      document.querySelector('#intro .prompt').click();
      const tick = () => {
        const n = performance.now(); d.push(n - last); last = n;
        if (n - t0 < 15000) { requestAnimationFrame(tick); return; }
        let at = 0, steady = 0;
        for (const x of d) { at += x; if (x > 50) steady = at; }
        done({ ready, phases, programs, first: d[0], steady, slow: d.filter((x) => x > 50).length, fps: (1000 * d.length) / at });
      };
      requestAnimationFrame(tick);
    }));
    const cdp = await context.newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize, backingStorageSize = 0 } = await cdp.send('Runtime.getHeapUsage');
    console.log(`${hall} ${visit.padEnd(12)} ready ${(r.ready / 1000).toFixed(1)} s | click ${Math.round(r.first)} ms, steady after ${(r.steady / 1000).toFixed(1)} s, ${r.slow} frames over 50 ms, ${r.fps.toFixed(1)} fps | programs ${r.programs}, page ${Math.round((usedSize + backingStorageSize) / 1e6)} MB${errors.length ? ` | ERRORS ${errors.slice(0, 3).join(' / ')}` : ''}`);
    if (r.phases.length) console.log(`    ${r.phases.join(', ')} ms`);
    await context.close();
  }
  fs.rmSync(profile, { recursive: true, force: true });
}
