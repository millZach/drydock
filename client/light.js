// Daylight. The sun is real time with one very large shadow map of the map, drawn once, plus a small one for
// players, drawn every frame. Everything else (sky and bounced light) is a baked 3D grid from tools/bake.mjs,
// so walls, players and the rifle in your hands are all lit by the same data.
import * as THREE from 'three';

/** Where the sun is. Everything here belongs to the map on the screen: Daylight.set(). */
export const SUN = new THREE.Vector3(0, 1, 0);
const half = THREE.DataUtils.toHalfFloat;

/** Shared by every material. Values are filled in as things load. */
export const U = {
  volR: { value: null }, volG: { value: null }, volB: { value: null }, volS: { value: null },
  volMin: { value: new THREE.Vector3() }, volSize: { value: new THREE.Vector3(1, 1, 1) }, volStep: { value: 0.5 },
  sunDepth: { value: null }, sunBlock: { value: null }, sunMatrix: { value: new THREE.Matrix4() }, sunSpan: { value: new THREE.Vector3(1, 1, 1) },
  whoDepth: { value: null }, whoMatrix: { value: new THREE.Matrix4() }, yardDepth: { value: null }, yardMatrix: { value: new THREE.Matrix4().makeTranslation(9, 9, 9) },
  whoSpan: { value: new THREE.Vector3(1, 1, 1) }, time: { value: 0 },
  aoMap: { value: null }, aoSize: { value: new THREE.Vector2(1, 1) }, nearFar: { value: new THREE.Vector2(0.05, 1000) },
  skyMap: { value: null }, skyInfo: { value: new THREE.Vector3(0, 1, 1) }, skyPower: { value: 1 }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() },
  sunDir: { value: SUN }, discDir: { value: new THREE.Vector3() }, sunColor: { value: new THREE.Color() },
};

