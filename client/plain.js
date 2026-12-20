// A map nobody has dressed yet, or the part of it that is not finished: its solids as they are, one colour for each `mat`, so what
// you see is exactly what stops a bullet.
import * as THREE from 'three';
import { solidTriangles } from '../shared/maps/build.js';
import { lit } from './light.js';

const PAINT = {
  floor: '#8f8c86', concrete: '#a5a198', wall: '#b3aea3', steel: '#6f787c', container: '#4f7272', crane: '#b98a35', crate: '#8a6d48', timber: '#7d6246',
  plaster: '#d6cfc2', paving: '#a0988a', steps: '#b9b1a2', stone: '#948b7c', roof: '#c9b9a0', tile: '#b0654a', wood: '#7d6246', door: '#4f7f8c', shutter: '#5c8d86', iron: '#4b4d4e',
};
/** Any other name gets a quiet colour of its own, the same one every time. */
const paint = (mat) => PAINT[mat] ?? `hsl(${[...String(mat)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)}, 26%, 58%)`;

/** but: leave out what has its middle in this box. */
export function plainMesh({ solids }, but) {
  const pos = [], color = [], c = new THREE.Color(), size = new THREE.Box3(), mid = new THREE.Vector3();
  for (const s of solids) {
    if (s.mat === 'bound') continue;
    const tris = solidTriangles(s); if (but?.containsPoint(size.setFromArray(tris.flat()).getCenter(mid))) continue;
    c.set(paint(s.mat)); for (const v of tris) { pos.push(...v); color.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals(); g.computeBoundingBox();
  const o = new THREE.Mesh(g, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }))); o.matrixAutoUpdate = false;
  return o;
}
