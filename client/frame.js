// One frame: depth, contact shadows, the HDR picture with multisampling, the rifle over it, glow, and the grade.
// Layer 0 is solid things. Layer 1 is what must not cast contact shadows: sky, painted marks, smoke, trails.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U } from './light.js';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false }));

const AO = /* glsl */`
precision highp sampler2D;
varying vec2 vUv; uniform sampler2D depth; uniform vec2 nearFar, size, lens; uniform float reach;
float zAt(vec2 uv) { float d = textureLod(depth, uv, 0.0).r; return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }
vec3 at(vec2 uv) { float z = zAt(uv); return vec3((uv * 2.0 - 1.0) * lens * z, -z); }
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec3 p = at(vUv); vec2 px = 1.0 / size;
  if (-p.z > nearFar.y * 0.9) { gl_FragColor = vec4(1.0, -p.z, 0.0, 1.0); return; }
  // normal from whichever neighbours lie on the same surface
  vec3 l = p - at(vUv - vec2(px.x, 0.0)), r = at(vUv + vec2(px.x, 0.0)) - p, d = p - at(vUv - vec2(0.0, px.y)), u = at(vUv + vec2(0.0, px.y)) - p;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u)), v = normalize(-p);
  float span = clamp(reach / (-p.z * lens.y) * 0.5, 3.0 * px.y, 0.16), open = 0.0;
  ivec2 c = ivec2(gl_FragCoord.xy); float spin = float((c.x & 3) * 4 + (c.y & 3)) / 16.0, jit = grain(gl_FragCoord.xy + 7.0);
  for (int i = 0; i < 2; i++) {
    float a = (float(i) + spin) * 1.5707963; vec2 dir = vec2(cos(a), sin(a));
    vec3 sd = vec3(dir, 0.0), od = sd - dot(sd, v) * v, ax = normalize(cross(od, v)), pn = n - ax * dot(n, ax);
    float ln = length(pn), cn = clamp(dot(pn, v) / max(ln, 1e-4), 0.0, 1.0), nn = sign(dot(od, pn)) * acos(cn);
    for (int s = 0; s < 2; s++) {
      float sgn = s == 0 ? -1.0 : 1.0, low = cos(nn + sgn * 1.5707963), h = low;
      for (int k = 0; k < 5; k++) {
        float t = (float(k) + jit) / 5.0; vec2 o = dir * sgn * t * t * span * vec2(size.y / size.x, 1.0);
        vec3 q = at(vUv + o) - p; float len = length(q);
        h = max(h, mix(low, dot(q / max(len, 1e-4), v), clamp(1.6 - 1.6 * len / reach, 0.0, 1.0)));
      }
      float b = nn + clamp(sgn * acos(clamp(h, -1.0, 1.0)) - nn, -1.5707963, 1.5707963);
      open += ln * (cn + 2.0 * b * sin(nn) - cos(2.0 * b - nn)) * 0.25;
    }
  }
  gl_FragColor = vec4(clamp(open / 2.0, 0.0, 1.0), -p.z, 0.0, 1.0);
}`;
const BLUR = /* glsl */`
varying vec2 vUv; uniform sampler2D src; uniform vec2 size;
void main() {
  vec2 px = 1.0 / size; float z = texture2D(src, vUv).g, sum = 0.0, w = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 t = texture2D(src, vUv + (vec2(x, y) + 0.5) * px).rg;
    float k = max(1e-4, 1.0 - abs(t.g - z) / (0.015 * z + 0.02)); sum += t.r * k; w += k;
  }
  gl_FragColor = vec4(sum / w, z, 0.0, 1.0);
}`;
const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D src; uniform vec2 size; uniform float first;
vec3 t(float x, float y) { vec3 c = texture2D(src, vUv + vec2(x, y) / size).rgb; return first > 0.5 ? min(c, vec3(24.0)) / (1.0 + max(c.r, max(c.g, c.b)) * 0.25) : c; }
void main() {
  vec3 c = t(0.0, 0.0) * 0.125 + (t(-2.0, 2.0) + t(2.0, 2.0) + t(-2.0, -2.0) + t(2.0, -2.0)) * 0.03125
    + (t(0.0, 2.0) + t(-2.0, 0.0) + t(2.0, 0.0) + t(0.0, -2.0)) * 0.0625 + (t(-1.0, 1.0) + t(1.0, 1.0) + t(-1.0, -1.0) + t(1.0, -1.0)) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D src; uniform vec2 size;
void main() {
  vec2 p = 1.0 / size; vec3 c = texture2D(src, vUv).rgb * 4.0;
  c += (texture2D(src, vUv + vec2(p.x, 0.0)).rgb + texture2D(src, vUv - vec2(p.x, 0.0)).rgb + texture2D(src, vUv + vec2(0.0, p.y)).rgb + texture2D(src, vUv - vec2(0.0, p.y)).rgb) * 2.0;
  c += texture2D(src, vUv + p).rgb + texture2D(src, vUv - p).rgb + texture2D(src, vUv + vec2(p.x, -p.y)).rgb + texture2D(src, vUv + vec2(-p.x, p.y)).rgb;
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;
const GRADE = /* glsl */`
#include <common>
#include <tonemapping_pars_fragment>
varying vec2 vUv; uniform sampler2D src, glow; uniform vec2 size; uniform float bloom, sharp, time, vignette;
vec3 look(vec2 uv) {
  vec3 c = AgXToneMapping(max(texture2D(src, uv).rgb + texture2D(glow, uv).rgb * bloom, 0.0));
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.22);           // AgX is soft: give back colour and contrast
  return clamp(mix(c, c * c * (3.0 - 2.0 * c), 0.72) * 1.03 - 0.012, 0.0, 1.0);
}
void main() {
  vec2 p = 1.0 / size; vec3 c = look(vUv);
  if (sharp > 0.0) {
    vec3 a = look(vUv + vec2(p.x, 0.0)), b = look(vUv - vec2(p.x, 0.0)), d = look(vUv + vec2(0.0, p.y)), e = look(vUv - vec2(0.0, p.y));
    vec3 lo = min(c, min(min(a, b), min(d, e))), hi = max(c, max(max(a, b), max(d, e)));
    vec3 w = -sqrt(clamp(min(lo, 1.0 - hi) / max(hi, 1e-3), 0.0, 1.0)) * sharp;
    c = clamp((c + (a + b + d + e) * w) / (1.0 + 4.0 * w), 0.0, 1.0);
  }
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * vignette;
  c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Frame {
  constructor(renderer, { samples = 4, ao = true } = {}) {
    this.r = renderer; this.useAo = ao;
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.depth = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) });
    this.hdr = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
    const rg = { ...half, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.ao = [new THREE.WebGLRenderTarget(1, 1, rg), new THREE.WebGLRenderTarget(1, 1, rg)];
    this.mips = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(1, 1, half));
    this.depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
    const v2 = () => ({ value: new THREE.Vector2() }), tx = (value = null) => ({ value });
    this.pAo = pass(AO, { depth: tx(this.depth.depthTexture), nearFar: U.nearFar, size: v2(), lens: v2(), reach: { value: 0.75 } });
    this.pBlur = pass(BLUR, { src: tx(this.ao[0].texture), size: v2() });
    this.pDown = pass(DOWN, { src: tx(), size: v2(), first: { value: 1 } });
    this.pUp = pass(UP, { src: tx(), size: v2() }); Object.assign(this.pUp.material, { blending: THREE.AdditiveBlending, transparent: true });
    this.pGrade = pass(GRADE, { src: tx(this.hdr.texture), glow: tx(this.mips[0].texture), size: v2(), bloom: { value: 0.035 }, sharp: { value: 0.12 }, time: { value: 0 }, vignette: { value: 0.28 }, toneMappingExposure: { value: 0.86 } });
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
  }

  /** Multisampling and contact shadows, changed while running. */
  quality({ samples, ao }) { this.useAo = ao; if (this.hdr.samples !== samples) { this.hdr.dispose(); this.hdr.samples = samples; } }

  size(w, h) {
    this.depth.setSize(w, h); this.hdr.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    for (const t of this.ao) t.setSize(hw, hh);
    U.aoSize.value.set(hw, hh); this.pAo.material.uniforms.size.value.set(hw, hh); this.pBlur.material.uniforms.size.value.set(hw, hh);
    this.mips.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    this.pGrade.material.uniforms.size.value.set(w, h);
  }

  render(scene, camera, over) {
    const r = this.r;
    U.nearFar.value.set(camera.near, camera.far);
    const t = Math.tan(camera.fov * Math.PI / 360);
    this.pAo.material.uniforms.lens.value.set(t * camera.aspect, t);
    camera.layers.set(0);
    if (this.useAo) {
      const bg = scene.background;
      scene.overrideMaterial = this.depthOnly; scene.background = null;
      r.setRenderTarget(this.depth); r.clear(); r.render(scene, camera);
      scene.overrideMaterial = null; scene.background = bg;
      r.setRenderTarget(this.ao[0]); this.pAo.render(r);
      r.setRenderTarget(this.ao[1]); this.pBlur.render(r);
      U.aoMap.value = this.ao[1].texture;
    } else U.aoMap.value = this.white;
    camera.layers.enable(1);
    r.setRenderTarget(this.hdr); r.clear(); r.render(scene, camera);
    if (over) {
      const who = U.whoMatrix.value.clone(); U.whoMatrix.value.makeTranslation(9, 9, 9);      // your own body must not shade your own rifle
      r.clearDepth(); r.render(over.scene, over.camera); U.whoMatrix.value.copy(who);
    }
    let src = this.hdr; const d = this.pDown.material.uniforms, u = this.pUp.material.uniforms;
    this.mips.forEach((m, i) => { d.src.value = src.texture; d.size.value.set(src.width, src.height); d.first.value = i ? 0 : 1; r.setRenderTarget(m); this.pDown.render(r); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { u.src.value = this.mips[i].texture; u.size.value.set(this.mips[i].width, this.mips[i].height); r.setRenderTarget(this.mips[i - 1]); this.pUp.render(r); }
    r.setRenderTarget(null);
    const g = this.pGrade.material.uniforms; g.time.value = (g.time.value + 0.618) % 10;
    this.pGrade.render(r);
  }
}