export const LIGHT_GLSL = /* glsl */`
precision highp sampler3D; precision highp sampler2DShadow; precision highp sampler2DArray;
uniform sampler3D volR, volG, volB, volS;
uniform vec3 volMin, volSize, sunSpan, whoSpan, sunDir, horizon, ground, sunColor; uniform float volStep, skyPower;
uniform sampler2DShadow sunDepth, whoDepth, yardDepth; uniform sampler2D sunBlock, aoMap, skyMap;
uniform mat4 sunMatrix, whoMatrix, yardMatrix; uniform vec2 aoSize, nearFar; uniform vec3 skyInfo;

float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 vogel(int i, int n, float a) { float t = float(i) * 2.39996323 + a; return sqrt((float(i) + 0.5) / float(n)) * vec2(cos(t), sin(t)); }

// Shadow lookups give a zero gradient by hand: Direct3D warns about any other kind inside a loop.
/** How much of the sun reaches p: 0 in shadow, 1 in the light, with a wider blur the further away the thing casting it is. */
float sunVisible(vec3 p, vec3 n) {
  float slope = 1.0 - max(0.0, dot(n, sunDir));
  vec3 s = (sunMatrix * vec4(p + n * (0.012 + 0.03 * slope), 1.0)).xyz;
  float who = 1.0;
  vec3 w = (whoMatrix * vec4(p + n * 0.02, 1.0)).xyz;
  float a = grain(gl_FragCoord.xy) * 6.2831853;
  if (all(greaterThan(w, vec3(0.0))) && all(lessThan(w, vec3(1.0)))) {
    who = 0.0;
    for (int i = 0; i < 6; i++) who += textureGrad(whoDepth, vec3(w.xy + vogel(i, 6, a) * 0.03 / whoSpan.xy, w.z - 0.02 / whoSpan.z), vec2(0.0), vec2(0.0));
    who /= 6.0;
  }
  float lit = 0.0;
  if (any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) {
    vec3 y = (yardMatrix * vec4(p + n * 0.25, 1.0)).xyz; lit = 1.0;
    if (all(greaterThan(y, vec3(0.0))) && all(lessThan(y, vec3(1.0)))) {
      lit = 0.0;
      for (int i = 0; i < 6; i++) lit += textureGrad(yardDepth, vec3(y.xy + vogel(i, 6, a) * 0.0006, y.z - 0.0004), vec2(0.0), vec2(0.0));
      lit /= 6.0;
    }
  } else {
    // how far up is the thing in the way?
    float sum = 0.0, hit = 0.0;
    for (int i = 0; i < 6; i++) {
      float d = textureLod(sunBlock, s.xy + vogel(i, 6, a) * 0.09 / sunSpan.xy, 0.0).r;
      if (d < s.z - 0.0004) { sum += d; hit += 1.0; }
    }
    float gap = hit > 0.0 ? (s.z - sum / hit) * sunSpan.z : 0.0;
    vec2 r = vec2(clamp(gap * 0.0075, 0.011, 0.12)) / sunSpan.xy;
    for (int i = 0; i < 12; i++) lit += textureGrad(sunDepth, vec3(s.xy + vogel(i, 12, a) * r, s.z - 0.00008), vec2(0.0), vec2(0.0));
    lit /= 12.0;
  }
  return who * lit;
}

struct Ambient { vec3 irradiance; vec4 r, g, b, s; };
/** Light from sky and surroundings arriving at a surface. L1 spherical harmonics, Geomerics' non-linear fit. */
Ambient ambientAt(vec3 p, vec3 geo, vec3 n) {
  vec3 q = (p + geo * volStep * 0.62 - volMin) / volSize;
  Ambient a; a.r = texture(volR, q); a.g = texture(volG, q); a.b = texture(volB, q); a.s = texture(volS, q);
  // eyes adapt to deep shade; a fixed exposure does not. Lift it, so someone under the hull can be seen
  float lift = 1.0 + 0.055 / (dot(vec3(a.r.w, a.g.w, a.b.w), vec3(0.3, 0.5, 0.2)) + 0.022);
  a.r *= lift; a.g *= lift; a.b *= lift;
  vec3 l0 = max(vec3(a.r.w, a.g.w, a.b.w), 1e-4), len = vec3(length(a.r.xyz), length(a.g.xyz), length(a.b.xyz));
  vec3 c = 0.5 + 0.5 * clamp(vec3(dot(n, a.r.xyz), dot(n, a.g.xyz), dot(n, a.b.xyz)) / max(len, 1e-5), -1.0, 1.0);
  vec3 k = min(len / l0, 0.92), e = 1.0 + 2.0 * k, m = (1.0 - k) / (1.0 + k);
  a.irradiance = PI * l0 * (m + (1.0 - m) * (e + 1.0) * pow(c, e));
  // beyond the baked grid it is open: plain sky above, sunlit ground below
  vec3 far3 = max(volMin - p, p - volMin - volSize); float away = smoothstep(0.0, 3.0, max(far3.x, max(far3.y, far3.z)));
  if (away > 0.0) {
    vec3 s = horizon * skyPower * 0.95, g = ground;
    a.irradiance = mix(a.irradiance, PI * mix(g, s, 0.5 + 0.5 * n.y), away);
    a.r = mix(a.r, vec4(0.0, (s.r - g.r) * 0.25, 0.0, (s.r + g.r) * 0.5), away); a.g = mix(a.g, vec4(0.0, (s.g - g.g) * 0.25, 0.0, (s.g + g.g) * 0.5), away);
    a.b = mix(a.b, vec4(0.0, (s.b - g.b) * 0.25, 0.0, (s.b + g.b) * 0.5), away); a.s = mix(a.s, vec4(0.0, 0.25, 0.0, 0.5), away);
  }
  return a;
}
/** Screen-space contact shadow, taken from the nearest half-size pixels that lie on the same surface. */
float contact(float viewZ) {
  vec2 p = gl_FragCoord.xy * 0.5 - 0.5; ivec2 b = ivec2(floor(p)), hi = ivec2(aoSize) - 1; vec2 f = fract(p);
  float sum = 0.0, w = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    vec2 t = texelFetch(aoMap, clamp(b + o, ivec2(0), hi), 0).rg;
    float k = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y);
    k *= max(1e-3, 1.0 - abs(t.g - viewZ) / (0.02 * viewZ + 0.03));
    sum += t.r * k; w += k;
  }
  return sum / max(w, 1e-5);
}
vec3 skyColor(vec3 d) {
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5 + skyInfo.x, 0.5 - asin(clamp(d.y, -1.0, 1.0)) * 0.31830989);
  vec2 g = vec2(dFdx(uv.x), dFdy(uv.x)); g -= round(g);                  // no seam where the picture wraps
  vec3 c = textureGrad(skyMap, vec2(uv.x, min(uv.y / skyInfo.y, 0.996)), vec2(g.x, dFdx(uv.y)), vec2(g.y, dFdy(uv.y))).rgb;
  return mix(horizon, pow(c, vec3(2.4)) * skyInfo.z, smoothstep(0.004, 0.07, d.y)) * skyPower;
}
/** Air between the eye and the surface: thicker near the ground, warmer toward the sun. */
vec3 throughAir(vec3 c, vec3 eye, vec3 p) {
  vec3 v = p - eye; float d = length(v); v /= max(d, 1e-4);
  float h = 1.0 / 26.0, k = v.y * h, dens = 0.0011 * exp(-max(eye.y, 0.0) * h);
  float f = 1.0 - exp(-dens * (abs(k) > 1e-4 ? (1.0 - exp(-clamp(d * k, -20.0, 20.0))) / k : d));
  float s = max(0.0, dot(v, sunDir));
  return mix(c, horizon * skyPower * 1.05 + sunColor * 0.035 * pow(s, 6.0), f);
}
`;

