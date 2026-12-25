// Escalator sensing, disc rides, conveyor walking (Task 4). Run: npm run metro-runtime-test
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { DISC, ESCALATOR, FUNICULAR, HALCYON, LIFTS, OCULUS, OCULUS_CONTROLS, THRESHOLD, VESPER, discBenchCenter, discExteriorButtonPos, discHelmButtonPos, discHelmCenter, discScreenTransform, escalatorUnits } from '../src/layout';
import { carryAt, heightAt, setDynamicRegions } from '../src/player/navigation';
import { walkStep } from '../src/player/walk';
import { DiscMover, disc } from '../src/metro/disc';
import { escalators } from '../src/metro/escalators';
import { funicular } from '../src/metro/funicular';
import {
  LIFT_STOPS, createLifts, liftCallButtonPos, liftDoorDir, liftFloorButtonPos, lifts,
} from '../src/metro/lifts';
import { metroDynamicRegions, updateMetroRuntime } from '../src/metro/runtime';
import { findSecretPedestal, findTarget } from '../src/core/interaction';

let passed = 0;
const test = (n: string, fn: () => void): void => { fn(); passed++; console.log(`ok   ${n}`); };
const near = (a: number, b: number, e: number, m: string) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);
setDynamicRegions(metroDynamicRegions);
const DT = 1 / 60;
/** One frame exactly like the app: runtime, then carry, then walking toward `target` (or standing). */
function frame(feet: Vector3, vel: { x: number; z: number }, target: Vector3 | null, dt = DT): void {
  updateMetroRuntime(dt, feet);
  const c = carryAt(feet.x, feet.z, feet.y);
  if (c) { feet.x += c.x; feet.y += c.y; feet.z += c.z; }
  const d = target ? new Vector3(target.x - feet.x, 0, target.z - feet.z) : new Vector3();
  const len = d.length();
  const desired = len > 0.05 ? { x: (d.x / len) * 3.2, z: (d.z / len) * 3.2 } : { x: 0, z: 0 };
  walkStep(feet, vel, desired, dt);
}
const run = (feet: Vector3, vel: { x: number; z: number }, target: Vector3 | null, seconds: number, dt = DT) => {
  for (let t = 0; t < seconds; t += dt) frame(feet, vel, target, dt);
};

test('escalators idle at 0.2 m/s and ramp to 0.65 when the player is near', () => {
  const u = escalatorUnits().find((q) => q.flight === 'F1' && q.dir === 'down')!;
  const far = new Vector3(0, 6, 3);
  for (let i = 0; i < 300; i++) escalators.update(DT, far);
  near(escalators.speed(u.id), ESCALATOR.idleSpeed, 1e-9, 'idle');
  const close = new Vector3(u.across, 0, 60);
  for (let i = 0; i < 300; i++) escalators.update(DT, close);
  near(escalators.speed(u.id), ESCALATOR.activeSpeed, 1e-9, 'active');
});

test('standing still on a down escalator carries the player from the hall to L1', () => {
  const u = escalatorUnits().find((q) => q.flight === 'F1' && q.dir === 'down' && q.across > 0)!;
  const feet = new Vector3(u.across, 0, 63.0); const vel = { x: 0, z: 0 };
  run(feet, vel, null, 40);
  near(feet.y, -10, 1e-6, 'arrived on L1'); assert.ok(feet.z > u.to, 'pushed onto the landing');
});

test('standing at the end of a conveyor: stable position, no runaway velocity', () => {
  const u = escalatorUnits().find((q) => q.flight === 'F1' && q.dir === 'down' && q.across > 0)!;
  const feet = new Vector3(u.across, -10, u.to + 0.2); const vel = { x: 0, z: 0 };
  run(feet, vel, null, 5);
  const z0 = feet.z; run(feet, vel, null, 5);
  near(feet.z, z0, 0.01, 'stable'); assert.ok(Math.hypot(vel.x, vel.z) < 0.05, `own velocity ${vel.x},${vel.z}`);
});

test('disc: full manual — no auto-depart after 5 s aboard, no auto-call near gate', () => {
  const d = new DiscMover();
  setDynamicRegions(() => d.regions());
  const aboard = new Vector3(0, 0, OCULUS.cz);
  for (let t = 0; t < 6.5; t += DT) d.update(DT, aboard);
  assert.equal(d.docked, 'top', 'standing aboard > 5 s never auto-departs');
  assert.equal(d.state, 'idle', 'remains idle');
  assert.equal(d.y, DISC.topY, 'still at top');

  // Send to bottom via Helm button; then stand near top gate (2 m and 6 m away)
  assert.equal(d.pressInterior('bottom'), 'departed');
  for (let t = 0; t < 40 && d.docked !== 'bottom'; t += DT) d.update(DT, new Vector3(0, VESPER.topY, 66));
  assert.equal(d.docked, 'bottom');

  for (const z of [OCULUS.cz - 10.0, OCULUS.cz - 6.0]) { // ~6 m and ~2 m from curb/gate
    const waiter = new Vector3(0, 0, z);
    for (let t = 0; t < 10; t += DT) d.update(DT, waiter);
    assert.equal(d.docked, 'bottom', `no auto-call when standing at z=${z}`);
    assert.equal(d.y, DISC.bottomY, 'still parked at bottom');
  }
  // Restore global metro regions for subsequent tests
  setDynamicRegions(metroDynamicRegions);
});

