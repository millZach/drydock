// The player loop: read input, run ticks ahead of the server, correct when it disagrees, draw.
import { BTN, DT, GUN, LIFE, MATCH, PISTOL } from '../shared/config.js';
import { newPlayer, stepPlayer, canFire, aimDir } from '../shared/player.js';
import { trace } from '../shared/hit.js';
import { Skirmish } from '../shared/bots.js';
import { View } from './view.js';
import { Zoom, magOf } from './optics.js';
import { RELOAD } from './pistol.js';
import { weapon } from './hud.js';
import { Assist } from './assist.js';
import { Killcam } from './killcam.js';
import { settings } from './settings.js';

const RAD = Math.PI / 180, MOUSE = 0.0022, STICK = 3.7;
const lerp = (a, b, k) => a + (b - a) * k;
const CLOSE = { x: 0.01, y: 0.01, z: 0.01, vx: 0.05, vy: 0.05, vz: 0.05, ads: 0.05, bolt: 0.03, reload: 0.03, flinch: 0.03, hp: 1, ammo: 0, gun: 0, draw: 0.03, gap: 0.03, clip: 0, dead: 0, crouch: 0 };

export class Game {
  constructor({ world, view, input, hud, sound, net }) {
    Object.assign(this, { world, view, input, hud, sound, net });
    this.mode = 'idle';             // idle | practice | match
    this.live = false;              // false while a menu is open: the world runs, your hands don't
    this.assist = new Assist();
    this.orbit = 0;
    this.onRound = () => {};        // practice is over: who won, and the film of the last kill
    this.enter(world);
  }

  /** Onto another map. */
  enter(world) { this.world = this.view.world = world; this.reset(world.map.spawns[0][1]); }

  reset(at) {
    this.p = newPlayer(at);
    this.prev = { ...this.p };
    this.yaw = at.yaw; this.pitch = 0;
    this.acc = 0; this.seq = 0; this.hist = [];
    this.err = { x: 0, y: 0, z: 0 };
    this.kick = { p: 0, y: 0, vp: 0, vy: 0 };
    this.sway = { p: 0, y: 0 }; this.swayT = 0; this.scopedFor = 0; this.breath = 1; this.winded = 0;
    this.dip = 0; this.dipV = 0; this.hurt = 0; this.stride = 0; this.foeStride = 0;
    this.trigger = null; this.shot = this.felt = null; this.heard = false; this.taps = {}; this.spun = 0;
    this.ads = 0; this.zoom = new Zoom(); this.mag = 1;         // the scope as it is drawn
    this.cam = { pos: [at.x, at.y + this.p.eye, at.z], t: 0, offP: 0, offY: 0 };
    this.foe = null; this.killcam = null; this.hud.film(null);
  }

  /** It is decided. Show the last kill once more, unless there was none or a menu is open, and then `done`. */
  finale(film, done) { this.over = true; if (film && this.live) this.killcam = new Killcam(this, film, this.nameOf(film.by), done); else done(); }
  nameOf(i) { return this.mode === 'match' ? this.names[i] : this.bots.all[i].name; }

  idle() { this.mode = 'idle'; this.killcam = null; this.hud.film(null); this.view.hidePlayers(); this.view.clear(); this.hud.show(false); }

  practice() {
    this.mode = 'practice';
    const b = this.bots = new Skirmish(this.world); this.reset(b.you.at); b.you.p = this.p; this.limit = b.limit; this.over = false;
    this.view.clear(); this.view.hidePlayers();
    this.targets = b.bots.map((x) => b.seen(x, 1)); this.strides = b.bots.map(() => 0);
    this.hud.text('note', ''); this.hud.text('banner', '');
    this.hud.show(true);
  }