const DIRECT = 'getDirectionalLightInfo( directionalLight, directLight );';
if (!THREE.ShaderChunk.lights_fragment_begin.includes(DIRECT)) throw new Error('three.js changed its light loop: update client/light.js');

/** Replaces three's environment lighting in a standard material with ours. Needs vWorld and geoWorld in the shader.
 * ao: true for screen-space contact shadow, false for none, or GLSL that gives it. */
export function lightFragment(src, { ao = true } = {}) {
  return src
    .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(DIRECT,
      `${DIRECT} directLight.color *= dot(geoWorld, sunDir) > -0.05 ? sunVisible(vWorld, geoWorld) : 0.0;`))
    .replace('#include <lights_fragment_maps>', /* glsl */`
      vec3 worldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      Ambient amb = ambientAt(vWorld, geoWorld, worldN);
      float touch = ${ao === true ? 'contact(vViewPosition.z)' : ao || '1.0'};
      // light bounced between close surfaces keeps some of their colour
      vec3 bounce = max(vec3(touch), ((touch * (2.0404 * diffuseColor.rgb - 0.3324) + (-4.7951 * diffuseColor.rgb + 0.6417)) * touch + (2.7552 * diffuseColor.rgb + 0.6903)) * touch);
      iblIrradiance += amb.irradiance * bounce;
      vec3 rv = reflect(-geometryViewDir, normal);
      rv = normalize((vec4(mix(rv, normal, pow4(material.roughness)), 0.0) * viewMatrix).xyz);
      float openSky = smoothstep(0.12, 0.62, amb.s.w + 3.0 * dot(amb.s.xyz, rv));
      vec3 mean = vec3(amb.r.w, amb.g.w, amb.b.w);
      vec3 nearBy = max(mean * 0.25, mean + 2.0 * vec3(dot(amb.r.xyz, rv), dot(amb.g.xyz, rv), dot(amb.b.xyz, rv)));
      vec3 farOff = textureLod(envMap, rv, roughnessToMip(material.roughness)).rgb * envMapIntensity;
      float glossAo = saturate(pow(dotNVms + touch, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + touch);
      radiance += mix(nearBy, farOff, openSky) * glossAo;`)
    .replace('#include <opaque_fragment>', 'outgoingLight = throughAir(outgoingLight, cameraPosition, vWorld);\n#include <opaque_fragment>')
    .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
}

