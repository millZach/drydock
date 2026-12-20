// The cloth solver behind art/cloth.py: position based, so it cannot blow up. Threads resist stretching, pairs across a
// thread resist folding, the body is a solid distance field nothing passes through, and cloth keeps off itself.
//   node art/drape.mjs job.bin out.bin
import { readFileSync, writeFileSync } from 'node:fs';
const raw = readFileSync(process.argv[2]), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), hn = new Uint32Array(buf, 0, 1)[0], head = JSON.parse(raw.toString('utf8', 8, 8 + hn));
const T = { f8: Float64Array, f4: Float32Array, i4: Int32Array }, a = Object.fromEntries(Object.entries(head.arrays).map(([k, [t, at, n]]) => [k, new T[t](buf, 8 + hn + at, n)]));
const { steps, inner, gravity, damp, friction, gap, self, selfEvery, dims: [nx, ny, nz], origin: [ox, oy, oz], cell } = head.opt;
const x = Float64Array.from(a.x), n = x.length / 3, old = Float64Array.from(x), v = new Float64Array(x.length), { aim, pin, ci, cj, rest, tight, slack, sdf, cut } = a, m = ci.length;

function field(px, py, pz, g) {                                           // distance to the body and the way out
  const fx = (px - ox) / cell, fy = (py - oy) / cell, fz = (pz - oz) / cell, i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
  if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return 1;
  const u = fx - i, w = fy - j, t = fz - k, o = (i * ny + j) * nz + k, X = ny * nz, Y = nz;
  const c000 = sdf[o], c001 = sdf[o + 1], c010 = sdf[o + Y], c011 = sdf[o + Y + 1], c100 = sdf[o + X], c101 = sdf[o + X + 1], c110 = sdf[o + X + Y], c111 = sdf[o + X + Y + 1];
  const x00 = c000 + (c100 - c000) * u, x01 = c001 + (c101 - c001) * u, x10 = c010 + (c110 - c010) * u, x11 = c011 + (c111 - c011) * u, y0 = x00 + (x10 - x00) * w, y1 = x01 + (x11 - x01) * w;
  g[0] = ((c100 - c000) * (1 - w) + (c110 - c010) * w) * (1 - t) + ((c101 - c001) * (1 - w) + (c111 - c011) * w) * t; g[1] = (x10 - x00) * (1 - t) + (x11 - x01) * t; g[2] = y1 - y0;
  const l = Math.hypot(g[0], g[1], g[2]) || 1; g[0] /= l; g[1] /= l; g[2] /= l; return y0 + (y1 - y0) * t;
}
const g = [0, 0, 0], order = Int32Array.from({ length: m }, (_, i) => i); let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let i = m - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }   // no grain from the order things are solved in
for (let i = 0; i < n; i++) if (pin[i] < 0.5) for (let k = 0; k < 3; k++) { x[i * 3 + k] += (rnd() - 0.5) * head.opt.noise; old[i * 3 + k] = x[i * 3 + k]; }
const size = 1 << 18, first = new Int32Array(size), next = new Int32Array(n), hash = (i, j, k) => ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) & (size - 1);

for (let s = 0; s < steps; s++) {
  const ease = Math.min(1, s / (steps * 0.5)), keep = damp;
  for (let i = 0; i < n * 3; i++) { old[i] = x[i]; x[i] += v[i] * keep; }
  for (let i = 0; i < n; i++) x[i * 3 + 1] -= gravity * (1 - pin[i]);
  for (let it = 0; it < inner; it++) {
    for (let q = 0; q < m; q++) {
      const c = order[q], i = ci[c] * 3, j = cj[c] * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, e = L - rest[c], k = (e > 0 ? tight[c] : slack[c]) * 0.5;
      if (!k) continue;
      const f = k * e / L; x[i] += dx * f; x[i + 1] += dy * f; x[i + 2] += dz * f; x[j] -= dx * f; x[j + 1] -= dy * f; x[j + 2] -= dz * f;
    }
    for (let i = 0; i < n; i++) {
      const o = i * 3, w = pin[i]; if (w > 0) for (let k = 0; k < 3; k++) x[o + k] += (aim[o + k] - x[o + k]) * w;
      const d = field(x[o], x[o + 1], x[o + 2], g);
      if (d < gap) {
        const p = gap - d; x[o] += g[0] * p; x[o + 1] += g[1] * p; x[o + 2] += g[2] * p;
        if (it === inner - 1) { const mx = x[o] - old[o], my = x[o + 1] - old[o + 1], mz = x[o + 2] - old[o + 2], along = mx * g[0] + my * g[1] + mz * g[2]; x[o] -= (mx - g[0] * along) * friction; x[o + 1] -= (my - g[1] * along) * friction; x[o + 2] -= (mz - g[2] * along) * friction; }
      }
    }
  }
  if (self > 0 && s % selfEvery === 0) {
    first.fill(-1); for (let i = 0; i < n; i++) { const h = hash(Math.floor(x[i * 3] / self), Math.floor(x[i * 3 + 1] / self), Math.floor(x[i * 3 + 2] / self)); next[i] = first[h]; first[h] = i; }
    for (let i = 0; i < n; i++) {
      const o = i * 3, a0 = Math.floor(x[o] / self), b0 = Math.floor(x[o + 1] / self), c0 = Math.floor(x[o + 2] / self);
      for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) for (let j = first[hash(a0 + p, b0 + q, c0 + r)]; j >= 0; j = next[j]) {
        if (j <= i) continue; const z = j * 3, dx = x[z] - x[o], dy = x[z + 1] - x[o + 1], dz = x[z + 2] - x[o + 2], L2 = dx * dx + dy * dy + dz * dz; if (L2 > self * self || L2 < 1e-14) continue;
        const rx = cut[z] - cut[o], ry = cut[z + 1] - cut[o + 1], rz = cut[z + 2] - cut[o + 2]; if (rx * rx + ry * ry + rz * rz < self * self * 6) continue;
        const L = Math.sqrt(L2), f = (self - L) / L * 0.4; x[o] -= dx * f; x[o + 1] -= dy * f; x[o + 2] -= dz * f; x[z] += dx * f; x[z + 1] += dy * f; x[z + 2] += dz * f;
      }
    }
  }
  let top = 0; for (let i = 0; i < n * 3; i++) { v[i] = x[i] - old[i]; const c = head.opt.limit; if (v[i] > c) v[i] = c; else if (v[i] < -c) v[i] = -c; top = Math.max(top, Math.abs(v[i])); }
  if (s === steps - 1) console.log(`  ${n} points, ${m} threads, still moving ${(top * 1000).toFixed(2)} mm a step`);
}
writeFileSync(process.argv[3], Buffer.from(x.buffer));
