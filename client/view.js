// Everything drawn: the dock, the other player, bullet trails and the rifle in your hands.
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { SOLIDS, solidTriangles } from '../shared/map.js';
import { bodyOf } from '../shared/hit.js';
import { GUN } from '../shared/config.js';
import { Rifle } from './rifle.js';

const COLORS = { floor: 0x8d908f, concrete: 0xa9aaa6, wall: 0x999c9b, steel: 0x6c7b87, container: 0x7d8a86, crane: 0xb0956a, crate: 0x9a8871, timber: 0x84776a };
const UP = new THREE.Vector3(0, 1, 0);

/** A faint 1 m grid with a stronger line every 4 m, so distance and speed can be read on grey. */
function gridTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i ? 'rgba(0,0,0,.10)' : 'rgba(0,0,0,.26)';
    g.fillRect(i * 128, 0, i ? 2 : 4, 512); g.fillRect(0, i * 128, 512, i ? 2 : 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class View {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95;
    r.autoClear = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xb9c8d2);
    this.scene.fog = new THREE.Fog(0xb9c8d2, 70, 240);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.05, 400);
    this.camera.rotation.order = 'YXZ';

    const sun = new THREE.DirectionalLight(0xfff1dc, 2.7);
    sun.position.set(-24, 46, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 34, bottom: -34, near: 1, far: 120 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    this.scene.add(sun, new THREE.HemisphereLight(0xdbe6ee, 0xb3aa9d, 2.7));

    this.buildDock();
    this.avatars = [];
    this.trails = [];
    this.puffs = [];
    this.marks = [];
    this.puffGeo = new THREE.SphereGeometry(1, 8, 6);
    this.markGeo = new THREE.CircleGeometry(0.045, 10);
    this.markMat = new THREE.MeshBasicMaterial({ color: 0x24211f, polygonOffset: true, polygonOffsetFactor: -2 });

    this.rifle = new Rifle();
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  buildDock() {
    const map = gridTexture(), byMat = new Map();
    for (const s of SOLIDS) {
      if (s.mat === 'bound') continue;
      if (!byMat.has(s.mat)) byMat.set(s.mat, []);
      byMat.get(s.mat).push(...solidTriangles(s));
    }
    const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
    for (const [mat, tris] of byMat) {
      const pos = [], uv = [];
      for (let i = 0; i < tris.length; i += 3) {
        n.copy(a.subVectors(b.set(...tris[i + 1]), new THREE.Vector3(...tris[i]))).cross(b.set(...tris[i + 2]).sub(new THREE.Vector3(...tris[i])));
        const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
        for (let k = 0; k < 3; k++) {
          const [x, y, z] = tris[i + k];
          pos.push(x, y, z);
          if (ay >= ax && ay >= az) uv.push(x / 4, z / 4); else if (ax > az) uv.push(z / 4, y / 4); else uv.push(x / 4, y / 4);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: COLORS[mat], map, roughness: 0.9 }));
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.rifle.camera.aspect = w / h;
    this.rifle.camera.updateProjectionMatrix();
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

  // ---- the other player, drawn as exactly the shapes a bullet can hit
  avatar(i) {
    if (this.avatars[i]) return this.avatars[i];
    const skin = new THREE.MeshStandardMaterial({ color: 0xb4482c, roughness: 0.8 }), dark = new THREE.MeshStandardMaterial({ color: 0x2c3032, roughness: 0.7 });
    const g = new THREE.Group(), tilt = new THREE.Group(), gun = new THREE.Group();
    const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; tilt.add(m); return m; };
    const a = {
      g, tilt, gun, fall: 0,
      mid: mesh(new THREE.CylinderGeometry(1, 1, 1, 18, 1, true), skin), low: mesh(new THREE.SphereGeometry(1, 18, 10), skin), top: mesh(new THREE.SphereGeometry(1, 18, 10), skin),
      head: mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: 0xe0c9a8, roughness: 0.7 })),
      visor: mesh(new THREE.BoxGeometry(0.2, 0.06, 0.1), dark),
    };
    const part = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), dark); m.position.set(x, y, z); m.castShadow = true; gun.add(m); };
    part(0.06, 0.1, 0.75, 0, 0, -0.15); part(0.03, 0.03, 0.6, 0, 0.02, -0.8); part(0.05, 0.05, 0.28, 0, 0.09, -0.2);
    tilt.add(gun); g.add(tilt);
    this.scene.add(g);
    return (this.avatars[i] = a);
  }

  drawPlayer(i, s, dt) {
    if (!s) { if (this.avatars[i]) this.avatars[i].g.visible = false; return; }
    const a = this.avatar(i), b = bodyOf({ ...s, y: 0 });
    a.fall = s.dead ? Math.min(1, a.fall + dt * 3.2) : 0;
    a.g.visible = a.fall < 1 || !s.gone;
    a.g.position.set(s.x, s.y, s.z);
    a.g.rotation.y = s.yaw;
    a.tilt.rotation.x = a.fall * a.fall * Math.PI / 2;
    a.tilt.position.y = a.fall * 0.3;
    a.mid.scale.set(b.bodyR, b.y1 - b.y0, b.bodyR); a.mid.position.y = (b.y0 + b.y1) / 2;
    a.low.scale.setScalar(b.bodyR); a.low.position.y = b.y0;
    a.top.scale.setScalar(b.bodyR); a.top.position.y = b.y1;
    a.head.scale.setScalar(b.headR); a.head.position.y = b.headY;
    a.visor.position.set(0, b.headY + 0.02, -0.12);
    a.gun.position.set(0.2 - 0.14 * s.ads, s.eye - 0.32 + 0.2 * s.ads, -0.3);
    a.gun.rotation.x = s.pitch;
  }

  hidePlayers(from = 0) { for (let i = from; i < this.avatars.length; i++) if (this.avatars[i]) this.avatars[i].g.visible = false; }

  // ---- bullet trail: hangs in the air long enough to point back at the shooter
  trail(from, to) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    if (len < 0.3) return;
    // a fixed width on screen, so it reads the same from 5 m and 60 m
    const g = new LineGeometry(); g.setPositions([...from, ...to]);
    const m = new Line2(g, new LineMaterial({ color: 0xffffff, linewidth: 3, transparent: true, depthWrite: false }));
    m.userData = { t: 0 };
    this.scene.add(m); this.trails.push(m);
  }

  impact(at, n) {
    const p = new THREE.Vector3(...at), nv = new THREE.Vector3(...n);
    const mark = new THREE.Mesh(this.markGeo, this.markMat);
    mark.position.copy(p).addScaledVector(nv, 0.004);
    mark.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nv);
    this.scene.add(mark); this.marks.push(mark);
    if (this.marks.length > 60) this.scene.remove(this.marks.shift());
    for (let i = 0; i < 5; i++) this.puff(p, nv.clone().multiplyScalar(0.6 + Math.random() * 1.4).add(new THREE.Vector3().randomDirection().multiplyScalar(0.5)), 0xc9c5bd, 0.05, 0.5);
  }

  blood(at) {
    for (let i = 0; i < 7; i++) this.puff(new THREE.Vector3(...at), new THREE.Vector3().randomDirection().multiplyScalar(1.3).addScaledVector(UP, 0.6), 0x8f2a1c, 0.035, 0.4);
  }

  puff(p, v, color, size, life) {
    const m = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.position.copy(p); m.userData = { v, t: 0, size, life };
    this.scene.add(m); this.puffs.push(m);
  }

  clear() {
    for (const m of [...this.trails, ...this.puffs, ...this.marks]) this.scene.remove(m);
    this.trails.length = this.puffs.length = this.marks.length = 0;
  }

  render(dt, showRifle) {
    this.trails = this.trails.filter((m) => {
      const u = m.userData; u.t += dt;
      const k = u.t / 2.4;
      if (k >= 1) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); return false; }
      m.material.opacity = 0.85 * (1 - k) ** 1.6;
      return true;
    });
    this.puffs = this.puffs.filter((m) => {
      const u = m.userData; u.t += dt;
      const k = u.t / u.life;
      if (k >= 1) { this.scene.remove(m); m.material.dispose(); return false; }
      m.position.addScaledVector(u.v, dt); u.v.multiplyScalar(1 - dt * 3); u.v.y -= dt * 2;
      m.scale.setScalar(u.size * (1 + k * 2.5)); m.material.opacity = 0.7 * (1 - k);
      return true;
    });
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (showRifle) { this.renderer.clearDepth(); this.renderer.render(this.rifle.scene, this.rifle.camera); }
  }
}

export const magOf = (zoom, ads) => 1 + (GUN.zoom[zoom] - 1) * ads * ads * (3 - 2 * ads);
