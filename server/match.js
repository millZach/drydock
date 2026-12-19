// One 1v1 match. The server runs every command itself; a client never reports a hit, only where it
// was looking and which moment of the enemy it had on screen.
import { BTN, DEFAULT_MODS, GUN, LIFE, MATCH, MODS, TICK } from '../shared/config.js';
import { SPAWNS } from '../shared/map.js';
import { newPlayer, stepPlayer } from '../shared/player.js';
import { trace } from '../shared/hit.js';

const ALL_BTN = Object.values(BTN).reduce((a, b) => a | b, 0);
const MAX_QUEUE = 40;         // commands held for one player; more than this is dropped
const BURST = 15;             // how far a player may catch up after a network stall, in ticks
const HISTORY = TICK;         // one second of positions for rewinding
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Reject anything malformed; clamp the rest. */
export function cleanCmd(c, lastSeq) {
  if (!c || !Number.isSafeInteger(c.s) || c.s <= lastSeq || !num(c.mx) || !num(c.mz) || !num(c.yaw) || !num(c.pitch)) return null;
  const pitch = (v) => Math.max(-1.56, Math.min(1.56, v));
  const out = {
    s: c.s, b: (c.b | 0) & ALL_BTN,
    mx: Math.max(-1, Math.min(1, c.mx)), mz: Math.max(-1, Math.min(1, c.mz)),
    yaw: c.yaw, pitch: pitch(c.pitch),
  };
  const f = c.f;
  if (f && Array.isArray(f.o) && f.o.length === 3 && f.o.every(num) && num(f.yaw) && num(f.pitch) && num(f.t)) {
    out.f = { o: [f.o[0], f.o[1], f.o[2]], yaw: f.yaw, pitch: pitch(f.pitch), t: f.t };
  }
  return out;
}

export class Match {
  /** `people` is two { name, send(msg) }. `onEnd(match)` fires once, when the result is in. */
  constructor(world, people, now, onEnd) {
    this.world = world;
    this.onEnd = onEnd;
    this.mods = { ...DEFAULT_MODS };
    this.phase = 'count';
    this.liveAt = now + MATCH.countdown * 1000;
    this.endAt = this.liveAt + MATCH.minutes * 60000;
    this.tickNo = 0;
    this.sides = people.map((who, i) => ({
      who, i, queue: [], last: 0, tokens: BURST, history: [], yaw: 0, pitch: 0,
      kills: 0, shots: 0, hits: 0, heads: 0, respawnAt: 0, p: null, dirty: true,
    }));
    this.sides.forEach((s) => this.spawn(s, SPAWNS[s.i][1], now, true));
    this.sides.forEach((s) => s.who.send({
      t: 'start', you: s.i, names: people.map(w => w.name), spawn: s.spawnAt, mods: this.mods,
      now, liveAt: this.liveAt, endAt: this.endAt, kills: MATCH.kills,
    }));
  }

  other(s) { return this.sides[1 - s.i]; }
  all(msg) { for (const s of this.sides) s.who.send(msg); }

  spawn(s, at, now, quiet = false) {
    const b = s.p ? s.p.b : 0;
    s.p = newPlayer(at);
    s.p.b = b;                 // a button held through death is not a fresh press
    s.yaw = at.yaw; s.pitch = 0;
    s.spawnAt = at;
    s.history.length = 0;      // never rewind someone back to where they died
    s.dirty = true;
    this.remember(s, now);
    if (!quiet) this.all({ t: 'spawn', who: s.i, at });
  }

  /** The spawn the enemy can't see that is farthest from them. Either end may be used. */
  pickSpawn(s) {
    const e = this.other(s).p;
    let best = null, bestScore = -Infinity;
    for (const at of SPAWNS.flat()) {
      const seen = !e.dead && this.world.clear(e.x, e.y + e.eye, e.z, at.x, at.y + 1.5, at.z);
      const score = Math.hypot(at.x - e.x, at.y - e.y, at.z - e.z) - (seen ? 1000 : 0);
      if (score > bestScore) { bestScore = score; best = at; }
    }
    return best;
  }

  receive(who, cmds) {
    const s = this.sides.find(x => x.who === who);
    if (!s || !Array.isArray(cmds)) return;
    for (const raw of cmds.slice(0, MAX_QUEUE)) {
      const newest = s.queue.length ? s.queue[s.queue.length - 1].s : s.last;
      const c = cleanCmd(raw, newest);
      if (c && s.queue.length < MAX_QUEUE) s.queue.push(c);
    }
  }

  setMod(key, on) {
    if (!Object.hasOwn(MODS, key)) return;
    this.mods = { ...this.mods, [key]: !!on };
    this.all({ t: 'mods', mods: this.mods });
  }

