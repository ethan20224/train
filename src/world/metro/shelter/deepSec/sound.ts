import type { Voice, VoiceKit } from '../../../../audio/shelterAudio';
import { CHAMBERS, CHAMBER_DOORS, CHAMBER_DOOR_IDS, CHAMBER_IDS, scannerEyeAt, type ChamberDoorId } from './config';
import { deepSec as D } from './state';

/** Spatialized sounds for the Deep Way verification chambers and disguised bypass corridors (matching greatLock/sound.ts). */
type At = readonly [number, number, number];
const doorAt = (id: ChamberDoorId): At => {
  const d = CHAMBER_DOORS[id], ch = CHAMBERS[d.chamber], m = (d.p0 + d.p1) / 2;
  return d.axis === 'x' ? [m, ch.y + 1.4, d.at] : [d.at, ch.y + 1.4, m];
};
const band = (k: VoiceKit, buffer: AudioBuffer, f: number, q: number, v: number, rate = 1): BiquadFilterNode => {
  const { ctx } = k.bus, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buffer; s.loop = true; s.playbackRate.value = rate;
  b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v;
  s.connect(b).connect(g).connect(k.out); s.start();
  return b;
};
const hum = (k: VoiceKit, f: number, v: number, type: OscillatorType = 'sine'): void => {
  const { ctx } = k.bus, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = f; g.gain.value = v;
  o.connect(g).connect(k.out); o.start();
};
const note = (k: VoiceKit, f: number, v: number, delay: number, decay = 1.3): void => {
  const { ctx } = k.bus, t = ctx.currentTime + delay;
  for (const [m, a, d] of [[1, 1, 1], [2.76, 0.22, 0.45], [5.4, 0.07, 0.2]] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = f * m;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * a, t + 0.006);
    g.gain.exponentialRampToValueAtTime(1e-4, t + decay * d);
    o.connect(g).connect(k.out); o.start(t); o.stop(t + decay * d + 0.05);
  }
};
const hiss = (k: VoiceKit): void => {
  const { ctx, white } = k.bus, t = ctx.currentTime, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = white; b.type = 'highpass'; b.frequency.setValueAtTime(3400, t); b.frequency.exponentialRampToValueAtTime(900, t + 0.9);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 0.05); g.gain.exponentialRampToValueAtTime(1e-3, t + 1.05);
  s.connect(b).connect(g).connect(k.out); s.start(t, Math.random(), 1.15);
};
const moving = (id: ChamberDoorId): number => {
  const p = D.doors[id].phase;
  return p === 'opening' || p === 'closing' ? 1 : 0;
};

export const DEEP_VOICES: readonly Voice[] = [
  ...CHAMBER_DOOR_IDS.map((id): Voice => {
    const heavy = CHAMBERS[CHAMBER_DOORS[id].chamber].kind === 'bypass';
    return {
      at: doorAt(id), ref: 2.4, wet: 0.7,
      level: () => (heavy ? 0.5 : 0.34) * moving(id),
      loop: (k) => {
        band(k, k.bus.brown, heavy ? 115 : 165, 0.9, heavy ? 2.0 : 1.5, heavy ? 0.72 : 1);
        band(k, k.bus.white, heavy ? 680 : 900, 3, 0.045);
        hum(k, heavy ? 54 : 72, 0.09, 'triangle');
      },
    };
  }),
  ...CHAMBER_DOOR_IDS.map((id): Voice => {
    let n = 0, was = D.doors[id].phase;
    return {
      at: doorAt(id), ref: 2.6,
      count: () => { const p = D.doors[id].phase; if (p === 'equalising' && was !== p) n++; was = p; return n; },
      shot: hiss,
    };
  }),
  ...CHAMBER_DOOR_IDS.map((id): Voice => {
    let n = 0, was = D.doors[id].phase;
    const heavy = CHAMBERS[CHAMBER_DOORS[id].chamber].kind === 'bypass';
    return {
      at: doorAt(id), ref: 3, wet: 0.9,
      count: () => { const p = D.doors[id].phase; if (p !== was && (p === 'shut' || p === 'open')) n++; was = p; return n; },
      shot: (k) => { k.strike(heavy ? 0.65 : 0.38, heavy ? 110 : 185, heavy ? 0.65 : 0.32); k.strike(0.2, heavy ? 480 : 740, 0.22, 0.05); },
    };
  }),
  ...CHAMBER_IDS.flatMap((id): Voice[] => {
    const ch = CHAMBERS[id], eye = scannerEyeAt(ch), pos: At = [eye.x, eye.y, eye.z];
    let clicks = 0, wasAsked = false, chimes = 0, wasDone = false;
    return [
      {
        at: pos, ref: 2.2,
        level: () => (D.chambers[id].scanOn ? 0.38 : 0.06),
        loop: (k) => { hum(k, 98, 0.11); hum(k, 147, 0.065, 'triangle'); band(k, k.bus.white, 3100, 8, 0.025); },
      },
      {
        at: pos, ref: 2.2,
        count: () => { const asked = D.chambers[id].scanAsked; if (asked && !wasAsked) clicks++; wasAsked = asked; return clicks; },
        shot: (k) => { k.strike(0.18, 1650, 0.05); },
      },
      {
        at: pos, ref: 2.4,
        count: () => { const st = D.chambers[id]; return st.scanOn && st.scan01 > 0.25 ? Math.floor(st.scan01 * 5) : 0; },
        shot: (k) => { k.strike(0.1, 98, 0.1); note(k, 880, 0.025, 0, 0.07); },
      },
      {
        at: pos, ref: 3.2, wet: 0.8,
        count: () => { const done = D.chambers[id].scanDone; if (done && !wasDone) chimes++; wasDone = done; return chimes; },
        shot: (k) => { note(k, 392, 0.13, 0, 1.6); note(k, 494, 0.12, 0.14, 1.6); note(k, 659, 0.13, 0.28, 2.2); },
      },
    ];
  }),
];
