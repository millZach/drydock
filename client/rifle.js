// The rifle in your hands, in grey blocks. The modeled one replaces build() and keeps the part names
// `bolt` and `mag`, which the animation moves.
import * as THREE from 'three';
import { GUN, MOVE } from '../shared/config.js';

const ease = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const SIGHT_Y = 0.085;

export class Rifle {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
    const key = new THREE.DirectionalLight(0xfff1dc, 2.6); key.position.set(-1, 2, 1);
    this.scene.add(key, new THREE.HemisphereLight(0xcfe0ec, 0x8b8378, 1.7));
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.build();
    this.lag = { x: 0, y: 0 };
    this.kick = 0; this.kickV = 0; this.walk = 0; this.sprint = 0; this.dip = 0;
  }

  build() {
    const tone = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, metalness: 0.1 });
    const body = tone(0x5d6468), dark = tone(0x33383b), light = tone(0x8d9496);
    const box = (m, w, h, d, x, y, z, parent = this.root) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); parent.add(o); return o; };
    const tube = (m, r, l, x, y, z, parent = this.root, r2 = r) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, l, 20).rotateX(Math.PI / 2), m); o.position.set(x, y, z); parent.add(o); return o; };
    box(body, 0.05, 0.065, 0.34, 0, 0, -0.1);                  // receiver
    box(body, 0.044, 0.05, 0.3, 0, -0.008, -0.4);              // fore-end
    box(body, 0.04, 0.085, 0.22, 0, -0.03, 0.2);               // stock
    box(dark, 0.034, 0.1, 0.05, 0, -0.075, 0.04).rotation.x = -0.35;
    tube(dark, 0.013, 0.62, 0, 0.012, -0.72); tube(dark, 0.021, 0.09, 0, 0.012, -1.06);
    tube(dark, 0.017, 0.26, 0, SIGHT_Y, -0.1); tube(dark, 0.027, 0.08, 0, SIGHT_Y, -0.25); tube(dark, 0.023, 0.06, 0, SIGHT_Y, 0.04);
    box(dark, 0.02, 0.035, 0.03, 0, 0.05, -0.18); box(dark, 0.02, 0.035, 0.03, 0, 0.05, -0.02);
    this.mag = box(dark, 0.036, 0.09, 0.08, 0, -0.07, -0.12);
    this.bolt = new THREE.Group(); this.bolt.position.set(0.02, 0.012, 0.0); this.root.add(this.bolt);
    tube(light, 0.011, 0.12, 0, 0, -0.03, this.bolt); box(light, 0.055, 0.01, 0.012, 0.035, -0.012, 0.02, this.bolt);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 10), light); knob.position.set(0.065, -0.018, 0.02); this.bolt.add(knob);
  }

  fired() { this.kickV = 5.5; }

  update(dt, p, look) {
    const on = p.ads, t = GUN.bolt - p.bolt, r = p.reload > 0 ? GUN.reload - p.reload : -1;
    const speed = Math.hypot(p.vx, p.vz), moving = p.ground ? Math.min(1, speed / MOVE.sprint) : 0;
    this.walk += dt * (4 + speed * 1.15);
    this.sprint += ((p.sprint ? 1 : 0) - this.sprint) * Math.min(1, dt * 11);
    this.kickV -= (this.kick * 260 + this.kickV * 22) * dt; this.kick += this.kickV * dt;
    this.lag.x += (Math.max(-0.05, Math.min(0.05, look.dyaw * 0.35)) - this.lag.x) * Math.min(1, dt * 12);
    this.lag.y += (Math.max(-0.04, Math.min(0.04, look.dpitch * 0.35)) - this.lag.y) * Math.min(1, dt * 12);
    this.dip += (Math.max(-0.05, Math.min(0.05, -p.vy * 0.006)) * (p.ground ? 0 : 1) - this.dip) * Math.min(1, dt * 9);

    // bolt: lift, pull, push, lock
    let lift = 0, back = 0, work = 0;
    if (p.bolt > 0) {
      lift = ease(0.12, 0.24, t) - ease(0.62, 0.76, t); back = ease(0.24, 0.4, t) - ease(0.46, 0.62, t); work = ease(0.08, 0.22, t) - ease(0.66, 0.85, t);
    }
    let drop = 0, magOut = 0;
    if (r >= 0) {
      drop = ease(0, 0.3, r) - ease(2.05, 2.4, r); magOut = ease(0.35, 0.6, r) - ease(1.1, 1.45, r);
      lift = ease(1.55, 1.65, r) - ease(1.95, 2.05, r); back = ease(1.65, 1.78, r) - ease(1.82, 1.95, r);
    }
    this.bolt.rotation.z = lift * 1.05; this.bolt.position.z = back * 0.085;
    this.mag.position.y = -0.07 - magOut * 0.2; this.mag.rotation.x = magOut * 0.5;

    const free = 1 - on, bob = moving * free, w = this.walk;
    const x = 0.175 * free + Math.cos(w) * 0.011 * bob - this.sprint * 0.05 + this.lag.x * free + work * -0.02;
    const y = -0.2 * free - SIGHT_Y * on + Math.abs(Math.sin(w)) * 0.013 * bob - this.sprint * 0.04 - this.lag.y * free + this.dip * free - drop * 0.06;
    const z = -0.56 * free - 0.2 * on + this.kick * 0.5;
    this.root.position.set(x, y, z);
    this.root.rotation.set(this.kick * 0.9 * free + drop * 0.35 - this.sprint * 0.35 + work * 0.12, this.sprint * 0.75 + drop * 0.25, work * 0.28 + drop * 0.35 - this.lag.x * 1.4 * free);
  }
}
