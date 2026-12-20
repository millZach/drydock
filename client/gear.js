// The material for things you hold and wear, seen from centimetres away. No scans: fine grain, weave and wear are
// computed in the object's own space, so they stay sharp at any distance and cost no texture memory.
// Crevice shading comes baked in the vertices (art/export.py, openness).
import * as THREE from 'three';
import TABLE from './materials.json';
import { LIGHT_GLSL, U, lightFragment } from './light.js';
import { MOST as FIRST, maps } from './surface.js';
import { FLASH } from './optics.js';

const KINDS = ['plain', 'brushed', 'weave', 'stipple', 'leather', 'lens'];
const rows = Object.values(TABLE.gear), px = new Float32Array(rows.length * 16), c = new THREE.Color(), w = new THREE.Color();
rows.forEach((m, i) => { c.set(m.color); w.set(m.worn); px.set([c.r, c.g, c.b, m.rough, m.metal, m.bump, m.scale, KINDS.indexOf(m.kind), w.r, w.g, w.b, m.wornRough, m.wornMetal, m.wear, m.dirt, m.camo ?? 0], i * 16); });
const finish = { value: new THREE.DataTexture(px, 4, rows.length, THREE.RGBAFormat, THREE.FloatType) }; finish.value.needsUpdate = true;

const VERTEX = /* glsl */`
attribute vec2 kind; attribute vec2 oct; attribute vec4 data;
varying vec3 vWorld, vLocal, vGeo, vOwn; varying vec3 vAge; varying mat3 vRot; flat varying ivec3 vKind;
#ifdef DECAL
attribute vec2 cell; varying vec2 vCell;
#endif
`;
const FRAGMENT = /* glsl */`
varying vec3 vWorld, vLocal, vGeo, vOwn; varying vec3 vAge; varying mat3 vRot; flat varying ivec3 vKind;
uniform highp sampler2D finish; uniform highp sampler3D noise3;
#ifdef DECAL
varying vec2 vCell; uniform sampler2D atlas;
#endif
${LIGHT_GLSL}
float height(vec3 p, int kind, float s) {
  vec2 q = (vKind.y == 0 ? p.zy : vKind.y == 1 ? p.xz : p.xy) * s;
  vec2 n = texture(noise3, p * s / 16.0).rg; float h = n.g;
  if (kind == 2) { vec2 a = abs(sin(q * 3.14159)); h = mix(a.x, a.y, step(0.5, fract((floor(q.x) + floor(q.y)) * 0.5))) * 0.8 + n.r * 0.4; }
  else if (kind == 3) h = smoothstep(0.42, 0.62, n.r);
  else if (kind == 4) h = 1.0 - abs(n.r * 2.0 - 1.0) * 2.2 + n.g * 0.35;
  return h;
}
`;
const SURFACE = /* glsl */`
  vec4 m0 = texelFetch(finish, ivec2(0, vKind.x), 0), m1 = texelFetch(finish, ivec2(1, vKind.x), 0), m2 = texelFetch(finish, ivec2(2, vKind.x), 0), m3 = texelFetch(finish, ivec2(3, vKind.x), 0);
  vec3 geoWorld = normalize(vGeo) * faceDirection, own = normalize(vOwn); int look = int(m1.w); float sky = vAge.z;
  vec3 shift = vec3(float(vKind.z) * 0.137);                          // no two parts share a scratch
  vec2 big = texture(noise3, vLocal * 7.0 + shift).rg, mid = texture(noise3, vLocal * 38.0 + shift).rg, small = texture(noise3, vLocal * 210.0).rg;
  vec3 skin = m0.rgb * (0.88 + 0.24 * big.r) * (0.94 + 0.12 * small.g); float rough = m0.a + (mid.g - 0.5) * 0.14 + (big.g - 0.5) * 0.10, metal = m1.x;
  if (look == 1) { float line = texture(noise3, vLocal * vec3(260.0, 260.0, 9.0)).r; rough += (line - 0.5) * 0.22; skin *= 0.9 + 0.2 * line; }
  if (look == 2) { float n = texture(noise3, vLocal * 120.0).r; skin *= 0.82 + 0.36 * n; }
  if (m3.w > 0.0) {                                                   // printed cloth: tan running into green, wide brown and olive shapes, thin dark and pale ones
    vec3 cp = vLocal * vec3(1.0, 2.1, 1.0); cp += (texture(noise3, cp * 2.2).rgr - 0.5) * 0.11;
    vec2 wide = texture(noise3, cp * 0.55 + 0.21).rg, mark = texture(noise3, cp * 1.05 + 0.63).rg, thin = texture(noise3, cp * vec3(1.5, 2.3, 1.5) + 0.4).rg;
    skin = mix(skin, skin * vec3(0.70, 0.80, 0.60), smoothstep(0.42, 0.58, wide.r) * m3.w);
    skin = mix(skin, skin * vec3(0.64, 0.53, 0.42), smoothstep(0.555, 0.575, mark.r) * m3.w); skin = mix(skin, m0.rgb * vec3(0.42, 0.50, 0.33), smoothstep(0.575, 0.595, mark.g) * m3.w);
    skin = mix(skin, m0.rgb * vec3(0.22, 0.19, 0.16), smoothstep(0.635, 0.65, thin.r) * m3.w); skin = mix(skin, m0.rgb * vec3(1.30, 1.28, 1.24), smoothstep(0.625, 0.64, thin.g) * m3.w);
  }
  // edges first, then long scratches, down to what is underneath
  float chip = vAge.x * 0.62 + mid.r * 0.55 + small.r * 0.25 + (big.g - 0.5) * 0.5;
  vec3 slant = vec3(vLocal.x + vLocal.z * 0.12, vLocal.y - vLocal.z * 0.17, vLocal.z * 0.06);
  float scratch = smoothstep(0.71, 0.77, texture(noise3, slant * vec3(300.0, 300.0, 90.0) + shift).r) * smoothstep(0.60, 0.70, texture(noise3, slant * vec3(52.0, 52.0, 190.0) + shift * 1.7).g);
  float bare = clamp(smoothstep(1.16 - m3.y * 0.62, (look == 2 ? 1.55 : 1.22) - m3.y * 0.62, chip) + scratch * 0.5 * step(0.35, m3.y), 0.0, 1.0) * smoothstep(0.35, 0.75, sky + vAge.x * 0.3);
  skin = mix(skin, m2.rgb * (0.85 + 0.3 * small.r), bare); rough = mix(rough, m2.a + (small.g - 0.5) * 0.2, bare); metal = mix(metal, m3.x, bare);
#ifdef DECAL
  vec4 mark = texture2D(atlas, vCell); skin = mark.rgb; metal = 0.0; rough = 0.6; diffuseColor.a = mark.a * (1.0 - bare) * smoothstep(0.22, 0.4, mid.r * 0.6 + small.g * 0.4);
#endif
  // dust and old oil stay where nothing rubs
  float grub = clamp((1.0 - sky) * 1.5 + (big.r - 0.5) * 0.7 * vAge.y, 0.0, 1.0) * m3.z * (0.35 + vAge.y);
  skin = mix(skin, metal > 0.5 ? vec3(0.045, 0.038, 0.030) : vec3(0.105, 0.092, 0.074), clamp(grub, 0.0, 0.8)); rough = mix(rough, 0.82, clamp(grub, 0.0, 0.85)); metal *= 1.0 - clamp(grub, 0.0, 0.8);
  if (look == 5) { skin = m0.rgb; rough = m0.a + smoothstep(0.55, 0.8, mid.r) * 0.05; metal = 1.0; }
  rough = clamp(rough, 0.03, 1.0);
  diffuseColor.rgb = skin;
`;
const NORMAL = /* glsl */`
  float fine = length(fwidth(vLocal)) * m1.z / 16.0 * (look == 2 ? 16.0 : 6.0), amp = m1.y * smoothstep(1.2, 0.25, fine) * (1.0 - bare * 0.6);
  vec3 bent = own;
  if (amp > 0.004) {
    float e = 0.16 / m1.z * (look == 2 ? 1.0 : 4.0), h0 = height(vLocal, look, m1.z);
    vec3 g = vec3(height(vLocal + vec3(e, 0.0, 0.0), look, m1.z), height(vLocal + vec3(0.0, e, 0.0), look, m1.z), height(vLocal + vec3(0.0, 0.0, e), look, m1.z)) - h0;
    bent = normalize(own - (g - own * dot(g, own)) * amp);
  }
  normal = normalize((viewMatrix * vec4(normalize(vRot * bent) * faceDirection, 0.0)).xyz);
`;

