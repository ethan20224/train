// Views of the Living Cavern from one page load: node scripts/cavern-shots.mjs [--out=dir] [--night|--golden|--drill] [--hall=classic] [--still (no trains: for counting)] [view ...]   (DEV_URL = a running dev server)
// A view is a preset name, or name=x,y,z,tx,ty,tz[,fov] for a free camera. Prints draw calls, triangles and frames per second of each.
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from './lib.mjs';

const args = process.argv.slice(2), flag = (n) => args.includes(`--${n}`), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = path.resolve('shots/cavern', opt('out', 'now'));
const mode = flag('night') ? 'night' : flag('golden') ? 'golden' : 'day';
const views = args.filter((a) => !a.startsWith('--'));
await fs.mkdir(out, { recursive: true });
const browser = await launch();
const { page, errors } = await open(browser, `cam=crossing&autostart=1&debug=${flag('hud') ? 1 : 0}&q=${opt('q', 'high')}&hall=${opt('hall', 'grand')}${flag('still') ? '&timescale=0' : ''}`, { w: Number(opt('w', 1440)), h: Number(opt('h', 900)), noHmr: true });
await page.evaluate(async (mode) => {
  const { dayNight } = await import('/src/metro/dayNight.ts');
  while (dayNight.mode !== mode) dayNight.toggle();
  dayNight.pos = dayNight.target;
}, mode);
if (flag('drill')) {
  const phase = opt('phase', 'sealed');
  await page.evaluate(async (phase) => {
    const { shelter } = await import('/src/world/metro/shelter/control.ts');
    shelter.toggle();
    window.__drill = () => shelter.state.phase === phase;
  }, phase);
  await page.waitForFunction(() => window.__drill(), undefined, { timeout: 200000 });
  await page.waitForTimeout(2500);
}
for (const v of views) {
  const [name, raw] = v.split('=');
  await page.evaluate(async ([name, raw]) => {
    const P = await import('/src/core/presets.ts'), cam = window.__meridian.camera;
    if (raw) {
      const n = raw.split(',').map(Number);
      cam.position.set(n[0], n[1], n[2]); cam.up.set(0, 1, 0); cam.lookAt(n[3], n[4], n[5]); cam.fov = n[6] ?? 60; cam.updateProjectionMatrix();
    } else { cam.fov = 62; cam.updateProjectionMatrix(); P.applyPreset(cam, name); }
  }, [name, raw ?? '']);
  await page.waitForTimeout(Number(opt('wait', 1500)));
  const m = await page.evaluate(() => { const w = window.__meridian; return { fps: w.fps, drawCalls: w.drawCalls, triangles: w.triangles }; });
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log(`${name.padEnd(14)} fps ${m.fps.toFixed(1).padStart(5)}  draw calls ${String(m.drawCalls).padStart(4)}  triangles ${m.triangles.toLocaleString('en-US').padStart(10)}`);
}
if (errors.length) console.log(errors.join('\n').slice(0, 6000));
console.log(`${views.length} views (${mode}), ${errors.length} console / page errors`);
await browser.close();
process.exit(errors.length ? 1 : 0);
