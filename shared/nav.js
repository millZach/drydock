// Where a person can stand and how they get from there to anywhere else, worked out from the collision itself, so it
// follows the map when the map changes. Bots walk it (shared/bots.js) and everybody's respawns are picked from it.
import * as THREE from 'three';
import { MOVE } from './config.js';

const R = MOVE.radius, H = MOVE.height;
const AROUND = [[1, 0], [0, 1], [1, 1], [1, -1]];
export const WALK = 0, DROP = 1, JUMP = 2;
const lo = new THREE.Vector3(), hi = new THREE.Vector3();

export class Nav {
  /** saved: what save() gave for this same map. Without it everything is worked out again, which takes most of a second. */
  constructor(world, saved) {
    const { x: X, z: Z } = world.map.grid, NX = 2 * X + 1, NZ = 2 * Z + 1;
    Object.assign(this, { world, map: world.map, X, Z, NX, NZ, nodes: [], cells: Array.from({ length: NX * NZ }, () => []) });
    if (saved) return void this.restore(saved);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) for (const y of this.floors(i - X, j - Z)) {
      this.cells[j * NX + i].push(this.nodes.length); this.nodes.push({ i: this.nodes.length, x: i - X, y, z: j - Z, to: [] });
    }
    for (const a of this.nodes) for (const [dx, dz] of AROUND) for (const i of this.cell(a.x + dx, a.z + dz)) { const b = this.nodes[i]; if (!this.walk(a, b)) { this.hop(a, b); this.hop(b, a); } }
    for (const a of this.nodes) if (a.y > this.map.leaps) this.leaps(a);
    this.prune();
    /** Places to come back to life. */
    this.spots = this.nodes.filter((n) => this.map.rest(n) && n.to.length >= 5 && this.stands(n.x, n.y, n.z, 0.002));
  }

  /** Everything above as plain numbers: per place its cell, height and ways on, then the numbers of the places to come back to life. */
  save() { return { places: this.nodes.map((n) => [(n.z + this.Z) * this.NX + n.x + this.X, n.y, ...n.to.flatMap((e) => [e.n, e.d, e.how])]), spots: this.spots.map((n) => n.i) }; }

  restore({ places, spots }) {
    const { X, Z, NX } = this;
    this.nodes = places.map(([c, y, ...ways], i) => {
      this.cells[c].push(i); const to = []; for (let k = 0; k < ways.length; k += 3) to.push({ n: ways[k], d: ways[k + 1], how: ways[k + 2] });
      return { i, x: c % NX - X, y, z: Math.floor(c / NX) - Z, to };
    });
    this.spots = spots.map((i) => this.nodes[i]);
  }

  cell(x, z) { const { X, Z, NX, NZ } = this, i = Math.round(x + X), j = Math.round(z + Z); return i < 0 || j < 0 || i >= NX || j >= NZ ? [] : this.cells[j * NX + i]; }

  stands(x, y, z, slack = 0.03) {
    lo.set(x, y + R + 0.03, z); hi.set(x, y + H - R + 0.03, z); this.world.capsule(lo, hi, R, 0.55);
    return Math.hypot(lo.x - x, lo.z - z) < slack && Math.abs(lo.y - y - R - 0.03) < 0.12;
  }

  /** Not on the very edge of something. */
  firm(x, y, z) { return [[0.24, 0], [-0.24, 0], [0, 0.24], [0, -0.24]].every(([a, b]) => { const g = this.world.ground(x + a, y + 0.3, z + b, 0.6); return g !== null && Math.abs(g - y) < 0.2; }); }

  floors(x, z) {
    const out = []; let y = this.map.grid.top;
    for (let n = 0; n < 12; n++) {
      const h = this.world.raycast(x, y, z, 0, -1, 0, y + 0.5); if (!h) break;
      const at = y - h.dist; if (h.ny > 0.7 && !this.world.raycast(x, at + 0.05, z, 0, 1, 0, H) && this.stands(x, at, z) && this.firm(x, at, z)) out.push(at);
      y = at - 0.02;
    }
    return out;
  }

  /** Level, a step or a ramp: is there floor, and room, all the way? Then it is a walk in both directions. */
  walk(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = d > 1.1 ? 12 : 8; if (Math.abs(b.y - a.y) >= 0.9) return false;
    let y = a.y;
    for (let k = 1; k <= n; k++) {                                     // a slope rises a little at a time; a ledge does not
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n, g = this.world.ground(x, y + 0.3, z, 0.6);
      if (g === null || Math.abs(g - y) > 0.12 || (k % 4 === 0 && k < n && !this.stands(x, g, z))) return false; y = g;
    }
    if (Math.abs(b.y - y) > 0.12) return false;
    a.to.push({ n: b.i, d, how: WALK }); b.to.push({ n: a.i, d, how: WALK }); return true;
  }

  /** Up onto a crate, or down off an edge. */
  hop(a, b) {
    const w = this.world, up = b.y - a.y, d = Math.hypot(b.x - a.x, b.z - a.z), top = Math.max(a.y, b.y) + 0.2, free = (h) => w.clear(a.x, top + h, a.z, b.x, top + h, b.z);
    if (up > 0.3 && up < 1.25 && free(0.1) && free(1.5) && w.clear(a.x, a.y + 1, a.z, a.x, top + 1.6, a.z)) a.to.push({ n: b.i, d: d + 2, how: JUMP });
    else if (up < -0.3 && up > -11 && free(0.1) && free(1.5) && w.clear(b.x, top, b.z, b.x, b.y + 0.2, b.z)) a.to.push({ n: b.i, d: d + 1, how: DROP });
  }

  /** From a high edge across a gap to something a little lower. */
  leaps(a) {
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
      const d = Math.hypot(dx, dz); if (d < 2 || d > 4.2) continue;
      for (const i of this.cell(a.x + dx, a.z + dz)) {
        const b = this.nodes[i], up = b.y - a.y; if (up > 0.6 || up < -3) continue;
        const mid = this.world.ground((a.x + b.x) / 2, a.y + 0.5, (a.z + b.z) / 2, 1.2); if (mid !== null && mid > a.y - 0.5) continue;
        const free = (h) => this.world.clear(a.x, a.y + h, a.z, b.x, a.y + h, b.z); if (free(0.6) && free(1.2) && free(2.6)) a.to.push({ n: b.i, d: d + 3, how: JUMP });
      }
    }
  }

  /** Keep only places you can walk to from a spawn and get back from. */
  prune() {
    const flood = (next) => { const seen = new Set([this.near(this.map.spawns[0][1]).i]), todo = [...seen]; while (todo.length) for (const n of next(todo.pop())) if (!seen.has(n)) { seen.add(n); todo.push(n); } return seen; };
    const back = this.nodes.map(() => []); for (const a of this.nodes) for (const e of a.to) back[e.n].push(a.i);
    const there = flood((i) => this.nodes[i].to.map((e) => e.n)), home = flood((i) => back[i]), keep = this.nodes.filter((n) => there.has(n.i) && home.has(n.i)), now = new Map(keep.map((n, i) => [n.i, i]));
    this.cells = this.cells.map((c) => c.filter((i) => now.has(i)).map((i) => now.get(i)));
    for (const n of keep) { n.to = n.to.filter((e) => now.has(e.n)).map((e) => ({ ...e, n: now.get(e.n) })); n.i = now.get(n.i); }
    this.nodes = keep;
  }

  /** The node a point stands on, or the closest one. */
  near(p) {
    let best = null, least = Infinity;
    for (let r = 0; r <= 3 && !best; r++) for (let dx = -r - 1; dx <= r + 1; dx++) for (let dz = -r - 1; dz <= r + 1; dz++) for (const i of this.cell(Math.round(p.x - 0.5) + 0.5 + dx, Math.round(p.z - 0.5) + 0.5 + dz)) {
      const n = this.nodes[i], d = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * 3; if (d < least) { least = d; best = n; }
    }
    return best;
  }

  /** The way that shows the most, rather toward the middle of the map than away from it. */
  face(n) {
    let best = 0, most = -1;
    for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8, dx = -Math.sin(a), dz = -Math.cos(a), h = this.world.raycast(n.x, n.y + MOVE.eye, n.z, dx, 0, dz, 30), v = (h ? h.dist : 30) - 6 * (dx * n.x + dz * n.z) / Math.max(1, Math.hypot(n.x, n.z));
      if (v > most) { most = v; best = a; }
    }
    return best;
  }

  /** Nodes from one to another, or null. bias(node) makes ground dearer, so two walks between the same places differ. */
  route(from, to, bias = () => 1) {
    const cost = new Float64Array(this.nodes.length).fill(Infinity), via = new Int32Array(this.nodes.length).fill(-1), done = new Uint8Array(this.nodes.length), heap = [[0, from.i]];
    const far = (n) => Math.hypot(n.x - to.x, n.y - to.y, n.z - to.z); cost[from.i] = 0;
    const push = (e) => { let i = heap.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
    const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
    while (heap.length) {
      const i = pop()[1]; if (done[i]) continue; done[i] = 1; if (i === to.i) break;
      for (const e of this.nodes[i].to) { const c = cost[i] + e.d * bias(e.n, e); if (c < cost[e.n]) { cost[e.n] = c; via[e.n] = i; push([c + far(this.nodes[e.n]), e.n]); } }
    }
    if (via[to.i] < 0 && from !== to) return null;
    const out = []; for (let i = to.i; i >= 0; i = via[i]) out.push(this.nodes[i]);
    return out.reverse();
  }
}

