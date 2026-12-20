// Who sees whom through what? Every place people can stand against every third other one, eye to body: is the line free in the rules,
// is it free in the drawing (which shows a surface only from its front), and what leaves and cloth cover, which stop no bullet.
//   node tools/through.mjs [hilltown] [--every 3] [--list 25]
import * as THREE from 'three';
import { MOVE } from '../shared/config.js';
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';
import { drawn } from './drawn.mjs';

const id = process.argv[2]?.startsWith('--') ? 'dock' : process.argv[2] ?? 'dock', arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : Number(process.argv[i + 1]); };
const world = new World(MAPS[id]), { solid, thin } = drawn(id), nodes = world.nav.nodes, EVERY = arg('every', 3), LIST = arg('list', 25), ray = new THREE.Ray(), to = new THREE.Vector3();

/** What is in the way of a line, as near as 2 cm to its end: rules, drawing seen from a, leaves and cloth. */
const aim = (a, b) => { ray.origin.set(...a); ray.direction.copy(to.set(...b)).sub(ray.origin); const d = ray.direction.length(); ray.direction.divideScalar(d); return d - 0.02; };
const rules = (a, b) => { const far = aim(a, b); return world.bvh.raycastFirst(ray, THREE.DoubleSide, 0, far); }, art = (a, b) => { const far = aim(a, b); return solid.bvh.raycastFirst(ray, THREE.FrontSide, 0, far); }, leaf = (a, b) => { const far = aim(a, b); return thin.bvh?.raycastFirst(ray, THREE.DoubleSide, 0, far) ?? null; };
const eyeOf = (n, eye = MOVE.eye) => [n.x, n.y + eye, n.z];
/** Points all over somebody as seen from a: head first, then shoulders, belly, hips and knees. */
function body(a, n, eye = MOVE.eye) {
  const dx = n.x - a[0], dz = n.z - a[2], l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l, at = (side, h) => [n.x + sx * side, n.y + h, n.z + sz * side], k = eye / MOVE.eye;
  return [at(0, eye + 0.05), at(-0.1, eye + 0.05), at(0.1, eye + 0.05), at(0, eye + 0.13), at(0, eye - 0.06), at(-0.2, 1.3 * k), at(0.2, 1.3 * k), at(0, 1.1 * k), at(-0.14, 0.8 * k), at(0.14, 0.8 * k), at(0, 0.4 * k)];
}
const HEAD = 5, whole = (list, f) => list.filter(f).length, spot = (v) => v.map((c) => c.toFixed(1)).join(',');

const found = { unseen: new Map(), glass: new Map(), oneway: new Map() }, hides = new Map(), free = new Map(); let pairs = 0, seen = 0; const count = { unseen: 0, glass: 0, oneway: 0, leaves: 0 };
/** How far a point is from the nearest surface of the other kind: next to nothing at a rounded edge, much where a solid is missing. */
const away = (bvh, p) => bvh.closestPointToPoint(to.set(...p)).distance, NEAR = 0.06;
function note(kind, key, what, line) { count[kind]++; line.off = away(kind === 'glass' ? solid.bvh : world.bvh, line.p); const c = found[kind].get(key) ?? { n: 0, big: 0, what, line, places: new Set() }; c.n++; if (line.off > NEAR) c.big++; c.places.add(line.b.i); if (line.off > c.line.off) c.line = line; found[kind].set(key, c); }
const where = (p, label) => `${label} @ ${p.map((v) => Math.round(v / 1.5) * 1.5).join(',')}`, point = (h) => [h.point.x, h.point.y, h.point.z];

