// The indoor day from the concourse, one page load: node scripts/citadel/daylight-shots.mjs [--out=dir] [--sheet=file.png] [--extra] [--sheet-only] [view ...]   (DEV_URL = a running dev server)
// Morning, noon, evening, the lantern hour, the key's label (a real press of J) and a drill, and a labelled contact sheet. --extra: Main Street, the tower and the landing at each hour as well.
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from '../lib.mjs';
const args = process.argv.slice(2), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = path.resolve(opt('out', 'shots/daylight')), sheet = path.resolve(opt('sheet', path.join(out, '_sheet.png'))); await fs.mkdir(out, { recursive: true });
const LIST = [
  ['daymorning', 'Morning', 9], ['daynoon', 'Noon', 12], ['dayevening', 'Evening, lamps lit', 18], ['daylantern', 'Lantern hour, midnight', 0], ['daylabel', 'J pressed: the label', 'press'], ['daydrill', 'Drill: the day out, amber up', 12, true],
];
const only = args.filter((a) => !a.startsWith('--'));
const PLACES = ['sheltervillage', 'shelterwindow', 'towerreveal', 'winglibrary'];
const list = args.includes('--extra') ? PLACES.flatMap((p) => [9, 12, 18, 0].map((h) => [p, `${p} ${h} h`, h])) : LIST.filter(([v]) => !only.length || only.includes(v));
const file = (v, h) => path.join(out, `${v}${args.includes('--extra') ? `-${h}` : ''}.png`);
const browser = await launch(); if (!args.includes('--sheet-only')) await shoot();
async function shoot() {
const { page, errors } = await open(browser, 'cam=daynoon&autostart=1&q=high&hall=grand', { w: 1440, h: 900, noHmr: true, init: () => performance.setResourceTimingBufferSize(6000) });
// a file edited since the server started is served under another address: ask for the copy the page itself has
await page.evaluate(async () => { const get = (f) => import(performance.getEntriesByType('resource').find((r) => r.name.split('?')[0].endsWith(f)).name), D = await get('/src/world/metro/shelter/daylight/state.ts'), P = await get('/src/core/presets.ts'), C = await get('/src/world/metro/shelter/control.ts'); window.__day = { d: D.daylight, P, shelter: C.shelter }; });
for (const [v, , hour, drill] of list) {
  if (drill) { await page.evaluate(() => window.__day.shelter.toggle()); await page.waitForFunction(() => window.__day.shelter.state.phase === 'sealed', undefined, { timeout: 400000, polling: 500 }); }
  const ok = await page.evaluate(([v, hour]) => { const { d, P } = window.__day; if (!P.PRESET_NAMES.includes(v)) return false; P.applyPreset(window.__meridian.camera, v); d.stage('noon'); d.stageHour(hour === 'press' ? 17.2 : hour); return true; }, [v, hour]);
  if (!ok) { console.log(`no view ${v}`); continue; }
  await page.waitForTimeout(args.includes('--extra') ? 3500 : 2000); if (Math.abs((await page.evaluate(() => window.__day.d.hour)) - (hour === 'press' ? 17.2 : hour)) > 1e-6) throw new Error('the day did not stand still');
  if (hour === 'press') { await page.keyboard.press('KeyJ'); await page.waitForTimeout(1000); }
  await page.screenshot({ path: file(v, hour) }); const m = await page.evaluate(() => ({ fps: window.__meridian.fps, mode: window.__day.d.mode, hour: window.__day.d.hour, level: window.__day.d.light.level, label: document.querySelector('#gm-day-label.show')?.textContent })); console.log(v, hour, JSON.stringify(m));
}
if (errors.length) { console.log(errors.join('\n').slice(0, 4000)); process.exitCode = 1; }
}
const shots = []; for (const [v, l, h] of list) { try { shots.push([l, (await fs.readFile(file(v, h))).toString('base64')]); } catch { /* a view this build has not got */ } }
const p = await browser.newPage({ viewport: { width: 2560, height: 100 } });
await p.setContent(`<style>body{margin:0;padding:10px;display:grid;grid-template-columns:repeat(${args.includes('--extra') ? 4 : 3},1fr);gap:8px;background:#141512;font-family:Helvetica}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;top:0;padding:8px 14px;font-size:20px;color:#fff;background:#000b}</style>${shots.map(([l, b]) => `<figure><img src="data:image/png;base64,${b}"><figcaption>${l}</figcaption></figure>`).join('')}`);
await p.waitForTimeout(1200); await p.screenshot({ path: sheet, fullPage: true }); console.log(sheet); await browser.close();
