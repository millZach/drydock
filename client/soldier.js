// The other player, posed from what the server says about them: eye height, aim, scope, speed. The head is placed first,
// in the sphere that counts as a head shot (shared/hit.js), and the body hangs from it, so the pose can never lie about
// where to shoot. Bones are flat and unrotated at rest (art/soldier.py), so each one is simply put where it belongs.
import * as THREE from 'three';
import { MOVE } from '../shared/config.js';
import { handPoses } from './rifle.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0);
const rot = (x, y = 0, z = 0) => Q().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), mix = (a, b, k) => a + (b - a) * k, sat = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { const k = sat(v); return k * k * (3 - 2 * k); };
const basis = (dir, pole) => { const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(); return new THREE.Matrix4().makeBasis(dir, p, dir.clone().cross(p)); };
const FLAT = rot(0, 0, 0.35).multiply(rot(Math.PI / 2)).multiply(rot(0, 0, Math.PI / 2));   // a dropped rifle, on its side by a body on its back

export class Soldier {
  constructor(model, material, layer, rifle) {
    this.g = new THREE.Group(); this.tilt = new THREE.Group(); this.g.add(this.tilt); this.gun = new THREE.Group(); this.near = []; this.far = [];
    this.rest = Object.fromEntries(model.bones.map((b) => [b.name, V(...b.at)]));
    const bones = model.bones.map((b) => Object.assign(new THREE.Bone(), { name: b.name })); this.b = Object.fromEntries(bones.map((b) => [b.name, b])); this.tilt.add(...bones);
    this.skeleton = new THREE.Skeleton(bones, model.bones.map((b) => new THREE.Matrix4().makeTranslation(...b.at.map((v) => -v))));
    for (const m of model.meshes) {
      const far = m.name.endsWith('far'); if (m.decal || (m.skin && layer.only && !far)) continue;
      const o = m.skin ? new THREE.SkinnedMesh(m.geometry, material) : new THREE.Mesh(m.geometry, material);
      if (m.skin) { o.bind(this.skeleton, new THREE.Matrix4()); o.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 1.5); (far ? this.far : this.near).push(o); this.tilt.add(o); } else { this.gun.add(o); (this.guns ??= {})[m.name.slice(-1)] = o; }
      if (layer.only || far) o.layers.set(layer.id); else if (!m.skin) o.layers.enable(layer.id);       // shadows always come from the light version
    }
    this.tilt.add(this.gun);
    const r = this.rest, len = (a, b) => r[a].distanceTo(r[b]);
    this.size = { arm: len('armR', 'foreR'), fore: len('foreR', 'handR'), thigh: len('thighR', 'shinR'), shin: len('shinR', 'footR') };
    // how each limb bone lies at rest: along the limb, with the joint's bending side
    const at = (a, b, pole) => basis(r[b].clone().sub(r[a]).normalize(), pole).invert();
    this.lie = {}; for (const s of ['L', 'R']) Object.assign(this.lie, { [`arm${s}`]: at(`arm${s}`, `fore${s}`, V(0, 0, 1)), [`fore${s}`]: at(`fore${s}`, `hand${s}`, V(0, 0, 1)), [`thigh${s}`]: at(`thigh${s}`, `shin${s}`, V(0, 0, -1)), [`shin${s}`]: at(`shin${s}`, `foot${s}`, V(0, 0, -1)) });
    this.grips = Object.fromEntries(Object.entries(model.at).map(([n, at]) => [n, handPoses(Object.fromEntries(Object.entries(at).map(([k, v]) => [k, V(...v)])))]));
    this.hold(rifle); this.reset();
  }

  /** Every stitch, or the version for someone small on the screen. */
  detail(full) { if (this.full === full) return; this.full = full; for (const o of this.near) o.visible = full; for (const o of this.far) if (full) o.layers.disable(0); else o.layers.enable(0); }

  hold(rifle) { this.hands = this.grips[rifle]; for (const [n, o] of Object.entries(this.guns)) o.visible = n === rifle; }

  reset() { this.fall = 0; this.phase = Math.random(); this.v = V(); this.air = 0; this.run = 0; this.slide = 0; this.was = null; }

  put(name, p, q) { const b = this.b[name]; b.position.copy(p); b.quaternion.copy(q); }

  /** Two bones from a to b, bending toward pole. Returns where the far end really got to. */
  reach(up, low, a, b, l1, l2, pole) {
    const d = b.clone().sub(a), L = Math.min(d.length(), l1 + l2 - 0.002), dir = d.normalize(), c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const m = a.clone().addScaledVector(dir, l1 * c).addScaledVector(p, l1 * Math.sqrt(Math.max(0, 1 - c * c))), e = a.clone().addScaledVector(dir, L);
    for (const [n, s, t] of [[up, a, m], [low, m, e]]) this.put(n, s, Q().setFromRotationMatrix(basis(t.clone().sub(s).normalize(), p).multiply(this.lie[n])));
    this.put(up.replace('arm', 'elbow').replace('thigh', 'knee'), m, this.b[up].quaternion.clone().slerp(this.b[low].quaternion, 0.5));      // halfway, so the joint keeps its thickness
    return e;
  }

  /** @param s {x,y,z,yaw,pitch,eye,ads,dead,ground} */
  update(s, dt) {
    const g = this.g, at = V(s.x, s.y, s.z);
    if (!this.was || this.was.distanceTo(at) > 2 || (this.fall > 0 && !s.dead)) { this.reset(); this.was = at.clone(); }
    if (dt > 0) this.v.lerp(at.clone().sub(this.was).divideScalar(dt), 1 - Math.exp(-dt * 14));
    this.was = at;
    g.position.copy(at); g.rotation.y = s.yaw;
    const v = this.v.clone().applyAxisAngle(Y, -s.yaw), speed = Math.hypot(v.x, v.z), ease = 1 - Math.exp(-dt * 12);
    const flying = s.ground === undefined ? Math.abs(v.y) > 1.5 : !s.ground, sliding = !flying && s.eye < (MOVE.crouchEye + MOVE.slideEye) / 2 + 0.02 && speed > 2.5;
    this.air = mix(this.air, flying ? 1 : 0, ease); this.slide = mix(this.slide, sliding ? 1 : 0, ease);
    this.run = mix(this.run, s.dead ? 0 : sat((speed - MOVE.walk * 1.06) / (MOVE.sprint - MOVE.walk) * 1.6) * (1 - s.ads), ease);
    this.fall = s.dead ? Math.min(1, this.fall + dt * 1.9) : 0;
    const { air, slide, run } = this, limp = smooth(this.fall * 1.5), low = sat((MOVE.eye - s.eye) / (MOVE.eye - MOVE.crouchEye)), r = this.rest, pitch = s.pitch * (1 - limp);

    // trunk, from the head down
    const lean = mix(0.10 + low * 0.62 + run * 0.20, -0.62, slide) * (1 - limp * 0.7), twist = mix(-0.52, -0.16, Math.max(run, limp)), hang = (q, a, b) => r[a].clone().sub(r[b]).applyQuaternion(q);
    const chestQ = rot(-lean + pitch * 0.38).multiply(rot(0, twist)), turn = speed > 0.4 && !sliding ? Math.max(-0.5, Math.min(0.5, Math.atan2(-v.x, Math.abs(v.z) + 0.6))) : 0;
    const hipsQ = rot(-lean * (slide > 0.5 ? 1.35 : 0.35)).multiply(rot(0, twist * 0.5 + turn * 0.4)), spineQ = hipsQ.clone().slerp(chestQ, 0.5), headQ = rot(pitch * 0.85 - limp * 0.35);
    const head = V(0, s.eye - MOVE.eye + r.head.y, 0), chest = head.clone().sub(hang(chestQ, 'head', 'chest')), spine = chest.clone().sub(hang(spineQ, 'chest', 'spine')), hips = spine.clone().sub(hang(hipsQ, 'spine', 'hips'));
    hips.y = Math.max(hips.y, 0.17);
    this.put('head', head, headQ); this.put('chest', chest, chestQ); this.put('spine', spine, spineQ); this.put('hips', hips, hipsQ);

    // legs: planted when still, a stride that covers the ground when moving, tucked in the air, one leg out in a slide
    const go = sat(speed / 1.2) * (1 - air) * (1 - slide), stride = mix(0.95, 2.1, sat(speed / MOVE.sprint)) * (1 - low * 0.25), dir = speed > 0.05 ? V(v.x / speed, 0, v.z / speed) : V(0, 0, -1);
    this.phase = (this.phase + speed * dt / (stride * 1.0)) % 1;
    for (const [n, sgn] of [['L', -1], ['R', 1]]) {
      const u = (this.phase + (sgn > 0 ? 0.5 : 0)) % 1, swing = u > 0.5, t = swing ? (u - 0.5) * 2 : u * 2, along = swing ? -1 + 2 * smooth(t) : 1 - 2 * t, lift = swing ? Math.sin(Math.PI * t) * mix(0.07, 0.26, sat(speed / MOVE.sprint)) : 0;
      const still = V(sgn * (0.12 + low * 0.05), 0, sgn * (0.17 + low * 0.12) + 0.02), walk = dir.clone().multiplyScalar(along * stride * 0.25).add(V(sgn * 0.085, lift, 0.04));
      const p = still.lerp(walk, go).lerp(sgn < 0 ? V(-0.12, 0.34, -0.16) : V(0.13, 0.16, 0.24), air).lerp(sgn < 0 ? V(-0.09, 0.03, hips.z - 0.80) : V(0.15, 0.02, hips.z - 0.30), slide).lerp(V(sgn * 0.16, 0.0, 0.05), limp);
      p.y += r.footR.y;
      const hip = hips.clone().add(hang(hipsQ, `thigh${n}`, 'hips')), pole = V(sgn * (0.22 + low * 0.35 + limp * 0.4), slide * (sgn > 0 ? 1.2 : 0.3), -1);
      const end = this.reach(`thigh${n}`, `shin${n}`, hip, p, this.size.thigh, this.size.shin, pole);
      const toe = mix(0, swing ? -0.75 * (1 - t) + 0.25 * t : 0.22 * (1 - t * 2) - (t > 0.75 ? (t - 0.75) * 1.6 : 0), go * sat(speed / 4)) - air * 0.45 + slide * (sgn < 0 ? 0.85 : 0.1) - limp * 0.5;
      this.put(`foot${n}`, end, rot(toe, sgn < 0 ? 0.10 : -0.42 * (1 - go)));
    }

    // rifle: at the eye, at the hip, or across the body when running; dropped when dead
    const eye = V(0.028, s.eye + 0.01, 0), up = rot(pitch), aimed = { q: up, p: eye.clone().add(V(0, -0.085, -0.245).applyQuaternion(up)) };
    const hipQ = rot(pitch * 0.92 - 0.05, 0.10, -0.06), ready = { q: hipQ, p: V(0.085, s.eye - 0.30, 0).add(V(0, 0, -0.33).applyQuaternion(hipQ)) }, carry = { q: rot(-0.30, 0.95, 0.25), p: V(0.06, s.eye - 0.40, -0.27) };
    const gq = ready.q.clone().slerp(aimed.q, s.ads).slerp(carry.q, run).slerp(FLAT, limp), gp = ready.p.clone().lerp(aimed.p, s.ads).lerp(carry.p, run).lerp(V(0.52, s.eye - 0.70, 0.19), limp);
    this.gun.position.copy(gp); this.gun.quaternion.copy(gq);

    // arms go wherever the rifle needs the hands
    for (const [n, h, pole] of [['R', this.hands.grip, V(0.75, -0.75, 0.35)], ['L', this.hands.cradle, V(-0.55, -0.85, 0.1)]]) {
      const sgn = n === 'R' ? 1 : -1, hq = gq.clone().multiply(h.q), hp = h.p.clone().applyQuaternion(gq).add(gp).lerp(V(sgn * 0.44, s.eye - 0.60 + sgn * 0.12, 0.13), limp);
      const shoulder = chest.clone().add(hang(chestQ, `arm${n}`, 'chest'));
      this.put(`hand${n}`, hp, hq); this.reach(`arm${n}`, `fore${n}`, shoulder, hp, this.size.arm, this.size.fore, pole.applyQuaternion(rot(0, twist * 0.5)));
    }

    // death: the legs go, then the body falls back and settles on the floor
    const f = this.fall, down = f * f * (3 - 2 * f);
    this.tilt.rotation.set(down * Math.PI * 0.47, 0, down * 0.25); this.tilt.position.set(0, down * 0.14 - Math.sin(Math.PI * f) * 0.16, down * 0.15);
  }
}
