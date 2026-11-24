// Flagship layout block (Phase 0, Task 2). Run: npx tsx scripts/flagship-layout-test.ts
import assert from 'node:assert/strict';
import { FLAGSHIP, RAIL, flagshipDeckY, flagshipLength, flagshipSectionZ } from '../src/layout';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
test('length: 15 x 28 m + 14 x 0.6 m joints', () => near(flagshipLength(), 428.4));
test('deck floors: deck 1 flush with platform top', () => {
  assert.equal(flagshipDeckY(1), 0); assert.equal(flagshipDeckY(2), 3); assert.equal(flagshipDeckY(3), 6);
});
test('sections: bow docks at the stop, atrium is the 7th, stern ends at 539.4', () => {
  near(flagshipSectionZ('bow').zMin, 111);
  near(flagshipSectionZ('atrium').zMin, 282.6); near(flagshipSectionZ('atrium').zMax, 310.6);
  near(flagshipSectionZ('stern').zMax, 539.4);
});
test('seven three-deck towers, one dome', () => {
  assert.equal(FLAGSHIP.sections.filter((s) => s.decks === 3).length, 7);
  assert.deepEqual(FLAGSHIP.sections.filter((s) => s.dome).map((s) => s.id), ['nightLounge']);
});
test('interior narrower than body; tower roof y 9.3', () => {
  assert.ok(FLAGSHIP.interiorWidth < FLAGSHIP.bodyWidth);
  assert.equal(RAIL.topY + FLAGSHIP.roofAboveRail.tower, 9.3);
});
console.log(`\n${passed} flagship layout checks passed`);
