// The Long Store from fixed cameras, one page load: node scripts/citadel/store-shots.mjs [--out=dir] [--sheet=file] [--day=morning|noon|evening] [--wait=ms] [preset | name=x,y,z,tx,ty,tz[,fov] ...]   (DEV_URL = a running dev server)
// Without names: all eight views and a labelled contact sheet. Heights in name=... are over the store's floor.
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from '../lib.mjs';
const VIEWS = [['storegate', 'Through the goods gate'], ['storehall', 'The whole length, from the gate'], ['storeaisle', 'Down the main aisle'], ['storedesk', 'The quartermaster\u2019s corner'], ['storeboard', 'The stock board'], ['storecrane', 'The crane over the racks'], ['storedoors', 'STORE 2 and STORE 3, sealed'], ['storeback', 'Back toward the gate']];
const args = process.argv.slice(2), only = args.filter((a) => !a.startsWith('--')), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d, out = path.resolve(opt('out', 'shots/store')), list = only.length ? only.map((v) => [v, v]) : VIEWS;
await fs.mkdir(out, { recursive: true }); const file = (v) => path.join(out, `${v.split('=')[0]}.png`), browser = await launch(), { page, errors } = await open(browser, `cam=storehall&autostart=1&q=${opt('q', 'high')}&hall=grand`, { w: 1440, h: 900, noHmr: true });
for (const [v] of list) {
  const [name, raw] = v.split('=');
  await page.evaluate(async ([name, raw, day]) => {
    const P = await import('/src/core/presets.ts'), D = await import('/src/world/metro/shelter/daylight/state.ts'), { S } = await import('/src/world/metro/shelter/store/plan.ts'), cam = window.__meridian.camera; D.daylight.stage(day);
    if (raw) { const n = raw.split(',').map(Number); cam.position.set(n[0], S.y + n[1], n[2]); cam.up.set(0, 1, 0); cam.lookAt(n[3], S.y + n[4], n[5]); cam.fov = n[6] ?? 72; cam.updateProjectionMatrix(); } else P.applyPreset(cam, name);
  }, [name, raw ?? '', opt('day', 'noon')]);
  await page.waitForFunction(() => window.__meridian.scene.getObjectByName('metro').userData.getShelterState().refuge.citadel.built.includes('store'), undefined, { timeout: 90000 }); await page.waitForTimeout(Number(opt('wait', 1800)));
  const m = await page.evaluate(() => { const w = window.__meridian; return { fps: w.fps, calls: w.drawCalls, tris: w.triangles, z: w.scene.getObjectByName('metro').userData.getShelterState().refuge.citadel.drawn.join(' ') }; });
  await page.screenshot({ path: file(v) }); console.log(`${name.padEnd(12)} fps ${m.fps.toFixed(0).padStart(4)}  calls ${String(m.calls).padStart(4)}  triangles ${m.tris.toLocaleString('en-US').padStart(10)}  spaces: ${m.z}`);
}
if (errors.length) console.log(errors.join('\n').slice(0, 5000)); await browser.close();
if (!only.length) {
  const b = await launch(), p = await b.newPage({ viewport: { width: 2560, height: 100 } }); p.setDefaultTimeout(180000);
  const cells = await Promise.all(list.map(async ([v, l], i) => `<figure><img src="data:image/png;base64,${(await fs.readFile(file(v))).toString('base64')}"><figcaption><b>${i + 1}</b> ${v} \u00b7 ${l}</figcaption></figure>`));
  await p.setContent(`<style>body{margin:0;padding:10px;display:grid;grid-template-columns:repeat(2,1fr);gap:8px;background:#141512;font-family:Helvetica}h1{grid-column:1/-1;margin:6px 4px;font-size:26px;font-weight:500;color:#e8e2d0}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:6px 12px;font-size:18px;color:#fff;background:#000b}figcaption b{color:#e3b95a;margin-right:6px}</style><h1>Meridian Deep, Restored \u00b7 The Long Store</h1>${cells.join('')}`);
  await p.waitForTimeout(1200); const to = opt('sheet', path.join(out, '_sheet.png')); await p.screenshot({ path: to, fullPage: true }); await b.close(); console.log(to);
}
process.exit(errors.length ? 1 : 0);
