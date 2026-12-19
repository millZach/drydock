// What a shot leaves behind: the trail in the air, dust or sparks, and a hole.
import * as THREE from 'three';
import { SUN, U, lit } from './light.js';

const TRAIL = 2.6, MAX = 320;
const rnd = (a, b) => a + Math.random() * (b - a);

/** Bullet trail: vapour that starts as a hard line, then thickens, drifts and breaks up. It points back at the shooter. */
const trailMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { from: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3() }, age: { value: 0 }, seed: { value: Math.random() * 50 }, px: { value: 0.001 } },
  vertexShader: /* glsl */`
    uniform vec3 from, to; uniform float age, px; varying vec2 vP; varying float vFade;
    void main() {
      vec3 p = mix(from, to, position.x), d = normalize(to - from), v = p - cameraPosition; float z = max(0.2, length(v));
      float real = 0.012 + 0.05 * sqrt(age), w = max(real, px * z * 1.6);
      vFade = min(1.0, real / w * 1.8 + 0.35);
      p += normalize(cross(d, v)) * w * position.y; p.y += age * 0.05;
      vP = vec2(position.x * length(to - from), position.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform float age, seed; varying vec2 vP; varying float vFade;
    float h(float n) { return fract(sin(n) * 43758.5453); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = i.x + i.y * 57.0; return mix(mix(h(n), h(n + 1.0), f.x), mix(h(n + 57.0), h(n + 58.0), f.x), f.y); }
    void main() {
      float k = age / ${TRAIL.toFixed(1)}, n = noise(vec2(vP.x * 1.3 + seed, vP.y * 1.5 + age)) * 0.65 + noise(vec2(vP.x * 4.1 - seed, vP.y * 3.0 - age * 1.4)) * 0.35;
      float edge = smoothstep(1.0, 0.15, abs(vP.y + (n - 0.5) * 0.9 * min(1.0, k * 3.0)));
      float a = edge * pow(1.0 - k, 1.5) * mix(1.0, smoothstep(k * 0.75, k * 0.75 + 0.35, n), min(1.0, k * 4.0)) * vFade;
      gl_FragColor = vec4(vec3(1.25, 1.22, 1.18) * mix(1.5, 1.0, min(1.0, age * 6.0)), a * 0.9);
    }`,
});
const strip = new THREE.BufferGeometry();
{ const p = [], ix = [], N = 24; for (let i = 0; i <= N; i++) { p.push(i / N, -1, 0, i / N, 1, 0); if (i < N) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } strip.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); strip.setIndex(ix); }

/** Holes, painted once: bare bright metal round a dark centre, or pale broken concrete, or splintered wood. */
function holeTexture(kind) {
  const c = document.createElement('canvas'), S = c.width = c.height = 256, g = c.getContext('2d');
  const blob = (r, wob, fill, n = 26) => { g.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, q = r * (1 + (i % n ? rnd(-wob, wob) : 0)); g.lineTo(S / 2 + Math.cos(a) * q, S / 2 + Math.sin(a) * q); } g.fillStyle = fill; g.fill(); };
  const halo = (r, color) => { const q = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, r); q.addColorStop(0, color); q.addColorStop(1, color.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.fillRect(0, 0, S, S); };
  if (kind === 'metal') { halo(120, 'rgba(22,20,19,0.75)'); blob(62, 0.14, '#8d8f90'); blob(50, 0.1, '#b9bbbb'); blob(36, 0.08, '#55544f'); blob(27, 0.05, '#070707'); }
  else if (kind === 'wood') { halo(90, 'rgba(60,44,28,0.6)'); for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#d1b184' : '#a07a4c'; const x = S / 2 + rnd(-34, 34); g.beginPath(); g.moveTo(x - 4, S / 2); g.lineTo(x + 4, S / 2); g.lineTo(x + rnd(-3, 3), S / 2 + rnd(-95, 95)); g.fill(); } blob(26, 0.15, '#0d0906'); }
  else { halo(122, 'rgba(176,170,158,0.55)'); blob(86, 0.22, '#b4aea2', 20); blob(64, 0.2, '#938d82', 16); blob(40, 0.2, '#5d584f', 14); blob(20, 0.15, '#191715'); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const puffMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { noise3: { value: null } },
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: /* glsl */`
    attribute vec4 spot; attribute vec4 tint; attribute vec4 how; attribute vec3 dir;   // spot: centre, size. how: alpha, spin, glow, stretch
    varying vec2 vP; varying vec4 vC; varying vec3 vHow; varying float vId;
    void main() {
      vec4 c = viewMatrix * vec4(spot.xyz, 1.0); vec2 p = position.xy; float s = sin(how.y), k = cos(how.y);
      if (how.w > 0.0) { vec3 d = (viewMatrix * vec4(dir, 0.0)).xyz; vec2 a = normalize(d.xy + 1e-5); p = a * p.x * (spot.w + how.w * length(d.xy)) + vec2(-a.y, a.x) * p.y * spot.w; }
      else p = mat2(k, s, -s, k) * p * spot.w;
      vP = position.xy; vC = tint; vHow = how.xzw; vId = tint.a; c.xy += p; gl_Position = projectionMatrix * c;
    }`,
  fragmentShader: /* glsl */`
    precision highp sampler3D; uniform sampler3D noise3; varying vec2 vP; varying vec4 vC; varying vec3 vHow; varying float vId;
    void main() {
      float r = length(vP); if (r > 1.0) discard;
      float n = texture(noise3, vec3(vP * 0.16 + vId * 7.3, vId * 3.1)).r * 0.6 + texture(noise3, vec3(vP * 0.42 - vId * 2.3, vId * 5.7)).g * 0.4;
      float a = vHow.z > 0.0 ? smoothstep(1.0, 0.2, r) : smoothstep(1.0, 0.1, r + (n - 0.5) * 1.5) * smoothstep(0.28, 0.6, n + (1.0 - r) * 0.3);
      a *= vHow.x;
      gl_FragColor = vec4(vC.rgb * (vHow.z > 0.0 ? 1.0 : 0.72 + 0.6 * n) * a, a * (1.0 - vHow.y));
    }`,
});

