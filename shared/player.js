// One player, one tick. The browser runs this to predict, the server runs it to decide, and the
// browser runs it again to replay unconfirmed commands. It must stay free of randomness, clocks and
// anything outside its arguments.
import * as THREE from 'three';
import { BTN, DT, GUN, LIFE, MOVE, PISTOL, RECOIL_JUMP, SLIDE } from './config.js';

const _lo = new THREE.Vector3();
const _hi = new THREE.Vector3();

/**
 * A command is what a player did in one tick:
 *   { s: sequence, b: BTN bits, mx, mz: movement -1..1 (mz forward), yaw, pitch,
 *     f?: { o: [x,y,z] camera position, yaw, pitch, t: server time of the enemy on screen } }
 */
export function newPlayer(spawn) {
  return {
    x: spawn.x, y: spawn.y, z: spawn.z, vx: 0, vy: 0, vz: 0,
    ground: 1, air: 0, jumpBuf: 0, crouch: 0, sprint: 0, eye: MOVE.eye,
    slideT: 0, slideCd: 0,
    ads: 0, zoom: 1, bolt: 0, reload: 0, ammo: GUN.mag, flinch: 0,
    gun: 0, draw: 0, gap: 0, clip: PISTOL.mag,           // gun: 0 the rifle, 1 the pistol. gap and clip are the pistol's bolt and ammo
    hp: LIFE.hp, calm: 99, dead: 0, b: 0,
  };
}

export function aimDir(yaw, pitch) {
  const c = Math.cos(pitch);
  return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
}

/** Spread cone in degrees for the state the player is in. */
export function spreadOf(p) {
  if (p.ads >= GUN.trueAt) return 0;
  const run = Math.min(1, Math.hypot(p.vx, p.vz) / MOVE.sprint), g = p.gun ? PISTOL : GUN;
  return (g.hipSpread + run * g.moveSpread + (p.ground ? 0 : g.airSpread)) * (1 - p.ads);
}

/** Two repeatable numbers in 0..1 from a command's sequence, so both sides scatter alike. */
function scatter(seq) {
  const h = (k) => {
    let t = Math.imul(seq ^ k, 0x9E3779B1);
    t = Math.imul(t ^ (t >>> 15), 0x85EBCA6B);
    return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
  };
  return [h(0x51ED27), h(0x2F1B9D)];
}

export function shotDir(p, cmd) {
  const s = spreadOf(p) * Math.PI / 180;
  if (!s) return aimDir(cmd.f.yaw, cmd.f.pitch);
  const [a, b] = scatter(cmd.s), r = s * Math.sqrt(a), t = b * Math.PI * 2;
  return aimDir(cmd.f.yaw + Math.cos(t) * r, cmd.f.pitch + Math.sin(t) * r);
}

export const canFire = (p) => !p.dead && p.draw <= 0 && p.reload <= 0 && (p.gun ? p.gap <= 0 && p.clip > 0 : p.bolt <= 0 && p.ammo > 0);

/** What a hit takes off somebody `dist` metres away. The rifle's head shot kills anyone. */
export function harm(gun, head, dist) {
  if (!gun) return head ? LIFE.hp : GUN.bodyDamage;
  const k = Math.max(0, Math.min(1, (dist - PISTOL.near) / (PISTOL.far - PISTOL.near)));
  return (head ? PISTOL.headDamage : PISTOL.bodyDamage) * (1 - k * (1 - PISTOL.least));
}

/** The other weapon. What was half done stays so: a bolt waits until the rifle is back, a reload starts again. Turning round halfway takes as long as getting there did. */
function change(p, to) {
  const from = p.gun ? PISTOL.draw : GUN.draw, full = to ? PISTOL.draw : GUN.draw;
  p.draw = full * (p.draw > 0 ? 1 - p.draw / from : 1);
  p.gun = to; p.reload = 0; p.gap = 0;
}

/**
 * Advance `p` by one tick in place. `frozen` holds
 * the player during a countdown. Returns what happened, for sounds and for the server:
 *   { shot?: { o, d, gun }, dry?, jump?, land?: speed, slide?, kick?, reload?, draw? }
 */
