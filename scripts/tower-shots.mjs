// The dorm tower from fixed cameras, one page load a version and time of day: node scripts/tower-shots.mjs [--hall=classic] [--time=night|golden] [--out=dir] [--wait=ms] [preset | name=x,y,z,tx,ty,tz[,fov] ...]   (DEV_URL = a running dev server)
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from './lib.mjs';
const args = process.argv.slice(2), views = args.filter((a) => !a.startsWith('--')), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = path.resolve(opt('out', 'shots/dorm-tower')); await fs.mkdir(out, { recursive: true });
const browser = await launch(), t0 = Date.now(), first = views[0].split('=')[0];
const { page, errors } = await open(browser, `cam=${views[0].includes('=') ? 'towerreveal' : first}&autostart=1&q=${opt('q', 'high')}&hall=${opt('hall', 'grand')}${opt('time') ? `&${opt('time')}=1` : ''}`, { w: 1440, h: 900, noHmr: true });
console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const v of views) {
  const [name, raw] = v.split('=');
  await page.evaluate(async ([name, raw]) => { const P = await import('/src/core/presets.ts'), cam = window.__meridian.camera; if (raw) { const n = raw.split(',').map(Number); cam.position.set(n[0], n[1], n[2]); cam.up.set(0, 1, 0); cam.lookAt(n[3], n[4], n[5]); cam.fov = n[6] ?? 72; cam.updateProjectionMatrix(); } else { P.applyPreset(cam, name); window.__meridian.scene.getObjectByName('metro').userData.stageTrainsForPreset?.(name); } }, [name, raw ?? '']);
  await page.waitForTimeout(Number(opt('wait', 1500)));
  const m = await page.evaluate(() => { const w = window.__meridian, r = w.scene.getObjectByName('metro').userData.getShelterState().refuge; return { fps: w.fps, calls: w.drawCalls, tris: w.triangles, t: r.tower, place: r.place, n: r.drawn.join(' ') }; });
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log(`${name.padEnd(20)} fps ${m.fps.toFixed(0).padStart(4)}  calls ${String(m.calls).padStart(4)}  triangles ${m.tris.toLocaleString('en-US').padStart(10)}  in ${m.place}  bays ${m.t.bays} close ${m.t.close}  drawn: ${m.n}`);
}
if (errors.length) console.log(errors.join('\n').slice(0, 6000));
await browser.close(); process.exit(errors.length ? 1 : 0);
