// The player loop: read input, run ticks ahead of the server, correct when it disagrees, draw.
import { BTN, DEFAULT_MODS, DT, GUN, LIFE, MATCH, MODS } from '../shared/config.js';
import { SPAWNS, TARGET_PATHS } from '../shared/map.js';
import { newPlayer, stepPlayer, canFire, aimDir } from '../shared/player.js';
import { trace } from '../shared/hit.js';
import { View, magOf } from './view.js';
import { Assist } from './assist.js';
import { settings } from './settings.js';

const RAD = Math.PI / 180, MOUSE = 0.0022, STICK = 3.7;
const lerp = (a, b, k) => a + (b - a) * k;
const CLOSE = { x: 0.01, y: 0.01, z: 0.01, vx: 0.05, vy: 0.05, vz: 0.05, ads: 0.05, bolt: 0.03, reload: 0.03, flinch: 0.03, grip: 0.03, hp: 1, ammo: 0, dead: 0, crouch: 0 };

export class Game {
  constructor({ world, view, input, hud, sound, net }) {
    Object.assign(this, { world, view, input, hud, sound, net });
    this.mode = 'idle';             // idle | practice | match
    this.live = false;              // false while a menu is open: the world runs, your hands don't
    this.assist = new Assist();
    this.mods = { ...DEFAULT_MODS };
    this.orbit = 0;
    this.reset(SPAWNS[0][1]);
  }

  reset(at) {
    this.p = newPlayer(at);
    this.prev = { ...this.p };
    this.yaw = at.yaw; this.pitch = 0;
    this.acc = 0; this.seq = 0; this.hist = [];
    this.err = { x: 0, y: 0, z: 0 };
    this.kick = { p: 0, y: 0, vp: 0, vy: 0 };
    this.sway = { p: 0, y: 0 }; this.swayT = 0; this.scopedFor = 0; this.breath = 1; this.winded = 0;
    this.dip = 0; this.dipV = 0; this.hurt = 0; this.stride = 0; this.foeStride = 0;
    this.trigger = null; this.shot = null; this.taps = {};
    this.cam = { pos: [at.x, at.y + this.p.eye, at.z], t: 0, offP: 0, offY: 0 };
    this.foe = null;
  }

  idle() { this.mode = 'idle'; this.view.hidePlayers(); this.view.clear(); this.hud.show(false); }

  practice() {
    this.mode = 'practice';
    this.reset({ x: 24, y: 0, z: 6.2, yaw: Math.PI / 2 });      // looking down a lane with targets in it
    this.view.clear(); this.view.hidePlayers();
    this.down = 0; this.heads = 0;
    this.targets = TARGET_PATHS.map((path, i) => ({ path, i, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, eye: 1.62, ads: 0, hp: LIFE.hp, dead: false, backAt: 0, t: i * 1.7, speed: 1.6 + (i % 3) * 1.1 }));
    this.hud.mods(this.mods);
    this.hud.show(true);
  }

  // ---- match messages
  start(m) {
    this.mode = 'match';
    this.reset(m.spawn);
    this.net.resetClock();
    this.view.clear(); this.view.hidePlayers();
    Object.assign(this, { side: m.you, names: m.names, score: [0, 0], liveAt: m.liveAt, endAt: m.endAt, limit: m.kills, mods: m.mods, over: false });
    this.hud.mods(m.mods);
    this.hud.text('note', ''); this.hud.text('banner', '');
    this.hud.show(true);
  }

  setMods(mods) { this.mods = mods; this.hud.mods(mods); }
  toggleMod(i) {
    const k = Object.keys(MODS)[i];
    if (!k) return;
    if (this.mode === 'match') this.net.send({ t: 'mod', k, on: !this.mods[k] });
    else this.setMods({ ...this.mods, [k]: !this.mods[k] });
  }

  onSpawn(m) {
    if (m.who !== this.side) { this.foe = null; return; }
    this.p = newPlayer(m.at); this.prev = { ...this.p }; this.hist = [];
    this.err = { x: 0, y: 0, z: 0 };
    this.yaw = m.at.yaw; this.pitch = 0; this.trigger = this.shot = null;
    this.hud.banner('', 0.01);
  }

