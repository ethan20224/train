import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../core/types';
import { CROSSING, DISC, DISC_DETAIL as DD, OCULUS } from '../../layoutMetro';
import { excludeDirectionalLight } from '../../lighting/sunMask';
import { GeoBag, sweep, v3, type Frame, type P2 } from '../concourse/geo';
import { vertexGlow } from './glow';
import type { MetroMaterials } from './materials';
import { DISC_MACHINE } from './discGlass';
import { LIFT_DETAIL, bare, filleted, guideArm, mastFrame, rbox } from './megaLift';

/**
 * The Sinking Floor (spec §2.4): a round slab of the hall's own floor marble with an inlaid medallion echoing the kiosk floor,
 * a curved glass barrier with a slim brass cap and two sliding gate leaves (open toward the gangway only while docked), a polished
 * bronze bowl underneath with two rings of warm light, and four steel guide arms whose roller carriages run on the mega-lift masts. Local y = 0 is the walking surface; the group sits at world y = disc.y every displayed frame.
 * Geometry is built at world x / z so the marble's world-projected texture continues the hall floor when the disc is docked.
 * Also builds the Crossing-floor well gate (the same leaves and pilasters as the hall gangway, at the well rim).
 */

const { cx: CX, cz: CZ } = OCULUS;
const TAU = Math.PI * 2;
const SOUTH = Math.PI * 1.5;
const N = DD.segments;
const UP = v3(0, 1, 0);

/** Flat disc / annulus at height y with the shared 96-gon (exact shared vertices between neighbouring rings, so no cracks). */
function flat(r0: number, r1: number, y = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const P = (r: number, i: number): [number, number, number] => [CX + r * Math.cos((i / N) * TAU), y, CZ + r * Math.sin((i / N) * TAU)];
  for (let i = 0; i < N; i++) {
    // wound so the normal faces +y (angle increases from +x toward +z)
    if (r0 === 0) pos.push(CX, y, CZ, ...P(r1, i + 1), ...P(r1, i));
    else pos.push(...P(r0, i), ...P(r1, i + 1), ...P(r1, i), ...P(r0, i), ...P(r0, i + 1), ...P(r1, i + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Marble disc r < ringInner with the star cut out, and the star itself (dark marble), as two shape geometries in the XZ plane. */
function starParts(): { field: THREE.BufferGeometry; star: THREE.BufferGeometry } {
  const { points, outer, inner } = DD.star;
  // the star apex points at due south so it lines up with the gangway; the shape is in (x, -z) so it can be rotated flat
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = SOUTH + (i / (points * 2)) * TAU;
    const r = i % 2 === 0 ? outer : inner;
    pts.push(new THREE.Vector2(CX + r * Math.cos(a), -(CZ + r * Math.sin(a))));
  }
  const star = new THREE.ShapeGeometry(new THREE.Shape(pts));
  const field = new THREE.Shape();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const p = new THREE.Vector2(CX + DD.ringR[0] * Math.cos(a), -(CZ + DD.ringR[0] * Math.sin(a)));
    if (i === 0) field.moveTo(p.x, p.y); else field.lineTo(p.x, p.y);
  }
  field.holes.push(new THREE.Path([...pts].reverse()));
  const fieldGeo = new THREE.ShapeGeometry(field);
  for (const g of [star, fieldGeo]) g.rotateX(-Math.PI / 2);
  return { field: fieldGeo, star };
}

const ringFrames = (r: number, y: number, a0: number, a1: number, n: number): Frame[] => {
  const out: Frame[] = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n;
    const radial = v3(Math.cos(t), 0, Math.sin(t));
    out.push({ o: v3(CX + r * radial.x, y, CZ + r * radial.z), a: radial, b: UP.clone() });
  }
  return out;
};

/** Bowl surface below the slab: depth at radius r. */
const bowlY = (r: number): number => {
  const k = Math.min(1, r / (DISC.r - 0.04));
  return -DD.slabT - 0.05 - (DD.bowlDepth - 0.05) * (1 - k * k) ** 1.35;
};

/** On every guide arm (mast frame): the lug the hall's docking claws take hold of, and the block that anchors the two hoist ropes. */
export function armFittings(): THREE.BufferGeometry[] {
  const { lug, ropeR, ropeZ, anchorY } = DISC_MACHINE;
  const turn = (p: P2[], x: number, z: number, seg: number): THREE.BufferGeometry => bare(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), seg).translate(x, 0, z));
  return [
    turn([[0.034, -0.1], [0.034, -0.052], [0.022, -0.036], [0.014, -0.026], [0.014, lug.y - 0.026], [lug.headR, lug.y - 0.02], [lug.headR, lug.y - 0.006], [lug.headR - 0.006, lug.y], [0, lug.y]], lug.r, 0, 24),
    rbox(0.07, 0.09, 0.082, ropeR, -0.125, 0, 0.012),
    ...[-ropeZ, ropeZ].map((z) => turn([[0.0175, -0.085], [0.0175, anchorY - 0.012], [0.012, anchorY + 0.03], [0, anchorY + 0.03]], ropeR, z, 14)),
  ];
}

