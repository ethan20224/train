// What the Life Plant costs beside places already passed: node scripts/citadel/lifeplant-perf.mjs [--rounds=3] [view ...]   (DEV_URL; 1440 x 900, auto quality)
// The views take turns in one page, so a busy machine slows all of them alike: read the last column.
import { launch, open } from '../lib.mjs';
const args = process.argv.slice(2), rounds = Number(args.find((a) => a.startsWith('--rounds='))?.slice(9) ?? 3), own = args.filter((a) => !a.startsWith('--')), views = own.length ? own : ['library', 'lifehall', 'lifeturbine', 'lockconcourse', 'lifealgae', 'lifecontrol'], browser = await launch(), { page, errors } = await open(browser, 'cam=lifehall&autostart=1&hall=grand', { noHmr: true }), all = Object.fromEntries(views.map((v) => [v, []])), info = {};
for (let r = 0; r <= rounds; r++) for (const v of views) {
  const m = await page.evaluate(async (v) => { const P = await import('/src/core/presets.ts'), w = window.__meridian; P.applyPreset(w.camera, v); const wait = (ms) => new Promise((g) => setTimeout(g, ms)); await wait(3500); const t = []; let was = performance.now(); await new Promise((done) => { const f = (n) => { t.push(n - was); was = n; if (t.length < 90) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); }); t.sort((a, b) => a - b); return { ms: t[Math.floor(t.length / 2)], calls: w.drawCalls, tris: w.triangles, z: w.scene.getObjectByName('metro').userData.getShelterState().refuge.citadel.drawn.join(' ') }; }, v);
  if (r) all[v].push(m.ms); info[v] = m; // the first round only loads
}
const mid = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)], base = mid(all[views[0]]);
for (const v of views) console.log(`${v.padEnd(14)} ${mid(all[v]).toFixed(1).padStart(6)} ms  (best ${Math.min(...all[v]).toFixed(1)})  ${(1000 / mid(all[v])).toFixed(0).padStart(3)} fps  calls ${String(info[v].calls).padStart(4)}  triangles ${info[v].tris.toLocaleString('en-US').padStart(10)}  ${(mid(all[v]) / base).toFixed(2)} x ${views[0]}  ${info[v].z}`);
if (errors.length) console.log(errors.slice(0, 5).join('\n')); await browser.close();
