// The seal, state by state, from one page load a version: node scripts/sealed-shots.mjs [--hall=classic] [--at=iris:0.5|sealed|idle] [view ...]   (DEV_URL = a running dev server)
// Without views: every tile of the contact sheet, shots/sealed/_sheet.png (--sheet-only puts it together again). A view is name=x,y,z,tx,ty,tz[,fov].
import fs from 'node:fs/promises';
import path from 'node:path';
import { launch, open } from './lib.mjs';
const args = process.argv.slice(2), only = args.filter((a) => !a.startsWith('--')), opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const out = path.resolve('shots/sealed', opt('out', '')); await fs.mkdir(out, { recursive: true });
const W = Number(opt('w', 1440)), H = Number(opt('h', 900));

async function session(browser, hall) {
  const { page, errors } = await open(browser, `cam=crossing&autostart=1&q=${opt('q', 'high')}&hall=${hall}`, { w: W, h: H, noHmr: true });
  await page.evaluate(async () => {
    const C = await import('/src/world/metro/shelter/control.ts'), D = await import('/src/metro/disc.ts'), L = await import('/src/metro/lifts.ts');
    window.__s = { shelter: C.shelter, disc: D.disc, lifts: L.lifts };
  });
  /** Runs the drill to a point of one of its values, then holds every value there. */
  const to = async (key, value) => {
    await page.evaluate(() => { const { shelter } = window.__s; delete shelter.sync; if (shelter.state.phase === 'idle' && !window.__on) { window.__on = true; shelter.toggle(); } });
    if (key === 'idle') return;
    await page.waitForFunction(([k, v]) => { const { shelter } = window.__s; if (k === 'phase' ? shelter.state.phase !== v : shelter.state[k] < v) return false; const held = shelter.state; shelter.sync = () => {}; shelter.s = held; return true; }, [key, value], { timeout: 400000, polling: 16 });
  };
  const cam = async (raw) => page.evaluate((raw) => { const c = window.__meridian.camera, n = raw.split(',').map(Number); c.position.set(n[0], n[1], n[2]); c.up.set(0, 1, 0); c.lookAt(n[3], n[4], n[5]); c.fov = n[6] ?? 62; c.updateProjectionMatrix(); }, raw);
  const shot = async (name, wait = 1500) => { await page.waitForTimeout(wait); const m = await page.evaluate(() => { const w = window.__meridian; return `fps ${w.fps.toFixed(0)}  calls ${w.drawCalls}  triangles ${w.triangles.toLocaleString('en-US')}`; }); const file = path.join(out, `${name}.png`); await page.screenshot({ path: file }); console.log(`${name.padEnd(24)} ${m}`); return file; };
  return { page, errors, to, cam, shot };
}
const isMain = process.argv[1]?.endsWith('sealed-shots.mjs');
if (isMain && only.length) {
  const b = await launch(), s = await session(b, opt('hall', 'grand')), at = opt('at', 'sealed'), [k, v] = at.split(':');
  await s.to(at === 'idle' ? 'idle' : v ? k : 'phase', v ? Number(v) : 'sealed');
  if (opt('open')) await s.page.evaluate((id) => { window.__s.shelter.seal.wickets[id].stage(true); }, opt('open'));
  for (const o of only) { const [n, raw] = o.split('='); await s.cam(raw); await s.shot(n, Number(opt('wait', 1500))); }
  if (s.errors.length) console.log(s.errors.join('\n').slice(0, 4000));
  await b.close();
}

