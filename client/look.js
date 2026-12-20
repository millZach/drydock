// Development page: one or more models in the game's own light. look.html?m=container&light=dock
// tools/look.mjs takes the pictures. Not part of the built game.
import * as THREE from 'three';
import { Daylight, lit } from './light.js';
import { Frame } from './frame.js';
import { loadModel } from './model.js';
import { gearMaterial } from './gear.js';
import { loadAtlas, loadNoise, loadSurfaces, sharpen, surfaceMaterial } from './surface.js';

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
const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), day.dome('skyColor(d) + sunColor * 60.0 * smoothstep(0.99996, 0.99999, dot(d, sunDir))'));
dome.frustumCulled = false; dome.renderOrder = 1; dome.layers.set(1); scene.add(dome);
const mat = surfaceMaterial(), marks = surfaceMaterial({ decal: true });
const worn = gearMaterial(), wornMarks = gearMaterial({ decal: true });
// a model, or some of its parts: rifle:body+barrel+bolt
const wanted = (q.get('m') ?? 'container').split(',').map((v) => { const [name, parts] = v.split(':'); return { name, parts: parts?.replaceAll('_', ' ').split('+') }; });
loadNoise();
const [models] = await Promise.all([Promise.all(wanted.map((w) => loadModel(w.name))), loadSurfaces(r, q.get('tex') !== '1024').then(() => q.get('tex') !== '1024' && sharpen(r)), loadAtlas(r), day.sky(scene), q.get('light') && day.load(q.get('light'))]);
const box = new THREE.Box3();
models.forEach((m, i) => {
  for (const g of m.meshes) {
    const part = g.name.replace(/ marks$/, ''); if (wanted[i].parts && !wanted[i].parts.includes(part)) continue;
    const o = new THREE.Mesh(g.geometry, m.gear ? (g.decal ? wornMarks : worn) : g.decal ? marks : mat); if (g.decal) o.layers.set(1);
    if (m.at?.[part]) o.position.fromArray(m.at[part]);
    scene.add(o); box.union(g.geometry.boundingBox);
  }
});
if (q.get('ground') === '1') {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), lit(new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.9 })));
  p.position.y = box.min.y - 0.002; scene.add(p);
}
const at = (a, b) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));
day.castStatic(scene, { near: box.clone().intersect(at([-42, -1, -30], [42, 22, 30])), far: at([-190, 0, -150], [190, 40, 150]), people: at([-37, 0, -23], [37, 13, 23]) }, 8192);
window.shoot = (v, fov) => {
  cam.position.set(v[0], v[1], v[2]); cam.lookAt(v[3], v[4], v[5]); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  r.info.reset(); frame.render(scene, cam);
  return { calls: r.info.render.calls, triangles: r.info.render.triangles };
};
Object.assign(window, { scene, cam, frame, day, r, ready: true });
