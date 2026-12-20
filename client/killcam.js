// The final kill again, through the eyes of whoever fired: the seconds before it, then the shot and the fall in slow motion.
import { GUN, PISTOL, TICK } from '../shared/config.js';
import { trace } from '../shared/hit.js';
import { aimDir } from '../shared/player.js';
import { ADS, BOLT, DEAD, DRAW, EYE, FLAGS, GROUND, PITCH, RELOAD, SIDEARM, SLIDE, SPRINT, X, Y, YAW, Z, ZOOM, between, went } from '../shared/tape.js';
import { View } from './view.js';
import { Zoom, magOf } from './optics.js';
import { weapon } from './hud.js';
import { settings } from './settings.js';

const SLOW = 0.25, SETTLE = 0.4, smooth = (v) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
const gunOf = (q) => (q[FLAGS] & SIDEARM ? 1 : 0), body = (q) => ({ x: q[X], y: q[Y], z: q[Z], eye: q[EYE], yaw: q[YAW], pitch: q[PITCH], ads: q[ADS], dead: !!(q[FLAGS] & DEAD), ground: !!(q[FLAGS] & GROUND), slide: !!(q[FLAGS] & SLIDE), bolt: q[BOLT] > 0, gun: gunOf(q) });
/** What is in those hands, as the rifle and the sounds want it. */
const hold = (q) => { const gun = gunOf(q); return { ads: q[ADS], gun, draw: q[DRAW] ?? 0, bolt: gun ? 0 : q[BOLT], gap: gun ? q[BOLT] : 0, reload: q[RELOAD], clip: PISTOL.mag }; };

export class Killcam {
  /** film: Tape.cut(). done() comes once, at the end or when it is skipped; the last picture stays up behind whatever follows. */
  constructor(game, film, name, done) {
    Object.assign(this, { game, film, done, f: 0, at: 0, t: 0, ended: false, kick: { p: 0, y: 0, vp: 0, vy: 0 }, zoom: new Zoom(), strides: film.rest.map(() => 0), was: null });
    this.aim = { yaw: Math.atan2(-film.d[0], -film.d[2]), pitch: Math.asin(film.d[1]) };
    game.view.clear(); game.view.hidePlayers();
    game.hud.film(`${name}, ${film.gun || film.head ? weapon(film.gun, film.head) : 'body shot'}, ${film.dist} m`);
  }

  /** Real time until just before the shot, slow while the bullet lands and the body goes down. */
  speed() {
    const left = (this.film.shot - this.f) / TICK;
    return left > 0 ? mix(SLOW, 1, smooth((left - 0.04) / 0.22)) : mix(SLOW, 1, smooth((-left - 0.3) / 0.25));
  }

  frame(dt) {
    const last = this.film.own.length - 1; this.t += dt;
    if (this.ended) return this.draw(0);
    if (this.t > 1 && this.game.input.fresh()) return this.skip();            // not by a key somebody was still pressing from the fight
    const slow = Math.min(dt, 0.1) * this.speed(); this.f = Math.min(last, this.f + slow * TICK);
    while (this.at < Math.floor(this.f)) this.happen(++this.at);
    this.draw(slow);
    if (this.f >= last) this.end();
  }

  skip() { if (this.ended) return; this.f = this.at = this.film.own.length - 1; this.draw(1); this.end(); }
  end() { this.ended = true; this.game.hud.film(null); this.done(); }

