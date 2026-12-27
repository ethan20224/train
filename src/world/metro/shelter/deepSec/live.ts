import * as THREE from 'three';
import { handAt } from '../citadel/geo';
import { chamberSignalAt, scannerEyeAt, type ChamberDoorId, type ChamberDoorSpec, type ChamberSpec } from './config';
import { deepSec as D, type Lamp } from './state';

/**
 * Runtime animator for the Deep Way verification chambers and disguised flush armoured bypass corridors:
 * - Moves door leaves (smooth slide for steel bulkhead doors; push-in-then-slide for disguised flush vault slabs).
 * - Updates instanced red/amber/green signal jewels (and tiny tunnel-facing status pins on disguised bypasses).
 * - Animates the Human Check glowing eye-lens, sweeping light beam, dynamic canvas readout, and Warm/Pulse dial needles.
 * - Cleanly disposes all allocated GPU resources.
 */

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};

type C3 = [number, number, number];
const SIG_ON: Readonly<Record<Lamp, C3>> = {
  red: [2.6, 0.16, 0.08],
  amber: [2.4, 1.0, 0.12],
  green: [0.3, 2.0, 0.42],
};
const SIG_OFF: Readonly<Record<Lamp, C3>> = {
  red: [0.09, 0.012, 0.008],
  amber: [0.085, 0.04, 0.008],
  green: [0.012, 0.06, 0.016],
};
const FONT = '"Gill Sans", "Avenir Next", "Helvetica Neue", sans-serif';

export interface DoorLeafPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ry: number;
}

/**
 * Computes world position and Y rotation for a chamber door leaf.
 * Local `+z` faces inside the chamber, `-z` faces out to the tunnel.
 * - Steel bulkhead doors (`vcStart`, `vcMid`) slide smoothly inside the 0.30 m wall pocket.
 * - Disguised bypass vault slabs (`bpDw1`, `bpDw2`, `bpGarden`) push inward 0.11 m (`open01: 0..0.24`), then slide sideways (`open01: 0.20..1.0`).
 */
export function chamberLeafPose(spec: ChamberSpec, d: ChamberDoorSpec, open01: number): DoorLeafPose {
  const o = clamp01(open01);
  const ry = Math.atan2(d.insideSign * (d.axis === 'x' ? 1 : 0), d.insideSign * (d.axis === 'z' ? 1 : 0));

  let nCoord: number;
  let slide: number;
  if (spec.kind === 'bypass') {
    const tunFace = d.insideSign > 0 ? d.p0 : d.p1;
    const push = smooth(o / 0.24) * 0.11;
    nCoord = tunFace + d.insideSign * (0.07 + push);
    slide = smooth((o - 0.2) / 0.8) * (d.w + 0.04) * d.slideSign;
  } else {
    nCoord = (d.p0 + d.p1) / 2;
    slide = smooth(o) * (d.w - 0.04) * d.slideSign;
  }

  return d.axis === 'x'
    ? { x: nCoord, y: spec.y, z: d.at + slide, ry }
    : { x: d.at + slide, y: spec.y, z: nCoord, ry };
}

