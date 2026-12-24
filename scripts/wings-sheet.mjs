// The four wings on one sheet: node scripts/wings-sheet.mjs [--sheet-only] [set ...]   (DEV_URL = a running dev server)
// Shoots through tower-shots.mjs into shots/bunker-wings/{restored,classic} and puts them together as shots/bunker-wings/_sheet.png. A drill is staged once a page.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch } from './lib.mjs';
const TILES = [
  ['restored', 'wingvaultdoor', 'The Vault of the City, shut'], ['restored', 'wingvaultopen', 'The same door, open'], ['classic', 'wingvaultopen', 'The vault door, open'], ['restored', 'wingvaultaisles', 'Vault: pictures, seeds, the long table'],
  ['restored', 'wingbeam', 'Picture house: the beam from the booth'], ['classic', 'wingbeam', 'Picture house: the beam from the booth'], ['restored', 'wingcinema', 'Picture house: a film running'], ['classic', 'wingvaultaisles', 'Vault: pictures, seeds, the long table'],
  ['restored', 'winggallery', 'Library: the gallery'], ['classic', 'winglibrary', 'Library: from the door'], ['restored', 'wingsiding', 'Evacuation siding, asleep'], ['restored', 'wingsidingdrill', 'Evacuation siding in a drill'],
  ['classic', 'wingtrainnose', 'CD-7 in a drill'], ['restored', 'winglockers', 'Armoury: the lockers'], ['restored', 'wingarmoury', 'Armoury: sign-out desk'], ['classic', 'wingcage', 'Armoury: the cage'],
];
const SETS = { restored: ['--hall=grand', (v) => v !== 'wingsidingdrill'], drill: ['--hall=grand', (v) => v === 'wingsidingdrill', 'restored'], classic: ['--hall=classic', (v) => v !== 'wingtrainnose'], nose: ['--hall=classic', (v) => v === 'wingtrainnose', 'classic'] };
const out = path.resolve('shots/bunker-wings'), args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!process.argv.includes('--sheet-only')) for (const [name, [hall, want, dir = name]] of Object.entries(SETS)) { if (args.length && !args.includes(name)) continue; const r = spawnSync('node', ['scripts/tower-shots.mjs', `--out=${path.join(out, dir)}`, hall, '--wait=5500', ...TILES.filter(([d, v]) => d === dir && want(v)).map(([, v]) => v)], { stdio: 'inherit' }); if (r.status) process.exit(r.status); }
const cells = await Promise.all(TILES.map(async ([d, v, l]) => `<figure><img src="data:image/png;base64,${(await fs.readFile(path.join(out, d, `${v}.png`))).toString('base64')}"><figcaption>${l}</figcaption><b class="${d}">${d === 'restored' ? 'Restored' : 'Classic'}</b></figure>`));
const b = await launch(), page = await b.newPage({ viewport: { width: 2560, height: 100 } }); page.setDefaultTimeout(180000);
await page.setContent(`<style>body{margin:0;padding:8px;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;background:#111}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:5px 11px;font:15px Helvetica;color:#fff;background:#000b}b{position:absolute;right:0;top:0;padding:4px 10px;font:600 13px Helvetica;color:#fff;background:#2c5a3c}b.classic{background:#555}</style>${cells.join('')}`);
await page.waitForTimeout(1500); await page.screenshot({ path: path.join(out, '_sheet.png'), fullPage: true }); await b.close(); console.log(path.join(out, '_sheet.png'));