  /** What was heard and seen to happen at pose number i. */
  happen(i) {
    const { film, game } = this, { view, sound, hud, world } = game, a = film.own[i - 1], b = film.own[i], final = i === film.shot, near = i > film.shot - 12 ? 0.6 : 1;
    if (went(a, b)) {
      sound.gun(gunOf(b), null, true, near); view.fired(b[ADS]); this.kick.vp += gunOf(b) ? 0.42 : 1.28; this.kick.vy += (Math.random() - 0.5) * 0.5;
      if (final) { view.blood(film.end); hud.hit(film.head); sound.play(film.head ? 'hitHead' : 'hit', { gain: 0.8 }); }
      else { const r = trace(world, [b[X], b[Y] + b[EYE], b[Z]], aimDir(b[YAW], b[PITCH]), []); if (r.n) game.hitWall(r.end, r.n); }
    } else if (i < film.shot) game.work(hold(a), hold(b));
    film.rest.forEach(({ at }, n) => {
      const p = at[i - 1], q = at[i];
      if (went(p, q)) { const o = [q[X], q[Y] + q[EYE], q[Z]], r = trace(world, o, aimDir(q[YAW], q[PITCH]), []); sound.gun(gunOf(q), o, false, near); view.flash([o[0], o[1] - 0.12, o[2]], r.end, gunOf(q)); if (r.n) game.hitWall(r.end, r.n); }
      this.strides[n] = game.steps(body(p), body(q), this.strides[n]);
    });
  }

  draw(dt) {
    const { film, game, f } = this, { view, hud, sound, world } = game, { own, shot } = film, i = Math.floor(f), next = Math.min(i + 1, own.length - 1);
    const q = between(own[i], own[next], f - i), S = own[shot], left = (shot - f) / TICK, K = this.kick, t = Math.min(dt, 0.05);
    K.p += K.vp * t; K.y += K.vy * t; K.vp -= (K.p * 150 + K.vp * 19) * t; K.vy -= (K.y * 150 + K.vy * 19) * t;

    // the recording has the hand but not the breathing: settle onto the line the bullet really took, then watch the body down
    const on = left > 0 ? smooth(1 - left / SETTLE) : 1, o = [S[X], S[Y] + S[EYE], S[Z]], pos = [q[X], q[Y] + q[EYE], q[Z]].map((v, n) => v + (film.o[n] - o[n]) * on);
    let yaw = q[YAW] + Math.atan2(Math.sin(this.aim.yaw - S[YAW]), Math.cos(this.aim.yaw - S[YAW])) * on, pitch = q[PITCH] + (this.aim.pitch - S[PITCH]) * on, ads = q[ADS], zoom = q[ZOOM];
    const bodies = film.rest.map(({ at }) => body(between(at[i], at[next], f - i))), hit = film.rest.findIndex((r) => r.i === film.who);
    if (left <= 0) {
      const v = bodies[hit], k = smooth(-left / 0.2), to = [mix(film.end[0], v.x, k), mix(film.end[1], v.y + 0.3, smooth(-left / 0.5) * 0.75), mix(film.end[2], v.z, k)].map((c, n) => c - pos[n]);
      yaw = Math.atan2(-to[0], -to[2]); pitch = Math.atan2(to[1], Math.hypot(to[0], to[2])); ads = S[ADS]; zoom = S[ZOOM];
    }
    const was = this.was ?? { yaw, pitch }, look = { dyaw: yaw - was.yaw, dpitch: pitch - was.pitch }; this.was = { yaw, pitch };
    yaw += K.y; pitch = Math.max(-1.56, Math.min(1.56, pitch + K.p));

    const flag = q[FLAGS], side = gunOf(q), v = [X, Y, Z].map((n) => (own[next][n] - own[i][n]) * TICK), ground = flag & GROUND ? 1 : 0;
    view.aim(pos, yaw, pitch, flag & SLIDE ? 0.04 : 0, View.vfov(settings.fov, magOf(side ? PISTOL.zoom : this.zoom.update(dt, zoom, ads), ads)));
    bodies.forEach((b, n) => view.drawPlayer(n, b, dt));
    view.drawSelf({ ...body(q), yaw, pitch, ads }, dt);
    view.rifle.update(dt, { ...hold(q), ads, ground, sprint: flag & SPRINT ? 1 : 0, vx: v[0], vy: v[1], vz: v[2] }, look);
    sound.listen(pos, yaw, pitch);
    if (!this.ended) hud.reel(dt, { ads, zoom }, ads > 0.6 && !side ? world.raycast(...pos, ...aimDir(yaw, pitch), GUN.range)?.dist : null, view.rifle.lens, view.rifle.shown);
    view.render(dt, !view.scoped(ads), !this.ended);
  }
}
