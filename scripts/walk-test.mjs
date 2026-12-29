// Walk test through the REAL controls: node scripts/walk-test.mjs [--headed] [--out=walk]
// Loads / (no ?cam), clicks the intro, requests pointer lock via that click, then holds W/A/D/Shift and steers with
// mouse-movement events (PointerLockControls) along: lounge -> stair -> kiosk / column bumps -> gates open without a
// ticket (quiet station) -> booking window closed ("No departures") -> Concierge bell books the Flagship (suite ticket,
// board row 1) -> gate lane -> FW -> footbridge: FW stair (flights + landings) -> deck over the Grove (y 11.3)
// -> FE stair -> FE, then the F track edge. Asserts stair descent, landings, deck height, no collisions, no track walking.
// Then boards the Flagship through the Atrium portal and runs the Promenade to the Bow and nose -> tail (frame times).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { launch, open } from './lib.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d;
const headed = process.argv.includes('--headed');
const outDir = path.join(root, 'shots', arg('out', 'walk'));
await fs.mkdir(outDir, { recursive: true });

const COLS_X = [-23, 23], COLS_Z = [20, 32, 44, 56, 68, 80];
const KIOSK = [0, 50, 3.5];
const L = JSON.parse(execFileSync(path.join(root, 'node_modules/.bin/tsx'), ['-e', "import { FOOTBRIDGE, ISLANDS, TRACKS, PLAYER } from './src/layout'; console.log(JSON.stringify({ FOOTBRIDGE, ISLANDS, TRACKS: TRACKS.map((t) => t.id), eye: PLAYER.eyeHeight }))"], { cwd: root, encoding: 'utf8' }));
const FB = L.FOOTBRIDGE;
const isl = (id) => L.ISLANDS.find((i) => i.id === id);
const FW = isl('FW'), FE = isl('FE');
const OBSTACLES = JSON.parse(execFileSync(path.join(root, 'node_modules/.bin/tsx'), [path.join(root, 'scripts/dump-obstacles.ts')], { encoding: 'utf8' }));
const browser = await launch({ headed });
const { page, errors } = await open(browser, 'q=med', { noHmr: true });
let failures = 0;
const check = (c, m) => { if (!c) { failures++; console.log(`FAIL ${m}`); } };

// Enter through the real intro button (a trusted click = user gesture => pointer lock + audio start).
await page.click('#intro .prompt');
await page.waitForTimeout(2500); // fade
let locked = await page.evaluate(() => window.__meridian.locked());
console.log(`pointer lock after intro click: ${locked}`);
if (!locked) {
  await page.mouse.click(720, 450);
  await page.waitForTimeout(300);
  locked = await page.evaluate(() => window.__meridian.locked());
  console.log(`pointer lock after extra click: ${locked}`);
}
if (!locked) {
  console.log('NOTE: pointer lock NOT obtained; movement keys are ignored by the controller when unlocked.');
  await browser.close();
  process.exit(2);
}