function makeReadoutCanvas(compact: boolean): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  draw(stateKey: string, scanOn: boolean, scan01: number, scanDone: boolean, closing: boolean): void;
} {
  const w = compact ? 512 : 576;
  const h = 112;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const draw = (_key: string, scanOn: boolean, scan01: number, scanDone: boolean, closing: boolean): void => {
    ctx.fillStyle = '#0d0c09';
    ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    if (!scanOn && !scanDone) {
      ctx.fillStyle = closing ? '#f0b85a' : '#e0a951';
      ctx.font = `600 ${Math.round(h * 0.31)}px ${FONT}`;
      ctx.fillText(closing ? 'SEALING DOOR · HOLD STILL' : 'READY · PRESS E', w / 2, h * 0.52, w * 0.92);
      tex.needsUpdate = true;
      return;
    }

    const checks: ReadonlyArray<readonly [string, boolean]> = [
      ['WARM', scanDone || scan01 > 0.16],
      ['BREATHING', scanDone || scan01 > 0.36],
      ['PULSE 72', scanDone || scan01 > 0.56],
      ['PUPILS REACT', scanDone || scan01 > 0.76],
    ];
    const colW = w / 4;
    ctx.font = `600 ${Math.round(h * 0.19)}px ${FONT}`;
    checks.forEach(([label, lit], i) => {
      ctx.fillStyle = lit ? '#ffc870' : '#3a3022';
      ctx.fillText(label, colW * (i + 0.5), h * 0.32, colW * 0.94);
    });

    ctx.font = `700 ${Math.round(h * 0.3)}px ${FONT}`;
    if (scanDone) {
      ctx.fillStyle = '#7fe089';
      ctx.fillText('— HUMAN —', w / 2, h * 0.72, w * 0.9);
    } else {
      ctx.fillStyle = '#d49a45';
      ctx.fillText('CHECKING...', w / 2, h * 0.72, w * 0.9);
    }
    tex.needsUpdate = true;
  };

  draw('init', false, 0, false, false);
  return { canvas, ctx, tex, draw };
}

function makeEyeDisc(radius: number): THREE.BufferGeometry {
  const q = new THREE.CircleGeometry(radius, 36);
  const p = q.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = Math.hypot(p.getX(i), p.getY(i)) / radius;
    const v = 1 - 0.6 * k * k;
    col[i * 3] = v;
    col[i * 3 + 1] = v;
    col[i * 3 + 2] = v;
  }
  q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return q;
}

function makeSweepSheet(): THREE.BufferGeometry {
  const sheet = new THREE.BufferGeometry();
  const pos: number[] = [], col: number[] = [];
  const n = 16, m = 6;
  const pushV = (i: number, j: number): void => {
    const u = i / n - 0.5;
    const l = 0.04 + (1.35 * j) / m;
    const a = u * 1.1;
    const k = (1 - (2 * u) ** 2) ** 1.5 * (1 - j / m) ** 1.6 * 0.32;
    pos.push(l * Math.sin(a), 0, l * Math.cos(a));
    col.push(k, k * 0.72, k * 0.4);
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      pushV(i, j); pushV(i, j + 1); pushV(i + 1, j + 1);
      pushV(i, j); pushV(i + 1, j + 1); pushV(i + 1, j);
    }
  }
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sheet.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return sheet;
}

const matAt = (x: number, y: number, z: number, ry = 0): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);

/** Hidden tiny stand-ins matching every material program created in `createChamberLive` so shaders compile once at boot. */
export function warmChambers(): THREE.Object3D[] {
  const quad = (): THREE.BufferGeometry => new THREE.PlaneGeometry(0.001, 0.001);
  const colored = (): THREE.BufferGeometry => {
    const g = quad();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
    return g;
  };
  const identity = new THREE.Matrix4();

  const signals = new THREE.InstancedMesh(quad(), new THREE.MeshBasicMaterial({ name: 'deepSecWarmSignals', side: THREE.DoubleSide, fog: false }), 1);
  signals.setMatrixAt(0, identity);
  signals.setColorAt(0, new THREE.Color(1, 1, 1));

  const needles = new THREE.InstancedMesh(quad(), new THREE.MeshBasicMaterial({ name: 'deepSecWarmNeedles', color: 0x090705, fog: false }), 1);
  needles.setMatrixAt(0, identity);

  const eye = new THREE.Mesh(colored(), new THREE.MeshBasicMaterial({ name: 'deepSecWarmEye', vertexColors: true, side: THREE.DoubleSide, fog: false }));

  const beam = new THREE.Mesh(
    colored(),
    new THREE.MeshBasicMaterial({
      name: 'deepSecWarmBeam',
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    }),
  );

  const dot = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  dot.colorSpace = THREE.SRGBColorSpace;
  dot.needsUpdate = true;
  const readout = new THREE.Mesh(quad(), new THREE.MeshBasicMaterial({ name: 'deepSecWarmReadout', map: dot, fog: false, toneMapped: false }));

  return [signals, needles, eye, beam, readout];
}