  onShot(m) {
    const mine = m.by === this.side;
    if (!mine) {
      this.sound.rifle(m.o, false);
      // one that hits you ends at your eye, so stop it short of the camera
      const d = [0, 1, 2].map(i => m.end[i] - m.o[i]), cut = m.hit ? Math.max(0, 1 - 1.2 / Math.hypot(...d)) : 1;
      this.view.trail([m.o[0], m.o[1] - 0.12, m.o[2]], m.o.map((v, i) => v + d[i] * cut));
      if (m.n) this.hitWall(m.end, m.n);
      if (m.hit) { this.hurt = 1; this.kick.vp += 1.6; this.kick.vy += (Math.random() - 0.5) * 2; this.sound.play(m.hit === 2 ? 'headshot' : 'flesh', { gain: 0.9 }); this.input.rumble(0.8, 160); }
    } else if (m.hit) {
      this.hud.hit(m.hit === 2);
      this.sound.play(m.hit === 2 ? 'hitHead' : 'hit', { gain: 0.8 });
      this.view.blood(m.end);
    }
  }

  onKill(m) {
    this.score = m.score;
    const how = m.head ? 'headshot' : 'body shots', mine = m.by === this.side;
    this.hud.feed(`${this.names[m.by]} killed ${this.names[1 - m.by]}, ${how}, ${m.dist} m`);
    if (mine) this.hud.note(m.head ? `Headshot, ${m.dist} m` : `Kill, ${m.dist} m`, 1.6);
    else { this.hud.banner(`Killed by ${this.names[m.by]}`, LIFE.respawn); this.hud.note(`${m.head ? 'Headshot' : 'Body shots'} from ${m.dist} m`, LIFE.respawn); }
  }

  /** The server's word on where you are after command `a`. Accept it, then redo what came after. */
  onSnap(m) {
    if (!m.p) return;
    let i = this.hist.findIndex(h => h.cmd.s === m.a);
    const then = i >= 0 ? this.hist[i].st : null;
    this.hist = this.hist.filter(h => h.cmd.s > m.a);
    if (then && Object.keys(CLOSE).every(k => Math.abs(then[k] - m.p[k]) <= CLOSE[k])) return;
    const old = this.p, p = { ...m.p };
    for (const h of this.hist) { stepPlayer(p, h.cmd, this.world, this.mods, h.frozen); h.st = { ...p }; }
    const d = Math.hypot(old.x - p.x, old.y - p.y, old.z - p.z);
    this.corrections = (this.corrections || 0) + (then && d > 0.01 ? 1 : 0);
    if (d < 2) { this.err.x += old.x - p.x; this.err.y += old.y - p.y; this.err.z += old.z - p.z; }
    else this.err = { x: 0, y: 0, z: 0 };
    for (const k of ['x', 'y', 'z', 'eye']) this.prev[k] += p[k] - old[k];
    this.p = p;
  }

  frozen() { return this.mode === 'match' && (this.over || this.net.serverNow() + this.net.rtt / 2 < this.liveAt); }

  // ---- one frame
  frame(dt) {
    if (this.mode === 'idle') return this.flyover(dt);
    const want = this.live ? this.input.wants() : { mx: 0, mz: 0 };
    // a fast monitor draws frames with no tick in them, so presses wait here until a tick takes them
    for (const k of ['jump', 'crouch', 'zoom', 'reload']) if (want[k]) this.taps[k] = true;
    const p = this.p, base = View.vfov(settings.fov), vf = View.vfov(settings.fov, magOf(p.zoom, p.ads));
    const ratio = Math.tan(vf / 2) / Math.tan(base / 2);
    const y0 = this.yaw, p0 = this.pitch;

    if (this.live && !p.dead) {
      const k = MOUSE * settings.sens * ratio * lerp(1, settings.scopeSens, p.ads), inv = settings.invertY ? -1 : 1;
      const c = this.input.click;
      if (want.fire) this.trigger = { left: 0.12, yaw: this.yaw - (c ? c.dx * k : 0), pitch: this.pitch - (c ? c.dy * k * inv : 0), now: true };
      this.yaw -= this.input.dx * k;
      this.pitch -= this.input.dy * k * inv;
      if (this.input.device === 'pad') this.padLook(dt, want, ratio, inv);
      this.pitch = Math.max(-1.54, Math.min(1.54, this.pitch));
    }

    // a click lands on the frame it was made against: same camera, same moment of the enemy
    if (this.trigger && !this.shot) {
      const t = this.trigger;
      if (canFire(p) && !this.frozen()) {
        this.shot = { o: this.cam.pos, yaw: (t.now ? t.yaw : this.yaw) + this.cam.offY, pitch: (t.now ? t.pitch : this.pitch) + this.cam.offP, t: this.cam.t };
        this.trigger = null;
      } else if (p.ammo === 0 && p.reload <= 0 && t.now) this.sound.play('dry', { gain: 0.6 });
      if (this.trigger) { t.now = false; if ((t.left -= dt) <= 0) this.trigger = null; }
    }

    this.acc = Math.min(this.acc + dt, 0.1);
    const sent = [];
    while (this.acc >= DT) { this.acc -= DT; sent.push(this.tick({ ...want, zoom: false, ...this.taps })); this.taps = {}; }
    if (sent.length && this.mode === 'match') this.net.send({ t: 'c', c: sent });

    if (this.mode === 'practice') this.moveTargets(dt);
    this.draw(dt, want, base, this.yaw - y0, this.pitch - p0);
  }

