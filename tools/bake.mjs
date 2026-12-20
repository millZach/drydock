// Bakes sky light and bounced light into a 3D grid: public/models/<map>.light.bin.
//   node tools/bake.mjs [map] [--rays 96] [--step 0.5] [--threads 10]
// The map's client/maps/<map>.json says which models stand in it and, as baked: { min, span }, where the grid goes. Two choices of taste, 0 to 1,
// for white walls under a coloured sun: baked.even, how far red, green and blue must agree about where the light comes from, and
// baked.grey, how much of its own colour a thing keeps from the light it passes on (else a roof of tiles turns the wall next to it pink).
// baked.lamps: how strongly things that glow (`glow` of a material) light what is around them, paler than they look. Zero for none. baked.rooms: [times,
// [from, to], ...]: lamps inside these boxes light that much more, so a room behind one small door is not a black hole. baked.sky: [how much brighter the sky's light
// is than the picture of it, how much of its colour the light loses]. baked.near: a point with walls on most sides nearer than this, a window's recess, counts
// as inside them, or its dark spreads over the wall around. baked.step: metres between points. baked.round: [of brightness, of direction], coarser numbers for a
// smaller download.
// Rays leave every grid point once; what they hit is kept, then light is passed round four times.
import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const MAP = process.argv[2]?.startsWith('--') === false ? process.argv[2] : 'dock', json = (f) => JSON.parse(readFileSync(f, 'utf8'));
const TABLE = json(`client/maps/${MAP}.json`), SETS = json(`client/maps/${MAP}.surfaces.json`).sets;
const L = TABLE.light, SUN = new THREE.Vector3(...L.sun).normalize(), POWER = L.color.map((c) => c * L.power);
const { min: MIN, span: SPAN, even: EVEN = 0, grey: GREY = 0, lamps: LAMPS = 0, rooms: [INSIDE, ...ROOMS] = [1], near: NEAR = 0, sky: [SKY, PALE] = [1, 0], round: [FINE, TURN] = [1, 1] } = TABLE.baked, THIN = Object.values(TABLE.materials).map((m) => m.thin > 0);      // thin: leaves and cloth, drawn from both sides

const shared = (A, n) => new A(new SharedArrayBuffer(n * A.BYTES_PER_ELEMENT));

function load(names) {
  const pos = [], mat = [];
  for (const name of names) {
    const f = readFileSync(`public/models/${name}.bin`), buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength), n = new Uint32Array(buf, 4, 1)[0];
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
    for (const m of head.meshes) {
      if (m.uv || m.min[0] > 70 || m.min[0] + m.size[0] < -70 || m.min[2] > 60 || m.min[2] + m.size[2] < -60) continue;
      const at = 8 + n + m.at, u16 = new Uint16Array(buf, at, m.v * 8), u8 = new Uint8Array(buf, at, m.v * 16), idx = new Uint16Array(buf, at + m.v * 16, m.i);
      for (const i of idx) for (let k = 0; k < 3; k++) pos.push(m.min[k] + u16[i * 8 + k] / 65535 * m.size[k]);
      for (let i = 0; i < idx.length; i += 3) mat.push(u8[idx[i] * 16 + 6]);
    }
  }
  return [pos, mat];
}

/** Average colour of each material, the way client/surface.js mixes it. */
function albedos() {
  const c = new THREE.Color();
  return Object.values(TABLE.materials).map((m) => {
    c.set(m.tint); const b = SETS[m.base].mean, u = SETS[m.under].mean, t = [c.r, c.g, c.b], gone = Math.min(0.35, m.rust * 0.5);
    const own = t.map((v, i) => Math.min(0.8, ((v * (1 - m.keep) + b[i] * m.keep) * (1 - gone) + u[i] * gone) * (m.metal > 0.5 ? 0.7 : 1)));
    if (!GREY) return own;
    const even = 0.3 * own[0] + 0.5 * own[1] + 0.2 * own[2]; return own.map((v) => v + (even - v) * GREY);
  });
}

