// What is in your hands: the rifle, from art/rifle_a.py, rifle_b.py and hands.py, moved by springs and short timelines, and the pistol (pistol.js) that
// comes up in its place. Drawn after the map with its own lens, but it stands at your eye in the real scene, so the map's sun, shade and sky fall on it.
import * as THREE from 'three';
import { GUN, MOVE, PISTOL } from '../shared/config.js';
import { gearMaterial } from './gear.js';
import { Arm, E, V, ease, handPoses, places } from './hands.js';
import { loadModel } from './model.js';
import { raise } from './optics.js';
import { Pistol } from './pistol.js';

const BOLT_TRAVEL = 0.085, LENS = 50;                                        // LENS: this camera's field of view
const MOVING = ['body', 'barrel', 'bolt', 'mag', 'round'];
const ELBOW = { right: V(0.17, -0.36, 0.40), left: V(-0.20, -0.26, 0.36) };            // the left one is measured from the fore-end: low and behind, so hand and forearm run in one line

export class Rifle {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(LENS, 1, 0.01, 10); this.camera.layers.enable(1);
    this.hold = new THREE.Group(); this.scene.add(this.hold);
    this.root = new THREE.Group(); this.hold.add(this.root);
    this.side = new Pistol(); this.side.root.visible = false; this.hold.add(this.side.root); this.shown = 0;        // shown: 0 the rifle, 1 the pistol
    this.lag = { x: 0, y: 0 };
    this.kick = 0; this.kickV = 0; this.walk = 0; this.sprint = 0; this.dip = 0; this.slide = 0; this.slideV = 0;
    this.cases = []; this.wasBack = 0; this.lens = new Float32Array(4); this.flash = { value: new Float32Array(4) };       // both for the pictures of optics.js
    this.glass = new THREE.Mesh(new THREE.CircleGeometry(1, 128), new THREE.MeshBasicMaterial({ colorWrite: false })); this.glass.renderOrder = -9; this.glass.frustumCulled = false; this.hold.add(this.glass);
  }

  group(model) {
    const out = {};
    for (const g of model.meshes) {
      const o = new THREE.Mesh(g.geometry, g.decal ? this.paint : this.solid); if (g.decal) { o.renderOrder = 2; o.layers.set(1); }       // layer 1 as in frame.js: paint hides nothing
      (out[g.name.replace(/ marks$/, '')] ??= new THREE.Group()).add(o);
    }
    return out;
  }

  /** pistol: the promise of its model, which the soldiers carry too. */
  async load(name, pistol) {
    const { flash } = this; this.solid = gearMaterial({ flash }); this.paint = gearMaterial({ decal: true, flash });
    const [hands, small] = await Promise.all([loadModel('hands'), pistol, this.use(name)]), H = this.group(hands);
    this.side.load(small, this.group(small), H);
    this.right = new Arm(this.root, H['arm right'], [H['hand grip'], H['hand bolt']]); this.left = new Arm(this.root, H['arm left'], [H['hand cradle']]);
  }

  /** Put another rifle in these hands. The last one asked for wins, whatever order they arrive in. */
  async use(name) {
    this.name = name; const m = await loadModel(`rifle_${name}`); if (this.name !== name) return;
    for (const k of MOVING) { const p = this.parts?.[k]; if (p) { this.root.remove(p); p.traverse((o) => o.geometry?.dispose()); } }
    this.parts = this.group(m); this.at = places(m.at);
    for (const k of MOVING) { this.root.add(this.parts[k]); if (this.at[k]) this.parts[k].position.copy(this.at[k]); }
    this.parts.round.position.set(0, this.at.bolt.y - 0.010, 0); this.poses = handPoses(this.at);
  }

  light(day, environment) { if (this.sun) this.scene.remove(this.sun); this.scene.add(this.sun = day.sun.clone()); this.scene.environment = environment; }

  follow(camera) { for (const o of [this.hold, this.camera]) { o.position.copy(camera.position); o.quaternion.copy(camera.quaternion); } }

  /** The muzzle as the player sees it, moved from this lens to the world's. */
  muzzle(camera) {
    this.follow(camera); this.scene.updateMatrixWorld(true); this.camera.updateMatrixWorld(); camera.updateMatrixWorld();
    const it = this.shown ? this.side : this, p = it.at.muzzle.clone().applyMatrix4(it.root.matrixWorld), far = p.distanceTo(camera.position);
    p.toArray(this.flash.value); this.flash.value[3] = this.shown ? 0.5 : 0.95;
    p.project(this.camera); p.z = 0.5; p.unproject(camera).sub(camera.position).normalize();
    return p.multiplyScalar(far).add(camera.position);
  }

  fired() { if (this.shown) this.side.fired(); else { this.kickV = 8.8; this.slideV = 3.7; } }

  eject({ parts, at, root } = this) {
    const m = parts.case.clone(); m.position.copy(at.port).applyMatrix4(root.matrix); m.quaternion.copy(root.quaternion); this.hold.add(m);
    this.cases.push({ m, t: 0, v: V(1.15 + Math.random() * 0.4, 1.0 + Math.random() * 0.4, 0.35), w: V(3 + Math.random() * 6, 14 + Math.random() * 8, 5) });
  }

  update(dt, p, look) {
    if (!this.parts || !this.right) return;
    const F = this.flash.value; F[3] = F[3] > 0.008 ? F[3] * Math.exp(-dt * 93) : 0;
    // one goes down, then the other comes up
    const turn = p.draw > 0 ? 1 - p.draw / (p.gun ? PISTOL.draw : GUN.draw) : 1, old = turn < 0.5, low = old ? (2 * turn) ** 2 : (2 - 2 * turn) ** 2;
    this.shown = old ? 1 - p.gun : p.gun; this.root.visible = !this.shown; this.side.root.visible = !!this.shown;
    const t = GUN.bolt - p.bolt, r = !p.gun && p.reload > 0 ? GUN.reload - p.reload : -1;
    const speed = Math.hypot(p.vx, p.vz), moving = p.ground ? Math.min(1, speed / MOVE.sprint) : 0;
    this.walk += dt * (4 + speed * 1.15);
    this.sprint += ((p.sprint ? 1 : 0) - this.sprint) * Math.min(1, dt * 11);
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 240) {        // small steps: a slow frame must not throw the rifle
      const h = Math.min(left, 1 / 240);
      this.kickV -= (this.kick * 420 + this.kickV * 28) * h; this.kick += this.kickV * h;
      this.slideV -= (this.slide * 1180 + this.slideV * 41) * h; this.slide += this.slideV * h;
    }
    this.lag.x += (Math.max(-0.05, Math.min(0.05, look.dyaw * 0.35)) - this.lag.x) * Math.min(1, dt * 12);
    this.lag.y += (Math.max(-0.04, Math.min(0.04, look.dpitch * 0.35)) - this.lag.y) * Math.min(1, dt * 12);
    this.dip += (Math.max(-0.05, Math.min(0.05, -p.vy * 0.006)) * (p.ground ? 0 : 1) - this.dip) * Math.min(1, dt * 9);

    this.cases = this.cases.filter((c) => {
      c.t += dt; c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotateX(c.w.x * dt); c.m.rotateY(c.w.y * dt);
      if (c.t < 0.9) return true; this.hold.remove(c.m); return false;
    });
    if (this.shown) { this.lens.fill(0); this.glass.visible = false; if (this.side.update(dt, p, { walk: this.walk, bob: moving, sprint: this.sprint, lag: this.lag, dip: this.dip }, low)) this.eject(this.side); return; }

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

    // hands
    const G = this.poses, knob = G.knob.p.clone().sub(A.bolt).applyAxisAngle(V(0, 0, 1), P.bolt.rotation.z).add(A.bolt).add(V(0, 0, P.bolt.position.z));
    const rp = G.grip.p.clone().lerp(knob, work).add(V(0.035, 0.0, 0.03).multiplyScalar(4 * work * (1 - work))), rq = G.grip.q.clone().slerp(E(0, 0, P.bolt.rotation.z).multiply(G.knob.q), work);
    this.right.hands[0].visible = work < 0.5; this.right.hands[1].visible = work >= 0.5;
    this.right.place(rp, rq, ELBOW.right, 0.42);
    const magHand = G.mag.p.clone().add(P.mag.position).sub(A.mag);
    this.left.place(G.cradle.p.clone().lerp(magHand, reach).add(V(-0.05, -0.03, 0).multiplyScalar(4 * reach * (1 - reach))), G.cradle.q.clone().slerp(G.mag.q, reach), ELBOW.left.clone().add(A.fore).add(V(-0.05, -0.08, 0.16).multiplyScalar(reach)), 0.7);

    // as it is held, and from there to the eye
    const w = this.walk, root = this.root;
    root.position.set(
      0.150 + Math.cos(w) * 0.011 * moving - this.sprint * 0.05 + this.lag.x - work * 0.075,
      -0.178 + Math.abs(Math.sin(w)) * 0.013 * moving - this.sprint * 0.04 - this.lag.y + this.dip + drop * 0.105 + work * 0.050 - low * 0.34,
      -0.43 + this.kick * 0.54 - work * 0.05);
    root.rotation.set(this.kick * 0.95 + drop * 0.34 - this.sprint * 0.35 + work * 0.08 - low * 0.75, 0.045 + this.sprint * 0.75 + drop * 0.30, work * 0.42 - drop * 0.62 - this.lag.x * 1.4);
    root.updateMatrix(); raise(root, this.camera, this.name, p.ads, this.kick, this.lens, this.glass);
  }
}
