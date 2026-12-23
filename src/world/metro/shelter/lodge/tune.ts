/**
 * What the wall radio on the square plays: sixteen bars of slow waltz, written for it, through a small loudspeaker. Rendered once, off the main
 * thread (OfflineAudioContext), when somebody first comes near; then it loops.
 */
const BEAT = 0.68, BARS = 16, SEC = BEAT * 3 * BARS;
/** Melody, bar by bar: [MIDI note, beats]. */
const TUNE: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[72, 2], [69, 1]], [[77, 1.5], [76, 0.5], [74, 1]], [[74, 2], [70, 1]], [[76, 1], [74, 1], [72, 1]], [[69, 2], [72, 1]], [[76, 1], [73, 1], [76, 1]], [[77, 3]], [[74, 1], [77, 1], [74, 1]],
  [[73, 2], [77, 1]], [[72, 2], [69, 1]], [[69, 1], [72, 1], [74, 1]], [[71, 2], [74, 1]], [[70, 1], [67, 1], [64, 1]], [[69, 2], [72, 1]], [[70, 1], [67, 1], [64, 1]], [[65, 3]],
];
/** Bass note and the two notes of the after-beats. */
const CHORDS: ReadonlyArray<readonly [number, number, number]> = [[41, 57, 60], [50, 57, 62], [43, 58, 62], [48, 58, 64], [41, 57, 60], [45, 55, 61], [50, 57, 62], [46, 58, 62], [46, 58, 61], [41, 57, 60], [50, 54, 60], [43, 59, 65], [48, 58, 64], [41, 57, 60], [48, 58, 64], [41, 57, 60]];
const hz = (n: number): number => 440 * 2 ** ((n - 69) / 12);

export async function renderTune(): Promise<AudioBuffer> {
  const rate = 22050, ctx = new OfflineAudioContext(1, Math.round(rate * SEC), rate), mix = ctx.createGain(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), box = ctx.createBiquadFilter();
  hp.type = 'highpass'; hp.frequency.value = 230; lp.type = 'lowpass'; lp.frequency.value = 2900; box.type = 'peaking'; box.frequency.value = 950; box.gain.value = 5; box.Q.value = 0.9; mix.connect(hp).connect(box).connect(lp).connect(ctx.destination);
  const note = (f: number, t: number, len: number, level: number, reed: boolean): void => {
    const g = ctx.createGain(), a = reed ? 0.05 : 0.008; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + a);
    if (reed) { g.gain.setValueAtTime(level * 0.85, t + Math.max(a, len - 0.09)); g.gain.linearRampToValueAtTime(0, Math.min(SEC, t + len)); } else g.gain.exponentialRampToValueAtTime(level * 0.02, Math.min(SEC, t + len)); g.connect(mix);
    for (const [k, v] of reed ? [[1, 1], [2, 0.18], [3, 0.42], [5, 0.13]] as const : [[1, 1], [2, 0.4], [3, 0.12], [4.02, 0.06]] as const) {
      const o = ctx.createOscillator(), q = ctx.createGain(); o.frequency.value = f * k; q.gain.value = v; o.connect(q).connect(g); o.start(t); o.stop(Math.min(SEC, t + len + 0.02));
      if (reed) { const vib = ctx.createOscillator(), d = ctx.createGain(); vib.frequency.value = 5.1; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(f * k * 0.005, t + Math.min(0.5, len)); vib.connect(d).connect(o.frequency); vib.start(t); vib.stop(Math.min(SEC, t + len + 0.02)); }
    }
  };
  for (let b = 0; b < BARS; b++) {
    const t0 = b * 3 * BEAT, [bass, p, q] = CHORDS[b]!; note(hz(bass + 12), t0, BEAT * 1.6, 0.3, false); for (const i of [1, 2]) for (const n of [p, q]) note(hz(n), t0 + i * BEAT + 0.012 * i, BEAT * 0.8, 0.1, false);
    let t = t0; for (const [n, l] of TUNE[b]!) { note(hz(n), t + 0.015, l * BEAT * 0.97, 0.17, true); if (l >= 2) note(hz(n - (b % 4 === 2 ? 4 : 3)), t + 0.03, l * BEAT * 0.9, 0.045, true); t += l * BEAT; }
  }
  // the set itself: a little mains hum and dust on the needle at the other end
  const buf = await ctx.startRendering(), d = buf.getChannelData(0); let s = 9; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }; let hiss = 0;
  for (let i = 0; i < d.length; i++) { hiss += (r() - 0.5 - hiss) * 0.35; d[i] = Math.tanh(d[i]! * 1.3) * 0.7 + hiss * 0.012 + 0.004 * Math.sin((i / rate) * 628.3); if (r() < 0.00018) for (let q = 0, a = 0.05 + 0.12 * r(); q < 18 && i + q < d.length; q++) d[i + q]! += (r() - 0.5) * a * (1 - q / 18); }
  return buf;
}
