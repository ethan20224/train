import type { Voice, VoiceKit } from '../../../../audio/shelterAudio';
import { MID } from './plan';
import { now } from './now';
import { ALGAE, BOARD, BOSCH, CELL, F, FAN, SCRUB, SET, WELLHEAD } from './shape';

/** What is heard here: Clara's steady note, bubbles, the spring in its pipe, valves let go, flaps falling. Everything soft: people come here to sit. */
const band = (k: VoiceKit, buffer: AudioBuffer, f: number, q: number, v: number, rate = 1): GainNode => { const { ctx } = k.bus, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v; s.connect(b).connect(g).connect(k.out); s.start(0, Math.random()); return g; };
const hum = (k: VoiceKit, f: number, v: number, type: OscillatorType = 'sine', wobble = 0): void => { const { ctx } = k.bus, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g).connect(k.out); o.start(); if (wobble) { const l = ctx.createOscillator(), a = ctx.createGain(); l.frequency.value = 0.23; a.gain.value = v * wobble; l.connect(a).connect(g.gain); l.start(); } };
/** A bubble: a small note that slides up as it nears the surface. */
const blub = (k: VoiceKit, f: number, v: number, at: number): void => { const { ctx } = k.bus, t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.09); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(1e-4, t + 0.11); o.connect(g).connect(k.out); o.start(t); o.stop(t + 0.13); };
const on = (v: number) => (): number => v * now.near;
export const LIFE_VOICES: readonly Voice[] = [
  // Clara: 50 cycles and what goes with them, air drawn through the generator
  { at: [(SET.gen[0] + SET.gen[1]) / 2, F + 1.9, SET.z], ref: 3.4, wet: 0.5, level: on(0.5), loop: (k) => { hum(k, 50, 0.2, 'sine', 0.12); hum(k, 100, 0.13, 'triangle', 0.2); hum(k, 200, 0.022); hum(k, 25, 0.12); band(k, k.bus.brown, 210, 0.9, 0.9); band(k, k.bus.white, 1250, 2.2, 0.035, 0.6); } },
  { at: [0.6, F + 2, SET.z], ref: 2.8, wet: 0.4, level: on(0.3), loop: (k) => { band(k, k.bus.white, 2700, 3.5, 0.12, 0.7); band(k, k.bus.brown, 420, 1.2, 0.7); hum(k, 392, 0.012, 'sine', 0.5); } },
  { at: [WELLHEAD.x, F + 1.4, WELLHEAD.z], ref: 2.2, wet: 0.35, level: on(0.42), loop: (k) => { band(k, k.bus.brown, 330, 0.7, 1.3); band(k, k.bus.white, 1700, 0.8, 0.16, 0.8); } },
  { at: [20.6, F + FAN.y, FAN.z], ref: 4, wet: 0.5, level: on(0.24), loop: (k) => { band(k, k.bus.brown, 130, 0.8, 1.3, 0.8); band(k, k.bus.white, 480, 0.7, 0.05); } },
  { at: [BOSCH.x, F + 1.8, BOSCH.z], ref: 1.8, wet: 0.3, level: on(0.22), loop: (k) => { band(k, k.bus.brown, 95, 1.1, 1.6); band(k, k.bus.brown, 700, 1.8, 0.4, 0.5); } },
  ...[-3.2, 3.2].map((z, i): Voice => ({ at: [ALGAE.x + 0.5, F + 2.4, MID + z], ref: 2.6, wet: 0.5, count: () => Math.floor(now.time * 1.7 + i * 0.5) * now.near, shot: (k) => { for (let j = 0; j < 3; j++) blub(k, 260 + 420 * Math.random(), 0.05 + 0.05 * Math.random(), Math.random() * 0.55); } })),
  { at: [0, F + 2.4, CELL.z], ref: 1.6, wet: 0.25, level: on(0.2), loop: (k) => { band(k, k.bus.white, 5200, 1.6, 0.24); band(k, k.bus.white, 3300, 4, 0.1, 0.6); hum(k, 300, 0.012, 'triangle'); } },
  { at: [10.5, F + 2, SCRUB.z], ref: 3, wet: 0.6, count: () => now.changes, shot: (k) => { const { ctx, white } = k.bus, t = ctx.currentTime, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = white; b.type = 'highpass'; b.frequency.setValueAtTime(2600, t); b.frequency.exponentialRampToValueAtTime(700, t + 2.2); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.12); g.gain.exponentialRampToValueAtTime(1e-3, t + 2.4); s.connect(b).connect(g).connect(k.out); s.start(t, Math.random(), 2.5); k.strike(0.18, 210, 0.3, 0.05); } },
  { at: [BOARD.x, F + BOARD.y, BOARD.z], ref: 2.2, wet: 0.3, count: () => now.flips, shot: (k) => { const n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) k.strike(0.045, 1500 + 700 * Math.random(), 0.035, i * 0.03); } },
];
