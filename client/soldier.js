// The other player, posed from what the server says about them: eye height, aim, scope, speed. The head is placed first,
// in the sphere that counts as a head shot (shared/hit.js), and the body hangs from it, so the pose can never lie about
// where to shoot. The steps are recorded ones (gait.js): the legs run the way the soldier moves, the chest faces where they aim. Bones are flat and unrotated at rest (art/soldier.py), so each one is simply put where it belongs.
import * as THREE from 'three';
import { MOVE } from '../shared/config.js';
import { gait, stride } from './gait.js';
import { handPoses, pistolPoses, places } from './hands.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0);
const rot = (x, y = 0, z = 0) => Q().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), mix = (a, b, k) => a + (b - a) * k, sat = (v) => Math.max(0, Math.min(1, v));
const toward = (a, b, by) => a + Math.max(-by, Math.min(by, b - a)), smooth = (v) => { const k = sat(v); return k * k * (3 - 2 * k); };
const basis = (dir, pole) => { const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(); return new THREE.Matrix4().makeBasis(dir, p, dir.clone().cross(p)); };
const SOLE = [[0.07, -0.085], [-0.13, -0.095], [-0.205, -0.07]];    // heel, ball and toe of the boot from the ankle: back, up
const SLUNG = rot(0, 0, 0.42).multiply(rot(Math.PI / 2)).multiply(rot(0, 0, -Math.PI / 2)), BACK = V(0.05, -0.10, 0.212);      // the rifle on the back, muzzle up, while the pistol is out
const FLAT = rot(0, 0, 0.35).multiply(rot(Math.PI / 2)).multiply(rot(0, 0, Math.PI / 2));   // a dropped rifle, on its side by a body on its back

