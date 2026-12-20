// Undoes tools/shrink.mjs. A file that was never packed comes back as it is, so source and build load the same way.
import { MeshoptDecoder as D } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { FILES } from './files.js';

const DOCZ = 0x5a434f44, DOCM = 0x4d434f44, DOCK = 0x4b434f44;

export async function fetchModel(file) {
  const res = await fetch(`${FILES}models/${file}`);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return unpack(await res.arrayBuffer());
}

/** With `rest`, `await rest()` comes before every mesh, so a big model does not hold up a running game. */
export async function unpack(buf, rest) {
  if (new Uint32Array(buf, 0, 1)[0] !== DOCZ) return buf;
  const raw = await new Response(new Blob([new Uint8Array(buf, 4)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [kind, n] = new Uint32Array(raw, 0, 2); if (kind !== DOCM) return raw;
  await D.ready;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, n))); let from = 8 + n, size = 0;
  const jobs = head.meshes.map((m) => {
    const stride = m.uv ? 20 : m.skin ? 24 : 16, [v, i] = m.packed, at = size; delete m.packed; m.at = at; size += m.v * stride + m.i * 2 + (m.i % 2) * 2;
    const job = { at, stride, count: m.v, index: m.i, v: new Uint8Array(raw, from, v), i: new Uint8Array(raw, from + v, i) }; from += v + i; return job;
  });
  let text = new TextEncoder().encode(JSON.stringify(head)); const pad = -text.length & 3, start = 8 + text.length + pad, out = new ArrayBuffer(start + size);
  new Uint32Array(out, 0, 2).set([DOCK, text.length + pad]); const bytes = new Uint8Array(out); bytes.fill(32, 8, start); bytes.set(text, 8);
  for (const j of jobs) { await rest?.(); const a = start + j.at, b = a + j.count * j.stride; D.decodeVertexBuffer(new Uint8Array(out, a, b - a), j.count, j.stride, j.v); D.decodeIndexBuffer(new Uint8Array(out, b, j.index * 2), j.index, 2, j.i); }
  return out;
}
