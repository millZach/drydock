// The last seconds of a fight, kept by whoever runs it, so the final kill can be seen again through the eyes of whoever fired.
// Everyone is kept twice: tick by tick as they played it, which is smooth, and by the clock, which is how the others saw them.
import { FINALE, TICK } from './config.js';

const LEAD = Math.round(FINALE.lead * TICK), REST = Math.round(FINALE.hold * TICK), KEEP = LEAD + REST + TICK, MS = 1000 / TICK;
export const [X, Y, Z, EYE, YAW, PITCH, ADS, ZOOM, BOLT, RELOAD, FLAGS, DRAW] = Array(12).keys();      // BOLT: the rifle's, or the pistol's gap
export const GROUND = 1, SPRINT = 2, SLIDE = 4, DEAD = 8, SIDEARM = 16;

const pose = (p, yaw, pitch) => [p.x, p.y, p.z, p.eye, yaw, pitch, p.ads, p.zoom, p.gun ? p.gap : p.bolt, p.reload, (p.ground ? GROUND : 0) | (p.sprint ? SPRINT : 0) | (p.slideT > 0 ? SLIDE : 0) | (p.dead ? DEAD : 0) | (p.gun ? SIDEARM : 0), p.draw];
const short = (q) => q.map((v, i) => { const k = i === YAW || i === PITCH ? 1e4 : 1e3; return Math.round(v * k) / k; });      // a thousandth of a radian would be seen to jump at 8x

/** Did a shot go off from one pose to the next? A change of weapon brings the other one's bolt with it. */
export const went = (a, b) => !((a[FLAGS] ^ b[FLAGS]) & SIDEARM) && b[BOLT] > a[BOLT] + 0.1;

/** Between two poses. A respawn is a jump, and a rifle that has just fired did not half fire. */
export function between(a, b, k) {
  if (k <= 0 || Math.hypot(a[X] - b[X], a[Y] - b[Y], a[Z] - b[Z]) > 2) return a;
  const q = a.map((v, i) => v + (b[i] - v) * k);
  q[YAW] = a[YAW] + Math.atan2(Math.sin(b[YAW] - a[YAW]), Math.cos(b[YAW] - a[YAW])) * k; q[ZOOM] = a[ZOOM]; q[FLAGS] = a[FLAGS];
  for (const i of [BOLT, RELOAD, DRAW]) if (b[i] > a[i]) q[i] = a[i];
  return q;
}

function at(path, t) {
  let i = path.length - 1; while (i > 0 && path[i].t > t) i--;
  const a = path[i], b = path[i + 1]; return b && t > a.t ? between(a.q, b.q, (t - a.t) / (b.t - a.t)) : a.q;
}

export class Tape {
  constructor(people) { this.own = Array.from({ length: people }, () => []); this.path = this.own.map(() => []); this.last = null; }

  /** One tick of somebody, as they played it. */
  did(i, p, yaw, pitch) { const a = this.own[i]; a.push(pose(p, yaw, pitch)); if (a.length > KEEP) { a.shift(); if (this.last?.by === i) this.last.n--; } }
  /** Where somebody is at time t, in ms. */
  was(i, t, p, yaw, pitch) { const a = this.path[i]; a.push({ t, q: pose(p, yaw, pitch) }); if (a.length > KEEP + TICK / 2) a.shift(); }
  /** Somebody came back: what they saw before is another life. */
  born(i) { this.own[i].length = 0; }

  /** @param k { by, who, gun, at: now, seen: the moment of the others on the screen of whoever fired, o, d: the bullet, end, head, dist }. Comes after that tick's did(). */
  kill(k) { this.last = { ...k, n: this.own[k.by].length, hit: at(this.path[k.who], k.seen) }; }

  /** The film of the last kill, once: every list has one pose a tick, and the shot is at number `shot`. */
  cut() {
    const k = this.last; if (!k) return null; this.last = null;
    const from = Math.max(0, k.n - LEAD), own = this.own[k.by].slice(from, k.n + REST), shot = k.n - from - 1;
    while (own.length < shot + 1 + REST) own.push(own.at(-1));
    const rest = []; this.path.forEach((path, i) => {
      if (i === k.by || !path.length) return;
      const a = k.hit, b = at(path, k.at), off = i === k.who ? [a[X] - b[X], a[Y] - b[Y], a[Z] - b[Z]] : null;
      rest.push({ i, at: own.map((_, j) => {
        const t = (j - shot) * MS; if (t < 0 || !off) return short(at(path, k.seen + t));
        if (t === 0) { const q = a.slice(); q[FLAGS] &= ~DEAD; return short(q); }
        // falls from where it was seen to be hit, and comes to rest where it really lies
        const q = at(path, k.at + t).slice(), left = Math.max(0, 1 - t / 250); for (const n of [X, Y, Z]) q[n] += off[n] * left; q[FLAGS] |= DEAD; return short(q);
      }) });
    });
    const { by, who, gun, head, dist } = k; return { by, who, gun, head, dist, shot, o: short(k.o), d: k.d.map((v) => Math.round(v * 1e5) / 1e5), end: short(k.end), own: own.map(short), rest };
  }
}
