// The one material every modeled thing in a map uses. A surface is two scans (paint over rust, worn concrete over
// dirt) mixed by noise, edge wear and age; which two, and how much, comes from client/maps/<id>.json through a small table.
import * as THREE from 'three';
import { LIGHT_GLSL, U, lightFragment } from './light.js';
import { FILES } from './files.js';

/** The most materials a map can have. What is held or worn (gear.js) has the numbers after these, in models that are already built: never change it. */
export const MOST = 28;

/** What the materials read. The map on the screen puts its own in here. */
export const maps = { colorMap: { value: null }, shapeMap: { value: null }, table: { value: null }, noise3: { value: null }, atlas: { value: null } };

function makeTable({ sets, materials, means }) {
  const names = Object.keys(sets), all = Object.values(materials), rows = MOST + names.length, W = 5 * 4, px = new Float32Array(rows * W), c = new THREE.Color();
  if (all.length > MOST) throw new Error(`${all.length} materials, and a map can have ${MOST}`);
  all.forEach((m, i) => {
    const base = names.indexOf(m.base), under = names.indexOf(m.under);
    c.set(m.tint);
    px.set([c.r, c.g, c.b, m.keep, m.rust, m.wear ?? 0, m.streak ?? 0, m.rough ?? -1, m.metal, m.wet ?? 0, m.tide ?? 0, means[m.base].rough, base, under, 1 / sets[m.base], 1 / sets[m.under], m.thin ?? 0, m.glow ?? 0, m.roam ?? 0, m.vary ?? 0], i * W);
  });
  names.forEach((s, i) => px.set(means[s].mean, (MOST + i) * W));     // average colour of each scan, below the materials
  const t = new THREE.DataTexture(px, W / 4, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  return t;
}

/** Tiling 3D noise: several octaves in r and, unrelated, in g. Mean 0.5, most values within 0.2 to 0.8. */
export function loadNoise(n = 64) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = new Uint8Array(n ** 3 * 2);
  for (let c = 0; c < 2; c++) {
    const sum = new Float32Array(n ** 3); let amp = 1;
    for (const f of [4, 8, 16, 32]) {
      const g = Float32Array.from({ length: f ** 3 }, rnd), s = f / n;
      const ax = Array.from({ length: n }, (_, i) => { const v = i * s, a = Math.floor(v), t = v - a; return [a, (a + 1) % f, t * t * (3 - 2 * t)]; });
      const at = (i, j, k) => g[i + f * (j + f * k)], mix = (a, b, t) => a + (b - a) * t;
      for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o++) {
        const [x0, x1, tx] = ax[x], [y0, y1, ty] = ax[y], [z0, z1, tz] = ax[z];
        sum[o] += amp * mix(mix(mix(at(x0, y0, z0), at(x1, y0, z0), tx), mix(at(x0, y1, z0), at(x1, y1, z0), tx), ty), mix(mix(at(x0, y0, z1), at(x1, y0, z1), tx), mix(at(x0, y1, z1), at(x1, y1, z1), tx), ty), tz);
      }
      amp *= 0.55;
    }
    const m = sum.reduce((a, b) => a + b) / sum.length, sd = Math.sqrt(sum.reduce((a, b) => a + (b - m) ** 2, 0) / sum.length);
    for (let i = 0; i < sum.length; i++) out[i * 2 + c] = Math.max(0, Math.min(255, Math.round((0.5 + (sum[i] - m) / sd * 0.16) * 255)));
  }
  const t = maps.noise3.value = new THREE.Data3DTexture(out, n, n, n);
  t.format = THREE.RGFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
}

const picture = (blob) => createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });

/**
 * The scans of one map, as two texture arrays, colour and shape. A map starts with the half-size ones, a quarter of the
 * download. With `full` there is room above them for the real ones, which sharpen() brings while the player is already playing.
 * `file(path)` gives a file's contents.
 */
