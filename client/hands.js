// Hands on things: where each one sits on a rifle or a pistol, and an arm that follows it. The models are from art/hands.py.
import * as THREE from 'three';

export const ease = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
export const V = (x, y, z) => new THREE.Vector3(x, y, z), E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
/** A hand turned by q, with its point `hold` at the place `at`. */
const pose = (at, q, hold) => ({ p: at.clone().sub(hold.clone().applyQuaternion(q)), q });
export const places = (at) => Object.fromEntries(Object.entries(at).map(([k, v]) => [k, V(...v)]));

export function handPoses({ grip, fore, magGrip, knob }) {
  return {
    grip: pose(grip, E(-0.20, 0.20, 0.04), V(-0.030, 0.000, -0.094)),
    knob: pose(knob, E(0.42, 0.34, 0.10), V(-0.030, -0.002, -0.100)),
    cradle: pose(fore, E(0.145, -0.785, 1.574), V(0.0191, 0.0062, -0.0582)),
    mag: pose(magGrip, E(0.30, -0.35, Math.PI / 2 - 0.35), V(0.020, 0.002, -0.070)),
  };
}

/** support: over the other hand's fingers. cradle: under the grip, for the soldier, whose left hand has only the one shape. */
export function pistolPoses({ grip, support, magGrip, fore }) {
  return {
    grip: pose(grip, E(-0.10, 0.16, 0.02), V(-0.030, 0.004, -0.094)),
    support: pose(support, E(0.06, -0.42, 0.16), V(0.030, 0.000, -0.088)),
    mag: pose(magGrip, E(0.95, -0.30, 1.15), V(0.020, 0.002, -0.070)),
    cradle: pose(fore, E(0.30, -0.70, 1.45), V(0.0191, 0.0062, -0.0582)),
  };
}

/** A hand with its sleeve: the hand takes a pose, the sleeve points at the elbow. */
export class Arm {
  constructor(root, sleeve, hands) { this.hand = new THREE.Group(); this.hand.add(...hands); this.hands = hands; this.sleeve = sleeve; root.add(this.hand, sleeve); }

  place(p, q, elbow, lean) {
    this.hand.position.copy(p); this.hand.quaternion.copy(q);
    // a wrist only bends so far: the sleeve leaves along the hand and leans toward the elbow
    const z = V(0, 0, 1).applyQuaternion(q), to = elbow.clone().sub(p).normalize(); z.lerp(to, lean).normalize();
    const y = V(0, 1, 0).applyQuaternion(q), x = y.cross(z).normalize();
    this.sleeve.position.copy(p).addScaledVector(V(0, 0, 1).applyQuaternion(q), 0.03).addScaledVector(z, -0.03); this.sleeve.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
  }
}
