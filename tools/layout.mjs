// Is a map fair and good to play? Numbers worked out from its solids and from where people can walk, so they can be compared with
// another map's. Fights between bots: tools/duels.mjs. Pictures: tools/plan.mjs.
//   node tools/layout.mjs [hilltown]
import { fileURLToPath } from 'node:url';
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';
import { BTN, MOVE, TICK } from '../shared/config.js';
import { newPlayer, stepPlayer } from '../shared/player.js';

export const eye = (n) => [n.x, n.y + MOVE.eye, n.z], gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), where = (n) => `(${[n.x, n.y, n.z].map((v) => +v.toFixed(1)).join(', ')})`;
export const sees = (w, a, b) => w.clear(...eye(a), b.x, b.y + 1.65, b.z);
/** Every third place, the same ones each time. */
export const some = (w, k = 3) => w.nav.nodes.filter((n) => (n.x - 0.5 + 2 * (n.z - 0.5) + 900) % k === 0);

/** Pairs of places that see each other, the longest first, each with its ends at least 6 m from those of a longer one. */
export function sightLines(w, nodes = some(w)) {
  const all = []; w.seen = 0; w.pairs = []; nodes.forEach((a, i) => { for (let j = 0; j < i; j++) { const b = nodes[j]; if (sees(w, a, b)) { const d = gap(a, b); w.pairs.push(d); if (d > 25) all.push({ a, b, d }); } } });
  all.sort((p, q) => q.d - p.d); const kept = [];
  for (const l of all) { if (kept.length >= 24) break; if (!kept.some((k) => (gap(k.a, l.a) < 6 && gap(k.b, l.b) < 6) || (gap(k.a, l.b) < 6 && gap(k.b, l.a) < 6))) kept.push(l); }
  return kept;
}

/** Runs the way a person would, sprinting. Seconds, or null when it does not get there. */
export function run(w, from, to, most = 60) {
  const way = w.nav.route(w.nav.near(from), w.nav.near(to), (_, e) => (e?.how === 2 ? 4 : 1)), p = newPlayer(from); let k = 1, t = 0;
  for (; t < most * TICK && k < way.length; t++) {
    const n = way[k], e = way[k - 1].to.find((v) => v.n === n.i), d = Math.hypot(n.x - p.x, n.z - p.z); if (d < 0.5 && Math.abs(p.y - n.y) < 1) { k++; continue; }
    const jump = e?.how === 2 && p.ground && (n.y > p.y + 0.3 || d > 1.6) && t % 4 < 2;
    stepPlayer(p, { s: t, b: BTN.SPRINT | (jump ? BTN.JUMP : 0), mx: 0, mz: 1, yaw: Math.atan2(p.x - n.x, p.z - n.z), pitch: 0 }, w);
  }
  return k < way.length ? null : t / TICK;
}

/** Is this point within something solid? `only` looks at one of them. */
export const inside = (w, x, y, z, only) => (only ? [only] : w.solids).some((s) => {
  if (s.kind === 'mesh') {
    x += 1e-4; z += 2e-4;                            // off any edge. How often does a line straight up cross its skin?
    let n = 0; for (let i = 0; i < s.tris.length; i += 3) { const [a, b, c] = [s.tris[i], s.tris[i + 1], s.tris[i + 2]], k = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / k, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / k; if (k && u >= 0 && v >= 0 && u + v <= 1 && u * a[1] + v * b[1] + (1 - u - v) * c[1] > y) n++; }
    return n % 2 === 1;
  }
  if (s.kind === 'ramp') { const t = s.along ? (z - s.z0) / (s.z1 - s.z0) : (x - s.x0) / (s.x1 - s.x0); return t > 0 && t < 1 && (s.along ? x > s.x0 && x < s.x1 : z > s.z0 && z < s.z1) && y > s.y0 && y < s.y0 + (s.y1 - s.y0) * t; }
  const c = Math.cos(s.ry), n = Math.sin(s.ry), dx = x - s.x, dz = z - s.z; return Math.abs(dx * c - dz * n) < s.w / 2 && Math.abs(dx * n + dz * c) < s.d / 2 && y > s.y && y < s.y + s.h;
});