/** Hooks an ordinary MeshStandardMaterial into the map's light. */
export function lit(material, opt) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vGeo;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vGeo = (vec4(normalize(transformedNormal), 0.0) * viewMatrix).xyz;`);
    s.fragmentShader = lightFragment(s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `varying vec3 vWorld; varying vec3 vGeo;\n${LIGHT_GLSL}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec3 geoWorld = normalize(vGeo) * faceDirection;'), opt);
  };
  material.customProgramCacheKey = () => `lit${opt?.ao === false ? 0 : 1}`;
  return material;
}

const TO_UNIT = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

const tex3 = (data, x, y, z) => {
  const t = new THREE.Data3DTexture(data, x, y, z);
  t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
};

/** Light with nothing around, for a map that has no baked light yet and for looking at single assets. */
export function openLight({ light, air }) {
  const flat = (v) => tex3(new Uint16Array(v.map(half)), 1, 1, 1), ground = 0.32;
  return { vol: [...air.horizon.map((h) => { const sky = h * light.sky * 0.9; return flat([0, (sky - ground) * 0.25, 0, (sky + ground) / 2]); }), flat([0, 0.25, 0, 0.5])], min: [-1e4, -1e4, -1e4], size: [2e4, 2e4, 2e4], step: 0.5 };
}

/** The baked grid: u32 header length, JSON, mean light as u16 square roots, then directions as signed bytes. `await rest()` comes between small pieces. */
export async function readLight(buf, rest) {
  const n = new Uint32Array(buf, 0, 1)[0], { res: [x, y, z], step, min, max } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), count = x * y * z, vol = [];
  const mean = new Uint16Array(buf, 4 + n, count * 4), dir = new Int8Array(buf, 4 + n + count * 8, count * 12);
  for (let c = 0; c < 4; c++) {
    const out = new Uint16Array(count * 4), top = c < 3 ? max : 1;
    for (let i = 0; i < count; i++) {
      if (i % 20000 === 0) await rest?.();
      const m = (mean[c * count + i] / 65535) ** 2 * top, d = (c * count + i) * 3;
      for (let j = 0; j < 3; j++) out[i * 4 + j] = half(dir[d + j] / 127 * m);
      out[i * 4 + 3] = half(m);
    }
    vol.push(tex3(out, x, y, z));
  }
  return { vol, min: min.map((v) => v - step / 2), size: [x, y, z].map((v) => v * step), step };
}

export class Daylight {
  constructor(renderer) {
    this.r = renderer;
    this.sun = new THREE.DirectionalLight();
    this.depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.cam = new THREE.OrthographicCamera(); this.whoCam = new THREE.OrthographicCamera(); this.whoCam.layers.set(3);
    this.who = this.target(4096, true); renderer.initRenderTarget(this.who); U.whoDepth.value = this.who.depthTexture; U.whoMatrix.value.makeTranslation(9, 9, 9);
    this.yard = this.target(4096, true); renderer.initRenderTarget(this.yard); U.yardDepth.value = this.yard.depthTexture;
  }

  /** The sun, the air and the light in between, of one map (lookOf in place.js, and openLight or readLight). */
  set({ light: { sun, power, color, sky, skyMax, ground = [0.34, 0.32, 0.29], disc }, air }, { vol, min, size, step }) {
    SUN.set(...sun).normalize(); this.sun.position.copy(SUN); this.sun.color.fromArray(color); this.sun.intensity = power; U.sunColor.value.fromArray(color).multiplyScalar(power);
    // what is seen of it stands where the photograph has it, which may be lower than where the light comes from
    const up = disc === undefined ? Math.asin(SUN.y) : disc * Math.PI / 180, out = Math.cos(up) / Math.hypot(SUN.x, SUN.z); U.discDir.value.set(SUN.x * out, Math.sin(up), SUN.z * out);
    U.skyInfo.value.set(air.turn, air.rows, skyMax); U.skyPower.value = sky; U.horizon.value.fromArray(air.horizon); U.ground.value.fromArray(ground);
    [U.volR.value, U.volG.value, U.volB.value, U.volS.value] = this.vol = vol; U.volMin.value.fromArray(min); U.volSize.value.fromArray(size); U.volStep.value = step;
  }

