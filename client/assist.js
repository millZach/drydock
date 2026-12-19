// Controller aim assist. Three parts, all weaker than your own thumb:
//   slow   the stick turns slower while the sight is near the enemy
//   drift  while you strafe, the view follows the enemy a little
//   pull   scoping in near the enemy eases the sight onto the chest, never the head, because a head
//          shot is what wins and has to stay yours
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Assist {
  constructor() { this.pullT = 0; this.wasScoped = false; }

  /**
   * `eye` is [x,y,z], `target` { x, y, z, eye } or null when there is nobody in clear view.
   * Returns { slow, yaw, pitch }: a multiplier for the stick and angles to add this frame.
   */
  update(dt, { eye, yaw, pitch, target, strafing, scoped, zoom }) {
    const none = { slow: 1, yaw: 0, pitch: 0 };
    const began = scoped && !this.wasScoped;
    this.wasScoped = scoped;
    if (!target) { this.pullT = 0; return none; }
    const dx = target.x - eye[0], dy = target.y + target.eye * 0.78 - eye[1], dz = target.z - eye[2];
    const dist = Math.hypot(dx, dy, dz);
    const ey = wrap(Math.atan2(-dx, -dz) - yaw), ep = Math.atan2(dy, Math.hypot(dx, dz)) - pitch;
    const err = Math.hypot(ey, ep);
    const cone = Math.max(Math.atan(0.75 / dist), 0.045 / zoom);
    const out = { slow: err < cone ? 0.5 : 1, yaw: 0, pitch: 0 };
    if (strafing && err < cone * 1.6) out.yaw += ey * Math.min(1, dt * 1.6);
    if (began && err < 0.11) this.pullT = 0.16;
    if (this.pullT > 0) {
      this.pullT -= dt;
      const k = Math.min(1, dt * 9);
      out.yaw += ey * k; out.pitch += ep * k;
    }
    return out;
  }
}
