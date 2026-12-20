import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/world.js';
import { Lobby } from '../server/lobby.js';
import { Match, cleanCmd } from '../server/match.js';
import { GUN, LIFE, MATCH, TICK } from '../shared/config.js';
import { MOVE } from '../shared/config.js';

const world = new World();
const MS = 1000 / TICK;
const person = (name) => { const w = { name, log: [], send: (m) => w.log.push(structuredClone(m)) }; w.of = (t) => w.log.filter(m => m.t === t); return w; };

/** A live match with both players put in the open, 8 m apart on the +x end. */
function duel() {
  const a = person('A'), b = person('B');
  let ended = 0;
  const m = new Match(world, [a, b], 0, () => ended++, () => 0);
  const g = { m, a, b, now: 0, seq: [0, 0], ended: () => ended };
  g.step = (n = 1, cmds = [{}, {}]) => {
    for (let i = 0; i < n; i++) {
      g.now += MS;
      [a, b].forEach((w, k) => { if (cmds[k]) m.receive(w, [{ s: ++g.seq[k], b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, ...cmds[k] }]); });
      m.tick(g.now);
    }
  };
  g.place = (k, x, y, z) => Object.assign(m.sides[k].p, { x, y, z, vx: 0, vy: 0, vz: 0 });
  /** A shoots from the eye at a point, claiming to have seen the enemy at time t. */
  g.fire = (x, y, z, t = g.now, o) => {
    const p = m.sides[0].p, e = o ?? [p.x, p.y + p.eye, p.z];
    const d = [x - e[0], y - e[1], z - e[2]], l = Math.hypot(...d);
    p.ads = 1;
    g.step(1, [{ b: 8, f: { o: e, yaw: Math.atan2(-d[0], -d[2]), pitch: Math.asin(d[1] / l), t } }, {}]);
  };
  g.step(Math.ceil(MATCH.countdown * TICK) + 2);
  g.place(0, 33, 0, 4); g.place(1, 33, 0, -4);
  g.step(2);
  return g;
}
const HEAD = MOVE.eye + 0.05;

test('a head shot kills, and the kill is scored and announced to both', () => {
  const g = duel();
  g.fire(33, HEAD, -4);
  assert.equal(g.m.sides[1].p.dead, 1);
  for (const w of [g.a, g.b]) { assert.deepEqual(w.of('kill')[0].score, [1, 0]); assert.equal(w.of('kill')[0].head, true); }
});

test('two body shots kill, one does not, and health comes back in between', () => {
  const g = duel();
  g.fire(33, 1.1, -4);
  assert.equal(g.m.sides[1].p.hp, LIFE.hp - GUN.bodyDamage);
  g.step(Math.ceil(GUN.bolt * TICK));
  g.fire(33, 1.1, -4);
  assert.equal(g.m.sides[1].p.dead, 1);
  const h = duel();
  h.fire(33, 1.1, -4);
  h.step(Math.ceil((LIFE.regenDelay + 2) * TICK));
  assert.equal(h.m.sides[1].p.hp, LIFE.hp);
  h.fire(33, 1.1, -4);
  assert.equal(h.m.sides[1].p.dead, 0);
});

test('being hit knocks you out of the scope', () => {
  const g = duel();
  g.step(40, [{}, { b: 8 }]);
  assert.equal(g.m.sides[1].p.ads, 1);
  g.fire(33, 1.1, -4);
  assert.ok(g.m.sides[1].p.ads < 0.1);
});

test('lag compensation: a shot at where the enemy was on screen hits, a shot at an old time beyond the limit does not', () => {
  const g = duel();
  g.step(12);
  const seen = g.now;
  g.step(6, [{}, { mx: 1 }]);
  g.place(1, 35, 0, -4); g.step(6);                    // the enemy has moved 2 m since
  g.fire(33, HEAD, -4, seen);
  assert.equal(g.m.sides[1].p.dead, 1, 'hit where it was seen');
  const h = duel();
  h.step(12);
  const old = h.now;
  h.place(1, 35, 0, -4); h.step(Math.ceil(MATCH.rewindMs / MS) + 8);
  h.fire(33, HEAD, -4, old);
  assert.equal(h.m.sides[1].p.dead, 0, 'too long ago to count');
});

test('a made-up camera position is ignored', () => {
  const g = duel();
  g.place(1, -33, 0, 0); g.step(2);
  g.fire(-33, HEAD, 0, g.now, [-30, HEAD, 0]);          // claims to stand next to a far player
  assert.equal(g.m.sides[1].p.dead, 0);
  assert.ok(g.a.of('shot')[0].o[0] > 30);
});

test('respawn: after the delay, at full health, out of sight of the enemy', () => {
  const g = duel();
  g.fire(33, HEAD, -4);
  g.step(Math.ceil(LIFE.respawn * TICK) + 2);
  const [p, e] = g.m.sides.map(s => s.p);
  assert.equal(e.dead, 0); assert.equal(e.hp, LIFE.hp);
  assert.ok(!world.clear(p.x, p.y + p.eye, p.z, e.x, e.y + 1.5, e.z));
  assert.ok(Math.hypot(p.x - e.x, p.z - e.z) >= 18);
});

test('a match starts from mirrored places, and not always the same ones', () => {
  const starts = new Set();
  for (let i = 0; i < 60; i++) { const [p, e] = new Match(world, [person('A'), person('B')], 0).sides.map((s) => s.p); assert.ok(p.x === -e.x && p.y === e.y && p.z === -e.z); starts.add(`${p.x},${p.y},${p.z}`); }
  assert.ok(starts.size >= 8, `${starts.size} different starts`);
});

