import { farmed } from '../core/farm';

/**
 * The station's generated sound: noise loops and the impulse responses of the hall and the cavern, sample by sample. Worked out while the
 * page loads (core/farm), so starting the sound inside the visitor's click takes no time. `RATE` is what nearly every device plays at; on
 * another one they are made when the sound starts.
 */
type Channels = Float32Array<ArrayBuffer>[];
const RATE = 48000;

/** Deterministic PRNG so noise buffers (and tests) are reproducible. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function noise(sr: number, seconds: number, kind: 'white' | 'brown', seed: number): Channels {
  const n = Math.floor(seconds * sr);
  const fade = Math.floor(0.4 * sr);
  const raw = new Float32Array(n + fade);
  const r = rng(seed);
  if (kind === 'white') {
    for (let i = 0; i < raw.length; i++) raw[i] = r() * 2 - 1;
  } else {
    let y = 0;
    for (let i = 0; i < raw.length; i++) {
      y = (y + 0.02 * (r() * 2 - 1)) / 1.02; // leaky integrator = brown noise without DC drift
      raw[i] = y;
    }
  }
  // Seamless loop: cross-fade the tail past n into the head.
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = raw[i] ?? 0;
  for (let i = 0; i < fade; i++) {
    const w = i / fade;
    out[i] = (raw[i] ?? 0) * w + (raw[n + i] ?? 0) * (1 - w);
  }
  // Normalise to RMS 0.25.
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (out[i] ?? 0) ** 2;
  const k = 0.25 / Math.sqrt(sum / n + 1e-12);
  for (let i = 0; i < n; i++) out[i] = (out[i] ?? 0) * k;
  return [out];
}

/** Vast stone hall: ~5.5 s RT60, stereo-decorrelated, darkening tail, sparse early reflections. */
function hallImpulse(sr: number): Channels {
  const seconds = 6.2;
  const n = Math.floor(seconds * sr);
  const out: Channels = [];
  const RT60 = 5.5;
  for (let ch = 0; ch < 2; ch++) {
    const d = new Float32Array(n);
    const r = rng(9001 + ch * 7919);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.exp((-6.9078 * t) / RT60);
      // High frequencies die faster: cutoff glides 9 kHz -> 650 Hz.
      const fc = 650 + 8350 * Math.exp(-t / 1.1);
      const a = Math.exp((-2 * Math.PI * fc) / sr);
      y = (1 - a) * (r() * 2 - 1) + a * y;
      const onset = Math.min(1, Math.max(0, (t - 0.018) / 0.07)); // pre-delay + soft build-up
      d[i] = y * env * onset * 3.2;
    }
    // Early reflections: walls 30 m away -> ~175 ms round trip, vault, columns. Different per channel.
    for (let k = 0; k < 14; k++) {
      const t = 0.028 + r() * 0.2;
      const idx = Math.floor(t * sr);
      const amp = (0.55 * (1 - t / 0.26)) * (r() < 0.5 ? -1 : 1);
      for (let j = 0; j < 6; j++) if (idx + j < n) d[idx + j] = (d[idx + j] ?? 0) + amp * Math.exp(-j * 0.6);
    }
    out.push(d);
  }
  return out;
}

/** Seamless pink-noise buffer (Paul Kellet filter, prime durations so water/air never reveal a loop). */
function pinkNoise(sr: number, seconds: number, seed: number): Channels {
  const n = Math.floor(seconds * sr);
  const fade = Math.floor(0.5 * sr);
  const raw = new Float32Array(n + fade);
  const r = rng(seed);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = r() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = raw[i]!;
  for (let i = 0; i < fade; i++) {
    const w = i / fade;
    out[i] = raw[i]! * w + raw[n + i]! * (1 - w);
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += out[i]! * out[i]!;
  const k = 0.25 / Math.sqrt(sum / n + 1e-12);
  for (let i = 0; i < n; i++) out[i] = out[i]! * k;
  return [out];
}

/** Shorter, brighter, crisper honed-limestone & glass cavern impulse response (~2.2 s RT60). */
function deepImpulse(sr: number): Channels {
  const seconds = 2.6;
  const n = Math.floor(seconds * sr);
  const out: Channels = [];
  const RT60 = 2.2;
  for (let ch = 0; ch < 2; ch++) {
    const d = new Float32Array(n);
    const r = rng(4409 + ch * 6131);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.exp((-6.9078 * t) / RT60);
      // Limestone & glass keep crisp upper-mid air (11 kHz -> 2.4 kHz, noticeably cleaner than hall's 650 Hz tail).
      const fc = 2400 + 8600 * Math.exp(-t / 0.85);
      const a = Math.exp((-2 * Math.PI * fc) / sr);
      y = (1 - a) * (r() * 2 - 1) + a * y;
      const onset = Math.min(1, Math.max(0, (t - 0.008) / 0.035));
      d[i] = y * env * onset * 2.4;
    }
    // Crisp architectural early reflections (smooth stone panels & glass balustrade returns at 14..110 ms)
    for (let k = 0; k < 16; k++) {
      const t = 0.014 + r() * 0.095;
      const idx = Math.floor(t * sr);
      const amp = (0.48 * (1 - t / 0.14)) * (r() < 0.5 ? -1 : 1);
      for (let j = 0; j < 4; j++) if (idx + j < n) d[idx + j] = d[idx + j]! + amp * Math.exp(-j * 0.85);
    }
    out.push(d);
  }
  return out;
}

const MAKE = {
  white: (sr: number) => noise(sr, 3, 'white', 11),
  brown: (sr: number) => noise(sr, 9, 'brown', 23),
  pinkA: (sr: number) => pinkNoise(sr, 7.3, 101),
  pinkB: (sr: number) => pinkNoise(sr, 11.1, 211),
  hall: hallImpulse,
  deep: deepImpulse,
};
export type SampleName = keyof typeof MAKE;
export type SoundJob = `sound/${SampleName}`;
export const SOUND_JOBS = Object.fromEntries(Object.entries(MAKE).map(([k, make]) => [`sound/${k}`, () => make(RATE)])) as Record<SoundJob, () => Channels>;

export function sample(ctx: BaseAudioContext, name: SampleName): AudioBuffer {
  const sr = ctx.sampleRate, data = sr === RATE ? farmed(`sound/${name}`, () => MAKE[name](sr)) : MAKE[name](sr), buf = ctx.createBuffer(data.length, data[0]!.length, sr);
  data.forEach((d, ch) => buf.copyToChannel(d, ch));
  return buf;
}