  /** Off the graphics card. */
  clear() { for (const t of [...(this.vol ?? []), U.skyMap.value, this.env]) t?.dispose(); this.vol = this.env = U.skyMap.value = null; }

  target(n, compare) {
    const t = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(n, n, THREE.UnsignedIntType) });
    if (compare) { t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter; }
    return t;
  }

  /** The picture of the sky, and what shiny things reflect. */
  async sky(scene, file) {
    const m = U.skyMap.value = new THREE.Texture(await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    m.wrapS = THREE.RepeatWrapping; m.colorSpace = THREE.NoColorSpace; m.flipY = false; m.generateMipmaps = true; m.minFilter = THREE.LinearMipmapLinearFilter; m.anisotropy = 4; m.needsUpdate = true;
    // reflections: the same sky, with the average colour of the surroundings below the horizon
    const box = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(5, 64, 32), this.dome('d.y > 0.0 ? skyColor(d) : mix(horizon * skyPower, ground, min(1.0, -d.y * 6.0))'));
    box.add(dome);
    const gen = new THREE.PMREMGenerator(this.r);
    this.env = gen.fromScene(box, 0, 0.1, 20); scene.environment = this.env.texture;
    gen.dispose(); dome.geometry.dispose(); dome.material.dispose();
  }

  dome(color) {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: U,
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }',
      fragmentShader: `#include <common>\n${LIGHT_GLSL} uniform vec3 discDir; varying vec3 vD; void main() { vec3 d = normalize(vD); gl_FragColor = vec4(${color}, 1.0); }`,
    });
  }

  /** Draw the map's shadow once. near is the box players can see well, far the one for everything round it, people the one they move in. */
  castStatic(scene, { near, far, people }, size) {
    const cam = this.cam;
    this.fit(people, this.whoCam);
    const w = this.whoCam; U.whoSpan.value.set(w.right - w.left, w.top - w.bottom, w.far - w.near);
    const yard = this.fit(far);
    this.draw(scene, yard, this.yard); U.yardMatrix.value.multiplyMatrices(TO_UNIT, yard.projectionMatrix).multiply(yard.matrixWorldInverse);
    this.fit(near);
    this.big ??= this.target(Math.min(size, this.r.capabilities.maxTextureSize), true); this.small ??= this.target(1024, false);
    this.draw(scene, cam, this.big); this.draw(scene, cam, this.small);
    U.sunDepth.value = this.big.depthTexture; U.sunBlock.value = this.small.depthTexture;
    U.sunMatrix.value.multiplyMatrices(TO_UNIT, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    U.sunSpan.value.set(cam.right - cam.left, cam.top - cam.bottom, cam.far - cam.near);
  }

  /** Point the sun's camera at a box and wrap it tightly. */
  fit(box, cam = this.cam) {
    cam.position.copy(SUN); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const inv = cam.matrixWorld.clone().invert(), b = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) b.expandByPoint(v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv));
    Object.assign(cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: -b.max.z - 40, far: -b.min.z + 1 });
    cam.updateProjectionMatrix();
    return cam;
  }

  /** Draw the shadows of everyone: whatever is on layer 3. */
  castPlayers(scene, any) {
    if (!any) { U.whoMatrix.value.makeTranslation(9, 9, 9); return; }
    const c = this.whoCam;
    this.draw(scene, c, this.who);
    U.whoMatrix.value.multiplyMatrices(TO_UNIT, c.projectionMatrix).multiply(c.matrixWorldInverse);
  }

  draw(scene, cam, target) {
    const r = this.r, was = r.getRenderTarget(), bg = scene.background, env = scene.environment;
    scene.overrideMaterial = this.depthOnly; scene.background = null; scene.environment = null;
    r.setRenderTarget(target); r.clear(); r.render(scene, cam); r.setRenderTarget(was);
    scene.overrideMaterial = null; scene.background = bg; scene.environment = env;
  }
}
