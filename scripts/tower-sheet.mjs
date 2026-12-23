// The dorm tower and the shelter's backstory on one sheet: node scripts/tower-sheet.mjs [--sheet-only]   (DEV_URL = a running dev server)
// Shoots through tower-shots.mjs into shots/dorm-tower/{restored,classic,night,golden,ghost} and puts them together as shots/dorm-tower/_sheet.png.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch } from './lib.mjs';
const TILES = [
  ['restored', 'towerreveal', 'The reveal, from the top balcony'], ['classic', 'towerreveal', 'The reveal'], ['night', 'towerreveal', 'Night: the sun dimmed to a moon'], ['golden', 'towerreveal', 'Golden hour'],
  ['restored', 'towerup', 'From the garden, looking up'], ['classic', 'towerup', 'From the garden, looking up'], ['restored', 'towerpool', 'The garden and its pool'], ['night', 'towerpool', 'The garden at night'],
  ['restored', 'towergallery', 'A ring gallery'], ['classic', 'towergallery', 'A ring gallery'], ['restored', 'towerlift', 'Glass lift and bridges'], ['night', 'towergallery', 'A ring gallery at night'],
  ['restored', 'towerdoor', 'Portal off the little square'], ['classic', 'towerdoor', 'Portal off the main street'], ['restored', 'towertunnel', 'The stair tunnel'], ['classic', 'towertunnel', 'The stair tunnel'],
  ['restored', 'towerroom', 'An open dorm room'], ['classic', 'towerroom', 'An open dorm room'], ['restored', 'towercapacity', 'Dedication plaque and capacity sign'], ['classic', 'towercapacity', 'Dedication plaque and capacity sign'],
  ['ghost', 'ghosthistory', 'Ghost Station: 1910, 1962, 2035'], ['restored', 'towerfallout', 'War room: the fallout clock'], ['classic', 'towerfalloutclassic', 'Command centre: the fallout board'], ['restored', 'towerplaque', 'The plaque'],
];
const out = path.resolve('shots/dorm-tower'), TAG = { restored: 'Restored', classic: 'Classic', night: 'Restored, night', golden: 'Restored, golden hour', ghost: 'Both' };
if (!process.argv.includes('--sheet-only')) for (const [dir, ...opts] of [['restored'], ['classic', '--hall=classic'], ['night', '--time=night'], ['golden', '--time=golden'], ['ghost', '--wait=6000']]) { const r = spawnSync('node', ['scripts/tower-shots.mjs', `--out=${path.join(out, dir)}`, ...opts, ...TILES.filter(([d]) => d === dir).map(([, v]) => v)], { stdio: 'inherit' }); if (r.status) process.exit(r.status); }
const cells = await Promise.all(TILES.map(async ([d, v, l]) => `<figure><img src="data:image/png;base64,${(await fs.readFile(path.join(out, d, `${v}.png`))).toString('base64')}"><figcaption>${l}</figcaption><b class="${d}">${TAG[d]}</b></figure>`));
const b = await launch(), page = await b.newPage({ viewport: { width: 2560, height: 100 } }); page.setDefaultTimeout(180000);
await page.setContent(`<style>body{margin:0;padding:8px;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;background:#111}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:5px 11px;font:15px Helvetica;color:#fff;background:#000b}b{position:absolute;right:0;top:0;padding:4px 10px;font:600 13px Helvetica;color:#fff;background:#2c5a3c}b.classic{background:#555}b.night{background:#26365c}b.golden{background:#8a5a1c}b.ghost{background:#5c4632}</style>${cells.join('')}`);
await page.waitForTimeout(1500); await page.screenshot({ path: path.join(out, '_sheet.png'), fullPage: true }); await b.close(); console.log(path.join(out, '_sheet.png'));
