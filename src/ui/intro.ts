/**
 * Intro / Pause / Debug overlays (markup lives in index.html).
 *  - Intro: Left Meridian Spine over the live sunlit Grand Hall. Shows live staged loading progress
 *    (0%..100%) with smooth compositor motion, lifts the warm charcoal curtain automatically on ready(),
 *    offers one primary "Enter Terminal" action, a two-row edition toggle (Restored Grandeur / 1910 Original),
 *    and inline Sound & Quality controls.
 *  - Pause: matching Left Meridian Spine shown on Esc; resumes on click, offers Controls, Sound mute/volume,
 *    live Visual Quality selector, and Grand Hall edition switching.
 *  - Debug (`&debug=1`): live rendering telemetry readout.
 */

import { hallUrl, hallVersion, type HallVersion } from '../core/hallVersion';
import type { QualityTier } from '../core/types';

export interface DebugStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  pixelRatio: number;
  tier: string;
  textureMB: number;
}

export interface UIControlsBinding {
  getMuted: () => boolean;
  setMuted: (muted: boolean) => void;
  getVolume: () => number;
  setVolume: (volume: number) => void;
  getQualityTier: () => QualityTier;
  setQualityTier: (tier: QualityTier) => void;
}

const QUALITY_ORDER: readonly QualityTier[] = ['auto', 'high', 'med', 'low'];
const QUALITY_LABEL: Readonly<Record<QualityTier, string>> = {
  auto: 'Auto',
  high: 'High',
  med: 'Med',
  low: 'Low',
};

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing from index.html`);
  return e as T;
}

/** [reported progress, share of the line shown, caption], ascending. */
const STAGES: readonly (readonly [number, number, string])[] = [
  [0, 0, 'Quarrying marble and timber'],
  [0.8, 0.4, 'Raising the hall'],
  [0.85, 0.5, 'Raising the hall'],
  [0.9, 0.6, 'Polishing the brass'],
  [0.95, 0.72, 'Letting in the afternoon sun'],
  [1, 1, 'Opening the doors'],
];

function describeProgress(p: number): readonly [number, string] {
  const v = Math.max(0, Math.min(1, p));
  let i = 0;
  while (i < STAGES.length - 2 && v >= STAGES[i + 1]![0]) i++;
  const [from, a, caption] = STAGES[i]!;
  const [to, b, next] = STAGES[i + 1]!;
  return [a + ((v - from) / (to - from)) * (b - a), v >= 1 ? next : caption];
}

export class UI {
  private readonly intro = el<HTMLDivElement>('intro');
  private readonly loaderFill = el<HTMLElement>('loader-fill');
  private readonly loaderPct = el<HTMLElement>('loader-pct');
  private readonly loaderStage = el<HTMLElement>('loader-stage');
  private readonly enterBtn = el<HTMLButtonElement>('enter-btn');
  private readonly introHalls = [...this.intro.querySelectorAll<HTMLButtonElement>('.hall')];
  private readonly introFail = el<HTMLDivElement>('intro-fail');
  private readonly introFailMsg = el<HTMLParagraphElement>('intro-fail-msg');
  private readonly introRetry = el<HTMLButtonElement>('intro-retry');
  private readonly introSoundBtn = el<HTMLButtonElement>('intro-sound');
  private readonly introSoundVal = el<HTMLElement>('intro-sound-val');
  private readonly introQualityBtn = el<HTMLButtonElement>('intro-quality');
  private readonly introQualityVal = el<HTMLElement>('intro-quality-val');

  private readonly pause = el<HTMLDivElement>('pause');
  private readonly pauseResume = el<HTMLButtonElement>('pause-resume');
  private readonly pauseBackdrop = el<HTMLDivElement>('pause-backdrop');
  private readonly pauseSkyRow = el<HTMLLIElement>('pause-sky-row');
  private readonly pauseMute = el<HTMLButtonElement>('pause-mute');
  private readonly pauseVol = el<HTMLInputElement>('pause-vol');
  private readonly pauseVolVal = el<HTMLElement>('pause-vol-val');
  private readonly pauseQualityBtns = [...this.pause.querySelectorAll<HTMLButtonElement>('#pause-quality .seg-btn')];
  private readonly pauseHalls = [...this.pause.querySelectorAll<HTMLButtonElement>('.hall')];

  private readonly debug = el<HTMLPreElement>('debug');

  private enterHandler: (() => void) | null = null;
  private resumeHandler: (() => void) | null = null;
  private controls: UIControlsBinding | null = null;
  private progress = 0;
  private introRemoved = false;

  constructor() {
    // Take over seamlessly from the inline pre-boot progress heartbeat so progress never jumps backwards.
    const preboot = (window as unknown as { __meridianBoot?: { takeover(): number } }).__meridianBoot;
    if (preboot) this.progress = Math.max(this.progress, preboot.takeover());

    this.enterBtn.disabled = true;
    this.enterBtn.addEventListener('click', () => this.fire());
    this.introRetry.addEventListener('click', () => window.location.reload());

    // Edition buttons on both Intro and Pause spines
    this.wireHallButtons(this.introHalls);
    this.wireHallButtons(this.pauseHalls);

    // Pause resume triggers
    this.pauseResume.addEventListener('click', () => this.resumeHandler?.());
    this.pauseBackdrop.addEventListener('click', () => this.resumeHandler?.());

    // Utility controls (bound once engine audio & quality exist)
    this.introSoundBtn.addEventListener('click', () => {
      if (!this.controls) return;
      this.controls.setMuted(!this.controls.getMuted());
      this.syncControls();
    });
    this.introQualityBtn.addEventListener('click', () => {
      if (!this.controls) return;
      const idx = QUALITY_ORDER.indexOf(this.controls.getQualityTier());
      const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]!;
      this.controls.setQualityTier(next);
      this.syncControls();
    });
    this.pauseMute.addEventListener('click', () => {
      if (!this.controls) return;
      const nextMuted = !this.controls.getMuted();
      this.controls.setMuted(nextMuted);
      if (!nextMuted && this.controls.getVolume() <= 0.01) this.controls.setVolume(0.75);
      this.syncControls();
    });
    this.pauseVol.addEventListener('input', () => {
      if (!this.controls) return;
      const v = Number(this.pauseVol.value) / 100;
      this.controls.setVolume(v);
      this.controls.setMuted(v <= 0.001);
      this.syncControls();
    });
    for (const btn of this.pauseQualityBtns) {
      btn.addEventListener('click', () => {
        if (!this.controls) return;
        const tier = btn.dataset.tier as QualityTier | undefined;
        if (!tier) return;
        this.controls.setQualityTier(tier);
        this.syncControls();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (this.introRemoved || !this.enterHandler) return;
      if (e.code !== 'Enter' && e.code !== 'Space') return;
      const active = document.activeElement as HTMLElement | null;
      // Let focused buttons/inputs handle their own Enter / Space activation naturally.
      if (active && active !== document.body && active.closest('#intro button, #intro input')) return;
      e.preventDefault();
      this.fire();
    });
  }

  private wireHallButtons(buttons: HTMLButtonElement[]): void {
    for (const b of buttons) {
      const id = b.dataset.hall as HallVersion | undefined;
      const active = id === hallVersion;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      this.setHallState(b, active ? '' : 'Switch');
      b.addEventListener('click', () => {
        if (!id || id === hallVersion) return;
        this.switchTo(b, id);
      });
    }
  }

  private setHallState(b: HTMLButtonElement, text: string, busy = false): void {
    const s = b.querySelector('.state');
    if (s) s.textContent = text;
    if (busy) b.dataset.busy = '1';
    else delete b.dataset.busy;
  }

  /** Only one hall is ever built per page load: reload cleanly with the chosen edition, preserving URL params. */
  private switchTo(clicked: HTMLButtonElement, target: HallVersion): void {
    this.enterHandler = null;
    this.resumeHandler = null;
    this.enterBtn.disabled = true;
    for (const h of [...this.introHalls, ...this.pauseHalls]) h.disabled = true;
    this.setHallState(clicked, 'Opening…', true);
    window.location.replace(hallUrl(window.location.href, target));
  }

  /** Connect live Sound and Quality controllers once created in boot(). */
  bindControls(binding: UIControlsBinding): void {
    this.controls = binding;
    this.syncControls();
  }

  /** Reveal the N-key sky control in the Pause menu only after the visitor naturally enters Meridian Deep. */
  unlockDeepSkyControl(): void {
    this.pauseSkyRow.hidden = false;
  }

  private syncControls(): void {
    if (!this.controls) return;
    const muted = this.controls.getMuted();
    const volPct = Math.round(this.controls.getVolume() * 100);
    const soundOn = !muted && volPct > 0;
    const tier = this.controls.getQualityTier();

    this.introSoundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    this.introSoundVal.textContent = soundOn ? 'On' : 'Off';
    this.introQualityVal.textContent = QUALITY_LABEL[tier];

    this.pauseMute.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    this.pauseMute.textContent = soundOn ? 'On' : 'Muted';
    this.pauseVol.value = String(soundOn ? volPct : 0);
    this.pauseVolVal.textContent = `${soundOn ? volPct : 0}%`;

    for (const btn of this.pauseQualityBtns) {
      btn.setAttribute('aria-pressed', btn.dataset.tier === tier ? 'true' : 'false');
    }
  }

  /**
   * Loading progress 0..1 as boot reports it (textures fill the first 0.8, the slow lighting work sits above 0.95). Weighted and
   * captioned here for the eye only; the bar never moves backwards.
   */
  setProgress(p: number): void {
    const [shown, stage] = describeProgress(p);
    this.progress = Math.max(this.progress, shown);
    const axis = window.innerWidth < 768 ? 'X' : 'Y'; // the meridian line: down the margin, or along the sheet's top
    this.loaderFill.style.transform = `scale${axis}(${Math.max(0.02, this.progress).toFixed(4)})`;
    this.loaderPct.textContent = `${Math.round(this.progress * 100)}%`;
    this.loaderStage.textContent = stage;
  }

  /** Loading complete: lift the curtain over the live sunlit Grand Hall and unlock Enter Terminal. */
  ready(onEnter: () => void): void {
    this.enterHandler = onEnter;
    this.setProgress(1);
    this.intro.classList.add('ready');
    this.enterBtn.disabled = false;
    // Focus the dialog, not the button: Enter still enters, Tab reaches the button first, and no focus ring greets a mouse visitor.
    this.intro.focus({ preventScroll: true });
  }

  showError(message: string): void {
    this.introFailMsg.textContent = message;
    this.introFail.hidden = false;
  }

  private fire(): void {
    const h = this.enterHandler;
    if (!h) return;
    this.enterHandler = null;
    h();
  }

  /** Smooth asymmetric exit of the Left Meridian Spine into live exploration. */
  fadeIn(): Promise<void> {
    this.intro.classList.add('entering');
    return new Promise((resolve) => {
      window.setTimeout(() => {
        this.introRemoved = true;
        this.intro.remove();
        resolve();
      }, 480);
    });
  }

  /** Skip the intro instantly (`&autostart=1`). */
  skipIntro(): void {
    this.introRemoved = true;
    this.intro.remove();
  }

  showPause(show: boolean, onResume?: () => void): void {
    this.resumeHandler = show && onResume ? onResume : null;
    if (show) this.syncControls();
    this.pause.classList.toggle('show', show);
  }

  enableDebug(): void {
    this.debug.classList.add('show');
  }

  updateDebug(s: DebugStats): void {
    this.debug.textContent =
      `fps        ${s.fps.toFixed(0).padStart(4)}\n` +
      `frame ms   ${s.frameMs.toFixed(1).padStart(6)}\n` +
      `draw calls ${String(s.drawCalls).padStart(6)}\n` +
      `triangles  ${s.triangles.toLocaleString('en-US').padStart(10)}\n` +
      `geometries ${String(s.geometries).padStart(6)}\n` +
      `textures   ${String(s.textures).padStart(6)}  (~${s.textureMB.toFixed(0)} MB est.)\n` +
      `pixelRatio ${s.pixelRatio.toFixed(2).padStart(6)}\n` +
      `quality    ${s.tier}`;
  }
}
