// Contact sheet of the Baths (step 6): npm run baths-shots [-- view ...]   (DEV_URL = a running dev server)
// One page: waits until the room's lightmap has converged, then moves the preset camera from view to view (with a train in the right place).
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from './lib.mjs';

const out = path.resolve('shots/step6');
/** [file, preset, label, options]: s = wait until the near-track Halcyon train's centre is in this range (m), night = night look. */
const VIEWS = [
  ['1-entrance', 'bathsentry', 'Entrance: stair and bridge at the quiet end of the Halcyon island'],
  ['2-way-in', 'bathsslot', 'Over the track, into the slot in the wall'],
  ['3-hall', 'baths', 'Arriving in the hall'],
  ['4-pool', 'bathspool', 'Pool close-up: lit from below, the glass mirrored'],
  ['5-train', 'bathstrain', 'A Halcyon train sliding past the fluted glass', { s: [-13, -4] }],
  ['6-steam', 'bathssteam', 'Terrace pool: steam and light slots'],
  ['7-hot', 'bathshot', 'Hot chamber'],
  ['8-platform', 'bathsplatform', 'From the platform: steam and pool light behind the reeds', { s: [-190, -75] }],
  ['9-reserve', 'bathsreserve', 'reserve01 = 1: staffs lit, valves turned, amber water, thicker steam'],
  ['10-night', 'baths', 'The hall at night', { night: true, s: [5, 30] }],
];
const only = process.argv.slice(2);
await fs.mkdir(out, { recursive: true });
const browser = await launch();
const { page, errors } = await open(browser, 'cam=baths&autostart=1&q=high', { w: 1440, h: 900, noHmr: true });
await page.waitForFunction(() => window.__meridian.scene.getObjectByName('metro').userData.getBathsState().light >= 1, undefined, { timeout: 180000, polling: 200 });
const files = [];
for (const [file, preset, label, o = {}] of VIEWS.filter((v) => only.length === 0 || only.includes(v[1]))) {
  await page.evaluate(async ([preset, night]) => {
    const P = await import('/src/core/presets.ts'), { dayNight } = await import('/src/metro/dayNight.ts'), cam = window.__meridian.camera;
    P.applyPreset(cam, preset);
    window.__meridian.scene.getObjectByName('metro').userData.setBathsReserve(preset === 'bathsreserve' ? 1 : 0, true);
    for (let i = 0; i < 3 && dayNight.mode !== (night ? 'night' : 'day'); i++) dayNight.toggle();
  }, [preset, o.night === true]);
  await page.waitForTimeout(o.night ? 32000 : 900);
  if (o.s) await page.waitForFunction(([a, b]) => window.__meridian.metro().trains.some((q) => q.line === 'halcyon' && q.track === 0 && q.s >= a && q.s <= b), o.s, { timeout: 180000, polling: 'raf' });
  files.push([path.join(out, `${file}.png`), label]);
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
