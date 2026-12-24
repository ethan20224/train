import { OCULUS, SHELTER, SKY } from '../layoutMetro';
import type { MetroAudioBus } from './metroAudio';

/**
 * Shelter drill sounds (spec 7.10), all synthesised: one long deep horn, then machinery only. Doors grinding on their tracks, bolts going
 * home, the lever, the board's flaps, fans running up. No voices, no alarm.
 */
export interface ShelterSound {
  /** Horn envelope 0..1. */
  readonly horn01: number;
  /** Blast doors / stone panels moving right now (0..1). */
  readonly blastMove: number;
  readonly panelMove: number;
  /** How far the air plant has run up (0..1). */
  readonly fans01: number;
  /** Running totals: a rise means one more of these just happened. */
  readonly bolts: number;
  readonly flaps: number;
  readonly pulls: number;
  /** A set playing somewhere (the Restored refuge's wall radio): where, how loud (0..1), and its looping programme, rendered when first heard. */
  readonly radio?: { readonly at: readonly [number, number, number]; readonly level: number; readonly tune: () => Promise<AudioBuffer> };
  /** The seal (world/metro/shelter/seal): cap, hatches and tunnel door running; the sky iris running; closures home; wheels turned; small doors' bolts; lamps striking. */
  readonly sealMove: number;
  readonly irisMove: number;
  readonly locks: number;
  readonly wheels: number;
  readonly clunks: number;
  readonly strikes: number;
  /** The evacuation train's diesel, idling under its middle car: how loud (0..1). */
  readonly engine?: { readonly at: readonly [number, number, number]; readonly level: number };
  /** Things heard at a place of their own (the Restored citadel's doors, washes and machines). */
  readonly voices?: readonly Voice[];
}
/** What a voice is made with: the bus, where to connect to, and a struck piece of steel. */
export interface VoiceKit { readonly bus: MetroAudioBus; readonly out: AudioNode; strike(level: number, f: number, decay: number, delay?: number): void }
/** A sound at a place: a loop that swells and fades with `level`, or something that happens once each time `count` goes up. Made when first heard. */
export interface Voice {
  readonly at: readonly [number, number, number]; /** distance (m) at which it is as loud as it is made */ readonly ref: number; /** share of it the room gives back */ readonly wet?: number;
  readonly level?: () => number; readonly loop?: (k: VoiceKit) => void;
  readonly count?: () => number; readonly shot?: (k: VoiceKit) => void;
}
const G = SHELTER.gallery, Q = SHELTER.quarters;

export class ShelterAudio {
  private readonly horn: GainNode;
  private readonly hornLp: BiquadFilterNode;
  private readonly grind: GainNode;
  private readonly scrape: GainNode;
  private readonly panel: GainNode;
  private readonly fan: GainNode;
  private readonly fanHum: OscillatorNode;
  private readonly board: PannerNode;
  private readonly leverAt: PannerNode;
  private readonly bolt: GainNode;
  private readonly iris: GainNode;
  private readonly irisWhine: GainNode;
  private readonly seal: GainNode;
  private readonly hand: GainNode;
  private seen = { bolts: 0, flaps: 0, pulls: 0, locks: 0, wheels: 0, clunks: 0, strikes: 0 };
  private primed = false;
  private radio: GainNode | null = null;
  private engine: GainNode | null = null;
  private readonly placed = new Map<Voice, { gain: GainNode; kit: VoiceKit; seen: number }>();

  constructor(private readonly bus: MetroAudioBus) {
    const { ctx } = bus, t = ctx.currentTime;
    const gain = (v = 0): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filter = (type: BiquadFilterType, f: number, q: number): BiquadFilterNode => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const loop = (buffer: AudioBuffer, rate = 1): AudioBufferSourceNode => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; s.start(t); return s; };
    const out = (g: GainNode, wet: number): void => { g.connect(bus.dry); const s = gain(wet); g.connect(s); s.connect(bus.send); };