/** Everything that glows, as points: where, which way if it faces one, how bright in red, green and blue. */
function glowing([pos, mat]) {
  const all = Object.values(TABLE.materials), c = new THREE.Color(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), out = [];
  for (let i = 0; i < mat.length; i++) {
    const m = all[mat[i]]; if (!(m.glow > 0)) continue;
    const o = i * 9, at = [0, 1, 2].map((k) => (pos[o + k] + pos[o + 3 + k] + pos[o + 6 + k]) / 3);
    a.set(pos[o + 3] - pos[o], pos[o + 4] - pos[o + 1], pos[o + 5] - pos[o + 2]); b.set(pos[o + 6] - pos[o], pos[o + 7] - pos[o + 1], pos[o + 8] - pos[o + 2]); n.crossVectors(a, b).multiplyScalar(0.5);
    let l = out.find((q) => q.mat === mat[i] && Math.hypot(...at.map((v, k) => v - q.at[k] / q.area)) < 0.7);
    if (!l) out.push(l = { mat: mat[i], at: [0, 0, 0], n: [0, 0, 0], area: 1e-9 });
    const s = n.length(); l.area += s; at.forEach((v, k) => { l.at[k] += v * s; }); l.n[0] += n.x; l.n[1] += n.y; l.n[2] += n.z;
  }
  return out.map((l) => {
    const m = all[l.mat], flat = Math.min(1, Math.hypot(...l.n) / l.area), size = Math.min(flat > 0.5 ? 0.06 : 0.2, l.area / 4) * m.glow * LAMPS; c.set(m.tint); const even = 0.3 * c.r + 0.5 * c.g + 0.2 * c.b;
    const p = l.at.map((v) => v / l.area), more = ROOMS.some(([lo, hi]) => p.every((v, k) => (k ? v : Math.abs(v)) > lo[k] && (k ? v : Math.abs(v)) < hi[k])) ? INSIDE : 1;
    return { at: p.map((v, k) => v + l.n[k] / l.area * 0.25), way: flat > 0.5 ? l.n.map((v) => v / l.area) : null, power: [c.r, c.g, c.b].map((v) => (v + (even - v) * (1 + GREY) / 2) * size * more) };
  });
}

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : Number(process.argv[i + 1]); };

