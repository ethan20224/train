import { addPosture, type Posture } from '../../../../player/posture';
import { CHAIN, DOORS, F, HALLS, POOL, PRIV, PRIVS, SQ_H, STATION, T, inCheck, inPool, inTrap, squeeze01, tunnelZ, type DoorId, type JobId, type PrivId } from './plan';

/**
 * The Great Lock at work (pure: no three.js, no DOM). Real time, once per displayed frame before the player moves, as control.ts.
 *
 * One rule holds it together: a door may start to move only while both of its neighbours are fully shut, so there is never a straight way through.
 * Doors shut by themselves behind whoever went through, never on anybody. Every stage can be left again the way it was entered, as long as nothing
 * is running in it. The first time through everything is worked by hand; whoever has done it once is washed as they walk.
 */
interface V3 { readonly x: number; readonly y: number; readonly z: number }
export const LOCK_TIMING = { equalise: 0.8, stay: 6, clear: 1.2, reach: 2.1, boots: 3, suit: 1.5, bag: 1.5, scan: 2.5, air: 4, water: 5, clothes: 1.2, check: 6, trap: 3, frost: 1.1, /** a door counts as open from here */ passable: 0.9 } as const;
export type Lamp = 'red' | 'amber' | 'green';
/** 0 landing, 1 dirty zone with the water and the Human Check behind it, 2 scan arch, 3 air shower, 4 showers, 5 dressing room, 6 concourse. */
export type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type RunId = JobId | 'scan' | 'air' | 'water' | 'clothes' | 'check' | 'trap';
export type Act = DoorId | JobId | 'scan' | 'air' | 'water' | 'clothes' | 'check' | `priv.${PrivId}`;
const approach = (v: number, to: number, d: number): number => (v < to ? Math.min(to, v + d) : Math.max(to, v - d));

export class Door {
  phase: 'shut' | 'equalising' | 'opening' | 'open' | 'closing' = 'shut';
  /** 0 shut .. 1 open, linear in time; pressure either side: 0 apart .. 1 the same. */
  open01 = 0; even01 = 0;
  private t = 0;
  constructor(readonly id: DoorId) {}
  get d(): (typeof DOORS)[DoorId] { return DOORS[this.id]; }
  get shut(): boolean { return this.phase === 'shut'; }
  get passable(): boolean { return this.open01 >= LOCK_TIMING.passable; }
  get lamp(): Lamp { return this.phase === 'shut' ? 'red' : this.phase === 'open' ? 'green' : 'amber'; }
  /** Distance through the wall from its middle (+ toward high x or z) and across the opening. */
  local(p: V3): readonly [number, number] { const { axis, at, p0, p1 } = this.d, m = (p0 + p1) / 2; return axis === 'x' ? [p.x - m, p.z - at] : [p.z - m, p.x - at]; }
  /** Somebody is in the doorway, or so near that it could catch them. */
  caught(p: V3): boolean { const [n, u] = this.local(p), { w, p0, p1 } = this.d; return Math.abs(p.y - F) < 1.2 && Math.abs(n) < (p1 - p0) / 2 + 0.45 && Math.abs(u) < w / 2 + 0.3; }
  start(): void { if (this.phase === 'closing') this.phase = 'opening'; else if (this.phase === 'shut') { this.phase = 'equalising'; this.t = 0; } }
  /** Told to shut (once nobody is in it). */
  letGo(): void { if (this.phase === 'open') this.t = LOCK_TIMING.stay; }
  update(dt: number, p: V3, eager: boolean): void {
    const here = this.caught(p);
    if (this.phase === 'equalising') { this.even01 = approach(this.even01, 1, dt / LOCK_TIMING.equalise); if (this.even01 >= 1) this.phase = 'opening'; }
    else if (this.phase === 'opening') { this.open01 = approach(this.open01, 1, dt / this.d.sec); if (this.open01 >= 1) { this.phase = 'open'; this.t = 0; } }
    else if (this.phase === 'open') { this.t += dt; if (here) this.t = Math.min(this.t, LOCK_TIMING.stay - 1); else if (eager || this.t >= LOCK_TIMING.stay) this.phase = 'closing'; }
    else if (this.phase === 'closing') { if (here) this.phase = 'opening'; else { this.open01 = approach(this.open01, 0, dt / this.d.sec); if (this.open01 <= 0) { this.phase = 'shut'; this.even01 = 0; } } }
    if (this.phase === 'shut') this.even01 = approach(this.even01, 0, dt / LOCK_TIMING.equalise);
  }
  set(open: boolean): void { this.phase = open ? 'open' : 'shut'; this.open01 = this.even01 = open ? 1 : 0; this.t = 0; }
}
/** Something that runs for a while once it is started. */
class Run {
  t01 = 0; on = false; done = false; asked = false;
  constructor(readonly sec: number) {}
  /** True in the frame it finishes. */
  update(dt: number): boolean { if (!this.on) return false; this.t01 = Math.min(1, this.t01 + dt / this.sec); if (this.t01 < 1) return false; this.on = false; this.done = true; return true; }
  start(): void { this.on = true; this.asked = false; this.done = false; this.t01 = 0; }
  clear(): void { this.on = this.done = this.asked = false; this.t01 = 0; }
}
const JOBS = ['boots', 'suit', 'bag'] as const, WASH = { 2: 'scan', 3: 'air', 4: 'water', 5: 'clothes' } as const;