/** Everything somebody can stand on, every half metre. */
export function perches(w) {
  const { x: X, z: Z, top } = w.map.grid, out = [];
  for (let x = -X + 0.25; x < X; x += 0.5) for (let z = -Z + 0.25; z < Z; z += 0.5) for (let y = Math.max(top, 30); y > -2;) {
    const h = w.raycast(x, y, z, 0, -1, 0, 60); if (!h) break; const at = y - h.dist; y = at - 0.02; if (h.ny < 0.56 || h.solid.mat === 'bound') continue;
    if (w.raycast(x, at + 0.05, z, 0, 1, 0, 1.75) || inside(w, x, at + 0.9, z)) continue;
    out.push({ x, y: at, z, mat: h.solid.mat });
  }
  return out;
}

/** Could a good player get up here? Two shots at the ground in one jump lift somebody 6.5 m. */
const reachable = (w, p) => w.nav.nodes.some((n) => p.y - n.y < 6.6 && Math.hypot(n.x - p.x, n.z - p.z) < 9);
const onWay = (w, p, up = 0.75) => { const n = w.nav.near(p); return n && Math.hypot(n.x - p.x, n.z - p.z) < 1.05 && Math.abs(n.y - p.y) < up; };
/** Places to stand that are not on the bots' map, and whether anybody who gets there gets away again by walking and jumping. */
export function oddPlaces(w) {
  const odd = [], traps = [];
  for (const at of perches(w)) {
    if (onWay(w, at, 0.3)) continue;
    const p = newPlayer(at); for (let i = 0; i < 40; i++) stepPlayer(p, { s: i, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0 }, w);
    if (onWay(w, p) || !reachable(w, p)) continue; let out = false;
    for (let k = 0; k < 16 && !out; k++) { const q = { ...p }; for (let i = 0; i < 150 && !out; i++) { stepPlayer(q, { s: i, b: BTN.SPRINT | (i % 50 < 2 ? BTN.JUMP : 0), mx: 0, mz: 1, yaw: k * Math.PI / 8, pitch: 0 }, w); out = !!q.ground && onWay(w, q); } }
    (out ? odd : traps).push({ x: p.x, y: p.y, z: p.z, mat: at.mat });
  }
  const group = (l) => { const g = []; for (const p of l) { const m = g.find((q) => Math.abs(q.y - p.y) < 0.4 && Math.hypot(q.x - p.x, q.z - p.z) < 5); if (m) m.n++; else g.push({ ...p, n: 1 }); } return g.sort((a, b) => b.y - a.y); };
  return { odd: group(odd), traps: group(traps) };
}