  padLook(dt, want, ratio, inv) {
    const s = this.input.stick, p = this.p, rate = STICK * settings.padSens * Math.pow(ratio, 0.8) * dt;
    let target = null;
    if (settings.assist) {
      const e = this.cam.pos, seen = (this.mode === 'practice' ? this.targets : [this.foe]).filter(t => t && !t.dead && this.world.clear(...e, t.x, t.y + t.eye * 0.8, t.z));
      const f = aimDir(this.yaw, this.pitch), off = (t) => { const x = t.x - e[0], y = t.y + t.eye * 0.8 - e[1], z = t.z - e[2]; return -(x * f[0] + y * f[1] + z * f[2]) / Math.hypot(x, y, z); };
      target = seen.sort((a, b) => off(a) - off(b))[0] ?? null;
    }
    const a = this.assist.update(dt, { eye: this.cam.pos, yaw: this.yaw, pitch: this.pitch, target, strafing: Math.abs(s.lx) > 0.25, scoped: !!want.scope, zoom: magOf(p.zoom, p.ads) });
    this.yaw += -s.rx * rate * a.slow + a.yaw;
    this.pitch += -s.ry * rate * 0.75 * a.slow * inv + a.pitch;
  }

  tick(want) {
    const p = this.p, frozen = this.frozen();
    const cmd = {
      s: ++this.seq, mx: want.mx, mz: want.mz, yaw: this.yaw, pitch: this.pitch,
      b: (want.jump ? BTN.JUMP : 0) | (want.crouch ? BTN.CROUCH : 0) | (want.sprint ? BTN.SPRINT : 0) | (want.scope ? BTN.SCOPE : 0) | (want.zoom ? BTN.ZOOM : 0) | (want.reload ? BTN.RELOAD : 0),
    };
    if (this.shot) { cmd.f = this.shot; this.shot = null; }
    this.prev = { ...p };
    const ads = p.ads, bolt = p.bolt, reload = p.reload;
    const ev = stepPlayer(p, cmd, this.world, this.mods, frozen);
    if (this.mode === 'match') { this.hist.push({ cmd, frozen, st: { ...p } }); if (this.hist.length > 180) this.hist.shift(); }
    this.react(ev, { ads, bolt, reload });
    return cmd;
  }