export class GreatLock {
  readonly doors: Readonly<Record<DoorId, Door>> = Object.fromEntries((Object.keys(DOORS) as DoorId[]).map((id) => [id, new Door(id)])) as Record<DoorId, Door>;
  readonly run: Readonly<Record<RunId, Run>> = { check: new Run(LOCK_TIMING.check), trap: new Run(LOCK_TIMING.trap), boots: new Run(LOCK_TIMING.boots), suit: new Run(LOCK_TIMING.suit), bag: new Run(LOCK_TIMING.bag), scan: new Run(LOCK_TIMING.scan), air: new Run(LOCK_TIMING.air), water: new Run(LOCK_TIMING.water), clothes: new Run(LOCK_TIMING.clothes) };
  /** What the arch found; kept lit until its room is empty again. */
  verdict: 'none' | 'red' | 'green' = 'none';
  /** Where the visitor is; null when nowhere in the Lock. */
  stage: Stage | null = null;
  /** Whole washes done: after the first, stages start by themselves. */
  cycles = 0;
  /** Milky glass, room by room: only its button ever changes it. `frost01`: how far the wave has rolled. */
  readonly priv: Record<PrivId, boolean> = { check: false, air: false, shower: false, dress: false };
  readonly frost01: Record<PrivId, number> = { check: 0, air: 0, shower: 0, dress: 0 };
  /** Running totals for the ear: a rise means one more has just happened. */
  readonly heard = { hiss: 0, chime: 0, buzz: 0, clunk: 0, roll: 0, click: 0, splash: 0 };
  private wait = 0;

  private chain(i: number): Door | undefined { const id = CHAIN[i]; return id && this.doors[id]; }
  /** The stage a point is in; a doorway belongs to the stage on its near side until its middle is passed. */
  stageOf(p: V3): Stage | null {
    if (inPool(p)) return 1;
    if (Math.abs(p.y - F) > 1.2) { const L = HALLS.landing; return p.x > L.x0 && p.x < L.x1 && p.z > L.z0 && p.z < L.z1 && p.y > F - 3.6 && p.y < F + 9 ? 0 : null; }
    if (p.x < 64 || p.x > 106.4 || p.z < 30 || p.z > 57.6) return null;
    if (p.z < 45.3 && !(p.x > 101.6 && p.x < 103.6 && p.z > 45.2)) return 6;
    if (p.x > 99.3 && p.z < 45.5) return 6;
    return p.x < 77.7 ? 0 : p.x < 86.7 ? 1 : p.x < 90.5 ? 2 : p.x < 94.3 ? 3 : p.x < 99.3 ? 4 : 5;
  }
  get busy(): boolean { const r = this.stage !== null && this.stage >= 2 && this.stage <= 5 ? this.run[WASH[this.stage as 2 | 3 | 4 | 5]] : null; return !!r?.on; }
  get auto(): boolean { return this.cycles > 0; }
  /** Both doors of a stage are home. */
  private sealed(s: number): boolean { return (this.chain(s - 1)?.shut ?? true) && (this.chain(s)?.shut ?? true); }
  /** May door k of the chain start to open now? */
  free(k: number): boolean { return (k > 1 || this.doors.dry.shut) && (this.chain(k - 1)?.shut ?? true) && (this.chain(k + 1)?.shut ?? true); }
  /** What a person in stage `s` still has to do before the door ahead lets them by (the arch is the judge of the dirty zone: its door opens regardless). */
  ready(s: Stage): boolean { return s === 0 ? true : s === 1 ? this.run.check.done : s === 2 ? this.run.scan.done && this.verdict === 'green' : s <= 5 ? this.run[WASH[s as 3 | 4 | 5]].done : false; }
  get missing(): JobId[] { return JOBS.filter((j) => !this.run[j].done); }

