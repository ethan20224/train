// Shared Playwright launch for the test scripts (real-GPU Chrome via ANGLE/Metal; requires the dev server on :5173).
import { chromium } from 'playwright';
export const BASE = process.env.DEV_URL || `http://localhost:${process.env.PORT ?? 5173}`;
export const GPU_ARGS = ['--use-angle=metal', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
export async function launch({ headed = false } = {}) {
  return chromium.launch({ channel: 'chrome', headless: !headed, args: GPU_ARGS });
}
export async function open(browser, query, { w = 1440, h = 900, dpr = 1, noHmr = false, init = null } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(180000); // a busy machine can take over 30 s to serve the modules cold
  const errors = [];
  if (init) await page.addInitScript(init);
  // Long scripted runs: other agents / editors touching files make Vite full-reload the page mid-run. Stub the HMR socket.
  if (noHmr) await page.addInitScript(() => { const Native = window.WebSocket; window.WebSocket = function (url, protocols) { if (protocols === 'vite-hmr' || String(url).includes('vite')) return { addEventListener() {}, removeEventListener() {}, send() {}, close() {}, readyState: 0 }; return new Native(url, protocols); }; window.WebSocket.prototype = Native.prototype; Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console.error] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  await page.goto(`${BASE}/?${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__meridian?.ready === true, undefined, { timeout: 180000, polling: 100 });
  return { context, page, errors };
}
