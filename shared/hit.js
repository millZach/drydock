// Where a bullet goes: the world first, then a head sphere and a body capsule.
import { GUN, HITBOX } from './config.js';

function raySphere(o, d, cx, cy, cz, r) {
  const x = o[0] - cx, y = o[1] - cy, z = o[2] - cz;
  const b = x * d[0] + y * d[1] + z * d[2], c = x * x + y * y + z * z - r * r;
  const q = b * b - c;
  if (q < 0) return null;
  const t = -b - Math.sqrt(q);
  return t >= 0 ? t : null;
}

function rayCapsule(o, d, cx, cz, y0, y1, r) {
  let best = null;
  const keep = (t) => { if (t !== null && t >= 0 && (best === null || t < best)) best = t; };
  const x = o[0] - cx, z = o[2] - cz, a = d[0] * d[0] + d[2] * d[2];
  if (a > 1e-9) {
    const b = x * d[0] + z * d[2], q = b * b - a * (x * x + z * z - r * r);
    if (q >= 0) {
      const t = (-b - Math.sqrt(q)) / a, y = o[1] + d[1] * t;
      if (y >= y0 && y <= y1) keep(t);
    }
  }
  keep(raySphere(o, d, cx, y0, cz, r));
  keep(raySphere(o, d, cx, y1, cz, r));
  return best;
}

/** Shapes of a player whose feet are at (x, y, z). The client draws exactly these. */
export function bodyOf(t) {
  const low = Math.min(HITBOX.bodyLow, t.eye * 0.4);
  return {
    headY: t.y + t.eye + HITBOX.headUp, headR: HITBOX.headR,
    y0: t.y + low, y1: t.y + Math.max(low + 0.05, t.eye + HITBOX.bodyTop), bodyR: HITBOX.bodyR,
  };
}

/** Distance and part where a ray meets a player, or null: { dist, head }. */
export function rayPlayer(o, d, t) {
  const s = bodyOf(t);
  const head = raySphere(o, d, t.x, s.headY, t.z, s.headR);
  const body = rayCapsule(o, d, t.x, t.z, s.y0, s.y1, s.bodyR);
  if (head === null && body === null) return null;
  // the head counts whenever the bullet passes through it, even if it grazes a shoulder first
  if (head !== null) return { dist: head, head: true };
  return { dist: body, head: false };
}

/**
 * Fire one bullet. `targets` is a list of { x, y, z, eye, ... }.
 * Returns { end: [x,y,z], n: [x,y,z]|null, dist, target, head }.
 */
export function trace(world, o, d, targets) {
  const wall = world.raycast(o[0], o[1], o[2], d[0], d[1], d[2], GUN.range);
  let dist = wall ? wall.dist : GUN.range, target = null, head = false;
  for (const t of targets) {
    const h = rayPlayer(o, d, t);
    if (h && h.dist < dist) { dist = h.dist; target = t; head = h.head; }
  }
  return {
    end: [o[0] + d[0] * dist, o[1] + d[1] * dist, o[2] + d[2] * dist],
    n: !target && wall ? [wall.nx, wall.ny, wall.nz] : null,
    dist, target, head,
  };
}
