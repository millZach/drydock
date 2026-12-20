import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shrink } from '../tools/shrink.mjs';

globalThis.location ??= new URL('http://localhost/'); import.meta.env ??= {};
const { unpack } = await import('../client/unpack.js');
const load = (f) => readFileSync(new URL(`../public/models/${f}`, import.meta.url)), plain = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);

/** One number per mesh that does not depend on the order of vertices or triangles, only on what is in them. */
function sums(buf) {
  const n = new Uint32Array(buf, 4, 1)[0], { meshes, ...rest } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), out = [JSON.stringify(rest)];
  for (const m of meshes) {
    const stride = m.uv ? 20 : m.skin ? 24 : 16, words = new Uint32Array(buf, 8 + n + m.at, m.v * stride / 4), index = new Uint16Array(buf, 8 + n + m.at + m.v * stride, m.i), hash = new Uint32Array(m.v); let sum = 0;
    for (let i = 0, w = 0; i < m.v; i++) { let h = 2166136261; for (let k = 0; k < stride / 4; k++) h = Math.imul(h ^ words[w++], 16777619) ^ (h >>> 13); hash[i] = h; }
    for (let t = 0; t < m.i; t += 3) { const [a, b, c] = [hash[index[t]], hash[index[t + 1]], hash[index[t + 2]]]; sum = (sum + (Math.imul(a, b ^ 0x9e3779b9) ^ Math.imul(b, c ^ 0x9e3779b9) ^ Math.imul(c, a ^ 0x9e3779b9)) % 1e9) % 1e15; }
    out.push([m.name, m.i, ...m.min, ...m.size, sum]);
  }
  return out;
}

for (const f of ['container.bin', 'rifle_b.bin', 'soldier.bin']) test(`${f} packed and unpacked is the same model`, async () => {
  const b = load(f), small = await shrink(b);
  assert.ok(small.length < b.length * 0.36, `${small.length} of ${b.length}`);
  assert.deepEqual(sums(await unpack(plain(small))), sums(plain(b)));
});

test('the light comes back byte for byte, and a file that was never packed is left alone', async () => {
  const b = load('dock.light.bin'); assert.ok(Buffer.from(await unpack(plain(await shrink(b)))).equals(b)); assert.ok(Buffer.from(await unpack(plain(b))).equals(b));
});
