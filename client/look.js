// Development page: one or more models in the game's own light. look.html?m=container&light=1&map=dock
// tools/look.mjs takes the pictures. Not part of the built game.
import * as THREE from 'three';
import { Daylight, lit, openLight, readLight } from './light.js';
import { Frame } from './frame.js';
import { loadModel } from './model.js';
import { gearMaterial } from './gear.js';
import { MAPS } from '../shared/maps/index.js';
import { Place } from './place.js';
import { loadAtlas, loadNoise, surfaceMaterial } from './surface.js';

const q = new URLSearchParams(location.search), canvas = document.getElementById('c');
const r = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', preserveDrawingBuffer: true });
r.debug.onShaderError = (gl, p, v, f) => {
  const log = [gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(p)].join('\n'), bad = gl.getShaderInfoLog(v)?.includes('ERROR') ? v : f;
  const src = gl.getShaderSource(bad).split('\n'), line = Number(/ERROR: 0:(\d+)/.exec(log)?.[1] ?? 0);
  window.fail = `${log}\n${src.slice(Math.max(0, line - 4), line + 3).join('\n')}`; console.error(window.fail);
};
r.autoClear = false; r.info.autoReset = false;
r.setSize(innerWidth, innerHeight, false);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 1500);
const day = new Daylight(r), frame = new Frame(r);
frame.size(innerWidth, innerHeight);
scene.add(day.sun);
const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), day.dome('skyColor(d) + sunColor * 60.0 * smoothstep(0.99996, 0.99999, dot(d, discDir))'));
dome.frustumCulled = false; dome.renderOrder = 1; dome.layers.set(1); scene.add(dome);
const mat = surfaceMaterial(), marks = surfaceMaterial({ decal: true }), leaf = surfaceMaterial({ thin: true });
const worn = gearMaterial(), wornMarks = gearMaterial({ decal: true });
// a model, or some of its parts: rifle:body+barrel+bolt
const wanted = (q.get('m') ?? 'container').split(',').map((v) => { const [name, parts] = v.split(':'); return { name, parts: parts?.replaceAll('_', ' ').split('+') }; });
// the map's scans, sun and sky; its baked light too with light=1, when the asset is drawn where it stands
const full = q.get('tex') !== '1024', place = new Place(MAPS[q.get('map') ?? 'dock'], full), { look, scans } = place, file = (f) => place.file(f);
loadNoise();
const [models] = await Promise.all([Promise.all(wanted.map((w) => loadModel(w.name))), scans.show(r, file).then(() => full && scans.sharpen(r, file)), loadAtlas(r)]);
day.set(look, q.get('light') ? await readLight(await place.bytes(`models/${look.from}.light.bin`)) : openLight(look)); await day.sky(scene, await file(`textures/${look.from}.sky.avif`));
const box = new THREE.Box3();
models.forEach((m, i) => {
  for (const g of m.meshes) {
    const part = g.name.replace(/ marks$/, ''); if (wanted[i].parts && !wanted[i].parts.includes(part)) continue;
    const o = new THREE.Mesh(g.geometry, m.gear ? (g.decal ? wornMarks : worn) : g.decal ? marks : g.thin ? leaf : mat); if (g.decal) o.layers.set(1);
    if (m.at?.[part]) o.position.fromArray(m.at[part]);
    scene.add(o); box.union(g.geometry.boundingBox);
  }
});
if (q.get('ground') === '1') {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), lit(new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.9 })));
  p.position.y = box.min.y - 0.002; scene.add(p);
}
day.castStatic(scene, { ...look, near: box.clone().intersect(look.near) }, 8192);
window.shoot = (v, fov) => {
  cam.position.set(v[0], v[1], v[2]); cam.lookAt(v[3], v[4], v[5]); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  r.info.reset(); frame.render(scene, cam);
  return { calls: r.info.render.calls, triangles: r.info.render.triangles };
};
Object.assign(window, { scene, cam, frame, day, r, ready: true });