test('sending commands faster than time passes does not make you faster', () => {
  const g = duel();
  const x0 = g.m.sides[0].p.x;
  for (let i = 0; i < TICK; i++) {
    g.now += MS;
    g.m.receive(g.a, Array.from({ length: 5 }, () => ({ s: ++g.seq[0], b: 0, mx: 0, mz: 1, yaw: Math.PI / 2, pitch: 0 })));
    g.m.tick(g.now);
  }
  assert.ok(x0 - g.m.sides[0].p.x < MOVE.walk * 1.3, `moved ${x0 - g.m.sides[0].p.x} m in a second`);
});

test('bad commands are refused or clamped', () => {
  const ok = { s: 5, b: 1, mx: 0, mz: 0, yaw: 0, pitch: 0 };
  assert.equal(cleanCmd({ ...ok, s: 4 }, 4), null);
  assert.equal(cleanCmd({ ...ok, yaw: NaN }, 4), null);
  assert.equal(cleanCmd({ ...ok, mx: '1' }, 4), null);
  assert.equal(cleanCmd(null, 0), null);
  assert.equal(cleanCmd({ ...ok, mz: 50 }, 4).mz, 1);
  assert.equal(cleanCmd({ ...ok, f: { o: [0, 1], yaw: 0, pitch: 0, t: 0 } }, 4).f, undefined);
});

test('first to the kill limit wins and the match ends once', () => {
  const g = duel();
  for (let i = 0; i < MATCH.kills; i++) {
    g.place(0, 33, 0, 4); g.place(1, 33, 0, -4); g.step(3);
    g.m.sides[0].p.ammo = 5; g.m.sides[0].p.bolt = 0; g.m.sides[0].p.reload = 0;
    g.fire(33, HEAD, -4);
    g.step(Math.ceil(LIFE.respawn * TICK) + 2);
  }
  assert.equal(g.a.of('over').length, 1);
  assert.equal(g.a.of('over')[0].winner, 0);
  assert.equal(g.ended(), 1);
});

// ---- lobby
function lobby() {
  const l = new Lobby(world);
  const j = (name) => { const log = []; const w = l.join((m) => log.push(structuredClone(m))); w.log = log; w.of = (t) => log.filter(m => m.t === t); l.message(w, { t: 'hello', name }, 0); return w; };
  return { l, j };
}

test('the first two people waiting are paired, the third keeps waiting', () => {
  const { l, j } = lobby(), [a, b, c] = ['Ann', 'Bo', 'Cy'].map(j);
  for (const w of [a, b, c]) l.message(w, { t: 'find' }, 0);
  assert.equal(a.of('found')[0].name, 'Bo');
  assert.equal(b.of('found')[0].name, 'Ann');
  assert.equal(c.of('found').length, 0);
  assert.deepEqual(c.of('lobby').at(-1).waiting, ['Cy']);
  l.tick(2000); assert.equal(a.of('start').length, 0);
  l.tick(3001); assert.equal(a.of('start').length, 1);
  assert.equal(c.of('lobby').at(-1).matches, 1);
});

test('nobody is matched with themselves, and cancelling really leaves the queue', () => {
  const { l, j } = lobby(), [a, b] = ['Ann', 'Bo'].map(j);
  l.message(a, { t: 'find' }, 0); l.message(a, { t: 'find' }, 0);
  assert.equal(a.of('found').length, 0);
  l.message(a, { t: 'cancel' }, 0); l.message(b, { t: 'find' }, 0);
  assert.equal(b.of('found').length, 0);
});

test('if the opponent leaves before the match loads you go back to the front of the queue', () => {
  const { l, j } = lobby(), [a, b, c] = ['Ann', 'Bo', 'Cy'].map(j);
  for (const w of [a, b, c]) l.message(w, { t: 'find' }, 0);
  l.leave(b);
  assert.equal(a.of('lost').length, 1);
  assert.equal(a.at, 'queue');
  assert.equal(l.queue[0], a);
});

test('a private code pairs exactly two people and skips the queue', () => {
  const { l, j } = lobby(), [a, b, c] = ['Ann', 'Bo', 'Cy'].map(j);
  l.message(c, { t: 'find' }, 0);
  l.message(a, { t: 'room', code: 'abcd12' }, 0);
  l.message(b, { t: 'room', code: 'abcd12' }, 0);
  assert.equal(a.of('found')[0].name, 'Bo');
  assert.equal(c.of('found').length, 0);
});

test('leaving a match gives the other player the win, then a rematch needs both', () => {
  const { l, j } = lobby(), [a, b] = ['Ann', 'Bo'].map(j);
  for (const w of [a, b]) l.message(w, { t: 'find' }, 0);
  l.tick(3001);
  const m = a.match;
  m.finish('time');
  l.message(a, { t: 'again' }, 4000);
  assert.equal(b.of('rivalReady').length, 1);
  assert.equal(a.of('found').length, 1);
  l.message(b, { t: 'again' }, 4100);
  assert.equal(a.of('found').length, 2);
  l.tick(8000);
  l.leave(b);
  assert.equal(a.of('over').at(-1).why, 'left');
  assert.equal(a.of('over').at(-1).winner, a.of('start').at(-1).you);
  assert.equal(l.matches.size, 0);
});
