// Deterministic renders and vsync-free frame cost, for before/after comparisons (works on any commit; no hooks needed in the app):
//   node scripts/perf-frozen.mjs <presets> [--out=dir] [--sheet=file.png [--from=dir]] [--frames=200] [--pr=1.35] [--cost=120] [--headed]
// The page runs on a virtual clock (every frame is exactly 1/60 s, seeded Math.random), so two builds show the same instant and an image
// diff shows only real changes. --out / --sheet write the frames / a labelled contact sheet. --cost=N then renders N more frames back to
// back and reports ms per frame (CPU + GPU), median of 5 rounds.
// --from builds the sheet from frames an earlier --out saved, without rendering.
// --pr pins the render pixel ratio (default 1.5, the top rung).
import fs from 'node:fs';
import path from 'node:path';
import { launch, open } from './lib.mjs';
const arg = (n, d) => { const p = `--${n}=`; const a = process.argv.find((x) => x.startsWith(p)); return a ? a.slice(p.length) : d; };
const presets = (process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'threshold').split(',');
const out = arg('out', ''), sheet = arg('sheet', ''), from = arg('from', ''), frames = Number(arg('frames', 200)), cost = Number(arg('cost', 0));
const [w, h] = arg('size', '1440x900').split('x').map(Number);
const extra = arg('extra', ''), pin = Number(arg('pr', 0));

function virtualClock() {
  let t = 0, seed = 1;
  const native = window.requestAnimationFrame.bind(window);
  const queue = [];
  performance.now = () => t;
  Date.now = () => 1.7e12 + t;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  const step = () => { t += 1000 / 60; for (const cb of queue.splice(0)) cb(t); };
  // until the app is ready, frames run freely on real vsync with the clock stopped (loaders may wait on rAF)
  const boot = () => { if (window.__meridian?.ready) { window.__stepFrame = step; return; } for (const cb of queue.splice(0)) cb(t); native(boot); };
  native(boot);
  window.__nativeRaf = native;
}

const browser = await launch({ headed: process.argv.includes('--headed') });
const shots = [];
for (const preset of from ? [] : presets) {
  const qs = `cam=${preset}&autostart=1&q=high${extra ? `&${extra}` : ''}`;
  const { page, context, errors } = await open(browser, qs, { w, h, noHmr: true, init: virtualClock });
  await page.waitForFunction(() => window.__stepFrame, undefined, { polling: 50 });
  if (pin) await page.evaluate((pr) => { const r = window.__meridian.renderer, set = r.setPixelRatio.bind(r); r.setPixelRatio = () => set(pr); window.dispatchEvent(new Event('resize')); }, pin);
  const url = await page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) { window.__stepFrame(); if (i % 4 === 3) await new Promise((r) => window.__nativeRaf(r)); }
    window.__stepFrame();
    return document.getElementById('scene').toDataURL('image/png');
  }, frames);
  const buf = Buffer.from(url.split(',')[1], 'base64');
  if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, `${preset}.png`), buf); }
  if (sheet) shots.push({ preset, buf });
  const info = await page.evaluate(() => { const m = window.__meridian; return { calls: m.drawCalls, tris: m.triangles, pr: m.renderer.getPixelRatio(), trains: m.metro?.()?.trains?.length ?? 0 }; });
  let ms = null;
  if (cost) ms = await page.evaluate(async (n) => {
    const gl = window.__meridian.renderer.getContext(), px = new Uint8Array(4), v = [];
    const now = () => new Event('x').timeStamp; // the real clock (performance.now is virtual here)
    const sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    for (let k = 0; k < 6; k++) {
      await new Promise((r) => window.__nativeRaf(r));
      window.__stepFrame(); window.__stepFrame(); sync();
      const a = now();
      for (let i = 0; i < n; i++) window.__stepFrame();
      sync();
      v.push((now() - a) / n);
    }
    return v.slice(1).sort((a, b) => a - b)[2];
  }, Math.max(4, Math.round(cost / 5)));
  console.log(`${preset.padEnd(10)} pr ${info.pr.toFixed(2)}  calls ${info.calls}  tris ${(info.tris / 1e6).toFixed(2)}M  trains ${info.trains}${ms === null ? '' : `  cost ${ms.toFixed(2)} ms`}  err ${errors.length}${errors[0] ? ` ${errors[0].slice(0, 300)}` : ''}`);
  await context.close();
}
if (sheet) {
  if (from) for (const preset of presets) shots.push({ preset, buf: fs.readFileSync(path.join(from, `${preset}.png`)) });
  const page = await browser.newPage();
  await page.evaluate((n) => {
    const cols = 3, W = 960, H = 600, L = 34;
    const c = document.createElement('canvas'); c.width = cols * W; c.height = Math.ceil(n / cols) * (H + L);
    const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height); g.font = '22px sans-serif';
    window.__sheet = { c, async add(i, name, url) {
      const im = new Image(); im.src = url; await im.decode();
      const x = (i % cols) * W, y = Math.floor(i / cols) * (H + L);
      g.drawImage(im, x, y + L, W, H); g.fillStyle = '#eee'; g.fillText(name, x + 10, y + 25);
    } };
  }, shots.length);
  for (const [i, s] of shots.entries()) await page.evaluate(([k, name, url]) => window.__sheet.add(k, name, url), [i, s.preset, `data:image/png;base64,${s.buf.toString('base64')}`]);
  const data = await page.evaluate(() => window.__sheet.c.toDataURL('image/png'));
  fs.mkdirSync(path.dirname(sheet), { recursive: true });
  fs.writeFileSync(sheet, Buffer.from(data.split(',')[1], 'base64'));
}
await browser.close();
