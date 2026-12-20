// Can a person be seen? Puts a soldier at 15, 30, 50 and, where there is room, 65 m in every kind of light and before every kind of background there is, draws
// the real game, and measures how much the colour just inside the outline differs from the colour just outside it (CIELAB; 2 is
// barely a difference, 10 is plain). Two maps can be compared: run it for both, then with --against.
//   node tools/seen.mjs [hilltown] [--each 5] [--against dock] [--only "x,y,z>x,y,z;..."] [--url http://127.0.0.1:5180]
// Leaves tools/out/seen/<map>.json and a picture of each, without the scope and with it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import * as THREE from 'three';
import { MOVE } from '../shared/config.js';
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';
import { drawn, lookOf } from './drawn.mjs';

const id = process.argv[2]?.startsWith('--') || !process.argv[2] ? 'dock' : process.argv[2], arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const EACH = Number(arg('each', 5)), BANDS = [[15, 1], [30, 1.5], [50, 2], [65, 6]], ZOOMS = [1, 4, 8], dir = `tools/out/seen/${id}${arg('only') ? '-only' : ''}`; mkdirSync(dir, { recursive: true });

// ---- where: pairs of places where most of somebody is in sight, as many of every kind as there are
const world = new World(MAPS[id]), look = lookOf(id), { solid, thin } = drawn(id), nodes = world.nav.nodes, ray = new THREE.Ray(), to = new THREE.Vector3(), sun = new THREE.Vector3(...look.light.sun).normalize();
let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const art = (a, b, beyond = 0) => { ray.origin.set(...a); ray.direction.copy(to.set(...b)).sub(ray.origin); const d = ray.direction.length(); ray.direction.divideScalar(d); const from = beyond ? d + beyond : 0, far = beyond ? 1000 : d - 0.02, s = solid.bvh.raycastFirst(ray, THREE.FrontSide, from, far), t = thin.bvh?.raycastFirst(ray, THREE.DoubleSide, from, far); return t && (!s || t.distance < s.distance) ? thin.of(t.faceIndex) : s ? solid.of(s.faceIndex) : null; };
function kind(a, b) {
  const d = Math.hypot(a.x - b.x, a.z - b.z), sx = -(b.z - a.z) / d * 0.2, sz = (b.x - a.x) / d * 0.2, eye = [a.x, a.y + MOVE.eye, a.z], chest = [b.x, b.y + 1.2, b.z];
  const all = [[b.x, b.y + 1.67, b.z], [b.x + sx, b.y + 1.3, b.z + sz], [b.x - sx, b.y + 1.3, b.z - sz], chest, [b.x, b.y + 0.8, b.z], [b.x, b.y + 0.4, b.z]];
  if (all.filter((p) => !world.clear(...eye, ...p) || art(eye, p)).length > 1) return null;
  const lit = !art(chest, chest.map((v, i) => v + sun.getComponent(i) * 300)), up = world.raycast(...chest, 0, 1, 0, 5), behind = art(eye, chest, 0.5)?.split(', ')[1], level = chest[1] - eye[1];
  const toSun = new THREE.Vector3(chest[0] - eye[0], level, chest[2] - eye[2]).normalize().angleTo(sun) * 57.3, floor = world.raycast(b.x, b.y + 0.3, b.z, 0, -1, 0, 1)?.solid.mat;
  return { light: up && up.ny < 0 ? 'under a roof' : lit ? 'sun' : 'shade', behind: behind ?? (level < 0 && look.sea ? 'sea' : 'sky'), stair: floor === 'steps', blind: toSun < 20 };
}
const put = ({ x, y, z }) => [x, y, z].map((v) => +v.toFixed(2)), list = [];
if (arg('only')) for (const p of arg('only').split(';')) { const [a, b] = p.split('>').map((s) => { const [x, y, z] = s.split(',').map(Number); return { x, y, z }; }); list.push({ a: put(a), b: put(b), d: Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), band: 0, ...(kind(a, b) ?? { light: '?', behind: 'mostly hidden' }) }); }
else for (const [far, off] of BANDS) {
  const got = new Map(), near = new Map();
  for (let i = 0; i < 400000; i++) {
    const a = nodes[Math.floor(rnd() * nodes.length)], b = nodes[Math.floor(rnd() * nodes.length)], d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); if (Math.abs(d - far) > off) continue;
    const k = kind(a, b); if (!k) continue; const key = `${k.light}${k.stair ? ', on a stair' : ''}, ${k.behind}${k.blind ? ', sun behind' : ''}`, n = got.get(key) ?? 0; near.set(key, (near.get(key) ?? 0) + 1); if (n >= EACH * (k.light === 'under a roof' ? 2 : 1)) continue;
    got.set(key, n + 1); list.push({ a: put(a), b: put(b), d, band: far, key, ...k });
  }
  for (const l of list) if (l.band === far) l.share = near.get(l.key);
}
console.log(`${id}: ${list.length} pictures to judge: ${BANDS.map(([f]) => `${list.filter((l) => l.band === f).length} at ${f} m`).join(', ')}`);

