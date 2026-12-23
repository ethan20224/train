// Grand Hall look-dev / evidence harness: one page load, many cameras (hall presets plus detail close-ups).
//   DEV_URL=http://localhost:5191 node scripts/hall-shots.mjs [names] [--out=hall/after] [--extra=q=high] [--perf=4] [--tris]
// Prints draw calls and triangles per view; --perf=N also measures N seconds of uncapped frames per view.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { BASE, GPU_ARGS, open } from './lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const p = `--${n}=`; const a = process.argv.find((x) => x.startsWith(p)); return a ? a.slice(p.length) : d; };
/** Extra framings that are not presets: [position, target, fov]. */
const DETAILS = {
  vault: [[-4, 1.66, 30], [2, 40, 62], 70],
  capital: [[-14.5, 9, 25.5], [-22.6, 18.6, 32], 34],
  chandelier: [[-7, 14, 26], [0, 33, 38], 34],
  clock: [[-4.6, 5.2, 44.6], [0, 6.9, 50], 46],
  frieze: [[-6, 12, 62], [4, 30, 100], 56],
  floor: [[7, 1.66, 24], [-14, 0.4, 52], 62],
  southwall: [[6, 1.66, 60], [-2, 17, 0], 70],
  nave: [[-17, 1.66, 12], [-10, 8, 80], 62],
};
const wanted = (process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'balcony,concourse,kiosk,window,arches,booking').split(',');
const outDir = path.join(root, 'shots', arg('out', 'hall/after'));
const perf = Number(arg('perf', '0'));
await fs.mkdir(outDir, { recursive: true });
const args = perf > 0 ? [...GPU_ARGS, '--disable-frame-rate-limit', '--disable-gpu-vsync'] : GPU_ARGS;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args });
let code = 0;
try {
  const { page, errors } = await open(browser, `cam=balcony&autostart=1&${arg('extra', 'q=high')}`, { noHmr: true });
  page.on('console', (m) => { if (m.type() === 'warning') console.log(`  [warn] ${m.text().slice(0, 300)}`); });
  if (process.argv.includes('--tris')) {
    console.log((await page.evaluate(() => {
      const out = [];
      window.__meridian.scene.traverse((o) => {
        if (!o.isMesh) return;
        for (let p = o; p; p = p.parent) if (!p.visible) return;
        const g = o.geometry, t = ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * (o.isInstancedMesh ? o.count : 1);
        let r = o; while (r.parent && r.parent.type !== 'Scene') r = r.parent;
        out.push([t, `${r.name}/${o.name || o.material?.name}`]);
      });
      return out.sort((a, b) => b[0] - a[0]).slice(0, 45).map(([t, n]) => `${Math.round(t)} ${n}`);
    })).join('\n'));
  }
  for (const name of wanted) {
    await page.evaluate(async ({ name, d }) => {
      const cam = window.__meridian.camera;
      if (d) { cam.position.set(...d[0]); cam.fov = d[2]; cam.updateProjectionMatrix(); cam.lookAt(...d[1]); }
      else { const m = await import('/src/core/presets.ts'); const p = m.PRESETS[name]; cam.position.set(...p.position); cam.fov = p.fov ?? 62; cam.updateProjectionMatrix(); cam.lookAt(...p.target); }
      cam.updateMatrixWorld(true);
    }, { name, d: DETAILS[name] ?? null });
    await page.waitForTimeout(1500);
    let line = '';
    if (perf > 0) {
      const ms = await page.evaluate((secs) => new Promise((res) => { const d = []; let last = performance.now(); const t0 = last; const f = (t) => { d.push(t - last); last = t; if (t - t0 < secs * 1000) requestAnimationFrame(f); else { d.shift(); d.sort((a, b) => a - b); res([d[d.length >> 1], d[Math.floor(d.length * 0.1)]]); } }; requestAnimationFrame(f); }), perf);
      line = `  median ${ms[0].toFixed(1)} ms  p10 ${ms[1].toFixed(1)} ms`;
    }
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
    const m = await page.evaluate(() => ({ c: window.__meridian.drawCalls, t: window.__meridian.triangles }));
    console.log(`${name.padEnd(12)} calls ${String(m.c).padStart(4)}  tris ${(m.t / 1e6).toFixed(2)}M${line}`);
  }
  for (const e of new Set(errors)) { console.log(e.slice(0, 1500)); code = 1; }
  console.log(`${BASE}: ${errors.length} console errors`);
} finally {
  await browser.close();
}
process.exit(code);
