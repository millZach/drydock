// Loads what art/export.py writes: u32 'DOCK', u32 header length, JSON, then 16-byte vertices and u16 indices per mesh.
// Decal meshes carry 4 more bytes per vertex: where they are in the atlas. Skinned ones carry 8: four bones, four weights.
import * as THREE from 'three';
import { fetchModel } from './unpack.js';

export async function loadModel(name) {
  return readModel(await fetchModel(`${name}.bin`));
}

/** With `rest`, `await rest()` comes before every mesh: the biggest takes a few milliseconds. */
export async function readModel(buf, rest) {
  const u32 = new Uint32Array(buf, 0, 2);
  if (u32[0] !== 0x4b434f44) throw new Error('not a model file');
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, u32[1])));
  const start = 8 + u32[1], meshes = [];
  for (const m of head.meshes) {
    await rest?.();
    const at = start + m.at, stride = m.uv ? 20 : m.skin ? 24 : 16, g = new THREE.BufferGeometry();
    const raw = new Uint16Array(buf, at, m.v * stride / 2), pos = new Float32Array(m.v * 3);
    for (let i = 0, j = 0; i < m.v; i++, j += stride / 2) for (let k = 0; k < 3; k++) pos[i * 3 + k] = m.min[k] + raw[j + k] / 65535 * m.size[k];
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const b8 = new THREE.InterleavedBuffer(new Uint8Array(buf, at, m.v * stride), stride);
    const b16 = new THREE.InterleavedBuffer(new Int16Array(buf, at, m.v * stride / 2), stride / 2);
    g.setAttribute('kind', new THREE.InterleavedBufferAttribute(b8, 2, 6));
    g.setAttribute('oct', new THREE.InterleavedBufferAttribute(b16, 2, 4, true));
    g.setAttribute('data', new THREE.InterleavedBufferAttribute(b8, 4, 12));
    if (m.skin) { g.setAttribute('skinIndex', new THREE.InterleavedBufferAttribute(b8, 4, 16)); g.setAttribute('skinWeight', new THREE.InterleavedBufferAttribute(b8, 4, 20, true)); }
    if (m.uv) g.setAttribute('cell', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(raw, stride / 2), 2, 8, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, at + m.v * stride, m.i), 1));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(...m.min), new THREE.Vector3(...(m.reach ?? m.min.map((v, k) => v + m.size[k]))));      // size may be rounded up
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    meshes.push({ name: m.name, decal: !!m.uv, skin: !!m.skin, thin: !!m.thin, geometry: g });
  }
  return { ...head, meshes };
}
