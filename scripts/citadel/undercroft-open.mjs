// As `open` in ../lib.mjs, with ten minutes for a machine that has other things to do.
import { BASE } from '../lib.mjs';
export async function openLong(browser, query, { w = 1440, h = 900, dpr = 1 } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }), page = await context.newPage(), errors = []; page.setDefaultTimeout(600000); page.setDefaultNavigationTimeout(600000);
  await page.addInitScript(() => { const Native = window.WebSocket; window.WebSocket = function (url, protocols) { if (protocols === 'vite-hmr' || String(url).includes('vite')) return { addEventListener() {}, removeEventListener() {}, send() {}, close() {}, readyState: 0 }; return new Native(url, protocols); }; window.WebSocket.prototype = Native.prototype; Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console.error] ${m.text()}`); }); page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`)); await page.goto(`${BASE}/?${query}`, { waitUntil: 'load' }); await page.waitForFunction(() => window.__meridian?.ready === true, undefined, { timeout: 600000, polling: 200 }); return { context, page, errors };
}