export interface DiscVisuals {
  /** Everything that moves with the disc (world y = disc.y). */
  group: THREE.Group;
  /** 2035 Monolith curved sliding glass well-gate leaves at the Crossing-floor level (no bronze/brass). */
  wellGate: THREE.Group;
  /** Deep-environment materials owned by wellGate (for metro.userData.deepMaterials). */
  wellDeepMaterials: THREE.Material[];
  /** Per displayed frame: height, and the door phases (0 shut, 1 open) of the well gate at the Crossing and of the disc's own gate. */
  update(y: number, wellGate: number, discGate: number): void;
}

/** Eased open fraction of the leaves for a phase. */
export const gateOpenFraction = (phase: number): number => phase * phase * (3 - 2 * phase);

/** Glass barrier on the disc rim: radius, height, half-angle of the south opening; the leaves run on their own radius just inside. */
export const DISC_BARRIER = { r: DD.rimR, height: 1.1, gapHalf: (17 * Math.PI) / 180, leafR: DD.rimR - 0.036, glassT: 0.012, capTop: 1.1, shoeTop: 0.07 } as const;

/** Curved horizontal arc-strip solid in local space around (0, 0, 0), spanning angles [a0, a1] at radius r, thickness t, y0..y1. */
function curvedArcStrip(r: number, t: number, y0: number, y1: number, a0: number, a1: number, segs: number): THREE.BufferGeometry {
  const prof: P2[] = [[-t / 2, y0], [t / 2, y0], [t / 2, y1], [-t / 2, y1]];
  const frames: Frame[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    const rad = v3(Math.cos(a), 0, Math.sin(a));
    frames.push({ o: v3(r * rad.x, 0, r * rad.z), a: rad, b: UP.clone() });
  }
  return sweep(prof, frames, { closed: true, caps: true });
}

/** Single curved Monolith sliding leaf prototype centred around SOUTH (-pi/2), spanning [-halfArc, +halfArc]. */
function buildCurvedWellLeaf(rLeaf: number, halfArc: number): { frame: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const h = LIFT_DETAIL.wellGlass.height;
  const topH = 0.044, botH = 0.088, frameT = 0.028, glassT = 0.012;
  const stileArc = 0.032 / rLeaf; // 32 mm slim stainless end stiles
  const gapArc = 0.004 / rLeaf;   // 4 mm hairline meeting clearance
  const a0 = SOUTH - halfArc + gapArc;
  const a1 = SOUTH + halfArc - gapArc;
  const segs = 12;

  const norm = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const out = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
    if (!out.getAttribute('normal')) out.computeVertexNormals();
    return out;
  };
  const fParts = [
    norm(curvedArcStrip(rLeaf, frameT, 0.012, 0.012 + botH, a0, a1, segs)),
    norm(curvedArcStrip(rLeaf, frameT, h - topH, h, a0, a1, segs)),
    norm(curvedArcStrip(rLeaf, frameT, 0.012 + botH, h - topH, a0, a0 + stileArc, 2)),
    norm(curvedArcStrip(rLeaf, frameT, 0.012 + botH, h - topH, a1 - stileArc, a1, 2)),
  ];
  const frame = mergeGeometries(fParts, false)!;
  for (const p of fParts) p.dispose();
  frame.computeBoundingSphere();

  const glass = norm(curvedArcStrip(rLeaf, glassT, 0.012 + botH - 0.005, h - topH + 0.005, a0 + stileArc - 0.002, a1 - stileArc + 0.002, segs));
  glass.computeBoundingSphere();
  return { frame, glass };
}

const _leafMat = new THREE.Matrix4();

/** Angle (rad) each barrier leaf has slid from closed. */
const uLeaf = { value: 0 };
/** Turns vertices about the disc axis by `aLeaf` (0 fixed, +-1 the two leaves) times the open angle. */
function slideLeaves(mat: THREE.MeshStandardMaterial): void {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uLeaf = uLeaf;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLeaf;\nuniform float uLeaf;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  float lfA = aLeaf * uLeaf;
  mat2 lfR = mat2(cos(lfA), sin(lfA), -sin(lfA), cos(lfA));
  objectNormal.xz = lfR * objectNormal.xz;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  transformed.xz = lfR * (transformed.xz - vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)})) + vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)});`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}|discLeaves`;
}
const leafed = (g: THREE.BufferGeometry, k: -1 | 0 | 1): THREE.BufferGeometry => {
  g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k), 1));
  return g;
};