export class Effects {
  constructor(scene, noise3) {
    this.scene = scene; this.trails = []; this.marks = []; this.bits = [];
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [k, n] of [['spot', 4], ['tint', 4], ['how', 4], ['dir', 3]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    const m = puffMaterial(); m.uniforms.noise3 = noise3;
    this.cloud = new THREE.Mesh(g, m); this.cloud.frustumCulled = false; this.cloud.layers.set(1); this.cloud.renderOrder = 20; scene.add(this.cloud);
    this.quad = new THREE.PlaneGeometry(1, 1);
    this.holes = Object.fromEntries([['metal', 0.1], ['stone', 0.2], ['wood', 0.13]].map(([k, size]) => [k, { size, mat: lit(new THREE.MeshStandardMaterial({ map: holeTexture(k), transparent: true, depthWrite: false, roughness: k === 'metal' ? 0.45 : 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 })) }]));
  }

  /** @param {{at: THREE.Vector3, v: THREE.Vector3, color: number[], size: number, life: number, grow?: number, alpha?: number, glow?: number, stretch?: number, drag?: number, fall?: number}} b */
  add(b) { if (this.bits.length >= MAX) this.bits.shift(); this.bits.push({ grow: 2, alpha: 0.6, glow: 0, stretch: 0, drag: 3, fall: 0, t: 0, spin: rnd(0, 6.28), turn: rnd(-0.6, 0.6), id: Math.random(), ...b }); }

  trail(from, to) {
    const m = new THREE.Mesh(strip, trailMaterial());
    m.material.uniforms.from.value.set(...from); m.material.uniforms.to.value.set(...to);
    m.frustumCulled = false; m.layers.set(1); m.renderOrder = 21; m.userData.t = 0;
    this.scene.add(m); this.trails.push(m);
  }

  hole(p, n, kind) {
    const h = this.holes[kind], m = new THREE.Mesh(this.quad, h.mat);
    m.position.copy(p).addScaledVector(n, 0.002); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); m.rotateZ(kind === 'wood' ? 0 : rnd(0, 6.28)); m.scale.setScalar(h.size * rnd(0.85, 1.2));
    m.layers.set(1); m.renderOrder = 5; this.scene.add(m); this.marks.push(m);
    if (this.marks.length > 80) this.scene.remove(this.marks.shift());
  }

  /** light is how bright the air is here: about 0.3 in shade, 1 in the sun. */
  impact(p, n, kind, light) {
    this.hole(p, n, kind);
    const dust = { stone: [0.62, 0.59, 0.53], wood: [0.5, 0.4, 0.28], metal: [0.34, 0.31, 0.29] }[kind].map((c) => c * light), side = () => new THREE.Vector3().randomDirection();
    for (let i = 0; i < (kind === 'metal' ? 5 : 11); i++) this.add({ at: p.clone().addScaledVector(n, 0.04), v: n.clone().multiplyScalar(rnd(0.4, kind === 'metal' ? 1.6 : 3.4)).addScaledVector(side(), 0.7), color: dust, size: rnd(0.05, 0.11), grow: rnd(3, 6), life: rnd(0.5, 1.3), alpha: kind === 'metal' ? 0.3 : 0.55, drag: 4.5, fall: -0.15 });
    if (kind === 'metal') for (let i = 0; i < 16; i++) this.add({ at: p.clone().addScaledVector(n, 0.02), v: n.clone().multiplyScalar(rnd(1.5, 7)).addScaledVector(side(), rnd(1, 4)), color: [9, 4.6, 1.4], size: 0.0045, grow: 0, life: rnd(0.12, 0.5), alpha: 1, glow: 1, stretch: 0.014, drag: 1.5, fall: 9 });
    else for (let i = 0; i < 9; i++) this.add({ at: p.clone().addScaledVector(n, 0.03), v: n.clone().multiplyScalar(rnd(1, 4)).addScaledVector(side(), 1.6), color: dust.map((c) => c * 0.7), size: rnd(0.006, 0.016), grow: 0, life: rnd(0.4, 0.9), alpha: 1, stretch: 0.004, drag: 0.6, fall: 9.8 });
  }

