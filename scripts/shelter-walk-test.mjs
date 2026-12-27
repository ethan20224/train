// The shelter through the REAL controls: node scripts/shelter-walk-test.mjs [--headed] [--hall=classic] [--shots=<dir>] (dev server on DEV_URL)
// tunnel mouth -> every flight -> gallery -> lever (E) -> watch the drill from the slot -> boardwalk -> hidden door -> every room of the refuge ->
// up the Deep Way to the gallery -> lever again -> as before; then, in normal service, down the Deep Way and out by the hidden door from inside.
// The player is set down at the mouth and once on the boardwalk; everything else is walked.
import fs from 'node:fs';
import { launch, open } from './lib.mjs';
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
const village = !process.argv.includes('--hall=classic'); // the Restored refuge has a square on the main street: people walk round its fountain and tree
const browser = await launch({ headed: process.argv.includes('--headed') });
const { page, errors } = await open(browser, `q=med&timescale=2&hall=${process.argv.includes('--hall=classic') ? 'classic' : 'grand'}`, { noHmr: true });
let failures = 0;
const check = (c, m) => { if (!c) { failures++; console.log(`FAIL ${m}`); } else console.log(`ok   ${m}`); };
await page.click('#intro .prompt');
await page.waitForTimeout(2500);
if (!(await page.evaluate(() => window.__meridian.locked()))) { await page.mouse.click(720, 450); await page.waitForTimeout(300); }
if (!(await page.evaluate(() => window.__meridian.locked()))) { console.log('NOTE: no pointer lock'); await browser.close(); process.exit(2); }
const state = () => page.evaluate(() => { const m = window.__meridian; return { yaw: m.camera.rotation.y, pitch: m.camera.rotation.x, ey: m.camera.position.y, fx: m.feet.x, fy: m.feet.y, fz: m.feet.z, prompt: m.ticketUi().prompt, sh: m.scene.getObjectByName('metro').userData.getShelterState() }; });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const look = (dyaw, dpitch = 0) => page.evaluate(([mx, my]) => document.dispatchEvent(new MouseEvent('mousemove', { movementX: mx, movementY: my })), [-dyaw / 0.002, -dpitch / 0.002]);
const aimAt = async (tx, ty, tz) => { for (let i = 0; i < 5; i++) { const s = await state(), dx = tx - s.fx, dz = tz - s.fz; await look(wrap(Math.atan2(-dx, -dz) - s.yaw), Math.atan2(ty - s.ey, Math.hypot(dx, dz) || 1) - s.pitch); await page.waitForTimeout(40); } };
const goto = async (tx, tz, y, { tol = 0.3, maxMs = 40000 } = {}) => {
  await page.keyboard.down('KeyW');
  const t0 = Date.now(); let ok = false;
  while (Date.now() - t0 < maxMs) { const s = await state(), dx = tx - s.fx, dz = tz - s.fz; if (Math.hypot(dx, dz) < tol) { ok = true; break; } await look(wrap(Math.atan2(-dx, -dz) - s.yaw) * 0.6, -s.pitch * 0.3); await page.waitForTimeout(25); }
  await page.keyboard.up('KeyW'); await page.waitForTimeout(250);
  const s = await state(); check(ok && (y === undefined || Math.abs(s.fy - y) < 0.15), `walk to (${tx}, ${tz}) -> (${s.fx.toFixed(2)}, ${s.fy.toFixed(2)}, ${s.fz.toFixed(2)})`);
};
const put = async (x, y, z) => { await page.evaluate(([a, b, c]) => { window.__meridian.feet.set(a, b, c); }, [x, y, z]); await page.waitForTimeout(1600); };
const snap = async (n) => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/${n}.png` }); };
const phase = async (p, ms) => { const t0 = Date.now(); for (;;) { const s = await state(); if (s.sh.phase === p) return s; if (Date.now() - t0 > ms) { check(false, `phase ${p} (stuck in ${s.sh.phase})`); return s; } await page.waitForTimeout(100); } };
await page.evaluate(() => { const d = []; window.__frames = d; let last = performance.now(); window.__slow = []; const f = (t) => { const dt = t - last; d.push(dt); last = t; if (dt > 90) { const m = window.__meridian, s = m.scene.getObjectByName('metro').userData.getShelterState(); window.__slow.push(`${dt.toFixed(0)} ms: ${s.phase} at (${m.feet.toArray().map((v) => v.toFixed(0))})`); } requestAnimationFrame(f); }; requestAnimationFrame(f); });

const before = (await state()).sh;
check(before.phase === 'idle' && before.visor01 === 0 && before.door01 === 0, 'nothing found: idle, visor down, door shut');
await put(10.2, -10, 158.6);
for (const [x, z, k] of [[10.2, 163.3, 0], [-4.3, 163.3, 1], [-4.3, 148.8, 2], [10.2, 148.8, 3], [10.2, 134.3, 4], [-4.3, 134.3, 5]]) await goto(x, z, -10 - 5.54 * k);
await goto(-4.3, 131.2, -37.7); await goto(4.6, 130.7, -37.7);
check((await state()).sh.visor01 === 1, 'the visor lifted for the gallery');
await aimAt(5.1, -36.6, 129.62);
check(/seal/i.test((await state()).prompt), `prompt at the lever: "${(await state()).prompt}"`);
await page.keyboard.press('KeyE'); await page.waitForTimeout(200);
check((await state()).sh.phase === 'horn', 'E pulls the lever');
await goto(1.6, 130.4, -37.7, { tol: 0.4 }); await aimAt(0.5, -48, 74);
await page.waitForTimeout(1500); await snap('1-horn');
await phase('trainsIn', 8000); await page.waitForTimeout(9000); await snap('2-trains');
let s = await phase('sealing', 70000); check(s.sh.amber01 > 0.4, `amber already at ${s.sh.amber01.toFixed(2)} when the sealing starts`);
await page.waitForTimeout(3500); await snap('3-sealing');
s = await phase('sealed', 90000); await page.waitForTimeout(900); s = await state();
check(s.sh.flaps.every((f) => f === 1), `every flap turned: ${s.sh.flaps}`);
await snap('4-sealed');
await put(27.37, -71.87, 56.4); await aimAt(27.37, -70.6, 50); await snap('5-door');
const F = -71.76, route = async (list, y = F) => { for (const [x, z] of list) await goto(x, z, y); };
check((await state()).sh.refuge.built, 'the refuge stands behind the open door');
if (village) { await goto(27.37, 50.6, F); await put(27.37, F, 42.4); } else await route([[27.37, 50.5], [27.37, 42.4]]); // Restored: the way in is the garden tunnel and the Great Lock, walked by citadel-walk-test
await route([[30.0, 41.8], [29.8, 38.2], [33.4, 36.8], [35.8, 33.2], [39.9, 33.2]]); await snap('6-command');
await route([...(village ? [[39.9, 40.95], [38.5, 41.1], [38.2, 43.5], [39.2, 43.75]] : [[39.9, 42.4]]), [39.2, 48.6], [45.7, 48.6], [45.7, 50.4], [48.6, 50.5]]); await route([[45.7, 50.4], [45.7, 48.6], [39.2, 48.6], ...(village ? [[39.2, 43.8], [45.2, 43.75], [46.2, 43.0]] : [[39.6, 42.4]]), [47, 42.4], [47, 36.0], [48.4, 33.8], [48.4, 30.6], [59.6, 30.6], [59.6, 28.0], [59.6, 30.6], [59.6, 35.6], [59.6, 30.6], [48.4, 30.6], [48.4, 25.1], [52, 22.8], [52, 19.6]]);
await route([[46, 19.6], [46, 16.4], [46, 19.6], [54.9, 19.6], [54.9, 15.5], [54.9, 19.6], [60.9, 19.6], [60.9, 16.6], [60.9, 19.6], [39.9, 19.6], [39.9, 15.0], [35.4, 14.6], [24.0, 14.6], [23.0, 11.6], [23.0, 8.6], [23.0, 11.6], [24.0, 14.6], [35.4, 14.6], [39.9, 15.0], [39.9, 5.1], [42.9, 5.1], [55, 5.1]]); await snap('7-garden');
await route([[42.9, 5.1], [39.9, 4.8], [36.8, 5.6], [39.9, 4.8], [39.9, -2.4], [39.9, 15], ...(village ? [[39.9, 40.95], [41.3, 41.1], [41.8, 43.4], [42.4, 43.75], [45.2, 43.75], [46.2, 43.0]] : [[39.9, 42.4]]), [61.5, 42.4], [66.4, 42.4]]);
if (village) await put(66.4, F + 6.56, 56);
await goto(66.4, 76, -65.2); await goto(66.4, 141, -56, { maxMs: 60000 }); await goto(-4.3, 141, -37.7, { maxMs: 60000 }); await goto(-4.3, 134.3, -37.7); await goto(-4.3, 131.2, -37.7); await goto(4.6, 130.7, -37.7);
await aimAt(5.1, -36.6, 129.62);
check(/open/i.test((await state()).prompt), `prompt: "${(await state()).prompt}"`);
await page.keyboard.press('KeyE'); await page.waitForTimeout(200);
check((await state()).sh.phase === 'unsealing', 'E returns the lever');
await phase('idle', 60000); await page.waitForTimeout(1500);
// normal service: the refuge can still be reached from above, and its hidden door lets people out into the garden, then is a wall again
await route([[-4.3, 131.2], [-4.3, 134.3], [-4.3, 141]], -37.7); await goto(66.4, 141, -56, { maxMs: 60000 }); if (village) { await goto(66.4, 56, F + 6.56, { maxMs: 60000 }); await put(61, F, 42.4); } else await goto(66.4, 42.4, F, { maxMs: 60000 }); if (village) { await route([[46.2, 43.0], [45.2, 43.75], [38.2, 43.75], [36.6, 42.3]]); check((await state()).sh.radio > 0.2, `the wall radio is playing: ${(await state()).sh.radio.toFixed(2)}`); await snap('8-street'); } if (village) { await route([[27.4, 42.5], [27.37, 43.1]]); await aimAt(27.37, F + 1.3, 44.7); await page.keyboard.press('KeyE'); await page.waitForTimeout(3500); await route([[27.37, 46.35], [23.7, 46.4], [23.7, 50.2], [27.37, 50.6]]); } else await route([[27.37, 42.4], [27.37, 50.0]]); await page.waitForTimeout(3200);
check((await state()).sh.door01 === 1, 'the hidden door opens from inside'); await goto(27.37, 56.45, -71.87); await page.waitForTimeout(3500);
check((await state()).sh.door01 === 0, 'and is a wall again behind them');
await put(0, -46, 100); await page.waitForTimeout(2500);
s = await state();
check(['amber01', 'blastDoors01', 'hiddenDoors01', 'lockers01', 'cots01', 'bathsReserve01', 'door01', 'visor01', 'lever01'].every((k) => s.sh[k] === 0) && s.sh.flaps.every((f) => f === 0), 'everything is as it was');
const fr = (await page.evaluate(() => window.__frames)).slice(60).sort((a, b) => a - b);
check(!(await state()).sh.refuge.place, 'outside');
console.log(`frames: n ${fr.length}, median ${fr[fr.length >> 1].toFixed(1)} ms, p99 ${fr[Math.floor(fr.length * 0.99)].toFixed(1)} ms, max ${fr.at(-1).toFixed(1)} ms`);
for (const l of await page.evaluate(() => window.__slow)) console.log(`  slow frame ${l}`);
check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failures ? `${failures} FAILED` : 'shelter walk passed');
process.exit(failures ? 1 : 0);