  // ---- E ------------------------------------------------------------------------------------------------------------------------------------
  /** What E would work for somebody at `feet` looking along `fwd`. */
  aim(feet: V3, eye: V3, fwd: V3): Act | null {
    const s = this.stageOf(feet), dot = (x: number, y: number, z: number): number => { const a = x - eye.x, b = y - eye.y, c = z - eye.z, l = Math.hypot(a, b, c) || 1; return (fwd.x * a + fwd.y * b + fwd.z * c) / l; };
    const low = Math.abs(feet.y - F) < 0.7, at = (id: keyof typeof STATION, reach: number = LOCK_TIMING.reach, want = 0.78): number => { const [x, h, z] = STATION[id], q = dot(x, F + h, z); return low && Math.hypot(feet.x - x, feet.z - z) < reach && q > want ? q : 0; };
    const door = (id: DoorId, reach = 2.6, want = 0.8): number => { const { axis, at: c, p0, p1, w } = DOORS[id], m = (p0 + p1) / 2, [x, z] = axis === 'x' ? [m, Math.min(c + w * 0.3, Math.max(c - w * 0.3, feet.z))] : [Math.min(c + w * 0.3, Math.max(c - w * 0.3, feet.x)), m], q = dot(x, F + 1.35, z); return low && Math.hypot(feet.x - x, feet.z - z) < reach && q > want ? q : 0; };
    const best = (list: ReadonlyArray<readonly [Act, number]>): Act | null => { let b: Act | null = null, v = 0; for (const [id, q] of list) if (q > v) { b = id; v = q; } return b; };
    const still = (id: DoorId, q: number): number => (this.doors[id].phase === 'open' || this.doors[id].phase === 'opening' || this.doors[id].phase === 'equalising' ? 0 : q); // a door on its way asks for nothing
    if (low && feet.z > 42 && feet.z < 48 && Math.abs(feet.x - DOORS.exit.at) < 2.4) return still('exit', door('exit', 2.4)) ? 'exit' : null;
    for (const id of PRIVS) { const { at: [x, h, z] } = PRIV[id]; if (low && this.roomOf(feet) === id && Math.hypot(feet.x - x, feet.z - z) < 2 && dot(x, F + h, z) > 0.95) return `priv.${id}`; }
    if (s === null) return null;
    if (s === 0) return best([['d1', still('d1', Math.max(at('d1', 3), door('d1', 3)))], ['out', still('out', door('out'))]]);
    if (inTrap(feet)) return best([['out', still('out', door('out'))], ['trap', still('trap', door('trap'))]]);
    if (s === 6 && feet.z < DOORS.trap.p0 + 0.05 && Math.abs(feet.x - DOORS.trap.at) < 2.4 && door('trap')) return still('trap', 1) ? 'trap' : null;
    if (s === 6) return best([['d6', still('d6', door('d6'))]]);
    const back = CHAIN[s - 1]!, on = CHAIN[s]!, todo = (id: 'boots' | 'suit' | 'bag' | 'scan' | 'air' | 'water' | 'clothes'): number => (this.run[id].done || this.run[id].on || (id === 'scan' && this.verdict !== 'none') ? 0 : at(id, 2.5, 0.72) + (s > 1 ? 0.1 : 0));
    if (s === 1) { const c = inCheck(feet); if (inPool(feet)) return null; return c ? best([['check', this.run.check.done || this.run.check.on ? 0 : at('check', 2.6, 0.72) + 0.1], ['dry', still('dry', door('dry'))], ['d2', still('d2', door('d2'))]]) : best([...JOBS.map((j) => [j, todo(j)] as const), ['dry', still('dry', door('dry', 2, 0.86))], ['d1', still('d1', door('d1'))]]); }
    const work: ReadonlyArray<readonly [Act, number]> = [[WASH[s as 2 | 3 | 4 | 5], todo(WASH[s as 2 | 3 | 4 | 5])]];
    return best([...work, [back, still(back, door(back))], [on, still(on, Math.max(on === 'd6' ? at('d6') : 0, door(on)))]]);
  }
  /** The words at the target, and whether E does anything there now. */
  prompt(id: Act): { text: string; can: boolean } {
    const s = this.stage, no = (text: string) => ({ text, can: false }), yes = (text: string) => ({ text, can: true });
    if (id === 'exit') return s === null && this.side('exit') < 0 ? yes('Open: out to the garden') : no('Clean side only. Take the tunnel');
    if (id === 'out') return !this.trapped ? no('Through the wash, please') : this.run.trap.done && this.doors.trap.shut ? yes('Open: out to the landing') : no(this.doors.trap.shut ? 'Stand still a moment' : 'One door at a time');
    if (id === 'trap') return !this.doors.out.shut ? no('One door at a time') : yes(this.trapped ? 'Go back' : 'Open: the way out');
    if (id.startsWith('priv.')) return yes(this.priv[id.slice(5) as PrivId] ? 'Clear the glass' : 'Frost the glass');
    if (id === 'dry') return !this.checking ? no('Opens from the other side: children, stretchers') : !this.run.check.done ? no('After the check') : this.doors.d1.shut && this.doors.d2.shut ? yes('Open the dry door') : no('One door at a time');
    if (id === 'check') return this.run.check.asked ? no('Waiting for the door') : yes('Look into the lens');
    if (id in this.run) {
      const words = { boots: 'Wash your boots', suit: 'Hang up your coat', bag: 'Send your bag down the chute', scan: 'Stand in the arch', air: 'Start the air shower', water: 'Turn the tap', clothes: 'Take clean clothes' } as const;
      return this.run[id as RunId].asked ? no('Waiting for the door') : yes(words[id as keyof typeof words]);
    }
    const k = CHAIN.indexOf(id as 'd1');
    if (s === 6) return no('Clean side. This door opens from within');
    if (k === s) { // the door ahead
      if (!this.ready(s as Stage)) return no(s === 1 ? 'The Human Check first' : s === 2 ? (this.verdict === 'red' ? `Not yet: ${this.words()}` : 'The arch first') : s === 5 ? 'Clean clothes first' : 'Wash first');
      if (!this.free(k)) return no('One door at a time');
      return yes(k === 0 ? 'Turn the wheel: into the Great Lock' : k === 1 ? 'Go to the arch' : k === 5 ? 'Pull the lever: Main Street' : 'Open the door');
    }
    if (this.busy) return no('Not while it is running');
    return this.free(k) ? yes('Go back') : no('One door at a time');
  }
  /** What the arch's board says is still to do. */
  words(): string { const w = { boots: 'boots', suit: 'coat', bag: 'bag' } as const; return this.missing.map((j) => w[j]).join(' and ') || 'all clean'; }
  private last: V3 = { x: 0, y: 0, z: 0 };
  private side(id: DoorId): number { return this.doors[id].local(this.last)[0]; }

