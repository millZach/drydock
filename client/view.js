// Everything drawn: the dock, the other player, what shots leave behind, and the rifle in your hands.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { GUN } from '../shared/config.js';
import { Daylight, SUN, U } from './light.js';
import { Effects } from './fx.js';
import { Frame } from './frame.js';
import { loadModel } from './model.js';
import { plainMesh } from './plain.js';
import { loadAtlas, loadNoise, loadSteps, loadSurfaces, maps, sharpen, surfaceMaterial } from './surface.js';
import { makeSea } from './sea.js';
import { gearMaterial } from './gear.js';
import { Rifle } from './rifle.js';
import { Soldier } from './soldier.js';

const MODELS = { dock: ['shell', 'ship', 'crane', 'props', 'yard'] };         // a map without any is drawn plain
const box = (a, b) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));
const DOCK = { near: box([-42, -1, -30], [42, 22, 30]), far: box([-190, 0, -150], [190, 40, 150]), people: box([-37, 0, -23], [37, 13, 23]) };
/** Textures and shadow size are read once, at load. The rest can change while playing. */
export const QUALITY = {
  high: { textures: 2048, shadow: 8192, samples: 4, ao: true, scale: 1 },
  medium: { textures: 1024, shadow: 4096, samples: 4, ao: true, scale: 0.8 },
  low: { textures: 1024, shadow: 4096, samples: 2, ao: false, scale: 0.65 },
};
const MAX_PIXELS = 3840 * 2160, SHOWS = 3;        // layer 3: whatever casts a moving shadow
const KIND = { steel: 'metal', container: 'metal', crane: 'metal', crate: 'wood', timber: 'wood' };

