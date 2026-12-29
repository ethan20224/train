import * as THREE from 'three';
import type { AudioEngine, FrameInfo, TrainVoice } from '../core/types';
import { BOARD, CONCIERGE, CROSS_PLATFORM, KIOSK, LOUNGE_ROOM } from '../layout';
import { GLASS_FLOOR, VESPER } from '../layoutMetro';
import { hallVersion } from '../core/hallVersion';
import { lookFactor } from '../core/zones';
import type { TrainState } from '../metro/timetable';
import { MetroAudio } from './metroAudio';
import { sample } from './samples';
import { ShelterAudio, type ShelterSound } from './shelterAudio';
import { PLATFORM_PAVILION_ZONES } from '../world/shed/grandPlatforms/dressingData';

/**
 * Fully procedural Web Audio for Grand Meridian Terminal. No sound files, nothing plays before start().
 *
 * Graph (all in one AudioContext):
 *   sources -> dryBus ----------------------------> master -> compressor -> destination
 *   sources -> reverbSend -> ConvolverNode(IR) -> reverbReturn -> master
 *   - Hall reverb: generated stereo-decorrelated IR, ~5.5 s exponential decay with a darkening tail and sparse early reflections.
 *   - Room tone: brown noise (low-passed, slowly breathing) + two barely audible drone sines + a whisper of air.
 *   - Footsteps: click transient + low body thump + heel knock; marble (bright) vs platform stone (dull).
 *   - Kiosk clock: PannerNode at the kiosk; tick on every integer second of FrameInfo.time, softer tock at +0.5 s.
 *   - Train voices: HRTF panner at the train root + distance low-pass (haze muffles far trains); rumble, rail-joint
 *     clacks (18 m joints), pneumatic brake hiss + squeal, departure release + hum.
 *
 * `createAudioEngine(camera, options?)`: the optional second argument exists so the graph can be rendered offline
 * (OfflineAudioContext) for verification; the game calls it with the camera only.
 */

type Ctx = BaseAudioContext;

export interface AudioEngineOptions {
  /** Supply a context (e.g. an OfflineAudioContext) instead of creating a real AudioContext in start(). */
  context?: BaseAudioContext;
}

const JOINT_SPACING = 18; // m between rail joints
const BOGIE_SPACING = 2.6; // m between the two axles of a bogie (the "clack-clack")
const CLOCK_POS = new THREE.Vector3(KIOSK.center[0], KIOSK.clockY, KIOSK.center[1]);

/** Deterministic PRNG so noise buffers (and tests) are reproducible. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// ---------------------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------------------

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Percussive envelope: instant attack, exponential decay. */
function pluck(g: GainNode, t: number, peak: number, decay: number, attack = 0.001): void {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.00001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.00001, t + attack + decay);
}

// ---------------------------------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------------------------------

interface Bus {
  ctx: Ctx;
  dry: GainNode;
  hallDry: GainNode;
  send: GainNode;
  hallSend: GainNode;
  white: AudioBuffer;
  brown: AudioBuffer;
}

class Voice implements TrainVoice {
  private readonly engine: Engine;
  private readonly obj: THREE.Object3D;
  private bus: Bus | null = null;
  private disposed = false;

  private speed = 0;
  private smoothSpeed = 0;
  private braking = false;
  private departed = false;
  private jointPhase = 0;
  private prevPos = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private havePrev = false;
  private wantBrakeHiss = false;
  private wantDepartPuff = false;

  // nodes
  private out: GainNode | null = null;
  private lp: BiquadFilterNode | null = null;
  private panner: PannerNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleLp: BiquadFilterNode | null = null;
  private whooshGain: GainNode | null = null;
  private bodyOsc: OscillatorNode | null = null;
  private bodyGain: GainNode | null = null;
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private squealOsc: OscillatorNode | null = null;
  private squealGain: GainNode | null = null;
  private squealBp: BiquadFilterNode | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private nodes: AudioNode[] = [];
  private wasMoving = false;
  private releaseDone = false;

  constructor(engine: Engine, obj: THREE.Object3D) {
    this.engine = engine;
    this.obj = obj;
  }

  setSpeed(mps: number): void {
    this.speed = Math.max(0, mps);
  }
  brake(): void {
    this.braking = true;
    this.departed = false;
    this.releaseDone = false;
    this.wantBrakeHiss = true;
  }
  depart(): void {
    this.departed = true;
    this.braking = false;
    this.wantDepartPuff = true;
  }

  /** Build the node graph once the context exists. */
  attach(bus: Bus): void {
    if (this.bus || this.disposed) return;
    this.bus = bus;
    const { ctx } = bus;
    const track = <T extends AudioNode>(n: T): T => (this.nodes.push(n), n);
    const noiseSrc = (buf: AudioBuffer): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      this.sources.push(s);
      return s;
    };

    this.out = track(ctx.createGain());
    this.out.gain.value = 0;
    this.lp = track(ctx.createBiquadFilter());
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 12000;
    this.lp.Q.value = 0.3;
    this.panner = track(ctx.createPanner());
    this.panner.panningModel = 'HRTF';
    this.panner.distanceModel = 'inverse';
    this.panner.refDistance = 8;
    this.panner.rolloffFactor = 1.1;
    this.panner.maxDistance = 1500;
    this.panner.coneInnerAngle = 360;

    // Rumble: low-passed brown noise.
    const rumble = noiseSrc(bus.brown);
    this.rumbleLp = track(ctx.createBiquadFilter());
    this.rumbleLp.type = 'lowpass';
    this.rumbleLp.frequency.value = 160;
    this.rumbleLp.Q.value = 0.7;
    this.rumbleGain = track(ctx.createGain());
    this.rumbleGain.gain.value = 0;
    rumble.connect(this.rumbleLp).connect(this.rumbleGain).connect(this.lp);

    // Airy mid whoosh of the passing train (band-passed brown/white blend).
    const whoosh = noiseSrc(bus.white);
    const whooshBp = track(ctx.createBiquadFilter());
    whooshBp.type = 'bandpass';
    whooshBp.frequency.value = 650;
    whooshBp.Q.value = 0.6;
    this.whooshGain = track(ctx.createGain());
    this.whooshGain.gain.value = 0;
    whoosh.connect(whooshBp).connect(this.whooshGain).connect(this.lp);

    // Low sine body (motors / diesel-electric hum).
    this.bodyOsc = ctx.createOscillator();
    this.bodyOsc.type = 'sine';
    this.bodyOsc.frequency.value = 42;
    this.sources.push(this.bodyOsc);
    this.bodyGain = track(ctx.createGain());
    this.bodyGain.gain.value = 0;
    this.bodyOsc.connect(this.bodyGain).connect(this.lp);

    // Departure hum (electrical, rising).
    this.humOsc = ctx.createOscillator();
    this.humOsc.type = 'triangle';
    this.humOsc.frequency.value = 96;
    this.sources.push(this.humOsc);
    this.humGain = track(ctx.createGain());
    this.humGain.gain.value = 0;
    this.humOsc.connect(this.humGain).connect(this.lp);