export function stepPlayer(p, cmd, world, frozen = false) {
  const ev = {};
  const b = frozen || p.dead ? 0 : cmd.b;
  const hit = b & ~p.b;
  p.b = b;

  // ---- health
  p.calm += DT;
  if (!p.dead && p.calm > LIFE.regenDelay) p.hp = Math.min(LIFE.hp, p.hp + LIFE.regenRate * DT);

  // ---- what is in the hands
  p.draw = Math.max(0, p.draw - DT);
  const to = hit & BTN.PISTOL ? 1 : hit & BTN.RIFLE ? 0 : p.gun;
  if (to !== p.gun) { change(p, to); ev.draw = true; }
  const g = p.gun ? PISTOL : GUN, left = p.gun ? 'clip' : 'ammo', rest = p.gun ? 'gap' : 'bolt';
  if (p.draw <= 0) p[rest] = Math.max(0, p[rest] - DT);
  p.flinch = Math.max(0, p.flinch - DT);
  if (p.reload > 0) {
    p.reload = Math.max(0, p.reload - DT);
    if (p.reload === 0) p[left] = g.mag;
  } else if (!p.dead && p.draw <= 0 && (p[left] === 0 ? p[rest] <= 0 : hit & BTN.RELOAD && p[left] < g.mag && (p.gun || p.bolt <= 0))) {      // the pistol needs no bolt worked first
    p.reload = g.reload;
    ev.reload = true;
  }

  if (cmd.f && !frozen && !p.dead) {
    if (canFire(p)) {
      const d = shotDir(p, cmd);
      ev.shot = { o: cmd.f.o, d, gun: p.gun };
      p[left]--;
      p[rest] = p.gun ? PISTOL.gap : GUN.bolt;
      if (!p.ground && !p.gun) {
        p.vx -= d[0] * RECOIL_JUMP.kick;
        p.vz -= d[2] * RECOIL_JUMP.kick;
        p.vy = Math.min(RECOIL_JUMP.maxUp, Math.max(p.vy, 0) - d[1] * RECOIL_JUMP.kick);
        ev.kick = true;
      }
    } else if (p[left] === 0) ev.dry = true;
  }

  const since = GUN.bolt - p.bolt;
  const working = !p.gun && p.bolt > 0 && since > GUN.boltOffScope[0] && since < GUN.boltOffScope[1];
  const scoping = !!(b & BTN.SCOPE) && p.reload <= 0 && p.draw <= 0 && p.flinch <= 0 && !working;
  p.ads = scoping ? Math.min(1, p.ads + DT / g.scopeIn) : Math.max(0, p.ads - DT / g.scopeOut);
  if (hit & BTN.ZOOM && b & BTN.SCOPE && !p.gun) p.zoom = p.zoom === 1 ? 2 : 1;
  if (!(b & BTN.SCOPE) && p.ads === 0) p.zoom = 1;

  if (p.dead) { p.vx = p.vz = 0; p.vy = p.ground ? 0 : p.vy - MOVE.gravity * DT; }

  // ---- intent
  let mx = frozen || p.dead ? 0 : cmd.mx, mz = frozen || p.dead ? 0 : cmd.mz;
  const mag = Math.hypot(mx, mz);
  if (mag > 1) { mx /= mag; mz /= mag; }
  const sn = Math.sin(cmd.yaw), cs = Math.cos(cmd.yaw);
  const wx = cs * mx - sn * mz, wz = -sn * mx - cs * mz;      // wish direction, length 0..1

  p.slideCd = Math.max(0, p.slideCd - DT);
  p.jumpBuf = hit & BTN.JUMP ? MOVE.jumpBuffer : Math.max(0, p.jumpBuf - DT);
  p.air = p.ground ? 0 : p.air + DT;
  const wantSprint = !!(b & BTN.SPRINT) && mz > 0.3 && !(b & BTN.SCOPE) && p.ads < 0.2;

  // ---- slide: sprint, then crouch
  if (hit & BTN.CROUCH && p.sprint && p.ground && p.slideCd <= 0 && p.slideT <= 0) {
    const v = Math.hypot(p.vx, p.vz) || 1, s = Math.max(v, SLIDE.speed);
    p.vx = p.vx / v * s; p.vz = p.vz / v * s;
    p.slideT = SLIDE.time;
    ev.slide = true;
  }
  if (p.slideT > 0) {
    p.slideT = Math.max(0, p.slideT - DT);
    if (!(b & BTN.CROUCH) || !p.ground) p.slideT = 0;
    if (p.slideT === 0) p.slideCd = SLIDE.cooldown;
  }
  const sliding = p.slideT > 0;
  p.sprint = wantSprint && !sliding && !(b & BTN.CROUCH) ? 1 : 0;

  // stand up only where there is headroom
  const wantCrouch = !!(b & BTN.CROUCH) || sliding;
  if (wantCrouch) p.crouch = 1;
  else if (p.crouch) {
    const up = world.raycast(p.x, p.y + 0.5, p.z, 0, 1, 0, MOVE.height - 0.5);
    if (!up) p.crouch = 0;
  }

  if (p.ground && sliding) {
    const v = Math.hypot(p.vx, p.vz), k = Math.max(0, v - SLIDE.friction * DT) / (v || 1);
    p.vx *= k; p.vz *= k;
  } else if (p.ground) {
    let s = p.sprint ? MOVE.sprint : p.crouch ? MOVE.crouch : MOVE.walk;
    s *= 1 - p.ads * (1 - (p.gun ? PISTOL.aimedMul : MOVE.scopedMul));
    if (mz < 0) s *= MOVE.backMul;
    const k = Math.min(1, MOVE.groundAccel * DT);
    p.vx += (wx * s - p.vx) * k;
    p.vz += (wz * s - p.vz) * k;
  } else {
    // steer in the air without ever gaining speed beyond what you left the ground with
    const before = Math.hypot(p.vx, p.vz);
    p.vx += wx * MOVE.airAccel * DT;
    p.vz += wz * MOVE.airAccel * DT;
    const after = Math.hypot(p.vx, p.vz), cap = Math.max(before, MOVE.airSpeed);
    if (after > cap) { p.vx *= cap / after; p.vz *= cap / after; }
  }

  if (p.jumpBuf > 0 && (p.ground || p.air < MOVE.coyote) && p.vy <= 0.01) {
    p.vy = MOVE.jump;
    p.ground = 0; p.air = MOVE.coyote; p.jumpBuf = 0; p.slideT = 0;
    ev.jump = true;
  }
  p.vy = Math.max(-MOVE.maxFall, p.vy - MOVE.gravity * DT);
  const fall = p.vy, was = p.ground;
  move(p, world);
  if (p.ground && !was && fall < -2.5) ev.land = -fall;

  const eye = sliding ? MOVE.slideEye : p.crouch ? MOVE.crouchEye : MOVE.eye;
  p.eye += (eye - p.eye) * Math.min(1, DT * 12);
  return ev;
}