  react(ev, was) {
    const p = this.p, s = this.sound, crossed = (full, before, after, at) => full - before < at && full - after >= at;
    if (ev.shot) this.fired(ev.shot, ev.kick);
    if (p.bolt > 0) { if (crossed(GUN.bolt, was.bolt, p.bolt, 0.26)) { s.play('boltBack', { gain: 0.55 }); s.play('shell', { gain: 0.25, delay: 0.35 }); } if (crossed(GUN.bolt, was.bolt, p.bolt, 0.56)) s.play('boltHome', { gain: 0.55 }); }
    if (p.reload > 0) { if (crossed(GUN.reload, was.reload, p.reload, 0.4)) s.play('magOut', { gain: 0.6 }); if (crossed(GUN.reload, was.reload, p.reload, 1.35)) s.play('magIn', { gain: 0.6 }); if (crossed(GUN.reload, was.reload, p.reload, 1.7)) s.play('boltBack', { gain: 0.5 }); if (crossed(GUN.reload, was.reload, p.reload, 1.9)) s.play('boltHome', { gain: 0.5 }); }
    if (was.ads === 0 && p.ads > 0) s.play('scopeIn', { gain: 0.35 });
    if (was.ads === 1 && p.ads < 1) s.play('scopeOut', { gain: 0.3 });
    if (ev.land) { this.dipV -= Math.min(1.6, ev.land * 0.16); s.play(ev.land > 8 ? 'landHard' : 'land', { gain: Math.min(0.7, ev.land * 0.07) }); }
    if (ev.slide) s.play('land', { gain: 0.5, rate: 0.7 });
    if (ev.grip) s.play('metal', { gain: 0.5, rate: 0.75 });
    const v = Math.hypot(p.vx, p.vz);
    if (p.ground && v > 1 && !p.slideT) { this.stride += v * DT; if (this.stride > 2.2) { this.stride = 0; s.play('step', { gain: p.crouch ? 0.08 : p.sprint ? 0.32 : 0.2 }); } }
  }