/** Foot and top of every stair. */
export const stairs = (map) => map.solids.filter((s) => s.kind === 'ramp').map((s) => { const m = s.along ? { x: (s.x0 + s.x1) / 2 } : { z: (s.z0 + s.z1) / 2 }, end = (k, out) => (s.along ? { x: m.x, z: s[`z${k}`] + Math.sign(s.z1 - s.z0) * out, y: s[`y${k}`] } : { z: m.z, x: s[`x${k}`] + Math.sign(s.x1 - s.x0) * out, y: s[`y${k}`] }); return { foot: end(0, -0.6), top: end(1, 0.6) }; });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const id = process.argv[2] ?? 'hilltown', w = new World({ ...MAPS[id], ways: null }), nav = w.nav, nodes = some(w), pc = (v) => `${(100 * v).toFixed(0)}%`;
  console.log(`${id}: ${w.solids.length} solids, ${w.owner.length} triangles, ${nav.nodes.length} places, ${nav.spots.length} to come back at`);

  const lines = sightLines(w), bins = Array(9).fill(0); for (const d of w.pairs) bins[Math.min(8, Math.floor(d / 10))]++;
  console.log(`\nsight lines: ${pc(w.pairs.length / (nodes.length * (nodes.length - 1) / 2))} of all pairs of places see each other; by distance ${bins.map((n, i) => n && `${i * 10}-${i * 10 + 10} m ${pc(n / w.pairs.length)}`).filter(Boolean).join(', ')}`);
  for (const { a, b, d } of lines.slice(0, 12)) console.log(`  ${d.toFixed(1)} m  ${where(a)} to ${where(b)}`);

  const view = (n) => nodes.filter((m) => m !== n && sees(w, n, m)).length / nodes.length, views = nodes.map((n) => ({ n, v: view(n) })).sort((a, b) => b.v - a.v), mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
  console.log(`\nwhat a place sees of the map: on average ${pc(mean(views.map((v) => v.v)))}, the best tenth ${pc(mean(views.slice(0, views.length / 10 | 0).map((v) => v.v)))}`);
  const levels = new Map(); for (const { n, v } of views) { const k = Math.round(n.y / 1.5) * 1.5; levels.set(k, [...(levels.get(k) ?? []), v]); } console.log(`  by height: ${[...levels].sort((a, b) => a[0] - b[0]).filter((l) => l[1].length > 8).map(([y, l]) => `${y} m ${pc(mean(l))}`).join(', ')}`);
  const tops = []; for (const t of views) if (tops.length < 8 && !tops.some((o) => gap(o.n, t.n) < 5)) tops.push(t); console.log(`  most: ${tops.map((t) => `${where(t.n)} ${pc(t.v)}`).join(', ')}`);

  const peak = Math.max(...nav.nodes.map((n) => n.y)), up = nav.nodes.filter((n) => n.y > peak - 0.1), high = up.map((n) => ({ n, v: view(n) })).sort((a, b) => b.v - a.v)[0].n, from = nodes.filter((m) => sees(w, m, high)).length / nodes.length;
  console.log(`  the highest, ${where(high)}: sees ${pc(view(high))}, seen from ${pc(from)}; walking about up there: sees ${pc(nodes.filter((m) => up.some((n) => sees(w, n, m))).length / nodes.length)}`);

  console.log('\nstarts: what each sees, seconds at a run to the middle of the map and to the highest place');
  for (const s of w.map.spawns[0]) {
    const foe = w.map.spawns[1].some((e) => sees(w, s, e)), power = tops.filter((t) => sees(w, t.n, s)).map((t) => where(t.n));
    console.log(`  ${where(s)}: ${pc(view(s))} of the map${foe ? ', ANOTHER START' : ''}; seen from ${power.length ? power.join(' ') : 'none of the places above'}; middle ${run(w, s, { x: 0.5, y: s.y, z: s.z })?.toFixed(1)} s, highest place ${run(w, s, high)?.toFixed(1)} s`);
  }

  const st = stairs(w.map), groups = new Map(); for (const s of st) { if (s.top.y - s.foot.y < 2) continue; const k = `${s.foot.y} to ${s.top.y} m`; groups.set(k, [...(groups.get(k) ?? []), s]); }
  console.log('\nstairs');
  const apart = (a, b) => !sees(w, a.foot, b.foot) && !sees(w, a.top, b.top), most = (l, got = []) => (l.length ? Math.max(most(l.slice(1), got), got.every((g) => apart(g, l[0])) ? most(l.slice(1), [...got, l[0]]) : 0) : got.length);
  for (const [k, l] of groups) console.log(`  ${k}: ${l.length}, of which ${most(l)} out of sight of each other at the foot and at the top`);

  const { odd, traps } = oddPlaces(w);
  console.log(`\nplaces a good player can get onto that bots never go to: ${odd.map((p) => `${p.mat} ${where(p)} x${p.n}`).join(', ') || 'none'}`);
  console.log(`places nobody gets away from: ${traps.map((p) => `${p.mat} ${where(p)} x${p.n}`).join(', ') || 'none'}`);
}