function move(p, world) {
  const r = MOVE.radius, h = p.crouch ? MOVE.crouchHeight : MOVE.height, STEPS = 2;
  const was = p.ground;
  p.ground = 0;
  for (let i = 0; i < STEPS; i++) {
    const px = p.x, py = p.y, pz = p.z;
    const dx = p.vx * DT / STEPS, dy = p.vy * DT / STEPS, dz = p.vz * DT / STEPS;
    _lo.set(px + dx, py + dy + r, pz + dz);
    _hi.set(px + dx, py + dy + h - r, pz + dz);
    const up = world.capsule(_lo, _hi, r, 0.55);
    let cx = _lo.x - (px + dx), cy = _lo.y - r - (py + dy), cz = _lo.z - (pz + dz);
    p.x = _lo.x; p.y = _lo.y - r; p.z = _lo.z;
    let floor = up > 0.55;

    // blocked by a low ledge: try again from a step higher and settle on what is there
    const want = Math.hypot(dx, dz), got = Math.hypot(p.x - px, p.z - pz);
    if ((was || p.ground) && p.vy <= 0.5 && want > 1e-4 && got < want * 0.6) {
      _lo.set(px + dx, py + MOVE.step + r, pz + dz);
      _hi.set(px + dx, py + MOVE.step + h - r, pz + dz);
      world.capsule(_lo, _hi, r, 0.55);
      if (Math.hypot(_lo.x - px, _lo.z - pz) > got + want * 0.3) {
        const g = world.ground(_lo.x, py + MOVE.step + 0.05, _lo.z, MOVE.step + 0.15);
        if (g !== null && g > py + 0.02 && g <= py + MOVE.step) {
          p.x = _lo.x; p.y = g; p.z = _lo.z;
          floor = true; cx = cy = cz = 0;
        }
      }
    }

    if (floor && p.vy <= 0) { p.ground = 1; p.vy = 0; }
    else if (cy < -1e-4 && p.vy > 0) p.vy = 0;
    const c = Math.hypot(cx, cz);
    if (c > 1e-4) {
      const vn = (p.vx * cx + p.vz * cz) / c;
      if (vn < 0) { p.vx -= cx / c * vn; p.vz -= cz / c * vn; }
    }
  }
  // stay attached when walking down stairs
  if (!p.ground && was && p.vy <= 0) {
    const g = world.ground(p.x, p.y + 0.3, p.z, 0.75);
    if (g !== null && p.y - g < 0.4) { p.y = g; p.ground = 1; p.vy = 0; }
  }
}
