// The citadel from fixed cameras, one page load: node scripts/citadel-shots.mjs [--out=dir] [--day=morning|noon|evening] [--drill] [--wait=ms] [--dpr=1] [preset | name=x,y,z,tx,ty,tz[,fov] ...]   (DEV_URL = a running dev server)
// Without names: every view of the Great Lock and the garden tunnel, in order, and a labelled contact sheet of them (_sheet.png). --sheet-only puts the sheet together again.
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from './lib.mjs';
export const VIEWS = [
  ['tunnelhead', 'Garden Tunnel 1: inside the hidden garden door, the old airlock'], ['tunnelexitonly', 'Old way to Main Street: exit only, with its sign'], ['tunnelbend', 'Garden Tunnel 2: sage tile, ferns, the line running ahead'], ['tunnelup', 'Garden Tunnel 3: up into the light'],
  ['locklanding', 'Great Lock: arriving out of the floor from the garden'], ['lockbalcony', 'Great Lock: arriving from the Deep Way, on the balcony'], ['lockouter', 'Door 1: the outer blast door, open'], ['lockdirty', 'Stage 1, dirty zone: boots, coat, bag'],
  ['lockscanred', 'Stage 2: the arch says no, and the board says why'], ['lockscangreen', 'Stage 2: the arch says yes'], ['lockair', 'Stage 3: air shower running'], ['lockshower', 'Stage 4: warm showers running'],
  ['lockdress', 'Stage 5: clean dressing room'], ['lockinner', 'Door 6: the inner pressure door, open'], ['lockconcourse', 'Clean concourse, from the Main Street arch'], ['lockglass', 'The whole line through the glass'],
  ['lockstreet', 'From Main Street through its new arch'], ['locknook', 'An alcove looking over the hall'], ['lockmorning=66.2,-70.06,40.7,92,-68.56,43,80', 'Daylight hook: Morning', 'morning'], ['lockevening=66.2,-70.06,40.7,92,-68.56,43,80', 'Daylight hook: Evening', 'evening'],
  ['lockdrill', 'Drill: the day out, amber up', 'noon', true],
];
const args = process.argv.slice(2), only = args.filter((a) => !a.startsWith('--')), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = path.resolve(opt('out', 'shots/citadel')), list = only.length ? only.map((v) => [v, v, opt('day', 'noon'), args.includes('--drill')]) : VIEWS; await fs.mkdir(out, { recursive: true });
const file = (v) => path.join(out, `${v.split('=')[0]}.png`);
async function sheet(to, title) {
  const b = await launch(), page = await b.newPage({ viewport: { width: 2560, height: 100 } }); page.setDefaultTimeout(180000);
  const cells = await Promise.all(list.map(async ([v, l], i) => `<figure><img src="data:image/png;base64,${(await fs.readFile(file(v))).toString('base64')}"><figcaption><b>${i + 1}</b> ${l}</figcaption></figure>`));
  await page.setContent(`<style>body{margin:0;padding:10px;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;background:#141512;font-family:Helvetica}h1{grid-column:1/-1;margin:6px 4px;font-size:26px;font-weight:500;color:#e8e2d0}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:6px 12px;font-size:16px;color:#fff;background:#000b}figcaption b{color:#cfe0b8;margin-right:6px}</style><h1>${title}</h1>${cells.join('')}`);
  await page.waitForTimeout(1500); await page.screenshot({ path: to, fullPage: true }); await b.close(); console.log(to);
}
const SHEET = [opt('sheet', path.join(out, '_sheet.png')), 'Meridian Deep, Restored \u00b7 The Great Lock and the Garden Tunnel'];
if (args.includes('--sheet-only')) { await sheet(...SHEET); process.exit(0); }
const browser = await launch(), t0 = Date.now(), { page, errors } = await open(browser, `cam=lockconcourse&autostart=1&q=${opt('q', 'high')}&hall=grand`, { w: 1440, h: 900, dpr: Number(opt('dpr', 1)), noHmr: true });
console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(0)} s`); let drill = false;
for (const [v, , day = 'noon', sealed] of list) {
  if (sealed && !drill) { drill = true; await page.evaluate(async () => { const { shelter } = await import('/src/world/metro/shelter/control.ts'); shelter.toggle(); window.__sealed = () => shelter.state.phase === 'sealed'; }); await page.waitForFunction(() => window.__sealed(), undefined, { timeout: 400000, polling: 500 }); }
  const [name, raw] = v.split('=');
  await page.evaluate(async ([name, raw, day]) => {
    const P = await import('/src/core/presets.ts'), S = await import('/src/world/metro/shelter/citadel/stage.ts'), D = await import('/src/world/metro/shelter/daylight/state.ts'), cam = window.__meridian.camera; S.stageView(raw ? 'lockconcourse' : name); D.daylight.stage(day);
    if (raw) { const n = raw.split(',').map(Number); cam.position.set(n[0], n[1], n[2]); cam.up.set(0, 1, 0); cam.lookAt(n[3], n[4], n[5]); cam.fov = n[6] ?? 72; cam.updateProjectionMatrix(); } else P.applyPreset(cam, name);
  }, [name, raw ?? '', day]);
  await page.waitForFunction(() => { const r = window.__meridian.scene.getObjectByName('metro').userData.getShelterState().refuge; return r.built && r.citadel.built.includes('lock') && r.citadel.built.includes('tunnel'); }, undefined, { timeout: 90000 });
  await page.waitForTimeout(Number(opt('wait', 2200)));
  const m = await page.evaluate(() => { const w = window.__meridian, r = w.scene.getObjectByName('metro').userData.getShelterState().refuge; return { fps: w.fps, calls: w.drawCalls, tris: w.triangles, place: r.place, n: r.drawn.length, z: r.citadel.drawn.join(' ') }; });
  await page.screenshot({ path: file(v) }); console.log(`${name.padEnd(16)} fps ${m.fps.toFixed(0).padStart(4)}  calls ${String(m.calls).padStart(4)}  triangles ${m.tris.toLocaleString('en-US').padStart(10)}  in ${m.place}  refuge pieces ${m.n}  spaces: ${m.z}`);
}
if (errors.length) console.log(errors.join('\n').slice(0, 6000)); await browser.close(); if (!only.length) await sheet(...SHEET); process.exit(errors.length ? 1 : 0);
