// The rifle in your hands: models from art/rifle_a.py, rifle_b.py and hands.py, moved by springs and short timelines. It is drawn after the map
// with its own lens, but stands at your eye in the real scene, so the map's sun, shade and sky fall on it.
import * as THREE from 'three';
import { GUN, MOVE } from '../shared/config.js';
import { gearMaterial } from './gear.js';
import { loadModel } from './model.js';

const ease = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const SIGHT_Y = 0.085, BOLT_TRAVEL = 0.085;
const V = (x, y, z) => new THREE.Vector3(x, y, z), E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
/** Where a hand sits: turn it, then bring the point `hold` of the hand to `at` on the rifle. */
const pose = (at, q, hold) => ({ p: at.clone().sub(hold.clone().applyQuaternion(q)), q });
export function handPoses({ grip, fore, magGrip, knob }) {
  return {
    grip: pose(grip, E(-0.20, 0.20, 0.04), V(-0.030, 0.000, -0.094)),
    knob: pose(knob, E(0.42, 0.34, 0.10), V(-0.030, -0.002, -0.100)),
    cradle: pose(fore, E(0.145, -0.785, 1.574), V(0.0191, 0.0062, -0.0582)),
    mag: pose(magGrip, E(0.30, -0.35, Math.PI / 2 - 0.35), V(0.020, 0.002, -0.070)),
  };
}
const MOVING = ['body', 'barrel', 'bolt', 'mag', 'round'];
const ELBOW = { right: V(0.17, -0.36, 0.40), left: V(-0.20, -0.26, 0.36) };            // the left one is measured from the fore-end: low and behind, so hand and forearm run in one line

