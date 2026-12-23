// The sealed station through the REAL controls: node scripts/seal-walk-test.mjs [--headed] [--hall=classic] [--shots=<dir>] (dev server on DEV_URL)
// Ghost Station -> service way -> gallery -> lever -> everything seals -> back up through the wicket in the tunnel's blast door by its wheel (E) and in
// again; garden -> escape stair (both wickets, 228 steps on foot) -> Threshold -> back in and down; lever returned, everything open.
// The player is set down at three places; everything else is walked.
import fs from 'node:fs';
import { launch, open } from './lib.mjs';
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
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

const SEALS = ['hallCap01', 'skyIris01', 'hatches01', 'tunnelDoor01', 'lamps01', 'air01', 'blastDoors01'];
/** Walk up to a wicket, look at its wheel, E, wait for it, go through. */
const wicket = async (id, from, at, to, y) => {
  await goto(...from, y, { tol: 0.25 }); await aimAt(at[0], y + 1.1, at[1]); await page.waitForTimeout(200);
  const p = (await state()).prompt; check(/wheel/i.test(p), `${id}: prompt "${p}"`);
  await page.keyboard.press('KeyE'); await page.waitForTimeout(1250); await snap(`w-${id}-turning`); for (let i = 0; i < 80 && (await state()).sh.seal.wickets[id][1] < 1; i++) await page.waitForTimeout(100); // the door runs on frame time
  check((await state()).sh.seal.wickets[id][1] === 1, `${id}: open`); await snap(`w-${id}-open`);
  await goto(...to, y, { tol: 0.25 }); for (let i = 0; i < 90 && (await state()).sh.seal.wickets[id].some((v) => v > 0); i++) await page.waitForTimeout(100);
  check((await state()).sh.seal.wickets[id].every((v) => v === 0), `${id}: shut and bolted behind`);
};
let s = await state();
check(s.sh.phase === 'idle' && SEALS.every((k) => s.sh[k] === 0) && !s.sh.seal.closures, 'at rest: nothing of the seal is loaded or drawn');
await put(10.2, -10, 156);
for (const [x, z, k] of [[10.2, 163.3, 0], [-4.3, 163.3, 1], [-4.3, 148.8, 2], [10.2, 148.8, 3], [10.2, 134.3, 4], [-4.3, 134.3, 5]]) await goto(x, z, -10 - 5.54 * k);
await goto(-4.3, 131.2, -37.7); await goto(4.6, 130.7, -37.7); await aimAt(5.1, -36.6, 129.62);
await page.keyboard.press('KeyE'); await page.waitForTimeout(300); check((await state()).sh.phase === 'horn', 'E pulls the lever');
await goto(0.2, 130.4, -37.7, { tol: 0.4 }); await aimAt(0, -35, 74);
await phase('sealing', 150000); await page.waitForTimeout(8500); await snap('1-iris');
s = await phase('sealed', 200000); check(SEALS.every((k) => s.sh[k] === 1), 'sealed: every closure home'); await page.waitForTimeout(1200); await snap('2-sealed');
check((await state()).sh.flaps.length === 10 && (await state()).sh.flaps.every((f) => f === 1), 'HALL and SKY and every other flap turned');
await goto(-4.3, 131.2, -37.7);
for (const [x, z, k] of [[-4.3, 134.3, 5], [10.2, 134.3, 4], [10.2, 148.8, 3], [-4.3, 148.8, 2], [-4.3, 163.3, 1], [10.2, 163.3, 0]]) await goto(x, z, -10 - 5.54 * k);
await wicket('tunnel', [10.2, 161.5], [10.2, 160.25], [10.2, 158.7], -10); await goto(10.2, 152, -10);
await wicket('tunnel', [10.2, 159.0], [10.2, 160.25], [10.2, 161.8], -10);
// the garden's side
await put(-27.37, -71.19, 91.6); await page.waitForTimeout(1500);
const Y = -71.09, S = [-26.4, 100.4], R = 2.3, ring = (a) => [S[0] + R * Math.cos(a), S[1] + R * Math.sin(a)];
await wicket('stairFoot', [-27.37, 94.2], [-27.37, 95.05], [-27.37, 96.6], Y);
const a0 = -2.0, a1 = 7 * 2 * Math.PI - 0.8, n = 90, climb = async (dir) => { for (let i = 0; i <= n; i++) { const t = dir > 0 ? i / n : 1 - i / n, [x, z] = ring(a0 + (a1 - a0) * t); await page.keyboard.down('KeyW'); const t0 = Date.now(); while (Date.now() - t0 < 6000) { const q = await state(), dx = x - q.fx, dz = z - q.fz; if (Math.hypot(dx, dz) < 0.45) break; await look(wrap(Math.atan2(-dx, -dz) - q.yaw) * 0.7, (-0.25 * dir * (dir > 0 ? 0 : 1) - q.pitch) * 0.3); await page.waitForTimeout(25); } if (i === 45) await snap(`3-stair-${dir > 0 ? 'up' : 'down'}`); } await page.keyboard.up('KeyW'); };
await climb(1); s = await state(); check(Math.abs(s.fy + 30) < 0.1, `228 steps up, at ${s.fy.toFixed(2)}`); check(s.sh.seal.enclosed, 'the cavern is not drawn from inside the shaft');
const on = (r) => [-r * Math.SQRT1_2, 74 + r * Math.SQRT1_2];
await goto(...on(28), -30); await wicket('stairTop', on(21.6), on(20.32), on(19.1), -30);
await goto(-11, 84.6, -30); await aimAt(0, -32, 74); await snap('4-threshold');
await wicket('stairTop', on(19.2), on(20.32), on(21.7), -30); await goto(...on(28), -30); await goto(...on(34.6), -30); await climb(-1);
s = await state(); check(Math.abs(s.fy - Y) < 0.1, `and down again, at ${s.fy.toFixed(2)}`);
await wicket('stairFoot', [-27.37, 96.4], [-27.37, 95.05], [-27.37, 91.8], Y - 0.11);
// give it back
await put(4.6, -37.7, 130.7); await aimAt(5.1, -36.6, 129.62); await page.keyboard.press('KeyE');
await phase('idle', 90000); await page.waitForTimeout(1500); s = await state(); check(SEALS.every((k) => s.sh[k] === 0), 'released: everything open again');
const fr = (await page.evaluate(() => window.__frames)).slice(60).sort((a, b) => a - b);
console.log(`frames: n ${fr.length}, median ${fr[fr.length >> 1].toFixed(1)} ms, p99 ${fr[Math.floor(fr.length * 0.99)].toFixed(1)} ms, max ${fr.at(-1).toFixed(1)} ms`);
for (const l of await page.evaluate(() => window.__slow)) console.log(`  slow frame ${l}`);
check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failures ? `${failures} FAILED` : 'seal walk passed');
process.exit(failures ? 1 : 0);
