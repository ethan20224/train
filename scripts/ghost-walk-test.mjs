// Ghost Station through the REAL controls: node scripts/ghost-walk-test.mjs [--headed] [--q=med|auto] [--shots=dir]
// hall -> F1 (grille) -> L1 -> hidden door -> passage -> platform -> wooden car -> north end -> back out to L1.
import { launch, open } from './lib.mjs';
const headed = process.argv.includes('--headed');
const browser = await launch({ headed });
const { page, errors } = await open(browser, `q=${process.argv.find((a) => a.startsWith('--q='))?.slice(4) ?? 'med'}`, { noHmr: true });
let failures = 0;
const check = (c, m) => { if (!c) { failures++; console.log(`FAIL ${m}`); } else console.log(`ok   ${m}`); };
await page.click('#intro .prompt');
await page.waitForTimeout(2500);
if (!(await page.evaluate(() => window.__meridian.locked()))) { await page.mouse.click(720, 450); await page.waitForTimeout(300); }
if (!(await page.evaluate(() => window.__meridian.locked()))) { console.log('NOTE: no pointer lock'); await browser.close(); process.exit(2); }
const state = () => page.evaluate(() => { const m = window.__meridian; return { yaw: m.camera.rotation.y, pitch: m.camera.rotation.x, ey: m.camera.position.y, fx: m.feet.x, fy: m.feet.y, fz: m.feet.z, metro: m.metro(), ghost: m.scene.getObjectByName('metro').userData.getGhostState(), calls: m.drawCalls, prompt: m.ticketUi().prompt }; });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const look = (dyaw, dpitch = 0) => page.evaluate(([mx, my]) => document.dispatchEvent(new MouseEvent('mousemove', { movementX: mx, movementY: my })), [-dyaw / 0.002, -dpitch / 0.002]);
async function aimAt(tx, ty, tz) {
  for (let i = 0; i < 4; i++) {
    const s = await state();
    const dx = tx - s.fx, dy = ty - s.ey, dz = tz - s.fz;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz) || 1);
    await look(wrap(yaw - s.yaw), pitch - s.pitch);
    await page.waitForTimeout(40);
  }
}
async function levelPitch() {
  const s = await state();
  await look(0, -s.pitch);
  await page.waitForTimeout(40);
}
async function goto(tx, tz, { tol = 0.3, maxMs = 90000 } = {}) {
  await page.keyboard.down('KeyW');
  const t0 = Date.now(); let ok = false; let last = null; let lastT = Date.now();
  for (;;) {
    const s = await state(); const dx = tx - s.fx; const dz = tz - s.fz;
    if (Math.hypot(dx, dz) < tol) { ok = true; break; }
    if (Date.now() - t0 > maxMs) break;
    if (!last || Math.hypot(s.fx - last.fx, s.fz - last.fz) > 0.05) { last = s; lastT = Date.now(); } else if (Date.now() - lastT > 5000) break;
    await look(wrap(Math.atan2(-dx, -dz) - s.yaw) * 0.6);
    await page.waitForTimeout(30);
  }
  await page.keyboard.up('KeyW'); await page.waitForTimeout(300);
  const s = await state();
  check(ok, `reach (${tx}, ${tz}) -> (${s.fx.toFixed(2)}, ${s.fy.toFixed(2)}, ${s.fz.toFixed(2)})`);
  return s;
}
const waitFor = async (pred, ms, label) => { const t0 = Date.now(); for (;;) { const s = await state(); if (pred(s)) return s; if (Date.now() - t0 > ms) { check(false, label); return s; } await page.waitForTimeout(200); } };

