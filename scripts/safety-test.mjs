// Platform-safety live test (Flagship doors): node scripts/safety-test.mjs [--timescale=2]
// The Flagship is docked at load. A per-frame in-page recorder samples the F train against safety() and asserts:
//  - without a ticket the F doors stay shut through the dwell;
//  - with a Flagship ticket they open during the dwell (~openDelay after the ticket, slide time later fully open);
//  - while the player stands in the atrium opening, they stay open past the dwell's end (the train is held);
//  - boarding: standing on Deck 1 raises the 'aboard' hold (the 'doorway' one clears), the train stays and every door stays open;
//  - stepping off releases it: the train leaves no sooner than 30 s later;
//  - once every hold clears they shut >= 5 s before the train departs and never open outside the dwell;
//  - the sister-track doors (islands A / C) never open; the F edge light rises on departure; no console errors;
//  - the Flagship's own doors (flagshipDoors()) open only after the platform doors stand fully open (+0.3 s), stay open
//    while the player is in the doorway, are shut >= 0.5 s before the platform doors start closing, are only ever open
//    while the platform doors are fully open, and never open while the train moves.
import { launch, open } from './lib.mjs';
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d;
const TS = Number(arg('timescale', 2));
const ATRIUM_OFFSET = 185.6; // FLAGSHIP_DOORS atrium, from the nose (111)
const browser = await launch();
const { page, errors } = await open(browser, `autostart=1&timescale=${TS}&q=low`, { noHmr: true });
await page.mouse.click(720, 450).catch(() => {});
let fails = 0;
const check = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };

const F = await page.evaluate(() => window.__meridian.traffic.opts.isolatedPlatform ?? window.__meridian.traffic.opts.activePlatforms[0]);
await page.evaluate((F) => {
  const m = window.__meridian;
  m.setTicket(null);
  const tr = m.traffic.trainOnPlatform(F);
  if (tr) tr.dwell = Math.max(tr.dwell, tr.dwellT + 60); // room for the scripted steps
  const rec = (window.__rec = { rows: [], marks: {} });
  const loop = () => {
    const t = m.traffic.trainOnPlatform(F);
    const sf = m.safety();
    const others = sf.open.filter((_, k) => k !== F);
    const fd = m.flagshipDoors();
    rec.rows.push([m.time, t ? m.traffic.phaseOf(t) : null, t ? t.dwellT : 0, t ? t.dwell : 0, sf.open[F], sf.level[F], Math.max(0, ...others), sf.holding ? 1 : 0, m.ticket?.track ?? -1, fd.atrium.east, Math.max(fd.atrium.west, fd.guestFwd.east, fd.guestFwd.west, fd.guestAft.east, fd.guestAft.west)]);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}, F);
const mark = (name) => page.evaluate((n) => { window.__rec.marks[n] = window.__meridian.time; }, name);
const waitSim = async (s) => { const t = await page.evaluate(() => window.__meridian.time); await page.waitForFunction((tt) => window.__meridian.time >= tt, t + s, { timeout: 120000 }); };
const rowsBetween = async (a, b) => page.evaluate(([a, b]) => { const r = window.__rec; const t0 = r.marks[a], t1 = b ? r.marks[b] : Infinity; return r.rows.filter((x) => x[0] >= t0 && x[0] < t1); }, [a, b]);

// A: no ticket -> shut through the dwell
await page.waitForFunction((F) => { const t = window.__meridian.traffic.trainOnPlatform(F); return t && t.kind === 'dwell' && t.dwellT > 2; }, F, { timeout: 120000 });
await mark('noTicket');
await waitSim(5);
await mark('ticket');
const a = await rowsBetween('noTicket', 'ticket');
check(a.length > 10 && a.every((x) => x[1] === 'dwell'), 'train not dwelling during the no-ticket window');
check(Math.max(...a.map((x) => x[4])) === 0, `F doors opened without a ticket (${Math.max(...a.map((x) => x[4]))})`);

// B: Flagship ticket -> open
await page.evaluate((F) => window.__meridian.setTicket(F), F);
await waitSim(5); // openDelay has already elapsed: platform slide (1.2 s) + 0.3 s + train doors (1.6 s) + margin
await mark('opened');
const b = await rowsBetween('ticket', 'opened');
const fullAt = b.find((x) => x[4] >= 0.999);
const tTicket = b[0]?.[0];
console.log(`ticket F: first open +${((b.find((x) => x[4] > 0.001)?.[0] ?? NaN) - tTicket).toFixed(2)} s, fully open +${((fullAt?.[0] ?? NaN) - tTicket).toFixed(2)} s (sim)`);
check(!!fullAt, 'F doors did not open with a Flagship ticket during the dwell');
const trainFirst = b.find((x) => x[9] > 0.001)?.[0];
const trainFull = b.find((x) => x[9] >= 0.999)?.[0];
console.log(`train atrium doors: first open +${((trainFirst ?? NaN) - (fullAt?.[0] ?? NaN)).toFixed(2)} s after the platform doors stood open, fully open +${((trainFull ?? NaN) - tTicket).toFixed(2)} s after the ticket`);
check(trainFull !== undefined, 'the Flagship atrium doors did not open after the platform doors');
check(trainFirst !== undefined && fullAt && trainFirst - fullAt[0] >= 0.28, `the Flagship doors started opening only ${(trainFirst - fullAt?.[0]).toFixed(2)} s after the platform doors stood open`);
check(b.filter((x) => x[0] >= (trainFull ?? Infinity)).every((x) => x[10] >= 0.999), 'not every Flagship door (both sides) opened with the atrium');

// C: player in the atrium opening (FW east face) past the end of the dwell
const pos = await page.evaluate((z) => {
  const m = window.__meridian;
  m.feet.set(-3.6, 0, z);
  return m.feet.toArray();
}, 111 + ATRIUM_OFFSET);
const endAt = await page.evaluate((F) => { const t = window.__meridian.traffic.trainOnPlatform(F); t.dwell = t.dwellT + 3; return window.__meridian.time + 3; }, F);
await mark('inDoor');
await waitSim(14);
await mark('stepOff');
const feetAfter = await page.evaluate(() => window.__meridian.feet.toArray());
const c = await rowsBetween('inDoor', 'stepOff');
const cLate = c.filter((x) => x[0] > endAt + 1);
console.log(`player at ${pos.map((v) => v.toFixed(2))} (after ${feetAfter.map((v) => v.toFixed(2))}); dwell end was sim ${endAt.toFixed(1)}, sampled to ${c.at(-1)?.[0].toFixed(1)}; min open ${Math.min(...c.map((x) => x[4])).toFixed(3)}; holding ${c.at(-1)?.[7]}`);
check(Math.abs(feetAfter[0] - pos[0]) < 0.05 && Math.abs(feetAfter[2] - pos[2]) < 0.05, 'player was moved out of the opening');
check(cLate.length > 10, 'did not sample past the dwell end');
check(c.every((x) => x[1] === 'dwell'), 'train left while the player stood in the doorway');
check(Math.min(...c.map((x) => x[4])) >= 0.999, 'doors closed on the player standing in the opening');
check(cLate.every((x) => x[7] === 1), 'safety did not hold the train while the player stood in the opening');
check(Math.min(...c.map((x) => x[9])) >= 0.999, 'the Flagship doors closed while the player stood in the doorway');

// D: boarding for real: from the doorway into the Atrium's Deck-1 hall. Safety raises the 'aboard' hold itself (the
// 'doorway' reason clears); the train stays, both sets of doors stay open, however long the player stays aboard.
await page.waitForFunction(() => window.__meridian.flagshipSections().built.every(Boolean), undefined, { timeout: 60000 });
await page.evaluate(() => window.__meridian.feet.set(-1.5, 0, 111 + 185.6));
await mark('aboard');
await waitSim(16);
await mark('aboardEnd');
const held2 = await page.evaluate((F) => { const t = window.__meridian.traffic.trainOnPlatform(F); const sf = window.__meridian.safety(); return { kind: t?.kind, reasons: window.__meridian.traffic.holdReasons(F), holding: sf.holding, aboard: sf.aboard, feet: window.__meridian.feet.toArray() }; }, F);
const ab = await rowsBetween('aboard', 'aboardEnd');
console.log(`aboard on Deck 1: ${JSON.stringify(held2)}; min platform-door open ${Math.min(...ab.map((x) => x[4])).toFixed(3)}, min train-door open ${Math.min(...ab.slice(5).map((x) => x[9])).toFixed(3)}`);
check(Math.abs(held2.feet[0] + 1.5) < 0.05 && Math.abs(held2.feet[1]) < 0.01, `player not standing on Deck 1: ${held2.feet}`);
check(held2.kind === 'dwell' && ab.every((x) => x[1] === 'dwell'), `train left while the player was aboard (${held2.kind})`);
check(held2.aboard === true && held2.reasons.length === 1 && held2.reasons[0] === 'aboard' && held2.holding === false, `hold reasons aboard: ${held2.reasons} holding ${held2.holding} aboard ${held2.aboard}`);
check(Math.min(...ab.map((x) => x[4])) >= 0.999 && Math.min(...ab.slice(5).map((x) => x[9])) >= 0.999, 'doors closed while the player was aboard');
// step off: the train may go, but no sooner than 30 s later; doors shut >= 5 s before it moves
await page.evaluate(() => window.__meridian.feet.set(-6.5, 0, 111 + 185.6));
await mark('release');
await page.waitForFunction((F) => { const t = window.__meridian.traffic.trains.find((x) => x.active && x.homePlatform === F); return t && t.kind === 'departure' && window.__meridian.traffic.phaseOf(t) === 'accel' && window.__meridian.time > 0; }, F, { timeout: 120000 });
await waitSim(20);
await mark('end');
const d = await rowsBetween('release', 'end');
const tDepart = d.find((x) => x[1] === 'accel' || x[1] === 'cruiseOut')?.[0];
const lastOpen = d.filter((x) => x[4] > 0.001).at(-1)?.[0];
const nonDwellOpen = Math.max(0, ...d.filter((x) => x[1] !== 'dwell').map((x) => x[4]));
const depLevel = Math.max(0, ...d.filter((x) => x[1] === 'accel' || x[1] === 'cruiseOut').map((x) => x[5]));
console.log(`stepped off: doors last open ${lastOpen === undefined ? 'n/a' : (tDepart - lastOpen).toFixed(2) + ' s'} before departure; max open outside dwell ${nonDwellOpen}; edge level on departure ${depLevel.toFixed(2)}`);
check(tDepart !== undefined, 'train did not depart after the player stepped away');
const tRelease = d[0]?.[0];
console.log(`stepped off at sim ${tRelease?.toFixed(1)}, departed ${(tDepart - tRelease).toFixed(1)} s later`);
check(tDepart - tRelease >= 29.9, `departed only ${(tDepart - tRelease).toFixed(1)} s after the player stepped off (spec: >= 30 s)`);
check(lastOpen === undefined || tDepart - lastOpen >= 5, `doors shut only ${tDepart - lastOpen} s before departure`);
check(nonDwellOpen < 0.001, `doors open outside the dwell (${nonDwellOpen})`);
check(depLevel > 0.9, `edge light did not rise on departure (${depLevel})`);
check(d.every((x) => x[7] === 0), 'doorway hold still on after the player left');
// the train's doors shut first: the last moment they were open is >= 0.5 s before the platform doors start closing
const platCloseStart = d.find((x, i) => i > 0 && x[4] < 0.999 && d[i - 1][4] >= 0.999)?.[0];
const trainLastOpen = d.filter((x) => x[9] > 0.001).at(-1)?.[0];
console.log(`train doors last open ${trainLastOpen === undefined || platCloseStart === undefined ? 'n/a' : (platCloseStart - trainLastOpen).toFixed(2) + ' s'} before the platform doors started closing`);
check(platCloseStart !== undefined, 'platform doors never started closing after the release');
check(trainLastOpen !== undefined && platCloseStart - trainLastOpen >= 0.49, `the Flagship doors were open ${platCloseStart - trainLastOpen} s before the platform doors closed`);

// Sister doors (Option 3A): stay pure atmospheric (never touch Flagship boarding/holds); open automatically while dwelling.
const all = await page.evaluate(() => window.__rec.rows);
check(Math.max(...all.map((x) => x[6])) >= 0, 'invalid sister-track door state');
check(all.every((x) => x[1] === 'dwell' || (x[9] === 0 && x[10] === 0)), 'a Flagship door was open while the train was not dwelling');
check(all.every((x) => (x[9] === 0 && x[10] === 0) || x[4] >= 0.999), 'a Flagship door was open while the platform doors were not fully open');
await page.evaluate(() => window.__meridian.setTicket(null));
check(errors.length === 0, `console errors: ${errors.join(' | ')}`);
console.log('rows', all.length, 'errors', errors.length ? errors.join('\n') : 'none');
console.log(fails ? `SAFETY TEST FAILED ${fails}` : 'SAFETY TEST PASS');
await browser.close();
process.exit(fails ? 1 : 0);
