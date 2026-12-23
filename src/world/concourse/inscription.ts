import * as THREE from 'three';
import { tagHallEnv } from '../../lighting/hallEnv';
import { CONCOURSE } from '../../layout';
import { boxMM, type GeoBag } from './geo';

/** Gilt Roman capitals over the arches: a stack of alpha-tested cut-outs 2 cm apart, which reads as solid raised lettering. */
const TEXT = 'GRAND MERIDIAN TERMINAL';
const WIDTH = 32;
const HEIGHT = 2.05;
const BASE_Y = 25.85;
const LAYERS = 7;
const STEP = 0.022;

/** The verde frieze the letters stand on, in a moulded gilt frame. */
export function buildInscriptionFrieze(dark: GeoBag, gilt: GeoBag): void {
  const x = WIDTH / 2 + 1.1;
  const y0 = BASE_Y - 0.42;
  const y1 = BASE_Y + HEIGHT + 0.36;
  const z = CONCOURSE.zMax;
  dark.add(boxMM(-x, y0, z - 0.12, x, y1, z));
  for (const [t, d] of [[0.16, 0.2], [0.07, 0.26]] as const) {
    gilt.add(boxMM(-x - 0.1, y0 - 0.1, z - d, x + 0.1, y0 - 0.1 + t, z), undefined, 'keep');
    gilt.add(boxMM(-x - 0.1, y1 + 0.1 - t, z - d, x + 0.1, y1 + 0.1, z), undefined, 'keep');
    for (const s of [-1, 1]) gilt.add(boxMM(s * (x + 0.1) - (s > 0 ? t : 0), y0 - 0.1, z - d, s * (x + 0.1) + (s > 0 ? 0 : t), y1 + 0.1, z), undefined, 'keep');
  }
}

export function buildInscription(renderer: THREE.WebGLRenderer, gilt: THREE.MeshStandardMaterial): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 4096;
  c.height = 256;
  const g = c.getContext('2d');
  if (!g) throw new Error('inscription: 2D canvas unavailable');
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.font = '700 224px "Trajan Pro", "Optima", "Didot", "Georgia", serif';
  g.textBaseline = 'alphabetic';
  // hand-spaced so the line always fills the band, whichever face is installed
  const glyphs = [...TEXT];
  const w = glyphs.map((ch) => (ch === ' ' ? 90 : g.measureText(ch).width));
  const gap = (c.width - 40 - w.reduce((a, b) => a + b, 0)) / (glyphs.length - 1);
  let x = 20;
  glyphs.forEach((ch, i) => {
    g.fillText(ch, x, 212);
    x += w[i]! + gap;
  });
  const alpha = new THREE.CanvasTexture(c);
  alpha.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < LAYERS; i++) {
    const z = CONCOURSE.zMax - 0.14 - i * STEP;
    const b = i * 4;
    // facing -z: seen from the hall, x runs right to left
    pos.push(WIDTH / 2, BASE_Y, z, -WIDTH / 2, BASE_Y, z, -WIDTH / 2, BASE_Y + HEIGHT, z, WIDTH / 2, BASE_Y + HEIGHT, z);
    for (let k = 0; k < 4; k++) nor.push(0, 0, -1);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = tagHallEnv(new THREE.MeshStandardMaterial({
    name: 'hallLettering', color: gilt.color, metalness: 1, roughness: 0.42, envMapIntensity: 1.4, alphaMap: alpha, alphaTest: 0.5,
    emissive: new THREE.Color(0.32, 0.17, 0.05), emissiveIntensity: 0.6,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'inscription';
  mesh.userData.noShadow = true;
  return mesh;
}
