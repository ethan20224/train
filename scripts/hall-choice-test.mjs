// Start screen: both halls are offered, the default is the restored one, switching reloads with the other and each can be entered.
//   DEV_URL=http://localhost:5191 node scripts/hall-choice-test.mjs   (dev server must be running)
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, launch, open } from './lib.mjs';
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../shots/hall/start');
await fs.mkdir(out, { recursive: true });
const browser = await launch();
const { page, errors } = await open(browser, 'q=low&debug=0', { noHmr: true });
page.setDefaultTimeout(180000);
const read = () => page.evaluate(() => ({
  halls: [...document.querySelectorAll('#intro .hall')].map((b) => ({ id: b.dataset.hall, text: b.innerText.replace(/\s+/g, ' ').trim(), active: b.classList.contains('active'), disabled: b.disabled })),
  search: location.search, pitch: window.__meridian.camera.rotation.x,
  inscription: !!window.__meridian.scene.getObjectByName('inscription'),
  living: !!window.__meridian.scene.getObjectByName('vortexWater'), original: !!window.__meridian.scene.getObjectByName('waterfallWater'),
}));
const ready = () => page.waitForFunction(() => document.querySelector('#intro.ready') && window.__meridian?.ready, undefined, { timeout: 180000, polling: 100 });
const shoot = async (n) => { await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, `${n}.png`) }); };
try {
  await ready();
  let s = await read();
  assert.deepEqual(s.halls.map((h) => h.id), ['grand', 'classic']);
  assert.match(s.halls[0].text, /Restored Grandeur Grand hall and Living Cavern/);
  assert.match(s.halls[1].text, /1910 Original 1910 hall and original cavern/);
  assert.ok(s.halls[0].active && !s.halls[1].active && !s.halls[1].disabled && s.inscription && s.living && !s.original, 'default is the restored hall with the Living Cavern, ready to enter');
  await shoot('start-grand');
  await Promise.all([page.waitForURL(/hall=classic/, { waitUntil: 'commit' }), page.click('#intro [data-hall=classic]', { noWaitAfter: true })]);
  await page.waitForFunction(() => document.querySelector('#intro [data-hall=classic] .state')?.textContent, undefined, { timeout: 60000 });
  await shoot('start-switching');
  await ready();
  s = await read();
  assert.ok(s.halls[1].active && !s.inscription && s.original && !s.living, 'the original hall and cavern are loaded');
  assert.match(s.search, /q=low/, 'other parameters survive the switch');
  await shoot('start-classic');
  await page.setViewportSize({ width: 430, height: 800 });
  await shoot('start-narrow');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click('#intro .prompt');
  await page.waitForFunction(() => !document.querySelector('#intro'), undefined, { timeout: 15000 });
  await shoot('entered-classic');
  await page.goto(`${BASE}/?q=low&hall=grand`, { waitUntil: 'load' });
  await ready();
  await page.click('h1'); // the title is not a button
  assert.ok(await page.$('#intro.ready:not(.entering)'), 'clicking beside the buttons does nothing');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('#intro'), undefined, { timeout: 15000 });
  await shoot('entered-grand');
  assert.deepEqual(errors, []);
  console.log('ok   start screen: two halls, default grand, switch keeps parameters, both can be entered, no console errors');
} finally {
  await browser.close();
}
