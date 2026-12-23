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
  halls: [...document.querySelectorAll('#intro .hall')].map((b) => ({ id: b.dataset.hall, text: b.innerText.replace(/\s+/g, ' ').trim(), enters: b.classList.contains('prompt'), disabled: b.disabled })),
  search: location.search, pitch: window.__meridian.camera.rotation.x,
  inscription: !!window.__meridian.scene.getObjectByName('inscription'),
}));
const ready = () => page.waitForFunction(() => document.querySelector('#intro.ready') && window.__meridian?.ready, undefined, { timeout: 180000, polling: 100 });
const shoot = async (n) => { await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, `${n}.png`) }); };
try {
  await ready();
  let s = await read();
  assert.deepEqual(s.halls.map((h) => h.id), ['classic', 'grand']);
  assert.match(s.halls[0].text, /Grand Hall \(1910 original\)/);
  assert.match(s.halls[1].text, /Grand Hall \(restored grandeur\)/);
  assert.ok(s.halls[1].enters && !s.halls[1].disabled && !s.halls[0].disabled && s.inscription, 'default is the restored hall, ready to enter');
  await shoot('start-grand');
  await Promise.all([page.waitForURL(/hall=classic/, { waitUntil: 'commit' }), page.click('#intro [data-hall=classic]', { noWaitAfter: true })]);
  await page.waitForFunction(() => document.querySelector('#intro .prompt .state')?.textContent, undefined, { timeout: 60000 });
  await shoot('start-switching');
  await ready();
  s = await read();
  assert.ok(s.halls[0].enters && !s.inscription, 'the original hall is loaded');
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
