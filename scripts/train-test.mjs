// Live Flagship cycle test: node scripts/train-test.mjs [--timescale=60]
// Phase 1: at load (timescale 1) exactly one train exists, on F, docked (dwell) with its nose at z = 111 +- 0.05, visible,
//   drawn by the Phase 2 exterior model (per-section LODs) with <= 8 materials (draw calls per section).
// Phase 2: at ?timescale=N it keeps the spec §7 timetable (dwell 420-540 s, away 120-180 s, approach 60-90 s), departs tail-first (nose moving away down the line, speed and nose monotone), despawns, and
//   returns: a new arrival that docks at 111 +- 0.05. Never more than one active train; active === visible; no voice /
//   GPU leaks; no console errors.
import { launch, open } from './lib.mjs';
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d;
const TS = Number(arg('timescale', 60));
let failures = 0;
const check = (cond, msg) => { if (!cond) { failures++; console.log(`FAIL ${msg}`); } };
const browser = await launch();

// ------------------------------------------------------------------------------------------- docked at load
{
  const { page, errors, context } = await open(browser, 'autostart=1&q=low', { noHmr: true });
  const s = await page.evaluate(() => {
    const m = window.__meridian;
    const tr = m.trains();
    const model = m.scene.getObjectByName('flagship');
    let meshes = 0;
    const mats = new Set();
    const doorMats = new Set();
    // the door leaves (one shared mesh per material, flagship-doors) and the nameplate are counted apart from the body
    let plates = 0;
    model?.traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      if (o.name === 'flagship-nameplate') plates++;
      else (o.parent?.name === 'flagship-doors' ? doorMats : mats).add(o.material);
    });
    return { t: m.time, act: tr.trains.filter((x) => x.active), meshes, materials: mats.size, doorMaterials: doorMats.size, plates, streamliners: tr.trains.filter((x) => x.active && x.track !== 'F').length };
  });
  console.log(`at load (t=${s.t.toFixed(2)} s): ${JSON.stringify(s.act.map((x) => ({ track: x.track, kind: x.kind, phase: x.phase, noseZ: +x.noseZ.toFixed(4), visible: x.visible })))}, model meshes ${s.meshes}, materials ${s.materials} + door leaves ${s.doorMaterials}, streamliners ${s.streamliners}`);
  const fList = s.act.filter((x) => x.track === 'F');
  check(fList.length === 1, `expected exactly one Flagship on F at load, got ${fList.length}`);
  const a = fList[0];
  check(a?.track === 'F', `train not on F (${a?.track})`);
  check(a?.kind === 'dwell' && a?.phase === 'dwell', `train not docked at load (${a?.kind}/${a?.phase})`);
  check(a && Math.abs(a.noseZ - 111) <= 0.05, `nose z ${a?.noseZ} not 111 +- 0.05`);
  check(a?.visible === true, 'docked train not visible');
  check(s.streamliners >= 2, `expected >= 2 classic streamliners active at load, got ${s.streamliners}`);
  check(s.meshes > 0 && s.materials > 0 && s.materials <= 8, `model materials ${s.materials} / meshes ${s.meshes} (want 1..8 materials)`);
  check(s.doorMaterials > 0 && s.doorMaterials <= 5, `door leaf materials ${s.doorMaterials} (want 1..5: one draw call each for every leaf)`);
  check(s.plates === 1, `nameplate meshes ${s.plates} (want 1: both sides in one draw call)`);
  check(errors.length === 0, `console errors at load: ${errors.join(' | ')}`);
  await context.close();
}

