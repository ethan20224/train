import type { Voice, VoiceKit } from '../../../../audio/shelterAudio';
import { DOORS, F, POOL, PRIV, PRIVS, STATION, type DoorId } from './plan';
import { greatLock as L } from './state';

/** What is heard in the Great Lock: air let in and out, doors on their rollers, bolts, two soft notes when something is done, one low one when it is not, fans, water. */
type At = readonly [number, number, number];
const at = (id: keyof typeof STATION): At => [STATION[id][0], F + STATION[id][1], STATION[id][2]], door = (id: DoorId): At => { const d = DOORS[id], m = (d.p0 + d.p1) / 2; return d.axis === 'x' ? [m, F + 1.4, d.at] : [d.at, F + 1.4, m]; };
/** Noise through a band, breathing if asked: `f` its middle, `q` how narrow. */
const band = (k: VoiceKit, buffer: AudioBuffer, f: number, q: number, v: number, rate = 1): BiquadFilterNode => { const { ctx } = k.bus, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v; s.connect(b).connect(g).connect(k.out); s.start(); return b; };
const hum = (k: VoiceKit, f: number, v: number, type: OscillatorType = 'sine'): void => { const { ctx } = k.bus, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g).connect(k.out); o.start(); };
/** A struck note that rings: a small bell, two partials. */
const note = (k: VoiceKit, f: number, v: number, delay: number, decay = 1.3): void => { const { ctx } = k.bus, t = ctx.currentTime + delay; for (const [m, a, d] of [[1, 1, 1], [2.76, 0.22, 0.45], [5.4, 0.07, 0.2]] as const) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.006); g.gain.exponentialRampToValueAtTime(1e-4, t + decay * d); o.connect(g).connect(k.out); o.start(t); o.stop(t + decay * d + 0.05); } };
const hiss = (k: VoiceKit): void => { const { ctx, white } = k.bus, t = ctx.currentTime, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = white; b.type = 'highpass'; b.frequency.setValueAtTime(3400, t); b.frequency.exponentialRampToValueAtTime(900, t + 0.9); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32, t + 0.05); g.gain.exponentialRampToValueAtTime(1e-3, t + 1.1); s.connect(b).connect(g).connect(k.out); s.start(t, Math.random(), 1.2); };
const MOVES: readonly DoorId[] = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'out', 'exit', 'dry', 'trap'];
const wave = (k: VoiceKit): void => { const { ctx, brown } = k.bus, t = ctx.currentTime, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = brown; b.type = 'bandpass'; b.Q.value = 0.8; b.frequency.setValueAtTime(260, t); b.frequency.exponentialRampToValueAtTime(980, t + 0.16); b.frequency.exponentialRampToValueAtTime(240, t + 0.9); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.5, t + 0.05); g.gain.exponentialRampToValueAtTime(1e-3, t + 1.1); s.connect(b).connect(g).connect(k.out); s.start(t, Math.random(), 1.2); };
/** A tone that climbs while the glass turns, and falls while it clears. */
const rise = (k: VoiceKit, a: number, z: number): void => { const { ctx } = k.bus, t = ctx.currentTime; for (const [m, v] of [[1, 0.16], [1.5, 0.08], [2.01, 0.05]] as const) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(a * m, t); o.frequency.exponentialRampToValueAtTime(z * m, t + 1.1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.3); g.gain.exponentialRampToValueAtTime(1e-4, t + 1.7); o.connect(g).connect(k.out); o.start(t); o.stop(t + 1.8); } };
const inWater: At = [(POOL.x[1] + POOL.x[2]) / 2, F - 0.4, POOL.zc];
const moving = (id: DoorId): number => (L.doors[id].phase === 'opening' || L.doors[id].phase === 'closing' ? 1 : 0);
export const LOCK_VOICES: readonly Voice[] = [
  // doors: rollers under a slab of steel, the big one lower and longer; air first, a bolt last
  ...MOVES.map((id): Voice => ({ at: door(id), ref: id === 'd1' ? 4 : 2.4, wet: 0.7, level: () => (id === 'd1' ? 0.75 : id === 'd6' ? 0.55 : 0.3) * moving(id), loop: (k) => { const big = id === 'd1'; band(k, k.bus.brown, big ? 90 : 170, 0.9, big ? 2.2 : 1.6, big ? 0.6 : 1); band(k, k.bus.white, big ? 540 : 900, 3, 0.05); hum(k, big ? 46 : 74, 0.1, 'triangle'); } })),
  ...MOVES.map((id): Voice => { let n = 0, was = L.doors[id].phase; return { at: door(id), ref: 2.6, count: () => { const p = L.doors[id].phase; if (p === 'equalising' && was !== p) n++; was = p; return n; }, shot: hiss }; }),
  ...MOVES.map((id): Voice => { let n = 0, was = L.doors[id].phase; return { at: door(id), ref: 3, wet: 0.9, count: () => { const p = L.doors[id].phase; if (p !== was && (p === 'shut' || p === 'open')) n++; was = p; return n; }, shot: (k) => { const big = id === 'd1' || id === 'd6'; k.strike(big ? 0.8 : 0.35, big ? 82 : 190, big ? 0.9 : 0.3); k.strike(0.22, big ? 420 : 760, 0.25, 0.05); } }; }),
  // done, and not done
  ...(['boots', 'suit', 'bag', 'air', 'water', 'clothes'] as const).map((id): Voice => { let n = 0, was = false; return { at: at(id), ref: 3, count: () => { const d = L.run[id].done; if (d && !was) n++; was = d; return n; }, shot: (k) => { note(k, 659, 0.12, 0); note(k, 988, 0.1, 0.13); } }; }),
  ...(['green', 'red'] as const).map((v): Voice => { let n = 0, was = 'none'; return { at: at('scan'), ref: 4, wet: 0.8, count: () => { if (L.verdict === v && was !== v) n++; was = L.verdict; return n; }, shot: (k) => { if (v === 'green') { note(k, 523, 0.14, 0, 1.8); note(k, 659, 0.12, 0.12, 1.8); note(k, 784, 0.12, 0.24, 2.2); } else { note(k, 233, 0.22, 0, 0.7); note(k, 220, 0.22, 0.24, 0.9); } } }; }),
  // the arch hums as it looks; brushes in the trough; the coat's rail; the bag going down
  { at: at('scan'), ref: 3, level: () => 0.05 + (L.run.scan.on ? 0.5 : 0), loop: (k) => { hum(k, 118, 0.16); hum(k, 177, 0.09); hum(k, 354.6, 0.03); } },
  { at: at('boots'), ref: 2.4, level: () => (L.run.boots.on ? 0.55 : 0), loop: (k) => { band(k, k.bus.white, 1500, 0.8, 0.35, 0.8); band(k, k.bus.brown, 260, 1.4, 1.2); hum(k, 92, 0.12, 'sawtooth'); } },
  { at: at('suit'), ref: 2.4, level: () => (L.run.suit.on ? 0.3 : 0), loop: (k) => { band(k, k.bus.white, 2600, 6, 0.4); band(k, k.bus.brown, 420, 3, 0.8); } },
  { at: at('bag'), ref: 2.6, count: () => (L.run.bag.t01 > 0.35 ? 1 : 0), shot: (k) => { k.strike(0.5, 240, 0.4); for (let i = 0; i < 4; i++) k.strike(0.22 - 0.04 * i, 150 - 14 * i, 0.3, 0.18 + 0.16 * i); k.strike(0.5, 70, 0.7, 0.9); } },
  // air: a roar that has a whistle in it. Water: falling on tile, and going away
  { at: [92.4, F + 1.5, 49.4], ref: 2.2, wet: 0.35, level: () => (L.run.air.on ? 0.8 : 0), loop: (k) => { band(k, k.bus.white, 900, 0.5, 0.9); band(k, k.bus.white, 3200, 1.4, 0.35, 0.7); band(k, k.bus.brown, 140, 0.8, 1.4); hum(k, 214, 0.05, 'triangle'); } },
  { at: [96.8, F + 1.2, 49.4], ref: 2.2, wet: 0.5, level: () => (L.run.water.on ? 0.75 : 0), loop: (k) => { band(k, k.bus.white, 2300, 0.6, 0.55, 0.9); band(k, k.bus.white, 5200, 1, 0.22); band(k, k.bus.brown, 380, 0.7, 0.8); } },
  // the water: lapping at its tiles; in it, everything far away and low; going in and coming out
  { at: inWater, ref: 1.8, wet: 0.5, level: () => (L.wet ? 0.12 : 0.24), loop: (k) => { band(k, k.bus.brown, 420, 1.1, 0.7, 0.55); band(k, k.bus.white, 1250, 2.6, 0.05, 0.4); } },
  { at: inWater, ref: 7, wet: 0.1, level: () => (L.under ? 0.95 : 0), loop: (k) => { const lo = band(k, k.bus.brown, 95, 0.7, 3.4, 0.5), { ctx } = k.bus, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 0.4; g.gain.value = 40; o.connect(g).connect(lo.frequency); o.start(); hum(k, 61, 0.2); hum(k, 92.4, 0.07); band(k, k.bus.white, 520, 7, 0.09, 0.25); } },
  { at: inWater, ref: 3, wet: 0.6, count: () => L.heard.splash, shot: wave },
  { at: inWater, ref: 4, wet: 0.1, count: () => (L.under ? Math.floor(performance.now() / 420) : 0), shot: (k) => { const f = 330 + 420 * Math.random(); for (let i = 0; i < 3; i++) note(k, f * (1 + 0.16 * i), 0.035, i * 0.06, 0.09); } },
  // the machine: valves warming, a soft tick with every beat, a flash bulb, and three notes for a person
  { at: at('check'), ref: 2.2, level: () => 0.1 + (L.run.check.on ? 0.4 : 0), loop: (k) => { hum(k, 98, 0.12); hum(k, 147, 0.07, 'triangle'); band(k, k.bus.white, 3100, 8, 0.03); } },
  { at: at('check'), ref: 2.4, count: () => (L.run.check.on && L.run.check.t01 > 0.36 ? Math.floor(L.run.check.t01 * 6 * 1.2) : 0), shot: (k) => { k.strike(0.12, 96, 0.12); note(k, 880, 0.03, 0, 0.08); } },
  { at: at('check'), ref: 2.6, count: () => (L.run.check.t01 > 0.79 ? 1 : 0), shot: (k) => { k.strike(0.22, 2100, 0.09); } },
  { at: at('check'), ref: 3.4, wet: 0.8, count: () => (L.run.check.done ? 1 : 0), shot: (k) => { note(k, 392, 0.13, 0, 1.6); note(k, 494, 0.12, 0.14, 1.6); note(k, 659, 0.13, 0.28, 2.2); } },
  { at: at('out'), ref: 2.4, level: () => (L.run.trap.on ? 0.4 : 0), loop: (k) => { hum(k, 98, 0.14); hum(k, 147, 0.08); } },
  // milky glass
  ...PRIVS.map((id): Voice => { const [x, h, z] = PRIV[id].at; let n = 0, was = false; return { at: [x, F + h, z], ref: 2.6, wet: 0.5, count: () => { if (L.priv[id] !== was) n++; was = L.priv[id]; return n; }, shot: (k) => { k.strike(0.16, 1500, 0.05); if (L.priv[id]) rise(k, 110, 220); else rise(k, 220, 110); } }; }),
  // the hall at rest: slow fans in the wash plant
  { at: [92, F + 2.5, 55.4], ref: 6, wet: 0.6, level: () => 0.12, loop: (k) => { band(k, k.bus.brown, 120, 0.8, 1); hum(k, 58, 0.08); } },
];
