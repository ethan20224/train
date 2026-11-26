import * as THREE from 'three';
import type { MaterialLibrary } from '../../core/types';

/**
 * A small code-built warm room, rendered once at load into a cubemap that the Flagship's windows ray-trace into
 * (interiorMap.ts). 4.0 x 2.7 x 4.0 m: walnut panelling with dark reveals, a plaster ceiling with a glowing cove,
 * a travertine floor with a lamp pool, a cognac sofa block, a table lamp, a picture in a lit frame and a curtain edge.
 * Emissive-only (MeshBasic, linear HDR values): it glows on its own, so the windows read lit from the platform.
 * The window wall is +z; the camera sits at the room's centre. The scene is disposed after the capture.
 */
export const ROOM_PROXY = { w: 4.0, h: 2.7, d: 4.0 } as const;
const SIZE = 256;

type RGB = [number, number, number];

export function buildRoomProxyCubemap(renderer: THREE.WebGLRenderer, _lib: MaterialLibrary | null): THREE.CubeTexture {
  const { w, h, d } = ROOM_PROXY;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0, 0, 0);
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const mat = (c: RGB): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace), side: THREE.DoubleSide, fog: false });
    mats.push(m);
    return m;
  };
  const vmat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  mats.push(vmat);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0): THREE.Mesh => {
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    scene.add(mesh);
    return mesh;
  };
  /** A plane with a per-vertex colour function (subdivided so gradients and pools read). */
  const shaded = (pw: number, ph: number, nx: number, ny: number, col: (u: number, v: number) => RGB): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(pw, ph, nx, ny);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const c = new Float32Array(uv.count * 3);
    for (let k = 0; k < uv.count; k++) c.set(col(uv.getX(k), uv.getY(k)), k * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  const walnut = (u: number, v: number, along: number): RGB => {
    // panels 0.6 m wide with dark reveals, warmer toward the cove light at the top
    const x = u * along;
    const groove = Math.abs(((x / 0.6) % 1) - 0.5) > 0.47 ? 0.45 : 1;
    const grain = 0.9 + 0.1 * Math.sin(x * 23 + Math.sin(v * 9) * 2);
    const e = (0.14 + 0.22 * Math.pow(v, 2.2)) * groove * grain;
    return [0.95 * e, 0.5 * e, 0.22 * e];
  };
  // floor: travertine with a warm lamp pool near the sofa
  add(shaded(w, d, 24, 24, (u, v) => {
    const px = (u - 0.5) * w;
    const pz = (v - 0.5) * d;
    const pool = Math.exp(-((px + 0.9) ** 2 + (pz + 0.6) ** 2) / 0.9);
    const e = 0.18 + 0.55 * pool;
    const joint = Math.abs(((px / 0.8) % 1)) < 0.02 || Math.abs(((pz / 0.8) % 1)) < 0.02 ? 0.8 : 1;
    return [0.78 * e * joint, 0.6 * e * joint, 0.42 * e * joint];
  }), vmat, 0, -h / 2, 0).rotation.x = -Math.PI / 2;
  // ceiling: warm plaster, brighter at the edges from the cove
  add(shaded(w, d, 16, 16, (u, v) => {
    const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
    const e = 0.32 + 0.6 * Math.pow(edge, 3);
    return [0.95 * e, 0.68 * e, 0.42 * e];
  }), vmat, 0, h / 2, 0).rotation.x = Math.PI / 2;
  // walls: back (-z), left (-x), right (+x); the window wall (+z) is a dim panelled wall too (seen only at grazing)
  for (const [x, z, ry, along] of [[0, -d / 2, 0, w], [-w / 2, 0, Math.PI / 2, d], [w / 2, 0, -Math.PI / 2, d], [0, d / 2, Math.PI, w]] as const) {
    add(shaded(along, h, 40, 12, (u, v) => walnut(u, v, along)), vmat, x, 0, z, ry);
  }
  // cove: a bright warm band just under the ceiling on all four walls
  const coveC = mat([1.5, 0.92, 0.42]);
  for (const [x, z, ry, along] of [[0, -d / 2 + 0.02, 0, w], [-w / 2 + 0.02, 0, Math.PI / 2, d], [w / 2 - 0.02, 0, -Math.PI / 2, d]] as const) {
    add(new THREE.PlaneGeometry(along, 0.07), coveC, x, h / 2 - 0.12, z, ry);
  }
  // sofa block (cognac) against the back wall, a low table, a lamp, a picture, a curtain edge by the window
  const cognac = mat([0.42, 0.15, 0.055]);
  const cognacTop = mat([0.62, 0.24, 0.09]);
  add(new THREE.BoxGeometry(2.2, 0.42, 0.85), cognacTop, -0.4, -h / 2 + 0.21, -d / 2 + 0.5);
  add(new THREE.BoxGeometry(2.2, 0.45, 0.22), cognac, -0.4, -h / 2 + 0.6, -d / 2 + 0.13);
  add(new THREE.BoxGeometry(0.22, 0.6, 0.85), cognac, -1.6, -h / 2 + 0.3, -d / 2 + 0.5);
  add(new THREE.BoxGeometry(0.22, 0.6, 0.85), cognac, 0.8, -h / 2 + 0.3, -d / 2 + 0.5);
  add(new THREE.BoxGeometry(1.0, 0.36, 0.55), mat([0.16, 0.08, 0.035]), -0.4, -h / 2 + 0.18, -0.2);
  add(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 8), mat([0.5, 0.36, 0.16]), 1.35, -h / 2 + 0.25, -d / 2 + 0.45);
  add(new THREE.CylinderGeometry(0.16, 0.22, 0.26, 16), mat([3.2, 2.0, 0.95]), 1.35, -h / 2 + 0.64, -d / 2 + 0.45);
  add(new THREE.PlaneGeometry(1.1, 0.75), mat([0.75, 0.5, 0.26]), -0.4, 0.35, -d / 2 + 0.03);
  add(new THREE.PlaneGeometry(0.95, 0.6), mat([0.22, 0.25, 0.2]), -0.4, 0.35, -d / 2 + 0.035);
  add(new THREE.BoxGeometry(0.12, h - 0.1, 0.5), mat([0.3, 0.2, 0.13]), w / 2 - 0.1, -0.03, d / 2 - 0.3);
  add(new THREE.BoxGeometry(0.9, 0.04, 0.5), mat([0.6, 0.45, 0.25]), -1.2, -0.2, -d / 2 + 0.25); // a shelf with books
  for (let k = 0; k < 9; k++) {
    const c: RGB = [[0.45, 0.12, 0.08], [0.15, 0.22, 0.14], [0.5, 0.38, 0.2]][k % 3] as RGB;
    add(new THREE.BoxGeometry(0.06, 0.24, 0.18), mat(c), -1.56 + k * 0.085, -0.06, -d / 2 + 0.2);
  }

  const rt = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(0.05, 20, rt);
  scene.add(cam);
  const prevTarget = renderer.getRenderTarget();
  cam.update(renderer, scene);
  renderer.setRenderTarget(prevTarget);
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  rt.texture.name = 'flagshipRoomProxy';
  return rt.texture as THREE.CubeTexture;
}