const SEEN_AT = [1.65, 0.9];
/**
 * Where somebody comes back: any spot at random that no living enemy can see, at least `near` metres from all of them
 * and not close to the places used last. With nowhere that good left, the best of what was looked at.
 */
export function pickSpawn(nav, foes, { last = [], near = 18, rnd = Math.random } = {}) {
  let best = null, most = -Infinity;
  for (let n = 0; n < 90; n++) {
    const at = nav.spots[Math.floor(rnd() * nav.spots.length)]; let d = Infinity, seen = 0, stale = 0;
    for (const f of foes) { d = Math.min(d, Math.hypot(f.x - at.x, f.y - at.y, f.z - at.z)); if (SEEN_AT.some((h) => nav.world.clear(f.x, f.y + f.eye, f.z, at.x, at.y + h, at.z))) seen++; }
    for (const l of last) if (Math.hypot(l.x - at.x, l.y - at.y, l.z - at.z) < 9) stale++;
    if (!seen && d >= near && !stale) return { x: at.x, y: at.y, z: at.z, yaw: nav.face(at) };
    const score = Math.min(d, near) - seen * 100 - stale * 6; if (score > most) { most = score; best = at; }
  }
  return { x: best.x, y: best.y, z: best.z, yaw: nav.face(best) };
}