const state = () => page.evaluate(() => {
  const m = window.__meridian;
  return { x: m.camera.position.x, y: m.camera.position.y, z: m.camera.position.z, yaw: m.camera.rotation.y, pitch: m.camera.rotation.x, fx: m.feet.x, fy: m.feet.y, fz: m.feet.z };
});
const look = async (dyaw) => { // positive dyaw = turn left (yaw increases); mouse right => yaw decreases
  const mx = -dyaw / 0.002;
  await page.evaluate((mx) => document.dispatchEvent(new MouseEvent('mousemove', { movementX: mx, movementY: 0 })), mx);
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const samples = [];
const aboardSamples = [];
let sink = samples; // goto() records into this (the boarding segment keeps its samples apart: Deck 1 is off-island)
let shotN = 0;
const shot = async (name) => page.screenshot({ path: path.join(outDir, `${String(++shotN).padStart(2, '0')}_${name}.png`) });

/** Walk toward (tx,tz) holding W (+ optional Shift / strafe), steering by mouse. Stops within `tol` m. */
async function goto(tx, tz, { run = false, tol = 0.8, strafe = null, maxMs = 60000, label = '', bump = false, turnFirst = false, settle = false } = {}) {
  if (turnFirst) {
    // face the target standing still (no arcing across a void or down a stair while turning)
    for (let k = 0; k < 60; k++) {
      const s = await state();
      const err = wrap(Math.atan2(-(tx - s.fx), -(tz - s.fz)) - s.yaw);
      if (Math.abs(err) < 0.06) break;
      await look(Math.max(-0.35, Math.min(0.35, err)));
      await page.waitForTimeout(30);
    }
  }
  await page.keyboard.down('KeyW');
  if (run) await page.keyboard.down('ShiftLeft');
  if (strafe) await page.keyboard.down(strafe);
  const t0 = Date.now();
  let last = null;
  let still = Date.now(), stillPos = null;
  for (;;) {
    const s = await state();
    // bump runs end when the player has stopped moving for 2 s (robust to slow frame rates), not on a fixed wall clock
    if (bump) {
      if (!stillPos || Math.hypot(s.fx - stillPos.fx, s.fz - stillPos.fz) > 0.05) { stillPos = s; still = Date.now(); }
      else if (Date.now() - still > 2000) break;
    }
    sink.push({ ...s, label });
    const dx = tx - s.fx, dz = tz - s.fz;
    if (Math.hypot(dx, dz) < tol) break;
    if (Date.now() - t0 > (bump ? Math.max(maxMs, 40000) : maxMs)) { if (!bump) check(false, `timeout walking to (${tx},${tz}) from (${s.fx.toFixed(1)},${s.fz.toFixed(1)}) feet y ${s.fy.toFixed(2)} yaw ${s.yaw.toFixed(2)} pitch ${s.pitch?.toFixed(2)}`); break; }
    const want = Math.atan2(-dx, -dz);
    let err = wrap(want - s.yaw);
    // Strafing offsets the heading: compensate so the net travel still points at the target.
    if (strafe) err = wrap(err + (strafe === 'KeyA' ? -0.5 : 0.5) * 0.0);
    await look(Math.max(-0.12, Math.min(0.12, err)));
    last = s;
    await page.waitForTimeout(40);
  }
  if (strafe) await page.keyboard.up(strafe);
  if (run) await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  if (settle) await page.waitForTimeout(450); // let the walk velocity die away before the next leg
}

// --- route ---------------------------------------------------------------------------------------------------
const ui = () => page.evaluate(() => window.__meridian.ticketUi());
const waitFor = async (fn, ms, label, arg) => {
  const t0 = Date.now();
  for (;;) {
    const r = await page.evaluate(fn, arg);
    if (r) return r;
    if (Date.now() - t0 > ms) { check(false, `timeout waiting for ${label}`); return null; }
    await page.waitForTimeout(150);
  }
};

// --board-only: skip the station route (ticket handed over, feet set on FE south of the portal) and board directly
if (process.argv.includes('--board-only')) {
  await page.evaluate(([F, x]) => { window.__meridian.setTicket(F); window.__meridian.feet.set(x, 0, 276); }, [L.TRACKS.indexOf('F'), FE.xMin + 1.1]);
  await page.waitForTimeout(500);
  await boardFlagship();
  console.log(`console errors: ${errors.length}${errors.length ? '\n' + errors.join('\n') : ''}`);
  check(errors.length === 0, 'console errors');
  console.log(failures === 0 ? 'WALK TEST PASS (board only)' : `WALK TEST FAIL (${failures})`);
  await browser.close();
  process.exit(failures ? 1 : 0);
}
// 0. lounge start: balcony, y = 6, facing the hall
const s0 = await state();
check(Math.abs(s0.fy - 6) < 1e-6 && Math.abs(s0.fz - 3) < 1e-6, `start pose feet (${s0.fx}, ${s0.fy}, ${s0.fz})`);
check(await page.evaluate(() => window.__meridian.ticket === null), 'starts without a ticket');
await shot('balcony_start');
// 1. balcony: strafe with D (right = -X) and A a little (real keys), then walk to the stair head
await page.keyboard.down('KeyA'); await page.waitForTimeout(500); await page.keyboard.up('KeyA');
await page.keyboard.down('KeyD'); await page.waitForTimeout(500); await page.keyboard.up('KeyD');
await goto(0, 6.5, { label: 'balcony' });
// 2. down the stair (z 8 -> 20), walking at normal pace
await goto(0, 19.5, { label: 'stair' });
await shot('stair_foot');
// 3. to the concourse, run (Shift) to the kiosk, bump into it, bump into a column, around the kiosk
await goto(0, 35, { run: true, label: 'concourse' });
await goto(0, 50, { run: true, bump: true, maxMs: 4000, label: 'bump-kiosk' }); // straight into the kiosk
const k = await state();
console.log(`bump into kiosk: stopped ${Math.hypot(k.fx, k.fz - 50).toFixed(2)} m from its centre (footprint 3.5)`);
check(Math.hypot(k.fx, k.fz - 50) > 3.5, 'walked into the kiosk');
await goto(-12, 32, { run: true, label: 'to-column' });
await goto(-23, 32, { run: true, bump: true, maxMs: 3500, label: 'bump-column' }); // straight into a column
const c = await state();
console.log(`bump into column: stopped ${Math.hypot(c.fx + 23, c.fz - 32).toFixed(2)} m from its axis (shaft r 1.0)`);
check(Math.hypot(c.fx + 23, c.fz - 32) > 1.0, 'walked into a column');
await goto(-7, 36, { run: true, label: 'concourse2' });
await goto(-7, 50, { run: true, label: 'kiosk-west' });
await shot('kiosk_west');
await goto(-3, 60, { run: true, label: 'kiosk-north' });
await goto(-14, 62, { run: true, label: 'skirt-oculus' }); await goto(-14, 85, { run: true, label: 'skirt-oculus' }); // Meridian Deep: the oculus now sits on the straight line north (x -12..-8.4 throat also avoided)
await goto(0, 85, { run: true, label: 'to-gates' });

// 4. TICKETS: gates require a ticket (Option 2A — Booking Office or Concierge opens any bank).
check(await page.evaluate(() => window.__meridian.ticket === null), 'holding a ticket before the gates');
await goto(0, 92.6, { tol: 0.4, label: 'lane-approach' });
await page.waitForTimeout(400);
const gp = await ui();
console.log(`gate prompt without a ticket: "${gp.prompt}"`);
check(/Ticket required/.test(gp.prompt), 'gates must ask for a ticket without one');
await goto(0, 99.5, { tol: 0.5, bump: true, maxMs: 9000, label: 'lane' });
const g0 = await state();
console.log(`no ticket: stopped at z=${g0.fz.toFixed(2)}`);
check(g0.fz < 94.4, 'gates let a ticketless player through');
await shot('gates_closed_no_ticket');

// 5. the booking office windows are open: prompt offers Platforms 1–4, E issues a classic ticket and opens the gates
await goto(0, 85, { run: true, label: 'to-booking' });
await goto(-14, 85, { run: true, label: 'skirt-oculus3' }); await goto(-14, 62, { run: true, label: 'skirt-oculus3' });
await goto(-10, 40, { run: true, label: 'to-booking' });
await goto(-20.5, 14, { run: true, label: 'to-booking' });
await goto(-20.5, 9.4, { tol: 0.3, label: 'window' });
await page.waitForTimeout(500);
const ws = await state();
console.log(`at window: feet (${ws.fx.toFixed(2)}, ${ws.fy.toFixed(2)}, ${ws.fz.toFixed(2)}) yaw ${ws.yaw.toFixed(2)}`);
const wp = await ui();
console.log(`window prompt: "${wp.prompt}"`);
check(/Book a ticket/.test(wp.prompt), 'no "Book a ticket" prompt at the window');
await shot('window_open');
await page.keyboard.press('KeyE');
await waitFor(() => window.__meridian.ticket !== null, 3000, 'classic ticket issued');
const classicTicket = await page.evaluate(() => window.__meridian.ticket);
console.log(`classic ticket: ${JSON.stringify(classicTicket)}`);
check(classicTicket && ['1', '2', '3', '4'].includes(classicTicket.platform) && classicTicket.track !== L.TRACKS.indexOf('F'), `classic ticket must be Platforms 1–4, got ${classicTicket?.platform}`);
await page.keyboard.press('KeyE'); // dismiss classic ticket card
await page.waitForTimeout(1900);

// 6. the Concierge bell books the Flagship: suite ticket, track F reserved, board row 1 FLAGSHIP
await goto(-12, 22, { run: true, label: 'to-concierge' });
await goto(12, 22, { run: true, label: 'to-concierge' });
await goto(20, 15, { run: true, label: 'to-concierge' });
await goto(20, 11.4, { tol: 0.3, label: 'concierge' });
await page.waitForTimeout(500);
const bp = await ui();
console.log(`bell prompt: "${bp.prompt}"`);
check(/Ring for the concierge/.test(bp.prompt), 'no "Ring for the concierge" prompt at the bell');
await shot('concierge_prompt');
await page.keyboard.press('KeyE');
await waitFor(() => window.__meridian.ticket !== null, 3000, 'Flagship ticket issued');
const ticket = await page.evaluate(() => window.__meridian.ticket);
console.log(`ticket: ${JSON.stringify(ticket)}`);
const fIdx = L.TRACKS.indexOf('F');
check(ticket && ticket.platform === 'FLAGSHIP' && ticket.track === fIdx, `ticket platform/track ${ticket?.platform}/${ticket?.track}`);
check(ticket && /^(Grand Suite [1-4]|Suite ([1-9]|1[0-2]))$/.test(ticket.suite ?? ''), `ticket suite ${ticket?.suite}`);
check(ticket && ticket.car === undefined && ticket.seat === undefined, 'Flagship ticket carries car / seat');
check(ticket && /^GM-F\d{6}$/.test(ticket.serial), `serial ${ticket?.serial}`);
await page.waitForTimeout(2300);
const cardUi = await ui();
check(cardUi.card === 'holding' || cardUi.card === 'entering', `ticket card not visible: ${cardUi.card}`);
const cardText = await page.evaluate(() => document.getElementById('gm-ticket-card').textContent ?? '');
check(/Suite/.test(cardText) && !/\bCar\b/.test(cardText) && !/\bSeat\b/.test(cardText) && /FLAGSHIP/.test(cardText), `card shows Suite, not Car / Seat: ${cardText.replace(/\s+/g, ' ').slice(0, 160)}`);
await shot('ticket_card');
const bd = await page.evaluate(() => window.__meridian.trains().reserved);
console.log(`reserved tracks after the bell: ${JSON.stringify(bd)}`);
check(bd.includes('F'), 'the Flagship is not reserved for the ticket');
const board = await waitFor(() => { const b = window.__meridian.board?.(); return b && b[0].plat === 'FLAGSHIP' ? b : null; }, 6000, 'board row 1 FLAGSHIP');
console.log(`board row 1: ${JSON.stringify(board?.[0])}`);
check(board && ['BOARDING', 'DUE'].includes(board[0].rem) && board[0].dest !== '', `board row 1 ${JSON.stringify(board?.[0])}`);
check(board && board.slice(1, 5).every((r) => ['1', '2', '3', '4'].includes(r.plat) && r.dest !== '' && r.rem !== ''), `board rows 2–5 must show live Platforms 1–4: ${JSON.stringify(board?.slice(1, 5))}`);
// E dismisses the card into the corner badge
await page.keyboard.press('KeyE');
await page.waitForTimeout(1900);
const badgeUi = await ui();
check(badgeUi.card === 'idle' && badgeUi.badge, `badge state after dismiss: ${JSON.stringify(badgeUi)}`);
await shot('ticket_badge');
const tk2 = await page.evaluate(() => window.__meridian.ticket);
check(tk2 && tk2.serial === ticket.serial, 'E that dismissed the card must not issue a second ticket');

// back through the gates (centre bank, lane centre x = 0)
await goto(12, 22, { run: true, label: 'to-gates2' });
await goto(-8, 40, { run: true, label: 'to-gates2' });
await goto(-14, 62, { run: true, label: 'skirt-oculus2' }); await goto(-14, 85, { run: true, label: 'skirt-oculus2' });
await goto(0, 85, { run: true, label: 'to-gates2' });
await shot('gates_approach');
await goto(0, 94.2, { tol: 0.5, label: 'lane-approach' });
await goto(0, 99.5, { tol: 0.5, bump: true, maxMs: 9000, label: 'lane' });
const g1 = await state();
console.log(`with ticket: through the lane to z=${g1.fz.toFixed(2)}`);
check(g1.fz > 96, 'could not pass through a gate lane with a ticket');

// 7. onto FW (the Flagship-side promenade) and along it to the footbridge stair foot
const fwc = FB.stairCentersX[1], fec = FB.stairCentersX[2];
const promFW = FW.xMax - 1.1; // between the stair block and the platform-edge doors
await goto(0, 104, { label: 'cross' });
await goto(promFW, 112, { run: true, label: 'cross' });
await goto(promFW, FB.stairBottomZ - 6, { run: true, label: 'fw' });
await goto(fwc, FB.stairBottomZ - 1.5, { label: 'fw' });
await shot('fw_stair_foot');

// 8. BRIDGE: climb the FW stair flight by flight; every landing is a level floor at its table height
for (const [i, l] of FB.stairLandings.entries()) {
  await goto(fwc, (l.zMin + l.zMax) / 2, { tol: 0.35, label: 'bridge-stair' });
  const s = await state();
  console.log(`landing ${i + 1}: feet (${s.fx.toFixed(2)}, ${s.fy.toFixed(3)}, ${s.fz.toFixed(2)}) table y ${l.y.toFixed(3)}`);
  check(Math.abs(s.fy - l.y) < 0.02, `landing ${i + 1} not walkable at y ${l.y.toFixed(3)} (feet y ${s.fy.toFixed(3)})`);
  if (i === 1) await shot('bridge_landing');
}
await goto(fwc, FB.centerZ, { tol: 0.4, label: 'bridge-stair' });
const dk = await state();
console.log(`on the deck: feet (${dk.fx.toFixed(2)}, ${dk.fy.toFixed(2)}, ${dk.fz.toFixed(2)}) eye y ${dk.y.toFixed(2)}`);
check(Math.abs(dk.fy - FB.deckTopY) < 0.02, `did not reach the deck (y ${FB.deckTopY}): ${dk.fy.toFixed(2)}`);
check(Math.abs(dk.y - (FB.deckTopY + L.eye)) < 0.05, `eye height on the deck ${dk.y.toFixed(2)} (expected ${(FB.deckTopY + L.eye).toFixed(2)})`);
// across the deck over the Flagship, at walking pace on the centre line
await goto(0, FB.centerZ, { tol: 0.5, label: 'deck' });
await shot('bridge_deck');
// cannot fall off: press into the south rail over F (no stair head there) and the north rail
await goto(0, FB.zMin - 12, { bump: true, maxMs: 2500, label: 'deck-rail' });
const railS = await state();
check(Math.abs(railS.fy - FB.deckTopY) < 0.02 && railS.fz >= FB.zMin, `fell off / crossed the south rail: y ${railS.fy.toFixed(2)} z ${railS.fz.toFixed(2)}`);
await goto(0, FB.centerZ, { tol: 0.5, label: 'deck' });
await goto(0, FB.zMax + 12, { bump: true, maxMs: 2500, label: 'deck-rail' });
const railN = await state();
check(Math.abs(railN.fy - FB.deckTopY) < 0.02 && railN.fz <= FB.zMax, `fell off / crossed the north rail: y ${railN.fy.toFixed(2)} z ${railN.fz.toFixed(2)}`);
await goto(fec, FB.centerZ, { tol: 0.5, label: 'deck' });
// down the FE stair
await goto(fec, FB.stairTopZ - 0.6, { tol: 0.4, label: 'stair-head' });
await goto(fec, FB.stairBottomZ - 1.5, { label: 'descend' });
await goto(FE.xMin + 1.1, FB.stairBottomZ - 6, { label: 'descend' });
const dn = await state();
console.log(`descended: feet (${dn.fx.toFixed(2)}, ${dn.fy.toFixed(2)}, ${dn.fz.toFixed(2)})`);
check(Math.abs(dn.fy) < 0.02 && dn.fx > FE.xMin && dn.fx < FE.xMax, 'did not come back down onto FE at y 0');
await shot('descended_fe');
// 9. along FE and into the F track edge: the platform holds
await goto(FE.xMin + 1.1, 160, { run: true, label: 'fe' });
await goto(-6, 160, { run: true, bump: true, maxMs: 3500, label: 'bump-track' });
const trackSide = await state();
console.log(`bump into the F track edge: stopped at x=${trackSide.fx.toFixed(2)} (FE ${FE.xMin}..${FE.xMax})`);
check(trackSide.fx >= FE.xMin, 'walked off FE onto the Flagship track');
const finFE = await state();

// 10. BOARD THE FLAGSHIP (Phase 3 Task 3): along FE to the Atrium portal; with the ticket the doors open; through the
// east threshold into the Deck-1 hall (the 'aboard' hold rises), up the Atrium stair onto the Promenade, run to the
// Bow, then nose -> tail. An in-page recorder logs every frame interval: none may exceed 50 ms while aboard.
async function boardFlagship() {
  const R = JSON.parse(execFileSync(path.join(root, 'node_modules/.bin/tsx'), [path.join(root, 'scripts/dump-flagship-route.ts')], { encoding: 'utf8' }));
  const FT = L.TRACKS.indexOf('F');
  // the walk to here took minutes: make sure the train is (still) standing there, with room for the boarding
  await waitFor((F) => { const t = window.__meridian.traffic.trainOnPlatform(F); return t && t.kind === 'dwell' && window.__meridian.traffic.phaseOf(t) === 'dwell'; }, 240000, 'the Flagship docked', FT);
  await page.evaluate((F) => { const t = window.__meridian.traffic.trainOnPlatform(F); if (t) t.dwell = Math.max(t.dwell, t.dwellT + 120); }, FT);
  sink = aboardSamples;
  // round the concierge podium and the stanchions: come down FE outside them, then up the carpet to the portal
  await goto(FE.xMin + 1.1, R.portalZ - 16, { run: true, tol: 0.4, label: 'fe-portal' }); // inside the footbridge stair block
  await goto(FE.xMax - 2.2, R.portalZ - 8, { run: true, tol: 0.4, label: 'fe-portal' });
  await goto(FE.xMax - 2.2, R.portalZ, { tol: 0.3, label: 'fe-portal' });
  await goto(FE.xMin + 1.1, R.portalZ, { tol: 0.3, label: 'fe-portal' });
  const doorsOpen = await waitFor(() => { const m = window.__meridian; return m.safety().open.some((o) => o >= 0.999) && m.flagshipDoors().atrium.east >= 0.999; }, 20000, 'Flagship doors open with the ticket');
  check(!!doorsOpen, 'doors did not open for the ticket holder');
  await waitFor(() => window.__meridian.flagshipSections().built.every(Boolean), 30000, 'every interior section built');
  // frame recorder (frame intervals while aboard)
  await page.evaluate(() => {
    const r = (window.__frames = { on: false, dts: [], spikes: [], last: 0 });
    const loop = (t) => { if (r.on && r.last) { const d = t - r.last; r.dts.push(d); if (d > 50) r.spikes.push([Math.round(d), Math.round(window.__meridian.feet.z * 10) / 10]); } r.last = t; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  await shot('board_portal');
  await goto(1.2, R.portalZ, { tol: 0.3, label: 'board' });
  const hall = await state();
  const hold = await page.evaluate((F) => ({ reasons: window.__meridian.traffic.holdReasons(F), aboard: window.__meridian.safety().aboard }), FT);
  console.log(`boarded: feet (${hall.fx.toFixed(2)}, ${hall.fy.toFixed(2)}, ${hall.fz.toFixed(2)}), holds ${JSON.stringify(hold)}`);
  check(Math.abs(hall.fx - 1.2) < 0.35 && Math.abs(hall.fy) < 0.02, `did not board onto Deck 1 (feet ${hall.fx.toFixed(2)}, ${hall.fy.toFixed(2)})`);
  check(hold.aboard && hold.reasons.includes('aboard'), `no 'aboard' hold on Deck 1: ${JSON.stringify(hold)}`);
  await shot('aboard_hall');
  await page.evaluate(() => { window.__frames.on = true; });
  for (const [i, [x, z]] of R.stair.entries()) await goto(x, z, { tol: 0.28, label: 'atrium-stair', turnFirst: i < 3, settle: i < 2 }); // round the floating stair
  const top = await state();
  check(Math.abs(top.fy - R.deck2Y) < 0.02, `top of the Atrium stair: feet y ${top.fy.toFixed(2)}`);
  // run the long straights, walk the short turns off the Atrium landing (no overshoot down the stair)
  const leg = async (x, z, label) => { const s0 = await state(); const far = Math.hypot(x - s0.fx, z - s0.fz) > 15; await goto(x, z, { run: far, tol: far ? 0.6 : 0.25, label, maxMs: 180000, turnFirst: true, settle: true }); };
  for (const [x, z] of R.toNose) await leg(x, z, 'to-nose');
  const nose = await state();
  await shot('promenade_bow');
  for (const [x, z] of R.toTail) await leg(x, z, 'nose-tail');
  const tail = await state();
  await shot('promenade_stern');
  await page.evaluate(() => { window.__frames.on = false; });
  const fr = await page.evaluate(() => { const d = window.__frames.dts; const s = [...d].sort((a, b) => a - b); return { n: d.length, max: s.at(-1) ?? 0, p99: s[Math.floor(s.length * 0.99)] ?? 0, mean: d.reduce((a, b) => a + b, 0) / Math.max(1, d.length), over50: d.filter((x) => x > 50).length, spikes: window.__frames.spikes.slice(0, 12) }; });
  const secs = await page.evaluate(() => window.__meridian.flagshipSections().stats);
  console.log(`aboard walk: nose at z ${nose.fz.toFixed(1)}, tail at z ${tail.fz.toFixed(1)}; ${fr.n} frames, mean ${fr.mean.toFixed(1)} ms (${(1000 / fr.mean).toFixed(0)} fps), p99 ${fr.p99.toFixed(1)} ms, max ${fr.max.toFixed(1)} ms, > 50 ms: ${fr.over50} ${JSON.stringify(fr.spikes)}; sections ${JSON.stringify(secs)}`);
  check(nose.fz < R.toNose.at(-1)[1] + 0.5, `did not reach the Bow (z ${nose.fz.toFixed(1)})`);
  check(tail.fz > R.toTail.at(-1)[1] - 0.5, `did not reach the Stern (z ${tail.fz.toFixed(1)})`);
  check(aboardSamples.filter((q) => ['to-nose', 'nose-tail'].includes(q.label)).every((q) => Math.abs(q.fy - R.deck2Y) < 0.02), 'left Deck 2 on the Promenade walk');
  check(fr.n > 300 && fr.over50 === 0, `${fr.over50} frames over 50 ms while walking aboard (max ${fr.max.toFixed(1)} ms)`);
  const trainsAfter = await page.evaluate((F) => { const t = window.__meridian.traffic.trainOnPlatform(F); return t ? window.__meridian.traffic.phaseOf(t) : null; }, FT);
  check(trainsAfter === 'dwell', `the Flagship left with the player aboard (${trainsAfter})`);
  sink = samples;
}
await boardFlagship();

// --- assertions ----------------------------------------------------------------------------------------------
const ys = samples.filter((s) => s.fz >= 8 && s.fz <= 20 && s.label !== 'balcony' || s.label === 'stair').map((s) => s.fy);
let monotone = true, maxDrop = 0;
for (let i = 1; i < ys.length; i++) { if (ys[i] > ys[i - 1] + 1e-6) monotone = false; maxDrop = Math.max(maxDrop, ys[i - 1] - ys[i]); }
const eyes = samples.filter((s) => s.label === 'stair' || s.label === 'balcony').map((s) => s.y);
console.log(`stair: feet y ${ys[0]?.toFixed(2)} -> ${ys.at(-1)?.toFixed(2)} over ${ys.length} samples; monotone=${monotone}; max single-sample drop ${maxDrop.toFixed(3)} m; eye y first ${eyes[0]?.toFixed(2)} last ${eyes.at(-1)?.toFixed(2)}`);
check(monotone, 'feet y not monotonic on the stair');
check(Math.abs(ys[0] - 6) < 0.3 && Math.abs(ys.at(-1) - 0) < 0.3, 'stair did not go 6 -> 0');
let minObs = Infinity, minCol = Infinity, minKiosk = Infinity, maxZ = -Infinity, offTrack = 0;
for (const s of samples) {
  for (const cx of COLS_X) for (const cz of COLS_Z) minCol = Math.min(minCol, Math.hypot(s.fx - cx, s.fz - cz));
  minKiosk = Math.min(minKiosk, Math.hypot(s.fx - KIOSK[0], s.fz - KIOSK[1]));
  for (const o of OBSTACLES) if (o.level === undefined || Math.abs(s.fy - o.level) < 1.0) minObs = Math.min(minObs, Math.hypot(s.fx - o.x, s.fz - o.z) - o.r);
  maxZ = Math.max(maxZ, s.fz);
  if (s.fz > 110 && s.fy < 1 && !L.ISLANDS.some((i) => s.fx >= i.xMin && s.fx <= i.xMax)) offTrack++;
}
console.log(`min distance to a column axis ${minCol.toFixed(2)} m (shaft r 1.0), to kiosk centre ${minKiosk.toFixed(2)} m (footprint 3.5), max z ${maxZ.toFixed(1)}, samples off every island in the shed: ${offTrack}`);
check(minCol > 1.0, 'entered a column');
console.log(`closest approach to any prop obstacle (benches, lamps, signs; ${OBSTACLES.length} circles): ${minObs.toFixed(2)} m clear of footprint`);
check(minObs > 0, 'entered a prop obstacle');
check(minKiosk > 3.5, 'entered the kiosk');
check(offTrack === 0, 'left an island (track side)');
check(maxZ > FB.zMin, `did not reach the footbridge (max z ${maxZ.toFixed(1)})`);
const climb = samples.filter((s) => s.label === 'bridge-stair').map((s) => s.fy);
let climbOk = true;
for (let i = 1; i < climb.length; i++) if (climb[i] < climb[i - 1] - 1e-6) climbOk = false;
console.log(`bridge stair: feet y ${climb[0]?.toFixed(2)} -> ${climb.at(-1)?.toFixed(2)} over ${climb.length} samples; never dropped=${climbOk}`);
check(climbOk && climb.length > 10, 'feet y dropped while climbing the bridge stair');
const deckSamples = samples.filter((s) => s.label === 'deck');
const offDeck = deckSamples.filter((s) => Math.abs(s.fy - FB.deckTopY) >= 0.02);
check(deckSamples.length > 5 && offDeck.length === 0, `deck samples left y ${FB.deckTopY}: ${offDeck.slice(0, 5).map((s) => `(${s.fx.toFixed(2)}, ${s.fy.toFixed(2)}, ${s.fz.toFixed(2)})`).join(' ')}`);
const fin = finFE;
console.log(`final feet before boarding (${fin.fx.toFixed(1)}, ${fin.fy.toFixed(2)}, ${fin.fz.toFixed(1)})`);
check(fin.fx >= FE.xMin && fin.fx <= FE.xMax && Math.abs(fin.fy) < 0.02, 'ended outside FE');
console.log(`console errors: ${errors.length}${errors.length ? '\n' + errors.join('\n') : ''}`);
check(errors.length === 0, 'console errors');
console.log(failures === 0 ? 'WALK TEST PASS' : `WALK TEST FAIL (${failures})`);
await browser.close();
process.exit(failures ? 1 : 0);
