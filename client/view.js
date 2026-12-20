// Everything drawn: the map, the other player, what shots leave behind, and the rifle in your hands.
import * as THREE from 'three';
import { Daylight, SUN, U } from './light.js';
import { Effects } from './fx.js';
import { Frame } from './frame.js';
import { loadModel } from './model.js';
import { loadAtlas, loadNoise, maps, surfaceMaterial } from './surface.js';
import { gearMaterial } from './gear.js';
import { HIDE, OFF } from './optics.js';
import { Pace } from './pace.js';
import { Rifle } from './rifle.js';
import { Soldier } from './soldier.js';

/** Textures and shadow size are read once, at load. The rest can change while playing. */
export const QUALITY = {
  high: { textures: 2048, shadow: 8192, samples: 4, ao: true, scale: 1 },
  medium: { textures: 1024, shadow: 4096, samples: 4, ao: true, scale: 0.8 },
  low: { textures: 1024, shadow: 4096, samples: 2, ao: false, scale: 0.65 },
};
/** Straight to the screen, without waiting for the page around it, where the driver can do that. */
export const direct = (canvas) => { const how = { alpha: false, antialias: false, powerPreference: 'high-performance' }; return canvas.getContext('webgl2', { ...how, desynchronized: true }) ?? canvas.getContext('webgl2', how); };
const MAX_PIXELS = 3840 * 2160, SHOWS = 3;        // layer 3: whatever casts a moving shadow
const KIND = { steel: 'metal', container: 'metal', crane: 'metal', bell: 'metal', crate: 'wood', timber: 'wood', boat: 'wood', stall: 'wood', trunk: 'wood' };