export class Soldier {
  /** pistol: its model; everybody carries the same one. */
  constructor(model, material, layer, rifle, pistol) {
    this.g = new THREE.Group(); this.tilt = new THREE.Group(); this.g.add(this.tilt); this.gun = new THREE.Group(); this.side = new THREE.Group(); this.near = []; this.far = [];
    this.rest = Object.fromEntries(model.bones.map((b) => [b.name, V(...b.at)]));
    const bones = model.bones.map((b) => Object.assign(new THREE.Bone(), { name: b.name })); this.b = Object.fromEntries(bones.map((b) => [b.name, b])); this.tilt.add(...bones);
    this.skeleton = new THREE.Skeleton(bones, model.bones.map((b) => new THREE.Matrix4().makeTranslation(...b.at.map((v) => -v))));
    for (const m of model.meshes) {
      const far = m.name.endsWith('far'); if (m.decal || (m.skin && layer.only && !far)) continue;
      const o = m.skin ? new THREE.SkinnedMesh(m.geometry, material) : new THREE.Mesh(m.geometry, material);
      if (m.skin) { o.bind(this.skeleton, new THREE.Matrix4()); o.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 1.5); (far ? this.far : this.near).push(o); this.tilt.add(o); } else { this.gun.add(o); (this.guns ??= {})[m.name.slice(-1)] = o; }
      if (layer.only || far) o.layers.set(layer.id); else if (!m.skin) o.layers.enable(layer.id);       // shadows always come from the light version
    }
    const small = pistol?.meshes.find((m) => m.name === 'pistol far');
    if (small) { const o = new THREE.Mesh(small.geometry, material); if (layer.only) o.layers.set(layer.id); else o.layers.enable(layer.id); this.side.add(o); this.pistol = pistolPoses(places(pistol.at)); }
    this.tilt.add(this.gun, this.side);
    const r = this.rest, len = (a, b) => r[a].distanceTo(r[b]);
    this.size = { arm: len('armR', 'foreR'), fore: len('foreR', 'handR'), thigh: len('thighR', 'shinR'), shin: len('shinR', 'footR') };
    // how each limb bone lies at rest: along the limb, with the joint's bending side
    const at = (a, b, pole) => basis(r[b].clone().sub(r[a]).normalize(), pole).invert();
    this.lie = {}; for (const s of ['L', 'R']) Object.assign(this.lie, { [`arm${s}`]: at(`arm${s}`, `fore${s}`, V(0, 0, 1)), [`fore${s}`]: at(`fore${s}`, `hand${s}`, V(0, 0, 1)), [`thigh${s}`]: at(`thigh${s}`, `shin${s}`, V(0, 0, -1)), [`shin${s}`]: at(`shin${s}`, `foot${s}`, V(0, 0, -1)) });
    this.grips = Object.fromEntries(Object.entries(model.at).map(([n, at]) => [n, handPoses(places(at))]));
    this.hold(rifle); this.reset();
  }

  /** Every stitch, or the version for someone small on the screen. */
  detail(full) { if (this.full === full) return; this.full = full; for (const o of this.near) o.visible = full; for (const o of this.far) if (full) o.layers.disable(0); else o.layers.enable(0); }

  hold(rifle) { this.hands = this.grips[rifle]; for (const [n, o] of Object.entries(this.guns)) o.visible = n === rifle; }

  reset() { this.fall = 0; this.phase = Math.random(); this.v = V(); this.air = 0; this.run = 0; this.slide = 0; this.go = 0; this.way = 0; this.turning = 0; this.back = false; this.rev = 0; this.ads = 0; this.swap = 0; this.base = null; this.was = null; }

  put(name, p, q) { const b = this.b[name]; b.position.copy(p); b.quaternion.copy(q); }

  /** Two bones from a to b, bending toward pole. Returns where the far end really got to. */
  reach(up, low, a, b, l1, l2, pole) {
    const d = b.clone().sub(a), L = Math.min(d.length(), l1 + l2 - 0.002), dir = d.normalize(), c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const m = a.clone().addScaledVector(dir, l1 * c).addScaledVector(p, l1 * Math.sqrt(Math.max(0, 1 - c * c))), e = a.clone().addScaledVector(dir, L);
    for (const [n, s, t] of [[up, a, m], [low, m, e]]) this.put(n, s, Q().setFromRotationMatrix(basis(t.clone().sub(s).normalize(), p).multiply(this.lie[n])));
    this.put(up.replace('arm', 'elbow').replace('thigh', 'knee'), m, this.b[up].quaternion.clone().slerp(this.b[low].quaternion, 0.5));      // halfway, so the joint keeps its thickness
    return e;
  }

  /** @param s {x,y,z,yaw,pitch,eye,ads,dead,ground,gun} */
  update(s, dt) {
    const g = this.g, at = V(s.x, s.y, s.z);
    if (!this.was || this.was.distanceTo(at) > 2 || (this.fall > 0 && !s.dead)) { this.reset(); this.was = at.clone(); }
    if (dt > 0) this.v.lerp(at.clone().sub(this.was).divideScalar(dt), 1 - Math.exp(-dt * 14));
    this.was = at;
    g.position.copy(at); g.rotation.y = s.yaw; this.ads = Math.max(s.ads, this.ads - dt * 8);        // a hit throws you off the scope at once; the arms need a moment
    const v = this.v.clone().applyAxisAngle(Y, -s.yaw), speed = Math.hypot(v.x, v.z), ease = 1 - Math.exp(-dt * 12);
    const flying = s.ground === undefined ? Math.abs(v.y) > 1.5 : !s.ground, sliding = !flying && s.eye < (MOVE.crouchEye + MOVE.slideEye) / 2 + 0.02 && speed > 2.5;
    const { ads } = this; this.air = mix(this.air, flying ? 1 : 0, ease); this.slide = toward(this.slide, sliding ? 1 : 0, dt * 5);
    this.run = mix(this.run, s.dead ? 0 : sat((speed - MOVE.walk * 1.06) / (MOVE.sprint - MOVE.walk) * 1.6) * (1 - ads), ease);
    this.fall = s.dead ? Math.min(1, this.fall + dt * 1.9) : 0;
    this.swap = toward(this.swap, s.gun && this.pistol ? 1 : 0, dt * 4.5);
    const { air, run } = this, slide = smooth(this.slide), limp = smooth(this.fall * 1.5), low = sat((MOVE.eye - s.eye) / (MOVE.eye - MOVE.crouchEye)), r = this.rest, pitch = s.pitch * (1 - limp);

    // which way the legs go, against where the chest points: up to a right angle they turn and run there, past it they step backwards
    const heading = Math.atan2(-v.x, -v.z), slow = sat((speed - 0.3) / 0.9) * (1 - air) * (1 - slide) * (1 - limp); this.go = mix(this.go, slow, ease);
    if (speed > 0.6) { if (Math.abs(heading) > 1.95) this.back = true; else if (Math.abs(heading) < 1.35) this.back = false; let way = heading - (this.back ? Math.PI * Math.sign(heading) : 0); if (this.go < 0.1) { this.way = way; this.turning = 0; } const t = Math.min(dt, 0.05); this.turning += ((way - this.way) * 320 - this.turning * 34) * t; this.way += this.turning * t; }
    this.rev = toward(this.rev, this.back ? 1 : 0, dt * 5);
    const { go, way } = this, rev = smooth(this.rev), fly = smooth(air), creep = Math.max(ads, sat(low * 1.6), rev * 0.45), short = 1 - low * 0.28, leg = this.size.thigh + this.size.shin, side = Math.abs(Math.sin(way));
    this.phase = (this.phase + (1 - rev * 2) * speed * dt / (stride(speed, creep) * short * leg) + 1) % 1;
    const step = gait(speed, this.phase, creep), steady = 1 - ads * 0.8, sway = go * steady * (1 - low * 0.4);

    // trunk, from the head down. The head stays put, so the spine takes up what the hips rise and fall
    const push = go * mix(sat(speed / MOVE.walk) * 0.09 * Math.cos(way), -0.05, rev) * (1 - low), lean = mix(0.10 + low * 0.62 + run * 0.17 + push, -0.62, slide) * (1 - limp * 0.7) + (step.cp - 0.14) * 0.8 * sway * run, twist = mix(mix(-0.52, -0.40, go * (1 - ads)), -0.10, Math.max(run, limp)), hang = (q, a, b) => r[a].clone().sub(r[b]).applyQuaternion(q);
    const chestQ = rot(-lean + pitch * 0.38, 0, go * 0.07 * Math.sin(way) * (1 - rev * 2) - step.cr * sway * 0.8).multiply(rot(0, twist + step.cy * sway * mix(0.45, 0.95, run)));
    const hipsQ = rot(0, mix(twist * 0.5, way * 0.62 + step.hy * mix(0.6, 1, run) - run * 0.05, go), 0).multiply(rot(-lean * (slide > 0.5 ? 1.35 : mix(0.35, 0.6, run)), 0, -step.hr * go * 0.8)), spineQ = hipsQ.clone().slerp(chestQ, 0.5), headQ = rot(pitch * 0.85 - limp * 0.35);
    const head = V(0, s.eye - MOVE.eye + r.head.y, 0), chest = head.clone().sub(hang(chestQ, 'head', 'chest')), spine = chest.clone().sub(hang(spineQ, 'chest', 'spine')), hips = spine.clone().sub(hang(hipsQ, 'spine', 'hips'));
    const drop = go * (1 - low) * (r.footR.y + (0.968 - ads * 0.012 + step.bob * 0.75) * leg - 0.006 - hips.y), sideways = step.side * leg * go * 0.8;
    hips.y = Math.max(hips.y + drop + low * go * step.bob * leg * 0.5, 0.17); spine.y += drop * 0.72; chest.y += drop * 0.44;
    hips.x += sideways * Math.cos(way); hips.z -= sideways * Math.sin(way); spine.x += sideways * 0.5 * Math.cos(way);
    this.put('head', head, headQ); this.put('chest', chest, chestQ); this.put('spine', spine, spineQ); this.put('hips', hips, hipsQ);

    const base = V(hips.x, 0, hips.z); this.base = this.base ? this.base.lerp(base, 1 - Math.exp(-dt * 5)) : base;      // the feet follow where the hips are on average, or they would slide with every sway

    // legs: planted when still, recorded steps when moving, tucked in the air, one leg out in a slide
    const turn = way * 0.85, ahead = V(-Math.sin(way), 0, -Math.cos(way)), across = V(Math.cos(way * 0.8), 0, -Math.sin(way * 0.8)), under = low * 0.25;
    for (const [n, sgn] of [['L', -1], ['R', 1]]) {
      const f = step[n], lift = (1 - rev * 0.3) * (1 - low * 0.25), tip = f.toe * (1 - rev * 0.25) * go * (1 - low * 0.3), still = V(sgn * (0.12 + low * 0.05), 0, sgn * (0.17 + low * 0.12) + 0.02);
      const walk = V(this.base.x, 0, this.base.z - under).addScaledVector(ahead, f.z * leg * short).addScaledVector(across, sgn * (f.x * leg * (1 - run * 0.2) + 0.035 + low * 0.06 + side * 0.02)); walk.y = f.y * leg * lift * (1 - smooth(slide * 2.5));
      const p = still.lerp(walk, go).lerp(sgn < 0 ? V(-0.12, 0.34, -0.16) : V(0.13, 0.16, 0.24), fly).lerp(sgn < 0 ? V(-0.09, 0.03, hips.z - 0.80) : V(0.15, 0.02, hips.z - 0.30), slide).lerp(V(sgn * 0.16, 0.0, 0.05), limp);
      const toe = tip - fly * 0.45 + slide * (sgn < 0 ? 0.85 : 0.1) - limp * 0.5;
      p.y = Math.max(p.y + r.footR.y, go * Math.max(...SOLE.map(([z, y]) => z * Math.sin(toe) - y * Math.cos(toe))));      // the boot rolls over its toe, not through the floor
      const hip = hips.clone().add(hang(hipsQ, `thigh${n}`, 'hips')), right = V(Math.cos(turn * go), 0, -Math.sin(turn * go)), pole = right.clone().cross(p.clone().sub(hip).normalize()).addScaledVector(right, sgn * (0.22 + low * 0.35 + limp * 0.4) * (1 - go * 0.55));      // knees point ahead of a leg that hangs, up from one stretched out
      const end = this.reach(`thigh${n}`, `shin${n}`, hip, p, this.size.thigh, this.size.shin, pole);
      this.put(`foot${n}`, end, rot(toe, mix(sgn < 0 ? 0.10 : -0.42, turn - sgn * 0.08, go)));
    }

    // rifle: at the eye, at the hip, or across the chest when running, where it swings with the shoulders; dropped when dead
    const eye = V(0.028, s.eye + 0.01, 0), up = rot(pitch), aimed = { q: up, p: eye.clone().add(V(0, -0.085, -0.245).applyQuaternion(up)) }, beat = step.bob * leg * sway, tuck = go * (1 - ads);
    const hipQ = rot(pitch * 0.92 - 0.05 - tuck * 0.07 - beat * 0.5, 0.10 + step.cy * sway * 0.3, -0.06 - step.cr * sway * 0.5), ready = { q: hipQ, p: V(0.085 + step.side * sway * 0.4, s.eye - 0.30 - tuck * 0.015 + beat * 0.35, 0).add(V(0, 0, -0.33 + tuck * 0.05).applyQuaternion(hipQ)) };
    const swing = rot(0, step.cy * sway * 0.9, -step.cr * sway), carry = { q: swing.clone().multiply(rot(0.42, 1.12, 0.10)), p: V(0.03, s.eye - 0.41 + beat * 0.5, -0.235).applyQuaternion(rot(0, step.cy * sway * 0.6)) };
    const gq = ready.q.clone().slerp(aimed.q, ads).slerp(carry.q, run * (1 - slide)).slerp(FLAT, limp), gp = ready.p.clone().lerp(aimed.p, ads).lerp(carry.p, run * (1 - slide)).lerp(V(0.52, s.eye - 0.70, 0.19), limp);

    // the pistol: out in front of the eye in both hands, lower when only held ready, close to the chest and down when running. Meanwhile the rifle goes on the back
    const k = smooth(this.swap), small = this.swap > 0.45; this.side.visible = small;
    if (k > 0) {
      const aim = { q: up, p: eye.clone().setX(0.02).add(V(0, 0, -0.46).applyQuaternion(up)) }, low2 = { q: rot(pitch * 0.95 - 0.06, 0.04, 0), p: V(0.05 + step.side * sway * 0.4, s.eye - 0.155 + beat * 0.35, 0).add(V(0, 0, -0.42).applyQuaternion(rot(pitch * 0.95))) };
      const runs = { q: swing.clone().multiply(rot(-0.75, 0.45, 0)), p: V(0.07, s.eye - 0.36 + beat * 0.5, -0.30).applyQuaternion(rot(0, step.cy * sway * 0.6)) }, r1 = run * (1 - slide);
      this.side.quaternion.copy(low2.q).slerp(aim.q, ads).slerp(runs.q, r1).slerp(FLAT, limp); this.side.position.copy(low2.p).lerp(aim.p, ads).lerp(runs.p, r1).lerp(V(0.42, s.eye - 0.70, -0.30), limp);
      gq.slerp(chestQ.clone().multiply(SLUNG), k); gp.lerp(chest.clone().add(BACK.clone().applyQuaternion(chestQ)), k);
    }
    this.gun.position.copy(gp); this.gun.quaternion.copy(gq);

    // arms go wherever the rifle needs the hands
    const held = small ? this.side : this.gun, hands = small ? this.pistol : this.hands, over = this.swap > 0 && this.swap < 1 ? Math.sin(Math.PI * k) : 0;      // halfway from one to the other both hands are at the chest
    for (const [n, h, pole] of [['R', hands.grip, V(0.75, -0.75, 0.35)], ['L', hands.cradle, V(-0.55, -0.85, 0.1)]]) {
      const sgn = n === 'R' ? 1 : -1, hq = held.quaternion.clone().multiply(h.q), hp = h.p.clone().applyQuaternion(held.quaternion).add(held.position).lerp(V(sgn * 0.16, s.eye - 0.42, -0.26), over).lerp(V(sgn * 0.44, s.eye - 0.60 + sgn * 0.12, 0.13), limp);
      const shoulder = chest.clone().add(hang(chestQ, `arm${n}`, 'chest'));
      this.put(`hand${n}`, hp, hq); this.reach(`arm${n}`, `fore${n}`, shoulder, hp, this.size.arm, this.size.fore, pole.applyQuaternion(rot(0, twist * 0.5)));
    }

    // death: the legs go, then the body falls back and settles on the floor
    const f = this.fall, down = f * f * (3 - 2 * f);
    this.tilt.rotation.set(down * Math.PI * 0.47, 0, down * 0.25); this.tilt.position.set(0, down * 0.14 - Math.sin(Math.PI * f) * 0.16, down * 0.15);
  }
}
