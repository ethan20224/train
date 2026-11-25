// Ad-hoc Flagship look-dev views: node scripts/flagship/look.mjs <out-dir> <name>=<px,py,pz:tx,ty,tz[:fov]>[;js] ...
// Loads ?cam=flagshipside (fixed camera), then for each view moves the camera, optionally runs js (window.__meridian as m), waits, saves PNG.
import path from 'node:path';
import { launch, open } from '../lib.mjs';
const [outDir, ...views] = process.argv.slice(2);
const browser = await launch();
const { page, context, errors } = await open(browser, 'cam=flagshipside&autostart=1&q=high', { noHmr: true });
for (const v of views) {
  const eq = v.indexOf('=');
  const name = v.slice(0, eq);
  const rest = v.slice(eq + 1);
  const sc = rest.indexOf(';');
  const spec = sc < 0 ? rest : rest.slice(0, sc);
  const js = sc < 0 ? '' : rest.slice(sc + 1);
  const [p, t, fov] = spec.split(':');
  await page.evaluate(({ p, t, fov, js }) => {
    const m = window.__meridian;
    const c = m.camera;
    c.position.set(...p.split(',').map(Number));
    c.lookAt(...t.split(',').map(Number));
    if (fov) { c.fov = Number(fov); c.updateProjectionMatrix(); }
    if (js) new Function('m', js)(m);
  }, { p, t, fov, js });
  await page.waitForTimeout(1800);
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file });
  const s = await page.evaluate(() => ({ fps: window.__meridian.fps, calls: window.__meridian.drawCalls, tris: window.__meridian.triangles }));
  console.log(`${name}: fps ${s.fps?.toFixed?.(1)} calls ${s.calls} tris ${s.tris} -> ${file}`);
}
if (errors.length) console.log('errors:', errors.join(' | '));
await context.close();
await browser.close();
