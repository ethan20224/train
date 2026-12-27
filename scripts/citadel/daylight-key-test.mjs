// The J key in a real visit: node scripts/citadel/daylight-key-test.mjs   (DEV_URL = a running dev server)
import assert from 'node:assert/strict';
import { launch, open } from '../lib.mjs';
const b = await launch(), init = () => performance.setResourceTimingBufferSize(6000);
const enter = async (q) => { const r = await open(b, q, { noHmr: true, init }); await r.page.evaluate(async () => { const e = performance.getEntriesByType('resource').find((x) => x.name.split('?')[0].endsWith('daylight/state.ts')); window.__d = e && (await import(e.name)).daylight; }); return r; };
const state = (p) => p.evaluate(() => ({ mode: window.__d.mode, hour: window.__d.hour, label: document.querySelector('#gm-day-label.show')?.textContent ?? null }));
{ // inside
  const { page, errors } = await enter('walk=lockconcourse&autostart=1&hall=grand'); await page.waitForTimeout(3000);
  const a = await state(page); await page.waitForTimeout(3000); const c = await state(page); assert.equal(a.mode, 'auto'); assert.ok(c.hour > a.hour && c.hour < a.hour + 0.5, 'the day runs by itself'); console.log(`ok auto: ${a.hour.toFixed(3)} -> ${c.hour.toFixed(3)} h`);
  for (const [mode, title, hour] of [['morning', 'Morning', 9], ['noon', 'Noon', 12], ['evening', 'Evening', 18], ['auto', 'Auto', null]]) {
    await page.keyboard.press('KeyJ'); await page.waitForTimeout(300); const s = await state(page); assert.equal(s.mode, mode); assert.ok(s.label?.startsWith(title), `label ${s.label}`);
    if (hour) { await page.waitForFunction((h) => window.__d.hour === h, hour, { timeout: 60000 }); } console.log(`ok J: ${mode}, "${s.label}"`);
  }
  await page.waitForTimeout(4000); assert.equal((await state(page)).label, null); console.log('ok the label goes again');
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'typing'; document.body.appendChild(i); i.focus(); }); await page.keyboard.press('KeyJ'); assert.equal((await state(page)).mode, 'auto'); await page.evaluate(() => { document.getElementById('typing').remove(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', repeat: true })); }); assert.equal((await state(page)).mode, 'auto'); console.log('ok typing and a held key do nothing');
  assert.deepEqual(errors, []); await page.context().close();
}
{ // the Grand Hall upstairs
  const { page } = await enter('autostart=1&hall=grand'); await page.keyboard.press('KeyJ'); await page.waitForTimeout(300); const s = await state(page); assert.equal(s.mode, 'auto'); assert.equal(s.label, null); console.log('ok outside the shelter J does nothing'); await page.context().close();
}
{ // Classic
  const { page } = await enter('cam=shelterstreet&autostart=1&hall=classic'); await page.keyboard.press('KeyJ'); await page.waitForTimeout(300); assert.equal(await page.evaluate(() => document.getElementById('gm-day-label')), null); const s = await state(page); assert.equal(s.mode, 'noon'); console.log('ok Classic has no J'); await page.context().close();
}
await b.close(); console.log('the J key passes');