  /** Muzzle flash: a short bright core, jets out of the brake's side ports, then smoke that hangs. */
  flash(p, d, light, size) {
    const side = new THREE.Vector3(0, 1, 0).cross(d).normalize(), hot = [26, 13, 4.2], none = () => new THREE.Vector3();
    for (let i = 0; i < 3; i++) this.add({ at: p.clone().addScaledVector(d, 0.05 + i * 0.07), v: none(), color: hot, size: size * (0.085 - i * 0.018), grow: 0.6, life: 0.05, alpha: 0.9, glow: 1, drag: 0 });
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) this.add({ at: p.clone().addScaledVector(d, -0.04 - i * 0.03), v: side.clone().multiplyScalar(s * 9).addScaledVector(d, -1.5), color: hot, size: size * 0.02, grow: 1, life: 0.045, alpha: 0.9, glow: 1, stretch: 0.022, drag: 2 });
    const grey = [0.5 * light, 0.49 * light, 0.47 * light];
    for (let i = 0; i < 9; i++) this.add({ at: p.clone().addScaledVector(d, rnd(0, 0.25)), v: d.clone().multiplyScalar(rnd(0.4, 3.2)).addScaledVector(side, rnd(-1.6, 1.6)).add(new THREE.Vector3(0, rnd(0, 0.5), 0)), color: grey, size: size * rnd(0.04, 0.08), grow: rnd(3, 6), life: rnd(0.35, 0.9), alpha: 0.22, drag: 5, fall: -0.4 });
  }

  blood(p, light) {
    for (let i = 0; i < 10; i++) this.add({ at: p.clone(), v: new THREE.Vector3().randomDirection().multiplyScalar(rnd(0.4, 1.6)), color: [0.24 * light, 0.018 * light, 0.012 * light], size: rnd(0.035, 0.07), grow: rnd(2, 4), life: rnd(0.25, 0.55), alpha: 0.6, drag: 5, fall: 2 });
    for (let i = 0; i < 10; i++) this.add({ at: p.clone(), v: new THREE.Vector3().randomDirection().multiplyScalar(rnd(1, 3.5)), color: [0.2 * light, 0.012 * light, 0.008 * light], size: rnd(0.006, 0.012), grow: 0, life: rnd(0.3, 0.6), alpha: 1, stretch: 0.008, drag: 1, fall: 9.8 });
  }

  clear() { for (const m of [...this.trails, ...this.marks]) this.scene.remove(m); this.trails.length = this.marks.length = this.bits.length = 0; }

  update(dt, px) {
    this.trails = this.trails.filter((m) => {
      const t = (m.userData.t += dt); m.material.uniforms.age.value = t; m.material.uniforms.px.value = px;
      if (t < TRAIL) return true;
      this.scene.remove(m); m.material.dispose(); return false;
    });
    this.bits = this.bits.filter((b) => (b.t += dt) < b.life);
    const { spot, tint, how, dir } = this.geo.attributes;
    this.bits.forEach((b, i) => {
      const k = b.t / b.life;
      b.v.multiplyScalar(Math.exp(-dt * b.drag)); b.v.y -= b.fall * dt; b.at.addScaledVector(b.v, dt); b.spin += b.turn * dt;
      spot.setXYZW(i, b.at.x, b.at.y, b.at.z, b.size * (1 + b.grow * (1 - (1 - k) ** 2))); tint.setXYZW(i, ...b.color, b.id);
      how.setXYZW(i, b.alpha * (b.stretch ? 1 - k * k : (1 - k) ** 1.4), b.spin, b.glow, b.stretch); dir.setXYZ(i, b.v.x, b.v.y, b.v.z);
    });
    this.geo.instanceCount = this.bits.length;
    if (this.bits.length) for (const a of [spot, tint, how, dir]) a.needsUpdate = true;
  }
}