export class View {
  constructor(canvas, quality = 'high', rifle = 'a') {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, context: direct(canvas), antialias: false, powerPreference: 'high-performance' });
    r.autoClear = false; r.info.autoReset = false;
    this.q = QUALITY[quality] ?? QUALITY.high;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.05, 1500);
    this.camera.rotation.order = 'YXZ';
    this.day = new Daylight(r); this.scene.add(this.day.sun);
    this.frame = new Frame(r, this.q);
    this.avatars = []; this.place = null;          // the map on the screen: place.js
    this.mat = surfaceMaterial(); this.paint = surfaceMaterial({ decal: true }); this.leaf = surfaceMaterial({ thin: true });
    this.rifle = new Rifle(); this.carry = rifle;
    this.ready = false; this.pace = new Pace();
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  get full() { return this.q.textures === 2048; }

  /** Fetch and prepare everything, with the first map. onStep gets how much is done, 0 to 1. */
  async load(place, onStep = () => {}) {
    const r = this.renderer, scene = this.scene, pistol = loadModel('pistol').then((m) => (this.pistol = m)), kit = [loadAtlas(r), loadModel('soldier').then((m) => { this.soldier = m; }), this.rifle.load(this.carry, pistol)]; let done = 0;
    const bar = setInterval(() => onStep((place.part * 4 + done / kit.length) / 5), 100); for (const p of kit) p.then(() => done++, () => {});
    try { loadNoise(); await Promise.all([...kit, place.show(this)]); } finally { clearInterval(bar); }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.day.dome('skyColor(d) + sunColor * 60.0 * smoothstep(0.99996, 0.99999, dot(d, discDir))'));
    dome.frustumCulled = false; dome.renderOrder = 1; dome.layers.set(1); scene.add(dome);
    this.fx = new Effects(scene, maps.noise3); this.worn = gearMaterial({ contact: true });
    await this.settle(place);
  }

  /** Another map, in the place of this one: the graphics card has no room for two. The last one asked for wins. Nothing is drawn in between. */
  show(place) {
    this.wanted = place;
    return (this.turn = (this.turn ?? Promise.resolve()).catch(() => {}).then(async () => {
      await place.load(); if (this.wanted !== place || this.place === place) return;
      this.ready = false; this.place?.hide(this); this.place = null; await place.show(this); await this.settle(place);
    }));
  }

  /** The last steps of putting a map on the screen. */
  async settle(place) {
    const r = this.renderer, scene = this.scene; this.place = place;
    this.hidePlayers(); this.rifle.light(this.day, scene.environment); this.day.castStatic(scene, place.look, this.q.shadow);
    // build every shader now, not on the first frame that needs it
    this.drawPlayer(0, { x: 0, y: 0, z: 12, yaw: 0, pitch: 0, eye: 1.62, ads: 0 }, 0); this.camera.layers.enable(1);
    await r.compileAsync(scene, this.camera); await r.compileAsync(this.rifle.scene, this.rifle.camera);
    this.warm();
    place.index(() => this.idle()); this.sharp = place.sharpen(this, () => this.idle()).catch((e) => { console.error(e); return false; });
  }

  /** Draw one of everything behind the loading screen. The driver finishes a shader the first time it draws with it, and that
   * must not happen on somebody's first step or first shot. */
  warm() {
    const at = { yaw: 0, pitch: 0, eye: 1.62, ads: 0, ground: true };
    this.aim([0, 1.7, 14], 0, 0, 0, 1.2); this.ready = true;
    this.drawPlayer(0, { ...at, x: 0, y: 0, z: 11, gun: 1 }, 1); this.drawPlayer(1, { ...at, x: 1, y: 0, z: -14 }, 0); this.drawSelf({ ...at, x: 0, y: 0, z: 14 }, 0);
    this.rifle.root.visible = this.rifle.side.root.visible = true;
    this.flash([0, 1.5, 12], [0, 1.5, 0]); this.blood([0.3, 1.2, 12]); this.impact([0, 0, 10], [0, 1, 0], 'concrete');
    this.render(0.01, true); this.render(0.01, false);
    this.clear(); this.hidePlayers();
  }

  /** Waits until nobody would notice a short stutter. `busy` is set by main.js. */
  async idle() { do await new Promise((go) => setTimeout(go, 8)); while (this.busy?.()); }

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
    c.near = Math.min(0.08, Math.max(0.05, 0.028 / Math.tan(vfov / 2)));      // further off in the scope: finer depth, less flicker far away. A container's steel is 9 cm from a nose against it
    c.updateProjectionMatrix();
  }

  // ---- people
  avatar(i) {
    if (this.avatars[i]) return this.avatars[i];
    const a = new Soldier(this.soldier, this.worn, { id: SHOWS }, this.carry, this.pistol);
    this.scene.add(a.g); return (this.avatars[i] = a);
  }

  drawPlayer(i, s, dt) {
    if (!this.soldier) return;
    if (!s) { if (this.avatars[i]) this.avatars[i].g.visible = false; return; }
    const a = this.avatar(i);
    a.update(s, dt); a.g.visible = a.fall < 1 || !s.gone;
    const c = this.camera, tall = 1.8 / (2 * Math.tan(c.fov * Math.PI / 360) * Math.max(0.5, a.g.position.distanceTo(c.position))) * this.frame.hdr.viewport.w;      // pixels, scope and all
    a.detail(tall > (a.full ? 420 : 480));
  }

  /** You, for your shadow only. */
  drawSelf(s, dt) {
    if (!this.soldier) return;
    const a = (this.self ??= new Soldier(this.soldier, this.worn, { id: SHOWS, only: true }, this.carry, this.pistol));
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
    if (!this.fx || this.scoped(ads, 0.6)) return;
    const p = this.rifle.muzzle(this.camera);
    this.fx.burst(p, p.clone().sub(this.camera.position).normalize(), (this.rifle.shown ? 0.6 : 1) / (1 + ads * 1.6));
  }

  /** Is there only the scope picture to see? The pistol stays in sight. */
  scoped(ads, from = HIDE) { return !this.rifle.shown && ads >= from; }

  /** Someone else's shot, seen from outside. */
  flash(from, to, gun = 0) { const p = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(p).normalize(); p.addScaledVector(d, gun ? 0.75 : 1.0); this.fx?.flash(p, d, gun ? 0.6 : 1, gun); }

  impact(at, n, mat) {
    if (!this.fx) return;
    const p = new THREE.Vector3(...at), nv = new THREE.Vector3(...n), from = p.clone().addScaledVector(nv, 0.3), ray = new THREE.Ray(from, nv.clone().negate());
    // the collision is flat where the art has ribs and ledges: put the hole on what is drawn
    let best = 0.6;
    for (const g of this.place?.solid ?? []) {
      if (!g.boundsTree || g.boundingBox.distanceToPoint(p) > 0.3) continue;
      const h = g.boundsTree.raycastFirst(ray, THREE.FrontSide, 0, best);
      if (h) { best = h.distance; p.copy(h.point); if (h.face.normal.dot(new THREE.Vector3(...n)) > 0.5) nv.copy(h.face.normal); }
    }
    this.fx.impact(p, nv, KIND[mat] ?? 'stone', this.brightness(from));
  }

  blood(at) { const p = new THREE.Vector3(...at); this.fx?.blood(p, this.brightness(p)); }

  clear() { this.fx?.clear(); }

  /** aiming: the glass of the scope is in the picture, wherever the rifle is on its way to the eye. */
  render(dt, showRifle, aiming = false) {
    const on = this.ready && this.place.map === this.world.map; if (on !== this.on) { this.on = on; this.renderer.domElement.classList.toggle('away', !on); }
    if (!on) return;                                                    // between two maps
    const r = this.renderer, c = this.camera;
    r.info.reset(); U.time.value += dt; this.pace.start(r.getContext());
    c.updateMatrixWorld();
    this.fx.update(dt); const { scene, rifle } = this;
    if (showRifle) rifle.follow(c);
    // everything is where it will be: work that out once, not again for every pass
    this.frame.number = r.info.render.frame; for (const s of [scene, rifle.scene]) { s.updateMatrixWorld(); s.matrixWorldAutoUpdate = false; }
    this.day.castPlayers(scene, this.self?.g.visible || this.avatars.some((a) => a?.g.visible));
    this.frame.render(scene, c, showRifle ? rifle : null, aiming ? rifle.lens : OFF);
    scene.matrixWorldAutoUpdate = rifle.scene.matrixWorldAutoUpdate = true; this.pace.stop(r.getContext());
  }
}