export class Scans {
  constructor(look, full) { this.sets = Object.keys(look.sets); this.full = full; this.on = null; if (this.sets.length) this.table = makeTable(look); }

  files(end) { return this.sets.flatMap((s) => [`textures/${s}-c${end}`, `textures/${s}-n${end}`]); }
  layers(end) { return this.files(end).map((f, i) => [f, this.on[i % 2], i >> 1]); }

  async show(renderer, file) {
    if (!this.sets.length) return;
    const gl = renderer.getContext(), { full } = this, n = full ? 2048 : 1024, level = full ? 1 : 0;
    this.on = [THREE.SRGBColorSpace, THREE.NoColorSpace].map((space) => {
      const t = new THREE.DataArrayTexture(null, n, n, this.sets.length);
      t.format = THREE.RGBAFormat; t.colorSpace = space; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      t.generateMipmaps = true; t.needsUpdate = true; t.source.dataReady = false;   // allocate now, fill layer by layer
      renderer.initTexture(t);
      // the first write to a level makes the driver blank all of it, most of a second for the big one: have that now, while files are on their way
      if (full) bound(renderer, t, () => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_BASE_LEVEL, 1); });
      return t;
    });
    maps.table.value = this.table; [maps.colorMap.value, maps.shapeMap.value] = this.on;
    await Promise.all(this.layers('.1k.avif').map(async ([f, t, layer]) => { const bmp = await picture(await file(f)); put(renderer, t, level, layer, bmp, 0, 1024); bmp.close(); }));
    for (const t of this.on) bound(renderer, t, () => gl.generateMipmap(gl.TEXTURE_2D_ARRAY));
  }

  /** The full-size scans, a strip at a time, then switched on all at once. `free` resolves when there is time for a little work. */
  async sharpen(renderer, file, free = () => {}) {
    const gl = renderer.getContext(), { on } = this, todo = on ? this.layers('.avif') : [], STRIP = 256;
    await Promise.all([0, 1, 2].map(async () => {
      while (todo.length) {
        const [f, t, layer] = todo.shift(); await free(); const bmp = await picture(await file(f));
        for (let y = 0; y < bmp.height; y += STRIP) { await free(); if (this.on !== on) todo.length = 0; else put(renderer, t, 0, layer, bmp, y, STRIP); }
        bmp.close();
      }
    }));
    if (this.on !== on) return false;                                  // another map took its place meanwhile
    for (const t of on ?? []) bound(renderer, t, () => gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_BASE_LEVEL, 0));
    return true;
  }

  hide() { for (const t of this.on ?? []) t.dispose(); this.table?.dispose(); this.on = null; }
}

function bound(renderer, t, work) {
  const gl = renderer.getContext(), { state } = renderer;
  state.activeTexture(gl.TEXTURE0); state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture); work(gl); state.unbindTexture();
}

/** Rows y to y + rows of a picture into one layer. */
function put(renderer, t, level, layer, bmp, y, rows) {
  bound(renderer, t, (gl) => {
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, y, layer, bmp.width, rows, 1, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  });
}

