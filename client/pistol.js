// The pistol in your hands (art/pistol.py). It hangs from the same place as the rifle and shares its lens, light and sway:
// rifle.js decides which of the two is up and how far, this file moves the parts. The line over its sights is y = 0.
import * as THREE from 'three';
import { PISTOL } from '../shared/config.js';
import { Arm, E, V, ease, pistolPoses, places } from './hands.js';

const TRAVEL = 0.030, OUT = V(0, -0.97, 0.24), FAR = 0.24;                        // how far the slide runs; which way the magazine leaves, and how far down the next one comes from
const ELBOW = { right: V(0.20, -0.30, 0.42), left: V(-0.24, -0.30, 0.34) };
/** Moments of the reload, in seconds. */
export const RELOAD = { out: 0.12, in: 0.84, slide: 1.1 };

export class Pistol {
  constructor() { this.root = new THREE.Group(); this.kick = this.kickV = this.roll = 0; this.since = 9; this.tossed = true; this.wasOut = 0; }

  /** parts: the model by name. hands: the same meshes the rifle uses. */
  load(model, parts, hands) {
    this.parts = parts; this.at = places(model.at); this.poses = pistolPoses(this.at);
    for (const k of ['frame', 'barrel', 'slide', 'mag']) this.root.add(parts[k]);
    const own = (k) => hands[k].clone();
    this.right = new Arm(this.root, own('arm right'), [own('hand grip')]); this.left = new Arm(this.root, own('arm left'), [own('hand support'), own('hand cradle')]);
  }

  fired() { this.kickV += 5.2; this.roll = (Math.random() - 0.5) * 0.06; this.since = 0; this.tossed = false; }

  /** move: the sway of whoever carries it, from rifle.js. low: 0 up, 1 out of sight. Returns true at the moment a case flies out. */
  update(dt, p, move, low) {
    const { walk, bob, sprint, lag, dip } = move, P = this.parts, r = p.gun && p.reload > 0 ? PISTOL.reload - p.reload : -1, on = ease(0, 1, p.ads) * (1 - low), free = 1 - on;
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 240) { const h = Math.min(left, 1 / 240); this.kickV -= (this.kick * 420 + this.kickV * 27) * h; this.kick += this.kickV * h; }
    const t = this.since += dt, run = ease(0, 0.02, t) - ease(0.035, 0.09, t), empty = p.clip === 0 && r < RELOAD.slide ? 1 : 0;
    this.held = empty ? Math.max(this.held ?? 0, ease(0, 0.02, t)) : Math.max(0, (this.held ?? 0) - dt / 0.04);
    const back = Math.max(run, this.held); P.slide.position.z = back * TRAVEL; P.barrel.rotation.x = back * 0.022;

    // the old magazine falls out, the hand brings the next one up from below
    const fall = Math.max(0, r - RELOAD.out), far = r < 0 ? 0 : r < 0.42 ? Math.min(0.5, 7 * fall * fall) : FAR * (1 - ease(0.44, RELOAD.in, r)), reach = r < 0 ? 0 : ease(0.02, 0.24, r) - ease(0.94, 1.22, r);
    P.mag.position.copy(OUT).multiplyScalar(far); P.mag.visible = r < 0 || r < 0.36 || r > 0.43;
    if (this.wasOut > 0.004 && far <= 0.004) this.kickV += 1.5;                                  // it seats with a knock
    this.wasOut = far;
    const turn = r < 0 ? 0 : ease(0, 0.22, r) - ease(1.12, 1.42, r);

    const G = this.poses; this.right.place(G.grip.p, G.grip.q, ELBOW.right, 0.45);
    const hand = G.mag.p.clone().addScaledVector(OUT, r < 0.42 ? FAR * ease(0.04, 0.3, r) : far), q = G.support.q.clone().slerp(G.mag.q, reach);
    this.left.hands[0].visible = reach < 0.5; this.left.hands[1].visible = reach >= 0.5;
    this.left.place(G.support.p.clone().lerp(hand, reach).add(V(-0.045, -0.02, 0.02).multiplyScalar(4 * reach * (1 - reach))), q, ELBOW.left, 0.6);

    const w = walk, k = this.kick, root = this.root;
    root.position.set(
      0.078 * free + Math.cos(w) * 0.010 * bob * free - sprint * 0.02 + lag.x * free - turn * 0.030,
      -0.074 * free + Math.abs(Math.sin(w)) * 0.012 * bob * free - sprint * 0.012 - lag.y * free + dip * free + turn * 0.058 - low * 0.19 + k * 0.10 * free,
      -0.335 * free - 0.315 * on + k * 0.42 + low * 0.05);
    root.rotation.set(k * (1.15 * free + 0.42 * on) + turn * 0.30 - sprint * 0.30 - low * 0.80, 0.055 * free + sprint * 0.30 + turn * 0.34, this.roll * k * 18 - turn * 0.52 - lag.x * 1.2 * free + low * 0.25);
    root.updateMatrix();
    const toss = !this.tossed && t > 0.018; if (toss) this.tossed = true; return toss;
  }
}