    // horn: a low brass chord of one note (fundamental, octave, twelfth), slightly beating, breathing through a slow filter
    this.horn = gain(); out(this.horn, 1.25);
    this.hornLp = filter('lowpass', 180, 0.8); this.hornLp.connect(this.horn);
    for (const [f, type, v] of [[55, 'sawtooth', 0.3], [55.35, 'sawtooth', 0.26], [110.2, 'sawtooth', 0.12], [164.6, 'triangle', 0.09], [27.5, 'sine', 0.32]] as const) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const g = gain(v); o.connect(g).connect(this.hornLp); o.start(t);
    }
    const breath = gain(0.05); loop(bus.brown, 0.8).connect(filter('bandpass', 140, 0.7)).connect(breath).connect(this.hornLp);

    // blast doors: mass on rollers, with a dry stone-on-steel scrape on top
    this.grind = gain(); out(this.grind, 0.9);
    loop(bus.brown, 0.55).connect(filter('lowpass', 130, 0.9)).connect(this.grind);
    const motor = ctx.createOscillator(); motor.type = 'triangle'; motor.frequency.value = 41; const mg = gain(0.12); motor.connect(mg).connect(this.grind); motor.start(t);
    this.scrape = gain(); out(this.scrape, 0.7);
    const sc = filter('bandpass', 620, 2.2); loop(bus.white, 0.37).connect(sc).connect(this.scrape);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.83; const lg = gain(210); lfo.connect(lg).connect(sc.frequency); lfo.start(t);

    // stone panels, at the quarters; fans, heard from the same doorway
    const pan = (x: number, y: number, z: number, ref: number): PannerNode => { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.3; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; const g = gain(1); p.connect(g); out(g, 0.4); return p; };
    const door = pan(Q.doorX, Q.y + 1.4, 54, 4);
    this.panel = gain(); this.panel.connect(door);
    loop(bus.brown, 0.9).connect(filter('bandpass', 210, 0.8)).connect(this.panel);
    this.fan = gain(); this.fan.connect(pan(Q.plant.xMin + 1.4, Q.y + 1.4, Q.plant.zMin + 2.3, 5));
    loop(bus.white, 0.5).connect(filter('bandpass', 330, 0.6)).connect(this.fan);
    this.fanHum = ctx.createOscillator(); this.fanHum.type = 'triangle'; this.fanHum.frequency.value = 30; const fg = gain(0.16); this.fanHum.connect(fg).connect(this.fan); this.fanHum.start(t);
    this.board = pan(G.boardX, G.y + 1.4, (G.zMin + G.zMax) / 2, 3.2);
    this.leverAt = pan(G.lever.x, G.y + 0.8, G.lever.z, 2.4);
    this.bolt = gain(1); out(this.bolt, 1.4);

    // the sky iris: twelve petals on their pins, a groan that comes and goes under a slow ratchet, heard from the hole itself
    this.iris = gain(); this.iris.connect(pan(OCULUS.cx, SKY.y, OCULUS.cz, 26));
    const groan = filter('bandpass', 92, 4.5); loop(bus.brown, 0.42).connect(groan).connect(this.iris);
    const drift = ctx.createOscillator(), dg = gain(34); drift.frequency.value = 0.19; drift.connect(dg).connect(groan.frequency); drift.start(t);
    for (const [f, v] of [[36.7, 0.22], [55.4, 0.09], [73.9, 0.05]] as const) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = gain(v), lp = filter('lowpass', 210, 0.7); o.connect(lp).connect(g).connect(this.iris); o.start(t); }
    const pawl = gain(0), pl = ctx.createOscillator(), pg = gain(0.5); pl.type = 'sawtooth'; pl.frequency.value = 2.3; pl.connect(pg).connect(pawl.gain); pl.start(t); // teeth going by
    loop(bus.white, 0.6).connect(filter('bandpass', 1150, 5)).connect(pawl).connect(this.iris);
    this.irisWhine = gain(); this.irisWhine.connect(this.iris); loop(bus.white, 0.21).connect(filter('bandpass', 2350, 18)).connect(this.irisWhine);
    // cap, hatches, tunnel door: the same rollers as the blast doors, one size up
    this.seal = gain(); out(this.seal, 1.0); loop(bus.brown, 0.38).connect(filter('lowpass', 95, 1.1)).connect(this.seal);
    this.hand = gain(1); out(this.hand, 0.5);
  }

  /** A struck piece of steel: short noise burst through two resonances. */
  private strike(dest: AudioNode, level: number, f: number, decay: number, delay = 0): void {
    const { ctx } = this.bus, t = ctx.currentTime + delay, s = ctx.createBufferSource();
    s.buffer = this.bus.white;
    for (const [k, q, v] of [[1, 7, 1], [2.72, 11, 0.45], [0.31, 1.2, 0.8]] as const) {
      const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f * k; b.Q.value = q;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * v, t + 0.002); g.gain.exponentialRampToValueAtTime(1e-4, t + decay * (k < 1 ? 0.6 : 1));
      s.connect(b).connect(g).connect(dest);
    }
    s.start(t, Math.random() * 2, decay + 0.1);
  }

  private openRadio(r: NonNullable<ShelterSound['radio']>): GainNode {
    const { ctx, dry, send } = this.bus, g = ctx.createGain(), p = ctx.createPanner(), wet = ctx.createGain(); g.gain.value = 0; wet.gain.value = 0.12;
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.6; p.rolloffFactor = 1.5; p.positionX.value = r.at[0]; p.positionY.value = r.at[1]; p.positionZ.value = r.at[2];
    g.connect(p); p.connect(dry); p.connect(wet).connect(send);
    r.tune().then((buffer) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(g); s.start(); }, (e: unknown) => console.warn('shelter radio: no tune', e));
    return g;
  }

  /** Low, even and a little uneven: three detuned notes and what the floor gives back, chopped at the engine's own beat. */
  private startEngine(at: readonly [number, number, number]): GainNode {
    const { ctx, dry, send, brown } = this.bus, g = ctx.createGain(), p = ctx.createPanner(), wet = ctx.createGain(), lp = ctx.createBiquadFilter(), beat = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain(); g.gain.value = 0; wet.gain.value = 0.35; lp.type = 'lowpass'; lp.frequency.value = 190; beat.gain.value = 0.8; lfo.frequency.value = 11.5; depth.gain.value = 0.2;
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 5; p.rolloffFactor = 1.1; p.positionX.value = at[0]; p.positionY.value = at[1]; p.positionZ.value = at[2];
    for (const [f, type, v] of [[34.5, 'sawtooth', 0.34], [34.9, 'sawtooth', 0.26], [69.4, 'triangle', 0.3], [103.1, 'sine', 0.1]] as const) { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.value = f; a.gain.value = v; o.connect(a).connect(lp); o.start(); }
    const n = ctx.createBufferSource(), ng = ctx.createGain(); n.buffer = brown; n.loop = true; n.playbackRate.value = 0.7; ng.gain.value = 0.5; n.connect(ng).connect(lp); n.start(); lfo.connect(depth).connect(beat.gain); lfo.start();
    lp.connect(beat).connect(g); g.connect(p); p.connect(dry); p.connect(wet).connect(send); return g;
  }

  /** A voice's panner, gain and tools, made the first time it is needed. */
  private place(v: Voice, seen: number): { gain: GainNode; kit: VoiceKit; seen: number } {
    const { ctx, dry, send } = this.bus, gain = ctx.createGain(), p = ctx.createPanner(), wet = ctx.createGain(); gain.gain.value = v.loop ? 0 : 1; wet.gain.value = v.wet ?? 0.5;
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = v.ref; p.rolloffFactor = 1.4; p.positionX.value = v.at[0]; p.positionY.value = v.at[1]; p.positionZ.value = v.at[2]; gain.connect(p); p.connect(dry); p.connect(wet).connect(send);
    const e = { gain, kit: { bus: this.bus, out: gain, strike: (level: number, f: number, decay: number, delay = 0) => this.strike(gain, level, f, decay, delay) }, seen }; v.loop?.(e.kit); this.placed.set(v, e); return e;
  }

  update(s: ShelterSound, depth01: number): void {
    const now = this.bus.ctx.currentTime, set = (p: AudioParam, v: number, tau: number): void => { p.setTargetAtTime(v, now, tau); };
    const deep = Math.min(1, depth01 * 2.2);
    set(this.horn.gain, 0.62 * s.horn01 * deep, 0.12);
    set(this.hornLp.frequency, 150 + 330 * s.horn01, 0.7);
    set(this.grind.gain, 0.6 * s.blastMove * deep, 0.25);
    set(this.scrape.gain, 0.035 * s.blastMove * deep, 0.4);
    set(this.panel.gain, 0.8 * s.panelMove, 0.12);
    set(this.fan.gain, 0.34 * s.fans01 * s.fans01, 0.6);
    set(this.fanHum.frequency, 28 + 64 * s.fans01, 0.8);
    if (s.radio && (this.radio || s.radio.level > 0)) set((this.radio ??= this.openRadio(s.radio)).gain, 0.55 * s.radio.level, 0.4);
    if (s.engine && (this.engine || s.engine.level > 0)) set((this.engine ??= this.startEngine(s.engine.at)).gain, 0.5 * s.engine.level, 1.2);
    for (const v of s.voices ?? []) {
      if (v.level) { const l = v.level(); if (l > 0 || this.placed.has(v)) set((this.placed.get(v) ?? this.place(v, 0)).gain.gain, l, 0.12); }
      if (v.count) { const n = v.count(), e = this.placed.get(v); if (!e) { if (n > 0) { const q = this.place(v, n); if (this.primed) v.shot?.(q.kit); } } else if (n > e.seen) { v.shot?.(e.kit); e.seen = n; } else e.seen = n; }
    }
    set(this.iris.gain, 1.5 * s.irisMove * deep, 0.35);
    set(this.irisWhine.gain, 0.12 * s.irisMove, 1.2);
    set(this.seal.gain, 0.75 * s.sealMove * Math.max(0.35, deep), 0.25);
    const now2 = { bolts: s.bolts, flaps: s.flaps, pulls: s.pulls, locks: s.locks, wheels: s.wheels, clunks: s.clunks, strikes: s.strikes };
    if (!this.primed) { this.seen = now2; this.primed = true; return; }
    for (let i = this.seen.bolts; i < Math.min(s.bolts, this.seen.bolts + 3); i++) { this.strike(this.bolt, 0.5 * deep, 96, 1.1); this.strike(this.bolt, 0.16 * deep, 410, 0.5, 0.07); }
    for (let i = this.seen.flaps; i < s.flaps; i++) { this.strike(this.board, 0.5, 1900, 0.05); this.strike(this.board, 0.28, 760, 0.09, 0.018); }
    for (let i = this.seen.pulls; i < s.pulls; i++) { this.strike(this.leverAt, 0.35, 1300, 0.08); this.strike(this.leverAt, 1.0, 240, 0.4, 0.62); this.strike(this.leverAt, 0.4, 880, 0.2, 0.63); }
    // a closure home: tons of plate meeting, the shaft answering
    for (let i = this.seen.locks; i < Math.min(s.locks, this.seen.locks + 2); i++) { const v = Math.max(0.35, deep); this.strike(this.bolt, 1.1 * v, 46, 2.6); this.strike(this.bolt, 0.4 * v, 132, 1.7, 0.03); this.strike(this.bolt, 0.12 * v, 690, 0.8, 0.09); this.strike(this.bolt, 0.3 * v, 58, 1.8, 0.62); }
    for (let i = this.seen.wheels; i < s.wheels; i++) for (let k = 0; k < 7; k++) this.strike(this.hand, 0.1 + 0.05 * (k % 2), 1500 - 60 * k, 0.05, 0.06 + k * 0.145); // spokes and thread
    for (let i = this.seen.clunks; i < s.clunks; i++) { this.strike(this.hand, 0.9, 190, 0.34); this.strike(this.hand, 0.5, 610, 0.16, 0.035); this.strike(this.hand, 0.35, 88, 0.5, 0.05); }
    for (let i = this.seen.strikes; i < Math.min(s.strikes, this.seen.strikes + 2); i++) { this.strike(this.bolt, 0.13 * deep, 2100, 0.05); this.strike(this.bolt, 0.16 * deep, 118, 0.3, 0.01); }
    this.seen = now2;
  }
}