test('disc: exterior button countdown, cancel, doorway hold, empty send, ride, reopen, opposite call, queued return', () => {
  const d = new DiscMover();
  setDynamicRegions(() => d.regions());
  const outside = new Vector3(0, 0, 66);
  const vel = { x: 0, z: 0 };

  // Press exterior at docked floor -> 2.0 s countdown
  assert.equal(d.pressExterior('top'), 'countdown');
  assert.equal(d.countdownEnd, 'top');
  assert.ok(d.countdown > 1.9 && d.countdown <= OCULUS_CONTROLS.countdownSeconds, 'countdown started at 2.0 s');
  assert.equal(d.state, 'countdown');

  // Press again -> cancels countdown
  assert.equal(d.pressExterior('top'), 'cancelled');
  assert.equal(d.countdown, 0);
  assert.equal(d.countdownEnd, null);
  assert.equal(d.state, 'idle');

  // Start countdown again; player stands in doorway -> countdown holds
  assert.equal(d.pressExterior('top'), 'countdown');
  const inDoor = new Vector3(0, 0, 70.4);
  for (let t = 0; t < 3.0; t += DT) d.update(DT, inDoor);
  assert.ok(d.countdown > 1.8 && d.docked === 'top', 'doorway presence holds countdown');

  // Clear doorway -> after 2.0 s closes doors, releases clamps, departs EMPTY to bottom
  for (let t = 0; t < 2.2; t += DT) d.update(DT, outside);
  assert.equal(d.docked, null, 'left top after countdown');
  assert.equal(d.leaving, 'top', 'closing doors first');
  // Exterior press while doors closing aborts departure and reopens doors
  assert.equal(d.pressExterior('top'), 'reopened');
  assert.equal(d.docked, 'top');
  for (let t = 0; t < 2.0; t += DT) d.update(DT, outside);
  assert.equal(d.doorPhase('top'), 1, 'doors reopened cleanly');

  // Full empty departure after 2.0 s countdown
  assert.equal(d.pressExterior('top'), 'countdown');
  for (let t = 0; t < 40 && d.docked !== 'bottom'; t += DT) d.update(DT, outside);
  assert.equal(d.docked, 'bottom', 'departed empty and reached bottom');
  assert.equal(d.y, DISC.bottomY);

  // Exterior button at opposite floor calls car immediately
  assert.equal(d.pressExterior('top'), 'called');
  for (let t = 0; t < 40 && d.docked !== 'top'; t += DT) d.update(DT, outside);
  assert.equal(d.docked, 'top');
  for (let t = 0; t < 2.0; t += DT) d.update(DT, outside);
  assert.equal(d.doorPhase('top'), 1);

  // Step inside within 2.0 s countdown -> carries rider safely to opposite floor
  const feet = new Vector3(0, 0, 68);
  assert.equal(d.pressExterior('top'), 'countdown');
  for (let t = 0; t < 1.0; t += DT) {
    d.update(DT, feet);
    const dir = new Vector3(0 - feet.x, 0, OCULUS.cz - feet.z);
    if (dir.length() > 0.05) walkStep(feet, vel, { x: dir.normalize().x * 3.2, z: dir.normalize().z * 3.2 }, DT);
  }
  for (let t = 0; t < 40 && d.docked !== 'bottom'; t += DT) {
    d.update(DT, feet);
    const c = carryAt(feet.x, feet.z, feet.y);
    if (c) { feet.x += c.x; feet.y += c.y; feet.z += c.z; }
  }
  assert.equal(d.docked, 'bottom');
  near(feet.y, DISC.bottomY, 1e-6, 'rider carried safely after stepping in during countdown');

  // Moving away -> press exterior at departure floor queues call, finishes opposite floor, dwells ~2.0 s, returns automatically
  const awayFeet = new Vector3(0, VESPER.topY, 66);
  assert.equal(d.pressInterior('top'), 'departed');
  for (let t = 0; t < 5; t += DT) d.update(DT, awayFeet);
  assert.ok(d.y > DISC.bottomY + 2 && d.y < DISC.topY - 2, 'mid-shaft heading up');
  assert.equal(d.pressExterior('bottom'), 'queued', 'queued while moving away');
  assert.equal(d.queuedCall, 'bottom');
  let reachedTop = false, sawOpenAtTop = false, leftTopAgain = false;
  for (let t = 0; t < 80 && !(leftTopAgain && d.docked === 'bottom'); t += DT) {
    d.update(DT, awayFeet);
    if (!reachedTop && d.docked === 'top') reachedTop = true;
    if (reachedTop && d.docked === 'top' && d.doorPhase('top') === 1) sawOpenAtTop = true;
    if (sawOpenAtTop && d.docked === null && d.target === 'bottom') leftTopAgain = true;
  }
  assert.ok(reachedTop && sawOpenAtTop && leftTopAgain && d.docked === 'bottom', 'finished opposite floor, opened doors, dwelled ~2 s, returned to calling floor');
  setDynamicRegions(metroDynamicRegions);
});

