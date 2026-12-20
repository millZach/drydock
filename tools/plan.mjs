// Pictures of a map without a browser: drawn straight from its solids, so they show exactly what stops a bullet.
//   node tools/plan.mjs hilltown                                     every level from above, and a cut from the side
//   node tools/plan.mjs hilltown --eye name x,y,z,yaw,pitch[,fov]    what somebody sees from there (y is the floor)
//   node tools/plan.mjs hilltown --heat                              where the bots of tools/duels.mjs were, killed and died
// They land in tools/out/<map>/. On the plans: light is high, red is a wall at eye height, dots are starts, lines the longest sight lines.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';
import { inside, sightLines } from './layout.mjs';

const id = process.argv[2] ?? 'hilltown', world = new World({ ...MAPS[id], ways: null }), { x: X, z: Z } = world.map.grid, out = new URL(`./out/${id}/`, import.meta.url);
mkdirSync(out, { recursive: true });

// ---- a picture
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function png(w, h, rgb) {
  const chunk = (name, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(name, 4, 'latin1'); data.copy(b, 8); let c = ~0; for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); b.writeUInt32BE(~c >>> 0, 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const GLYPH = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111', '.': '000000000000010', '-': '000000111000000', m: '000000111111101', ' ': '000000000000000' };
class Sheet {
  constructor(w, h) { Object.assign(this, { w, h, rgb: new Uint8Array(w * h * 3) }); }
  dot(x, y, c, r = 0) { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const p = Math.round(x) + i, q = Math.round(y) + j; if (i * i + j * j <= r * r + 0.5 && p >= 0 && q >= 0 && p < this.w && q < this.h) this.rgb.set(c, (q * this.w + p) * 3); } }
  line(x0, y0, x1, y1, c, r = 0) { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)); for (let i = 0; i <= n; i++) this.dot(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c, r); }
  text(s, x, y, c, k = 2) { for (const ch of String(s)) { [...GLYPH[ch]].forEach((b, i) => { if (b === '1') for (let j = 0; j < k * k; j++) this.dot(x + i % 3 * k + j % k, y + Math.floor(i / 3) * k + Math.floor(j / k), c); }); x += 4 * k; } }
  save(name) { const file = new URL(`${name}.png`, out); writeFileSync(file, png(this.w, this.h, this.rgb)); console.log(decodeURIComponent(file.pathname).replace(/^\/(\w:)/, '$1')); }
}

const PAINT = { plaster: [226, 219, 206], church: [236, 228, 210], roof: [205, 184, 152], tile: [178, 98, 72], paving: [168, 158, 142], quay: [146, 142, 136], steps: [196, 170, 110], stone: [140, 130, 114], parapet: [232, 226, 214], timber: [120, 92, 64], crate: [140, 106, 66], stall: [92, 134, 140], boat: [70, 120, 150], planter: [110, 140, 84], bell: [150, 120, 50], bound: [60, 90, 140], steel: [111, 120, 124], container: [79, 114, 114], crane: [185, 138, 53], floor: [143, 140, 134], concrete: [165, 161, 152], wall: [179, 174, 163] };
const paint = (m) => PAINT[m] ?? [170, 150, 170];
/** What a ray that goes on through the unseen edge of the map meets. */
function look(ox, oy, oz, dx, dy, dz, far = 300) { for (let gone = 0; ;) { const h = world.raycast(ox + dx * gone, oy + dy * gone, oz + dz * gone, dx, dy, dz, far - gone); if (!h) return null; gone += h.dist; if (h.solid.mat !== 'bound') return { ...h, dist: gone }; gone += 0.002; } }

