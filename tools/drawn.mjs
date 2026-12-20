// A map's models as they are drawn, for checks that run without a browser. Painted marks are left out.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export const lookOf = (id) => JSON.parse(readFileSync(`client/maps/${id}.json`, 'utf8'));
export const tree = (pos) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return new MeshBVH(g, { indirect: true }); };

/** { solid, thin }: each { bvh, of(face): 'model/mesh, material' }. thin is leaves and cloth, which stop no bullet. */
export function drawn(id, names = lookOf(id).models) {
  const all = lookOf(id).materials, materials = Object.keys(all), thin = Object.values(all).map((m) => m.thin > 0), out = { solid: { pos: [], own: [] }, thin: { pos: [], own: [] } }, labels = new Map();
  for (const name of names) {
    const f = readFileSync(`public/models/${name}.bin`), buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength), n = new Uint32Array(buf, 4, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
    for (const m of head.meshes) {
      if (m.uv) continue;
      const at = 8 + n + m.at, u16 = new Uint16Array(buf, at, m.v * 8), u8 = new Uint8Array(buf, at, m.v * 16), idx = new Uint16Array(buf, at + m.v * 16, m.i);
      for (let i = 0; i < idx.length; i += 3) {
        const mat = u8[idx[i] * 16 + 6], to = thin[mat] ? out.thin : out.solid, label = `${name}/${m.name}, ${materials[mat]}`;
        for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) to.pos.push(m.min[k] + u16[idx[i + j] * 8 + k] / 65535 * m.size[k]);
        if (!labels.has(label)) labels.set(label, label); to.own.push(labels.get(label));
      }
    }
  }
  for (const k of ['solid', 'thin']) { const { pos, own } = out[k]; out[k] = { bvh: pos.length ? tree(pos) : null, of: (face) => own[face] }; }
  return out;
}