  /** One tick of the bots, and what came of it. Nobody is shot while the menu is open, or before the map is there to see. */
  fight() {
    const g = this.bots, you = g.you; if (!this.live || !this.view.on) return;
    you.p = this.p; you.yaw = this.yaw; you.pitch = this.pitch; const ev = [...(this.mine ?? []), ...g.step()]; this.mine = null;
    for (const { shot, kill, spawn, over, film } of ev) {
      if (shot && !shot.by.you) this.shotAt(shot.o, shot.end, shot.n, shot.hit?.you ? (shot.head ? 2 : 1) : 0, !!shot.hit, shot.gun);
      if (kill) this.killed(kill.by.name, kill.who.name, kill.gun, kill.head, kill.dist, kill.by.you, kill.who.you);
      if (kill?.assists.includes(you) && !this.p.dead) this.hud.note('Assist', 1.2);
      if (spawn?.you) this.arrive(spawn.at);
      if (over) { this.over = true; this.onRound(over, film); }
    }
  }

  // ---- match messages
  start(m) {
    this.mode = 'match';
    this.reset(m.spawn);
    this.net.resetClock();
    this.view.clear(); this.view.hidePlayers();
    Object.assign(this, { side: m.you, names: m.names, score: [0, 0], heads: [0, 0], liveAt: m.liveAt, endAt: m.endAt, limit: m.kills, over: false });
    this.hud.text('note', ''); this.hud.text('banner', '');
    this.hud.show(true);
  }

  onSpawn(m) { if (m.who !== this.side) this.foe = null; else this.arrive(m.at); }

  arrive(at) {
    const b = this.p.b; this.p = newPlayer(at); this.p.b = b; this.prev = { ...this.p }; this.hist = [];
    this.err = { x: 0, y: 0, z: 0 };
    this.yaw = at.yaw; this.pitch = 0; this.trigger = this.shot = null;
    this.hud.banner('', 0.01);
  }

  onShot(m) {
    if (m.by !== this.side) this.shotAt(m.o, m.end, m.n, m.hit, !!m.hit, m.g);
    else if (m.hit) this.struck(m.end, m.hit === 2);
  }

  /** Somebody else fired. you: 0 missed you, 1 body, 2 head. */
  shotAt(o, end, n, you, flesh, gun) {
    this.sound.gun(gun, o, false);
    this.view.flash([o[0], o[1] - 0.12, o[2]], end, gun);
    if (n) this.hitWall(end, n); else if (flesh && !you) this.view.blood(end);
    if (you) { this.hurt = 1; this.kick.vp += 1.6; this.kick.vy += (Math.random() - 0.5) * 2; this.sound.play(you === 2 ? 'headshot' : 'flesh', { gain: 0.9 }); this.input.rumble(0.8, 160); }
  }

  /** Your bullet hit somebody. */
  struck(end, head) { this.hud.hit(head); this.sound.play(head ? 'hitHead' : 'hit', { gain: 0.8 }); this.view.blood(end); }

  onKill(m) {
    this.score = m.score; if (m.head) this.heads[m.by]++; const mine = m.by === this.side;
    this.killed(this.names[m.by], this.names[1 - m.by], m.g, m.head, m.dist, mine, !mine);
  }

  killed(by, who, gun, head, dist, mine, me) {
    this.hud.feed(`${by} killed ${me && this.mode === 'practice' ? 'you' : who}, ${weapon(gun, head)}, ${dist} m`);
    if (mine) this.hud.note(head ? `Headshot, ${dist} m` : `Kill, ${dist} m`, 1.6);
    if (me) { this.hud.banner(`Killed by ${by}`, LIFE.respawn); const how = weapon(gun, head); this.hud.note(`${how[0].toUpperCase()}${how.slice(1)} from ${dist} m`, LIFE.respawn); }
  }

