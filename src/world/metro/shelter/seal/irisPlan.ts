import * as THREE from 'three';
import { OCULUS, SEAL } from '../../../../layoutMetro';

/**
 * Where the petals of the sky iris are (pure: the builder and the tests read the same numbers). A petal is flat, drawn in its own plane as it lies
 * when shut: x toward its pin, the axis of the hole at the origin, polar (r, psi). It turns about the pin; the pin leans, so the plane does too.
 */
const I = SEAL.iris, STEP = (Math.PI * 2) / I.petals;
/** Direction from the axis to the centre of the shut petal's inner edge circle, seen from the pin's direction. */
const TO_CENTRE = Math.acos(I.edgeR / 2 / I.pinR);
/** Turn of a petal from shut to open. */
export const PETAL_TURN = 2 * Math.asin(I.edgeR / 2 / I.pinR);

/** Angle of the leading (inner) edge at radius r. */
export const leadAt = (r: number): number => TO_CENTRE - Math.acos(Math.min(1, r / (2 * I.edgeR)));
/** Angle of the trailing edge: one petal's share and the lap that lies over the next. */
export const trailAt = (r: number): number => leadAt(r) - STEP - Math.min(0.2, I.lap / Math.max(r, 0.01));
/** Point of a petal: r from the axis, u from the trailing (0) to the leading edge (1). */
export function petalPoint(r: number, u: number): [number, number] {
  const a = trailAt(r) + (leadAt(r) - trailAt(r)) * u;
  return [r * Math.cos(a), r * Math.sin(a)];
}
/** Thickness factor: petals thin out toward the axis, where all of them meet. */
export const taper = (r: number): number => Math.min(1, Math.max(0.06, r / 4.6));

/** Lean of a pin: the plane of its petal falls toward the axis by `fall` and along the circle by `side`. */
const lean = (fall: number, side: number): THREE.Quaternion => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.tan(fall), 1, -Math.tan(side)).normalize());
/** Where the axis of the hole meets the plane of a petal turned shut, from its pin. */
const axisAt = (fall: number, side: number): THREE.Vector3 => new THREE.Vector3(-I.pinR, -I.pinR * Math.tan(fall), 0).applyQuaternion(lean(fall, side).invert());
export const AXIS_AT: THREE.Vector3 = axisAt(I.lean[0], I.lean[1]);
/** Local position (from the pin, y up out of the plane) of a point of the petal. */
export const petalLocal = (r: number, u: number, y = 0): THREE.Vector3 => { const [x, z] = petalPoint(r, u); return new THREE.Vector3(x + AXIS_AT.x, y, z + AXIS_AT.z); };

const unit = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
/** World matrix of petal k, shut01 0 (open, inside the deck) .. 1 (shut). Local: x, z as above but from the pin, y up. */
export function petalMatrix(k: number, shut01: number, out = new THREE.Matrix4()): THREE.Matrix4 {
  const around = new THREE.Quaternion().setFromAxisAngle(Y, -k * STEP);
  // closing, the pins lean on and the petals run in a hand's breadth, so their points still meet on the axis
  const s = Math.min(1, Math.max(0, (shut01 - 0.3) / 0.7)), bed = s * s * (3 - 2 * s), fall = I.lean[0] + (I.seat[0] - I.lean[0]) * bed, side = I.lean[1] + (I.seat[1] - I.lean[1]) * bed, tilt = lean(fall, side), reach = axisAt(fall, side).sub(AXIS_AT);
  const turn = new THREE.Quaternion().setFromAxisAngle(Y, (shut01 - 1) * PETAL_TURN);
  const at = new THREE.Vector3(I.pinR, 0, 0).applyQuaternion(around).add(new THREE.Vector3(OCULUS.cx, I.y, OCULUS.cz)).add(reach.applyQuaternion(around.clone().multiply(tilt)));
  return out.compose(at, around.multiply(tilt).multiply(turn), unit);
}
