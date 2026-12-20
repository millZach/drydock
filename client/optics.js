// The way into the scope: where the rifle goes, how big things look, and the edge of the glass. The path to the cheek and on to the eye,
// the ring drawn with the picture and the light of the muzzle come from a friend of Zach's, who sent them as a patch on 2026-12-20.
import { GUN } from '../shared/config.js';

export const SIGHT_Y = 0.085;                                                // the line through both scopes, over the rifle's own zero
const GLASS = 0.096, REST = 0.43 - GLASS, RADIUS = { a: 0.0178, b: 0.0174 };  // how far behind that zero the eyepiece is, how far from the eye when the rifle is down, and its glass
export const FULL = 0.46;                                                    // the scope picture, as a share of the screen's height (#sight in style.css)
export const HIDE = 0.94;                                                    // from here on there is only the scope picture
export const OFF = new Float32Array(4);

const clamp = (v) => Math.max(0, Math.min(1, v));
export const ease = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/** How much bigger things look on the way into the scope: every moment of it adds the same share, or it starts with a lurch. */
export const magOf = (power, ads) => power ** ease(0.035, 0.965, ads);

/** From 4x to 8x and back: it turns round where it is when the player does. */
export class Zoom {
  constructor() { this.at = 0; }
  /** zoom: 1 or 2. Returns the power. Nobody sees it change with the rifle down. */
  update(dt, zoom, ads) { this.at = ads > 0 ? clamp(this.at + (zoom === 2 ? dt : -dt) / 0.115) : zoom === 2 ? 1 : 0; return GUN.zoom[1] * (GUN.zoom[2] / GUN.zoom[1]) ** ease(0, 1, this.at); }
}

/** Takes the rifle from where it is held to the eye: to the cheek first, then along the line of sight, while what walking, turning and the
 * bolt do to it dies away. root: as it would be held. lens is filled with where the glass is on the screen, as shares of its height: x, y, radius, and how dark it is round it. */
export function raise(root, camera, name, ads, kick, lens, glass) {
  glass.visible = false; lens.fill(0); if (ads <= 0) return;
  const r = RADIUS[name] ?? RADIUS.a, view = camera.projectionMatrix.elements[5] * 0.5, full = FULL * Math.min(1, camera.aspect);
  const near = ease(0, 0.66, ads), left = 1 - near, arc = 4 * near * left, first = r * view / REST;
  const size = first + (full + 0.014 - first) * ease(0.19, 0.925, ads) ** 1.55, far = r * view / size, pose = left * far / REST, p = root.position, q = root.rotation;
  p.set(p.x * pose, (p.y + SIGHT_Y) * pose - SIGHT_Y + 0.007 * arc, -GLASS - far + (p.z + 0.43) * left);
  q.set(q.x * left + 0.013 * arc, q.y * pose, q.z * left - 0.045 * arc); root.updateMatrix();
  const open = ease(0.18, 0.49, ads); if (!open) return;
  const m = root.matrix.elements, z = -(m[14] + m[6] * SIGHT_Y + m[10] * GLASS), scale = view / Math.max(0.025, z);
  lens[0] = (m[12] + m[4] * SIGHT_Y + m[8] * GLASS) * scale; lens[1] = (m[13] + m[5] * SIGHT_Y + m[9] * GLASS) * scale;
  lens[2] = Math.min(full, open * r * scale) - Math.max(0, kick) * 0.11 * ease(0.79, 0.95, ads); lens[3] = ease(0.52, 0.91, ads);
  // a disc close to the eye, drawn first and only into the depth: nothing of the rifle is drawn inside the glass, and the map stays
  const plane = camera.near * 1.1, unit = plane / view;
  glass.position.set(lens[0] * unit, lens[1] * unit, -plane); glass.scale.setScalar(open * r * scale * unit); glass.visible = ads < HIDE;
}

/** The ring round the glass is part of the picture, so it never comes a frame later than what is in it. */
export const RING = /* glsl */`
uniform vec4 lens;
vec3 ring(vec3 c, vec2 uv, vec2 size) {
  if (lens.z <= 0.0) return c;
  float far = length((uv - 0.5) * vec2(size.x / size.y, 1.0) - lens.xy), edge = smoothstep(lens.z - 0.007, lens.z + 0.003, far);
  c *= 1.0 - smoothstep(0.64 * lens.z, lens.z, far) * (1.0 - edge) * (0.32 - 0.19 * lens.w);
  return mix(c, vec3(0.031, 0.035, 0.039), edge * lens.w);
}`;

/** The flash on the weapon itself, for the material of gear.js. flash: where the muzzle is, and how bright. */
export const FLASH = /* glsl */`
  if (flash.w > 0.0) {
    vec3 to = flash.xyz - vWorld; float d2 = max(dot(to, to), 0.001);
    outgoingLight += vec3(1.0, 0.48, 0.13) * (diffuseColor.rgb + 0.032) * (0.09 + max(dot(geoWorld, to * inversesqrt(d2)), 0.0)) * flash.w / (d2 + 0.046);
  }`;