  /** The server's word on where you are after command `a`. Accept it, then redo what came after. */
  onSnap(m) {
    if (!m.p) return;
    let i = this.hist.findIndex(h => h.cmd.s === m.a);
    const then = i >= 0 ? this.hist[i].st : null;
    this.hist = this.hist.filter(h => h.cmd.s > m.a);
    if (then && Object.keys(CLOSE).every(k => Math.abs(then[k] - m.p[k]) <= CLOSE[k])) return;
    const old = this.p, p = { ...m.p };
    for (const h of this.hist) { stepPlayer(p, h.cmd, this.world, h.frozen); h.st = { ...p }; }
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
    if (this.killcam) return this.killcam.frame(dt);
    const want = this.live ? this.input.wants() : { mx: 0, mz: 0 };
    // a fast monitor draws frames with no tick in them, so presses wait here until a tick takes them
    for (const k of ['jump', 'crouch', 'zoom', 'reload', 'rifle', 'pistol']) if (want[k]) this.taps[k] = true;
    const p = this.p, other = p.gun ? 'rifle' : 'pistol'; if (want.swap) this.taps[other] = true;
    // one flick of a wheel is several notches: it changes weapons once, and not at the end of a zoom
    this.spun = Math.max(0, this.spun - dt); if (want.wheel) { if (want.scope && !p.gun) this.taps.zoom = true; else if (!this.spun) this.taps[other] = true; this.spun = 0.25; }
    const base = View.vfov(settings.fov), vf = View.vfov(settings.fov, this.mag);
    const ratio = Math.tan(vf / 2) / Math.tan(base / 2);
    const y0 = this.yaw, p0 = this.pitch;

    if (this.live && !p.dead) {
      const k = MOUSE * settings.sens * ratio * lerp(1, settings.scopeSens, p.gun ? 0 : this.ads), inv = settings.invertY ? -1 : 1;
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
      } else if ((p.gun ? p.clip : p.ammo) === 0 && p.reload <= 0 && t.now) this.sound.play('dry', { gain: 0.6 });
      if (this.trigger) { t.now = false; if ((t.left -= dt) <= 0) this.trigger = null; }
    }