    // Brake squeal: thin band-passed saw, driven by speed during the last seconds of braking.
    this.squealOsc = ctx.createOscillator();
    this.squealOsc.type = 'sawtooth';
    this.squealOsc.frequency.value = 2400;
    this.sources.push(this.squealOsc);
    this.squealBp = track(ctx.createBiquadFilter());
    this.squealBp.type = 'bandpass';
    this.squealBp.frequency.value = 2600;
    this.squealBp.Q.value = 9;
    this.squealGain = track(ctx.createGain());
    this.squealGain.gain.value = 0;
    this.squealOsc.connect(this.squealBp).connect(this.squealGain).connect(this.lp);

    this.lp.connect(this.panner);
    this.panner.connect(this.out);
    this.out.connect(bus.hallDry);
    const send = track(ctx.createGain());
    send.gain.value = 0.35;
    this.out.connect(send);
    send.connect(bus.hallSend);

    const t0 = ctx.currentTime;
    const r = rng((Math.random() * 1e9) | 0);
    rumble.start(t0, r() * bus.brown.duration);
    whoosh.start(t0, r() * bus.white.duration);
    this.bodyOsc.start(t0);
    this.humOsc.start(t0);
    this.squealOsc.start(t0);
    this.out.gain.setTargetAtTime(1, t0, 0.5);
  }

  update(dt: number, listener: THREE.Vector3, spawnOneShots = true): void {
    const bus = this.bus;
    if (!bus || this.disposed || !this.panner || !this.lp) return;
    const { ctx } = bus;
    const now = ctx.currentTime;

    const p = this.obj.getWorldPosition(this.tmpPos);
    const dist = p.distanceTo(listener);
    const pn = this.panner;
    if (pn.positionX) {
      pn.positionX.value = p.x;
      pn.positionY.value = p.y + 2;
      pn.positionZ.value = p.z;
    } else {
      (pn as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(p.x, p.y + 2, p.z);
    }
    // Haze muffles distant trains.
    const cutoff = Math.max(420, 16000 * Math.exp(-dist / 190));
    this.lp.frequency.setTargetAtTime(cutoff, now, 0.12);

    // Speed: prefer the explicit setSpeed, fall back to measured movement if the owner never calls it.
    if (this.havePrev && this.speed === 0 && dt > 0) {
      const measured = p.distanceTo(this.prevPos) / dt;
      if (measured < 80) this.speed = measured;
    }
    this.prevPos.copy(p);
    this.havePrev = true;

    const k = 1 - Math.exp(-dt * 2.5);
    this.smoothSpeed += (this.speed - this.smoothSpeed) * k;
    const v = this.smoothSpeed;
    const vn = clamp01(v / 24);

    // Rumble body scales with speed; even at standstill a very faint idle remains (the train is alive).
    const idle = 0.0025;
    const rumbleLevel = idle + 0.55 * vn ** 1.25;
    this.rumbleGain?.gain.setTargetAtTime(rumbleLevel, now, 0.15);
    this.rumbleLp?.frequency.setTargetAtTime(110 + 260 * vn, now, 0.2);
    this.whooshGain?.gain.setTargetAtTime(0.16 * vn ** 1.8, now, 0.2);
    this.bodyOsc?.frequency.setTargetAtTime(38 + 34 * vn, now, 0.3);
    this.bodyGain?.gain.setTargetAtTime(0.02 + 0.18 * vn, now, 0.3);
    this.humOsc?.frequency.setTargetAtTime(90 + 140 * vn, now, 0.4);
    const humTarget = this.departed ? 0.035 * smooth(0.5, 12, v) * (1 - smooth(14, 24, v)) : 0;
    this.humGain?.gain.setTargetAtTime(humTarget, now, 0.4);

    // Squeal: only while braking, only during the final slow crawl.
    if (this.squealOsc && this.squealGain && this.squealBp) {
      const crawl = this.braking ? smooth(0.15, 0.9, v) * (1 - smooth(3.2, 5.5, v)) : 0;
      this.squealGain.gain.setTargetAtTime(0.05 * crawl, now, 0.08);
      const f = 1700 + 520 * v + 90 * Math.sin(now * 7);
      this.squealOsc.frequency.setTargetAtTime(f, now, 0.05);
      this.squealBp.frequency.setTargetAtTime(f * 1.5, now, 0.05);
    }

    // Wheel clacks at the rail joints (two bogie hits per joint).
    if (v > 1.5) {
      this.jointPhase += (v * dt) / JOINT_SPACING;
      while (this.jointPhase >= 1) {
        this.jointPhase -= 1;
        if (spawnOneShots) {
          const lead = this.jointPhase * (JOINT_SPACING / v); // how long ago the joint was crossed
          const when = Math.max(now, now - lead);
          this.clack(when, clamp01(v / 12));
          this.clack(when + BOGIE_SPACING / v, clamp01(v / 12) * 0.8);
        }
      }
    }

    // Stop: pneumatic release when the train comes to rest after braking.
    if (v > 1.2) this.wasMoving = true;
    if (this.braking && this.wasMoving && v < 0.25 && !this.releaseDone) {
      this.releaseDone = true;
      if (spawnOneShots) this.hiss(now, 1.4, 0.16, 3200);
    }

    if (this.wantBrakeHiss) {
      this.wantBrakeHiss = false;
      if (spawnOneShots) this.hiss(now + 0.05, 4.2, 0.22, 4800); // long pneumatic hiss
    }
    if (this.wantDepartPuff) {
      this.wantDepartPuff = false;
      if (spawnOneShots) this.hiss(now + 0.05, 1.6, 0.18, 2600); // air release puff
    }
  }

  /** One wheel-on-rail-joint clack: bright bandpassed noise tick + low thump. */
  private clack(when: number, level: number): void {
    const bus = this.bus;
    if (!bus || !this.lp) return;
    const { ctx } = bus;
    const r = Math.random();
    const src = ctx.createBufferSource();
    src.buffer = bus.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 850 + r * 500;
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    pluck(g, when, 0.5 * level, 0.07);
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(150, when);
    thump.frequency.exponentialRampToValueAtTime(70, when + 0.08);
    const tg = ctx.createGain();
    pluck(tg, when, 0.45 * level, 0.11);
    src.connect(bp).connect(g).connect(this.lp);
    thump.connect(tg).connect(this.lp);
    src.start(when, r * 1.5, 0.12);
    thump.start(when);
    thump.stop(when + 0.2);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
      thump.disconnect();
      tg.disconnect();
    };
  }

  /** Pneumatic hiss: band-passed noise with a swell and a long fade. */
  private hiss(when: number, seconds: number, peak: number, centre: number): void {
    const bus = this.bus;
    if (!bus || !this.lp) return;
    const { ctx } = bus;
    const src = ctx.createBufferSource();
    src.buffer = bus.white;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(centre * 1.15, when);
    bp.frequency.exponentialRampToValueAtTime(centre * 0.7, when + seconds);
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.00001, when);
    g.gain.linearRampToValueAtTime(peak, when + Math.min(0.35, seconds * 0.12));
    g.gain.setTargetAtTime(0.00001, when + seconds * 0.25, seconds * 0.28);
    src.connect(hp).connect(bp).connect(g).connect(this.lp);
    src.start(when, Math.random() * 0.5, seconds + 0.2);
    src.stop(when + seconds + 0.3);
    src.onended = () => {
      src.disconnect();
      hp.disconnect();
      bp.disconnect();
      g.disconnect();
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.engine.removeVoice(this);
    const bus = this.bus;
    if (!bus || !this.out) return;
    const now = bus.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(0, now, 0.15);
    const nodes = this.nodes;
    const sources = this.sources;
    const stopAt = now + 1.2;
    for (const s of sources) {
      try {
        s.stop(stopAt);
      } catch {
        /* already stopped */
      }
    }
    // Disconnect after the fade (OfflineAudioContext has no wall clock use; harmless there).
    setTimeout(() => {
      for (const s of sources) s.disconnect();
      for (const n of nodes) n.disconnect();
    }, 1600);
    this.sources = [];
    this.nodes = [];
    this.bus = null;
  }
}

