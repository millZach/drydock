// The harbour: one flat sheet of water beyond the quay walls, with moving ripples, the sky in it and the sun's glitter.
import * as THREE from 'three';
import { LIGHT_GLSL, U } from './light.js';
import { maps } from './surface.js';

/** dock is the rectangle the water must stay out of: the dock floor lies below sea level. */
export function makeSea({ y, dock = [-37.2, 180, -160, 160], far = 1400 }) {
  const [x0, x1, z0, z1] = dock, pos = [], quad = (ax, bx, az, bz) => pos.push(ax, y, az, ax, y, bz, bx, y, bz, ax, y, az, bx, y, bz, bx, y, az);
  quad(-far, x0, -far, far); quad(x1, far, -far, far); quad(x0, x1, z1, far); quad(x0, x1, -far, z0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...U, noise3: maps.noise3 },
    vertexShader: 'varying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`#include <common>
      ${LIGHT_GLSL}
      varying vec3 vW; uniform sampler3D noise3; uniform float time;
      float wave(vec2 p) {
        return texture(noise3, vec3(p / 23.0 + time * vec2(0.012, 0.005), time * 0.010)).r * 0.55
          + texture(noise3, vec3(p / 7.1 - time * vec2(0.021, 0.033), time * 0.023)).g * 0.26
          + texture(noise3, vec3(p / 2.1 + time * vec2(0.05, -0.04), time * 0.05)).r * 0.075;
      }
      void main() {
        vec3 v = normalize(vW - cameraPosition); float d = length(vW - cameraPosition), e = 0.12 + d * 0.004;
        float h = wave(vW.xz), hx = wave(vW.xz + vec2(e, 0.0)), hz = wave(vW.xz + vec2(0.0, e));
        float calm = 1.0 / (1.0 + d * 0.006);
        vec3 n = normalize(vec3((h - hx) / e * calm * 1.5, 1.0, (h - hz) / e * calm * 1.5));
        vec3 r = reflect(v, n); r.y = abs(r.y) + 0.05 * (1.0 - calm); r = normalize(r);
        float f = 0.02 + 0.98 * pow(1.0 - max(0.0, dot(-v, n)), 5.0); f *= mix(0.72, 1.0, calm);
        vec3 deep = vec3(0.022, 0.052, 0.054) * (0.8 + 0.5 * h) * 3.0;
        vec3 c = mix(deep, skyColor(r), f);
        c += sunColor * 1.6 * pow(max(0.0, dot(r, sunDir)), mix(120.0, 900.0, calm));
        gl_FragColor = vec4(throughAir(c, cameraPosition, vW), 1.0);
      }`,
  });
  const o = new THREE.Mesh(g, m); o.layers.set(1); o.matrixAutoUpdate = false; o.frustumCulled = false;
  return o;
}
