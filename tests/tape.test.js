import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/world.js';
import { Skirmish } from '../shared/bots.js';
import { rayPlayer } from '../shared/hit.js';
import { newPlayer } from '../shared/player.js';
import { Match } from '../server/match.js';
import { BOLT, DEAD, EYE, FLAGS, GROUND, X, Y, YAW, Z, between } from '../shared/tape.js';
import { FINALE, GUN, MATCH, TICK } from '../shared/config.js';

const world = new World(), MS = 1000 / TICK, LEAD = FINALE.lead * TICK, HOLD = FINALE.hold * TICK;
const who = (q) => ({ x: q[X], y: q[Y], z: q[Z], eye: q[EYE] }), dead = (q) => !!(q[FLAGS] & DEAD);
const dice = (s) => () => ((s = Math.imul(s ^ (s >>> 15), s | 1), s ^= s + Math.imul(s ^ (s >>> 7), s | 61), (s ^ (s >>> 14)) >>> 0) / 4294967296);

/** What anybody watching would notice. Returns the one who is hit. */
function sound(film) {
  const foe = film.rest.find((r) => r.i === film.who).at, n = film.shot;
  assert.ok(rayPlayer(film.o, film.d, who(foe[n])), 'the bullet goes through the one it kills'); if (film.head) assert.ok(rayPlayer(film.o, film.d, who(foe[n])).head);
  assert.ok(!dead(foe[n]) && foe.slice(n + 1).every(dead), 'alive until the shot, dead from then on'); assert.ok(film.own[n][BOLT] > film.own[n - 1][BOLT] + 0.5, 'the rifle fires at that moment');
  assert.ok(Math.hypot(film.own[n][X] - film.o[0], film.own[n][Y] + film.own[n][EYE] - film.o[1], film.own[n][Z] - film.o[2]) <= MATCH.eyeTolerance);
  assert.equal(film.own.length, n + 1 + HOLD); for (const r of film.rest) assert.equal(r.at.length, film.own.length);
  const a = foe[n], b = foe[n + 1]; assert.ok(Math.hypot(a[X] - b[X], a[Z] - b[Z]) < 0.3, 'the body does not jump'); return foe;
}

/** A match one kill from its end: B runs across, A shoots B where A's late picture has B. */
function last({ late = 0, end = true, jump = false } = {}) {
  const log = [[], []], people = log.map((l, i) => ({ name: 'AB'[i], send: (m) => l.push(structuredClone(m)) })), m = new Match(world, people, 0, () => {}, () => 0); let now = 0, seq = 0;
  const step = (n, a = {}, b = {}) => { for (; n > 0; n--) { now += MS; seq++; people.forEach((p, i) => m.receive(p, [{ s: seq, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, ...[a, b][i] }])); m.tick(now); } };
  step(MATCH.countdown * TICK + 2); if (end) m.sides[0].kills = MATCH.kills - 1;
  const [p, q] = m.sides.map((s) => s.p); Object.assign(p, { x: 33, y: 0, z: 8 }); Object.assign(q, { x: 31, y: 0, z: -8 }); step(5 * TICK); Object.assign(q, { x: 31, z: -8 }); step(20, {}, { mx: 1, b: jump ? 1 : 0 });
  p.ads = 1; const then = m.rewind(m.sides[1], now - late), o = [p.x, p.y + p.eye, p.z], d = [then.x - o[0], then.y + then.eye + 0.05 - o[1], then.z - o[2]], l = Math.hypot(...d);
  step(1, { b: 8, yaw: 0.02, f: { o, yaw: Math.atan2(-d[0], -d[2]), pitch: Math.asin(d[1] / l), t: now - late } }, { mx: 1 });
  return { m, log, step, now: () => now, over: () => log[0].filter((x) => x.t === 'over') };
}

test('the fight goes on for a moment after the last kill, so the body falls on both screens', () => {
  const g = last(); assert.equal(g.log[0].filter((x) => x.t === 'kill').length, 1); assert.equal(g.over().length, 0);
  g.step(HOLD - 3); assert.equal(g.over().length, 0); assert.equal(g.log[0].filter((x) => x.t === 's').at(-1).e[7], 1, 'the winner is told that the other one is dead');
  g.step(4); assert.equal(g.over().length, 1); assert.deepEqual(g.over()[0].score, [10, 0]); assert.deepEqual(g.log[1].find((x) => x.t === 'over').film, g.over()[0].film, 'both see the same');
});

test('the film of the last kill shows what the winner saw, however late their picture was', () => {
  for (const late of [0, 60, 130, 300]) for (const jump of [false, true]) {
    const g = last({ late, jump }); assert.equal(g.log[0].filter((x) => x.t === 'kill').length, 1, `${late} ms`); g.step(HOLD + 1); const { film } = g.over()[0]; assert.equal(film.shot, LEAD - 1); const foe = sound(film);
    assert.ok(foe.at(-1)[FLAGS] & GROUND, 'lies on the ground at the end'); assert.ok(Math.abs(foe.at(-1)[Y]) < 0.2, `${foe.at(-1)[Y]} m up`);
    const size = JSON.stringify(g.over()[0]).length; assert.ok(size < 60000, `${size} bytes`);
  }
});

test('a film starts where the winner came back to life, time running out shows the last kill, and leaving shows nothing', () => {
  const g = last({ end: false }); g.step(HOLD + 60); assert.equal(g.over().length, 0); g.m.finish('time'); sound(g.over()[0].film);
  const h = last({ end: false }); h.step(10); h.m.finish('time'); sound(h.over()[0].film);
  const k = last(); k.step(10); k.m.drop(k.m.sides[1].who); assert.equal(k.over()[0].why, 'kills', 'leaving after losing is still losing'); sound(k.over()[0].film);
  const f = last({ end: false }); f.step(5); f.m.drop(f.m.sides[1].who); assert.equal(f.over()[0].film, null);
  const b = last({ end: false }); b.m.tape.born(0); b.m.tape.did(0, { ...newPlayer({ x: 33, y: 0, z: 8 }) }, 0, 0); assert.equal(b.m.tape.own[0].length, 1);
});

test('practice: every last kill makes a film that holds up', () => {
  for (let seed = 1; seed <= 14; seed++) {
    const g = new Skirmish(world, { rnd: dice(seed * 7919), limit: 2 }); let end = null; for (let i = 0; i < TICK * 240 && !end; i++) end = g.step().find((e) => e.over);
    assert.ok(end, `seed ${seed} ended`); assert.equal(g.all[end.film.by], end.over); assert.equal(end.film.rest.length, 5); sound(end.film);
  }
});

test('between two poses', () => {
  const a = [0, 0, 0, 1.62, 3.1, 0, 0, 1, 0, 0, 1], b = [0.1, 0, 0, 1.62, -3.1, 0, 0, 2, GUN.bolt, 0, 9], m = between(a, b, 0.5);
  assert.ok(Math.abs(Math.abs(m[YAW]) - Math.PI) < 0.03, 'turns the short way'); assert.equal(m[BOLT], 0, 'a rifle does not half fire'); assert.equal(m[FLAGS], 1); assert.equal(between(a, [9, ...b.slice(1)], 0.9), a, 'a respawn is not a slide');
});