class Engine implements AudioEngine {
  private ctx: Ctx | null = null;
  private readonly options: AudioEngineOptions;

  private master: GainNode | null = null;
  private bus: Bus | null = null;
  private hallAmbientGain: GainNode | null = null;
  private hallDryGain: GainNode | null = null;
  private hallSendGain: GainNode | null = null;
  private hallReverbReturn: GainNode | null = null;
  private deepReverbReturn: GainNode | null = null;
  private belvedereWindGain: GainNode | null = null;
  private metroAudio: MetroAudio | null = null;
  private shelterAudio: ShelterAudio | null = null;
  private shelterProvider: (() => ShelterSound) | null = null;
  private trainsProvider: (() => readonly TrainState[]) | null = null;
  private started = false;
  private muted = false;
  private volume = 1;

  private readonly voices = new Set<Voice>();
  private readonly listenerPos = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private clockOut: GainNode | null = null;
  private lastSecondHalf = -1;
  private lastHallKeep = 1;
  private footSide = 1;

  constructor(options: AudioEngineOptions = {}) {
    this.options = options;
    try {
      const savedMuted = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('gm-muted') : null;
      const savedVol = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('gm-volume') : null;
      if (savedMuted === '1') this.muted = true;
      if (savedVol !== null) {
        const parsed = Number(savedVol);
        if (Number.isFinite(parsed)) this.volume = clamp01(parsed);
      }
    } catch {
      /* sessionStorage unavailable */
    }
  }