/** flash: a uniform with where your own muzzle is and how bright it burns. ao: GLSL for extra contact shadow on top of the baked crevices, or nothing. */
export function gearMaterial({ decal = false, contact = false, flash = null } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ transparent: decal, depthWrite: !decal, polygonOffset: decal, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  if (decal) m.defines = { ...m.defines, DECAL: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { finish, noise3: maps.noise3, atlas: maps.atlas });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`)
      .replace('#include <beginnormal_vertex>', `
        vec3 objectNormal = vec3(oct, 1.0 - abs(oct.x) - abs(oct.y));
        if (objectNormal.z < 0.0) objectNormal.xy = (1.0 - abs(objectNormal.yx)) * vec2(objectNormal.x >= 0.0 ? 1.0 : -1.0, objectNormal.y >= 0.0 ? 1.0 : -1.0);
        objectNormal = normalize(objectNormal); vOwn = objectNormal;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vLocal = position;
        vRot = mat3(modelMatrix);
        #ifdef USE_SKINNING
        vRot = vRot * mat3(bindMatrixInverse * (skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * bindMatrix);
        #endif
        vGeo = (vec4(normalize(transformedNormal), 0.0) * viewMatrix).xyz;
        vAge = data.yzw / 255.0; vKind = ivec3(int(kind.x) - ${FIRST}, int(kind.y), int(data.x));
        #ifdef DECAL
        vCell = cell;
        #endif`);
    s.fragmentShader = lightFragment(s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', FRAGMENT)
      .replace('#include <map_fragment>', `float faceDirection = gl_FrontFacing ? 1.0 : -1.0;\n${SURFACE}`)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', ''))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', NORMAL), { ao: contact ? 'sky * contact(vViewPosition.z)' : 'sky' })
      .replace('sunVisible(vWorld, geoWorld) : 0.0', 'sunVisible(vWorld, geoWorld) * smoothstep(0.05, 0.6, sky) : 0.0');
    if (flash) { s.uniforms.flash = flash; s.fragmentShader = `uniform vec4 flash;\n${s.fragmentShader.replace('#include <opaque_fragment>', `${FLASH}\n#include <opaque_fragment>`)}`; }
  };
  m.customProgramCacheKey = () => `gear${decal ? 1 : 0}${contact ? 1 : 0}${flash ? 1 : 0}`;
  return m;
}