test('disc: interior Helm buttons, secret K hold-and-stop (1.0 m clearance + dock cancel/halt), shelter drill lockout, and buttonPress pulse', () => {
  const d = new DiscMover();
  const rider = new Vector3(0, 0, OCULUS.cz);
  const outside = new Vector3(0, 0, 66);

  near(OCULUS_CONTROLS.holdMinClearance, 1.0, 1e-9, 'holdMinClearance is 1.0 m');

  // Already at top cancels active countdown
  assert.equal(d.pressExterior('top'), 'countdown');
  assert.equal(d.pressInterior('top'), 'already');
  assert.equal(d.countdown, 0);

  // Idle dock: secretHold is a clean no-op (returns false, no button anim)
  d.update(0.3, outside);
  near(d.buttonPress('top'), 0, 1e-9, 'button anim decayed before no-op check');
  assert.equal(d.secretHold('helm'), false, 'no-op while docked idle (helm)');
  assert.equal(d.secretHold('top'), false, 'no-op while docked idle (top)');
  assert.equal(d.buttonPress('top'), 0, 'no button anim on no-op');

  // Active 2 s countdown: secretHold cancels cleanly and triggers the pressed pedestal button
  assert.equal(d.pressExterior('top'), 'countdown');
  assert.equal(d.secretHold('top'), true, 'secretHold cancels active countdown');
  assert.equal(d.countdown, 0);
  assert.equal(d.state, 'idle');
  near(d.buttonPress('top'), 1, 1e-9, 'top pedestal button plunges on secretHold(top)');

  // Leaving (doors closing & clamps unlocking): secretHold halts cleanly and reopens at departure dock
  assert.equal(d.pressInterior('bottom'), 'departed');
  assert.equal(d.leaving, 'top');
  assert.equal(d.secretHold('top'), true, 'secretHold halts while doors closing');
  assert.equal(d.docked, 'top');
  assert.equal(d.leaving, null);
  for (let t = 0; t < 2.0; t += DT) d.update(DT, outside);
  assert.equal(d.doorPhase('top'), 1, 'doors reopened after closing halt');

  // Leaving during top clamp unlock phase (doors already shut)
  assert.equal(d.pressInterior('bottom'), 'departed');
  for (let t = 0; t < 3.0 && d.doorPhase('top') > 0; t += DT) d.update(DT, outside);
  d.update(DT, outside); // step one tick into clamp unlock
  assert.equal(d.leaving, 'top', 'in clamp unlock phase');
  assert.equal(d.doorPhase('top'), 0, 'doors shut during unlock');
  assert.ok(d.hallClamps < 1, 'clamps releasing');
  assert.equal(d.secretHold('bottom'), true, 'secretHold halts during clamp unlock');
  assert.equal(d.docked, 'top');
  assert.equal(d.leaving, null);
  near(d.buttonPress('bottom'), 1, 1e-9, 'bottom pedestal button plunges on secretHold(bottom)');
  for (let t = 0; t < 3.0; t += DT) d.update(DT, outside);
  assert.equal(d.hallClamps, 1, 'clamps relocked');
  assert.equal(d.doorPhase('top'), 1, 'doors reopened after clamp unlock halt');

  // Rejects hold < 1.0 m from top
  assert.equal(d.pressInterior('bottom'), 'departed');
  for (let t = 0; t < 5 && d.y === 0; t += DT) d.update(DT, rider);
  assert.ok(d.y < 0 && d.y > -1.0, `within 1 m of top (${d.y.toFixed(2)})`);
  assert.equal(d.secretHold('helm'), false, 'rejects hold < 1.0 m from top');

  // Succeeds ~1.2 m clear of top, decelerates smoothly without touching exact y = 0, resumes cleanly
  for (let t = 0; t < 10 && d.y > -1.2; t += DT) d.update(DT, rider);
  assert.ok(d.y <= -1.2 && d.y > -2.5, `just clear of top (${d.y.toFixed(2)})`);
  assert.equal(d.secretHold('top'), true, 'engages hold ~1.2 m from top');
  assert.equal(d.paused, true);
  assert.equal(d.state, 'paused');
  for (let t = 0; t < 6; t += DT) d.update(DT, rider);
  near(d.velocity, 0, 1e-9, 'decelerated near top to 0 m/s');
  assert.ok(d.y <= -0.08, `stays clear of exact top dock (${d.y.toFixed(2)})`);
  assert.equal(d.secretHold('top'), true, 'resumes cleanly from near-top hold');
  assert.equal(d.paused, false);

  // Mid-shaft hold -> decelerates to 0 m/s -> holds steadily -> resumes via secretHold('helm')
  for (let t = 0; t < 6; t += DT) d.update(DT, rider);
  assert.ok(d.y < -5 && d.y > -65, `mid-shaft at ${d.y.toFixed(2)}`);
  assert.equal(d.canHold(), true);
  assert.equal(d.secretHold('helm'), true, 'engaged Observatory Hold via helm');
  assert.equal(d.paused, true);
  assert.equal(d.state, 'paused');
  near(d.buttonPress('helmHold'), 1, 1e-9, 'helm hold button plunges on secretHold(helm)');
  for (let t = 0; t < 6; t += DT) d.update(DT, rider);
  near(d.velocity, 0, 1e-9, 'decelerated smoothly to 0 m/s');
  const heldY = d.y;
  for (let t = 0; t < 3; t += DT) d.update(DT, rider);
  near(d.y, heldY, 1e-9, 'holds position steadily');

  // Resume cleanly and test ~1.2 m clear of bottom (plus clamp away from exact -70)
  assert.equal(d.toggleHold(), true, 'resumed Observatory Hold');
  assert.equal(d.paused, false);
  for (let t = 0; t < 40 && d.y > DISC.bottomY + 1.25; t += DT) {
    d.update(DT, rider);
    rider.y = d.y;
  }
  assert.ok(d.y >= DISC.bottomY + 1.0 && d.y <= DISC.bottomY + 1.5, `just clear of bottom (${d.y.toFixed(2)})`);
  assert.equal(d.secretHold('bottom'), true, 'engages hold ~1.2 m from bottom');
  for (let t = 0; t < 6; t += DT) { d.update(DT, rider); rider.y = d.y; }
  near(d.velocity, 0, 1e-9, 'decelerated near bottom to 0 m/s');
  assert.ok(d.y >= DISC.bottomY + 0.08, `stays clear of exact bottom dock (${d.y.toFixed(2)})`);
  // Resume even if stopped < 1.0 m from bottom
  d.y = DISC.bottomY + 0.5;
  assert.equal(d.secretHold('bottom'), true, 'resumes cleanly even < 1.0 m from bottom');
  for (let t = 0; t < 15 && d.docked !== 'bottom'; t += DT) {
    d.update(DT, rider);
    rider.y = d.y;
  }
  assert.equal(d.docked, 'bottom');

  // Also test resuming from mid-shaft hold by pressing destination/call button
  assert.equal(d.pressInterior('top'), 'departed');
  for (let t = 0; t < 10; t += DT) { d.update(DT, rider); rider.y = d.y; }
  assert.equal(d.secretHold('helm'), true);
  for (let t = 0; t < 6; t += DT) d.update(DT, rider);
  near(d.velocity, 0, 1e-9, 'stopped mid-shaft again');
  assert.equal(d.pressExterior('top'), 'called', 'exterior call resumes paused car');
  for (let t = 0; t < 40 && d.docked !== 'top'; t += DT) { d.update(DT, rider); rider.y = d.y; }
  assert.equal(d.docked, 'top');

  // Rejects hold < 1.0 m from bottom when departing bottom
  d.y = DISC.bottomY + 0.5;
  d.docked = null;
  d.leaving = null;
  d.target = 'top';
  assert.equal(d.secretHold('bottom'), false, 'rejects hold < 1.0 m from bottom');

  // Shelter drill lockout: hold = 'bottom' seals top dispatch & secretHold, and still delivers car to bottom
  d.hold = 'bottom';
  assert.equal(d.pressExterior('top'), 'sealed');
  assert.equal(d.pressInterior('top'), 'sealed');
  assert.equal(d.secretHold('helm'), false, 'secretHold blocked during shelter seal');
  assert.equal(d.secretHold('top'), false, 'secretHold(top) blocked during shelter seal');
  assert.equal(d.secretHold('bottom'), false, 'secretHold(bottom) blocked during shelter seal');
  for (let t = 0; t < 45 && d.docked !== 'bottom'; t += DT) d.update(DT, new Vector3(0, 0, 66));
  assert.equal(d.docked, 'bottom', 'shelter drill delivered car to bottom');

  // buttonPress damped pulse decays 1 -> 0 over ~0.25 s
  d.hold = null;
  d.pressExterior('bottom');
  near(d.buttonPress('bottom'), 1, 1e-9, 'starts at 1');
  d.update(0.125, new Vector3(0, VESPER.topY, 66));
  const mid = d.buttonPress('bottom');
  assert.ok(mid > 0.1 && mid < 0.5, `damped mid pulse ${mid.toFixed(3)}`);
  d.update(0.15, new Vector3(0, VESPER.topY, 66));
  near(d.buttonPress('bottom'), 0, 1e-9, 'decayed to 0 after ~0.25 s');
});

