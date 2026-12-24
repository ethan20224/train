import * as THREE from 'three';
import { PORTALS, SHELTER } from '../../../layoutMetro';
import { shelterAmber, shelterSeal } from '../../../lighting/looks';
import type { ShelterSound } from '../../../audio/shelterAudio';
import { createDrill, type DrillPhase } from '../../../metro/drill';
import type { Timetable } from '../../../metro/timetable';
import type { MetroMaterials } from '../materials';
import type { CavernShellBuild } from '../shell';
import { buildBlastDoors } from './blastDoors';
import { citadelVoices } from './citadel/voice';
import { mouthClosed01, shelter } from './control';
import { installDayKey } from './daylight/key';
import { buildGallery } from './gallery';
import { buildHiddenWall } from './hiddenWall';
import { roomEnvironment } from './light';
import { RADIO, VILLAGE } from './plan';
import { createRefuge, type Refuge } from './refuge';
import { buildSeal, type SealView } from './seal';
import { buildTunnel } from './tunnel';
import { SD, WR } from './wings/plan';
import { wingDoors } from './wings/state';

/**
 * The shelter (spec 7.10), wired: the drill on simulation time, the doors people meet on real time (control.ts), and everything seen or heard
 * of either. The refuge itself exists only while somebody is near it (refuge.ts), so an undiscovered shelter costs a few dozen triangles.
 */
export interface ShelterBuild {
  /** Parts in the cavern (inside metroDeep). */
  deep: THREE.Group;
  /** Tunnel, gallery and refuge: outside metroDeep, which is not drawn while the player is shut in by rock (`refuge.enclosed`). */
  old: THREE.Group;
  refuge: Refuge;
  /** Closures, hand-worked doors and the escape stair (seal/): outside metroDeep and metroVoid, both sides see them. */
  seal: SealView;
  /** The camera is shut in by rock, in the refuge or in the escape stair: nothing of the cavern or the shaft can be seen. */
  readonly enclosed: boolean;
  deepMaterials: THREE.Material[];
  /** One simulation step, after the timetable's. */
  step(dt: number): void;
  /** Once per displayed frame (real time). */
  frame(dt: number, camera: THREE.PerspectiveCamera): void;
  sound(): ShelterSound;
  /** Run the timetable and drill forward to `phase`, everything settled (fixed-camera stills). */
  stage(phase: DrillPhase, inGallery: boolean): void;
  snapshot(): object;
}

