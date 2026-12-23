// The refuge in both stations, Classic beside Restored: node scripts/bunker-reno-sheet.mjs [--sheet-only]   (DEV_URL = a running dev server)
// Shoots every view through bunker-shots.mjs into shots/bunker-reno/{classic,restored,night,golden} and puts them together as shots/bunker-reno/_sheet.png.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch } from './lib.mjs';
const PAIRS = [
  ['shelterstreet', 'Main street'], ['shelterdorm', 'Dormitory 1'], ['shelterfamilies', 'Dormitory 2, family bays'], ['sheltercanteen', 'Canteen'], ['shelterkitchen', 'Kitchen'], ['sheltercommand', 'Command centre'],
  ['shelterradio', 'Radio room / war room 2035'], ['shelterschool', 'School and family room'], ['shelterinfirmary', 'Infirmary'], ['shelterquiet', 'Quiet room'], ['sheltergym', 'Gym'], ['shelterstores', 'Stores'],
];
const SINGLES = [
  ['restored', 'sheltervillage', 'New: the street from the entrance'], ['restored', 'sheltersquare', 'New: the little square'], ['restored', 'shelterwelcome', 'New: welcome hall'], ['restored', 'shelterchalk', 'New: chalk, hopscotch, bunting'],
  ['restored', 'sheltertouch', 'New: the touch table'], ['restored', 'shelterwindow', 'Light-box window, day'], ['golden', 'shelterwindow', 'Light-box window, golden hour'], ['night', 'shelterwindow', 'Light-box window, night'],
];
const out = path.resolve('shots/bunker-reno');
if (!process.argv.includes('--sheet-only')) {
  const shoot = (dir, views, ...opts) => { const r = spawnSync('node', ['scripts/bunker-shots.mjs', `--out=${path.join(out, dir)}`, ...opts, ...views], { stdio: 'inherit' }); if (r.status) process.exit(r.status); };
  shoot('classic', PAIRS.map(([v]) => v), '--hall=classic');
  shoot('restored', [...PAIRS.map(([v]) => v), ...SINGLES.filter(([d]) => d === 'restored').map(([, v]) => v)]);
  for (const t of ['golden', 'night']) shoot(t, ['shelterwindow'], `--time=${t}`);
}
const img = async (dir, v) => `data:image/png;base64,${(await fs.readFile(path.join(out, dir, `${v}.png`))).toString('base64')}`;
const cell = async (dir, v, label, tag) => `<figure><img src="${await img(dir, v)}"><figcaption>${label}</figcaption>${tag ? `<b class="${dir}">${tag}</b>` : ''}</figure>`;
const cells = []; for (const [v, l] of PAIRS) cells.push(`<div>${await cell('classic', v, l, 'Classic')}${await cell('restored', v, l, 'Restored')}</div>`);
for (let i = 0; i < SINGLES.length; i += 2) cells.push(`<div>${(await Promise.all(SINGLES.slice(i, i + 2).map(([d, v, l]) => cell(d, v, l)))).join('')}</div>`);
const b = await launch(), page = await b.newPage({ viewport: { width: 2560, height: 100 } }); page.setDefaultTimeout(180000);
await page.setContent(`<style>body{margin:0;padding:10px;display:grid;grid-template-columns:1fr 1fr;gap:14px 14px;background:#111}div{display:grid;grid-template-columns:1fr 1fr;gap:3px}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:5px 11px;font:15px Helvetica;color:#fff;background:#000b}b{position:absolute;right:0;top:0;padding:4px 10px;font:600 13px Helvetica;color:#fff;background:#555}b.restored{background:#2c5a3c}</style>${cells.join('')}`);
await page.waitForTimeout(1200); await page.screenshot({ path: path.join(out, '_sheet.png'), fullPage: true }); await b.close(); console.log(path.join(out, '_sheet.png'));