test('disc: secret Exhibition Mode slow ride (~90 s), Buried Sky & Bridge slowdowns, smooth mid-ride easing, hold & seal', () => {
  const d = new DiscMover();
  const rider = new Vector3(0, 0, OCULUS.cz);

  // Toggle from each source triggers matching button press
  assert.equal(d.exhibition, false);
  assert.equal(d.toggleExhibition('top'), true);
  assert.equal(d.exhibition, true);
  near(d.buttonPress('top'), 1, 1e-9, 'top button pulse');
  assert.equal(d.toggleExhibition('bottom'), true);
  assert.equal(d.exhibition, false);
  near(d.buttonPress('bottom'), 1, 1e-9, 'bottom button pulse');
  assert.equal(d.toggleExhibition('helm'), true);
  assert.equal(d.exhibition, true);
  near(d.buttonPress('helmHold'), 1, 1e-9, 'helm hold button pulse');

  // Full top -> bottom Exhibition ride takes 80..115 s and slows near -32 m and -46 m
  assert.equal(d.pressInterior('bottom'), 'departed');
  let elapsed = 0;
  let spdSky = Infinity;
  let spdBridge = Infinity;
  while (d.docked !== 'bottom' && elapsed < 140) {
    d.update(DT, rider);
    rider.y = d.y;
    elapsed += DT;
    if (Math.abs(d.y - -32) < 0.5) spdSky = Math.min(spdSky, Math.abs(d.velocity));
    if (Math.abs(d.y - -46) < 0.5) spdBridge = Math.min(spdBridge, Math.abs(d.velocity));
  }
  assert.equal(d.docked, 'bottom', 'exhibition ride reached bottom');
  assert.ok(elapsed >= 80 && elapsed <= 125, `exhibition ride duration ${elapsed.toFixed(1)} s`);
  assert.ok(spdSky < 0.50, `slowed at Buried Sky (${spdSky.toFixed(2)} m/s)`);
  assert.ok(spdBridge < 0.56, `slowed at Meridian Bridge (${spdBridge.toFixed(2)} m/s)`);
  assert.equal(d.exhibition, true, 'stays active until toggled off');

  // Toggling Exhibition ON mid-ride at 3.0 m/s eases smoothly (never snaps in one frame)
  assert.equal(d.toggleExhibition('helm'), true);
  assert.equal(d.exhibition, false);
  assert.equal(d.pressInterior('top'), 'departed');
  for (let t = 0; t < 10; t += DT) { d.update(DT, rider); rider.y = d.y; }
  assert.ok(Math.abs(d.velocity) > 2.5, `at cruising speed (${d.velocity.toFixed(2)})`);
  const prevSpd = Math.abs(d.velocity);
  assert.equal(d.toggleExhibition('helm'), true);
  d.update(DT, rider);
  assert.ok(Math.abs(d.velocity) < prevSpd && Math.abs(d.velocity) > 2.0, `eased smoothly (${Math.abs(d.velocity).toFixed(2)} m/s)`);

  // Secret K hold freezes and resumes cleanly during Exhibition Mode
  assert.equal(d.secretHold('helm'), true);
  for (let t = 0; t < 5; t += DT) { d.update(DT, rider); rider.y = d.y; }
  near(d.velocity, 0, 1e-9, 'frozen inside exhibition ride');
  assert.equal(d.secretHold('helm'), true);
  assert.equal(d.paused, false);

  // Shelter seal blocks toggleExhibition and restores normal speed
  d.hold = 'bottom';
  assert.equal(d.toggleExhibition('helm'), false, 'blocked during shelter seal');
});

test('disc: findTarget hides hold (true secret) while findSecretPedestal matches all 3 pedestals broadly', () => {
  const d = new DiscMover();
  const none = [] as const;
  const noDoor = { ready: false, shut: false, distance: () => 99 };
  const noLever = { ready: false, leverDistance: () => 99 };

  // Top & bottom exterior pedestals -> discCall, and broad body aim -> findSecretPedestal
  for (const end of ['top', 'bottom'] as const) {
    const ped = end === 'top' ? OCULUS_CONTROLS.topPedestal : OCULUS_CONTROLS.bottomPedestal;
    const btn = discExteriorButtonPos(end);
    const feet = { x: btn.x - 0.8, y: ped.y, z: btn.z - 0.9 };
    const eye = { x: feet.x, y: feet.y + 1.65, z: feet.z };
    const dir = new Vector3(btn.x - eye.x, btn.y - eye.y, btn.z - eye.z).normalize();
    assert.deepEqual(findTarget(feet, eye, dir, false, true, none, noDoor, noLever, {}, d), { kind: 'discCall', end }, `discCall ${end}`);

    // Base (+0.25), column (+0.62), head (+0.96) all trigger findSecretPedestal
    for (const h of [0.25, 0.62, 0.96]) {
      const look = new Vector3(ped.x - eye.x, ped.y + h - eye.y, ped.z - eye.z).normalize();
      assert.equal(findSecretPedestal(feet, eye, look, d), end, `secret ${end} at +${h} m`);
    }
    // Looking away (opposite direction) -> null
    const away = dir.clone().negate();
    assert.equal(findSecretPedestal(feet, eye, away, d), null, `secret ${end} looking away`);
    // Too far (> 2.8 m) -> null
    const farFeet = { x: ped.x - 2.4, y: ped.y, z: ped.z - 2.4 };
    const farEye = { x: farFeet.x, y: farFeet.y + 1.65, z: farFeet.z };
    const farDir = new Vector3(ped.x - farEye.x, ped.y + 0.62 - farEye.y, ped.z - farEye.z).normalize();
    assert.equal(findSecretPedestal(farFeet, farEye, farDir, d), null, `secret ${end} too far`);
  }

  // Interior Helm top/bottom buttons -> discFloor
  const feetIn = { x: OCULUS.cx, y: 0, z: OCULUS.cz };
  const eyeIn = { x: OCULUS.cx, y: 1.65, z: OCULUS.cz };
  for (const to of ['top', 'bottom'] as const) {
    const hb = discHelmButtonPos(to, 0);
    const feetNear = { x: hb.x - 0.7, y: 0, z: hb.z + 0.7 };
    const eyeNear = { x: feetNear.x, y: 1.65, z: feetNear.z };
    const dir = new Vector3(hb.x - eyeNear.x, hb.y - eyeNear.y, hb.z - eyeNear.z).normalize();
    assert.deepEqual(findTarget(feetNear, eyeNear, dir, false, true, none, noDoor, noLever, {}, d), { kind: 'discFloor', to, current: to === 'top' }, `discFloor ${to}`);
  }

  // Mid-shaft Helm third jewel: findTarget NEVER exposes discHold (true secret)
  d.y = -35;
  d.docked = null;
  d.leaving = null;
  d.paused = false;
  const holdBtn = discHelmButtonPos('hold', d.y);
  const feetHold = { x: holdBtn.x - 0.7, y: d.y, z: holdBtn.z + 0.7 };
  const eyeHold = { x: feetHold.x, y: d.y + 1.65, z: feetHold.z };
  const dirHold = new Vector3(holdBtn.x - eyeHold.x, holdBtn.y - eyeHold.y, holdBtn.z - eyeHold.z).normalize();
  for (const paused of [false, true]) {
    d.paused = paused;
    const tHold = findTarget(feetHold, eyeHold, dirHold, false, true, none, noDoor, noLever, {}, d);
    assert.ok(tHold === null || tHold.kind === 'discFloor', `findTarget hides hold button mid-shaft (paused=${paused})`);
  }
  d.paused = false;

  // Anywhere inside the car (facing any direction, including away from helm, bench, glass floor, or display blades) -> 'helm'
  const hc = discHelmCenter();
  for (const h of [0.25, 0.62, 0.96]) {
    const look = new Vector3(hc.x - eyeHold.x, d.y + h - eyeHold.y, hc.z - eyeHold.z).normalize();
    assert.equal(findSecretPedestal(feetHold, eyeHold, look, d), 'helm', `secret helm at +${h} m`);
  }
  assert.equal(findSecretPedestal(feetHold, eyeHold, dirHold.clone().negate(), d), 'helm', 'secret helm works looking away');
  const lookFromCenter = new Vector3(hc.x - OCULUS.cx, d.y + 0.62 - (d.y + 1.65), hc.z - OCULUS.cz).normalize();
  assert.equal(findSecretPedestal({ x: OCULUS.cx, y: d.y, z: OCULUS.cz }, { x: OCULUS.cx, y: d.y + 1.65, z: OCULUS.cz }, lookFromCenter, d), 'helm', 'secret helm from car center');
  assert.equal(findSecretPedestal({ x: OCULUS.cx, y: d.y, z: OCULUS.cz }, { x: OCULUS.cx, y: d.y + 1.65, z: OCULUS.cz }, new Vector3(0, -1, 0), d), 'helm', 'secret helm looking straight down at glass floor');
  assert.equal(findSecretPedestal({ x: OCULUS.cx, y: d.y, z: OCULUS.cz + 2.2 }, { x: OCULUS.cx, y: d.y + 1.65, z: OCULUS.cz + 2.2 }, new Vector3(0, 0, 1), d), 'helm', 'secret helm by north bench looking outward');

  // Looking directly at both glass display blades -> findTarget returns null (zero screen interaction), while K works anywhere inside
  for (const i of [0, 1] as const) {
    const s = discScreenTransform(i);
    const dir = new Vector3(s.x - eyeIn.x, s.y - eyeIn.y, s.z - eyeIn.z).normalize();
    const eyeAtMid = { x: OCULUS.cx, y: d.y + 1.65, z: OCULUS.cz };
    const dirMid = new Vector3(s.x - eyeAtMid.x, d.y + s.y - eyeAtMid.y, s.z - eyeAtMid.z).normalize();
    assert.equal(findTarget({ x: OCULUS.cx, y: d.y, z: OCULUS.cz }, eyeAtMid, dirMid, false, true, none, noDoor, noLever, {}, d), null, `screen${i} returns null`);
    assert.equal(findSecretPedestal({ x: OCULUS.cx, y: d.y, z: OCULUS.cz }, eyeAtMid, dirMid, d), 'helm', `screen${i} inside car still allows secret K`);
    assert.equal(findTarget(feetIn, eyeIn, dir, false, true, none, noDoor, noLever, {}, { ...d, y: 0, docked: 'top', canHold: () => false }), null, `screen${i} returns null while docked`);
  }
});