  private effectiveMasterGain(): number {
    return this.muted ? 0 : 0.9 * this.volume;
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.master || !this.started) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.effectiveMasterGain(), now, 0.04);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('gm-muted', muted ? '1' : '0');
    } catch {
      /* ignore */
    }
    this.applyMasterGain();
  }

  setVolume(volume: number): void {
    this.volume = clamp01(volume);
    if (this.volume > 0 && this.muted) this.muted = false;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('gm-volume', this.volume.toFixed(3));
        sessionStorage.setItem('gm-muted', this.muted ? '1' : '0');
      }
    } catch {
      /* ignore */
    }
    this.applyMasterGain();
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  async start(): Promise<void> {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = this.options.context ?? new AC({ latencyHint: 'interactive' });
      this.build(this.ctx);
    }
    if (typeof AudioContext !== 'undefined' && this.ctx instanceof AudioContext && this.ctx.state === 'suspended') await this.ctx.resume();
    if (!this.started) {
      this.started = true;
      const t = this.ctx.currentTime;
      const m = this.master;
      if (m) {
        m.gain.cancelScheduledValues(t);
        m.gain.setValueAtTime(0, t);
        const target = this.effectiveMasterGain();
        if (target > 0) m.gain.linearRampToValueAtTime(target, t + 2); // gentle 2 s fade-in
      }
    }
  }

  /** The AudioContext (null before start()); exposed for verification. */
  get context(): Ctx | null {
    return this.ctx;
  }

  private build(ctx: Ctx): void {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.35;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(comp);

    const dry = ctx.createGain();
    dry.connect(this.master);

    // Upstairs hall-specific dry/send sub-buses attenuate smoothly as the player descends into Meridian Deep.
    const hallDry = ctx.createGain();
    hallDry.gain.value = 1;
    hallDry.connect(dry);
    this.hallDryGain = hallDry;

    const send = ctx.createGain();
    const hallSend = ctx.createGain();
    hallSend.gain.value = 1;
    hallSend.connect(send);
    this.hallSendGain = hallSend;

    // Crossfaded zone reverbs: warm 5.5 s Grand Hall IR <-> crisp 2.2 s honed-limestone deep IR.
    const hallConv = ctx.createConvolver();
    hallConv.buffer = sample(ctx, 'hall');
    const hallRet = ctx.createGain();
    hallRet.gain.value = 0.85;
    send.connect(hallConv).connect(hallRet).connect(this.master);
    this.hallReverbReturn = hallRet;

    const deepConv = ctx.createConvolver();
    deepConv.buffer = sample(ctx, 'deep');
    const deepRet = ctx.createGain();
    deepRet.gain.value = 0;
    send.connect(deepConv).connect(deepRet).connect(this.master);
    this.deepReverbReturn = deepRet;

    this.bus = { ctx, dry, hallDry, send, hallSend, white: sample(ctx, 'white'), brown: sample(ctx, 'brown') };
    this.buildAmbient(this.bus);
    this.buildClock(this.bus);
    this.metroAudio = new MetroAudio(this.bus);
    if (this.trainsProvider) this.metroAudio.setTrainsProvider(this.trainsProvider);
    this.shelterAudio = new ShelterAudio(this.bus);
  }

  /** Room tone: the sound of a huge empty space. Very low level, slowly breathing. */
  private buildAmbient(bus: Bus): void {
    const { ctx } = bus;
    const t0 = ctx.currentTime;
    const rand = rng(77);

    // Group all surface hall room-tone layers so they crossfade cleanly out as depth increases.
    const ambRoot = ctx.createGain();
    ambRoot.gain.value = 1;
    ambRoot.connect(bus.dry);
    const gs = ctx.createGain();
    gs.gain.value = 0.7;
    ambRoot.connect(gs).connect(bus.send);
    this.hallAmbientGain = ambRoot;

    const air = ctx.createBufferSource();
    air.buffer = bus.brown;
    air.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.value = 0.085;
    air.connect(lp).connect(g);
    g.connect(ambRoot);
    air.start(t0, rand() * 5);

    // Slow breathing: LFO on the cutoff and level.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.045;
    const lfoCut = ctx.createGain();
    lfoCut.gain.value = 90;
    lfo.connect(lfoCut).connect(lp.frequency);
    const lfoLvl = ctx.createGain();
    lfoLvl.gain.value = 0.02;
    lfo.connect(lfoLvl).connect(g.gain);
    lfo.start(t0);

    // Faint high air (ventilation, distant doors) - almost nothing.
    const hiss = ctx.createBufferSource();
    hiss.buffer = bus.white;
    hiss.loop = true;
    const hbp = ctx.createBiquadFilter();
    hbp.type = 'bandpass';
    hbp.frequency.value = 3800;
    hbp.Q.value = 0.5;
    const hg = ctx.createGain();
    hg.gain.value = 0.0018;
    hiss.connect(hbp).connect(hg).connect(ambRoot);
    hiss.start(t0, rand() * 2);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.031;
    const l2g = ctx.createGain();
    l2g.gain.value = 0.0009;
    lfo2.connect(l2g).connect(hg.gain);
    lfo2.start(t0);

    // Barely-there drone: two detuned low sines (a fifth apart), breathing out of phase.
    for (const [f, lvl, rate] of [
      [54.7, 0.011, 0.037],
      [82.6, 0.006, 0.052],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = lvl;
      const l = ctx.createOscillator();
      l.frequency.value = rate;
      const lg = ctx.createGain();
      lg.gain.value = lvl * 0.6;
      l.connect(lg).connect(og.gain);
      o.connect(og);
      og.connect(ambRoot);
      o.start(t0);
      l.start(t0);
    }

    // Restored Grandeur only: gentle open-air breeze & distant rail ambience past the shed roof (z >= 360).
    if (hallVersion === 'grand') {
      const windRoot = ctx.createGain();
      windRoot.gain.value = 0;
      windRoot.connect(bus.dry);
      this.belvedereWindGain = windRoot;

      const gust = ctx.createBufferSource();
      gust.buffer = bus.brown;
      gust.loop = true;
      const gLp = ctx.createBiquadFilter();
      gLp.type = 'lowpass';
      gLp.frequency.value = 420;
      gLp.Q.value = 0.6;
      const gGain = ctx.createGain();
      gGain.gain.value = 0.055;
      gust.connect(gLp).connect(gGain).connect(windRoot);
      const gLfo = ctx.createOscillator();
      gLfo.frequency.value = 0.085;
      const gLfoCut = ctx.createGain();
      gLfoCut.gain.value = 180;
      gLfo.connect(gLfoCut).connect(gLp.frequency);
      const gLfoAmp = ctx.createGain();
      gLfoAmp.gain.value = 0.022;
      gLfo.connect(gLfoAmp).connect(gGain.gain);
      gust.start(t0, rand() * 4);
      gLfo.start(t0);

      const airLeaf = ctx.createBufferSource();
      airLeaf.buffer = bus.white;
      airLeaf.loop = true;
      const aBp = ctx.createBiquadFilter();
      aBp.type = 'bandpass';
      aBp.frequency.value = 2100;
      aBp.Q.value = 0.45;
      const aGain = ctx.createGain();
      aGain.gain.value = 0.0055;
      airLeaf.connect(aBp).connect(aGain).connect(windRoot);
      const aLfo = ctx.createOscillator();
      aLfo.frequency.value = 0.062;
      const aLfoAmp = ctx.createGain();
      aLfoAmp.gain.value = 0.0028;
      aLfo.connect(aLfoAmp).connect(aGain.gain);
      airLeaf.start(t0, rand() * 3);
      aLfo.start(t0);

      for (const [f, lvl] of [[49.0, 0.0032], [73.5, 0.0018]] as const) {
        const hum = ctx.createOscillator();
        hum.type = 'sine';
        hum.frequency.value = f;
        const hg2 = ctx.createGain();
        hg2.gain.value = lvl;
        hum.connect(hg2).connect(windRoot);
        hum.start(t0);
      }
    }
  }

  private buildClock(bus: Bus): void {
    const { ctx } = bus;
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 4;
    p.rolloffFactor = 1.25;
    p.maxDistance = 400;
    if (p.positionX) {
      p.positionX.value = CLOCK_POS.x;
      p.positionY.value = CLOCK_POS.y;
      p.positionZ.value = CLOCK_POS.z;
    } else {
      (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(CLOCK_POS.x, CLOCK_POS.y, CLOCK_POS.z);
    }
    const out = ctx.createGain();
    out.gain.value = 1;
    out.connect(p);
    p.connect(bus.hallDry);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    p.connect(send).connect(bus.hallSend);
    this.clockOut = out;
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Footsteps
  // -------------------------------------------------------------------------------------------------------------------

  /** `when` is optional (defaults to now) so tests can lay steps out on an offline timeline. */
  footstep(when?: number): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const { ctx } = bus;
    const t = when ?? ctx.currentTime;
    const px = this.listenerPos.x;
    const py = this.listenerPos.y;
    const pz = this.listenerPos.z;
    const inMetro = py < -5;
    const onGlassFloor =
      inMetro && Math.abs(py - (VESPER.topY + 1.7)) < 2.2 &&
      px >= GLASS_FLOOR.xMin && px <= GLASS_FLOOR.xMax &&
      pz >= GLASS_FLOOR.zMin && pz <= GLASS_FLOOR.zMax;
    const onPlatform = !inMetro && pz > CROSS_PLATFORM.zMin;
    const inHall = !inMetro && !onPlatform;
    const isGrand = hallVersion === 'grand';
    const inLounge = isGrand && inHall && py > 4.5 && pz < -1.8 && pz >= LOUNGE_ROOM.zMin - 0.2 && Math.abs(px) <= LOUNGE_ROOM.xMax + 0.2;
    const onBalconyCarpet = inHall && py > 5 && Math.abs(px) < 1.8 && pz >= (isGrand ? 0.2 : 6.9) && pz <= 8.2;
    const onRunnerCarpet = inHall && py <= 5 && Math.abs(px) < 1.55 && pz >= 0 && pz <= 88;
    const onCarpet = onBalconyCarpet || onRunnerCarpet || inLounge;
    const r = Math.random;
    const level = (0.72 + r() * 0.28) * (onPlatform ? 0.62 : inMetro ? 0.82 : inLounge ? 0.68 : onCarpet ? 0.78 : 1);
    const pitch = 0.9 + r() * 0.22;
    this.footSide = -this.footSide;

    const pan = ctx.createStereoPanner();
    pan.pan.value = this.footSide * (0.06 + r() * 0.08);
    const mix = ctx.createGain();
    mix.gain.value = 1;
    pan.connect(mix);
    mix.connect(bus.dry);
    const sendG = ctx.createGain();
    // Surface acoustics: polished hall marble throws longest; woven wool runner/lounge carpet absorbs bright slapback.
    sendG.gain.value = onPlatform ? 0.75 : inMetro ? 0.92 : inLounge ? 0.28 : onCarpet ? 0.52 : 1.15;
    mix.connect(sendG).connect(bus.send);

    // Click: short bandpassed noise transient (marble bright, carpet soft/brushed, terrazzo crisp/tight, glass glassy-high, platform dull).
    const click = ctx.createBufferSource();
    click.buffer = bus.white;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = onPlatform ? 500 : onGlassFloor ? 2600 : inMetro ? 1200 : onCarpet ? 320 : 1400;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (onPlatform ? 1500 : onGlassFloor ? 4800 : inMetro ? 2550 : onCarpet ? 980 : 3300) * pitch;
    bp.Q.value = onPlatform ? 0.8 : onGlassFloor ? 2.5 : inMetro ? 1.5 : onCarpet ? 0.7 : 1.3;
    const cg = ctx.createGain();
    pluck(cg, t, (onGlassFloor ? 0.72 : onCarpet ? 0.16 : 0.55) * level, onPlatform ? 0.03 : inMetro ? 0.017 : onCarpet ? 0.036 : 0.022);
    click.connect(hp).connect(bp).connect(cg).connect(pan);
    click.start(t, r() * 2, 0.08);

    // Heel knock: mid-band body of the shoe (duller muffled wool on carpet).
    const knock = ctx.createBufferSource();
    knock.buffer = bus.white;
    const kb = ctx.createBiquadFilter();
    kb.type = 'bandpass';
    kb.frequency.value = (onPlatform ? 520 : onGlassFloor ? 1350 : inMetro ? 680 : onCarpet ? 310 : 780) * pitch;
    kb.Q.value = onGlassFloor ? 3.4 : onCarpet ? 1.0 : 2.2;
    const kg = ctx.createGain();
    pluck(kg, t + 0.002, (onGlassFloor ? 0.28 : onCarpet ? 0.26 : 0.5) * level, inMetro ? 0.042 : onCarpet ? 0.068 : 0.055);
    knock.connect(kb).connect(kg).connect(pan);
    knock.start(t, r() * 2, 0.1);

    // Body thump: low sine dropping in pitch (deeper cushioned thump on wool runner, lighter tap on glass).
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    const f0 = (onPlatform ? 85 : onGlassFloor ? 195 : inMetro ? 136 : onCarpet ? 76 : 118) * pitch;
    thump.frequency.setValueAtTime(f0, t);
    thump.frequency.exponentialRampToValueAtTime(f0 * (onCarpet ? 0.52 : 0.55), t + 0.08);
    const tg = ctx.createGain();
    pluck(tg, t, (onGlassFloor ? 0.16 : onCarpet ? 0.56 : 0.42) * level, inMetro ? 0.095 : onCarpet ? 0.165 : 0.13, onCarpet ? 0.004 : 0.002);
    thump.connect(tg).connect(pan);
    thump.start(t);
    thump.stop(t + 0.25);

    click.onended = () => {
      click.disconnect();
      hp.disconnect();
      bp.disconnect();
      cg.disconnect();
      knock.disconnect();
      kb.disconnect();
      kg.disconnect();
      thump.disconnect();
      tg.disconnect();
      pan.disconnect();
      mix.disconnect();
      sendG.disconnect();
    };
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Clock
  // -------------------------------------------------------------------------------------------------------------------

  /** `tock` = the softer half-second event (second hand snapping back). */
  private clockTick(when: number, tock: boolean): void {
    const bus = this.bus;
    const out = this.clockOut;
    if (!bus || !out) return;
    const { ctx } = bus;
    const n = ctx.createBufferSource();
    n.buffer = bus.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = tock ? 1800 : 3600;
    bp.Q.value = tock ? 1.4 : 2.2;
    const g = ctx.createGain();
    pluck(g, when, tock ? 0.16 : 0.34, tock ? 0.022 : 0.016);
    n.connect(bp).connect(g).connect(out);
    n.start(when, Math.random() * 2, 0.05);

    // Metallic ring of the escapement.
    const ring = ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.value = tock ? 1150 : 2350;
    const rg = ctx.createGain();
    pluck(rg, when, tock ? 0.05 : 0.11, tock ? 0.05 : 0.07);
    ring.connect(rg).connect(out);
    ring.start(when);
    ring.stop(when + 0.12);

    // Little wooden-case body knock.
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.value = tock ? 210 : 320;
    const bg = ctx.createGain();
    pluck(bg, when, tock ? 0.07 : 0.1, 0.03);
    body.connect(bg).connect(out);
    body.start(when);
    body.stop(when + 0.08);

    n.onended = () => {
      n.disconnect();
      bp.disconnect();
      g.disconnect();
      ring.disconnect();
      rg.disconnect();
      body.disconnect();
      bg.disconnect();
    };
  }

  /** Called every frame with the visual time: tick at every integer second, tock at +0.5 s. Never drifts. */
  private scheduleClock(time: number, audible: boolean): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const now = bus.ctx.currentTime;
    const idxNow = Math.floor(time * 2);
    if (this.lastSecondHalf < 0) {
      this.lastSecondHalf = idxNow; // do not replay the past
      return;
    }
    // Fire every half-second boundary that this frame crossed (normally 0 or 1), aligned to the visual time.
    if (audible) {
      for (let i = this.lastSecondHalf + 1; i <= idxNow; i++) {
        const eventTime = i / 2;
        const when = now + Math.max(0, eventTime - time);
        this.clockTick(when, i % 2 === 1);
      }
    }
    this.lastSecondHalf = idxNow;
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Phase 4 one-shots (STUB no-ops — implemented by Phase 4A)
  // -------------------------------------------------------------------------------------------------------------------

  /** Positional one-shot output: HRTF panner at `pos` feeding the dry bus and (scaled) the hall reverb. */
  private oneShotOut(bus: Bus, pos: THREE.Vector3, refDistance: number, reverbSend: number): GainNode {
    const { ctx } = bus;
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDistance;
    p.rolloffFactor = 1.2;
    p.maxDistance = 300;
    if (p.positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y;
      p.positionZ.value = pos.z;
    } else {
      (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(pos.x, pos.y, pos.z);
    }
    const input = ctx.createGain();
    input.connect(p);
    p.connect(bus.dry);
    const sg = ctx.createGain();
    sg.gain.value = reverbSend;
    p.connect(sg).connect(bus.send);
    return input;
  }

  /** Mechanical split-flap departures board clatter at BOARD.center, echoed warmly through the hall vault. */
  boardFlap(): void {
    const bus = this.bus;
    if (!bus || !this.started || this.lastHallKeep <= 0.005) return;
    const { ctx } = bus;
    const t0 = ctx.currentTime + 0.01;
    const r = Math.random;

    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 12;
    p.rolloffFactor = 1.0;
    p.maxDistance = 300;
    if (p.positionX) {
      p.positionX.value = BOARD.center[0];
      p.positionY.value = BOARD.center[1];
      p.positionZ.value = BOARD.center[2];
    } else {
      (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(
        BOARD.center[0],
        BOARD.center[1],
        BOARD.center[2],
      );
    }
    const out = ctx.createGain();
    const revSend = ctx.createGain();
    revSend.gain.value = 2.6;
    out.connect(p);
    p.connect(bus.hallDry);
    p.connect(revSend).connect(bus.hallSend);

    const count = 10 + Math.floor(r() * 7);
    let remaining = 1 + count;
    const release = (): void => {
      remaining -= 1;
      if (remaining === 0) {
        out.disconnect();
        p.disconnect();
        revSend.disconnect();
      }
    };

    // Subtle mechanical flutter bed tying the individual card flips together.
    const bedDur = 1.4;
    const bed = ctx.createBufferSource();
    bed.buffer = bus.white;
    const bedBp = ctx.createBiquadFilter();
    bedBp.type = 'bandpass';
    bedBp.frequency.value = 1850;
    bedBp.Q.value = 1.2;
    const bedG = ctx.createGain();
    bedG.gain.setValueAtTime(0.00001, t0);
    bedG.gain.linearRampToValueAtTime(0.045, t0 + 0.08);
    bedG.gain.setValueAtTime(0.04, t0 + bedDur - 0.35);
    bedG.gain.exponentialRampToValueAtTime(0.00001, t0 + bedDur);
    bed.connect(bedBp).connect(bedG).connect(out);
    bed.start(t0, r() * 1.5, bedDur + 0.05);
    bed.onended = () => {
      bed.disconnect();
      bedBp.disconnect();
      bedG.disconnect();
      release();
    };

    // Burst of 10-16 crisp staggered plastic/card clicks over ~1.4s.
    for (let i = 0; i < count; i++) {
      const progress = i / Math.max(1, count - 1);
      const when = t0 + 0.05 + progress * 1.28 + (r() - 0.5) * 0.055;
      const lvl = 0.24 + r() * 0.16;

      // Crisp plastic/card snap transient.
      const snap = ctx.createBufferSource();
      snap.buffer = bus.white;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1200;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1950 + r() * 1650;
      bp.Q.value = 1.8 + r() * 1.0;
      const sg = ctx.createGain();
      pluck(sg, when, lvl, 0.011 + r() * 0.009, 0.0006);
      snap.connect(hp).connect(bp).connect(sg).connect(out);
      snap.start(when, r() * 2, 0.045);

      // Tiny hollow spindle knock inside the metal Solari housing.
      const body = ctx.createOscillator();
      body.type = 'triangle';
      const bf = 420 + r() * 210;
      body.frequency.setValueAtTime(bf, when);
      body.frequency.exponentialRampToValueAtTime(bf * 0.45, when + 0.018);
      const bg = ctx.createGain();
      pluck(bg, when, lvl * 0.42, 0.018, 0.0005);
      body.connect(bg).connect(out);
      body.start(when);
      body.stop(when + 0.03);

      snap.onended = () => {
        snap.disconnect();
        hp.disconnect();
        bp.disconnect();
        sg.disconnect();
        body.disconnect();
        bg.disconnect();
        release();
      };
    }
  }

  /** Restored Grandeur only: lighter positional mechanical split-flap click for platform departure totems. */
  platformBoardFlap(x: number, y: number, z: number): void {
    const bus = this.bus;
    if (hallVersion !== 'grand' || !bus || !this.started || this.lastHallKeep <= 0.005) return;
    const { ctx } = bus;
    const t0 = ctx.currentTime + 0.006;
    const r = Math.random;

    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 4.5;
    p.rolloffFactor = 1.4;
    p.maxDistance = 85;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else {
      (p as unknown as { setPosition(px: number, py: number, pz: number): void }).setPosition(x, y, z);
    }
    const out = ctx.createGain();
    const revSend = ctx.createGain();
    revSend.gain.value = 0.55;
    out.connect(p);
    p.connect(bus.hallDry);
    p.connect(revSend).connect(bus.hallSend);

    const count = 4 + Math.floor(r() * 3);
    let remaining = count;
    for (let i = 0; i < count; i++) {
      const when = t0 + i * (0.075 + r() * 0.045);
      const lvl = 0.14 + r() * 0.08;

      const snap = ctx.createBufferSource();
      snap.buffer = bus.white;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2100 + r() * 1100;
      bp.Q.value = 2.0;
      const sg = ctx.createGain();
      pluck(sg, when, lvl, 0.011 + r() * 0.006, 0.0005);
      snap.connect(bp).connect(sg).connect(out);
      snap.start(when, r() * 2, 0.04);

      const spindle = ctx.createOscillator();
      spindle.type = 'triangle';
      spindle.frequency.setValueAtTime(520 + r() * 160, when);
      spindle.frequency.exponentialRampToValueAtTime(240, when + 0.016);
      const bg = ctx.createGain();
      pluck(bg, when, lvl * 0.35, 0.016, 0.0005);
      spindle.connect(bg).connect(out);
      spindle.start(when);
      spindle.stop(when + 0.025);

      snap.onended = () => {
        snap.disconnect();
        bp.disconnect();
        sg.disconnect();
        spindle.disconnect();
        bg.disconnect();
        remaining -= 1;
        if (remaining === 0) {
          out.disconnect();
          p.disconnect();
          revSend.disconnect();
        }
      };
    }
  }

  /** Soft weighted brass-latch click + quiet hydraulic air hush when the First-Class Lounge doors swing. */
  loungeDoor(opening: boolean): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const { ctx } = bus;
    const t = ctx.currentTime + 0.004;
    const out = this.oneShotOut(bus, new THREE.Vector3(0, LOUNGE_ROOM.floorY + 1.3, -1.0), 3.0, 0.28);

    // Weighted brass latch click.
    const latch = ctx.createOscillator();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(opening ? 920 : 760, t);
    latch.frequency.exponentialRampToValueAtTime(opening ? 480 : 390, t + 0.028);
    const lg = ctx.createGain();
    pluck(lg, t, 0.14, 0.032, 0.001);
    latch.connect(lg).connect(out);
    latch.start(t);
    latch.stop(t + 0.06);

    const tick = ctx.createBufferSource();
    tick.buffer = bus.white;
    const thp = ctx.createBiquadFilter();
    thp.type = 'bandpass';
    thp.frequency.value = opening ? 2200 : 1750;
    thp.Q.value = 1.6;
    const tg = ctx.createGain();
    pluck(tg, t, 0.1, 0.018, 0.0005);
    tick.connect(thp).connect(tg).connect(out);
    tick.start(t, Math.random() * 2, 0.04);

    // Quiet hydraulic door-closer air hush.
    const air = ctx.createBufferSource();
    air.buffer = bus.brown;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(opening ? 420 : 520, t + 0.03);
    bp.frequency.exponentialRampToValueAtTime(opening ? 680 : 320, t + 0.56);
    bp.Q.value = 0.85;
    const ag = ctx.createGain();
    ag.gain.setValueAtTime(0.00001, t + 0.02);
    ag.gain.linearRampToValueAtTime(0.11, t + 0.14);
    ag.gain.exponentialRampToValueAtTime(0.00001, t + 0.6);
    air.connect(bp).connect(ag).connect(out);
    air.start(t + 0.02, Math.random() * 2, 0.64);
    air.onended = () => {
      air.disconnect();
      bp.disconnect();
      ag.disconnect();
      tick.disconnect();
      thp.disconnect();
      tg.disconnect();
      latch.disconnect();
      lg.disconnect();
      out.disconnect();
    };
  }

  /** Delicate brass claim-tag clink + subtle leather/wool rustle at the lounge valet. */
  valetTag(): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const { ctx } = bus;
    const t = ctx.currentTime + 0.005;
    const out = ctx.createGain();
    out.gain.value = 1;
    out.connect(bus.dry);
    const sg = ctx.createGain();
    sg.gain.value = 0.24;
    out.connect(sg).connect(bus.send);

    // Subtle wool/leather brush.
    const brush = ctx.createBufferSource();
    brush.buffer = bus.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(750, t);
    bp.frequency.exponentialRampToValueAtTime(1450, t + 0.18);
    bp.Q.value = 0.8;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.00001, t);
    bg.gain.linearRampToValueAtTime(0.09, t + 0.045);
    bg.gain.exponentialRampToValueAtTime(0.00001, t + 0.22);
    brush.connect(bp).connect(bg).connect(out);
    brush.start(t, Math.random() * 2, 0.26);

    // Two tiny brass claim-tag disc clinks.
    const pings: ReadonlyArray<readonly [dt: number, freq: number, lvl: number, decay: number]> = [
      [0.08, 3180, 0.095, 0.22],
      [0.14, 4720, 0.055, 0.16],
    ];
    for (const [dt, f, lvl, dec] of pings) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      pluck(g, t + dt, lvl, dec, 0.0008);
      o.connect(g).connect(out);
      o.start(t + dt);
      o.stop(t + dt + dec + 0.05);
    }
    brush.onended = () => {
      brush.disconnect();
      bp.disconnect();
      bg.disconnect();
      sg.disconnect();
      out.disconnect();
    };
  }

  /** Warmer, softer, intimate hotel brass reception bell inside the First-Class Lounge. */
  loungeBell(): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const { ctx } = bus;
    const t = ctx.currentTime + 0.005;
    const f0 = 1320 + Math.random() * 140;
    const out = this.oneShotOut(bus, new THREE.Vector3(5.35, LOUNGE_ROOM.floorY + 1.06, -5.25), 2.5, 0.52);
    const partials: ReadonlyArray<readonly [ratio: number, level: number, decay: number]> = [
      [1, 0.19, 1.85],
      [2.76, 0.11, 1.1],
      [5.4, 0.048, 0.55],
    ];
    for (const [ratio, level, decay] of partials) {
      for (const detune of [1, 1.0038]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f0 * ratio * detune;
        const g = ctx.createGain();
        pluck(g, t, level * 0.55, decay, 0.0014);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + decay + 0.12);
      }
    }
  }

  /** Concierge brass service bell: a struck bell, inharmonic partials, thrown hard into the hall. */
  bell(): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const { ctx } = bus;
    const t = ctx.currentTime + 0.005;
    const r = Math.random;
    const f0 = 1620 + r() * 380; // small desk bell
    const out = this.oneShotOut(bus, new THREE.Vector3(...CONCIERGE.bell), 2.5, 2.4);

    // Struck partials (hemispherical bell: ~1 : 2.76 : 5.4 : 8.9), higher ones die faster. Each pair is slightly
    // detuned so the bell has the gentle beating shimmer of real brass.
    const partials: ReadonlyArray<readonly [ratio: number, level: number, decay: number]> = [
      [1, 0.32, 2.7],
      [2.76, 0.2, 1.7],
      [5.4, 0.11, 0.9],
      [8.93, 0.045, 0.45],
    ];
    for (const [ratio, level, decay] of partials) {
      for (const detune of [1, 1.0045]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f0 * ratio * detune;
        const g = ctx.createGain();
        pluck(g, t, level * 0.55, decay, 0.0012);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + decay + 0.2);
      }
    }
    // Strike transient: a tiny bright tick (clapper on brass).
    const tick = ctx.createBufferSource();
    tick.buffer = bus.white;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const tg = ctx.createGain();
    pluck(tg, t, 0.22, 0.012, 0.0005);
    tick.connect(hp).connect(tg).connect(out);
    tick.start(t, r() * 2, 0.04);
  }

  /** Ticket collected: soft paper slide (filtered noise sweep) then a muffled rubber-stamp thump. */
  ticket(): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const { ctx } = bus;
    const t = ctx.currentTime + 0.01;
    const out = ctx.createGain();
    out.gain.value = 1;
    out.connect(bus.dry);
    const sg = ctx.createGain();
    sg.gain.value = 0.45;
    out.connect(sg).connect(bus.send);

    // Paper slide: bandpassed noise whose centre rises, with a soft swell and a faint dry "fibre" high band.
    const paper = ctx.createBufferSource();
    paper.buffer = bus.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(1100, t);
    bp.frequency.exponentialRampToValueAtTime(3600, t + 0.34);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.00001, t);
    pg.gain.linearRampToValueAtTime(0.2, t + 0.09);
    pg.gain.linearRampToValueAtTime(0.14, t + 0.24);
    pg.gain.exponentialRampToValueAtTime(0.00001, t + 0.4);
    paper.connect(bp).connect(pg).connect(out);
    paper.start(t, Math.random() * 2, 0.45);

    // Stamp: low rubber thump + a dull, low-passed "pad on paper" noise burst.
    const ts = t + 0.46;
    const th = ctx.createOscillator();
    th.type = 'sine';
    th.frequency.setValueAtTime(150, ts);
    th.frequency.exponentialRampToValueAtTime(58, ts + 0.12);
    const thg = ctx.createGain();
    pluck(thg, ts, 0.5, 0.16, 0.003);
    th.connect(thg).connect(out);
    th.start(ts);
    th.stop(ts + 0.25);
    const pad = ctx.createBufferSource();
    pad.buffer = bus.white;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    const pdg = ctx.createGain();
    pluck(pdg, ts, 0.38, 0.07, 0.002);
    pad.connect(lp).connect(pdg).connect(out);
    pad.start(ts, Math.random() * 2, 0.12);
  }

  /** Gate paddles: a short pneumatic swish and a soft mechanical clunk, positional. */
  gate(position: THREE.Vector3, open: boolean): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const { ctx } = bus;
    const t = ctx.currentTime + 0.005;
    const out = this.oneShotOut(bus, position, 3, 0.7);

    const air = ctx.createBufferSource();
    air.buffer = bus.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.1;
    const [f1, f2] = open ? [900, 2600] : [2400, 800];
    bp.frequency.setValueAtTime(f1, t);
    bp.frequency.exponentialRampToValueAtTime(f2, t + 0.26);
    const ag = ctx.createGain();
    ag.gain.setValueAtTime(0.00001, t);
    ag.gain.linearRampToValueAtTime(0.22, t + 0.06);
    ag.gain.exponentialRampToValueAtTime(0.00001, t + 0.3);
    air.connect(bp).connect(ag).connect(out);
    air.start(t, Math.random() * 2, 0.35);

    // Clunk when the paddles reach their stops: opening = end of the swing, closing = end of the swing too.
    const tc = t + 0.24;
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(open ? 130 : 105, tc);
    body.frequency.exponentialRampToValueAtTime(60, tc + 0.1);
    const bg = ctx.createGain();
    pluck(bg, tc, 0.32, 0.12, 0.002);
    body.connect(bg).connect(out);
    body.start(tc);
    body.stop(tc + 0.2);
    const click = ctx.createBufferSource();
    click.buffer = bus.white;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1500;
    const cg = ctx.createGain();
    pluck(cg, tc, 0.2, 0.03, 0.001);
    click.connect(lp).connect(cg).connect(out);
    click.start(tc, Math.random() * 2, 0.05);
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Trains, listener, update
  // -------------------------------------------------------------------------------------------------------------------

  speedGate(x: number, y: number, z: number, open: boolean): void {
    if (!this.started || !this.metroAudio) return;
    this.metroAudio.pneumaticSlide(x, y, z, open, 0.35, 0.085);
  }

  /** Crisp ~18 ms precision mechanical switch detent (no musical chime), positional. */
  click(x: number, y: number, z: number): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const { ctx } = bus;
    const t = ctx.currentTime + 0.002;
    const out = this.oneShotOut(bus, new THREE.Vector3(x, y, z), 1.8, 0.25);

    const imp = ctx.createBufferSource();
    imp.buffer = bus.white;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2400;
    const ig = ctx.createGain();
    pluck(ig, t, 0.11, 0.012, 0.0004);
    imp.connect(hp).connect(ig).connect(out);
    imp.start(t, Math.random() * 2, 0.025);

    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(1460, t);
    body.frequency.exponentialRampToValueAtTime(1320, t + 0.018);
    const bg = ctx.createGain();
    pluck(bg, t, 0.07, 0.018, 0.0005);
    body.connect(bg).connect(out);
    body.start(t);
    body.stop(t + 0.032);

    imp.onended = () => {
      imp.disconnect();
      hp.disconnect();
      ig.disconnect();
      body.disconnect();
      bg.disconnect();
      out.disconnect();
    };
  }

  setMetroTrainsProvider(fn: () => readonly TrainState[]): void {
    this.trainsProvider = fn;
    this.metroAudio?.setTrainsProvider(fn);
  }

  setShelterProvider(fn: () => ShelterSound): void {
    this.shelterProvider = fn;
  }

  metroActiveVoices(): number {
    return this.metroAudio ? this.metroAudio.activeVoiceCount() : 0;
  }

  createTrainVoice(obj: THREE.Object3D): TrainVoice {
    const v = new Voice(this, obj);
    this.voices.add(v);
    if (this.bus && this.started) v.attach(this.bus);
    return v;
  }

  removeVoice(v: Voice): void {
    this.voices.delete(v);
  }

  update(f: FrameInfo): void {
    const bus = this.bus;
    if (!bus || !this.started) return;
    const ctx = bus.ctx;
    const now = ctx.currentTime;
    const cam = f.camera;
    cam.updateMatrixWorld();
    cam.getWorldPosition(this.listenerPos);
    cam.getWorldDirection(this.fwd);
    this.up.set(0, 1, 0).applyQuaternion(cam.quaternion);

    const l = ctx.listener;
    const p = this.listenerPos;
    if (l.positionX) {
      l.positionX.value = p.x;
      l.positionY.value = p.y;
      l.positionZ.value = p.z;
      l.forwardX.value = this.fwd.x;
      l.forwardY.value = this.fwd.y;
      l.forwardZ.value = this.fwd.z;
      l.upX.value = this.up.x;
      l.upY.value = this.up.y;
      l.upZ.value = this.up.z;
    } else {
      const lg = l as unknown as {
        setPosition(x: number, y: number, z: number): void;
        setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void;
      };
      lg.setPosition(p.x, p.y, p.z);
      lg.setOrientation(this.fwd.x, this.fwd.y, this.fwd.z, this.up.x, this.up.y, this.up.z);
    }

    // Crossfade hall <-> deep zone acoustics using exact same depth curve as DepthLook (lookFactor).
    const depth = lookFactor(p.y);
    const hallKeep = 1 - smooth(0.12, 0.92, depth);
    // Restored Grandeur: smooth hush when stepping inside the carpeted First-Class Lounge behind the glass doors.
    const loungeMix =
      hallVersion === 'grand' && p.y > 4.5 && Math.abs(p.x) < LOUNGE_ROOM.xMax + 0.2 ? smooth(-1.1, -2.5, p.z) : 0;
    // Restored Grandeur: subtle acoustic warmth inside the Island A & C glass waiting pavilions.
    let pavilionMix = 0;
    let windMix = 0;
    if (hallVersion === 'grand' && p.y > -2 && p.y < 5.5) {
      for (const pav of PLATFORM_PAVILION_ZONES) {
        if (p.x > pav.xMin && p.x < pav.xMax && p.z > pav.zMin && p.z < pav.zMax) {
          pavilionMix = 1;
          break;
        }
      }
      windMix = (1 - depth) * smooth(354, 415, p.z);
    }
    this.lastHallKeep = hallKeep;
    const roomDamp = (1 - 0.72 * loungeMix) * (1 - 0.34 * pavilionMix) * (1 - 0.55 * windMix);
    this.hallReverbReturn?.gain.setTargetAtTime(0.85 * (1 - depth) * roomDamp, now, 0.22);
    this.deepReverbReturn?.gain.setTargetAtTime(0.68 * depth, now, 0.16);
    this.hallAmbientGain?.gain.setTargetAtTime((1 - depth) * (1 - 0.65 * loungeMix) * (1 - 0.25 * pavilionMix), now, 0.22);
    this.hallDryGain?.gain.setTargetAtTime(hallKeep * (1 - 0.55 * loungeMix) * (1 - 0.18 * pavilionMix), now, 0.22);
    this.hallSendGain?.gain.setTargetAtTime(hallKeep * (1 - 0.78 * loungeMix) * (1 - 0.32 * pavilionMix), now, 0.22);
    this.belvedereWindGain?.gain.setTargetAtTime(windMix, now, 0.45);

    this.scheduleClock(f.time, hallKeep > 0.005);
    for (const v of this.voices) {
      v.attach(bus);
      v.update(f.dt, this.listenerPos, hallKeep > 0.005);
    }
    this.metroAudio?.update(f.dt, this.listenerPos, depth);
    if (this.shelterProvider) this.shelterAudio?.update(this.shelterProvider(), depth);
  }
}

export function createAudioEngine(_camera: THREE.PerspectiveCamera, options?: AudioEngineOptions): AudioEngine {
  // The listener follows FrameInfo.camera each frame (same camera); the constructor argument is kept for the contract.
  return new Engine(options);
}
