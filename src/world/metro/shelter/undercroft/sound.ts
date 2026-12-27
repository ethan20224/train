import type { Voice, VoiceKit } from '../../../../audio/shelterAudio';
import { BLOW, towerClock } from './clock';
import { NOOKS, P, SPRING, STALLS, T2, V } from './plan';

/** What is heard here: water in the middle and in the cave it comes from, a kettle at the tea stall, the town going about behind its curtains, and the bell. */
const band = (k: VoiceKit, buffer: AudioBuffer, f: number, q: number, v: number, rate = 1): GainNode => { const { ctx } = k.bus, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v; s.connect(b).connect(g).connect(k.out); s.start(); return g; };
const breathe = (k: VoiceKit, p: AudioParam, hz: number, depth: number): void => { const { ctx } = k.bus, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz; g.gain.value = depth; o.connect(g).connect(p); o.start(); };
/** One blow on two hundredweight of bronze: hum, prime, tierce, quint, nominal, each dying at its own rate. */
function toll(k: VoiceKit, delay: number): void { const { ctx } = k.bus, t = ctx.currentTime + delay; for (const [m, v, d] of [[0.5, 0.34, 7], [1, 0.3, 4.6], [1.19, 0.2, 3.4], [1.5, 0.1, 2.4], [2, 0.2, 2.1], [2.99, 0.05, 0.9], [4.1, 0.03, 0.5]] as const) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 233 * m * (1 + 0.0008 * m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.5, t + 0.004); g.gain.exponentialRampToValueAtTime(1e-4, t + d); o.connect(g).connect(k.out); o.start(t); o.stop(t + d + 0.05); } k.strike(0.16, 930, 0.12, delay); }
const [fx, fz] = V.fountain, [tx, tz] = V.tower, tea = STALLS.find((s) => s[3] === 'tea')!;
export const CAVE_VOICES: readonly Voice[] = [
  { at: [fx, P + 0.9, fz], ref: 3.4, wet: 0.7, level: () => 0.34, loop: (k) => { breathe(k, band(k, k.bus.white, 1900, 0.7, 0.4, 0.8).gain, 0.31, 0.06); band(k, k.bus.white, 4700, 1.1, 0.13); breathe(k, band(k, k.bus.brown, 420, 0.9, 0.7).gain, 0.17, 0.12); } },
  { at: [SPRING.x, P + 0.9, SPRING.z + 2], ref: 2, wet: 0.9, level: () => 0.26, loop: (k) => { band(k, k.bus.white, 1100, 1.2, 0.4, 0.7); band(k, k.bus.brown, 260, 1.4, 1); } },
  { at: [tea[0], P + 1.1, tea[1]], ref: 1.3, wet: 0.3, level: () => 0.16, loop: (k) => { breathe(k, band(k, k.bus.white, 3400, 2.4, 0.4).gain, 0.6, 0.15); band(k, k.bus.brown, 700, 2, 0.5); } },
  { at: [85, T2, 0], ref: 9, wet: 1, level: () => 0.11, loop: (k) => { for (const [f, hz] of [[310, 0.23], [520, 0.37], [760, 0.29]] as const) breathe(k, band(k, k.bus.brown, f, 5, 0.6, 0.9).gain, hz, 0.45); } },
  { at: [tx, P + 12, tz], ref: 13, wet: 1.1, count: () => towerClock.struck, shot: (k) => { for (let i = 0; i < towerClock.count; i++) toll(k, i * BLOW); } },
];
void NOOKS;