test('disc: bench & helm walkable exclusion at y = 0, -35, -70 while glass ring & doorway stay clear', () => {
  const d = new DiscMover();
  setDynamicRegions(() => d.regions());
  const bench = discBenchCenter();
  const H = OCULUS_CONTROLS.interior.helm;
  const ha = Math.PI * 1.5 + (H.angleDeg * Math.PI) / 180;
  const hx = OCULUS.cx + H.r * Math.cos(ha), hz = OCULUS.cz + H.r * Math.sin(ha);
  for (const y of [0, -35, -70]) {
    d.y = y;
    d.update(0, new Vector3(0, 0, 20));
    assert.equal(heightAt(bench.x, bench.z, y), null, `bench excluded at y=${y}`);
    assert.equal(heightAt(hx, hz, y), null, `helm excluded at y=${y}`);
    for (let r = 1.56; r <= 2.45; r += 0.22) {
      for (let a = 0; a < Math.PI * 2; a += 0.45) {
        assert.equal(heightAt(OCULUS.cx + r * Math.cos(a), OCULUS.cz + r * Math.sin(a), y), y, `glass ring clear at y=${y}, r=${r.toFixed(2)}`);
      }
    }
    for (const a of [0, Math.PI * 0.25, Math.PI * 0.75, Math.PI, Math.PI * 1.25]) {
      assert.equal(heightAt(OCULUS.cx + 2.60 * Math.cos(a), OCULUS.cz + 2.60 * Math.sin(a), y), y, `outer glass ring clear at y=${y}, a=${a.toFixed(2)}`);
    }
  }
  d.y = 0;
  d.update(0, new Vector3(0, 0, 20));
  for (const x of [-0.79, -0.4, 0, 0.4, 0.79]) {
    assert.equal(heightAt(x, OCULUS.cz - 3.2, 0), 0, `doorway clear at x=${x}`);
  }
  setDynamicRegions(metroDynamicRegions);
});