export function buildShelter(renderer: THREE.WebGLRenderer, kit: MetroMaterials, shell: Pick<CavernShellBuild, 'hidden' | 'limestone'>, timetable: Timetable, skyPlug: () => THREE.Object3D | undefined = () => undefined): ShelterBuild {
  const drill = createDrill(timetable, shelter.seal.clear);
  shelter.attach(drill);
  const envOld = roomEnvironment(renderer, 'old'), envNew = roomEnvironment(renderer, 'new');
  const blast = buildBlastDoors(shell.limestone);
  const wall = buildHiddenWall(shell.hidden, shell.limestone, blast.deepMaterials[0] as THREE.MeshStandardMaterial, envNew);
  const refuge = createRefuge(renderer, roomEnvironment(renderer, 'refuge'));
  const seal = buildSeal(renderer, { old: envOld, bright: envNew }, skyPlug);
  const tunnel = buildTunnel(renderer, envOld), gallery = buildGallery(renderer, envOld);
  const deep = new THREE.Group(), old = new THREE.Group();
  deep.name = 'metroShelter'; old.name = 'metroShelterOld';
  deep.add(blast.group, wall.group);
  old.add(tunnel.group, gallery.group, refuge.group, refuge.warm);
  for (const g of [tunnel.group, gallery.group]) { g.visible = false; g.traverse((o) => { o.userData.warmupVisible = true; o.userData.noCapture = true; }); }

  // the station's own light lines go amber with the look
  const strips = [kit.deep.emissive.warmStrip, kit.deep.emissive.coveStrip, kit.deep.emissive.coolRing].map((m) => ({ m, base: m.color.clone() }));
  const amberLine = new THREE.Color(1, 0.46, 0.12);
  let stripAmber = 0;
  const tintStrips = (a: number): void => {
    if (a === stripAmber) return;
    stripAmber = a;
    for (const { m, base } of strips) { const p = Math.max(base.r, base.g, base.b); m.color.setRGB(amberLine.r * p, amberLine.g * p, amberLine.b * p).lerp(base, 1 - a).multiplyScalar(1 - 0.25 * a); }
  };

  if (VILLAGE) installDayKey();
  const tune = async (): Promise<AudioBuffer> => (await import('./lodge/tune')).renderTune();
  const totals = { bolts: 0, flaps: 0, pulls: 0 };
  let blastMove = 0, panelMove = 0, prev = shelter.state, wasEngaged = false, prevDoor = 0, shut = 0, radio = 0;
  /** Under the middle car of the evacuation train: where its engine is heard. */
  const engine = [SD.track, WR.siding.y - 0.4, (WR.siding.z0 + WR.siding.z1) / 2] as const;
  const clack = (): void => { totals.flaps++; };
  const syncParked = (): void => {
    const s = timetable.drillState(), ts = timetable.trains();
    for (const line of ['meridian', 'vesper', 'halcyon'] as const) shelter.parked[line] = s.on && ts.some((t) => t.id === s.parked[line] && t.phase === 'stopped' && t.doors01 >= 0.999) ? 1 : 0;
  };
  const Z_OLD = SHELTER.gallery.zMin - 0.9;
  const visibility = (cam: THREE.Vector3): void => {
    const inOld = cam.z > Z_OLD && cam.z < 170 && cam.y < SHELTER.mouth[1] + 4 && cam.y > SHELTER.gallery.y - 1 && cam.x > -10 && cam.x < 13;
    tunnel.group.visible = inOld || (shelter.ghostLink && cam.z > 140 && cam.y > -13 && cam.y < 0);
    gallery.group.visible = (inOld && cam.y < SHELTER.gallery.y + 9) || shelter.visor01 > 0;
  };
  const size = new THREE.Vector2();
  const show = (dt: number, camera: THREE.PerspectiveCamera): void => {
    const s = shelter.state;
    shelterAmber.value = s.amber01;
    shelterSeal.dark = Math.min(1, Math.max(0, (s.skyIris01 - 0.3) / 0.65)); shelterSeal.lamps = s.lamps01;
    tintStrips(s.amber01);
    blast.update(s.blastDoors01);
    wall.update(shelter.door01, shelter.stair01, shelter.visor01, s.lockers01, s.amber01, camera.position);
    visibility(camera.position);
    refuge.update(dt, camera, renderer.getDrawingBufferSize(size).y);
    seal.update(dt, camera, size.y);
    gallery.update(dt, clack);
    tunnel.update();
  };

  return {
    deep, old, refuge, seal,
    get enclosed() { return refuge.enclosed || seal.enclosed; },
    deepMaterials: [...blast.deepMaterials, ...wall.deepMaterials],
    step(dt) { drill.update(dt); shelter.sync(); syncParked(); },
    frame(dt, camera) {
      const s = shelter.state, k = 1 - Math.exp(-dt / 0.15);
      if (shelter.engaged !== wasEngaged) { wasEngaged = shelter.engaged; totals.pulls++; }
      const n = PORTALS.reduce((c, _, i) => c + (mouthClosed01(i, s.blastDoors01) >= 1 ? 1 : 0), 0);
      if (n > shut || (n < shut && n % 4 === 0)) totals.bolts++;
      if ((s.hiddenDoors01 === 1) !== (prev.hiddenDoors01 === 1)) totals.bolts++;
      shut = n;
      blastMove += ((s.blastDoors01 !== prev.blastDoors01 ? 1 : 0) - blastMove) * k;
      panelMove += ((s.lockers01 !== prev.lockers01 || shelter.door01 !== prevDoor ? 1 : 0) - panelMove) * k;
      prev = s; prevDoor = shelter.door01;
      show(dt, camera);
      if (VILLAGE) { // the radio: heard on the street, faint through a door, gone beyond
        const at = refuge.place, d = Math.hypot(camera.position.x - RADIO[0], camera.position.y - RADIO[1], camera.position.z - RADIO[2]), near = Math.min(1, Math.max(0, (20 - d) / 14));
        radio = at && shelter.built ? near * near * (3 - 2 * near) * (at === 'spine' ? 1 : at === 'cross' ? 0.6 : 0.22) : 0;
      }
    },
    sound: () => ({ ...(VILLAGE ? { radio: { at: RADIO, level: radio, tune }, voices: citadelVoices } : {}), engine: { at: engine, level: refuge.place === 'siding' || refuge.place === 'passage' ? wingDoors.train01 : refuge.place === 'tower' ? 0.25 * wingDoors.train01 : 0 }, horn01: shelter.state.horn01, blastMove, panelMove, fans01: Math.max(shelter.state.lockers01, 0.8 * shelter.state.air01), ...totals, ...seal.sound() }),
    stage(phase, inGallery) {
      shelter.seal.force(true);
      if (phase !== 'idle' && shelter.state.phase !== phase) { // staged twice, the lever would go back up
        shelter.toggle();
        for (let i = 0; i < 9000 && shelter.state.phase !== phase; i++) { timetable.update(0.05); this.step(0.05); }
      }
      shelter.settle(inGallery);
      shelter.seal.force(false);
      wasEngaged = shelter.engaged; prev = shelter.state; prevDoor = shelter.door01;
      gallery.settle();
    },
    snapshot: () => ({ ...shelter.state, door01: shelter.door01, visor01: shelter.visor01, lever01: shelter.lever01, parked: { ...shelter.parked }, flaps: gallery.board.flaps(), ghostLink: shelter.ghostLink, refuge: refuge.snapshot(), seal: seal.snapshot(), radio }),
  };
}
