// The refuge, room by room, from one page load: node scripts/bunker-shots.mjs [--hall=classic] [preset ...]   (DEV_URL = a running dev server)
// Without names: every tile of the contact sheet, shots/bunker/_sheet.png (--sheet-only puts it together again from the tiles). A view is a preset name, or name=x,y,z,tx,ty,tz[,fov].
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from './lib.mjs';
const SHEET = [
  ['sheltercommand', 'Command centre: the city and its railways on the plotting table, wall of gauges'], ['sheltercommandwide', 'Command centre: periscope, telephone exchange, logbooks'], ['shelterradio', 'Radio room'], ['shelterstreet', 'Main street'],
  ['shelterairlock', 'Decontamination airlock'], ['sheltercanteen', 'Canteen'], ['shelterkitchen', 'Kitchen'], ['shelterstores', 'Stores'],
  ['shelterdorm', 'Dormitory 1'], ['shelterfamilies', 'Dormitory 2: family bays'], ['shelterschool', 'School and family room'], ['shelterquiet', 'Quiet room'],
  ['sheltergym', 'Gym'], ['shelterinfirmary', 'Infirmary'], ['shelterwash', 'Showers'], ['shelterlaundry', 'Laundry'],
  ['shelterworkshop', 'Workshop'], ['sheltergenerator', 'Generator hall: Agnes and Bertha'], ['sheltertanks', 'Water from the hot spring'], ['shelterplant', 'Air plant'],
  ['sheltergarden', 'The garden: hydroponic farm'], ['shelterdeepway', 'The Deep Way, from the gallery to the refuge'], ['shelterdrill', 'Drill, sealed and amber: cots down on main street', true], ['shelterdoor', 'Drill, sealed and amber: the hidden door from the garden', true],
];
const args = process.argv.slice(2), only = args.filter((a) => !a.startsWith('--')), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = path.resolve(opt('out', 'shots/bunker')), views = only.length ? only.map((v) => [v, v, args.includes('--drill')]) : SHEET;
await fs.mkdir(out, { recursive: true });
async function contactSheet(files) {
  const b = await launch(), sheet = await b.newPage({ viewport: { width: 1920, height: 100 } });
  sheet.setDefaultTimeout(180000);
  const cells = await Promise.all(files.map(async ([f, label]) => `<figure><img src="data:image/png;base64,${(await fs.readFile(f)).toString('base64')}"><figcaption>${label}</figcaption></figure>`));
  await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;background:#111}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:4px 9px;font:12px Helvetica;color:#fff;background:#000a}</style>${cells.join('')}`);
  await sheet.waitForTimeout(800);
  await sheet.screenshot({ path: path.join(out, '_sheet.png'), fullPage: true });
  await b.close();
}
if (args.includes('--sheet-only')) { await contactSheet(SHEET.map(([n, l]) => [path.join(out, `${n}.png`), l])); process.exit(0); }
const browser = await launch(), t0 = Date.now();
const { page, errors } = await open(browser, `cam=shelterstreet&autostart=1&q=${opt('q', 'high')}&hall=${opt('hall', 'grand')}${opt('time') ? `&${opt('time')}=1` : ''}`, { w: 1440, h: 900, noHmr: true });
console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const files = []; let drill = false;
for (const [view, label, wantDrill] of views) {
  if (wantDrill && !drill) {
    drill = true;
    await page.evaluate(async () => { const { shelter } = await import('/src/world/metro/shelter/control.ts'); shelter.toggle(); window.__sealed = () => shelter.state.phase === 'sealed'; });
    await page.waitForFunction(() => window.__sealed(), undefined, { timeout: 400000, polling: 500 });
  }
  const [name, raw] = view.split('=');
  await page.evaluate(async ([name, raw]) => {
    const P = await import('/src/core/presets.ts'), cam = window.__meridian.camera;
    if (raw) { const n = raw.split(',').map(Number); cam.position.set(n[0], n[1], n[2]); cam.up.set(0, 1, 0); cam.lookAt(n[3], n[4], n[5]); cam.fov = n[6] ?? 68; cam.updateProjectionMatrix(); } else P.applyPreset(cam, name);
  }, [name, raw ?? '']);
  await page.waitForTimeout(Number(opt('wait', 1600)));
  const m = await page.evaluate(() => { const w = window.__meridian, r = w.scene.getObjectByName('metro').userData.getShelterState().refuge; return { fps: w.fps, calls: w.drawCalls, tris: w.triangles, drawn: r.drawn.length, built: r.built }; });
  const file = path.join(out, `${name}.png`);
  await page.screenshot({ path: file }); files.push([file, label]);
  console.log(`${name.padEnd(20)} fps ${m.fps.toFixed(0).padStart(4)}  calls ${String(m.calls).padStart(4)}  triangles ${m.tris.toLocaleString('en-US').padStart(10)}  pieces drawn ${m.drawn}${m.built ? '' : '  NOT BUILT'}`);
}
if (errors.length) console.log(errors.join('\n').slice(0, 5000));
console.log(`${files.length} views, ${errors.length} console / page errors`);
await browser.close();
if (!only.length || args.includes('--sheet')) await contactSheet(files);
process.exit(errors.length ? 1 : 0);