test('disc: manual ride down, manual return, doors shut while away, gangway safety, dt spikes', () => {
  const feet = new Vector3(0, 0, 60); const vel = { x: 0, z: 0 };
  assert.equal(disc.docked, 'top');
  run(feet, vel, new Vector3(0, 0, OCULUS.cz), 6);
  assert.ok(Math.hypot(feet.x - OCULUS.cx, feet.z - OCULUS.cz) < 1.0, `rider boarded before pressing bottom (z=${feet.z.toFixed(2)})`);
  assert.equal(disc.pressInterior('bottom'), 'departed');
  run(feet, vel, null, 40);
  assert.equal(disc.docked, 'bottom'); near(feet.y, DISC.bottomY, 1e-6, 'rider arrived');
  run(feet, vel, new Vector3(0, 0, 66), 6);
  near(feet.y, VESPER.topY, 1e-6, 'on the floor'); assert.ok(feet.z < 68, 'walked off');

  // Glass doors at the end of the gangway are shut while away; manual call brings it back
  assert.equal(disc.docked, 'bottom'); assert.equal(heightAt(0, 70.4, 0), null, 'glass doors shut'); assert.equal(heightAt(0, 68, 0), 0, 'the gangway up to them stays open');
  assert.equal(disc.pressExterior('top'), 'called');
  const waiter = new Vector3(0, 0, 60); const wvel = { x: 0, z: 0 };
  run(waiter, wvel, null, 40);
  assert.equal(disc.docked, 'top'); assert.equal(heightAt(0, 70.4, 0), 0, 'glass doors open');

  // Gangway never traps when called away
  const gfeet = new Vector3(0, 0, 68); const gvel = { x: 0, z: 0 };
  run(gfeet, gvel, null, 0.5);
  assert.equal(disc.pressExterior('bottom'), 'called');
  const caller = new Vector3(0, VESPER.topY, 66);
  for (let t = 0; t < 1; t += DT) disc.update(DT, caller);
  assert.equal(disc.docked, null, 'disc left to fetch the far caller');
  run(gfeet, gvel, new Vector3(0, 0, 60), 4);
  near(gfeet.z, 60, 0.2, 'walked back off the gangway'); near(gfeet.y, 0, 1e-6, 'still on the hall floor');
  for (let t = 0; t < 40; t += DT) disc.update(DT, caller);

  // Large dt spikes while riding keep the rider on the disc
  assert.equal(disc.pressExterior('top'), 'called');
  for (let t = 0; t < 40; t += DT) disc.update(DT, new Vector3(0, 0, 66));
  assert.equal(disc.docked, 'top');
  const rfeet = new Vector3(0, 0, OCULUS.cz); const rvel = { x: 0, z: 0 };
  assert.equal(disc.pressInterior('bottom'), 'departed');
  run(rfeet, rvel, null, 40, 0.05);
  assert.equal(disc.docked, 'bottom'); near(rfeet.y, DISC.bottomY, 1e-6, 'rider still on the disc');
});

// ---- Capsule lifts (P3-8a) ------------------------------------------------------------------------

test('lifts: no door ever opens onto a moving or absent cabin', () => {
  const lc = createLifts({ seed: 11, initialStops: [0, 1] }); // cabin 0 at -30, cabin 1 at -70
  const far = new Vector3(30, VESPER.topY, 74);
  // Check at boot: no connectors open, all landing doors 0
  for (const li of [0, 1]) {
    for (const s of [0, 1, 2] as const) {
      assert.equal(lc.landingDoorOpen01(li, s), 0, `boot door ${li}/${s} closed`);
      assert.equal(lc.connectorOpen(li, s), false, `boot connector ${li}/${s} closed`);
    }
  }
  // Call cabin 0 from -30 to -82; sample every step while moving until Halcyon opens
  assert.equal(lc.call(0, 2), true);
  let sawMoving = false;
  for (let t = 0; t < 35; t += DT) {
    lc.update(DT, far);
    const snap = lc.cabin(0);
    if (snap.state === 'moving') {
      sawMoving = true;
      for (const s of [0, 1, 2] as const) {
        assert.equal(lc.landingDoorOpen01(0, s), 0, `moving door ${s} stays 0`);
        assert.equal(lc.connectorOpen(0, s), false, `moving connector ${s} stays closed`);
      }
    } else if (snap.docked !== null) {
      for (const s of [0, 1, 2] as const) {
        if (s !== snap.docked) {
          assert.equal(lc.landingDoorOpen01(0, s), 0, `absent stop ${s} door stays 0`);
          assert.equal(lc.connectorOpen(0, s), false, `absent stop ${s} connector closed`);
        }
      }
      if (snap.docked === 2 && lc.connectorOpen(0, 2)) break;
    }
  }
  assert.ok(sawMoving, 'cabin 0 travelled');
  assert.equal(lc.cabin(0).docked, 2, 'cabin 0 docked at Halcyon');
  assert.equal(lc.connectorOpen(0, 2), true, 'cabin 0 connector open at Halcyon');
  assert.equal(lc.connectorOpen(0, 0), false, 'cabin 0 Threshold connector still closed');
  assert.equal(lc.connectorOpen(0, 1), false, 'cabin 0 Crossing connector still closed');
});

test('lifts: call, board, ride -70 -> -82 -> -70 -> -30 smoothly and exit onto each level', () => {
  const [lx, lz] = LIFTS.positions[1]!;
  const d70 = liftDoorDir(1, 1);
  const feet = new Vector3(lx + d70.x * 2.4, VESPER.topY, lz + d70.z * 2.4);
  const vel = { x: 0, z: 0 };
  // Closed doorway blocks walking into shaft
  assert.equal(heightAt(lx + d70.x * 1.4, lz + d70.z * 1.4, VESPER.topY), null, 'closed Crossing shaft door blocks');
  // Call lift 1 to Crossing (-70) -> travels if away and opens doors
  assert.equal(lifts.call(1, 1), true);
  for (let t = 0; t < 35 && !lifts.connectorOpen(1, 1); t += DT) frame(feet, vel, null, DT);
  assert.equal(lifts.connectorOpen(1, 1), true, 'Crossing door opened');
  // Walk into cabin 1
  run(feet, vel, new Vector3(lx, VESPER.topY, lz), 2.5);
  assert.ok(Math.hypot(feet.x - lx, feet.z - lz) < 0.25, `boarded cabin 1 (${feet.x.toFixed(2)}, ${feet.z.toFixed(2)})`);
  // Current floor button does nothing
  assert.equal(lifts.sendTo(1, 1), false, 'current floor is a no-op');
  // Send to Halcyon (-82)
  assert.equal(lifts.sendTo(1, 2), true);
  run(feet, vel, null, 14);
  assert.equal(lifts.cabin(1).docked, 2, 'arrived at Halcyon');
  near(feet.y, HALCYON.topY, 1e-5, 'rider arrived at -82');
  assert.equal(lifts.connectorOpen(1, 2), true, 'Halcyon door open');
  // Step out onto Halcyon island centre line along Halcyon door direction
  const d82 = liftDoorDir(1, 2);
  run(feet, vel, new Vector3(lx + d82.x * 2.5, HALCYON.topY, lz + d82.z * 2.5), 2.5);
  near(feet.y, HALCYON.topY, 1e-5, 'standing on Halcyon island');
  assert.ok(Math.hypot(feet.x - lx, feet.z - lz) > 2.1, 'stepped out onto Halcyon');
  // Walk back in and ride back to Crossing (-70), then up to Threshold (-30)
  run(feet, vel, new Vector3(lx, HALCYON.topY, lz), 2.5);
  assert.equal(lifts.sendTo(1, 1), true);
  run(feet, vel, null, 14);
  near(feet.y, VESPER.topY, 1e-5, 'returned to -70');
  assert.equal(lifts.sendTo(1, 0), true);
  run(feet, vel, null, 25);
  near(feet.y, THRESHOLD.y, 1e-5, 'rode up to Threshold -30');
  const d30 = liftDoorDir(1, 0);
  run(feet, vel, new Vector3(lx + d30.x * 2.5, THRESHOLD.y, lz + d30.z * 2.5), 2.5);
  near(feet.y, THRESHOLD.y, 1e-5, 'exited onto Threshold deck');
  assert.ok(Math.hypot(feet.x - lx, feet.z - lz) > 2.1, 'stepped out onto Threshold');
});