const marks = [];
const mark = async (name) => { marks.push({ name, i: await page.evaluate(() => window.__frames.length) }); };
await page.evaluate(() => { const d = []; window.__frames = d; let last = performance.now(); const slow = (window.__slow = []); const f = (t) => { d.push(t - last); if (t - last > 50) { const m = window.__meridian; slow.push(`${(t - last).toFixed(0)} ms at (${m.feet.x.toFixed(1)}, ${m.feet.y.toFixed(1)}, ${m.feet.z.toFixed(1)}) ${JSON.stringify(m.scene.getObjectByName('metro').userData.getGhostState())} programs ${m.renderer.info.programs.length}`); } last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
await mark('start');
const shot = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
const snap = async (name) => { if (shot) await page.screenshot({ path: `${shot}/${name}.png` }); };
for (const [x, z] of [[0, 22], [9.2, 50], [9.2, 60.5]]) await goto(x, z, { tol: 0.6 });
await mark('hall walk');
for (let i = 0; i < 6 && Math.abs((await state()).fx - 9.2) > 0.14; i++) { await goto(9.2, 60.6, { tol: 0.4 }); await goto(9.2, 61.6, { tol: 0.12 }); } // line up with the 0.3 m step corridor
let built = null, glimpse = null;
await goto(9.2, 63.6, { tol: 0.3 });
await aimAt(7.65, -7.75, 92.5);
for (let i = 0; i < 400; i++) { // stand on the step and look at the grille
  const s = await state();
  if (s.ghost.built && built === null) built = s.fz;
  if (s.ghost.tier === 'glimpse' && glimpse === null) glimpse = s.fz;
  if (s.fz > 75 && s.fz < 75.3) await snap('ride');
  if (s.fz > 80) break;
  await aimAt(7.65, -7.75, 92.5);
}
check(built !== null && built < 70, `station ready before the grille comes into view (z ${built?.toFixed(1)})`);
check(glimpse !== null, `seen from F1 (from z ${glimpse?.toFixed(1)})`);
await mark('F1 ride');
await goto(9.2, 81.2); await goto(14.6, 81.9);
let s = await state();
check(s.ghost.door === 0 && s.prompt === '', `door shut, no prompt from ${Math.hypot(18.2 - s.fx, 82.2 - s.fz).toFixed(1)} m`);
await goto(17.3, 82.0, { tol: 0.25 });
const emblem = await page.evaluate(() => { const m = window.__meridian.scene.getObjectByName('ghostDoorLeaf').children[0].geometry; m.computeBoundingBox(); const b = m.boundingBox; return [(b.min.x + b.max.x) / 2, -8.66, (b.min.z + b.max.z) / 2]; });
await aimAt(...emblem);
await page.waitForTimeout(120);
s = await state(); check(s.prompt.includes('Press the stone'), `prompt at the emblem (${s.prompt})`);
await snap('emblem');
s = await waitFor((q) => q.ghost.door > 0.99, 6000, 'door opened to a look');
check(s.ghost.door > 0.99, 'door open'); await levelPitch(); await snap('open');
await mark('find the door');
const P1 = await page.evaluate(() => { const a = (7 * Math.PI * 2) / 104; return [21.85 * Math.cos(a), 74 + 21.85 * Math.sin(a)]; });
await goto(...P1, { tol: 0.25 }); await snap('passage');
await goto(15.6, 97.6, { tol: 0.25 }); await aimAt(9, -8.5, 97.6); s = await state(); check(s.ghost.tier === 'inside' && s.ghost.hideVoid && s.ghost.hideSurface, `world above hidden in the passage (${s.calls} calls, ${JSON.stringify(s.ghost)})`);
await goto(10.6, 97.6); await goto(9.4, 105.7, { tol: 0.15 }); await snap('platform');
await mark('passage');
await goto(6.2, 105.7, { tol: 0.15 }); await goto(5.45, 105.9, { tol: 0.12 }); await goto(5.45, 118.2, { tol: 0.15 });
s = await state(); check(s.fx < 5.7 && Math.abs(s.fy + 10) < 0.01, 'walked down the car'); await snap('car');
await goto(9.4, 118.3, { tol: 0.2 }); await goto(9.4, 152); await mark('car and platform');
s = await waitFor((q) => q.ghost.door === 0, 15000, 'door shut behind');
await aimAt(7.65, -8.2, 100); await snap('back'); s = await state(); check(!s.ghost.hideVoid, 'the void shows through the grille from inside');
await goto(9.4, 97.6); await goto(15.6, 97.6, { tol: 0.25 }); await goto(...P1, { tol: 0.25 });
await waitFor((q) => q.ghost.door > 0.99, 8000, 'opens from inside'); await goto(...P1, { tol: 0.15 }); await goto(17.3, 81.8, { tol: 0.25 }); await goto(9.5, 81.6);
s = await state(); check(s.fz < 83.8 && Math.abs(s.fy + 10) < 0.01 && !s.ghost.hideSurface, 'back on the landing, world restored');
await goto(7.0, 80.2, { tol: 0.6 });
await mark('way back');
{
  const all = await page.evaluate(() => window.__frames.slice(1));
  const stat = (a) => { const t = [...a].sort((x, y) => x - y); return { n: t.length, avg: 1000 / (a.reduce((p, q) => p + q, 0) / Math.max(1, a.length)), p95: t[Math.floor(t.length * 0.95)] ?? 0, max: t.at(-1) ?? 0 }; };
  let prev = 1;
  for (const m of marks.slice(1)) { const t = stat(all.slice(prev - 1, m.i - 1)); prev = m.i; console.log(`leg ${m.name.padEnd(18)} n=${String(t.n).padStart(5)} avg=${t.avg.toFixed(1)} fps p95=${t.p95.toFixed(1)} ms max=${t.max.toFixed(1)} ms`); }
  for (const l of (await page.evaluate(() => window.__slow)).sort((a, b) => parseFloat(b) - parseFloat(a)).slice(0, 12)) console.log(`slow frame ${l}`);
  const w = stat(all); check(w.max <= 50, `no frame > 50 ms (max ${w.max.toFixed(1)})`);
}
check(errors.length === 0, `no console errors (${errors.join(' | ')})`);
await browser.close();
console.log(failures ? `\n${failures} FAILURES` : '\nPASS');
process.exit(failures ? 1 : 0);
