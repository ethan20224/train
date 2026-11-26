import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLAGSHIP_DOORS, FLAGSHIP_EXTERIOR as E } from '../../layout';

/**
 * The Flagship's only lettering (spec §6.1 "a small engraved nameplate only"): a small brass plate beside each Atrium
 * portal, on the Bow side, at eye height on the platform. Until the user names the train it carries the emblem alone,
 * engraved: a ring, a meridian line through it and a four-point star at the centre, with a fine border line. Train-local
 * (rail-top frame, z from the nose); one mesh, one draw call for both sides.
 */
const W = 0.2;
const H = 0.13;
const T = 0.006;
/** Plate centre: this far from the portal opening's Bow-side edge, and this high above the rail (≈ 1.45 m above the platform). */
const FROM_EDGE = 0.175;
const Y = 2.55;
const TEX = 512;

/** Albedo (engraving darker, slightly patinated) and bump (engraving cut in) for the emblem. */
function emblemTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const draw = (albedo: boolean): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = TEX;
    c.height = Math.round((TEX * H) / W);
    const g = c.getContext('2d');
    if (!g) throw new Error('nameplate: no 2d canvas');
    const w = c.width;
    const h = c.height;
    g.fillStyle = albedo ? '#d9b26a' : '#ffffff';
    g.fillRect(0, 0, w, h);
    const ink = albedo ? '#5a3c18' : '#000000';
    g.strokeStyle = ink;
    g.fillStyle = ink;
    g.lineCap = 'round';
    // fine border line inset from the edge
    g.lineWidth = 3;
    const m = 18;
    g.beginPath();
    g.roundRect(m, m, w - 2 * m, h - 2 * m, 10);
    g.stroke();
    // emblem
    const cx = w / 2;
    const cy = h / 2;
    const R = h * 0.3;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(cx, cy, R * 0.82, 0, Math.PI * 2);
    g.stroke();
    // the meridian: a long horizontal line through the ring, tapering to points
    g.beginPath();
    g.moveTo(cx - R * 2.6, cy);
    g.lineTo(cx - R * 1.08, cy - 2.5);
    g.lineTo(cx - R * 1.08, cy + 2.5);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(cx + R * 2.6, cy);
    g.lineTo(cx + R * 1.08, cy - 2.5);
    g.lineTo(cx + R * 1.08, cy + 2.5);
    g.closePath();
    g.fill();
    // four-point star
    const s = R * 0.62;
    const k = R * 0.14;
    g.beginPath();
    g.moveTo(cx, cy - s);
    g.lineTo(cx + k, cy - k);
    g.lineTo(cx + s, cy);
    g.lineTo(cx + k, cy + k);
    g.lineTo(cx, cy + s);
    g.lineTo(cx - k, cy + k);
    g.lineTo(cx - s, cy);
    g.lineTo(cx - k, cy - k);
    g.closePath();
    g.fill();
    return c;
  };
  const map = new THREE.CanvasTexture(draw(true));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(draw(false));
  bump.colorSpace = THREE.NoColorSpace;
  bump.anisotropy = 8;
  return { map, bump };
}

export function buildFlagshipNameplate(): THREE.Mesh {
  const portal = FLAGSHIP_DOORS.find((d) => d.id === 'atrium')!;
  const z = portal.offset - portal.width / 2 - FROM_EDGE;
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1] as const) {
    const g = new RoundedBoxGeometry(W, H, T, 3, 0.0025);
    g.rotateY((sx * Math.PI) / 2); // front (+z) faces outward (+-x), texture reading the right way round on both sides
    g.translate(sx * (E.halfWidth + T / 2 + 0.001), Y, z);
    parts.push(g);
  }
  const geo = mergeGeometries(parts, false);
  if (!geo) throw new Error('nameplate: merge failed');
  const { map, bump } = emblemTextures();
  const mat = new THREE.MeshPhysicalMaterial({
    name: 'flagshipNameplate',
    color: 0xffffff,
    map,
    metalness: 1,
    roughness: 0.28,
    bumpMap: bump,
    bumpScale: 0.6,
    clearcoat: 0.4,
    clearcoatRoughness: 0.12,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'flagship-nameplate';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.noShadow = true;
  return mesh;
}