    this.acc = Math.min(this.acc + dt, 0.1);
    const sent = [];
    while (this.acc >= DT) { this.acc -= DT; sent.push(this.tick(this.asked(want))); this.taps = {}; }
    if (sent.length && this.mode === 'match') this.net.send({ t: 'c', c: sent });
    // in practice a click between two ticks is seen and heard on this frame; the tick still decides what it hits
    if (this.mode === 'practice' && this.live && !this.over && this.shot && !this.felt && !this.p.dead && this.p.reload <= 0 && !['reload', 'rifle', 'pistol'].some((k) => this.taps[k])) { this.felt = this.shot; this.feel(this.p.gun, !this.p.ground); }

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
    const a = this.assist.update(dt, { eye: this.cam.pos, yaw: this.yaw, pitch: this.pitch, target, strafing: Math.abs(s.lx) > 0.25, scoped: !!want.scope, zoom: this.mag });
    this.yaw += -s.rx * rate * a.slow + a.yaw;
    this.pitch += -s.ry * rate * 0.75 * a.slow * inv + a.pitch;
  }

  /** What a tick is given: what is held now, and what was pressed since the last one. */
  asked(want) { return { ...want, zoom: false, rifle: false, pistol: false, ...this.taps }; }
  command(want, s) {
    return {
      s, mx: want.mx, mz: want.mz, yaw: this.yaw, pitch: this.pitch,
      b: (want.jump ? BTN.JUMP : 0) | (want.crouch ? BTN.CROUCH : 0) | (want.sprint ? BTN.SPRINT : 0) | (want.scope ? BTN.SCOPE : 0) | (want.zoom ? BTN.ZOOM : 0) | (want.reload ? BTN.RELOAD : 0) | (want.rifle ? BTN.RIFLE : 0) | (want.pistol ? BTN.PISTOL : 0),
    };
  }

  tick(want) {
    const p = this.p, frozen = this.frozen(), cmd = this.command(want, ++this.seq);
    if (this.shot) { cmd.f = this.shot; this.shot = null; }
    this.heard = !!cmd.f && cmd.f === this.felt; this.felt = null; if (this.heard) cmd.b &= ~(BTN.RELOAD | BTN.RIFLE | BTN.PISTOL);      // a shot that was heard is fired, whatever was pressed after it
    this.prev = { ...p };
    const ev = stepPlayer(p, cmd, this.world, frozen);
    if (this.mode === 'match') { this.hist.push({ cmd, frozen, st: { ...p } }); if (this.hist.length > 180) this.hist.shift(); }
    this.react(ev, this.prev);
    if (this.mode === 'practice') this.fight();
    return cmd;
  }

  /** What a weapon sounds like between two moments. */
  work(was, p) {
    const s = this.sound, crossed = (full, before, after, at) => full - before < at && full - after >= at;
    if (p.gun !== was.gun) s.play(p.gun ? 'drawPistol' : 'drawRifle', { gain: 0.45 });
    if (p.gun) {
      if (p.reload > 0) { if (crossed(PISTOL.reload, was.reload, p.reload, RELOAD.out)) s.play('clipOut', { gain: 0.55 }); if (crossed(PISTOL.reload, was.reload, p.reload, RELOAD.in)) s.play('clipIn', { gain: 0.6 }); if (!p.clip && crossed(PISTOL.reload, was.reload, p.reload, RELOAD.slide)) s.play('slide', { gain: 0.5 }); }
      if (was.ads === 0 && p.ads > 0) s.play('scopeIn', { gain: 0.2 });
      return;
    }
    if (p.bolt > 0) { if (crossed(GUN.bolt, was.bolt, p.bolt, 0.26)) { s.play('boltBack', { gain: 0.55 }); s.play('shell', { gain: 0.25, delay: 0.35 }); } if (crossed(GUN.bolt, was.bolt, p.bolt, 0.56)) s.play('boltHome', { gain: 0.55 }); }
    if (p.reload > 0) { if (crossed(GUN.reload, was.reload, p.reload, 0.4)) s.play('magOut', { gain: 0.6 }); if (crossed(GUN.reload, was.reload, p.reload, 1.35)) s.play('magIn', { gain: 0.6 }); if (crossed(GUN.reload, was.reload, p.reload, 1.7)) s.play('boltBack', { gain: 0.5 }); if (crossed(GUN.reload, was.reload, p.reload, 1.9)) s.play('boltHome', { gain: 0.5 }); }
    if (was.ads === 0 && p.ads > 0) s.play('scopeIn', { gain: 0.35 });
    if (was.ads === 1 && p.ads < 1) s.play('scopeOut', { gain: 0.3 });
  }

  react(ev, was) {
    const p = this.p, s = this.sound;
    if (ev.shot) this.fired(ev.shot, ev.kick);
    this.work(was, p);
    if (ev.land) { this.dipV -= Math.min(1.6, ev.land * 0.16); s.foot(ev.land > 8 ? 'fall' : 'land', this.under(p), { gain: Math.min(0.7, ev.land * 0.07) }); }
    if (ev.slide) s.foot('land', this.under(p), { gain: 0.5, rate: 0.7 });
    const v = Math.hypot(p.vx, p.vz);
    if (p.ground && v > 1 && !p.slideT) { this.stride += v * DT; if (this.stride > 2.2) { this.stride = 0; s.foot('step', this.under(p), { gain: p.crouch ? 0.08 : p.sprint ? 0.32 : 0.2 }); } }
  }

  fired(shot, flung) {
    const { o, d } = shot;
    const foes = this.mode === 'match' && this.foe && !this.foe.dead ? [this.foe] : [], g = this.bots;
    let r;
    if (this.mode === 'practice') { g.out = []; g.you.yaw = this.yaw; g.you.pitch = this.pitch; g.shoot(g.you, shot, this.targets, (1 - this.drawn) * DT); this.mine = g.out; const s = g.out[0].shot; r = { end: s.end, n: s.n, target: s.hit, head: s.head }; if (s.hit) this.struck(s.end, s.head); }
    else r = trace(this.world, o, d, foes);
    this.saw = r;      // what this screen says happened
    if (r.n) this.hitWall(r.end, r.n);
    if (!this.heard) this.feel(shot.gun, flung);
  }

  /** What the one who fires notices of it. */
  feel(gun, flung) {
    this.sound.gun(gun, null, true);
    this.view.fired(this.ads);
    this.kick.vp += gun ? 0.42 : flung ? 0.65 : 1.28; this.kick.vy += (Math.random() - 0.5) * (gun ? 0.3 : 0.5);
    if (gun) { this.input.rumble(0.5, 70); this.sound.play('shell', { gain: 0.12, delay: 0.4 }); } else this.input.rumble(1, 120);
  }

  hitWall(at, n) {
    const h = this.world.raycast(at[0] + n[0] * 0.2, at[1] + n[1] * 0.2, at[2] + n[2] * 0.2, -n[0], -n[1], -n[2], 0.4);
    if (!h || h.solid.mat === 'bound') return;
    this.view.impact(at, n, h.solid.mat); this.sound.impact(h.solid.mat, at);
  }

  /** The rifle between two ticks: in steps of a tick it would be seen to jerk on a fast monitor. One that has just fired did not half fire. */
  held(q, p, k, dt) {
    const run = (n) => (p[n] > q[n] ? p[n] : lerp(q[n], p[n], k)), far = this.zoom.update(dt, p.zoom, this.ads = lerp(q.ads, p.ads, k));
    this.mag = magOf(this.view.rifle.shown ? PISTOL.zoom : far, this.ads);          // by what is up, which is the old one for the first half of a change
    return { ...p, ads: this.ads, bolt: run('bolt'), reload: run('reload'), draw: run('draw') };
  }

  /** Against bots nobody else has to agree where you are. So the screen runs ahead to the next tick, by the same rules on a copy, instead of behind from the last. */
  soon(want) {
    if (this.mode !== 'practice' || this.p.dead || this.over || this.still) return null;
    const to = Object.assign(this.ahead ??= {}, this.p); stepPlayer(to, this.command(this.asked(want), this.seq + 1), this.world); return to;
  }

  // ---- what you see
  draw(dt, want, base, dyaw, dpitch) {
    const p = this.p, to = this.soon(want), k = this.drawn = this.acc / DT, e = this.err, [A, B] = to ? [p, to] : [this.prev, p], held = this.held(A, B, k, dt), { ads, mag } = this;
    const fade = Math.exp(-dt * 14); e.x *= fade; e.y *= fade; e.z *= fade;

    // recoil and landing springs
    const K = this.kick;
    K.p += K.vp * dt; K.y += K.vy * dt; K.vp -= (K.p * 150 + K.vp * 19) * dt; K.vy -= (K.y * 150 + K.vy * 19) * dt;
    this.dipV -= (this.dip * 180 + this.dipV * 20) * dt; this.dip += this.dipV * dt;
    this.hurt = Math.max(0, this.hurt - dt * 2.2);

    // breathing moves the scope, except for the first moment, so a quickscope goes where you put it
    const scoped = !p.gun && p.ads > 0.8; this.scopedFor = scoped ? this.scopedFor + dt : 0;
    const holding = want.steady && scoped && this.winded <= 0;
    this.breath = Math.max(0, Math.min(1, this.breath + (holding ? -dt / 4 : dt / 3)));
    if (this.breath === 0 && holding) this.winded = 1.6;
    this.winded = Math.max(0, this.winded - dt);
    this.swayT += dt;
    const move = Math.min(1, Math.hypot(p.vx, p.vz) / 3);
    const size = (p.crouch ? 0.1 : 0.2) * (holding ? 0.08 : 1) * (this.winded > 0 ? 2 : 1) + move * 0.25;
    const amt = size * RAD * Math.min(1, Math.max(0, this.scopedFor - 0.3) / 0.5), t = this.swayT;
    this.sway.y = lerp(this.sway.y, Math.sin(t * 0.9) * amt + Math.sin(t * 2.1) * amt * 0.25, Math.min(1, dt * 8));
    this.sway.p = lerp(this.sway.p, Math.sin(t * 1.35 + 1) * amt * 0.8, Math.min(1, dt * 8));

    const pos = [lerp(A.x, B.x, k) + e.x, lerp(A.y, B.y, k) + lerp(A.eye, B.eye, k) + e.y + this.dip, lerp(A.z, B.z, k) + e.z];
    const offP = K.p + this.sway.p, offY = K.y + this.sway.y;
    const yaw = this.yaw + offY, pitch = Math.max(-1.56, Math.min(1.56, this.pitch + offP));
    this.view.aim(pos, yaw, pitch, p.dead ? 0.5 : p.slideT > 0 ? 0.04 : 0, View.vfov(settings.fov, mag));
    this.cam = { pos, t: 0, offP: pitch - this.pitch, offY };

    if (this.mode === 'match') {
      const at = this.net.viewTime();
      this.cam.t = at;
      const was = this.foe;
      this.foe = this.net.enemyAt(at);
      this.view.drawPlayer(0, this.foe, dt);
      this.foeStride = this.steps(was, this.foe, this.foeStride);
    } else this.bots.bots.forEach((b, i) => { const was = this.targets[i], now = this.targets[i] = this.bots.seen(b, k); this.view.drawPlayer(i, now, dt); this.strides[i] = this.steps(was, now, this.strides[i]); });

    this.view.drawSelf(p.dead ? null : { x: pos[0] - e.x, y: pos[1] - p.eye, z: pos[2] - e.z, yaw, pitch, eye: p.eye, ads, ground: p.ground, gun: p.gun }, dt);
    this.view.rifle.update(dt, held, { dyaw, dpitch });
    this.sound.listen(pos, yaw, pitch);
    const d = aimDir(yaw, pitch), far = scoped ? this.world.raycast(...pos, ...d, GUN.range) : null;
    const left = p.gun ? 'clip' : 'ammo';
    this.hud.frame(dt, { p: this.felt ? { ...p, [left]: p[left] - 1 } : p, eye: p.dead ? { ...held, dead: 1 } : held, lens: this.view.rifle.lens, gun: this.view.rifle.shown, hurt: this.hurt, breath: this.breath, range: far?.dist, table: want.board ? this.table() : null, ...this.board() });
    this.view.render(dt, !p.dead && !this.view.scoped(ads), !p.dead);
  }

  /** What somebody stands on. */
  under({ x, y, z }) { return this.world.raycast(x, y + 0.3, z, 0, -1, 0, 0.8)?.solid.mat; }

  /** Somebody's footsteps. Returns how far into the next one they are. */
  steps(a, b, stride) {
    if (!a || !b || b.dead || !b.ground) return stride;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d > 1 || (stride += d) <= 2.2) return stride;
    this.sound.foot('step', this.under(b), { at: [b.x, b.y, b.z], gain: b.eye < 1.3 ? 0.15 : 0.9, near: 2.5 }); return 0;
  }

  /** Everybody in this fight, best first: kills, deaths, headshots, and assists where somebody could have helped. */
  table() {
    if (this.mode === 'practice') return this.bots.ranking().map((f) => ({ name: f.name, me: !!f.you, k: f.kills, d: f.deaths, h: f.heads, a: f.assists }));
    return [0, 1].map((i) => ({ name: this.names[i], me: i === this.side, side: i, k: this.score[i], d: this.score[1 - i], h: this.heads[i] })).sort((a, b) => b.k - a.k);
  }

  board() {
    const all = this.table(), mine = all.find((r) => r.me), rival = all.find((r) => !r.me), sub = `First to ${this.limit}`, both = { mine, me: mine.name, pts: `${mine.k} : ${rival.k}`, them: rival.name };
    if (this.mode === 'practice') return { ...both, sub, left: null, net: '' };
    const wait = this.liveAt - this.net.serverNow();
    if (wait > 0 && this.net.offset !== null) this.hud.banner(`${Math.ceil(wait / 1000)}`, 0.2);
    return { ...both, sub, left: Math.min(this.endAt - this.net.serverNow(), MATCH.minutes * 60000), net: `${Math.round(this.net.rtt)} ms` };
  }

  flyover(dt) {
    this.orbit += dt * 0.035;
    const a = this.orbit + 0.6, [x, y, z] = this.view.place?.look.fly ?? [0, 0, 0], pos = [Math.cos(a) * x, y, Math.sin(a) * z];
    this.view.aim(pos, Math.atan2(pos[0], pos[2]), -0.34, 0, View.vfov(80));
    this.view.render(dt, false);
  }
}