// ---- the contact sheet: both versions, each closing once, stopped where the tiles are taken
const V = {
  below: '9,-40.4,53,0,-32,76,58', gallery: '-1.4,-36.0,129.95,0,-35.0,74,25', floor: '0.6,-41.4,66,0,-31.6,76,84', above: '6,-28.4,64.5,0,-32,76,75', hall: '-5.6,4.6,61.5,0,-1,75,66', hatchLift: '-8,-43,84,-17,-32,77,60', hatchFun: '38,-50,66,24,-32,74,52',
  tunnel: '10.0,-8.4,158.7,10.2,-8.95,160.2,86', tunnelIn: '10.6,-8.4,162.9,10.1,-8.9,160.0,70', amber: '-26,-68.3,79,24,-52,72,72', nave: '0,-44.3,118,0,-43,74,66', stair: '-24.2,-54.2,100.2,-27.5,-62,101,84', foot: '-28.6,-69.55,90.6,-27.4,-70.0,95,66', door: '-10.4,-28.4,84.6,-14.3,-28.9,88.3,56',
};
/** [hall, stop, view, label, wicket held open] in the order the drill passes them. */
const TILES = [
  ['grand', 'idle', 'below', 'Sky iris, open: the station in daylight'], ['grand', 'hallCap01:0.42', 'hall', 'The hall cap rolling in under the marble'], ['grand', 'skyIris01:0.64', 'below', 'The iris closing on its cuffs and sleeves'], ['grand', 'skyIris01:0.64', 'gallery', 'The same moment from the command gallery'],
  ['grand', 'phase:sealed', 'floor', 'Twelve petals to one point, straight up from the platform'], ['grand', 'phase:sealed', 'gallery', 'Sealed, from the command gallery'], ['grand', 'phase:sealed', 'above', 'The shut iris from the Threshold'], ['grand', 'phase:sealed', 'hall', 'Hall cap shut round the glass of the Sinking Floor'],
  ['grand', 'phase:sealed', 'hatchLift', 'Hatches on both lift tubes'], ['grand', 'phase:sealed', 'hatchFun', 'Hatch on the funicular'], ['grand', 'phase:sealed', 'tunnel', 'Blast door of the old service way'], ['grand', 'phase:sealed', 'tunnelIn', 'Its wicket, opened by hand', 'tunnel'],
  ['grand', 'phase:sealed', 'amber', 'The Living Cavern under its work lamps'], ['grand', 'phase:sealed', 'door', 'Threshold: door of the escape stair'], ['grand', 'phase:sealed', 'stair', 'Escape stair, 228 steps to the garden'],
  ['classic', 'skyIris01:0.64', 'below', '1910 version: riveted plate and concrete, closing'], ['classic', 'phase:sealed', 'floor', '1910 version, sealed, from the Meridian platform'], ['classic', 'phase:sealed', 'hall', '1910 hall: the cap shut'], ['classic', 'phase:sealed', 'nave', 'The original cavern in amber'], ['classic', 'phase:sealed', 'foot', 'Foot of the escape stair behind the stone'],
];
if (isMain && !only.length) {
  const file = (t) => path.join(out, `${t[0]}-${t[1].replace(/[:.]/g, '_')}-${t[2]}.png`);
  let bad = 0;
  if (!args.includes('--sheet-only')) for (const hall of ['grand', 'classic']) {
    const b = await launch(), s = await session(b, hall); let at = 'idle';
    for (const t of TILES.filter((q) => q[0] === hall)) {
      if (t[1] !== at) { const [k, v] = t[1].split(':'); await s.to(k, k === 'phase' ? v : Number(v)); at = t[1]; }
      if (t[4]) await s.page.evaluate((id) => window.__s.shelter.seal.wickets[id].stage(true), t[4]);
      await s.cam(V[t[2]]); await s.shot(path.basename(file(t), '.png'), 2200);
    }
    bad += s.errors.length; if (s.errors.length) console.log(s.errors.join('\n').slice(0, 4000));
    await b.close();
  }
  const b = await launch(), page = await b.newPage({ viewport: { width: 2000, height: 100 } }); page.setDefaultTimeout(180000);
  const cells = await Promise.all(TILES.map(async (t) => `<figure><img src="data:image/png;base64,${(await fs.readFile(file(t))).toString('base64')}"><figcaption>${t[3]}</figcaption></figure>`));
  await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;background:#111}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;bottom:0;padding:4px 9px;font:13px Helvetica;color:#eee;background:rgba(0,0,0,.62)}</style>${cells.join('')}`);
  await page.waitForTimeout(1500); await page.screenshot({ path: path.join(out, '_sheet.png'), fullPage: true }); await b.close();
  console.log(`${TILES.length} tiles, ${bad} console / page errors`); process.exit(bad ? 1 : 0);
}
