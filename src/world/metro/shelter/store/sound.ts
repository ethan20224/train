import type { Voice, VoiceKit } from '../../../../audio/shelterAudio';
import { CRANE, S } from './plan';
import { craneState } from './state';

/** What is heard in the Long Store: a big dry room, the crane's motors when it runs and its brake when it stops, the stove, a clock. */
const band = (k: VoiceKit, buffer: AudioBuffer, f: number, q: number, v: number, rate = 1): void => { const { ctx } = k.bus, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v; s.connect(b).connect(g).connect(k.out); s.start(); };
const hum = (k: VoiceKit, f: number, v: number, type: OscillatorType = 'sine'): void => { const { ctx } = k.bus, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g).connect(k.out); o.start(); };
let stops = 0, ran = false, cracks = 0;
export const STORE_VOICES: readonly Voice[] = [
  { at: [(CRANE.from + CRANE.to) / 2, S.y + CRANE.rail, CRANE.z], ref: 7, wet: 0.8, level: () => 0.42 * Math.sqrt(craneState.speed), loop: (k) => { hum(k, 98, 0.12, 'triangle'); hum(k, 147.5, 0.06, 'triangle'); band(k, k.bus.brown, 210, 1.4, 1.1); band(k, k.bus.white, 1250, 5, 0.06, 0.8); } },
  { at: [(CRANE.from + CRANE.to) / 2, S.y + CRANE.rail, CRANE.z], ref: 7, wet: 0.95, count: () => { const run = craneState.speed > 0.02; if (ran && !run) stops++; ran = run; return stops; }, shot: (k) => { k.strike(0.3, 96, 0.8); k.strike(0.12, 380, 0.35, 0.07); } },
  { at: [106.2, S.y + 0.5, 11.2], ref: 1.6, wet: 0.2, level: () => 0.2, loop: (k) => { band(k, k.bus.brown, 170, 0.7, 1.1); band(k, k.bus.white, 700, 0.8, 0.05, 0.6); } },
  { at: [106.2, S.y + 0.5, 11.2], ref: 1.6, wet: 0.2, count: () => (Math.random() < 0.012 ? ++cracks : cracks), shot: (k) => k.strike(0.07 + 0.08 * Math.random(), 900 + 1400 * Math.random(), 0.05) },
  { at: [112.6, S.y + 6.7, 6.2], ref: 2, wet: 0.4, count: () => Math.floor(performance.now() / 1000), shot: (k) => k.strike(0.045, 1500, 0.04) },
  { at: [140, S.y + 6, 2.5], ref: 16, wet: 0.5, level: () => 0.1, loop: (k) => { band(k, k.bus.brown, 95, 0.7, 1); } },
];
