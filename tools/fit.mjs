// Does the art agree with what stops a bullet? Fires shots a player could fire at both the modeled map and the
// collision, and lists where they disagree.   node tools/fit.mjs [map] [--shots 60000] [--limit 0.25] [--from x0,x1,z0,z1]
// Leaves and cloth (`thin`) stop nothing and are left out. --from: only shots by somebody standing there.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { MAPS } from '../shared/maps/index.js';
import { solidTriangles } from '../shared/maps/build.js';

const MAP = process.argv[2]?.startsWith('--') === false ? process.argv[2] : 'dock', { solids: SOLIDS, grid: GRID } = MAPS[MAP], LOOK = JSON.parse(readFileSync(`client/maps/${MAP}.json`, 'utf8'));
const THIN = Object.values(LOOK.materials).map((m) => m.thin > 0);

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : Number(process.argv[i + 1]); };
const shots = arg('shots', 60000), limit = arg('limit', 0.25), from = process.argv.includes('--from') ? process.argv[process.argv.indexOf('--from') + 1].split(',').map(Number) : null;

const pos = [], owner = [], names = [];
for (const name of LOOK.models.filter((m) => !LOOK.scenery.includes(m))) {
  const f = readFileSync(`public/models/${name}.bin`), buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength), n = new Uint32Array(buf, 4, 1)[0];
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  for (const m of head.meshes) {
    if (m.uv) continue;
    const at = 8 + n + m.at, u16 = new Uint16Array(buf, at, m.v * 8), u8 = new Uint8Array(buf, at, m.v * 16), idx = new Uint16Array(buf, at + m.v * 16, m.i); names.push(m.name);
    for (let i = 0; i < idx.length; i += 3) {
      if (THIN[u8[idx[i] * 16 + 6]]) continue;
      for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) pos.push(m.min[k] + u16[idx[i + j] * 8 + k] / 65535 * m.size[k]);
      owner.push(names.length - 1);
    }
  }
}
const build = (p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return new MeshBVH(g, { indirect: true }); };
const art = build(pos), tris = [], of = [];
SOLIDS.forEach((s, i) => { if (s.mat !== 'bound') for (const [j, v] of solidTriangles(s).entries()) { tris.push(...v); if (j % 3 === 0) of.push(i); } });
const hit = build(tris);

let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ray = new THREE.Ray(), down = new THREE.Vector3(0, -1, 0), eyes = [];
const up = new THREE.Vector3(0, 1, 0);
const inside = (x, y, z) => SOLIDS.some((s) => {
  if (s.kind === 'ramp') { const t = s.along ? (z - s.z0) / (s.z1 - s.z0) : (x - s.x0) / (s.x1 - s.x0); return t > 0 && t < 1 && (s.along ? x > s.x0 && x < s.x1 : z > s.z0 && z < s.z1) && y > s.y0 && y < s.y0 + (s.y1 - s.y0) * t; }
  if (s.kind !== 'box') return false;
  const c = Math.cos(s.ry), n = Math.sin(s.ry), dx = x - s.x, dz = z - s.z;
  return Math.abs(dx * c - dz * n) < s.w / 2 && Math.abs(dx * n + dz * c) < s.d / 2 && y > s.y && y < s.y + s.h;
});
for (let tries = 0; eyes.length < 500 && tries < 20000; tries++) {        // every floor a player can stand on, with headroom
  const [x0, x1, z0, z1] = from ?? [-GRID.x, GRID.x, -GRID.z, GRID.z], x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
  for (let y = LOOK.people[1][1] + 1; y > 0.1;) {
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
  if (!b && Math.max(Math.abs(ray.origin.x + ray.direction.x * a.distance) / (GRID.x + 0.5), Math.abs(ray.origin.z + ray.direction.z * a.distance) / (GRID.z + 0.5)) > 1) continue;   // scenery beyond the walls
  total++;
  const da = a?.distance ?? 999, db = b?.distance ?? 999;
  // measure across the surface, not along a grazing shot
  const n = (b ?? a).face.normal, gap = (da - db) * Math.max(0.15, Math.abs(n.dot(ray.direction)));
  if (Math.abs(gap) < limit) { agree++; continue; }
  if (gap > 0) ghost++; else hollow++;
  const key = `${gap > 0 ? 'stopped by nothing visible' : 'passes through'}: ${gap > 0 ? `${SOLIDS[of[b.faceIndex]].mat} at ${[0, 1, 2].map((k) => Math.round(ray.origin.getComponent(k) + ray.direction.getComponent(k) * db)).join(',')}` : names[owner[a.faceIndex]]}`;
  const at = [0, 1, 2].map((k) => (ray.origin.getComponent(k) + ray.direction.getComponent(k) * Math.min(da, db)).toFixed(1)).join(','), was = bins.get(key) ?? { n: 0, at: [] };
  was.n++; if (was.at.length < 5 && rnd() < 0.3) was.at.push(`${at} (${gap.toFixed(2)})`); bins.set(key, was);
}
console.log(`${total} shots, ${(agree / total * 100).toFixed(2)}% agree within ${limit * 100} cm; ${ghost} stopped early, ${hollow} passed through something drawn`);
for (const [k, n] of [...bins].sort((a, b) => b[1].n - a[1].n).slice(0, 16)) console.log(String(n.n).padStart(5), k, '  e.g.', n.at.join('  '));