// ------------------------------------------------------------------------------------------- cycle at timescale
{
  const { page, errors } = await open(browser, `autostart=1&timescale=${TS}&q=low`, { noHmr: true });
  await page.mouse.click(720, 450).catch(() => {}); // user gesture: real voices attach
  await page.waitForTimeout(300);
  const mem0 = await page.evaluate(() => ({ ...window.__meridian.renderer.info.memory }));
  await page.evaluate(() => {
    const rec = (window.__rec = { rows: [], maxActive: 0, mismatch: [], offF: [] });
    const loop = () => {
      const m = window.__meridian;
      const F = m.traffic.opts.isolatedPlatform ?? 2;
      const tr = m.trains();
      const act = tr.trains.filter((x) => x.active);
      rec.maxActive = Math.max(rec.maxActive, act.length);
      for (const x of tr.trains) if (x.active !== x.visible && rec.mismatch.length < 5) rec.mismatch.push(`t=${m.time.toFixed(1)} slot ${x.slot} active=${x.active} visible=${x.visible}`);
      const f = m.traffic.trains.find((x) => x.active && x.homePlatform === F);
      if (f) rec.rows.push([m.time, f.id, f.kind, m.traffic.phaseOf(f), m.traffic.noseZ(f), f.v]);
      rec.despawns = tr.despawns;
      rec.arrivals = tr.arrivals;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const t0 = Date.now();
  let done = false;
  while (Date.now() - t0 < 240000 && !done) {
    await page.waitForTimeout(1000);
    done = await page.evaluate(() => {
      const rows = window.__rec.rows;
      const firstDepT = rows.find((x) => x[2] === 'departure')?.[0];
      return firstDepT !== undefined && rows.filter((x) => x[2] === 'dwell' && x[0] > firstDepT).length > 3;
    });
  }
  const r = await page.evaluate(() => window.__rec);
  const snap = await page.evaluate(() => ({ ...window.__meridian.trains(), t: window.__meridian.time, mem: { ...window.__meridian.renderer.info.memory } }));
  // split into visits by slot / kind transitions
  // the first departure: the contiguous run of departure samples from the first one
  const i0 = r.rows.findIndex((x) => x[2] === 'departure');
  const firstDep = [];
  for (let i = Math.max(0, i0); i0 >= 0 && i < r.rows.length && r.rows[i][2] === 'departure'; i++) firstDep.push(r.rows[i]);
  let mono = true, monoV = true;
  for (let i = 1; i < firstDep.length; i++) {
    if (firstDep[i][4] < firstDep[i - 1][4] - 1e-6) mono = false;
    if (firstDep[i][3] === 'accel' && firstDep[i][5] < firstDep[i - 1][5] - 1e-6) monoV = false;
  }
  const tDep = firstDep[0]?.[0];
  const returns = r.rows.filter((x) => x[2] === 'dwell' && tDep !== undefined && x[0] > tDep);
  const arrivals = r.rows.filter((x) => x[2] === 'arrival' && tDep !== undefined && x[0] > tDep);
  const worstReturn = returns.length ? Math.max(...returns.map((x) => Math.abs(x[4] - 111))) : null;
  // timetable (spec §7, layout FLAGSHIP_SCHEDULE): boot dwell, away (despawn -> next spawn), approach (spawn -> dock).
  // Samples are one per frame; at timescale 60 a frame can be up to 3 s of sim time, hence the tolerance.
  const TOL = 3.5;
  const tLastDep = firstDep.at(-1)?.[0];
  const tSpawn = arrivals[0]?.[0];
  const tDock = returns[0]?.[0];
  const timetable = { bootDwell: tDep, away: tSpawn - tLastDep, approach: tDock - tSpawn };
  console.log(JSON.stringify({ simTime: +snap.t.toFixed(0), spawns: snap.spawns, despawns: snap.despawns, arrivals: snap.arrivals, departures: snap.departures, maxActive: r.maxActive, departureSamples: firstDep.length, departureNoseZ: firstDep.length ? [+firstDep[0][4].toFixed(1), +firstDep.at(-1)[4].toFixed(1)] : null, returnArrivalSamples: arrivals.length, returnDwellSamples: returns.length, worstReturnNoseErr: worstReturn }));
  console.log(`timetable (sim s): boot dwell ${timetable.bootDwell?.toFixed(1)}, away ${timetable.away.toFixed(1)}, approach ${timetable.approach.toFixed(1)}`);
  check(tDep >= 420 - TOL && tDep <= 540 + TOL, `boot dwell ${tDep} s not in 420-540`);
  check(timetable.away >= 120 - TOL && timetable.away <= 180 + TOL, `away ${timetable.away} s not in 120-180`);
  check(timetable.approach >= 60 - TOL && timetable.approach <= 90 + TOL, `approach ${timetable.approach} s not in 60-90`);
  check(r.maxActive <= 5, `more than 5 trains active (${r.maxActive})`);
  check(r.mismatch.length === 0, `active/visible mismatch: ${r.mismatch.join('; ')}`);
  check(firstDep.length > 5, 'never departed');
  check(firstDep.length && firstDep[0][4] < 112 && firstDep.at(-1)[4] > 600, 'departure did not run from the stop down the line');
  check(mono, 'nose moved backward while departing (not tail-first away)');
  check(monoV, 'speed decreased while accelerating out');
  check(snap.despawns >= 1, 'departing train never despawned');
  check(arrivals.length > 0, 'the Flagship never came back (no arrival after departure)');
  check(returns.length > 0 && worstReturn <= 0.05, `return dock nose error ${worstReturn}`);
  const act = snap.trains.filter((x) => x.active).length;
  check(snap.voicesCreated - snap.voicesDisposed === act, `voice leak: created ${snap.voicesCreated} disposed ${snap.voicesDisposed} active ${act}`);
  check(snap.mem.geometries === mem0.geometries && snap.mem.textures === mem0.textures, `GPU geometry/texture count changed ${JSON.stringify(mem0)} -> ${JSON.stringify(snap.mem)}`);
  check(errors.length === 0, `console errors: ${errors.join(' | ')}`);
}
console.log(failures === 0 ? 'TRAIN TEST PASS' : `TRAIN TEST FAIL (${failures})`);
await browser.close();
process.exit(failures ? 1 : 0);