export class View {
  constructor(canvas, quality = 'high', rifle = 'a') {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.autoClear = false; r.info.autoReset = false;
    this.q = QUALITY[quality] ?? QUALITY.high;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.05, 1500);
    this.camera.rotation.order = 'YXZ';
    this.day = new Daylight(r); this.scene.add(this.day.sun);
    this.frame = new Frame(r, this.q);
    this.avatars = []; this.solid = [];
    this.rifle = new Rifle(); this.carry = rifle;
    this.ready = false;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  /** Fetch and prepare everything. onStep gets how much is done, 0 to 1. */
  async load(map, onStep = () => {}) {
    const names = MODELS[map.id] ?? [], total = names.length ? loadSteps + names.length + 7 : 6; let done = 0;
    const step = (v) => { onStep(Math.min(1, ++done / total)); return v; }, r = this.renderer, scene = this.scene;
    loadNoise();
    const [models] = await Promise.all([
      Promise.all(names.map((m) => loadModel(m).then(step))), names.length && loadSurfaces(r, this.q.textures === 2048, step),
      loadAtlas(r).then(step), this.day.sky(scene).then(step), names.length && this.day.load(map.id).then(step),
    ]);
    const mat = surfaceMaterial(), paint = surfaceMaterial({ decal: true }); let reach = DOCK;
    if (!names.length) {
      const o = plainMesh(map), all = o.geometry.boundingBox, { x, z } = map.grid; scene.add(o); this.solid.push(o.geometry);
      reach = { near: all, far: all, people: box([-x - 1, all.min.y, -z - 1], [x + 1, all.max.y + 4, z + 1]) };
    }
    names.forEach((name, i) => {
      for (const { geometry, decal } of models[i].meshes) {
        const o = new THREE.Mesh(geometry, decal ? paint : mat); o.matrixAutoUpdate = false;
        if (decal) o.layers.set(1); else if (name !== 'yard') this.solid.push(geometry);
        scene.add(o);
      }
      if (models[i].sea) scene.add(makeSea(models[i].sea));
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.day.dome('skyColor(d) + sunColor * 60.0 * smoothstep(0.99996, 0.99999, dot(d, sunDir))'));
    dome.frustumCulled = false; dome.renderOrder = 1; dome.layers.set(1); scene.add(dome);
    this.fx = new Effects(scene, maps.noise3);
    [this.soldier] = await Promise.all([loadModel('soldier').then(step), this.rifle.load(this.carry).then(step)]);
    this.worn = gearMaterial({ contact: true }); this.rifle.light(this.day, scene.environment);
    this.day.castStatic(scene, reach, this.q.shadow);
    step();
    // build every shader now, not on the first frame that needs it
    this.drawPlayer(0, { x: 0, y: 0, z: 12, yaw: 0, pitch: 0, eye: 1.62, ads: 0 }, 0); this.camera.layers.enable(1);
    await r.compileAsync(scene, this.camera); await r.compileAsync(this.rifle.scene, this.rifle.camera);
    this.warm();
    step();
    this.index();
    this.sharp = names.length && this.q.textures === 2048 ? sharpen(r, () => this.idle()).then(() => true, (e) => { console.error(e); return false; }) : Promise.resolve(true);
  }

  /** Draw one of everything behind the loading screen. The driver finishes a shader the first time it draws with it, and that
   * must not happen on somebody's first step or first shot. */
  warm() {
    const at = { yaw: 0, pitch: 0, eye: 1.62, ads: 0, ground: true };
    this.aim([0, 1.7, 14], 0, 0, 0, 1.2); this.ready = true;
    this.drawPlayer(0, { ...at, x: 0, y: 0, z: 11 }, 0); this.drawPlayer(1, { ...at, x: 1, y: 0, z: -14 }, 0); this.drawSelf({ ...at, x: 0, y: 0, z: 14 }, 0);
    this.flash([0, 1.5, 12], [0, 1.5, 0]); this.blood([0.3, 1.2, 12]); this.impact([0, 0, 10], [0, 1, 0], 'concrete');
    this.render(0.01, true); this.render(0.01, false);
    this.clear(); this.hidePlayers();
  }

  /** Waits until nobody would notice a short stutter. `busy` is set by main.js. */
  async idle() { do await new Promise((go) => setTimeout(go, 8)); while (this.busy?.()); }

  /** Search trees for the art, built in spare moments, so a bullet hole sits on the surface you see. */
  index() {
    const idle = globalThis.requestIdleCallback ?? ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 30)), todo = this.solid.slice();
    const next = (t) => { do { const g = todo.shift(); if (!g) return; g.boundsTree = new MeshBVH(g, { indirect: true }); } while (t.timeRemaining() > 6); idle(next); };
    idle(next);
  }

  quality(name) { const q = QUALITY[name] ?? QUALITY.high; this.q = { ...q, textures: this.q.textures, shadow: this.q.shadow }; this.frame.quality(q); this.resize(); }

  /** Which rifle everyone carries on this screen. */
  arm(name) { this.carry = name; for (const a of [...this.avatars, this.self]) a?.hold(name); return this.rifle.use(name); }

  resize() {
    const w = innerWidth, h = innerHeight, r = this.renderer;
    const ratio = Math.min(Math.min(devicePixelRatio, 2), Math.sqrt(MAX_PIXELS / Math.max(1, w * h))) * this.q.scale;
    r.setPixelRatio(ratio); r.setSize(w, h, false);
    this.frame.size(r.domElement.width, r.domElement.height);
    this.camera.aspect = this.rifle.camera.aspect = w / h;
    this.camera.updateProjectionMatrix(); this.rifle.camera.updateProjectionMatrix();
  }

  /** Vertical field of view for a horizontal one given at 16:9, shrunk by a magnification. */
  static vfov(horizontal, mag = 1) {
    return 2 * Math.atan(Math.tan(horizontal * Math.PI / 360) * 9 / 16 / mag);
  }

  aim(pos, yaw, pitch, roll, vfov) {
    const c = this.camera;
    c.position.set(...pos);
    c.rotation.set(pitch, yaw, roll);
    c.fov = vfov * 180 / Math.PI;
    c.updateProjectionMatrix();
  }

  // ---- people
  avatar(i) {
    if (this.avatars[i]) return this.avatars[i];
    const a = new Soldier(this.soldier, this.worn, { id: SHOWS }, this.carry);
    this.scene.add(a.g); return (this.avatars[i] = a);
  }

  drawPlayer(i, s, dt) {
    if (!this.soldier) return;
    if (!s) { if (this.avatars[i]) this.avatars[i].g.visible = false; return; }
    const a = this.avatar(i);
    a.update(s, dt); a.g.visible = a.fall < 1 || !s.gone;
    const c = this.camera, tall = 1.8 / (2 * Math.tan(c.fov * Math.PI / 360) * Math.max(0.5, a.g.position.distanceTo(c.position))) * this.renderer.domElement.height;      // pixels, scope and all
    a.detail(tall > (a.full ? 420 : 480));
  }

  /** You, for your shadow only. */
  drawSelf(s, dt) {
    if (!this.soldier) return;
    const a = (this.self ??= new Soldier(this.soldier, this.worn, { id: SHOWS, only: true }, this.carry));
    if (!a.g.parent) this.scene.add(a.g);
    a.g.visible = !!s; if (s) a.update(s, dt);
  }

  hidePlayers(from = 0) { if (this.self) this.self.g.visible = false; for (let i = from; i < this.avatars.length; i++) if (this.avatars[i]) this.avatars[i].g.visible = false; }

  // ---- what a shot leaves

  /** How bright the air is at p: one ray toward the sun. */
  brightness(p) { return this.world?.clear(p.x, p.y, p.z, p.x + SUN.x * 60, p.y + SUN.y * 60, p.z + SUN.z * 60) === false ? 0.35 : 1; }

  /** Your own shot: the rifle jumps, and unless you are looking through the scope you see the flash. */
  fired(ads) {
    this.rifle.fired();
    if (!this.fx || ads > 0.6) return;
    const p = this.rifle.muzzle(this.camera);
    this.fx.flash(p, p.clone().sub(this.camera.position).normalize(), 0.7);
  }

  /** Someone else's shot, seen from outside. */
  flash(from, to) { const p = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(p).normalize(); p.addScaledVector(d, 1.0); this.fx?.flash(p, d, 1); }

  impact(at, n, mat) {
    if (!this.fx) return;
    const p = new THREE.Vector3(...at), nv = new THREE.Vector3(...n), from = p.clone().addScaledVector(nv, 0.3), ray = new THREE.Ray(from, nv.clone().negate());
    // the collision is flat where the art has ribs and ledges: put the hole on what is drawn
    let best = 0.6;
    for (const g of this.solid) {
      if (!g.boundsTree || g.boundingBox.distanceToPoint(p) > 0.3) continue;
      const h = g.boundsTree.raycastFirst(ray, THREE.FrontSide, 0, best);
      if (h) { best = h.distance; p.copy(h.point); if (h.face.normal.dot(new THREE.Vector3(...n)) > 0.5) nv.copy(h.face.normal); }
    }
    this.fx.impact(p, nv, KIND[mat] ?? 'stone', this.brightness(from));
  }

  blood(at) { const p = new THREE.Vector3(...at); this.fx?.blood(p, this.brightness(p)); }

  clear() { this.fx?.clear(); }

  render(dt, showRifle) {
    if (!this.ready) return;
    const r = this.renderer, c = this.camera;
    r.info.reset(); U.time.value += dt;
    c.updateMatrixWorld();
    this.fx.update(dt);
    this.day.castPlayers(this.scene, this.self?.g.visible || this.avatars.some((a) => a?.g.visible));
    if (showRifle) this.rifle.follow(c);
    this.frame.render(this.scene, c, showRifle ? this.rifle : null);
  }
}

export const magOf = (zoom, ads) => 1 + (GUN.zoom[zoom] - 1) * ads * ads * (3 - 2 * ads);