  press(id: Act, feet: V3): boolean {
    this.last = feet; this.stage = this.stageOf(feet);
    if (!this.prompt(id).can) return false;
    if (id === 'exit' || id === 'out' || id === 'trap' || id === 'dry') { if (id === 'trap') this.run.trap.clear(); this.open(id); return true; }
    if (id.startsWith('priv.')) { const q = id.slice(5) as PrivId; this.priv[q] = !this.priv[q]; this.heard.click++; return true; }
    if (id === 'check') { const r = this.run.check; if (r.on || r.done) return false; r.asked = true; this.doors.dry.letGo(); this.doors.d2.letGo(); return true; }
    if (id in this.run) { const r = this.run[id as JobId]; if (r.on || r.done) return false; if (JOBS.includes(id as JobId)) r.start(); else { r.asked = true; this.chain(this.stage! - 1)?.letGo(); this.chain(this.stage!)?.letGo(); } return true; }
    this.open(id as DoorId); return true;
  }
  private open(id: DoorId): void { const d = this.doors[id]; if (d.shut) this.heard.hiss++; d.start(); }

  // ---- time ---------------------------------------------------------------------------------------------------------------------------------
  update(dt: number, feet: V3): void {
    const t = Math.max(0, dt); for (const id of PRIVS) this.frost01[id] = approach(this.frost01[id], this.priv[id] ? 1 : 0, t / LOCK_TIMING.frost);
    if (this.held) return;
    const wet = this.wet; this.trapped = inTrap(feet); this.checking = inCheck(feet); this.wet = inPool(feet) && feet.y < F - 0.35; if (this.wet !== wet) this.heard.splash++;
    const was = this.stage, s = (this.stage = this.stageOf(feet)); this.last = feet;
    if (s !== was) this.moved(was, s);
    for (const d of Object.values(this.doors)) {
      const k = CHAIN.indexOf(d.id as 'd1'), n = d.local(feet)[0], half = (d.d.p1 - d.d.p0) / 2, before = d.phase, need = s === 1 && (d.id === 'd2' || d.id === 'dry') ? this.run.check.asked : k >= 0 && s !== null && s === k + 1 && this.run[s >= 2 && s <= 5 ? WASH[s as 2] : 'boots'].asked;
      // shut it behind whoever went through: out of the way by 1.2 m on the far side of the way they came
      const through = Math.abs(n) > half + LOCK_TIMING.clear && Math.sign(n) !== this.from[d.id] && this.from[d.id] !== 0;
      d.update(t, feet, through || need);
      if (d.phase !== before) { if (d.phase === 'opening' || d.phase === 'closing') this.heard.roll++; if (d.phase === 'shut') { this.heard.clunk++; this.from[d.id] = 0; } if (d.phase === 'opening' && before === 'equalising') { this.from[d.id] = Math.sign(n) as -1 | 0 | 1; if (k >= 0) this.heard.chime++; } }
    }
    // jobs and washes
    for (const j of JOBS) if (this.run[j].update(t)) this.heard.chime++;
    if (s !== null && s >= 2 && s <= 5) {
      const id = WASH[s as 2 | 3 | 4 | 5], r = this.run[id];
      if (this.auto && !r.on && !r.done && !r.asked && this.verdict !== 'red' && !this.chain(s - 1)!.caught(feet)) r.asked = true;
      if (r.asked && !r.on && this.sealed(s)) // both doors home: nobody can be standing in one, however close they wait
        { r.start(); if (id === 'air') this.heard.hiss++; }
    }
    // the check looks when whoever stands before it asks, or by itself for those it knows; the steel room looks at everybody
    { const r = this.run.check, by = s === 1 && this.checking; if (this.auto && by && feet.z > 50.6 && !r.on && !r.done) r.asked = true; if (r.asked && !r.on && by && this.doors.d2.shut && this.doors.dry.shut) r.start(); if (r.update(t)) { this.heard.chime++; this.pass = true; } if (this.pass) { if (s !== 1 || !this.checking) this.pass = false; else if (this.doors.d2.shut && this.free(1)) { this.pass = false; this.open('d2'); } } }
    { const r = this.run.trap, D = this.doors; if (!this.trapped) { if (D.out.shut) r.clear(); } else if (D.trap.shut && D.out.shut && !r.on && !r.done) { r.start(); this.heard.clunk++; } if (r.update(t)) { this.heard.chime++; if (D.trap.shut) this.open('out'); } }
    if (this.auto && s === 1) { this.wait += t; JOBS.forEach((j, i) => { const r = this.run[j]; if (!r.on && !r.done && this.wait > 0.5 + 0.45 * i) r.start(); }); } else this.wait = 0;
    for (const id of Object.values(WASH)) if (this.run[id].update(t)) {
      if (id === 'scan') { this.verdict = this.missing.length ? 'red' : 'green'; if (this.verdict === 'red') this.heard.buzz++; else this.heard.chime++; if (this.verdict === 'red') { this.back = true; } } else this.heard.chime++;
      this.go = id !== 'clothes' || this.auto; // the last door is opened by hand the first time
    }
    // a stage that is done opens the way on; the arch sends back whoever is not
    if (this.back) { if (s !== 2) this.back = false; else if (this.free(1) && this.doors.d2.shut) { this.open('d2'); this.back = false; } }
    if (this.go && s !== null) { const k = s; if (s < 2 || s > 5 || !this.ready(s)) this.go = false; else if (this.chain(k)!.shut && this.free(k)) { this.go = false; this.open(CHAIN[k as 2 | 3 | 4 | 5]); } }
  }
  private from: Record<DoorId, -1 | 0 | 1> = { d1: 0, d2: 0, d3: 0, d4: 0, d5: 0, d6: 0, out: 0, dry: 0, trap: 0, exit: 0 };
  private go = false; private back = false; private pass = false;
  /** In the steel room; past the water on the check's side; in the water. */
  trapped = false; checking = false; wet = false;
  /** Under the dip: where the ceiling is in the water. */
  get under(): boolean { return this.wet && this.last.x > POOL.hood[0] - 0.35 && this.last.x < POOL.hood[1] + 0.3; }
  /** Which room with a privacy button somebody is in. */
  roomOf(p: V3): PrivId | null { const s = this.stageOf(p); return s === 1 ? (inCheck(p) ? 'check' : null) : s === 3 ? 'air' : s === 4 ? 'shower' : s === 5 ? 'dress' : null; }
  private moved(a: Stage | null, b: Stage | null): void {
    if (a === 5 && b === 6) this.cycles++;
    if (b === 0 || b === null || b === 6) for (const [id, r] of Object.entries(this.run)) if (id !== 'trap') r.clear(); // the next one starts from the beginning
    if (b === 1 || b === 0 || b === null || b === 6) { for (const id of Object.values(WASH)) this.run[id].clear(); this.verdict = 'none'; this.go = this.back = false; }
    if (b !== null && a !== null && b < a && b >= 2) { for (let q = b; q <= 5; q++) this.run[WASH[q as 2]].clear(); if (b === 2) this.verdict = 'none'; this.go = false; }
  }
  /** Fixed-camera stills and tests: put everything where it is wanted. */
  stage_(o: { open?: readonly DoorId[]; done?: readonly RunId[]; run?: Partial<Record<RunId, number>>; priv?: readonly PrivId[]; verdict?: 'none' | 'red' | 'green' }): void {
    this.reset(); for (const id of PRIVS) { this.priv[id] = !!o.priv?.includes(id); this.frost01[id] = this.priv[id] ? 1 : 0; } for (const id of o.open ?? []) this.doors[id].set(true); for (const id of o.done ?? []) { this.run[id].done = true; this.run[id].t01 = 1; } for (const [id, v] of Object.entries(o.run ?? {})) { const r = this.run[id as RunId]; r.on = true; r.t01 = v!; } this.verdict = o.verdict ?? 'none'; this.held = true;
  }
  /** Stills stand still: nothing moves on until this is false again. */
  held = false;
  reset(): void { for (const d of Object.values(this.doors)) d.set(false); for (const r of Object.values(this.run)) r.clear(); this.verdict = 'none'; this.go = this.back = this.held = this.pass = this.trapped = this.checking = this.wet = false; this.stage = null; this.wait = 0; for (const k of Object.keys(this.from) as DoorId[]) this.from[k] = 0; }
}
export const greatLock = new GreatLock();

/** Slow in the water and right under where its ceiling dips; stooped, shoulder first and slow in the armoured length of the tunnel. */
export function lockPosture(p: V3): Posture | null {
  if (inPool(p)) {
    const deep = Math.min(1, Math.max(0, (POOL.face - p.y) / 1.0)), [h0, h1] = POOL.hood, pace = 1 - 0.6 * deep;
    return p.x > h0 - 0.5 && p.x < h1 + 0.5 ? { pace: 0.3, head: POOL.face - 0.46 } : { pace };
  }
  if (p.y < F - 2.4 && p.y > T.y - 0.6 && p.x > 50 && p.x < 64) { const k = squeeze01(p.x, 0.9); if (k > 0) return { pace: 1 - 0.5 * k, head: T.y + 1.7 - (1.7 - (SQ_H - 0.14)) * Math.min(1, 1.6 * k), roll: 0.115 * k, line: tunnelZ(p.x) }; }
  return null;
}
/** Eye under the water. */
export const underWater = (eye: V3): boolean => eye.y < POOL.face && eye.x > POOL.x[0] && eye.x < POOL.x[3] && eye.z > POOL.z[0] - 0.05 && eye.z < POOL.z[1] + 0.05;
addPosture(lockPosture);