export async function loadAtlas(renderer) {
  const res = await fetch(`${FILES}textures/marks.webp`);
  if (!res.ok || !/image/.test(res.headers.get('content-type') ?? '')) return;
  const t = maps.atlas.value = new THREE.Texture(await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
}

const VERTEX = /* glsl */`
attribute vec2 kind; attribute vec2 oct; attribute vec4 data;
varying vec3 vWorld, vLocal; varying vec3 vGeo, vOwn; varying vec2 vAge; flat varying ivec3 vKind;
#ifdef DECAL
attribute vec2 cell; varying vec2 vCell;
#endif
`;
const FRAGMENT = /* glsl */`
varying vec3 vWorld, vLocal; varying vec3 vGeo, vOwn; varying vec2 vAge; flat varying ivec3 vKind;
uniform mat3 normalMatrix; uniform highp sampler2DArray colorMap, shapeMap; uniform highp sampler2D table; uniform highp sampler3D noise3;
#ifdef DECAL
varying vec2 vCell; uniform sampler2D atlas;
#endif
${LIGHT_GLSL}
`;
const SURFACE = /* glsl */`
  vec4 m0 = texelFetch(table, ivec2(0, vKind.x), 0), m1 = texelFetch(table, ivec2(1, vKind.x), 0), m2 = texelFetch(table, ivec2(2, vKind.x), 0), m3 = texelFetch(table, ivec2(3, vKind.x), 0), m4 = texelFetch(table, ivec2(4, vKind.x), 0);
  vec3 geoWorld = normalize(vGeo), own = normalize(vOwn);
  if (m4.x > 0.0 && dot(geoWorld, cameraPosition - vWorld) < 0.0) { geoWorld = -geoWorld; own = -own; }      // leaves and cloth are drawn from both sides
  vec2 uv = vKind.y == 0 ? vLocal.zy : vKind.y == 1 ? vLocal.xz : vLocal.xy;
  uv += fract(float(vKind.z) * vec2(0.618034, 0.754878)) * 7.0; uv.y = -uv.y;
  vec3 ua = vec3(uv * m3.z, m3.x), ub = vec3(uv * m3.w, m3.y);
  vec3 ca = texture(colorMap, ua).rgb, sa = texture(shapeMap, ua).rgb; vec2 bx = dFdx(ub.xy), by = dFdy(ub.xy);
  vec3 ma = texelFetch(table, ivec2(0, ${MOST} + int(m3.x)), 0).rgb, mb = texelFetch(table, ivec2(0, ${MOST} + int(m3.y)), 0).rgb;
  float la = luminance(ca) / luminance(ma);
  // seen small, a scan's blotches repeat visibly: let them fade into the average
  float lod = 11.0 + log2(max(max(length(dFdx(ua.xy)), length(dFdy(ua.xy))), 1e-6));
  la = mix(la, 1.0, smoothstep(4.0, 6.2, lod)); ca = mix(ca, ma, smoothstep(4.5, 7.0, lod) * 0.8);

  // noise lives in the thing's own space, so it stays put when the thing moves
  vec3 here = vLocal, fall = vLocal;
  if (m4.z > 0.0) {                                              // long plain walls: cut the noise at a slant, or it comes back every 2.3 m
    vec3 own3 = fract(float(vKind.z) * vec3(0.618034, 0.754878, 0.569840)) * 9.0;
    here = mat3(0.73118, -0.58156, -0.3566, 0.4141, 0.79378, -0.44547, 0.54213, 0.17804, 0.82122) * vLocal + own3;
    fall = vec3(dot(vLocal.xz, vec2(0.829, 0.559)), vLocal.y, dot(vLocal.xz, vec2(-0.559, 0.829))) + own3;
  }
  vec2 nBig = texture(noise3, here / 9.0).rg, nMid = texture(noise3, here / 2.3 + 0.37).rg, nFine = texture(noise3, here / 0.55 + 0.71).rg;
  float n = nBig.r * 0.35 + nMid.g * 0.45 + nFine.r * 0.35 - 0.075;
  float side = 1.0 - abs(own.y), grime = vAge.y, wear = vAge.x;
  float run = texture(noise3, vec3(fall.x, fall.y * 0.055, fall.z) / 1.5).g * 0.65 + texture(noise3, vec3(fall.x, fall.y * 0.04, fall.z) / 0.42 + 0.2).r * 0.35;
  float age = m1.x * (0.3 + 1.15 * grime) + wear * m1.y * (0.35 + 0.9 * nMid.r) + side * m1.z * (run - 0.46) * 1.5;
  float edge = n + age + (la - 1.0) * 0.1 - 0.94;
  float gone = clamp(edge * 14.0, 0.0, 1.0);                    // top layer worn through
  float halo = smoothstep(-0.16, 0.02, edge);                    // staining around it
  vec3 cb = mb, sb = vec3(0.5);                                  // what is underneath is only looked up where it shows
  if (gone > 0.0) { cb = textureGrad(colorMap, ub, bx, by).rgb; sb = textureGrad(shapeMap, ub, bx, by).rgb; }

  // every leaf, tile and pane a little different from the next
  vec3 odd = fract(float(vKind.z) * vec3(0.618034, 0.754878, 0.569840)) - 0.5, tone = mix(vec3(1.0), max(vec3(0.1), 1.0 + odd.x * 1.1 + odd.y * vec3(0.55, 0.1, -0.5)), m4.w);
  vec3 top = mix(m0.rgb * pow(clamp(la, 0.05, 4.0), 0.75), ca, m0.a) * tone;
  top *= 0.86 + 0.28 * nBig.g;                                   // nothing big is one even colour
  if (m4.z > 0.0) top *= mix(vec3(1.0), vec3(0.58, 0.53, 0.45), smoothstep(0.4, 1.0, grime) * smoothstep(0.36, 0.6, run) * side * 0.8);      // what rain washes down a wall
  vec3 stain = mb / max(max(mb.r, mb.g), mb.b);
  top *= mix(vec3(1.0), stain * 0.9, halo * 0.62);
  float rough = m1.w < 0.0 ? sa.b : clamp(m1.w + (sa.b - m2.w) * 0.9 + (nMid.r - 0.5) * 0.16 + halo * 0.14, 0.05, 1.0);
  vec3 bump = mix(vec3(sa.xy, 0.0), vec3(sb.xy, 0.0), gone) * 2.0 - 1.0;
  float metal = m2.x * (1.0 - gone);
#ifdef DECAL
  vec4 mark = texture2D(atlas, vCell);
  top = mark.rgb * (0.86 + 0.28 * nBig.g) * mix(vec3(1.0), stain * 0.9, halo * 0.62) * mix(1.0, pow(clamp(la, 0.05, 4.0), 0.75), 0.6);
  diffuseColor.a = mark.a * (1.0 - gone) * (1.0 - 0.7 * smoothstep(0.15, 0.6, grime) * smoothstep(0.62, 0.86, nFine.g * 0.6 + n * 0.5 + grime * 0.12 - 0.05));
  metal = 0.0; rough = max(rough, 0.5); gone = 0.0;
#endif
  vec3 skin = mix(top, cb * (0.8 + 0.4 * nMid.g), gone);
  rough = mix(rough, sb.b, gone);

  // dust settles on top of things and gets kicked up near the ground
  float low = exp(-max(vWorld.y, 0.0) * 2.6) * side, dust = clamp((max(own.y, 0.0) * 0.35 * grime + low * 0.55) * smoothstep(0.3, 0.75, nMid.r * 0.6 + nFine.g * 0.4), 0.0, 1.0);
  skin = mix(skin, vec3(0.235, 0.215, 0.185), dust * (1.0 - m2.y) * 0.8); rough = mix(rough, 0.95, dust);

  // the tide line: dark and green below, chalky above
  if (m2.z > 0.0) {
    float h = vWorld.y + (nMid.r - 0.5) * 1.5 + (run - 0.5) * 1.6;
    skin = mix(skin, skin * vec3(0.42, 0.47, 0.36), smoothstep(2.0, 0.5, h) * 0.85 * m2.z);
    skin = mix(skin, vec3(0.62, 0.60, 0.55), smoothstep(0.52, 0.72, run) * smoothstep(1.2, 2.2, h) * smoothstep(5.2, 3.2, h) * 0.4 * m2.z);
  }
  // standing water finds the low spots
  float wet = 0.0, pool = 0.0;
  if (m2.y > 0.0 && geoWorld.y > 0.7) {
    float lowSpot = texture(noise3, vec3(vWorld.x, 3.1, vWorld.z) / 17.0).g * 0.72 + texture(noise3, vec3(vWorld.x, 7.7, vWorld.z) / 4.1).r * 0.28 + (1.0 - la) * 0.05;
    lowSpot = (lowSpot - 0.5) * m2.y + 0.5;
    wet = smoothstep(0.545, 0.625, lowSpot); pool = smoothstep(0.615, 0.645, lowSpot);
    skin *= mix(1.0, 0.5, wet); rough = mix(mix(rough, 0.42, wet), 0.035, pool); bump.xy *= 1.0 - pool; metal = 0.0;
  }
  diffuseColor.rgb = skin;
`;
const NORMAL = /* glsl */`
  vec3 tl = vKind.y == 0 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), bl = vKind.y == 1 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  tl -= own * dot(own, tl); bl -= own * dot(own, bl); tl /= max(length(tl), 1e-4); bl /= max(length(bl), 1e-4);      // a normal may lie along one of them
  bump.xy *= 0.95;
  // a chipped edge has a lip that catches the light
  vec2 lip = vec2(dFdx(gone), dFdy(gone)) * 0.0011;
  vec3 px = dFdx(vWorld), py = dFdy(vWorld), r1 = cross(py, geoWorld), r2 = cross(geoWorld, px);
  float det = dot(px, r1); vec3 lift = (r1 * lip.x + r2 * lip.y) * sign(det) / max(abs(det), 1e-9);
  vec3 bent = own * sqrt(max(0.05, 1.0 - dot(bump.xy, bump.xy))) + tl * bump.x + bl * bump.y;
  normal = normalize(normalMatrix * bent);
  normal = normalize(normal + (viewMatrix * vec4(clamp(lift, -0.6, 0.6), 0.0)).xyz * (1.0 - pool));
`;

/** The sun through a leaf or a sheet, seen from its other side. */
const THROUGH = /* glsl */`
  float behind = m4.x * dot(-geoWorld, sunDir);
  if (behind > 0.0) reflectedLight.directDiffuse += behind * sunColor * sunVisible(vWorld, -geoWorld) * RECIPROCAL_PI * diffuseColor.rgb * (0.35 + diffuseColor.rgb / max(max(diffuseColor.r, diffuseColor.g), max(diffuseColor.b, 0.02)));
`;

/** thin: leaves and cloth, drawn from both sides. */
export function surfaceMaterial({ decal = false, ao = true, thin = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ side: thin ? THREE.DoubleSide : THREE.FrontSide, transparent: decal, depthWrite: !decal, polygonOffset: decal, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  if (decal) m.defines = { ...m.defines, DECAL: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, maps);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`)
      .replace('#include <beginnormal_vertex>', `
        vec3 objectNormal = vec3(oct, 1.0 - abs(oct.x) - abs(oct.y));
        if (objectNormal.z < 0.0) objectNormal.xy = (1.0 - abs(objectNormal.yx)) * vec2(objectNormal.x >= 0.0 ? 1.0 : -1.0, objectNormal.y >= 0.0 ? 1.0 : -1.0);
        objectNormal = normalize(objectNormal);`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vLocal = transformed; vOwn = objectNormal;
        vGeo = (vec4(normalize(transformedNormal), 0.0) * viewMatrix).xyz;
        vAge = data.yz / 255.0; vKind = ivec3(int(kind.x), int(kind.y), int(data.x));
        #ifdef DECAL
        vCell = cell;
        #endif`);
    s.fragmentShader = lightFragment(s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', FRAGMENT)
      .replace('#include <map_fragment>', SURFACE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <emissivemap_fragment>', 'float facing = dot(normal, normalize(vViewPosition)); totalEmissiveRadiance += m0.rgb * m4.y * tone * (0.25 + 0.75 * facing * facing);')
      .replace('#include <lights_fragment_end>', `${THROUGH}#include <lights_fragment_end>`), { ao });
  };
  m.customProgramCacheKey = () => `surface${decal ? 1 : 0}${ao ? 1 : 0}`;
  return m;
}
