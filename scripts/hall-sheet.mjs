// Composes screenshots into one labelled contact sheet.
//   node scripts/hall-sheet.mjs <out.png> <cols> <tileWidth> <label=path> [...]
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
const [out, cols, tw, ...items] = process.argv.slice(2);
const cells = await Promise.all(items.map(async (s) => {
  const k = s.lastIndexOf('=');
  const b64 = (await fs.readFile(s.slice(k + 1))).toString('base64');
  return `<figure><img src="data:image/png;base64,${b64}"><figcaption>${s.slice(0, k)}</figcaption></figure>`;
}));
const html = `<style>body{margin:0;padding:18px;background:#14110d;display:grid;grid-template-columns:repeat(${cols},${tw}px);gap:14px;width:max-content}
figure{margin:0}img{width:100%;display:block}figcaption{font:500 17px Georgia,serif;color:#e8d6ae;padding:7px 2px 4px}</style>${cells.join('')}`;
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await b.newPage({ viewport: { width: 200, height: 200 } });
await p.setContent(html, { waitUntil: 'load' });
const box = await p.evaluate(() => ({ width: document.body.scrollWidth, height: document.documentElement.scrollHeight }));
await p.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
await p.screenshot({ path: out });
await b.close();
