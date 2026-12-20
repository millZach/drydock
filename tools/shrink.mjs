// Makes the model files small for the download: a fifth of the size, with every vertex and triangle kept exactly. The
// build does this to dist/models (vite.config.js); client/unpack.js undoes it. The files in public/ stay as they are.
//   u32 'DOCZ', then gzip of: the file itself, or for a model u32 'DOCM', u32 header length, JSON, packed meshes
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder as E } from 'meshoptimizer/encoder';

const u32 = (...v) => Buffer.from(new Uint32Array(v).buffer), DOCK = 0x4b434f44, DOCZ = 0x5a434f44, DOCM = 0x4d434f44;

function pack(b) {
  const n = b.readUInt32LE(4), { meshes, ...head } = JSON.parse(b.subarray(8, 8 + n)), blobs = [];
  head.meshes = meshes.map(({ at, ...m }) => {
    const stride = m.uv ? 20 : m.skin ? 24 : 16, from = 8 + n + at, vertices = new Uint8Array(b.subarray(from, from + m.v * stride));
    const index = Uint32Array.from(new Uint16Array(new Uint8Array(b.subarray(from + m.v * stride, from + m.v * stride + m.i * 2)).buffer));
    const [to, used] = E.reorderMesh(index, true, true), sorted = new Uint8Array(used * stride);      // neighbours next to each other
    for (let i = 0; i < m.v; i++) if (to[i] !== 0xffffffff) sorted.set(vertices.subarray(i * stride, (i + 1) * stride), to[i] * stride);
    const v = E.encodeVertexBuffer(sorted, used, stride), i = E.encodeIndexBuffer(new Uint8Array(index.buffer), m.i, 4);
    blobs.push(v, i); return { ...m, v: used, packed: [v.length, i.length] };
  });
  const text = Buffer.from(JSON.stringify(head));
  return Buffer.concat([u32(DOCM, text.length), text, ...blobs]);
}

export async function shrink(b) { await E.ready; return Buffer.concat([u32(DOCZ), gzipSync(b.readUInt32LE(0) === DOCK ? pack(b) : b, { level: 9 })]); }

export async function shrinkAll(dir) {
  let was = 0, is = 0;
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.bin'))) { const p = path.join(dir, f), b = readFileSync(p); if (b.readUInt32LE(0) === DOCZ) continue; const s = await shrink(b); writeFileSync(p, s); was += b.length; is += s.length; }
  console.log(`models: ${(was / 1e6).toFixed(1)} MB packed into ${(is / 1e6).toFixed(1)} MB`);
}