// ---- what it looks like
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); page.on('pageerror', (e) => console.log(e.stack)); page.on('console', (m) => { if (m.type() === 'error') console.log(m.text()); });
  await page.goto(`${arg('url', 'http://127.0.0.1:5180')}/?map=${id}`); await page.waitForFunction(() => window.drydock?.view.ready && drydock.screen === 'home', null, { timeout: 90000 }); await page.evaluate(() => { drydock.view.pace.fixed = true; return drydock.view.sharp; });
  await page.evaluate((ZOOMS) => {
    const { game, view } = drydock, gl = view.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight; game.practice(); game.frame = () => {}; view.hidePlayers(); document.getElementById('menu').hidden = true;
    const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const lab = (p, i) => { const r = lin[p[i]], g = lin[p[i + 1]], b = lin[p[i + 2]], x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
    const flat = (v) => { const m = view.worn.clone(); m.onBeforeCompile = (s) => { s.fragmentShader = `void main() { gl_FragColor = vec4(vec3(${v.toFixed(1)}), 1.0); }`; }; m.customProgramCacheKey = () => `flat${v}`; return m; }, black = flat(0), white = flat(3);
    const read = (x, y, w, h) => { const p = new Uint8Array(w * h * 4); gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const picture = (x, y, w, h) => { const p = read(x, y, w, h), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'), d = g.createImageData(w, h); for (let r = 0; r < h; r++) d.data.set(p.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4); g.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', 0.92); };
    window.judge = ({ a, b }) => {
      const dx = b[0] - a[0], dz = b[2] - a[2], eye = [a[0], a[1] + 1.62, a[2]], yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(b[1] + 1.0 - eye[1], Math.hypot(dx, dz)), who = { x: b[0], y: b[1], z: b[2], yaw: yaw + Math.PI + 0.35, pitch: 0, eye: 1.62, ads: 1, ground: true, dead: false }, out = { zoom: {} };
      view.hidePlayers(); view.clear(); const draw = () => { view.drawPlayer(0, who, 0); view.render(0, false); };
      for (const zoom of ZOOMS) {
        const fov = view.constructor.vfov(90, zoom); view.aim(eye, yaw, pitch, 0, fov); if (zoom === 1) for (let i = 0; i < 25; i++) view.drawPlayer(0, who, 1 / 60);
        const tall = 1.8 / (2 * Math.tan(fov / 2) * Math.hypot(dx, b[1] - a[1], dz)) * H, w = Math.min(W, Math.round(tall * 1.5 + 40) & ~1), h = Math.min(H, Math.round(tall * 1.5 + 40) & ~1), x = (W - w) >> 1, y = (H - h) >> 1;
        draw(); const now = read(x, y, w, h), [pw, ph] = zoom === 1 ? [480, 320] : [Math.max(420, w), Math.max(420, h)].map((v, i) => Math.min([W, H][i], v)); out.zoom[zoom] = {}; if (zoom < 8) out.zoom[zoom].picture = picture((W - pw) >> 1, (H - ph) >> 1, pw, ph);
        const parts = []; view.avatars[0].g.traverse((o) => { if (o.material === view.worn) parts.push(o); }); const as = (m) => { for (const o of parts) o.material = m; draw(); return read(x, y, w, h); }, p0 = as(black), p1 = as(white); for (const o of parts) o.material = view.worn;
        // inside, outside, and how far from the outline
        const N = w * h, inn = new Uint8Array(N), dist = new Float32Array(N).fill(1e6); let size = 0, top = 0, low = h; for (let i = 0; i < N; i++) if (p1[i * 4 + 1] - p0[i * 4 + 1] > 110) { inn[i] = 1; size++; const r = Math.floor(i / w); if (r > top) top = r; if (r < low) low = r; }
        if (size < 12) { out.zoom[zoom].size = size; continue; }
        const edge = (i, j) => { if (inn[i] !== inn[j]) { dist[i] = Math.min(dist[i], 0.5); dist[j] = Math.min(dist[j], 0.5); } }; for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = r * w + c; if (c + 1 < w) edge(i, i + 1); if (r + 1 < h) edge(i, i + w); }
        for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = r * w + c; if (c) dist[i] = Math.min(dist[i], dist[i - 1] + 1); if (r) dist[i] = Math.min(dist[i], dist[i - w] + 1, c ? dist[i - w - 1] + 1.4 : 1e6, c + 1 < w ? dist[i - w + 1] + 1.4 : 1e6); }
        for (let r = h - 1; r >= 0; r--) for (let c = w - 1; c >= 0; c--) { const i = r * w + c; if (c + 1 < w) dist[i] = Math.min(dist[i], dist[i + 1] + 1); if (r + 1 < h) dist[i] = Math.min(dist[i], dist[i + w] + 1, c ? dist[i + w - 1] + 1.4 : 1e6, c + 1 < w ? dist[i + w + 1] + 1.4 : 1e6); }
        // twelve slices from the boots to the helmet, left and right apart: the strip inside against the strip outside
        const wide = Math.max(2.6, (top - low) * 0.06), S = 12, mid = []; for (let r = low; r <= top; r++) { let s = 0, n = 0; for (let c = 0; c < w; c++) if (inn[r * w + c]) { s += c; n++; } mid[r] = n ? s / n : w / 2; }
        const sums = Array.from({ length: S * 4 }, () => [0, 0, 0, 0]), whole = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
        for (let r = low; r <= top; r++) for (let c = 0; c < w; c++) { const i = r * w + c, q = dist[i]; if (q > wide * (inn[i] ? 4 : 1.6) || q < 0.9) continue; const l = lab(now, i * 4), T = whole[inn[i]]; T[0] += l[0]; T[1] += l[1]; T[2] += l[2]; T[3]++; T[4] += l[0] * l[0]; if (q > wide * 1.6) continue; const k = sums[(Math.min(S - 1, Math.floor((r - low) / (top - low + 1) * S)) * 2 + (c > mid[r] ? 1 : 0)) * 2 + inn[i]]; k[0] += l[0]; k[1] += l[1]; k[2] += l[2]; k[3]++; }
        const mean = (t) => t.slice(0, 3).map((v) => v / Math.max(1, t[3])), off = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), each = []; for (let k = 0; k < S * 2; k++) if (sums[k * 2][3] > 1 && sums[k * 2 + 1][3] > 1) each.push(off(mean(sums[k * 2]), mean(sums[k * 2 + 1])));
        each.sort((p, q) => p - q); const round = (v) => Math.round(v * 10) / 10, [O, I] = whole;
        Object.assign(out.zoom[zoom], { size, tall: top - low + 1, outline: round(each[each.length >> 1] ?? 0), plain: round(each.filter((v) => v > 8).length / Math.max(1, each.length)), all: round(off(mean(O), mean(I))), him: mean(I).map(round), back: mean(O).map(round), busy: round(Math.sqrt(Math.max(0, O[4] / O[3] - (O[0] / O[3]) ** 2))) });
      }
      return out;
    };
  }, ZOOMS);
  for (const [i, l] of list.entries()) {
    const r = await page.evaluate((l) => judge(l), l); l.n = i; l.zoom = r.zoom;
    for (const z of ZOOMS) if (l.zoom[z].picture) { writeFileSync(`${dir}/${i}-${z}x.jpg`, Buffer.from(l.zoom[z].picture.split(',')[1], 'base64')); delete l.zoom[z].picture; }
  }
} finally { await browser.close(); }
if (!arg('only')) writeFileSync(`tools/out/seen/${id}.json`, JSON.stringify(list));