for (const a of nodes) {
  if ((a.x - 0.5 + 2 * (a.z - 0.5) + 900) % EVERY) continue;
  const eye = eyeOf(a);
  for (const b of nodes) {
    const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); if (d < 2) continue; pairs++;
    const head = eyeOf(b, MOVE.eye + 0.05), chest = [b.x, b.y + 1.1, b.z], r = [rules(eye, head), rules(eye, chest)], v = [art(eye, head), art(eye, chest)]; if (!r[0] || !r[1]) { seen++; free.set(b.i, (free.get(b.i) ?? 0) + 1); }
    if (!r[0] !== !v[0] || !r[1] !== !v[1]) {
      const all = body(eye, b), free = all.map((p) => !rules(eye, p)), shown = all.map((p) => !art(eye, p));
      // a whole head or body that a bullet reaches, and nothing at all of them in the picture
      if ((whole(free.slice(0, HEAD), Boolean) === HEAD || whole(free.slice(HEAD), Boolean) >= 5) && !shown.some(Boolean)) { const k = free.indexOf(true), h = art(eye, all[k]), p = point(h); note('unseen', where(p, solid.of(h.faceIndex)), solid.of(h.faceIndex), { a, b, d, p }); }
      // a whole head or body in the picture, and no bullet reaches any of it
      if ((whole(shown.slice(0, HEAD), Boolean) === HEAD || whole(shown.slice(HEAD), Boolean) >= 5) && !free.some(Boolean)) { const k = shown.indexOf(true), h = rules(eye, all[k]), p = point(h), s = world.solids[world.owner[Math.floor(world.index[h.faceIndex * 3] / 3)]].mat; note('glass', where(p, s), s, { a, b, d, p }); }
    }
    if (b.i > a.i || (b.x - 0.5 + 2 * (b.z - 0.5) + 900) % EVERY) { const e = eyeOf(b), x = art(eye, e), y = art(e, eye); if (!x !== !y) { const h = x ?? y, p = point(h); note('oneway', where(p, solid.of(h.faceIndex)), solid.of(h.faceIndex), { a, b, d, p, blind: x ? 'a' : 'b' }); } }
    // leaves and cloth: all of somebody covered, standing or crouched
    if (thin.bvh && d > 4) for (const low of [false, true]) {
      const h = low ? MOVE.crouchEye : MOVE.eye, mid = [b.x, b.y + h * 0.68, b.z], first = leaf(eye, mid); if (!first || rules(eye, mid) || art(eye, mid)) continue;
      const all = body(eye, b, h), open = all.filter((p) => !rules(eye, p) && !art(eye, p)); if (open.length < 6 || open.some((p) => !leaf(eye, p))) continue;
      count.leaves++; const key = `${b.i}${low ? ' crouched' : ''}`, c = hides.get(key) ?? { b, low, from: 0, out: 0, far: 0, what: new Map(), best: null }, out = !leaf(eyeOf(b, h), eyeOf(a, MOVE.eye + 0.05)) || !leaf(eyeOf(b, h), [a.x, a.y + 1.1, a.z]);
      c.from++; if (out) c.out++; if (d > 15) c.far++; const w = thin.of(first.faceIndex); c.what.set(w, (c.what.get(w) ?? 0) + 1); if (!c.best || (out && !c.best.out) || (out === c.best.out && d > c.best.d)) c.best = { a, d, out }; hides.set(key, c);
    }
  }
}
console.log(`${id}: ${nodes.length} places, ${pairs} lines looked along, ${seen} of them free in the rules`);
const say = { unseen: 'A BULLET GETS THROUGH, AND NOTHING OF THE PERSON IS SEEN', glass: 'THE PERSON IS SEEN, AND NO BULLET GETS THROUGH', oneway: 'DRAWN FROM ONE SIDE ONLY: one of two sees the other' };
for (const [k, title] of Object.entries(say)) {
  console.log(`\n${title}: ${count[k]} lines (${(count[k] / seen * 1000).toFixed(2)} in 1000), ${found[k].size} spots`);
  const by = new Map(); for (const c of found[k].values()) { const t = by.get(c.what) ?? [0, 0]; t[0] += c.big; t[1] += c.n; by.set(c.what, t); }
  console.log(`  more than 6 cm from the nearest ${k === 'glass' ? 'drawn surface' : 'solid'}: ${[...found[k].values()].reduce((n, c) => n + c.big, 0)}; by what it is: ${[...by].sort((x, y) => y[1][0] - x[1][0]).slice(0, 16).map(([w, [big, n]]) => `${w} ${big} of ${n}`).join('; ')}`);
  for (const c of [...found[k].values()].sort((x, y) => y.big - x.big || y.n - x.n).slice(0, LIST)) console.log(`${String(c.n).padStart(6)} lines, ${(c.line.off * 100).toFixed(0).padStart(3)} cm, ${String(c.places.size).padStart(4)} places  ${c.what} at ${spot(c.line.p)}   e.g. from ${spot([c.line.a.x, c.line.a.y, c.line.a.z])} to ${spot([c.line.b.x, c.line.b.y, c.line.b.z])}, ${c.line.d.toFixed(0)} m${c.line.blind ? `, the ${c.line.blind === 'a' ? 'first' : 'second'} sees nothing` : ''}`);
}
const all = [...hides.values()], share = (c) => c.from / Math.max(c.from, free.get(c.b.i) ?? 0); console.log(`\nALL OF SOMEBODY COVERED BY LEAVES OR CLOTH, which stop no bullet: ${count.leaves} lines, ${all.length} places`);
for (const c of all.filter((c) => c.out > 1).sort((x, y) => share(y) - share(x)).slice(0, LIST)) console.log(`${spot([c.b.x, c.b.y, c.b.z])}${c.low ? ' crouched' : ''}: hidden from ${c.from} of the ${free.get(c.b.i) ?? 0} places with a free line (${c.far} of them over 15 m away), sees out to ${c.out} of them; ${[...c.what].sort((x, y) => y[1] - x[1])[0][0]}; e.g. from ${spot([c.best.a.x, c.best.a.y, c.best.a.z])}, ${c.best.d.toFixed(0)} m${c.best.out ? '' : ' (neither sees the other)'}`);
