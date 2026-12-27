// The districts of the Restored refuge from one page load: node scripts/citadel/districts-shots.mjs [--out=dir] [--day=morning|noon|evening] [--drill] [--sheet=file.png] [--wait=ms] [preset | name=x,y,z,tx,ty,tz[,fov] ...]   (DEV_URL = a running dev server)
// Without names: one view per district and a labelled contact sheet of them. --sheet-only puts the sheet together again; --hall=classic for the other station.
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from '../lib.mjs';
export const VIEWS = [
  ['distmain', 'Main Street: lime plaster under brick ribs, toward the Great Lock'], ['distsquare', 'Main Street: the square under its dome'], ['distcross', 'Cross Street'], ['distkitchen', 'Kitchens: the range under its copper hood'],
  ['distcommand', 'Command: the plotting table under a coffered ceiling'], ['distworks', 'Works: Agnes and Bertha'], ['disthomes', 'Homes: bunks 1'], ['distlane', 'Homes: Lamp Lane'],
  ['distcare', 'Care: the infirmary, cedar and pale plaster'], ['distgarden', 'The garden: rock vault, and the old lemon tree at its end'], ['disteast', 'East Street, toward the vault'], ['distnook', 'The window seat on Main Street, looking at the square'],
];
const args = process.argv.slice(2), only = args.filter((a) => !a.startsWith('--')), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = path.resolve(opt('out', 'shots/districts')), list = only.length ? only.map((v) => [v, v.split('=')[0]]) : VIEWS, file = (v) => path.join(out, `${v.split('=')[0]}.png`); await fs.mkdir(out, { recursive: true });
async function sheet(to) {
  const n = Number(opt('cols', 3)), b = await launch(), page = await b.newPage({ viewport: { width: 2560, height: 100 } }); page.setDefaultTimeout(180000);
  const cells = await Promise.all(list.map(async ([v, l], i) => `<figure><img src="data:image/png;base64,${(await fs.readFile(file(v))).toString('base64')}"><figcaption><b>${i + 1}</b> ${l}</figcaption></figure>`));
  await page.setContent(`<style>body{margin:0;padding:10px;display:grid;grid-template-columns:repeat(${n},1fr);gap:8px;background:#141512;font-family:Helvetica}h1{grid-column:1/-1;margin:6px 4px;font-size:26px;font-weight:500;color:#e8e2d0}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:6px 12px;font-size:17px;color:#fff;background:#000b}figcaption b{color:#cfe0b8;margin-right:6px}</style><h1>Meridian Deep, Restored \u00b7 ${opt('title', 'Districts, curves and nooks')}</h1>${cells.join('')}`);
  await page.waitForTimeout(1200); await page.screenshot({ path: to, fullPage: true }); await b.close(); console.log(to);
}
const SHEET = path.resolve(opt('sheet', path.join(out, '_sheet.png')));
if (args.includes('--sheet-only')) { await sheet(SHEET); process.exit(0); }
const browser = await launch(), { page, errors } = await open(browser, `cam=distmain&autostart=1&q=${opt('q', 'high')}&hall=${opt('hall', 'grand')}`, { w: 1440, h: 900, dpr: Number(opt('dpr', 1)), noHmr: true });
await page.waitForFunction(() => window.__meridian.scene.getObjectByName('metro').userData.getShelterState().refuge.built, undefined, { timeout: 180000 });
if (args.includes('--drill')) { await page.evaluate(async () => { const { shelter } = await import('/src/world/metro/shelter/control.ts'); shelter.toggle(); window.__sealed = () => shelter.state.phase === 'sealed'; }); await page.waitForFunction(() => window.__sealed(), undefined, { timeout: 400000, polling: 500 }); }
for (const [v] of list) {
  const [name, raw] = v.split('=');
  await page.evaluate(async ([name, raw, day]) => {
    const P = await import('/src/core/presets.ts'), D = await import('/src/world/metro/shelter/daylight/state.ts'), cam = window.__meridian.camera; if (day) D.daylight.stage(day);
    if (raw) { const n = raw.split(',').map(Number); cam.position.set(n[0], n[1], n[2]); cam.up.set(0, 1, 0); cam.lookAt(n[3], n[4], n[5]); cam.fov = n[6] ?? 74; cam.updateProjectionMatrix(); } else P.applyPreset(cam, name);
  }, [name, raw ?? '', opt('day', '')]);
  await page.waitForTimeout(Number(opt('wait', 1800)));
  const m = await page.evaluate(() => { const w = window.__meridian, r = w.scene.getObjectByName('metro').userData.getShelterState().refuge; return { fps: w.fps, calls: w.drawCalls, tris: w.triangles, place: r.place, drawn: r.drawn.join(' ') }; });
  await page.screenshot({ path: file(v) }); console.log(`${name.padEnd(14)} fps ${m.fps.toFixed(0).padStart(3)}  calls ${String(m.calls).padStart(4)}  triangles ${m.tris.toLocaleString('en-US').padStart(10)}  in ${m.place}: ${m.drawn}`);
}
if (errors.length) console.log(errors.join('\n').slice(0, 6000)); await browser.close(); if (!only.length || args.includes('--with-sheet')) await sheet(SHEET); process.exit(errors.length ? 1 : 0);
