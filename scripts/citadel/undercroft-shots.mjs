// The Undercroft from fixed cameras, one page load: node scripts/citadel/undercroft-shots.mjs [--out=dir] [--q=high] [--wait=ms] [--dpr=1] [--sheet=file.png] [preset[@morning|noon|evening|drill] | name=x,y,z,tx,ty,tz[,fov][@hour] ...]   (DEV_URL = a running dev server)
// Without names: every view, the hero view at each hour and in a drill, and one labelled contact sheet of them. y in a raw view is over the piazza.
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch } from '../lib.mjs';
import { openLong as open } from './undercroft-open.mjs';
const VIEWS = [
  ['croftarch', 'Out of the dark arch from the Great Lock'], ['croftview', 'The hero view, noon'], ['croftview@morning', 'Morning'], ['croftview@evening', 'Evening'], ['croftpiazza', 'On the piazza'], ['croftfountain', 'The fountain, fed by the hot spring'], ['croftclock', 'The clock tower'], ['croftmarket', 'The market'],
  ['croftterrace', 'Along the first terrace'], ['crofthigh', 'From the top terrace'], ['croftnook', 'In a nook over the market'], ['crofthome', 'A front door, its curtain half drawn'], ['croftview@drill', 'A drill: the day goes out, the lanterns stay'],
];
const args = process.argv.slice(2), only = args.filter((a) => !a.startsWith('--')), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d, out = path.resolve(opt('out', 'shots/undercroft')), list = only.length ? only.map((v) => [v, v]) : VIEWS, file = (v) => path.join(out, `${v.split('=')[0].replace('@', '-')}${v.includes('=') && v.includes('@') ? `-${v.split('@')[1]}` : ''}.png`); await fs.mkdir(out, { recursive: true });
const browser = await launch(), { page, errors } = await open(browser, `cam=croftview&autostart=1&q=${opt('q', 'high')}&hall=grand`, { w: 1440, h: 900, dpr: Number(opt('dpr', 1)), noHmr: true });
const built = () => page.waitForFunction(() => { const r = window.__meridian.scene.getObjectByName('metro').userData.getShelterState().refuge; return r.built && r.citadel.built.includes('cave') && r.citadel.built.includes('lock'); }, undefined, { timeout: 600000, polling: 300 }); await built();
let drill = false;
for (const [v] of list) {
  const [spec, day = 'noon'] = v.split('@'), [name, raw] = spec.split('=');
  if ((day === 'drill') !== drill) { drill = !drill; await page.evaluate(async () => { const { shelter } = await import('/src/world/metro/shelter/control.ts'); shelter.toggle(); window.__amber = () => shelter.state.amber01; }); await page.waitForFunction((d) => (d ? window.__amber() > 0.98 : window.__amber() < 0.02), drill, { timeout: 400000, polling: 500 }); }
  await page.evaluate(async ([name, raw, day]) => {
    const C = await import('/src/core/presets.ts'), D = await import('/src/world/metro/shelter/daylight/state.ts'), U = await import('/src/world/metro/shelter/undercroft/plan.ts'), cam = window.__meridian.camera; D.daylight.stage(day === 'drill' ? 'noon' : day);
    if (raw) { const n = raw.split(',').map(Number); cam.position.set(n[0], U.P + n[1], n[2]); cam.up.set(0, 1, 0); cam.lookAt(n[3], U.P + n[4], n[5]); cam.fov = n[6] ?? 72; cam.updateProjectionMatrix(); } else C.applyPreset(cam, name);
  }, [name, raw ?? '', day]);
  await built(); await page.waitForTimeout(Number(opt('wait', 1800)));
  const m = await page.evaluate(() => { const w = window.__meridian, r = w.scene.getObjectByName('metro').userData.getShelterState().refuge; return { fps: w.fps, calls: w.drawCalls, tris: w.triangles, z: r.citadel.drawn.join(' ') }; });
  await page.screenshot({ path: file(v) }); console.log(`${v.slice(0, 26).padEnd(26)} fps ${m.fps.toFixed(0).padStart(4)}  calls ${String(m.calls).padStart(4)}  triangles ${m.tris.toLocaleString('en-US').padStart(10)}  spaces: ${m.z}`);
}
if (errors.length) console.log(errors.join('\n').slice(0, 6000));
if (!only.length || opt('sheet', '')) {
  const to = path.resolve(opt('sheet', path.join(out, '_sheet.png'))), p = await browser.newPage({ viewport: { width: 2560, height: 100 } }); p.setDefaultTimeout(180000); const cells = await Promise.all(list.map(async ([v, l], i) => `<figure><img src="data:image/png;base64,${(await fs.readFile(file(v))).toString('base64')}"><figcaption><b>${i + 1}</b> ${l}</figcaption></figure>`));
  await p.setContent(`<style>body{margin:0;padding:10px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;background:#141210;font-family:Helvetica}h1{grid-column:1/-1;margin:6px 4px;font-size:26px;font-weight:500;color:#ecdfc6}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:6px 12px;font-size:16px;color:#fff;background:#000b}figcaption b{color:#e8b266;margin-right:6px}</style><h1>Meridian Deep, Restored &middot; The Undercroft</h1>${cells.join('')}`); await p.waitForTimeout(1500); await p.screenshot({ path: to, fullPage: true }); console.log(to);
}
await browser.close(); process.exit(errors.length ? 1 : 0);
