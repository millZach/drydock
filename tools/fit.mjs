// Does the art agree with what stops a bullet? Fires shots a player could fire at both a map's models and its
// collision, and lists where they disagree.   node tools/fit.mjs [dock] [--shots 60000] [--limit 0.25] [--from x0,x1,z0,z1]
// Leaves and cloth (`thin`) stop nothing and are left out. --from: only shots by somebody standing there.
import * as THREE from 'three';
import { MAPS } from '../shared/maps/index.js';
import { solidTriangles } from '../shared/maps/build.js';
import { drawn, lookOf, tree } from './drawn.mjs';

const id = process.argv[2]?.startsWith('--') ? 'dock' : process.argv[2] ?? 'dock', { solids: SOLIDS, grid } = MAPS[id], { models, scenery = [], dressed } = lookOf(id);

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : Number(process.argv[i + 1]); };
const shots = arg('shots', 60000), limit = arg('limit', 0.25), where = process.argv.indexOf('--from'), [x0, x1, z0, z1] = where < 0 ? [-grid.x, grid.x, -grid.z, grid.z] : process.argv[where + 1].split(',').map(Number);
const { bvh: art, of: name } = drawn(id, models.filter((m) => !scenery.includes(m))).solid, tris = [], of = [];
SOLIDS.forEach((s, i) => { if (s.mat !== 'bound') for (const [j, v] of solidTriangles(s).entries()) { tris.push(...v); if (j % 3 === 0) of.push(i); } });
const hit = tree(tris);

let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ray = new THREE.Ray(), down = new THREE.Vector3(0, -1, 0), eyes = [];
const up = new THREE.Vector3(0, 1, 0);
const inside = (x, y, z) => SOLIDS.some((s) => {
  if (s.kind === 'ramp') { const [u, v, a, b] = s.along ? [z, x, 'z', 'x'] : [x, z, 'x', 'z'], t = (u - s[`${a}0`]) / (s[`${a}1`] - s[`${a}0`]); return t > 0 && t < 1 && v > s[`${b}0`] && v < s[`${b}1`] && y > s.y0 && y < s.y0 + (s.y1 - s.y0) * t; }
  if (s.kind !== 'box') return false;
  const c = Math.cos(s.ry), n = Math.sin(s.ry), dx = x - s.x, dz = z - s.z;
  return Math.abs(dx * c - dz * n) < s.w / 2 && Math.abs(dx * n + dz * c) < s.d / 2 && y > s.y && y < s.y + s.h;
});
for (let tries = 0; eyes.length < 500 && tries < 20000; tries++) {        // every floor a player can stand on, with headroom
  const x = (x0 + x1) / 2 + (rnd() * 2 - 1) * (x1 - x0) / 2, z = (z0 + z1) / 2 + (rnd() * 2 - 1) * (z1 - z0) / 2;
  for (let y = grid.top; y > 0.1;) {
    ray.origin.set(x, y, z); ray.direction.copy(down);
    const f = hit.raycastFirst(ray, THREE.DoubleSide); if (!f) break;
    y -= f.distance + 0.01;
    if (f.face.normal.y < 0.5) continue;
    ray.origin.set(x, y + 0.06, z); ray.direction.copy(up);
    const over = hit.raycastFirst(ray, THREE.DoubleSide);
    if (over && (over.distance < 1.8 || over.face.normal.y > 0)) continue;   // too low, or inside something (its top seen from below)
    if (inside(x, y + 0.5, z) || inside(x, y + 1.6, z)) continue;
    eyes.push(new THREE.Vector3(x, y + 0.01 + 1.62, z));
  }
}
const bins = new Map(); let agree = 0, total = 0, ghost = 0, hollow = 0;
for (let i = 0; i < shots; i++) {
  const e = eyes[i % eyes.length], y = rnd() * 0.9 - 0.5, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y);
  ray.origin.copy(e); ray.direction.set(Math.cos(t) * r, y, Math.sin(t) * r);
  const a = art.raycastFirst(ray, THREE.FrontSide), b = hit.raycastFirst(ray, THREE.DoubleSide);
  if (!a && !b) continue;
  if (!b && Math.max(Math.abs(ray.origin.x + ray.direction.x * a.distance) / (grid.x + 0.5), Math.abs(ray.origin.z + ray.direction.z * a.distance) / (grid.z + 0.5)) > 1) continue;   // scenery beyond the walls
  if (dressed && ['x', 'y', 'z'].some((k, i) => { const v = ray.origin[k] + ray.direction[k] * Math.min(a?.distance ?? Infinity, b?.distance ?? Infinity); return v < dressed[0][i] || v > dressed[1][i]; })) continue;      // the rest has no models yet
  total++;
  const da = a?.distance ?? 999, db = b?.distance ?? 999;
  // measure across the surface, not along a grazing shot
  const n = (b ?? a).face.normal, gap = (da - db) * Math.max(0.15, Math.abs(n.dot(ray.direction)));
  if (Math.abs(gap) < limit) { agree++; continue; }
  if (gap > 0) ghost++; else hollow++;
  const key = `${gap > 0 ? 'stopped by nothing visible' : 'passes through'}: ${gap > 0 ? `${SOLIDS[of[b.faceIndex]].mat} at ${[0, 1, 2].map((k) => Math.round(ray.origin.getComponent(k) + ray.direction.getComponent(k) * db)).join(',')}` : name(a.faceIndex)}`;
  const at = [0, 1, 2].map((k) => (ray.origin.getComponent(k) + ray.direction.getComponent(k) * Math.min(da, db)).toFixed(1)).join(','), was = bins.get(key) ?? { n: 0, at: [] };
  was.n++; if (was.at.length < 5 && rnd() < 0.3) was.at.push(`${at} (${gap.toFixed(2)})`); bins.set(key, was);
}
console.log(`${total} shots, ${(agree / total * 100).toFixed(2)}% agree within ${limit * 100} cm; ${ghost} stopped early, ${hollow} passed through something drawn`);
for (const [k, n] of [...bins].sort((a, b) => b[1].n - a[1].n).slice(0, 16)) console.log(String(n.n).padStart(5), k, '  e.g.', n.at.join('  '));
