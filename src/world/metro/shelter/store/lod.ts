import * as THREE from 'three';
import type { LivePiece } from '../citadel/zones';
import { FAR } from './goods';
import { RACK, S } from './plan';

/**
 * Two thousand pallets, dealt out by where the eye is: those within reach are drawn whole, the rest from their plain twins, and those behind the eye or
 * turned away behind another rack not at all. Done again only when the eye has moved or turned a little.
 */
/** Rack behind rack behind rack, under a dear shader: their depth goes down first, and every pixel is lit once (as in the dorm tower). */
const blind = new THREE.MeshBasicMaterial({ name: 'storeDepth', colorWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 1 });
function before(o: THREE.InstancedMesh): THREE.InstancedMesh { const q = new THREE.InstancedMesh(o.geometry, blind, 0); q.instanceMatrix = o.instanceMatrix; q.count = o.count; q.name = `storeDepth_${o.name}`; q.renderOrder = -20; q.frustumCulled = false; q.matrixAutoUpdate = false; q.userData.noShadow = q.userData.noCapture = true; o.parent!.add(q); return q; }
export function depthWarm(): THREE.InstancedMesh { const g = new THREE.PlaneGeometry(0.001, 0.001), o = new THREE.InstancedMesh(g, blind, 1); o.setMatrixAt(0, new THREE.Matrix4()); return o; }
const NEAR = 8, LOOSE = 2.4;
interface Set2 { near: THREE.InstancedMesh; far: THREE.InstancedMesh; mats: Float32Array; cols: Float32Array; preN: THREE.InstancedMesh; preF: THREE.InstancedMesh }
export function dealOut(piece: LivePiece): (camera: THREE.PerspectiveCamera) => void {
  const by = new Map<string, THREE.InstancedMesh>(); for (const o of piece.group.children) if ((o as THREE.InstancedMesh).isInstancedMesh) by.set(o.name, o as THREE.InstancedMesh);
  const sets: Set2[] = [...by].flatMap(([n, near]): Set2[] => { const far = by.get(FAR + n); if (!far) return []; near.frustumCulled = far.frustumCulled = false; for (const m of [near, far]) { m.instanceMatrix = new THREE.InstancedBufferAttribute((m.instanceMatrix.array as Float32Array).slice(), 16); m.instanceColor = new THREE.InstancedBufferAttribute((m.instanceColor!.array as Float32Array).slice(), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); } return [{ near, far, mats: (near.instanceMatrix.array as Float32Array).slice(), cols: (near.instanceColor!.array as Float32Array).slice(), preN: before(near), preF: before(far) }]; });
  for (const n of ['rackFrame', 'rackBeam', 'rackBeamBack']) { const o = by.get(n); if (o) before(o); }
  const at = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(), dir = new THREE.Vector3(), view = new THREE.Matrix4(), cone = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), LOOSE); let fov = 0;
  return (camera) => {
    camera.updateMatrixWorld(); const eye = camera.position; camera.getWorldDirection(dir); if (eye.distanceToSquared(at) < 0.16 && dir.dot(look) > 0.9985 && camera.fov === fov) return; at.copy(eye); look.copy(dir); fov = camera.fov;
    cone.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const among = eye.x > RACK.x0 + 1 && eye.x < RACK.x1 - 1 && eye.y < S.y + 5;
    for (const s of sets) {
      const nm = s.near.instanceMatrix.array as Float32Array, nc = s.near.instanceColor!.array as Float32Array, fm = s.far.instanceMatrix.array as Float32Array, fc = s.far.instanceColor!.array as Float32Array; let a = 0, b = 0;
      for (let i = 0; i < s.mats.length / 16; i++) {
        const x = s.mats[i * 16 + 12]!, y = s.mats[i * 16 + 13]!, z = s.mats[i * 16 + 14]!, dx = x - eye.x, dz = z - eye.z; ball.center.set(x, y + 0.6, z); if (!cone.intersectsSphere(ball)) continue;
        const behind = dz * s.mats[i * 16 + 10]! > 0; if (behind && among && Math.abs(dx) > 9) continue; // its back is to the eye, and its neighbour stands before it
        const close = !behind && dx * dx + dz * dz + (y - eye.y) * (y - eye.y) < NEAR * NEAR, m = close ? nm : fm, c = close ? nc : fc, j = close ? a++ : b++; for (let q = 0; q < 16; q++) m[j * 16 + q] = s.mats[i * 16 + q]!; for (let q = 0; q < 3; q++) c[j * 3 + q] = s.cols[i * 3 + q]!;
      }
      for (const [o, n, p] of [[s.near, a, s.preN], [s.far, b, s.preF]] as const) { o.count = p.count = n; o.visible = p.visible = n > 0; if (!n) continue; o.instanceMatrix.clearUpdateRanges(); o.instanceMatrix.addUpdateRange(0, n * 16); o.instanceMatrix.needsUpdate = true; o.instanceColor!.clearUpdateRanges(); o.instanceColor!.addUpdateRange(0, n * 3); o.instanceColor!.needsUpdate = true; }
    }
  };
}
