import { WINGS } from '../../../../layoutMetro';
import { shelter } from '../control';
import { SD, VD, WR, wingState } from './plan';

/**
 * The two doors of the wings that are worked by hand, and the lamps of the evacuation train (pure: no three.js, no DOM). Real time, once per
 * displayed frame before the player moves, as control.ts.
 */
interface V3 { readonly x: number; readonly y: number; readonly z: number }
export const WING_TIMING = { vaultSec: 9.5, sidingSec: 3.4, trainSec: 5, reach: 3.2 } as const;
/** Shares of the vault's opening: the wheel turns, the bolts draw back, the leaf swings, the gangway comes down. */
export const VAULT_STEPS = { wheel: [0, 0.27], bolts: [0.2, 0.36], leaf: [0.34, 0.86], ramp: [0.84, 1] } as const;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v)), approach = (v: number, to: number, d: number): number => (v < to ? Math.min(to, v + d) : Math.max(to, v - d));
export const vaultPart = (part: keyof typeof VAULT_STEPS, t: number): number => { const [a, b] = VAULT_STEPS[part], q = clamp01((t - a) / (b - a)); return q * q * (3 - 2 * q); };
const POST: V3 = { x: VD.post[0], y: WR.foyer.y + 1.08, z: VD.post[1] }, F = WR.foyer.y, G = WR.passage.y, PZ = (WR.passage.z0 + WR.passage.z1) / 2;

export class WingDoors {
  /** 0 shut .. 1 open, linear in time. */
  vault01 = 0; siding01 = 0;
  /** The evacuation train's lamps and engine: 0 asleep .. 1 ready to go. */
  train01 = 0;
  vaultWanted = false; private sidingWanted = false;
  constructor() { wingState.vaultOpen = () => this.vault01 >= 1; wingState.sidingOpen = () => this.siding01 >= 0.9; }
  get sidingOpen(): boolean { return this.sidingWanted || shelter.engaged; }
  /** Somebody is on the gangway, in the round opening or where the leaf swings. */
  private inVaultDoor(p: V3): boolean { return p.x > 99.4 && p.x < WR.vault.x0 + 0.6 && Math.abs(p.z - VD.z) < 1.3 && p.y > F - 0.5 && p.y < F + 1.5; }
  private inSidingDoor(p: V3): boolean { return Math.abs(p.x - SD.doorX) < 1.1 && Math.abs(p.z - PZ) < 1.5 && Math.abs(p.y - G) < 1; }
  update(dt: number, p: V3): void {
    const t = Math.max(0, dt);
    if (this.vaultWanted || !this.inVaultDoor(p)) this.vault01 = approach(this.vault01, this.vaultWanted ? 1 : 0, t / WING_TIMING.vaultSec);
    if (this.sidingOpen || !this.inSidingDoor(p)) this.siding01 = approach(this.siding01, this.sidingOpen ? 1 : 0, t / WING_TIMING.sidingSec);
    this.train01 = approach(this.train01, shelter.engaged ? 1 : 0, t / WING_TIMING.trainSec);
  }
  /** What E would work for somebody at `feet` looking along `fwd`: the vault from its post or before its leaf (or from inside), the blast doors from either side. */
  aim(feet: V3, eye: V3, fwd: V3): 'vault' | 'siding' | null {
    const dot = (x: number, y: number, z: number): number => { const a = x - eye.x, b = y - eye.y, c = z - eye.z, l = Math.hypot(a, b, c) || 1; return (fwd.x * a + fwd.y * b + fwd.z * c) / l; };
    if (wingState.built.vault && feet.y > F - 0.6 && feet.y < F + 1.2 && feet.x > WR.foyer.x0 - 1 && feet.x < WR.vault.x0 + 3 && Math.abs(feet.z - VD.z) < 6) {
      const out = feet.x < WR.foyer.x1, near = Math.hypot(feet.x - POST.x, feet.z - POST.z) < 1.9;
      if (near && dot(POST.x, POST.y, POST.z) > 0.86) return 'vault';
      if (out && !this.inVaultDoor(feet) && this.vault01 < 1 && dot(WR.foyer.x1, F + VD.y, VD.z) > 0.9) return 'vault';
      if (!out && !this.inVaultDoor(feet) && Math.abs(feet.z - VD.z) < 2.4 && dot(WR.vault.x0 - 0.4, F + VD.y, VD.z) > 0.8) return 'vault';
    }
    if (wingState.built.siding && !shelter.engaged && Math.abs(feet.y - G) < 0.6 && Math.abs(feet.z - PZ) < 1.6 && Math.abs(feet.x - SD.doorX) < WING_TIMING.reach && !this.inSidingDoor(feet) && dot(SD.doorX, G + 1.4, PZ) > 0.8) return 'siding';
    return null;
  }
  work(door: 'vault' | 'siding', feet: V3): boolean {
    if (door === 'vault') { if (this.vaultWanted && this.inVaultDoor(feet)) return false; this.vaultWanted = !this.vaultWanted; } else this.sidingWanted = !this.sidingWanted;
    return true;
  }
  /** The refuge is empty and taken down: next time everything is shut again. */
  reset(): void { this.vaultWanted = this.sidingWanted = false; this.vault01 = this.siding01 = this.train01 = 0; }
  /** Fixed-camera stills. */
  stage(vault: number, siding: number): void { this.vaultWanted = vault > 0.5; this.vault01 = vault; this.sidingWanted = siding > 0.5; this.siding01 = siding; this.train01 = shelter.engaged ? 1 : 0; }
}
export const wingDoors = new WingDoors();
export const VAULT = WINGS.vaultDoor;