if (process.argv[3] === '--eye') {
  const W = 960, H = 540, sun = [0.62, 0.34, 0.7], l = Math.hypot(...sun); sun.forEach((v, i) => { sun[i] = v / l; });
  for (let a = 4; a < process.argv.length; a += 2) {
    const [x, y, z, yaw, pitch = 0, fov = 60] = process.argv[a + 1].split(',').map(Number), s = new Sheet(W, H), k = Math.tan(fov * Math.PI / 360), sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const u = (i + 0.5 - W / 2) / (H / 2) * k, v = (H / 2 - j - 0.5) / (H / 2) * k, f = cp - v * sp, up = sp + v * cp; let d = [-sy * f + cy * u, up, -cy * f - sy * u]; const n = Math.hypot(...d); d = d.map((q) => q / n);
      const h = look(x, y + 1.62, z, ...d); if (!h) { s.dot(i, j, d[1] > -0.002 ? [190 - d[1] * 90, 205 - d[1] * 60, 225] : [88, 118, 138]); continue; }
      const p = [x + d[0] * h.dist + h.nx * 0.004, y + 1.62 + d[1] * h.dist + h.ny * 0.004, z + d[2] * h.dist + h.nz * 0.004], lit = h.nx * sun[0] + h.ny * sun[1] + h.nz * sun[2], on = lit > 0 && !look(...p, ...sun, 90);
      const light = 0.5 + 0.12 * h.ny + 0.06 * h.nx + (on ? 0.55 * lit : 0), haze = Math.min(0.5, h.dist / 160); s.dot(i, j, paint(h.solid.mat).map((c, q) => Math.min(255, c * light * (1 - haze) + [190, 205, 225][q] * haze)));
    }
    s.save(process.argv[a]);
  }
} else if (process.argv[3] === '--heat') {
  const K = 14, W = (2 * X + 1) * K, H = (2 * Z + 1) * K, { kills, been } = JSON.parse(readFileSync(new URL('duels.json', out))), tall = Math.max(...world.nav.nodes.map((n) => n.y));
  const heat = (name, spots) => {
    const s = new Sheet(W, H), R = 14, at = new Float64Array(W * H);
    for (const [x, , z] of spots) { const u = Math.round((x + X + 0.5) * K), v = Math.round((z + Z + 0.5) * K); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const q = 1 - (i * i + j * j) / (R * R); if (q > 0 && u + i >= 0 && u + i < W && v + j >= 0 && v + j < H) at[(v + j) * W + u + i] += q * q; } }
    const most = [...at].sort((a, b) => b - a)[Math.floor(W * H * 0.002)];       // a single busy corner must not turn everything else dark
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const h = world.raycast((i + 0.5) / K - X - 0.5, 60, (j + 0.5) / K - Z - 0.5, 0, -1, 0, 99), v = 45 + 90 * Math.max(0, h ? 60 - h.dist : 0) / tall, t = Math.min(1, at[j * W + i] / most) ** 0.6;
      s.dot(i, j, [v + (255 - v) * Math.min(1, t * 1.6), v + (230 * t - v) * Math.min(1, t * 1.3), v * (1 - t)]);
    }
    s.save(name);
  };
  heat('heat-been', Array.from({ length: been.length / 3 }, (_, i) => been.slice(i * 3, i * 3 + 3))); heat('heat-killed-from', kills.map((k) => k.from)); heat('heat-died', kills.map((k) => k.at));
} else {
  const K = 14, M = 30, W = 2 * (X + 0.5) * K + 2 * M, H = 2 * (Z + 0.5) * K + 2 * M, sx = (x) => (x + X + 0.5) * K + M, sz = (z) => (z + Z + 0.5) * K + M;
  const floors = [...new Set(world.map.spawns.flat().map((s) => s.y))].sort((a, b) => a - b), tops = [...floors, 30], lines = sightLines(world);
  const tall = Math.max(...world.nav.nodes.map((n) => n.y));
  const draw = (name, cut, from, to) => {
    const s = new Sheet(W, H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = (i - M + 0.5) / K - X - 0.5, z = (j - M + 0.5) / K - Z - 0.5; if (Math.abs(x) > X + 0.5 || Math.abs(z) > Z + 0.5) continue;
      const h = world.raycast(x, cut, z, 0, -1, 0, 60); if (!h) continue; const y = cut - h.dist, low = name === 'plan-roofs' ? 0 : from;
      const c = paint(h.solid.mat), v = y < low - 0.5 ? 0.3 : 0.6 + 0.4 * Math.max(0, Math.min(1, (y - low) / (name === 'plan-roofs' ? tall : 3))); s.dot(i, j, name !== 'plan-roofs' && inside(world, x, cut, z) ? [150, 66, 52] : c.map((q) => q * v));
    }
    for (let m = -30; m <= 30; m += 10) { s.text(m, sx(m) - 8, 8, [200, 200, 200]); if (Math.abs(m) <= Z) s.text(m, 2, sz(m) - 5, [200, 200, 200]); }
    const said = []; for (const n of world.nav.nodes) if (n.y >= from && n.y < to && !said.some(([x, z, y]) => Math.abs(x - n.x) < 3 && Math.abs(z - n.z) < 2 && Math.abs(y - n.y) < 0.1)) { said.push([n.x, n.z, n.y]); s.text(+n.y.toFixed(1), sx(n.x) - 5, sz(n.z) - 5, [20, 30, 60], 1); }
    if (name === 'plan-roofs') for (const { a, b, d } of lines.slice(0, 14)) { s.line(sx(a.x), sz(a.z), sx(b.x), sz(b.z), [20, 60, 190]); s.text(Math.round(d), sx((a.x * 2 + b.x) / 3), sz((a.z * 2 + b.z) / 3), [20, 60, 190]); }
    world.map.spawns.forEach((l, k) => l.forEach((p) => { if (p.y >= from && p.y < to) s.dot(sx(p.x), sz(p.z), k ? [40, 90, 220] : [220, 60, 40], 6); }));
    s.save(name);
  };
  draw('plan-roofs', 60, -1, 99);
  floors.forEach((y, i) => draw(`plan-${y}m`, y + 1.6, y - 0.1, Math.min(tops[i + 1] - 0.1, y + 2)));
  // from the side: the slope, cut along z in four places
  for (const x of [0.2, 10.5, 20.5, 27.5]) {
    const k = 18, w = 2 * (Z + 0.5) * k + 2 * M, h = 24 * k + 2 * M, s = new Sheet(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const z = Z + 0.5 - (i - M) / k, y = 23 - (j - M) / k; if (Math.abs(z) > Z + 0.5 || y < -1) continue; const hit = look(x, y, z, 1, 0, 0, 40), cut = world.solids.find((q) => q.mat !== 'bound' && inside(world, x, y, z, q)); s.dot(i, j, cut ? paint(cut.mat) : hit ? paint(hit.solid.mat).map((c) => c * (0.5 - Math.min(0.28, hit.dist * 0.012))) : [40, 52, 66]); }
    for (let y = 0; y <= 20; y += 5) s.text(y, 4, (23 - y) * k + M - 5, [200, 200, 200]); for (let z = -20; z <= 20; z += 10) s.text(z, (Z + 0.5 - z) * k + M - 8, h - 18, [200, 200, 200]);
    s.save(`side-x${Math.round(x)}`);
  }
}
