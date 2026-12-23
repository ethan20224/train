/**
 * Intro / pause / debug overlays (markup lives in index.html).
 *  - Intro: black, title, thin gold progress line, and the two halls to choose from. The one this page is loading becomes "Click to enter"
 *    (-> 2 s fade from black); choosing the other reloads the page with it (core/hallVersion.ts).
 *  - Pause: shown when pointer lock is released after entering (Esc); click resumes.
 *  - Debug (`&debug=1`): fps, frame ms, draw calls, triangles, geometries/textures, pixel ratio, tier.
 */

import { hallUrl, hallVersion, type HallVersion } from '../core/hallVersion';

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

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing from index.html`);
  return e as T;
}

export class UI {
  private readonly intro = el<HTMLDivElement>('intro');
  private readonly bar = el<HTMLElement>('intro').querySelector<HTMLElement>('.rule i');
  private readonly halls = [...el<HTMLElement>('intro').querySelectorAll<HTMLButtonElement>('.hall')];
  /** The hall this page is loading: the button that enters. */
  private readonly prompt = this.halls.find((b) => b.dataset.hall === hallVersion);
  private readonly pause = el<HTMLDivElement>('pause');
  private readonly debug = el<HTMLPreElement>('debug');
  private enterHandler: (() => void) | null = null;

  constructor() {
    if (!this.bar || !this.prompt) throw new Error('intro markup incomplete');
    this.prompt.classList.add('prompt');
    this.prompt.disabled = true;
    for (const b of this.halls) {
      this.setState(b, b === this.prompt ? 'Preparing' : 'Click to switch');
      b.addEventListener('click', () => (b === this.prompt ? this.fire() : this.switchTo(b)));
    }
    window.addEventListener('keydown', (e) => {
      // a focused hall button answers these keys itself
      if ((e.code === 'Enter' || e.code === 'Space') && !this.halls.includes(document.activeElement as HTMLButtonElement)) this.fire();
    });
  }

  private setState(b: HTMLButtonElement, text: string): void {
    const s = b.querySelector('.state');
    if (s) s.textContent = text;
  }

  /** Only one hall is ever built: load the page again with the other one. */
  private switchTo(b: HTMLButtonElement): void {
    this.enterHandler = null;
    for (const h of this.halls) h.disabled = true;
    this.setState(b, 'Opening');
    window.location.replace(hallUrl(window.location.href, b.dataset.hall as HallVersion));
  }

  /** 0..1 while loading. */
  setProgress(p: number): void {
    if (this.bar) this.bar.style.transform = `scaleX(${Math.min(1, Math.max(0, p))})`;
  }

  /** Loading done: the loaded hall's button says "Click to enter". `onEnter` runs inside the user gesture (click / key). */
  ready(onEnter: () => void): void {
    this.enterHandler = onEnter;
    this.setProgress(1);
    this.intro.classList.add('ready');
    if (this.prompt) {
      this.prompt.disabled = false;
      this.setState(this.prompt, 'Click to enter');
    }
    this.prompt?.focus({ preventScroll: true });
  }

  showError(message: string): void {
    const p = document.createElement('div');
    p.className = 'fail';
    p.textContent = message;
    this.intro.querySelector('.content')?.appendChild(p);
  }

  private fire(): void {
    const h = this.enterHandler;
    if (!h) return;
    this.enterHandler = null;
    h();
  }

  /** Start the 2 s fade from black; resolves when it is done and removes the overlay. */
  fadeIn(): Promise<void> {
    this.intro.classList.add('entering');
    return new Promise((resolve) => {
      window.setTimeout(() => {
        this.intro.remove();
        resolve();
      }, 2050);
    });
  }

  /** Skip the intro instantly (`&autostart=1`). */
  skipIntro(): void {
    this.intro.remove();
  }

  showPause(show: boolean, onResume?: () => void): void {
    this.pause.classList.toggle('show', show);
    this.pause.onclick = show && onResume ? onResume : null;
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