if (isMainThread) {
  const rays = arg('rays', 96), step = arg('step', TABLE.baked.step ?? 0.5), threads = arg('threads', Math.max(2, Math.min(10, os.cpus().length >> 1))), t0 = Date.now();
  const res = SPAN.map((s) => Math.round(s / step) + 1), count = res[0] * res[1] * res[2];
  const [pos, mat] = load(TABLE.models);
  const position = shared(Float32Array, pos.length); position.set(pos);
  const kind = shared(Uint8Array, mat.length); kind.set(mat);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  const index = shared(Uint32Array, mat.length * 3); for (let i = 0; i < index.length; i++) index[i] = i;
  g.setIndex(new THREE.BufferAttribute(index, 1));
  const bvh = new MeshBVH(g, { useSharedArrayBuffer: true, maxLeafSize: 8 });
  console.log(`${mat.length} triangles, ${res.join(' x ')} points, ${rays} rays each, ${threads} threads; tree after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const lamps = LAMPS ? glowing([pos, mat]) : []; if (LAMPS) console.log(`${lamps.length} lamps and lit windows`);
  const data = {
    rays, lamps, shine: shared(Float32Array, lamps.length ? count * 16 : 0), step, res, position, index, kind, tree: MeshBVH.serialize(bvh, { cloneBuffers: false }),
    tri: shared(Int32Array, count * rays), dist: shared(Float32Array, count * rays), bad: shared(Uint8Array, count),
    grid: [shared(Float32Array, count * 16), shared(Float32Array, count * 16)],
  };
  const pool = Array.from({ length: threads }, () => new Worker(new URL(import.meta.url), { workerData: data, argv: process.argv.slice(2) }));
  const run = (job) => new Promise((done, fail) => {
    let next = 0, open = 0; const rows = res[1] * res[2];
    const feed = (w) => { if (next < rows) { open++; w.postMessage({ ...job, row: next++ }); } else if (!open) { for (const p of pool) p.removeAllListeners('message'); done(); } };
    for (const w of pool) { w.on('message', () => { open--; feed(w); }); w.once('error', fail); feed(w); }
  });
  await run({ job: 'trace' }); console.log(`rays done after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  for (let i = 0; i < 4; i++) { await run({ job: 'light', from: i % 2 ? 1 : 0, to: i % 2 ? 0 : 1, first: i === 0 }); spread(data.grid[i % 2 ? 0 : 1], data.bad, res); }
  for (const w of pool) await w.terminate();
  if (EVEN) agree(data.grid[0]);
  write(data.grid[0], res, step);
  console.log(`${data.bad.reduce((a, b) => a + b, 0)} points were inside something; finished in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else {
  const { rays, step, res, position, index, kind, tree, tri, dist, bad, grid, lamps, shine } = workerData;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setIndex(new THREE.BufferAttribute(index, 1));
  const bvh = MeshBVH.deserialize(tree, g, { setIndex: false }), alb = albedos(), sky = json(`art/build/${MAP}.sky.json`);
  const ray = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  // directions spread evenly over the sphere; each point turns the set by its own amount
  const dirs = Array.from({ length: rays }, (_, i) => { const y = 1 - (2 * i + 1) / rays, r = Math.sqrt(1 - y * y), t = i * 2.399963; return [Math.cos(t) * r, y, Math.sin(t) * r]; });
  const dir = (i, p, out) => { const t = (p * 0.7548776662466927 % 1) * 6.283185, d = dirs[i], cs = Math.cos(t), sn = Math.sin(t); return out.set(d[0] * cs - d[2] * sn, d[1], d[0] * sn + d[2] * cs); };
  const skyAt = (d, out) => {
    if (d.y <= 0.004) { for (let k = 0; k < 3; k++) out[k] = sky.horizon[k] * L.sky * 0.45; return; }
    let u = Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5 + sky.turn; u -= Math.floor(u);
    const x = Math.min(127, Math.floor(u * 128)), y = Math.min(31, Math.floor((0.5 - Math.asin(Math.min(1, d.y)) / Math.PI) * 64));
    const o = (y * 128 + x) * 3, s = sky.small, even = 0.3 * s[o] + 0.5 * s[o + 1] + 0.2 * s[o + 2];
    for (let k = 0; k < 3; k++) out[k] = (s[o + k] + (even - s[o + k]) * PALE) * L.sky * SKY;
  };
  const normal = (t) => {
    a.fromArray(position, index[t * 3] * 3); b.fromArray(position, index[t * 3 + 1] * 3); c.fromArray(position, index[t * 3 + 2] * 3);
    return n.subVectors(b, a).cross(c.sub(a)).normalize();
  };
  const cell = new Float32Array(16);
  const sample = (G, x, y, z) => {
    const f = [x, y, z].map((v, i) => Math.max(0, Math.min(res[i] - 1.001, (v - MIN[i]) / step))), i0 = f.map(Math.floor), t = f.map((v, i) => v - i0[i]);
    cell.fill(0);
    for (let q = 0; q < 8; q++) {
      const ox = q & 1, oy = (q >> 1) & 1, oz = q >> 2, w = (ox ? t[0] : 1 - t[0]) * (oy ? t[1] : 1 - t[1]) * (oz ? t[2] : 1 - t[2]);
      if (w > 0) { const o = ((i0[0] + ox) + res[0] * ((i0[1] + oy) + res[1] * (i0[2] + oz))) * 16; for (let k = 0; k < 12; k++) cell[k] += G[o + k] * w; }
    }
    return cell;
  };
  const irradiance = (s, k, nx, ny, nz) => {
    const o = k * 4, l0 = Math.max(1e-5, s[o + 3]), len = Math.hypot(s[o], s[o + 1], s[o + 2]), q = 0.5 + 0.5 * (len > 1e-6 ? (s[o] * nx + s[o + 1] * ny + s[o + 2] * nz) / len : 0);
    const r = Math.min(0.92, len / l0), e = 1 + 2 * r, m = (1 - r) / (1 + r);
    return Math.PI * l0 * (m + (1 - m) * (e + 1) * Math.max(0, q) ** e);
  };
  const at = (row) => { const iy = row % res[1], iz = Math.floor(row / res[1]); return [iy, iz, res[0] * (iy + res[1] * iz)]; };
  parentPort.on('message', ({ job, row, from, to, first }) => {
    const [iy, iz, base] = at(row), y = MIN[1] + iy * step, z = MIN[2] + iz * step, col = [0, 0, 0];
    for (let ix = 0; ix < res[0]; ix++) {
      const p = base + ix, x = MIN[0] + ix * step;
      if (job === 'trace') {
        let back = 0, close = 0;
        for (let i = 0; i < rays; i++) {
          ray.origin.set(x, y, z); dir(i, p, ray.direction);
          const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0.002, 400), o = p * rays + i;
          if (!h) { tri[o] = -1; continue; }
          normal(h.faceIndex); if (h.distance < NEAR) close++;
          if (n.dot(ray.direction) > 0) { if (THIN[kind[h.faceIndex]]) n.negate(); else { back++; tri[o] = -2; dist[o] = h.distance; continue; } }
          // the sign of the distance remembers whether the sun shines there
          let lit = n.dot(SUN) > 0;
          if (lit) { ray.origin.addScaledVector(ray.direction, h.distance - 0.004).addScaledVector(n, 0.01); ray.direction.copy(SUN); lit = !bvh.raycastFirst(ray, THREE.DoubleSide, 0.002, 400); }
          tri[o] = h.faceIndex; dist[o] = lit ? h.distance : -h.distance;
        }
        bad[p] = back > rays * 0.2 || close > rays * 0.55 ? 1 : 0;
        for (const l of bad[p] ? [] : lamps) {
          const d = ray.direction.set(l.at[0] - x, l.at[1] - y, l.at[2] - z), r = d.length(); if (r > 12) continue;
          d.divideScalar(Math.max(r, 1e-6)); const face = l.way ? Math.max(0, -(d.x * l.way[0] + d.y * l.way[1] + d.z * l.way[2])) : 1; if (face <= 0) continue;
          ray.origin.set(x, y, z); const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0.002, r - 0.22); if (r > 0.22 && h) continue;          // its own glass and bars do not count
          for (let k = 0; k < 3; k++) { const v = l.power[k] * face / (Math.max(r, 0.5) ** 2 * 4 * Math.PI), q = p * 16 + k * 4; shine[q] += v * d.x; shine[q + 1] += v * d.y; shine[q + 2] += v * d.z; shine[q + 3] += v; }
        }
      } else {
        const G = grid[from], out = grid[to], o = p * 16;
        for (let k = 0; k < 16; k++) out[o + k] = 0;
        if (bad[p]) continue;
        for (let i = 0; i < rays; i++) {
          const t = tri[p * rays + i], d = dir(i, p, ray.direction), open = t === -1;
          if (open) skyAt(d, col);
          else if (t === -2) col.fill(0);
          else {
            const s = dist[p * rays + i], m = alb[kind[t]], r = Math.abs(s); normal(t); if (THIN[kind[t]] && n.dot(d) > 0) n.negate();
            const e = first ? null : sample(G, x + d.x * r + n.x * step * 0.62, y + d.y * r + n.y * step * 0.62, z + d.z * r + n.z * step * 0.62), cs = s > 0 ? Math.max(0, n.dot(SUN)) : 0;
            for (let k = 0; k < 3; k++) col[k] = m[k] / Math.PI * (POWER[k] * cs + (e ? irradiance(e, k, n.x, n.y, n.z) : 0));
          }
          for (let k = 0; k < 4; k++) { const v = k < 3 ? col[k] : open && d.y > 0 ? 1 : 0, q = o + k * 4; out[q] += v * d.x; out[q + 1] += v * d.y; out[q + 2] += v * d.z; out[q + 3] += v; }
        }
        for (let k = 0; k < 16; k++) out[o + k] = out[o + k] / rays + (lamps.length ? shine[o + k] : 0);
      }
    }
    parentPort.postMessage(0);
  });
}

/** Points inside solids take the average of good neighbours, so light does not go dark beside a wall. */
function spread(G, bad, res) {
  const state = Uint8Array.from(bad);
  for (let ring = 0; ring < 6; ring++) {
    const was = Uint8Array.from(state);
    for (let z = 0; z < res[2]; z++) for (let y = 0; y < res[1]; y++) for (let x = 0; x < res[0]; x++) {
      const p = x + res[0] * (y + res[1] * z);
      if (!was[p]) continue;
      const sum = new Float64Array(16); let n = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, Z = z + dz;
        if (X < 0 || Y < 0 || Z < 0 || X >= res[0] || Y >= res[1] || Z >= res[2]) continue;
        const q = X + res[0] * (Y + res[1] * Z);
        if (!was[q]) { const w = 1 / (dx * dx + dy * dy + dz * dz); n += w; for (let k = 0; k < 16; k++) sum[k] += G[q * 16 + k] * w; }
      }
      if (n) { for (let k = 0; k < 16; k++) G[p * 16 + k] = sum[k] / n; state[p] = 0; }
    }
  }
}

/** Turns each colour's light toward the way the light as a whole comes from. */
function agree(G) {
  const w = [0.3, 0.5, 0.2];
  for (let o = 0; o < G.length; o += 16) {
    const all = w.reduce((s, v, c) => s + v * G[o + c * 4 + 3], 0); if (all < 1e-6) continue;
    for (let k = 0; k < 3; k++) {
      const way = w.reduce((s, v, c) => s + v * G[o + c * 4 + k], 0) / all;
      for (let c = 0; c < 3; c++) G[o + c * 4 + k] += (way * G[o + c * 4 + 3] - G[o + c * 4 + k]) * EVEN;
    }
  }
}

function write(G, res, step) {
  const count = res[0] * res[1] * res[2], mean = new Uint16Array(count * 4), dir = new Int8Array(count * 12);
  let max = 0; for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) max = Math.max(max, G[i * 16 + c * 4 + 3]);
  for (let c = 0; c < 4; c++) for (let i = 0; i < count; i++) {
    const o = i * 16 + c * 4, m = G[o + 3];
    mean[c * count + i] = Math.min(65535, Math.round(Math.sqrt(m / (c < 3 ? max : 1)) * 65535 / FINE) * FINE);            // rounded up, the brightest would begin again at nothing
    for (let k = 0; k < 3; k++) dir[(c * count + i) * 3 + k] = m > 1e-6 ? Math.round(Math.max(-1, Math.min(1, G[o + k] / m)) * 127 / TURN) * TURN : 0;
  }
  let head = JSON.stringify({ min: MIN, res, step, max }); while ((head.length + 4) % 4) head += ' ';
  const out = Buffer.concat([Buffer.from(new Uint32Array([head.length]).buffer), Buffer.from(head), Buffer.from(mean.buffer), Buffer.from(dir.buffer)]);
  writeFileSync(`public/models/${MAP}.light.bin`, out);
  console.log(`${MAP}.light.bin ${(out.length / 1e6).toFixed(1)} MB, brightest ${max.toFixed(2)}`);
}