// ---- what it comes to
const at = (all, share) => all[Math.min(all.length - 1, Math.floor(all.length * share))], of = (l, z) => l.zoom[z].outline ?? 0, line = (l) => `${String(l.n).padStart(4)}  ${ZOOMS.map((z) => of(l, z).toFixed(1).padStart(5)).join(' ')}  ${l.d.toFixed(0).padStart(3)} m  from ${l.a.join(',')} to ${l.b.join(',')}: ${l.key ?? `${l.light}, ${l.behind}`}`;
if (arg('only')) { console.log('        1x    4x    8x'); for (const l of list) console.log(line(l)); process.exit(0); }
const other = arg('against') ? JSON.parse(readFileSync(`tools/out/seen/${arg('against')}.json`, 'utf8')) : null;
for (const [far] of BANDS) for (const z of ZOOMS) { const row = (all) => { const v = all.filter((l) => l.band === far).map((l) => of(l, z)).sort((p, q) => p - q); return v.length ? `worst ${v[0].toFixed(1)}, 5 of 100 below ${at(v, 0.05).toFixed(1)}, half below ${at(v, 0.5).toFixed(1)} (${v.length})` : 'none'; }; console.log(`${far} m, ${z}x: ${row(list)}${other ? `   | ${arg('against')}: ${row(other)}` : ''}`); }
const floor = (far, z) => Math.min(...(other ?? list).filter((l) => l.band === far).map((l) => of(l, z))), bad = list.filter((l) => other ? ZOOMS.some((z) => of(l, z) < floor(l.band, z) * 0.85) : false);
console.log(other ? `\n${bad.length} clearly worse than the worst on ${arg('against')}:\n        1x    4x    8x` : '\nthe hardest twenty:\n        1x    4x    8x'); for (const l of (other ? bad : [...list]).sort((p, q) => of(p, 4) - of(q, 4)).slice(0, other ? 80 : 20)) console.log(line(l));
