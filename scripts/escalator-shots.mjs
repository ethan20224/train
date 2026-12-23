// Contact sheet of the escalator openings, ends and infill: npm run escalator-shots [-- preset ...]   (DEV_URL = a running dev server)
// One page: the camera moves from preset to preset.
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from './lib.mjs';

const out = path.resolve('shots/escalators');
const VIEWS = [
  ['eschall', 'Hall throat railing: bronze over clear glass, closed at the oculus ring'],
  ['escmouth', 'Hall mouth, F1: arriving unit red, departing unit green'],
  ['escthroat', 'Riding F1 up through the dome: the slot now cut and lined'],
  ['esccasing', 'F1 casing: fitted panels, rolled edge, lit line under the deck'],
  ['esclink', 'F1 / F2 at L1: the lone glass box is now part of the row of newels'],
  ['escvoid', 'Void landing L1: kerb, glass, bronze rail'],
  ['escinfill', 'Between two units: satin deck, studs, glazed hoop'],
  ['escthreshold', 'Threshold: F4 mouth'],
  ['escrim', 'Threshold: guard round the sky hole'],
  ['escf5', 'Meridian: F5 opening and new newels'],
  ['escf5ends', 'Direction markers and comb line, F5 upper end'],
  ['escf5foot', 'Crossing: foot of F5'],
  ['escf6', 'Crossing: F6 opening'],
  ['escf6foot', 'Halcyon: foot of F6'],
  ['escf6slot', 'F6 through the Halcyon ceiling: framed slot, wall cut to the slope'],
  ['escf6edge', 'F6 clear over the screen doors and the train'],
  ['timebridge', 'Time bridge (L1): 1910 mosaic and bronze lanterns'],
  ['timebridgeview', 'Time bridge lookout: depth plaque, the Ghost Station grille'],
];
const only = process.argv.slice(2);
await fs.mkdir(out, { recursive: true });
const browser = await launch();
const { page, errors } = await open(browser, 'cam=eschall&autostart=1&q=high', { w: 1440, h: 900, noHmr: true });
await page.waitForTimeout(3000);
const files = [];
for (const [preset, label] of VIEWS.filter((v) => only.length === 0 || only.includes(v[0]))) {
  await page.evaluate(async (p) => { (await import('/src/core/presets.ts')).applyPreset(window.__meridian.camera, p); }, preset);
  await page.waitForTimeout(1200);
  files.push([path.join(out, `${preset}.png`), label]);
  await page.screenshot({ path: files.at(-1)[0] });
}
if (errors.length) console.log(errors.join('\n').slice(0, 4000));
console.log(`${files.length} views, ${errors.length} console / page errors`);
if (only.length === 0) {
  const sheet = await browser.newPage({ viewport: { width: 1920, height: 100 } });
  const cells = await Promise.all(files.map(async ([f, label]) => `<figure><img src="data:image/png;base64,${(await fs.readFile(f)).toString('base64')}"><figcaption>${label}</figcaption></figure>`));
  await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:8px;background:#111}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:6px 12px;font:15px Helvetica;color:#fff;background:#000a}</style>${cells.join('')}`);
  await sheet.waitForTimeout(400);
  await sheet.screenshot({ path: path.join(out, '_sheet.png'), fullPage: true });
}
await browser.close();
process.exit(errors.length ? 1 : 0);