test('lifts: ghost run never starts with player inside or at the door; triggers deterministically when > 6 m away', () => {
  const [lx, lz] = LIFTS.positions[0]!;
  const d30 = liftDoorDir(0, 0);
  // Player standing inside cabin 0 for 120 s: cabin 0 must never ghost-run
  const lcInside = createLifts({ seed: 3, initialStops: [0, 1] });
  const pInside = new Vector3(lx, THRESHOLD.y, lz);
  for (let t = 0; t < 120; t += 0.1) lcInside.update(0.1, pInside);
  assert.equal(lcInside.cabin(0).docked, 0, 'no ghost run while player inside');
  assert.equal(lcInside.cabin(0).state, 'idle', 'stays idle while player inside');

  // Player standing right outside cabin 0 door (2.2 m away < 6 m) for 120 s: must never ghost-run
  const lcAtDoor = createLifts({ seed: 3, initialStops: [0, 1] });
  const pAtDoor = new Vector3(lx + d30.x * 2.2, THRESHOLD.y, lz + d30.z * 2.2);
  for (let t = 0; t < 120; t += 0.1) lcAtDoor.update(0.1, pAtDoor);
  assert.equal(lcAtDoor.cabin(0).docked, 0, 'no ghost run while player within 6 m of door');

  // Player far away (on Crossing floor east end, x = 25, y = -70): cabin 0 starts ghost run in 40..70 s
  const lcFar = createLifts({ seed: 3, initialStops: [0, 1] });
  const pFar = new Vector3(25, VESPER.topY, 74);
  let departedAt = -1;
  for (let t = 0; t < 75; t += 0.1) {
    lcFar.update(0.1, pFar);
    if (departedAt < 0 && lcFar.cabin(0).state === 'moving') departedAt = t;
  }
  assert.ok(departedAt >= 39.9 && departedAt <= 70.2, `ghost run departed in 40..70 s (at ${departedAt.toFixed(1)} s)`);
  // Determinism check: identical seed produces identical departure time and destination
  const lcDup = createLifts({ seed: 3, initialStops: [0, 1] });
  let departedDup = -1;
  for (let t = 0; t < 75; t += 0.1) {
    lcDup.update(0.1, pFar);
    if (departedDup < 0 && lcDup.cabin(0).state === 'moving') departedDup = t;
  }
  near(departedAt, departedDup, 1e-9, 'seeded ghost run is deterministic');
});

test('lifts: large dt spikes while riding keep the rider aboard', () => {
  const [lx, lz] = LIFTS.positions[0]!;
  // Bring lift 0 to Threshold (-30) and put rider inside
  const far = new Vector3(30, VESPER.topY, 74);
  lifts.call(0, 0);
  for (let t = 0; t < 40 && !lifts.connectorOpen(0, 0); t += DT) lifts.update(DT, far);
  assert.equal(lifts.cabin(0).docked, 0);
  const feet = new Vector3(lx, THRESHOLD.y, lz);
  const vel = { x: 0, z: 0 };
  assert.equal(lifts.sendTo(0, 2), true); // -30 -> -82 (52 m drop)
  // Step with 0.05 s and even 0.25 s dt spikes!
  run(feet, vel, null, 5, 0.05);
  run(feet, vel, null, 25, 0.25);
  assert.equal(lifts.cabin(0).docked, 2, 'cabin arrived at Halcyon under dt spikes');
  near(feet.y, HALCYON.topY, 1e-5, 'rider stayed aboard through dt spikes');
  assert.ok(Math.hypot(feet.x - lx, feet.z - lz) <= LIFTS.cabinR - 0.35, 'rider still inside cabin');
});

test('lifts: a player in a closing doorway is never trapped', () => {
  const [lx, lz] = LIFTS.positions[1]!;
  const far = new Vector3(30, VESPER.topY, 74);
  // Bring lift 1 to Crossing (-70) and open doors
  lifts.call(1, 1);
  for (let t = 0; t < 40 && !lifts.connectorOpen(1, 1); t += DT) lifts.update(DT, far);
  assert.equal(lifts.connectorOpen(1, 1), true);
  // Stand right in the doorway threshold (r = 1.35 m from cabin centre)
  const d70 = liftDoorDir(1, 1);
  const feet = new Vector3(lx + d70.x * 1.35, VESPER.topY, lz + d70.z * 1.35);
  const vel = { x: 0, z: 0 };
  // Someone remotely calls lift 1 away to Threshold (-30): doors close and cabin departs
  assert.equal(lifts.call(1, 0), true);
  for (let t = 0; t < 2.0; t += DT) lifts.update(DT, far);
  assert.equal(lifts.connectorOpen(1, 1), false, 'Crossing doorway closed');
  // Player standing in the closed doorway walks back out onto the Crossing floor without getting trapped
  run(feet, vel, new Vector3(lx + d70.x * 3.0, VESPER.topY, lz + d70.z * 3.0), 3.0);
  near(feet.y, VESPER.topY, 1e-5, 'stayed on Crossing floor');
  assert.ok(feet.x > lx + 2.4, `walked freely back out of closing doorway (x=${feet.x.toFixed(2)})`);
});

test('lifts: interaction targeting returns liftCall outside closed door, liftFloor inside cabin, null elsewhere in metro', () => {
  const lc = createLifts({ seed: 5, initialStops: [0, 1] });
  const snap = lc.snapshots();
  // Outside Lift 0 at Crossing (-70) where cabin 0 is absent (at -30)
  const btn = liftCallButtonPos(0, 1);
  const feetOut = { x: btn.x + 1.2, y: VESPER.topY, z: btn.z };
  const eyeOut = { x: feetOut.x, y: feetOut.y + 1.65, z: feetOut.z };
  const dirOut = new Vector3(btn.x - eyeOut.x, btn.y - eyeOut.y, btn.z - eyeOut.z).normalize();
  const tCall = findTarget(feetOut, eyeOut, dirOut, false, true, snap);
  assert.deepEqual(tCall, { kind: 'liftCall', lift: 0, stop: 1 }, 'call target outside closed door');

  // Inside Lift 1 docked at Crossing (-70): aim at each of the 3 buttons
  const c1 = snap[1]!;
  const feetIn = { x: c1.x, y: c1.y, z: c1.z };
  const eyeIn = { x: c1.x, y: c1.y + 1.65, z: c1.z };
  for (const s of [0, 1, 2] as const) {
    const fb = liftFloorButtonPos(1, s, c1.y, c1.doorAngle);
    const dirIn = new Vector3(fb.x - eyeIn.x, fb.y - eyeIn.y, fb.z - eyeIn.z).normalize();
    const tFloor = findTarget(feetIn, eyeIn, dirIn, false, true, snap);
    assert.deepEqual(tFloor, { kind: 'liftFloor', lift: 1, stop: s, current: s === 1 }, `floor button ${LIFT_STOPS[s]}`);
  }

  // Far away at Threshold north edge: null
  assert.equal(findTarget({ x: 0, y: -30, z: 93 }, { x: 0, y: -28.35, z: 93 }, { x: 0, y: 0, z: 1 }, false, true, snap), null);
});