export class Rifle {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
    this.hold = new THREE.Group(); this.scene.add(this.hold);
    this.root = new THREE.Group(); this.hold.add(this.root);
    this.lag = { x: 0, y: 0 };
    this.kick = 0; this.kickV = 0; this.walk = 0; this.sprint = 0; this.dip = 0; this.slide = 0; this.slideV = 0;
    this.cases = []; this.wasBack = 0;
  }

  group(model) {
    const out = {};
    for (const g of model.meshes) (out[g.name.replace(/ marks$/, '')] ??= new THREE.Group()).add(Object.assign(new THREE.Mesh(g.geometry, g.decal ? this.paint : this.solid), { renderOrder: g.decal ? 2 : 0 }));
    return out;
  }

  async load(name) {
    this.solid = gearMaterial(); this.paint = gearMaterial({ decal: true });
    const [hands] = await Promise.all([loadModel('hands'), this.use(name)]), H = this.group(hands);
    this.right = this.arm(H['arm right'], [H['hand grip'], H['hand bolt']]); this.left = this.arm(H['arm left'], [H['hand cradle']]);
  }

  /** Put another rifle in these hands. The last one asked for wins, whatever order they arrive in. */
  async use(name) {
    this.name = name; const m = await loadModel(`rifle_${name}`); if (this.name !== name) return;
    for (const k of MOVING) { const p = this.parts?.[k]; if (p) { this.root.remove(p); p.traverse((o) => o.geometry?.dispose()); } }
    this.parts = this.group(m); this.at = Object.fromEntries(Object.entries(m.at).map(([k, v]) => [k, V(...v)]));
    for (const k of MOVING) { this.root.add(this.parts[k]); if (this.at[k]) this.parts[k].position.copy(this.at[k]); }
    this.parts.round.position.set(0, this.at.bolt.y - 0.010, 0); this.poses = handPoses(this.at);
  }

  /** A hand with its sleeve: the hand takes a pose, the sleeve points at the elbow. */
  arm(sleeve, hands) { const hand = new THREE.Group(); hand.add(...hands); this.root.add(hand, sleeve); return { hand, hands, sleeve }; }

  place(arm, p, q, elbow, lean) {
    arm.hand.position.copy(p); arm.hand.quaternion.copy(q);
    // a wrist only bends so far: the sleeve leaves along the hand and leans toward the elbow
    const z = V(0, 0, 1).applyQuaternion(q), to = elbow.clone().sub(p).normalize(); z.lerp(to, lean).normalize();
    const y = V(0, 1, 0).applyQuaternion(q), x = y.cross(z).normalize();
    arm.sleeve.position.copy(p).addScaledVector(V(0, 0, 1).applyQuaternion(q), 0.03).addScaledVector(z, -0.03); arm.sleeve.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
  }

  light(day, environment) { if (this.sun) this.scene.remove(this.sun); this.scene.add(this.sun = day.sun.clone()); this.scene.environment = environment; }

  follow(camera) { for (const o of [this.hold, this.camera]) { o.position.copy(camera.position); o.quaternion.copy(camera.quaternion); } }

  /** The muzzle as the player sees it, moved from this lens to the world's. */
  muzzle(camera) {
    this.follow(camera); this.scene.updateMatrixWorld(true); this.camera.updateMatrixWorld(); camera.updateMatrixWorld();
    const p = this.at.muzzle.clone().applyMatrix4(this.root.matrixWorld), far = p.distanceTo(camera.position);
    p.project(this.camera); p.z = 0.5; p.unproject(camera).sub(camera.position).normalize();
    return p.multiplyScalar(far).add(camera.position);
  }

  fired() { this.kickV = 5.5; this.slideV = 2.6; }

  eject() {
    const m = this.parts.case.clone(); m.position.copy(this.at.port).applyMatrix4(this.root.matrix); m.quaternion.copy(this.root.quaternion); this.hold.add(m);
    this.cases.push({ m, t: 0, v: V(1.15 + Math.random() * 0.4, 1.0 + Math.random() * 0.4, 0.35), w: V(3 + Math.random() * 6, 14 + Math.random() * 8, 5) });
  }

  update(dt, p, look) {
    if (!this.parts || !this.right) return;
    const on = ease(0, 0.64, p.ads), t = GUN.bolt - p.bolt, r = p.reload > 0 ? GUN.reload - p.reload : -1;
    const speed = Math.hypot(p.vx, p.vz), moving = p.ground ? Math.min(1, speed / MOVE.sprint) : 0;
    this.walk += dt * (4 + speed * 1.15);
    this.sprint += ((p.sprint ? 1 : 0) - this.sprint) * Math.min(1, dt * 11);
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 240) {        // small steps: a slow frame must not throw the rifle
      const h = Math.min(left, 1 / 240);
      this.kickV -= (this.kick * 260 + this.kickV * 22) * h; this.kick += this.kickV * h;
      this.slideV -= (this.slide * 900 + this.slideV * 34) * h; this.slide += this.slideV * h;
    }
    this.lag.x += (Math.max(-0.05, Math.min(0.05, look.dyaw * 0.35)) - this.lag.x) * Math.min(1, dt * 12);
    this.lag.y += (Math.max(-0.04, Math.min(0.04, look.dpitch * 0.35)) - this.lag.y) * Math.min(1, dt * 12);
    this.dip += (Math.max(-0.05, Math.min(0.05, -p.vy * 0.006)) * (p.ground ? 0 : 1) - this.dip) * Math.min(1, dt * 9);

    // bolt: reach, lift, pull, push, lock, back to the grip
    let lift = 0, back = 0, work = 0, feeding = false;
    if (p.bolt > 0) {
      lift = ease(0.12, 0.24, t) - ease(0.62, 0.76, t); back = ease(0.24, 0.4, t) - ease(0.46, 0.62, t); work = ease(0.01, 0.12, t) - ease(0.72, 0.9, t); feeding = t > 0.43;
    }
    let drop = 0, magOut = 0, reach = 0;
    if (r >= 0) {
      drop = ease(0, 0.3, r) - ease(1.36, 1.72, r); magOut = ease(0.34, 0.74, r) - ease(0.80, 1.34, r); reach = ease(0.06, 0.30, r) - ease(1.44, 1.72, r);
      if (this.wasOut > 0.02 && magOut <= 0.02) { this.kickV += 1.1; this.slideV -= 0.8; }                                       // it seats with a knock
      lift = ease(1.55, 1.65, r) - ease(1.95, 2.05, r); back = ease(1.65, 1.78, r) - ease(1.82, 1.95, r); work = ease(1.32, 1.54, r) - ease(2.02, 2.25, r); feeding = r > 1.8;
    }
    this.wasOut = magOut;
    const P = this.parts, A = this.at;
    P.bolt.rotation.z = lift * 1.05; P.bolt.position.z = back * BOLT_TRAVEL;
    P.mag.position.copy(A.mag).add(V(-magOut * 0.075, -magOut * 0.27, magOut * 0.02)); P.mag.rotation.set(magOut * 0.5, 0, -magOut * 0.4);
    P.barrel.position.z = Math.max(0, this.slide) * 0.22;
    // the next round: lies in the port while the bolt is back, then rides in ahead of it
    const face = A.boltFace.z + back * BOLT_TRAVEL;
    P.round.visible = back > 0.03 && feeding; P.round.position.z = Math.min(A.boltFace.z + BOLT_TRAVEL * 0.97, face);
    if (back > 0.85 && this.wasBack <= 0.85 && r < 0) this.eject();
    this.wasBack = back;
    this.cases = this.cases.filter((c) => {
      c.t += dt; c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotateX(c.w.x * dt); c.m.rotateY(c.w.y * dt);
      if (c.t < 0.9) return true; this.hold.remove(c.m); return false;
    });

    // hands
    const G = this.poses, knob = G.knob.p.clone().sub(A.bolt).applyAxisAngle(V(0, 0, 1), P.bolt.rotation.z).add(A.bolt).add(V(0, 0, P.bolt.position.z));
    const rp = G.grip.p.clone().lerp(knob, work).add(V(0.035, 0.0, 0.03).multiplyScalar(4 * work * (1 - work))), rq = G.grip.q.clone().slerp(E(0, 0, P.bolt.rotation.z).multiply(G.knob.q), work);
    this.right.hands[0].visible = work < 0.5; this.right.hands[1].visible = work >= 0.5;
    this.place(this.right, rp, rq, ELBOW.right, 0.42);
    const magHand = G.mag.p.clone().add(P.mag.position).sub(A.mag);
    this.place(this.left, G.cradle.p.clone().lerp(magHand, reach).add(V(-0.05, -0.03, 0).multiplyScalar(4 * reach * (1 - reach))), G.cradle.q.clone().slerp(G.mag.q, reach), ELBOW.left.clone().add(A.fore).add(V(-0.05, -0.08, 0.16).multiplyScalar(reach)), 0.7);

    const free = 1 - on, bob = moving * free, w = this.walk;
    const x = 0.150 * free + Math.cos(w) * 0.011 * bob - this.sprint * 0.05 + this.lag.x * free - work * 0.075;
    const y = -0.178 * free - SIGHT_Y * on + Math.abs(Math.sin(w)) * 0.013 * bob - this.sprint * 0.04 - this.lag.y * free + this.dip * free + drop * 0.105 + work * 0.050;
    const z = -0.43 * free - 0.2 * on + this.kick * 0.5 - work * 0.05;
    this.root.position.set(x, y, z);
    this.root.rotation.set(this.kick * 0.9 * free + drop * 0.34 - this.sprint * 0.35 + work * 0.08, 0.045 * free + this.sprint * 0.75 + drop * 0.30, work * 0.42 - drop * 0.62 - this.lag.x * 1.4 * free);
    this.root.updateMatrix();
  }
}