  fired(shot, flung) {
    const { o, d } = shot;
    const foes = this.mode === 'practice' ? this.targets.filter(t => !t.dead) : this.foe && !this.foe.dead ? [this.foe] : [];
    const r = this.saw = trace(this.world, o, d, foes);      // what this screen says happened
    const right = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)], side = 0.12 * (1 - this.p.ads), low = 0.1;
    this.view.trail([0, 1, 2].map(i => o[i] + d[i] * 1.6 + right[i] * side - (i === 1 ? low : 0)), r.end);
    if (r.n) this.hitWall(r.end, r.n);
    this.sound.rifle(null, true);
    this.view.rifle.fired();
    this.kick.vp += flung ? 0.5 : 1.0; this.kick.vy += (Math.random() - 0.5) * 0.5;
    this.input.rumble(1, 120);
    if (this.mode !== 'practice' || !r.target) return;
    const t = r.target;
    t.hp -= r.head ? LIFE.hp : GUN.bodyDamage; t.calm = 0;
    this.hud.hit(r.head); this.sound.play(r.head ? 'hitHead' : 'hit', { gain: 0.8 }); this.view.blood(r.end);
    if (t.hp > 0) return;
    t.dead = true; t.backAt = performance.now() + 1800; this.down++; if (r.head) this.heads++;
    this.hud.note(`${r.head ? 'Headshot' : 'Down'}, ${Math.round(r.dist)} m`, 1.4);
  }

  hitWall(at, n) {
    const h = this.world.raycast(at[0] + n[0] * 0.2, at[1] + n[1] * 0.2, at[2] + n[2] * 0.2, -n[0], -n[1], -n[2], 0.4);
    if (!h || h.solid.mat === 'bound') return;
    this.view.impact(at, n); this.sound.impact(h.solid.mat, at);
  }

  moveTargets(dt) {
    for (const t of this.targets) {
      if (t.dead) { if (performance.now() > t.backAt) { t.dead = false; t.hp = LIFE.hp; } continue; }
      t.calm = (t.calm ?? 99) + dt; if (t.calm > LIFE.regenDelay) t.hp = LIFE.hp;
      const [a, b] = t.path, len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      t.t += dt * t.speed / len;
      const u = t.t % 2, k = u < 1 ? u : 2 - u, fwd = u < 1 ? 1 : -1;
      t.x = lerp(a[0], b[0], k); t.y = a[1]; t.z = lerp(a[2], b[2], k);
      t.yaw = Math.atan2(-(b[0] - a[0]) * fwd, -(b[2] - a[2]) * fwd);
    }
  }

  // ---- what you see
  draw(dt, want, base, dyaw, dpitch) {
    const p = this.p, q = this.prev, k = this.acc / DT, e = this.err;
    const fade = Math.exp(-dt * 14); e.x *= fade; e.y *= fade; e.z *= fade;

    // recoil and landing springs
    const K = this.kick;
    K.p += K.vp * dt; K.y += K.vy * dt; K.vp -= (K.p * 150 + K.vp * 19) * dt; K.vy -= (K.y * 150 + K.vy * 19) * dt;
    this.dipV -= (this.dip * 180 + this.dipV * 20) * dt; this.dip += this.dipV * dt;
    this.hurt = Math.max(0, this.hurt - dt * 2.2);

    // breathing moves the scope, except for the first moment, so a quickscope goes where you put it
    this.scopedFor = p.ads > 0.8 ? this.scopedFor + dt : 0;
    const holding = want.steady && p.ads > 0.8 && this.winded <= 0;
    this.breath = Math.max(0, Math.min(1, this.breath + (holding ? -dt / 4 : dt / 3)));
    if (this.breath === 0 && holding) this.winded = 1.6;
    this.winded = Math.max(0, this.winded - dt);
    this.swayT += dt;
    const move = Math.min(1, Math.hypot(p.vx, p.vz) / 3);
    const size = (p.crouch || p.grip ? 0.1 : 0.2) * (holding ? 0.08 : 1) * (this.winded > 0 ? 2 : 1) + move * 0.25;
    const amt = size * RAD * Math.min(1, Math.max(0, this.scopedFor - 0.3) / 0.5), t = this.swayT;
    this.sway.y = lerp(this.sway.y, Math.sin(t * 0.9) * amt + Math.sin(t * 2.1) * amt * 0.25, Math.min(1, dt * 8));
    this.sway.p = lerp(this.sway.p, Math.sin(t * 1.35 + 1) * amt * 0.8, Math.min(1, dt * 8));

    const pos = [lerp(q.x, p.x, k) + e.x, lerp(q.y, p.y, k) + lerp(q.eye, p.eye, k) + e.y + this.dip, lerp(q.z, p.z, k) + e.z];
    const offP = K.p + this.sway.p, offY = K.y + this.sway.y, mag = magOf(p.zoom, p.ads);
    const yaw = this.yaw + offY, pitch = Math.max(-1.56, Math.min(1.56, this.pitch + offP));
    this.view.aim(pos, yaw, pitch, p.dead ? 0.5 : p.slideT > 0 ? 0.04 : 0, View.vfov(settings.fov, mag));
    this.cam = { pos, t: 0, offP: pitch - this.pitch, offY };

    if (this.mode === 'match') {
      const at = this.net.viewTime();
      this.cam.t = at;
      const was = this.foe;
      this.foe = this.net.enemyAt(at);
      this.view.drawPlayer(0, this.foe, dt);
      this.foeSteps(was, this.foe);
    } else this.targets.forEach((x, i) => this.view.drawPlayer(i, x, dt));

    this.view.rifle.update(dt, p, { dyaw, dpitch });
    this.sound.listen(pos, yaw, pitch);
    const d = aimDir(yaw, pitch), far = p.ads > 0.6 ? this.world.raycast(...pos, ...d, GUN.range) : null;
    this.hud.frame(dt, { p, hurt: this.hurt, breath: this.breath, range: far?.dist, ...this.board() });
    this.view.render(dt, !p.dead && p.ads < 0.85);
  }

  foeSteps(a, b) {
    if (!a || !b || b.dead || !b.ground) return;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d > 1) return;
    this.foeStride += d;
    if (this.foeStride > 2.2) { this.foeStride = 0; this.sound.play('step', { at: [b.x, b.y, b.z], gain: b.eye < 1.3 ? 0.15 : 0.9, near: 2.5 }); }
  }

  board() {
    if (this.mode === 'practice') return { me: 'Targets down', pts: String(this.down), them: `${this.heads} headshots`, left: null, sub: '', net: '' };
    const wait = this.liveAt - this.net.serverNow();
    if (wait > 0 && this.net.offset !== null) this.hud.banner(`${Math.ceil(wait / 1000)}`, 0.2);
    return {
      me: this.names[this.side], pts: `${this.score[this.side]} : ${this.score[1 - this.side]}`, them: this.names[1 - this.side],
      left: Math.min(this.endAt - this.net.serverNow(), MATCH.minutes * 60000), sub: '', net: `${Math.round(this.net.rtt)} ms`,
    };
  }

  flyover(dt) {
    this.orbit += dt * 0.035;
    const a = this.orbit + 0.6, pos = [Math.cos(a) * 33, 15.5, Math.sin(a) * 20];
    this.view.aim(pos, Math.atan2(pos[0], pos[2]), -0.34, 0, View.vfov(80));
    this.view.render(dt, false);
  }
}
