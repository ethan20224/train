// The indoor day (no browser): npx tsx scripts/citadel/daylight-test.ts
import assert from 'node:assert/strict';
import { CITADEL_ON } from '../../src/layoutMetro';
import { dialAngle, labelText } from '../../src/world/metro/shelter/daylight/label';
import { DAY_SECONDS, Daylight, HOURS, dayAt, daylight, hourAt, secondsAt, skyAt, skyLight, type DayMode } from '../../src/world/metro/shelter/daylight/state';

let n = 0;
const test = (name: string, f: () => void): void => { f(); n++; console.log(`ok ${n} ${name}`); };
type V = [number, number, number];
const lit = (d: Daylight): V => d.uniform.value.toArray() as V, far = (a: V, b: V): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
assert.ok(CITADEL_ON, 'these are tests of the Restored station');

test('a day is twenty minutes, sixteen of its hours in 18 to 19 of them, and the clock reads the same both ways', () => {
  assert.equal(DAY_SECONDS, 1200); assert.ok(Math.abs(hourAt(0)) < 1e-9 && Math.abs(hourAt(1200)) < 1e-9);
  const awake = (secondsAt(22) - secondsAt(6)) / 60; assert.ok(awake > 17.5 && awake < 19, `${awake.toFixed(2)} min from 6 to 22 h`);
  for (let h = 0; h < 24; h += 0.037) assert.ok(Math.abs(hourAt(secondsAt(h)) - h) < 1e-6, `${h} h`);
});
for (const dt of [1 / 60, 1 / 23]) test(`forty minutes at ${Math.round(1 / dt)} frames a second: no jump anywhere, and each day ends where it began`, () => {
  const d = new Daylight(); d.run(9); const per = Math.round(1 / dt), first = lit(d); let was = lit(d), wasSky = skyAt(d.hour), worst = 0, worstSky = 0, frame = 0, peak = 0, low = 9, before = lit(d);
  for (let s = 1; s <= 2400; s++) {
    for (let i = 0; i < per; i++) { d.update(1 / per, 0); const now = lit(d); frame = Math.max(frame, far(now, before)); before = now; }
    const now = lit(d), sky = skyAt(d.hour); worst = Math.max(worst, far(now, was)); worstSky = Math.max(worstSky, Math.abs(sky.golden - wasSky.golden), Math.abs(sky.night - wasSky.night)); was = now; wasSky = sky; peak = Math.max(peak, d.light.level); low = Math.min(low, d.light.level);
    if (s % 1200 === 0) assert.ok(far(now, first) < 2e-3, `day ${s / 1200} ends ${far(now, first)} away from where it began`);
  }
  assert.ok(worst < 0.02, `${worst} in one second`); assert.ok(frame < 1 / 510, `${frame} in one frame: under half a step of an 8-bit screen`); assert.ok(worstSky < 0.1, `sky ${worstSky} in one second`);
  assert.ok(peak > 0.99 && low < 0.2); console.log(`   most in one second ${worst.toFixed(4)} (light), ${worstSky.toFixed(4)} (sky); in one frame ${frame.toFixed(5)}`);
});
test('midnight closes: the light and the painted sky are the same from both sides', () => { assert.ok(far([...dayAt(0).colour], [...dayAt(24 - 1e-9).colour]) < 1e-6); assert.ok(Math.abs(dayAt(0).level - dayAt(24 - 1e-9).level) < 1e-6); assert.deepEqual(skyAt(0), skyAt(24)); });
test('morning, noon and evening are plainly three different lights', () => {
  const [m, o, e] = [HOURS.morning, HOURS.noon, HOURS.evening].map((h) => dayAt(h)), warm = (x: typeof m): number => x!.colour[2] / x!.colour[0];
  assert.ok(warm(o) > 0.93 && warm(o) <= 1, 'noon is neutral, never blue'); assert.ok(warm(m) < 0.6 && warm(m) > 0.35, 'morning is peach'); assert.ok(warm(e) < 0.1, 'evening is deep amber');
  const seen = (x: typeof m): number => x!.level * (0.2126 * x!.colour[0] + 0.7152 * x!.colour[1] + 0.0722 * x!.colour[2]); assert.ok(seen(o) > 1.6 * seen(m) && seen(m) > 1.6 * seen(e), 'and each is plainly darker or brighter to the eye than the next');
});
test('J: Morning, Noon, Evening, Auto, round again; four seconds to come round, without a jump, and then it stays', () => {
  const d = new Daylight(); d.run(21); const seen: DayMode[] = [];
  for (let k = 0; k < 8; k++) {
    const from = d.hour; seen.push(d.next()); let was = lit(d);
    for (let i = 0; i < 60 * 5; i++) { d.update(1 / 60, 0); assert.ok(far(lit(d), was) < 0.02, `${d.mode}: ${far(lit(d), was)} in a frame`); was = lit(d); }
    if (d.mode === 'auto') assert.ok(d.hour > from && d.hour < from + 0.2, 'auto runs on from the hour it was'); else { assert.equal(d.hour, HOURS[d.mode]); d.update(600, 0); assert.equal(d.hour, HOURS[d.mode]); }
  }
  assert.deepEqual(seen, ['morning', 'noon', 'evening', 'auto', 'morning', 'noon', 'evening', 'auto']);
});
test('J pressed again before the light has come round: still no jump', () => { const d = new Daylight(); d.run(3); let was = lit(d); for (let i = 0; i < 2000; i++) { if (i % 37 === 0) d.next(); d.update(1 / 60, 0); assert.ok(far(lit(d), was) < 0.02); was = lit(d); } });
test('a drill puts the day out whatever the hour; J still works, and shows when it is over', () => {
  const d = new Daylight(); for (const m of ['morning', 'noon', 'evening'] as const) { d.stage(m); d.update(1 / 60, 0); const full = d.light.level; d.update(1 / 60, 1); assert.ok(Math.abs(d.light.level - 0.08 * full) < 1e-9); }
  d.stage('noon'); d.update(1 / 60, 1); d.next(); for (let i = 0; i < 300; i++) d.update(1 / 60, 1); assert.ok(Math.abs(d.light.level - 0.08 * dayAt(18).level) < 1e-9); d.update(1 / 60, 0); assert.equal(d.light.level, dayAt(18).level); assert.equal(labelText('evening', 18, true).note, 'After the drill');
});
test('the windows follow: cool at noon, peach in the morning, amber in the evening, moonlight at night', () => {
  const at = (h: number): { k: number; c: V } => { const c: V = [0, 0, 0]; daylight.stageHour(h); return { k: skyLight(c), c }; }, m = at(9), o = at(12), e = at(18), z = at(0);
  assert.ok(o.c[2] > o.c[0] && m.c[0] > m.c[2] && m.c[2] > 2 * e.c[2] && z.c[2] > z.c[0]); assert.ok(o.k > e.k && e.k > z.k);
  let was = at(0); for (let h = 0.01; h <= 24; h += 0.01) { const now = at(h); assert.ok(far(now.c, was.c) < 0.02 && Math.abs(now.k - was.k) < 0.02, `window at ${h.toFixed(2)} h`); was = now; } daylight.stage('noon');
});
test('the label: four modes, a clock that reads like one, a sun that stays over its horizon', () => {
  assert.deepEqual((['morning', 'noon', 'evening', 'auto'] as const).map((m) => labelText(m, 13.5, false).title), ['Morning', 'Noon', 'Evening', 'Auto']); assert.ok(labelText('auto', 13.52, false).note.endsWith('13:30')); assert.ok(labelText('auto', 9 - 1e-9, false).note.endsWith('9:00'));
  assert.equal(dialAngle(12), 0); assert.equal(dialAngle(9), -45); assert.equal(dialAngle(18), 90); for (let h = 0; h < 24; h += 0.1) assert.ok(Math.abs(dialAngle(h)) <= 90);
});
console.log(`${n} tests of the indoor day pass`);