// ---- Inclined funicular (P3-8b) -------------------------------------------------------------------

test('funicular: pit & under-track unwalkable; gates closed when undocked; ride -70 -> -30 -> -70 and disarm on arrival', () => {
  // Ensure funicular is docked at bottom (-70)
  const botWait = new Vector3(55.0, VESPER.topY, 71.0);
  const vel = { x: 0, z: 0 };
  for (let t = 0; t < 30 && !funicular.gateOpen('bottom'); t += DT) frame(botWait, vel, null, DT);
  assert.equal(funicular.docked, 'bottom', 'funicular docked at Crossing (-70)');
  assert.equal(funicular.gateOpen('top'), false, 'top station gates closed while cabin at bottom');
  assert.equal(funicular.stationGateOpen01('top'), 0, 'top station gate phase 0');
  assert.equal(heightAt(22.3, 72.5, THRESHOLD.y), null, 'top doorway connector closed while cabin at bottom');
  assert.equal(heightAt(51.2, FUNICULAR.z, VESPER.topY), null, 'under-incline guard stays unwalkable');

  // Step aboard from south Crossing landing (z 71 -> z 74)
  const feet = botWait.clone();
  run(feet, vel, new Vector3(55.0, VESPER.topY, FUNICULAR.z), 2.5);
  near(feet.z, FUNICULAR.z, 0.2, 'boarded cabin at -70');
  // Wait 2 s occupied + 0.6 s door close + ~21 s incline climb to Threshold (-30)
  run(feet, vel, null, 28);
  assert.equal(funicular.docked, 'top', 'arrived at Threshold (-30)');
  assert.equal(funicular.gateOpen('top'), true, 'top gates opened on arrival');
  assert.equal(funicular.gateOpen('bottom'), false, 'bottom gates closed when cabin at top');
  near(feet.y, THRESHOLD.y, 1e-4, 'rider arrived flush at -30');
  near(feet.x, FUNICULAR.top[0] + FUNICULAR.cabinLength / 2, 0.4, 'rider carried horizontally to top x');
  // Pit is unwalkable when cabin is at top
  assert.equal(heightAt(55.0, FUNICULAR.z, VESPER.topY), null, 'bottom pit unwalkable while cabin at top');

  // Disarmed on arrival: staying aboard 5 s must NOT immediately depart back down
  run(feet, vel, null, 5);
  assert.equal(funicular.docked, 'top', 'disarmed after arrival until rider steps off');

  // Step off onto north Threshold landing (z 76.6), walk onto Threshold annulus (x 18.5, z 76.6), then return & ride down to -70
  run(feet, vel, new Vector3(22.3, THRESHOLD.y, 76.6), 2.5);
  near(feet.y, THRESHOLD.y, 1e-5, 'stepped onto top station north landing');
  run(feet, vel, new Vector3(18.5, THRESHOLD.y, 76.6), 2.5);
  near(feet.y, THRESHOLD.y, 1e-5, 'reached Threshold annulus cleanly');
  run(feet, vel, new Vector3(22.3, THRESHOLD.y, 76.6), 2.5);
  run(feet, vel, new Vector3(22.3, THRESHOLD.y, FUNICULAR.z), 2.5);
  run(feet, vel, null, 28);
  assert.equal(funicular.docked, 'bottom', 'rode back down to Crossing (-70)');
  near(feet.y, VESPER.topY, 1e-4, 'arrived flush at -70');
  near(feet.x, FUNICULAR.bottom[0] + FUNICULAR.cabinLength / 2, 0.4, 'carried back to bottom x');
});

test('funicular: approach calls empty cabin from the other end; large dt spikes keep rider aboard', () => {
  // Currently docked at bottom; player approaches top station at -30
  const topCaller = new Vector3(22.3, THRESHOLD.y, 71.2);
  const vel = { x: 0, z: 0 };
  for (let t = 0; t < 30 && !funicular.gateOpen('top'); t += DT) frame(topCaller, vel, null, DT);
  assert.equal(funicular.docked, 'top', 'approaching top station summoned cabin');
  // Board and ride down with large dt = 0.12 s spikes!
  const feet = topCaller.clone();
  run(feet, vel, new Vector3(22.3, THRESHOLD.y, FUNICULAR.z), 2.5);
  run(feet, vel, null, 3.0, 0.05);
  run(feet, vel, null, 28.0, 0.12);
  assert.equal(funicular.docked, 'bottom', 'arrived at bottom under large dt spikes');
  near(feet.y, VESPER.topY, 1e-4, 'rider stayed aboard through inclined dt spikes');
  assert.ok(feet.x >= FUNICULAR.bottom[0] + 0.3 && feet.x <= FUNICULAR.bottom[0] + FUNICULAR.cabinLength - 0.3, 'rider inside cabin x bounds');
});

test('funicular: a player standing in a closing doorway is never trapped', () => {
  // Cabin is docked at bottom; stand right in the south doorway connector (z = 72.5)
  const feet = new Vector3(55.0, VESPER.topY, 72.5);
  const vel = { x: 0, z: 0 };
  run(feet, vel, null, 0.5);
  // Someone approaches the top station -> funicular closes bottom gates and departs
  const topCaller = new Vector3(22.3, THRESHOLD.y, 71.2);
  for (let t = 0; t < 2.0; t += DT) funicular.update(DT, topCaller);
  assert.equal(funicular.gateOpen('bottom'), false, 'bottom gates closed');
  // Player walks back out onto the Crossing floor without getting trapped
  run(feet, vel, new Vector3(55.0, VESPER.topY, 70.0), 3.0);
  near(feet.y, VESPER.topY, 1e-5, 'still on Crossing floor');
  assert.ok(feet.z < 71.5, `walked back out of closing funicular doorway (z=${feet.z.toFixed(2)})`);
});
console.log(`\n${passed} metro runtime checks passed`);