  remember(s, now) {
    const p = s.p;
    s.history.push({ t: now, x: p.x, y: p.y, z: p.z, eye: p.eye, dead: p.dead });
    if (s.history.length > HISTORY) s.history.shift();
  }

  /** Where a player was at server time `t`. */
  rewind(s, t) {
    const h = s.history;
    let i = h.length - 1;
    while (i > 0 && h[i].t > t) i--;
    const a = h[i], b = h[i + 1];
    if (!b || t <= a.t) return a;
    const k = (t - a.t) / (b.t - a.t), m = (q) => a[q] + (b[q] - a[q]) * k;
    return { x: m('x'), y: m('y'), z: m('z'), eye: m('eye'), dead: b.dead };
  }

  tick(now) {
    if (this.phase === 'over') return;
    this.tickNo++;
    if (this.phase === 'count' && now >= this.liveAt) { this.phase = 'live'; this.all({ t: 'live' }); }

    for (const s of this.sides) {
      s.tokens = Math.min(BURST, s.tokens + 1);
      while (s.queue.length && s.tokens > 0 && this.phase !== 'over') {
        s.tokens--;
        const c = s.queue.shift();
        s.last = c.s; s.yaw = c.yaw; s.pitch = c.pitch;
        const ev = stepPlayer(s.p, c, this.world, this.mods, this.phase !== 'live');
        if (ev.shot) this.shoot(s, ev.shot, c.f.t, now);
      }
    }
    if (this.phase === 'over') return;

    for (const s of this.sides) {
      if (s.p.dead && now >= s.respawnAt) this.spawn(s, this.pickSpawn(s), now);
      this.remember(s, now);
    }
    if (this.phase === 'live' && now >= this.endAt) return this.finish('time');
    this.snapshot(now);
  }

  /** Accept the camera position the shot was aimed from when it is close to the real eye. */
  origin(s, o) {
    const p = s.p, ey = p.y + p.eye;
    const ok = Math.hypot(o[0] - p.x, o[1] - ey, o[2] - p.z) <= MATCH.eyeTolerance && this.world.clear(p.x, ey, p.z, o[0], o[1], o[2]);
    return ok ? o : [p.x, ey, p.z];
  }

  shoot(s, shot, seenAt, now) {
    const e = this.other(s);
    const t = Math.max(now - MATCH.rewindMs, Math.min(now, seenAt));
    const then = this.rewind(e, t);
    const o = this.origin(s, shot.o);
    const r = trace(this.world, o, shot.d, e.p.dead || then.dead ? [] : [then]);
    s.shots++;
    this.all({ t: 'shot', by: s.i, o: o.map(r3), end: r.end.map(r3), n: r.n && r.n.map(r3), hit: r.target ? (r.head ? 2 : 1) : 0 });
    if (!r.target) return;

    s.hits++; if (r.head) s.heads++;
    e.p.hp = r.head ? 0 : e.p.hp - GUN.bodyDamage;
    e.p.calm = 0; e.p.ads = 0; e.p.flinch = GUN.flinch; e.p.grip = 0;
    e.dirty = true;
    if (e.p.hp > 0) return;
    e.p.hp = 0; e.p.dead = 1;
    e.respawnAt = now + LIFE.respawn * 1000;
    s.kills++;
    this.all({ t: 'kill', by: s.i, head: r.head, dist: Math.round(r.dist), score: this.score() });
    if (s.kills >= MATCH.kills) this.finish('kills');
  }

  score() { return this.sides.map(s => s.kills); }

  snapshot(now) {
    for (const s of this.sides) {
      const e = this.other(s), q = e.p;
      const msg = {
        t: 's', n: r3(now), a: s.last,
        e: [r3(q.x), r3(q.y), r3(q.z), r3(e.yaw), r3(e.pitch), r3(q.eye), r3(q.ads), q.dead, q.grip > 0 ? 1 : 0, q.bolt > 0 ? 1 : 0, q.ground],
      };
      // your own state is only for correcting predictions, so a third of the rate is plenty
      if (s.dirty || this.tickNo % 3 === 0) { msg.p = s.p; s.dirty = false; }
      s.who.send(msg);
    }
  }

  finish(why, winner) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    const [a, b] = this.score();
    const win = winner ?? (a === b ? -1 : a > b ? 0 : 1);
    this.all({ t: 'over', why, winner: win, score: [a, b], stats: this.sides.map(s => ({ shots: s.shots, hits: s.hits, heads: s.heads })) });
    this.onEnd?.(this);
  }

  /** Someone closed the tab or left: the other player wins. */
  drop(who) {
    const s = this.sides.find(x => x.who === who);
    if (s) this.finish('left', 1 - s.i);
  }
}