export interface ChamberLiveOptions {
  group: THREE.Group;
  chambers: readonly ChamberSpec[];
  leafOf: (doorId: ChamberDoorId) => THREE.Object3D | undefined;
}

export interface ChamberLive {
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export function createChamberLive(opts: ChamberLiveOptions): ChamberLive {
  const { group, chambers, leafOf } = opts;
  const made: Array<{ dispose(): void }> = [];
  const added: THREE.Object3D[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { made.push(x); return x; };
  const add = <T extends THREE.Object3D>(o: T, name: string, order = 0): T => {
    o.name = name;
    o.renderOrder = order;
    group.add(o);
    added.push(o);
    return o;
  };

  // ---- signals (3-jewel housings + tiny single status pin on disguised bypass outer walls) ----
  interface JewelSpot { doorId: ChamberDoorId; lamp: Lamp; x: number; y: number; z: number; ry: number; pin: boolean }
  const spots: JewelSpot[] = [];
  for (const ch of chambers) {
    for (const d of [ch.doors.a, ch.doors.b]) {
      for (const face of ['in', 'out'] as const) {
        const s = chamberSignalAt(d, face);
        const ry = Math.atan2(s.nx, s.nz);
        if (ch.kind === 'bypass' && face === 'out') {
          spots.push({ doorId: d.id, lamp: 'red', x: s.x + s.nx * 0.015, y: s.y + 0.08, z: s.z + s.nz * 0.015, ry, pin: true });
        } else {
          (['red', 'amber', 'green'] as const).forEach((lamp, i) => {
            spots.push({ doorId: d.id, lamp, x: s.x + s.nx * 0.056, y: s.y + 0.14 - 0.14 * i, z: s.z + s.nz * 0.056, ry, pin: false });
          });
        }
      }
    }
  }

  const jewelGeo = keep(new THREE.SphereGeometry(0.036, 12, 8).scale(1, 1, 0.55));
  const jCount = spots.length;
  const jColor = new Float32Array(jCount * 3).fill(1);
  void jColor;
  const jewelMat = keep(new THREE.MeshBasicMaterial({ name: 'deepSecSignals', side: THREE.DoubleSide, fog: false }));
  const jewels = add(new THREE.InstancedMesh(jewelGeo, jewelMat, Math.max(1, jCount)), 'deepSecSignals', 4);
  const tmpColor = new THREE.Color();
  const tmpMat = new THREE.Matrix4();
  const tmpScale = new THREE.Matrix4();
  spots.forEach((sp, i) => {
    const sc = sp.pin ? 0.44 : 1;
    jewels.setMatrixAt(i, tmpMat.copy(matAt(sp.x, sp.y, sp.z, sp.ry)).multiply(tmpScale.makeScale(sc, sc, sc)));
    jewels.setColorAt(i, tmpColor.setRGB(...SIG_OFF[sp.lamp]));
  });
  jewels.computeBoundingSphere();

  // ---- dial needles (WARM & PULSE per chamber) ----
  const needleGeo = keep(new THREE.BoxGeometry(0.9, 0.055, 0.03).translate(0.27, 0, 0));
  const needleMat = keep(new THREE.MeshBasicMaterial({ name: 'deepSecNeedles', color: 0x090705, fog: false }));
  const needles = add(new THREE.InstancedMesh(needleGeo, needleMat, Math.max(1, chambers.length * 2)), 'deepSecNeedles', 5);
  needles.frustumCulled = false;

  // ---- per-chamber eye lens, sweep beam, and crisp dynamic canvas readout ----
  const sweepGeo = keep(makeSweepSheet());
  const beamMat = keep(new THREE.MeshBasicMaterial({
    name: 'deepSecBeam',
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
  }));
  beamMat.color.setScalar(2.0);

  const eyeUnits = chambers.map((ch) => {
    const compact = ch.kind === 'bypass';
    const rScale = compact ? 0.82 : 0.94;
    const eye = scannerEyeAt(ch);
    const lensMat = keep(new THREE.MeshBasicMaterial({ name: `deepSecEye_${ch.id}`, vertexColors: true, side: THREE.DoubleSide, fog: false }));
    const lensGeo = keep(makeEyeDisc(0.095 * rScale));
    const lens = add(new THREE.Mesh(lensGeo, lensMat), `deepSecEye_${ch.id}`, 3);
    lens.position.set(eye.x + eye.nx * 0.044, eye.y, eye.z + eye.nz * 0.044);
    lens.rotation.y = eye.ry;

    const beam = add(new THREE.Mesh(sweepGeo, beamMat), `deepSecBeam_${ch.id}`, 12);
    beam.position.set(eye.x + eye.nx * 0.06, eye.y, eye.z + eye.nz * 0.06);
    beam.visible = false;

    const readout = makeReadoutCanvas(compact);
    keep(readout.tex);
    const rW = compact ? 0.84 : 0.92;
    const rH = 0.16;
    const rY = ch.y + (compact ? 1.04 : 1.09);
    const rGeo = keep(new THREE.PlaneGeometry(rW, rH));
    const rMat = keep(new THREE.MeshBasicMaterial({ name: `deepSecReadout_${ch.id}`, map: readout.tex, fog: false, toneMapped: false }));
    const rMesh = add(new THREE.Mesh(rGeo, rMat), `deepSecReadout_${ch.id}`, 6);
    rMesh.position.set(eye.x + eye.nx * 0.02, rY, eye.z + eye.nz * 0.02);
    rMesh.rotation.y = eye.ry;

    return {
      ch,
      eye,
      lensMat,
      beam,
      readout,
      lastKey: '',
      warmHold: 0.12,
      pulseHold: 0.08,
      lastWarm: 0.12,
      lastPulse: 0.08,
    };
  });

  const lastLamp = new Map<ChamberDoorId, Lamp>();
  const lastOpen01 = new Map<ChamberDoorId, number>();
  let needlesReady = false;
  const rz = new THREE.Matrix4();
  const scM = new THREE.Matrix4();

  return {
    update(dt, elapsed) {
      const k = (tau: number): number => (dt > 0 ? 1 - Math.exp(-dt / tau) : 1);

      // Update moving door leaves & collect lamp changes
      let sigDirty = false;
      for (const ch of chambers) {
        for (const d of [ch.doors.a, ch.doors.b]) {
          const stDoor = D.doors[d.id];
          const leaf = leafOf(d.id);
          if (leaf && lastOpen01.get(d.id) !== stDoor.open01) {
            lastOpen01.set(d.id, stDoor.open01);
            const pose = chamberLeafPose(ch, d, stDoor.open01);
            leaf.position.set(pose.x, pose.y, pose.z);
            leaf.rotation.set(0, pose.ry, 0);
          }
          if (lastLamp.get(d.id) !== stDoor.lamp) {
            lastLamp.set(d.id, stDoor.lamp);
            sigDirty = true;
          }
        }
      }

      if (sigDirty) {
        spots.forEach((sp, i) => {
          const lamp = D.doors[sp.doorId].lamp;
          if (sp.pin) {
            const [r, g, b]: C3 = lamp === 'red' ? [1.1, 0.16, 0.08] : lamp === 'amber' ? [2.2, 1.0, 0.14] : [0.35, 1.9, 0.45];
            jewels.setColorAt(i, tmpColor.setRGB(r, g, b));
          } else {
            jewels.setColorAt(i, tmpColor.setRGB(...(sp.lamp === lamp ? SIG_ON : SIG_OFF)[sp.lamp]));
          }
        });
        if (jewels.instanceColor) jewels.instanceColor.needsUpdate = true;
      }

      // Update scanner eyes, beams, readouts, and dial needles
      let needlesDirty = false;
      for (let i = 0; i < eyeUnits.length; i++) {
        const u = eyeUnits[i]!;
        const { ch, eye, lensMat, beam, readout } = u;
        const st = D.chambers[ch.id];
        const compact = ch.kind === 'bypass';
        const gY = ch.y + (compact ? 1.8 : 1.92);
        const gX = compact ? 0.39 : 0.45;
        const gRad = compact ? 0.075 : 0.086;
        const sideX = eye.nz; // local +x axis projected to world XZ when facing (nx, nz)
        const sideZ = -eye.nx;

        const t = st.scanOn ? st.scan01 : 0;
        const rest = 0.85 + 0.12 * Math.sin(elapsed * 1.15);
        const on = st.scanOn ? 1 : 0;
        const flash = on ? Math.exp(-(((t - 0.8) / 0.024) ** 2)) : 0;
        const beat = on && t > 0.36 ? Math.exp(-((((t * 3.0 * 1.2) % 1) / 0.12) ** 2)) : 0;
        lensMat.color.setRGB(
          (st.scanDone ? 0.85 : 1.85) * rest + 0.85 * on + 10 * flash + 0.65 * beat,
          (st.scanDone ? 1.75 : 1.05) * rest + 0.5 * on + 9.5 * flash + 0.3 * beat,
          (st.scanDone ? 0.72 : 0.42) * rest + 0.2 * on + 8.0 * flash,
        );

        beam.visible = st.scanOn && t < 0.72;
        if (beam.visible) {
          beam.rotation.order = 'YXZ';
          beam.rotation.y = eye.ry;
          beam.rotation.x = 0.06 + 0.46 * Math.sin(smooth(t / 0.72) * Math.PI * 3);
        }

        const closing = st.scanAsked && !st.scanOn && !st.scanDone;
        const step = st.scanDone ? 'done' : st.scanOn ? `scan${Math.floor(t * 10)}` : closing ? 'close' : 'idle';
        if (step !== u.lastKey) {
          u.lastKey = step;
          readout.draw(step, st.scanOn, st.scan01, st.scanDone, closing);
        }

        u.warmHold += ((st.scanOn ? 0.2 + 0.44 * smooth(t / 0.25) : st.scanDone ? 0.64 : 0.12) - u.warmHold) * k(0.28);
        u.pulseHold += ((st.scanOn && t > 0.36 ? 0.5 + 0.15 * Math.sin(t * 3.0 * 7.5) : st.scanDone ? 0.52 : 0.08) - u.pulseHold) * k(0.08);

        if (!needlesReady || Math.abs(u.warmHold - u.lastWarm) > 1e-4 || Math.abs(u.pulseHold - u.lastPulse) > 1e-4) {
          u.lastWarm = u.warmHold;
          u.lastPulse = u.pulseHold;
          needlesDirty = true;
          const base = i * 2;
          for (const [j, [sign, val]] of ([[-1, u.warmHold], [1, u.pulseHold]] as const).entries()) {
            const wx = eye.x + eye.nx * 0.017 + sideX * (sign * gX);
            const wz = eye.z + eye.nz * 0.017 + sideZ * (sign * gX);
            needles.setMatrixAt(
              base + j,
              tmpMat.copy(matAt(wx, gY, wz, eye.ry)).multiply(rz.makeRotationZ(handAt(val))).multiply(scM.makeScale(gRad, gRad, gRad)),
            );
          }
        }
      }
      if (needlesDirty) {
        needlesReady = true;
        needles.instanceMatrix.needsUpdate = true;
      }
    },

    dispose() {
      for (const o of added) o.removeFromParent();
      for (const m of made) m.dispose();
    },
  };
}
