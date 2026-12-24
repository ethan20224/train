// Before and after of the shelter's surfaces on one sheet: node scripts/bunker-aaa-sheet.mjs shoot <before|after> <restored|classic> [name ...] | sheet
// `shoot` needs DEV_URL (a dev server or a built preview: cameras are worked out here, nothing is imported in the page). Pictures: shots/bunker-aaa/{before,after}/{restored,classic}.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from './lib.mjs';
const out = path.resolve('shots/bunker-aaa'), [mode, when, hall, ...only] = process.argv.slice(2);
/** Version, name, caption, and either a preset or a camera (x, y, z, target, field of view). */
const TILES = [
  ['restored', 'welcome', 'Welcome hall', 'shelterwelcome'], ['restored', 'coats', 'Coats and boots', [29.4, -70.2, 42.6, 30.3, -70.4, 44.4, 60]], ['restored', 'street', 'The street', 'sheltervillage'], ['restored', 'square', 'The square', 'sheltersquare'],
  ['restored', 'dorm', 'Dormitory 1', 'shelterdorm'], ['classic', 'dorm', 'Dormitory 1', 'shelterdorm'], ['restored', 'canteen', 'Canteen', 'sheltercanteen'], ['classic', 'canteen', 'Canteen', 'sheltercanteen'],
  ['restored', 'command', 'Command centre', 'sheltercommand'], ['classic', 'command', 'Command centre', 'sheltercommand'], ['restored', 'warroom', 'War room', 'shelterradio'], ['classic', 'street', 'Main street', 'shelterstreet'],
  ['restored', 'tower', 'Dorm tower: the reveal', 'towerreveal'], ['classic', 'tower', 'Dorm tower: the reveal', 'towerreveal'], ['restored', 'towerroom', 'Dorm tower: a family\u2019s room', 'towerroom'], ['restored', 'library', 'Library', 'winglibrary'],
  ['restored', 'armoury', 'Armoury', 'winglockers'], ['restored', 'cinema', 'Picture house', 'wingbeam'], ['classic', 'vault', 'Vault of the City', 'wingvaultaisles'], ['classic', 'siding', 'Evacuation siding', 'wingsiding'],
  ['restored', 'oak', 'Close: oak and quilt', [43.2, -70.3, 37.4, 42.9, -70.9, 39.3, 60]], ['restored', 'parquet', 'Close: parquet and rug', [34.4, -70.9, 37.2, 33.2, -71.76, 35.6, 50]], ['classic', 'concrete', 'Close: board-formed concrete', [34.0, -70.25, 42.1, 35.2, -70.5, 40.4, 56]], ['restored', 'brass', 'Close: brass and enamel', [24.35, -70.4, 41.75, 23.2, -70.62, 41.95, 46]],
];
if (mode === 'shoot') {
  const want = TILES.filter((t) => t[0] === hall && (!only.length || only.includes(t[1]))), code = `import * as THREE from 'three'; import { applyPreset } from './src/core/presets.ts'; const o = {}; for (const n of ${JSON.stringify(want.filter((t) => typeof t[3] === 'string').map((t) => t[3]))}) { const c = new THREE.PerspectiveCamera(); applyPreset(c, n); const d = c.getWorldDirection(new THREE.Vector3()).add(c.position); o[n] = [...c.position.toArray(), ...d.toArray(), c.fov]; } console.log('@' + JSON.stringify(o));`;
  const r = spawnSync('npx', ['tsx', '--input-type=module', '-e', code], { encoding: 'utf8' }), at = JSON.parse(r.stdout.slice(r.stdout.indexOf('@') + 1)), dir = path.join(out, when, hall); await fs.mkdir(dir, { recursive: true });
  const b = await launch(), first = want.find((t) => typeof t[3] === 'string')?.[3] ?? 'shelterstreet', { page, errors } = await open(b, `cam=${first}&autostart=1&q=high&hall=${hall === 'restored' ? 'grand' : 'classic'}`, { noHmr: true });
  for (const [, name, , cam] of want) {
    await page.evaluate((n) => { const c = window.__meridian.camera; c.position.set(n[0], n[1], n[2]); c.up.set(0, 1, 0); c.lookAt(n[3], n[4], n[5]); c.fov = n[6]; c.updateProjectionMatrix(); }, typeof cam === 'string' ? at[cam] : cam);
    const busy = () => { const s = window.__meridian.scene.getObjectByName('metro').userData.getShelterState().refuge; return s.built && (!/^(tower|foyer|vault|cinema|library|armoury|siding)/.test(s.place ?? '') || (s.place === 'tower' ? s.tower.built : s.wings.drawn.some((d) => d.startsWith({ foyer: 'vault', passage: 'siding' }[s.place] ?? s.place)))); };
    await page.waitForFunction(busy, undefined, { timeout: 150000 }).catch(() => console.log(`${name}: not all built`)); await page.waitForTimeout(3500);
    const m = await page.evaluate(() => { const w = window.__meridian; return { fps: w.fps, calls: w.drawCalls, tris: w.triangles, heap: performance.memory?.usedJSHeapSize ?? 0, tex: w.renderer?.info?.memory?.textures ?? 0 }; });
    await page.screenshot({ path: path.join(dir, `${name}.png`) }); console.log(`${when} ${hall} ${name.padEnd(10)} fps ${m.fps.toFixed(0).padStart(3)}  calls ${m.calls}  triangles ${m.tris.toLocaleString('en-US')}  heap ${(m.heap / 1e6).toFixed(0)} MB  textures ${m.tex}`);
  }
  if (errors.length) console.log(errors.join('\n').slice(0, 4000)); await b.close(); process.exit(errors.length ? 1 : 0);
} else {
  const pic = async (w, d, n) => `data:image/png;base64,${(await fs.readFile(path.join(out, w, d, `${n}.png`))).toString('base64')}`;
  const cells = await Promise.all(TILES.map(async ([d, n, l]) => `<figure><img src="${await pic('before', d, n)}"><img src="${await pic('after', d, n)}"><figcaption>${l}</figcaption><b class="${d}">${d === 'restored' ? 'Restored' : 'Classic'}</b><i style="left:0">Before</i><i style="left:50%">After</i></figure>`));
  const b = await launch(), page = await b.newPage({ viewport: { width: 2880, height: 100 } }); page.setDefaultTimeout(180000);
  await page.setContent(`<style>body{margin:0;padding:10px;display:grid;grid-template-columns:repeat(2,1fr);gap:12px;background:#111;font-family:Helvetica}figure{margin:0;position:relative;display:grid;grid-template-columns:1fr 1fr;gap:2px}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:6px 12px;font-size:18px;color:#fff;background:#000b}b,i{position:absolute;top:0;padding:4px 10px;font:600 14px Helvetica;color:#fff;background:#000b}b{right:0}b.restored{background:#2c5a3c}b.classic{background:#5b5245}</style>${cells.join('')}`);
  await page.waitForTimeout(2000); await page.screenshot({ path: path.join(out, '_sheet.png'), fullPage: true }); await b.close(); console.log(path.join(out, '_sheet.png'));
}