export function buildDisc(lib: MaterialLibrary, kit: MetroMaterials, wellY: number): DiscVisuals {
  const group = new THREE.Group();
  group.name = 'metroDisc';

  // hall-lit materials (the disc is lit by whichever sun is active at its height). Every metal of the disc is one mesh: the material is
  // white and the vertex colour carries brass, bronze or steel (above 1.2: an emitter).
  const hallBrass = (lib.get('brass') as THREE.MeshStandardMaterial).clone();
  hallBrass.name = 'discBrass';
  const brassCol = hallBrass.color.clone();
  hallBrass.color.set(0xffffff);
  vertexGlow(hallBrass);
  slideLeaves(hallBrass);
  hallBrass.side = THREE.DoubleSide;

  const marble = new GeoBag(lib, 'floorMarble');
  const dark = new GeoBag(lib, 'darkMarble');
  const brass = new GeoBag(lib, 'brass');

  // ---- top ---------------------------------------------------------------------------------------
  const { field, star } = starParts();
  marble.add(field);
  dark.add(star);
  marble.add(flat(DD.ringR[1], DD.bandR[0]));
  marble.add(flat(DD.bandR[1] + DD.bandLine, DISC.r));
  dark.add(flat(DD.bandR[0] + DD.bandLine, DD.bandR[1]));
  brass.add(flat(DD.ringR[0], DD.ringR[1]));
  brass.add(flat(DD.bandR[0], DD.bandR[0] + DD.bandLine));
  brass.add(flat(DD.bandR[1], DD.bandR[1] + DD.bandLine));
  // slab edge band
  const edge = new THREE.CylinderGeometry(DISC.r, DISC.r, DD.slabT, N, 1, true);
  edge.translate(CX, -DD.slabT / 2, CZ);
  marble.add(edge);

  // ---- rim: curved glass barrier with a slim brass cap and shoe, open toward the gangway; two leaves close the opening ----
  const BR = DISC_BARRIER;
  const glass = new GeoBag(lib, 'glass', 1);
  const leafBrass = [new GeoBag(lib, 'brass'), new GeoBag(lib, 'brass')] as const;
  const leafGlassBag = [new GeoBag(lib, 'glass', 1), new GeoBag(lib, 'glass', 1)] as const;
  {
    const sec = (x0: number, x1: number, y0: number, y1: number, r: number): P2[] => filleted([[x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r]], 4);
    const s0 = SOUTH + BR.gapHalf, s1 = SOUTH + TAU - BR.gapHalf;
    const H = BR.height;
    const run = (bag: GeoBag, p: P2[], r: number, a0: number, a1: number): void => {
      bag.add(sweep(p, ringFrames(r, 0, a0, a1, Math.max(2, Math.ceil((a1 - a0) / 0.045))), { closed: true, caps: true }));
    };
    run(brass, sec(-0.024, 0.024, H - 0.03, H, 0.012), BR.r, s0, s1);               // cap
    run(brass, sec(-0.015, 0.015, H - 0.044, H - 0.026, 0.004), BR.r, s0, s1);      // glazing channel under it
    run(brass, sec(-0.022, 0.022, 0, BR.shoeTop, 0.006), BR.r, s0, s1);             // shoe
    run(brass, sec(-0.03, 0.03, 0, 0.012, 0.004), BR.r, s0, s1);                    // foot fillet
    const n = 12, g = 0.006 / BR.r;
    for (let i = 0; i < n; i++) run(glass, sec(-BR.glassT / 2, BR.glassT / 2, BR.shoeTop - 0.02, H - 0.036, 0.002), BR.r, s0 + ((s1 - s0) * i) / n + g, s0 + ((s1 - s0) * (i + 1)) / n - g);
    const post = (bag: GeoBag, r: number, a: number, w: number, d: number, y0: number, y1: number): void => {
      bag.add(rbox(d, y1 - y0, w, r, (y0 + y1) / 2, 0, 0.005), mastFrame(a));
    };
    for (let i = 0; i <= n; i++) post(brass, BR.r, s0 + ((s1 - s0) * i) / n, i === 0 || i === n ? 0.034 : 0.018, i === 0 || i === n ? 0.046 : 0.026, 0, H - 0.02);
    // leaves: glass in a slim brass frame, each half the opening, on their own track just inside the fixed glass
    const mid = 0.003 / BR.leafR, st = 0.024 / BR.leafR;
    for (const [k, a0, a1] of [[0, SOUTH + mid, s0 + 0.004], [1, s1 - TAU - 0.004, SOUTH - mid]] as const) {
      run(leafBrass[k], sec(-0.011, 0.011, H - 0.044, H - 0.006, 0.005), BR.leafR, a0, a1);
      run(leafBrass[k], sec(-0.011, 0.011, 0.014, 0.07, 0.005), BR.leafR, a0, a1);
      for (const a of [a0 + st / 2, a1 - st / 2]) post(leafBrass[k], BR.leafR, a, 0.024, 0.022, 0.014, H - 0.006);
      run(leafGlassBag[k], sec(-0.005, 0.005, 0.06, H - 0.036, 0.002), BR.leafR, a0 + st, a1 - st);
    }
  }

  // ---- underside: bronze bowl, with the downlight ring ---------------------------------------------------
  const prof: P2[] = [];
  for (let i = 0; i <= 28; i++) { const r = ((DISC.r - 0.04) * i) / 28; prof.push([r, bowlY(r)]); }
  prof.push([DISC.r - 0.01, -DD.slabT - 0.015], [DISC.r + 0.01, -DD.slabT]);
  const bowlGeo = new THREE.LatheGeometry(prof.map((p) => new THREE.Vector2(p[0], p[1])), N);
  bowlGeo.translate(CX, 0, CZ);
  const bronze = new GeoBag(lib, 'brass');
  bronze.add(bowlGeo);
  // a shallow stepped lip where the bowl meets the slab edge
  bronze.add(sweep([[-0.03, 0], [0.03, 0], [0.03, -0.05], [-0.01, -0.07]] as P2[], ringFrames(DISC.r - 0.02, -DD.slabT, 0, TAU, N), { closed: true }));

  const glowRing = (r0: number, r1: number): THREE.BufferGeometry => {
    const lightProf: THREE.Vector2[] = [];
    for (let i = 0; i <= 4; i++) { const r = r0 + ((r1 - r0) * i) / 4; lightProf.push(new THREE.Vector2(r, bowlY(r) - 0.006)); }
    const g = new THREE.LatheGeometry(lightProf, N);
    g.translate(CX, 0, CZ);
    return g;
  };
  const lightGeo = glowRing(DD.downlightR[0], DD.downlightR[1]);
  const rimGlow = glowRing(3.165, 3.235); // wide outer ring: the disc carries its own light down the masts

  // ---- meshes ----------------------------------------------------------------------------------------------
  const add = (geo: THREE.BufferGeometry | null, mat: THREE.Material, name: string, target: THREE.Group = group): THREE.Mesh | null => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.userData.noShadow = true; // it moves: the static shadow map must not carry it
    target.add(m);
    return m;
  };
  add(marble.merge(), lib.get('floorMarble'), 'discMarble');
  add(dark.merge(), lib.get('darkMarble'), 'discInlay');
  const tinted = (g: THREE.BufferGeometry | null, rgb: [number, number, number]): THREE.BufferGeometry | null => {
    if (!g) return null;
    const n = g.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = rgb[0]; c[i * 3 + 1] = rgb[1]; c[i * 3 + 2] = rgb[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  const lightG = tinted(lightGeo.toNonIndexed(), [3.0, 2.15, 1.35])!;
  const rimG = tinted(rimGlow.toNonIndexed(), [1.6, 1.12, 0.69])!;
  const B: [number, number, number] = [brassCol.r, brassCol.g, brassCol.b];
  // guide arms: satin steel, dark tyres
  const arm = guideArm();
  const steelBag = new GeoBag(lib, 'brass'), tyreBag = new GeoBag(lib, 'brass');
  arm.steel.push(...armFittings());
  for (const a of [1, 3, 5, 7].map((k) => (k * Math.PI) / 4)) {
    for (const g of arm.steel) steelBag.add(g, mastFrame(a));
    for (const g of arm.dark) tyreBag.add(g, mastFrame(a));
  }
  const parts = [
    leafed(tinted(brass.merge(), B)!, 0), leafed(tinted(bronze.merge(), [B[0] * 0.5, B[1] * 0.36, B[2] * 0.24])!, 0), leafed(lightG, 0), leafed(rimG, 0),
    leafed(tinted(steelBag.merge(), [0.66, 0.645, 0.62])!, 0), leafed(tinted(tyreBag.merge(), [0.03, 0.03, 0.032])!, 0),
    leafed(tinted(leafBrass[0].merge(), B)!, 1), leafed(tinted(leafBrass[1].merge(), B)!, -1),
  ];
  add(mergeGeometries(parts, false), hallBrass, 'discMetal');

  // ---- barrier glass: fixed panes and both leaves in one mesh (the leaves turn about the axis in the vertex shader) ----
  const discGlass = (lib.get('metroGlassClear') as THREE.MeshPhysicalMaterial).clone();
  discGlass.name = 'discGlass';
  // clearer than the library glass: it stands in front of the whole hall, whose bright reflections would turn it milky
  discGlass.opacity = 0.07; discGlass.envMapIntensity = 0.55; discGlass.color.set(0xf2f6f2);
  excludeDirectionalLight(discGlass); // reflections only: the low hall sun would burn a glare spot into every pane
  slideLeaves(discGlass);
  const glassMesh = add(mergeGeometries([leafed(glass.merge()!, 0), leafed(leafGlassBag[0].merge()!, 1), leafed(leafGlassBag[1].merge()!, -1)], false), discGlass, 'discGlass')!;
  glassMesh.renderOrder = 2;

  // ---- Crossing-floor well gate (2035 Monolith, P3-4): two curved sliding glass leaves in slim stainless frames ----
  // Slides concentrically just inside the r = 4.06 static glass balustrade ring built by crossing.ts. Zero bronze/brass.
  const wellGate = new THREE.Group();
  wellGate.name = 'metroWellGate';
  wellGate.position.set(CX, wellY, CZ);

  const gapHalf = CROSSING.wellGateHalfAngle; // 17.5 deg each side of SOUTH -> 2.44 m clear gangway
  const leafHalf = gapHalf / 2;
  const rLeaf = DISC.wellR + 0.022;           // 38 mm radially inside the r = 4.06 fixed ring glass (clean clearance)
  const leafProto = buildCurvedWellLeaf(rLeaf, leafHalf);

  const wellStainless = new THREE.MeshStandardMaterial({
    name: 'metroDeepWellGateStainless',
    color: 0xd0d6dc,
    metalness: 1.0,
    roughness: 0.22,
    envMapIntensity: 1.25,
  });
  const leafFrames = new THREE.InstancedMesh(leafProto.frame, wellStainless, 2);
  leafFrames.name = 'wellGateLeafFrames';
  leafFrames.userData.noShadow = true;
  const leafGlass = new THREE.InstancedMesh(leafProto.glass, kit.deep.glass, 2);
  leafGlass.name = 'wellGateLeafGlass';
  leafGlass.renderOrder = (kit.deep.glass.userData.renderOrder as number) ?? 2;
  leafGlass.userData.noShadow = true;
  // Bounding sphere covering the full ring diameter so sliding leaves never frustum-cull early
  const ringSphere = new THREE.Sphere(new THREE.Vector3(0, LIFT_DETAIL.wellGlass.height / 2, 0), rLeaf + 1);
  leafFrames.boundingSphere = ringSphere.clone();
  leafGlass.boundingSphere = ringSphere.clone();
  wellGate.add(leafFrames, leafGlass);

  const setWellLeaves = (open01: number): void => {
    const t = open01 * open01 * (3 - 2 * open01); // smooth ease in-out, like the disc's own gate
    const travel = gapHalf * 1.02 * t;
    // Positive rotateY swings SOUTH toward WEST (-x); negative rotateY swings SOUTH toward EAST (+x).
    _leafMat.makeRotationY(+(leafHalf + travel));
    leafFrames.setMatrixAt(0, _leafMat);
    leafGlass.setMatrixAt(0, _leafMat);
    _leafMat.makeRotationY(-(leafHalf + travel));
    leafFrames.setMatrixAt(1, _leafMat);
    leafGlass.setMatrixAt(1, _leafMat);
    leafFrames.instanceMatrix.needsUpdate = true;
    leafGlass.instanceMatrix.needsUpdate = true;
  };

  let phase = 0, discPhase = 1; // the disc boots docked at the top
  const setDiscLeaves = (p: number): void => { uLeaf.value = 2 * BR.gapHalf * 0.5 * 1.02 * gateOpenFraction(p); };
  setDiscLeaves(discPhase);
  setWellLeaves(0);
  return {
    group, wellGate,
    wellDeepMaterials: [wellStainless],
    update(y: number, well: number, gate: number): void {
      group.position.y = y;
      if (gate !== discPhase) { discPhase = gate; setDiscLeaves(gate); }
      if (well !== phase) { phase = well; setWellLeaves(well); }
    },
  };
}
