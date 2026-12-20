// Practice: a free-for-all between you and some bots. A bot is a player like any other: the same legs, rifle and hit test
// (player.js, hit.js), and all it can do is press the buttons and turn its head. What it knows is what it has seen, with
// the time it takes to notice, or heard. Its shots go where it is looking, so it misses the way people miss.
import { BTN, DT, FINALE, GUN, LIFE, MOVE, PISTOL, PRACTICE } from './config.js';
import { aimDir, canFire, harm, newPlayer, stepPlayer } from './player.js';
import { trace } from './hit.js';
import { JUMP, pickSpawn } from './nav.js';
import { Tape } from './tape.js';

export const NAMES = ['Magpie', 'Osprey', 'Tinker', 'Vesper', 'Halyard', 'Bosun', 'Cinder', 'Marlin'];
const TAU = Math.PI * 2, turn = (a) => a - TAU * Math.round(a / TAU), clamp = (v, m) => Math.max(-m, Math.min(m, v)), mix = (a, b, k) => a + (b - a) * k;
const yawTo = (a, b) => Math.atan2(a.x - b.x, a.z - b.z), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Skirmish {
  constructor(world, { count = 5, rnd = Math.random, limit = PRACTICE.kills } = {}) {
    Object.assign(this, { world, nav: world.nav, rnd, limit, t: 0, seq: 0, still: false, last: [], winner: null, ended: false });
    this.you = { you: true, name: 'You', p: null, yaw: 0, pitch: 0, kills: 0, deaths: 0, heads: 0, assists: 0, hurtBy: new Set(), backAt: 0 };
    const names = NAMES.slice().sort(() => rnd() - 0.5);
    this.bots = Array.from({ length: count }, (_, i) => ({ name: names[i % names.length], i, kills: 0, deaths: 0, heads: 0, assists: 0, hurtBy: new Set(), backAt: 0, skill: 0.35 + 0.5 * ((i + rnd()) / count), p: null }));
    this.all = [this.you, ...this.bots]; this.tape = new Tape(this.all.length);
    this.you.p = newPlayer(this.place(this.you));
    for (const b of this.bots) this.birth(b);
  }

  between(a, b) { return a + this.rnd() * (b - a); }
  /** Everybody, best first. */
  ranking() { return this.all.slice().sort((a, b) => b.kills - a.kills || a.deaths - b.deaths); }
  living(but) { return this.all.filter((f) => f !== but && f.p && !f.p.dead); }

  place(f) {
    const at = pickSpawn(this.nav, this.living(f).map((e) => e.p), { last: this.last, rnd: this.rnd, near: 14 });
    this.last.push(at); if (this.last.length > this.all.length + 2) this.last.shift();
    this.tape.born(this.all.indexOf(f)); f.yaw = at.yaw; f.pitch = 0; return (f.at = at);
  }

  birth(b) {
    b.p = newPlayer(this.place(b)); b.was = { ...b.p };
    Object.assign(b, { known: new Map(), foe: null, path: null, step: 0, goal: null, hold: 0, look: b.yaw, lookAt: 0, scan: b.yaw, off: { y: 0, p: 0 }, want: { y: 0, p: 0 }, shakeAt: 0, side: 0, sideAt: 0, low: 0, fireAt: 0, heard: null, stuck: 0, spot: { x: b.p.x, z: b.p.z }, slideAt: this.t + this.between(2, 6), dash: 0, hop: 0, quick: false, close: 0, quirk: this.rnd() * 1000 });
  }

  /** One tick for everybody but you. Returns what happened, in order: { shot }, { kill }, { spawn }, and { over, film } once, a moment after somebody has enough kills. */
  step() {
    const out = []; this.out = out; this.t += DT;
    if (this.ended) return out;
    if (!this.still) this.move(out);
    this.record();
    if (this.winner && this.t >= this.endAt) { this.ended = true; out.push({ over: this.winner, film: this.tape.cut() }); }
    return out;
  }

  record() { this.all.forEach((f, i) => { this.tape.did(i, f.p, f.yaw, f.pitch); this.tape.was(i, this.t * 1000, f.p, f.yaw, f.pitch); }); }

  move(out) {
    for (const b of this.bots) {
      if (b.p.dead) { if (this.t >= b.backAt) { this.birth(b); out.push({ spawn: b }); } else { b.was = { ...b.p }; stepPlayer(b.p, { s: 0, b: 0, mx: 0, mz: 0, yaw: b.yaw, pitch: b.pitch }, this.world); } continue; }
      if ((Math.round(this.t / DT) + b.i) % 6 === 0) this.notice(b);
      const cmd = this.think(b); b.was = { ...b.p };
      const ev = stepPlayer(b.p, cmd, this.world); if (ev.shot) this.shoot(b, ev.shot);
      if (b.p.y < -5) b.p.dead = 1;                                     // never happens, but a bot must not be lost for good
    }
    if (this.you.p.dead && this.t >= this.you.backAt) { this.you.p = newPlayer(this.place(this.you)); out.push({ spawn: this.you }); }
  }

  /** Anyone's bullet, yours too. drawn: where your screen had the bots when you clicked, `late` seconds ago. */
  shoot(by, shot, drawn, late = 0) {
    const r = trace(this.world, shot.o, shot.d, this.living(by).map((f) => { const { x, y, z, eye } = drawn?.[f.i] ?? f.p; return { x, y, z, eye, of: f }; })), hit = this.winner ? null : r.target?.of ?? null;
    this.out.push({ shot: { by, gun: shot.gun, o: shot.o, end: r.end, n: r.n, hit, head: r.head } });
    for (const b of this.bots) {                                        // a rifle in a dock is heard by everyone, and points at whoever fired it
      if (b === by || b.p.dead) continue; const d = flat(b.p, by.p); if (b === hit || this.rnd() < 1.1 - d / 60) b.heard = { x: by.p.x + this.between(-2, 2), y: by.p.y, z: by.p.z + this.between(-2, 2), at: this.t + this.between(0.15, 0.5), hurt: b === hit };
    }
    if (!hit) return;
    const p = hit.p; if (p.hp >= LIFE.hp) hit.hurtBy.clear(); hit.hurtBy.add(by);      // healed up: whoever did that has no part in what comes next
    p.hp -= harm(shot.gun, r.head, r.dist); p.calm = 0; p.ads = 0; p.flinch = GUN.flinch; if (!hit.you) { hit.off.y += this.between(-0.05, 0.05); hit.off.p += 0.03; }
    if (p.hp > 0) return;
    p.hp = 0; p.dead = 1; by.kills++; hit.deaths++; if (r.head) by.heads++;
    hit.backAt = this.t + LIFE.respawn + (hit.you ? 0 : this.between(0, 1.5));
    const assists = [...hit.hurtBy].filter((f) => f !== by); for (const f of assists) f.assists++; hit.hurtBy.clear();
    this.out.push({ kill: { by, who: hit, gun: shot.gun, head: r.head, dist: Math.round(r.dist), assists } });
    if (by.kills >= this.limit) {
      this.winner = by; this.endAt = this.t + FINALE.hold; this.record();
      this.tape.kill({ by: this.all.indexOf(by), who: this.all.indexOf(hit), gun: shot.gun, at: this.t * 1000, seen: (this.t - late) * 1000, o: shot.o, d: shot.d, end: r.end, head: r.head, dist: Math.round(r.dist) });
    }
  }

  // ---- what a bot knows
  sees(b, e) {
    const p = b.p, q = e.p, d = flat(p, q), off = Math.abs(turn(yawTo(p, q) - b.yaw)); if (off > (p.ads > 0.6 && !p.gun ? 0.45 : 1.05) && d > 4) return false;
    const eye = [p.x, p.y + p.eye, p.z]; return this.world.clear(...eye, q.x, q.y + q.eye + 0.03, q.z) || this.world.clear(...eye, q.x, q.y + q.eye * 0.6, q.z);
  }

  notice(b) {
    for (const e of this.all) {
      if (e === b) continue;
      const k = b.known.get(e); if (e.p.dead) { if (k) b.known.delete(e); continue; }
      if (this.sees(b, e)) {
        const d = flat(b.p, e.p), off = Math.abs(turn(yawTo(b.p, e.p) - b.yaw));
        if (k?.now) Object.assign(k, { x: e.p.x, y: e.p.y, z: e.p.z, at: this.t });
        else b.known.set(e, { now: true, x: e.p.x, y: e.p.y, z: e.p.z, at: this.t, from: this.t + (k && this.t - k.at < 1.5 ? 0.12 : mix(0.62, 0.26, b.skill) + d * 0.004 + off * 0.18 + this.between(0, 0.2)) });
      } else if (k) { k.now = false; if (this.t - k.at > 5) b.known.delete(e); }
    }
    // whoever is closest to the sights, near, and not already somebody else's problem
    let best = null, least = Infinity;
    for (const [e, k] of b.known) {
      if (!k.now || this.t < k.from) continue;
      const busy = this.bots.filter((o) => o !== b && !o.p.dead && o.foe === e).length, v = flat(b.p, e.p) * 0.025 + Math.abs(turn(yawTo(b.p, e.p) - b.yaw)) * 0.8 + busy * 0.7 - (b.foe === e ? 0.5 : 0);
      if (v < least) { least = v; best = e; }
    }
    if (best !== b.foe) {
      const lost = b.foe && !best ? b.known.get(b.foe) : null; b.foe = best;
      if (best) {
        const wild = mix(0.085, 0.035, b.skill); b.off = { y: this.between(-wild, wild), p: this.between(-wild, wild) * 0.6 }; b.fireAt = this.t + mix(0.5, 0.2, b.skill) + this.between(0, 0.3); b.aimHead = this.rnd() < mix(0.2, 0.6, b.skill); b.plant = this.rnd() < 0.4; b.quick = this.rnd() < mix(0.55, 0.95, b.skill); b.hold = 0;
      } else if (lost && this.rnd() < 0.6) this.go(b, lost);             // gone round a corner: go and look
    }
  }

  // ---- where it goes
  go(b, at) {
    const to = this.nav.near(at), from = this.nav.near(b.p); if (!to || !from) return false;
    const salt = this.rnd() * 1000, bias = (i) => 1 + 1.6 * Math.abs(Math.sin((Math.floor(this.nav.nodes[i].x / 5) * 12.9898 + Math.floor(this.nav.nodes[i].z / 5) * 78.233 + salt) * 43.7));
    const path = this.nav.route(from, to, bias); if (!path) return false;
    b.path = path; b.step = Math.min(1, path.length - 1); b.goal = to; b.hold = 0; return true;
  }

  wander(b) {
    const N = this.nav.nodes, r = this.rnd(), others = this.living(b); let at = null;
    if (r < 0.45 && others.length) { const e = others[Math.floor(this.rnd() * others.length)].p; at = { x: e.x + this.between(-12, 12), y: e.y, z: e.z + this.between(-8, 8) }; }    // toward the noise
    else for (let n = 0; n < 12; n++) { at = N[Math.floor(this.rnd() * N.length)]; if (flat(at, b.p) > 12 && (r > 0.7 || at.y > (this.nav.map.high ?? 4))) break; }                                            // up high, or anywhere at all
    this.go(b, at);
  }

  /** Somewhere close that whoever is shooting cannot see. */
  hide(b, from) {
    const N = this.nav.nodes; let best = null, least = Infinity;
    for (let n = 0; n < 40; n++) {
      const a = N[Math.floor(this.rnd() * N.length)], d = flat(a, b.p) + Math.abs(a.y - b.p.y) * 2; if (d > 13 || d < 1.5 || d > least) continue;
      if (!this.world.clear(from.x, from.y + from.eye, from.z, a.x, a.y + 1.4, a.z)) { least = d; best = a; }
    }
    return best && this.go(b, best);
  }

  // ---- one tick of buttons
  think(b) {
    const p = b.p, t = this.t, foe = b.foe && !b.foe.p.dead ? b.foe : null, k = foe && b.known.get(foe); let btn = 0, wx = 0, wz = 0, fire = null;
    const eye = [p.x, p.y + p.eye, p.z];

    if (b.heard && t > b.heard.at) {
      const h = b.heard; b.heard = null;
      if (!foe) { b.look = yawTo(p, h); b.lookAt = t + this.between(0.8, 1.6); if (h.hurt && this.rnd() < 0.5) this.hide(b, { ...h, eye: 1.6 }); else if (b.hold > 0 && this.rnd() < 0.4) this.go(b, h); }
    }
    if (foe && p.hp <= LIFE.hp - GUN.bodyDamage && !b.fled && this.rnd() < 0.7) { b.fled = true; this.hide(b, foe.p); } else if (p.hp > LIFE.hp - 1) b.fled = false;

    // ---- legs
    const fleeing = b.fled && b.path;
    if (foe && !fleeing) {
      b.path = null;
      if (t > b.sideAt) { b.side = b.plant && p.bolt <= 0 ? 0 : this.rnd() < 0.5 ? -1 : 1; b.sideAt = t + this.between(0.35, 1.0); b.low = this.rnd() < 0.2 ? t + 0.7 : b.low; if (this.rnd() < 0.05) b.hop = 2; }
      const a = yawTo(p, foe.p); wx = Math.cos(a) * b.side; wz = -Math.sin(a) * b.side;
      const far = this.world.ground(p.x + wx * 0.7, p.y + 0.5, p.z + wz * 0.7, 1.2); if (b.side && (far === null || far < p.y - 0.5)) { b.side = -b.side; wx = -wx; wz = -wz; }
    } else if (b.path) {
      const n = b.path[b.step], end = b.step >= b.path.length - 1, d = flat(p, n), edge = b.path[b.step - 1]?.to.find((e) => e.n === n.i);
      if (d < (end ? 0.3 : 0.55) && Math.abs(p.y - n.y) < 1) { if (end) { b.path = null; b.goal = null; b.hold = this.rnd() < 0.35 ? 0.05 : this.between(0.8, 3.6); b.scan = this.nav.face(n) + this.between(-0.6, 0.6); b.peek = this.rnd() < 0.45; } else b.step++; }
      if (b.path) { const m = b.path[b.step], l = Math.max(0.01, flat(p, m)); wx = (m.x - p.x) / l; wz = (m.z - p.z) / l; if (edge?.how === JUMP && p.ground && (n.y > p.y + 0.3 || d > 1.6)) b.hop = Math.max(b.hop, 2); }
    } else if ((b.hold -= DT) <= 0) this.wander(b);
    if (b.hop > 0 && --b.hop >= 0) btn |= BTN.JUMP;
    if ((wx || wz) && (b.stuck += DT) > 0.7) { const moved = Math.hypot(p.x - b.spot.x, p.z - b.spot.z); if (moved < 0.35) { if (b.jammed) { b.path = null; b.hold = 0; b.side = -b.side; } else b.hop = 2; b.jammed = !b.jammed; } else b.jammed = false; b.stuck = 0; b.spot = { x: p.x, z: p.z }; }

    // ---- hands: the pistol while somebody is close and the rifle is being worked, the rifle again when that is over
    const gap = foe ? flat(p, foe.p) : Infinity; if (foe && gap < 18) b.close = t;
    if (!p.gun && !p.draw && b.quick && gap < 10 && (p.bolt > 0.25 || p.reload > 0.3 || gap < 4.5)) { btn |= BTN.PISTOL; b.fireAt = t + PISTOL.draw + mix(0.3, 0.06, b.skill); }
    else if (p.gun && !p.draw && t - b.close > 1.2) { btn |= BTN.RIFLE; b.fireAt = Math.max(b.fireAt, t + GUN.draw); }

    // ---- head: at the enemy, at a noise, along the way, or over the view it is holding
    let yaw = b.yaw, pitch = 0, rate = 7;
    if (foe) {
      const q = foe.p, y = q.y + (b.aimHead ? q.eye + 0.05 : q.eye * 0.72), dx = q.x - p.x, dz = q.z - p.z; yaw = yawTo(p, q); pitch = Math.atan2(y - eye[1], Math.hypot(dx, dz)); rate = 13;
      // the hand: an error that settles as it aims, and never quite goes, worse against something crossing fast
      if (t > b.shakeAt) { b.shakeAt = t + this.between(0.12, 0.3); const cross = Math.abs(Math.cos(yaw) * q.vx - Math.sin(yaw) * q.vz) / Math.max(4, Math.hypot(dx, dz)), s = mix(0.036, 0.014, b.skill) + cross * mix(0.16, 0.08, b.skill); b.want = { y: this.between(-s, s), p: this.between(-s, s) * 0.7 }; }
      const c = 1 - Math.exp(-DT * mix(4.5, 8, b.skill)); b.off.y = mix(b.off.y, b.want.y, c); b.off.p = mix(b.off.p, b.want.p, c); yaw += b.off.y; pitch += b.off.p;
      if (gap > (p.gun ? 7 : 5)) btn |= BTN.SCOPE;
    } else if (t < b.lookAt) yaw = b.look;
    else if (b.path) { const m = b.path[Math.min(b.path.length - 1, b.step + 2)]; if (flat(p, m) > 0.6) yaw = yawTo(p, m); pitch = clamp(Math.atan2(m.y - p.y, Math.max(2, flat(p, m))), 0.5); yaw += Math.sin(t * 0.9 + b.quirk) * 0.35 * (flat(p, b.goal) > 5 ? 1 : 0.3); rate = 6; }
    else { yaw = b.scan + Math.sin(t * 0.8 + b.quirk) * 0.5; rate = 3; if (b.peek && b.hold > 0.5) { btn |= BTN.SCOPE; yaw = b.scan + Math.sin(t * 0.5 + b.quirk) * 0.22; } }
    const most = (p.ads > 0.5 && !p.gun ? 5 : 11) * DT, ease = 1 - Math.exp(-DT * rate);
    b.yaw = turn(b.yaw + clamp(turn(yaw - b.yaw) * ease, most)); b.pitch += clamp((pitch - b.pitch) * ease, most);

    // ---- pace: run when nobody is about, slide now and then
    const sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), mx = cs * wx - sn * wz, mz = -sn * wx - cs * wz;
    if (!foe || fleeing) {
      if (mz > 0.6 && b.path && b.path.length - b.step > 3 && t > b.lookAt) { btn |= BTN.SPRINT; if (t > b.slideAt && p.sprint && p.ground && b.path.length - b.step > 7) { b.dash = t + 0.7; b.slideAt = t + this.between(3.5, 10); } }
      if (t < b.dash) btn |= BTN.CROUCH;
    } else if (t < b.low) btn |= BTN.CROUCH;
    if (!foe && p.ammo <= 2 && p.reload <= 0 && p.bolt <= 0 && Math.round(t / DT) % 8 === 0) btn |= BTN.RELOAD;

    // ---- trigger: scope up, sights where it means them to be, and nothing in between
    if (foe && k?.now && t > b.fireAt && canFire(p) && (p.ads >= GUN.trueAt || gap <= (p.gun ? 7 : 5)) && Math.max(Math.abs(turn(yaw - b.yaw)), Math.abs(pitch - b.pitch)) < (p.gun ? 0.03 : 0.012)) {
      const d = aimDir(b.yaw, b.pitch), wall = this.world.raycast(...eye, ...d, GUN.range);
      if (!wall || wall.dist > Math.hypot(foe.p.x - p.x, foe.p.y - p.y, foe.p.z - p.z) - 1) { fire = { o: eye, yaw: b.yaw, pitch: b.pitch, t: 0 }; b.fireAt = t + (p.gun ? PISTOL.gap + mix(0.3, 0.08, b.skill) + this.between(0, 0.15) : GUN.bolt + mix(0.45, 0.1, b.skill) + this.between(0, 0.35)); b.plant = this.rnd() < 0.3; b.sideAt = 0; b.aimHead = this.rnd() < mix(0.2, 0.6, b.skill); }
    }
    return { s: ++this.seq, b: btn, mx, mz, yaw: b.yaw, pitch: b.pitch, ...(fire ? { f: fire } : {}) };
  }

  /** A bot as drawn between two ticks. */
  seen(b, k) {
    const p = b.p, q = b.was, m = (n) => q[n] + (p[n] - q[n]) * k;
    return { x: m('x'), y: m('y'), z: m('z'), eye: m('eye'), ads: m('ads'), yaw: b.yaw, pitch: b.pitch, dead: !!p.dead, ground: !!p.ground, bolt: p.bolt > 0, slide: p.slideT > 0, gun: p.gun };
  }
}
