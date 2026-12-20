// How far can a player's body sink into something drawn?   node tools/sink.mjs [dock]
// Walks the game's own player from every place in eight directions until something stops it, then looks from the middle of the body, at
// three heights all round, for drawn surfaces closer than the body is wide. Leaves and cloth (`thin`) are left out.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';
import { Nav } from '../shared/nav.js';
import { newPlayer, stepPlayer } from '../shared/player.js';
import { MOVE } from '../shared/config.js';

const id = process.argv[2] ?? 'dock', map = MAPS[id], { models, scenery = [], materials = {} } = JSON.parse(readFileSync(`client/maps/${id}.json`, 'utf8')), thin = Object.values(materials).map((m) => m.thin > 0);
const pos = [], owner = [], names = [];
for (const name of models.filter((m) => !scenery.includes(m))) {
  const f = readFileSync(`public/models/${name}.bin`), buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength), n = new Uint32Array(buf, 4, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  for (const m of head.meshes) {
    if (m.uv) continue;
    const at = 8 + n + m.at, u16 = new Uint16Array(buf, at, m.v * 8), u8 = new Uint8Array(buf, at, m.v * 16), idx = new Uint16Array(buf, at + m.v * 16, m.i).filter((_, i, all) => !thin[u8[all[i - i % 3] * 16 + 6]]); names.push(`${name}/${m.name}`);
    for (const i of idx) for (let k = 0; k < 3; k++) pos.push(m.min[k] + u16[i * 8 + k] / 65535 * m.size[k]);
    for (let i = 0; i < idx.length; i += 3) owner.push(names.length - 1);
  }
}
const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const art = new MeshBVH(g, { indirect: true });
const world = new World(map), nav = new Nav(world), R = MOVE.radius, ray = new THREE.Ray(), cells = new Map(), flipped = new Map(); let stops = 0, deep = 0;
for (const n of nav.nodes) for (let k = 0; k < 8; k++) {
  const p = newPlayer({ x: n.x, y: n.y, z: n.z }), yaw = k * Math.PI / 4; for (let i = 0; i < 30; i++) stepPlayer(p, { s: i, b: 0, mx: 0, mz: 1, yaw, pitch: 0 }, world);
  if (Math.hypot(p.vx, p.vz) > 3 || !p.ground) continue; stops++;
  let worst = null;
  for (const h of [0.5, 1, 1.5]) for (let a = 0; a < 16; a++) {
    ray.origin.set(p.x, p.y + h, p.z); ray.direction.set(Math.cos(a * Math.PI / 8), 0, Math.sin(a * Math.PI / 8)); const t = art.raycastFirst(ray, THREE.DoubleSide); if (!t || t.distance > 1.5) continue;
    const back = t.face.normal.dot(ray.direction) > 0, sunk = R - t.distance; if (back && t.distance < 1.2) flipped.set(names[owner[t.faceIndex]], (flipped.get(names[owner[t.faceIndex]]) ?? 0) + 1); if (sunk > 0.15 && (!worst || sunk > worst.sunk)) worst = { sunk, what: names[owner[t.faceIndex]], at: [p.x, p.y, p.z], to: [t.point.x, t.point.y, t.point.z], back };
  }
  if (!worst) continue; deep++;
  const key = `${worst.what} @ ${Math.round(Math.abs(worst.to[0]) / 2) * 2},${Math.round(worst.at[1])},${Math.round(worst.to[2] / 2) * 2}`, c = cells.get(key) ?? { n: 0, w: worst }; c.n++; if (worst.sunk > c.w.sunk) c.w = worst; cells.set(key, c);
}
console.log(`${id}: ${nav.nodes.length} places, ${stops} stops at something; body more than 15 cm into something drawn at ${deep} (${(deep / stops * 100).toFixed(1)}%), ${cells.size} spots`);
for (const [k, c] of [...cells].sort((a, b) => b[1].w.sunk - a[1].w.sunk).slice(0, 45)) console.log(`${(c.w.sunk * 100).toFixed(0).padStart(4)} cm ${String(c.n).padStart(3)}x  ${k.padEnd(38)} body ${c.w.at.map((v) => v.toFixed(2)).join(',')}  surface ${c.w.to.map((v) => v.toFixed(2)).join(',')}${c.w.back ? '  INSIDE' : ''}`);

console.log('\nbacks of surfaces seen from where a player stands (inside out, or the player is inside):'); for (const [k, n] of [...flipped].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(String(n).padStart(6), k);
