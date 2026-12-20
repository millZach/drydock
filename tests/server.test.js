import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/world.js';
import { MAPS } from '../shared/maps/index.js';
import { Lobby } from '../server/lobby.js';
import { Room, isRoom } from '../server/room.js';
import { Budget } from '../server/budget.js';
import { cleanName } from '../server/names.js';
import { apart, between, place } from '../server/sites.js';
import { Tap } from '../server/pacer.js';
import { Match, cleanCmd } from '../server/match.js';
import { GUN, LIFE, MATCH, MOVE, TICK } from '../shared/config.js';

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
const SEATTLE = [47.6, -122.3], NEW_YORK = [40.7, -74], LONDON = [51.5, 0], PARIS = [48.9, 2.4], SYDNEY = [-33.9, 151.2];
function lobby(opt = {}) {
  let n = 0, saved; const l = new Lobby({ roomId: () => `${++n}`.padStart(32, '0'), save: (v) => { saved = structuredClone(v); }, ...opt });
  const j = (name, at = null, extra = {}) => { const log = [], w = l.join({ send: (m) => log.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)), at, ...extra }); w.of = (t) => log.filter((m) => m.t === t); w.log = log; l.message(w, { t: 'hello', name }, 0); return w; };
  return { l, j, saved: () => saved, run: (from, to) => { for (let t = from; t <= to; t += 50) if (l.due() !== null && t >= l.due()) l.tick(t); } };
}
const find = (l, now, ...who) => { for (const w of who) l.message(w, { t: 'find' }, now); };

test('the two who wait longest are sent to the same room, the third keeps waiting', () => {
  const { l, j, run } = lobby(), [a, b, c] = ['Ann', 'Bo', 'Cy'].map((n) => j(n));
  find(l, 0, a); find(l, 10, b); find(l, 20, c); run(50, 5000);
  assert.ok(isRoom(a.of('go')[0].room)); assert.equal(a.of('go')[0].room, b.of('go')[0].room);
  assert.equal(c.of('go').length, 0);
  assert.deepEqual(c.of('lobby').at(-1).waiting, ['Cy']);
});

test('nobody is matched with themselves, and going home really leaves the queue', () => {
  const { l, j, run } = lobby(), [a, b] = ['Ann', 'Bo'].map((n) => j(n));
  find(l, 0, a, a); run(0, 3000); assert.equal(a.of('go').length, 0);
  l.message(a, { t: 'home' }, 3000); find(l, 3000, b); run(3000, 30000);
  assert.equal(b.of('go').length, 0);
});

test('people nearby are matched first, and after a wait anybody will do', () => {
  const { l, j, run } = lobby(), a = j('Seattle', SEATTLE), b = j('London', LONDON), c = j('Paris', PARIS);
  find(l, 0, a, b, c); run(0, 1000);
  assert.equal(b.of('go')[0].room, c.of('go')[0].room); assert.match(b.of('go')[0].room, /^weur\./);
  const d = j('Sydney', SYDNEY); find(l, 1000, d); run(1000, 2000); assert.equal(a.of('go').length, 0);
  run(2000, 16000); assert.equal(a.of('go')[0]?.room, d.of('go')[0]?.room); assert.ok(a.of('go')[0]);
});

test('if the other one never turns up you keep your place', () => {
  const { l, j, run } = lobby(), [a, b, c] = ['Ann', 'Bo', 'Cy'].map((n) => j(n));
  find(l, 0, a, b); run(0, 1000); find(l, 2000, c); find(l, 9000, a);
  assert.deepEqual(l.waiting().map((w) => w.name), ['Ann', 'Cy']);
  run(9000, 10000); assert.equal(a.of('go').length, 2);
});

test('somebody who has gone quiet is not matched', () => {
  let there = true; const { l, j, run } = lobby(), a = j('Ann', null, { alive: () => there }), b = j('Bo');
  there = false; find(l, 0, a, b); run(0, 20000); assert.equal(b.of('go').length, 0);
  there = true; find(l, 20000, j('Cy')); run(20000, 21000); assert.equal(a.of('go').length, 1);
});

test('a crowd arriving does not flood everybody with messages', () => {
  const { l, run } = lobby(), N = 5000; let sent = 0;
  const all = Array.from({ length: N }, () => l.join({ send: () => { sent++; } }));
  for (const [i, w] of all.entries()) { const now = i * 2; l.message(w, { t: 'hello', name: `P${i}` }, now); if (l.due() !== null && now >= l.due()) l.tick(now); }
  run(N * 2, N * 2 + 60000);
  assert.ok(sent < N * 8, `${sent} messages for ${N} people`);
  assert.equal(l.due(), null, 'and then it goes quiet');
});

test('the lobby forgets nothing that matters when it sleeps', () => {
  const kept = []; const { l, j, saved } = lobby(); const a = j('Ann', LONDON, { keep: (v) => { kept[0] = structuredClone(v); } });
  find(l, 500, a); l.begin('weur.1', 600);
  const again = lobby({ saved: saved() }).l, b = again.join({ send() {}, was: kept[0] });
  assert.deepEqual([b.name, b.where, b.since, b.place], ['Ann', 'queue', 500, LONDON]);
  assert.equal(again.status().matches, 1); assert.deepEqual(again.status().waiting, ['Ann']);
});

test('online play stops at the spending limit, running matches finish, and next month it is open again', () => {
  const { l, j } = lobby({ limit: 0.002 }), a = j('Ann'), now = Date.UTC(2026, 0, 20);
  assert.equal(l.begin('r1', now), true); l.end('r1', { seconds: 600, messages: 72000 }, now);
  assert.ok(Math.abs(l.budget.spent - 0.0015) < 0.0002, `${l.budget.spent}`);
  find(l, now, a); assert.equal(a.of('closed').length, 1); assert.equal(l.begin('r2', now), false);
  assert.equal(l.begin('r3', Date.UTC(2026, 1, 1)), true);
  assert.equal(new Budget(Infinity).covers(1e6, 0), true);
});

// ---- rooms
function room(id = 'enam.0123456789abcdef0123456789', opt = {}) {
  const ends = []; const r = new Room({ id, end: (v) => ends.push(v), ...opt });
  const j = async (name, now = 0, { hello, ...extra } = {}) => { const log = [], s = r.join({ send: (m) => log.push(structuredClone(m)), ...extra }, now); if (!s) return null; s.of = (t) => log.filter((m) => m.t === t); await r.message(s, { t: 'hello', name, ...hello }, now); return s; };
  return { r, j, ends };
}

test('a room starts a match when both are there, and a third person is turned away', async () => {
  const { r, j } = room(), a = await j('Ann'); assert.equal(a.of('wait').length, 1);
  const b = await j('Bo', 100); assert.equal(await j('Cy', 200), null);
  assert.equal(a.of('found')[0].name, 'Bo'); assert.equal(b.of('found')[0].name, 'Ann');
  r.tick(3000); assert.equal(a.of('start').length, 0);
  r.tick(3101); assert.equal(a.of('start').length, 1); assert.deepEqual(b.of('start')[0].names, ['Ann', 'Bo']);
});

test('the opponent who never comes, or leaves before the match loads, sends you back to the queue', async () => {
  const x = room(), a = await x.j('Ann'); assert.ok(x.r.busy());
  x.r.tick(5000); assert.equal(a.of('lost').length, 0); x.r.tick(9001); assert.equal(a.of('lost').length, 1); assert.ok(!x.r.busy());
  const y = room(), c = await y.j('Cy'), d = await y.j('Di'); y.r.leave(d, 500); assert.equal(c.of('lost').length, 1); assert.equal(y.ends.length, 1);
});

test('with a private link you wait as long as it takes, asleep, and wait again if they leave', async () => {
  const { r, j } = room('abcd12'), a = await j('Ann'); assert.ok(!r.busy());
  const b = await j('Bo', 1e6); assert.equal(a.of('found').length, 1); r.leave(b, 1e6 + 500);
  assert.equal(a.of('wait').length, 2); assert.ok(!r.busy());
  await j('Bo', 2e6); assert.equal(a.of('found').length, 2);
});

test('leaving a match gives the other player the win, a rematch needs both, and the bill is sent', async () => {
  const { r, j, ends } = room(), a = await j('Ann'), b = await j('Bo');
  r.tick(3001); for (let t = 3001; t < 63001; t += 100) r.tick(t); r.match.finish('time');
  assert.ok(ends[0].seconds > 60 && ends[0].seconds < 80, `${ends[0].seconds}`); assert.ok(!r.busy());
  await r.message(a, { t: 'again' }, 70000); assert.equal(b.of('rivalReady').length, 1); assert.equal(a.of('found').length, 1);
  await r.message(b, { t: 'again' }, 70100); assert.equal(a.of('found').length, 2);
  r.tick(73101); assert.equal(a.of('start').length, 2); r.leave(b, 74000);
  assert.equal(a.of('over').at(-1).why, 'left'); assert.equal(a.of('over').at(-1).winner, a.of('start').at(-1).you);
  assert.equal(await j('Cy', 75000), null, 'nobody walks in on the results');
});

test('a room that slept through the results still knows who wanted a rematch', async () => {
  const kept = [], { r, j } = room(undefined, {}), keep = (i) => ({ keep: (v) => { kept[i] = structuredClone(v); } });
  const a = await j('Ann', 0, keep(0)); await j('Bo', 0, keep(1)); r.tick(3001); r.match.finish('time'); await r.message(a, { t: 'again' }, 4000);
  const two = new Room({ id: r.id }), log = [], back = kept.map((was) => two.join({ send: (m) => log.push(m.t), was }, 5000));
  assert.equal(two.phase, 'over'); await two.message(back[1], { t: 'again' }, 5000);
  assert.deepEqual(log, ['rivalReady', 'found', 'found']);
});

test('no money left: both are told, and no match starts', async () => {
  const { r, j } = room('abcd12', { begin: async () => false }), a = await j('Ann'), b = await j('Bo');
  for (const s of [a, b]) assert.equal(s.of('closed').length, 1); assert.ok(!r.busy());
});

// ---- which map
/** A second map that is open, for as long as a test takes: the dock's rules under another name. */
const withTwo = (t) => { MAPS.other = { ...MAPS.dock, id: 'other', open: true }; t.after(() => { delete MAPS.other; }); };
const BOTH = ['dock', 'other'], has = (...maps) => ({ hello: { maps } });

test('the lobby sends only people to each other who have a map in common, and sleeps while nobody has', (t) => {
  withTwo(t); const { l, j, run } = lobby(), [a, b, c] = ['Ann', 'Bo', 'Cy'].map((n) => j(n)), look = (w, maps, now) => l.message(w, { t: 'find', maps }, now);
  look(a, ['dock'], 0); look(b, ['other', 'nowhere'], 0); run(0, 60000); assert.equal(a.of('go').length, 0); assert.equal(l.due(), null);
  l.message(b, { t: 'maps', maps: BOTH }, 60000); run(60000, 61000); assert.equal(a.of('go')[0].room, b.of('go')[0].room);
  look(c, ['other'], 62000); find(l, 62000, a); run(62000, 63000); assert.equal(c.of('go').length, 0, 'a page that does not say has the dock');
  look(b, BOTH, 63000); run(63000, 64000); assert.equal(b.of('go').length, 2);
});

test('a match is on a map both have, and a rematch picks again', async (t) => {
  withTwo(t); let dice = 0.9; const { r, j } = room(undefined, { rnd: () => dice });
  const a = await j('Ann', 0, has(...BOTH)), b = await j('Bo', 0, has('other', 'nowhere'));
  assert.equal(a.of('found')[0].map, 'other'); r.tick(3001); assert.equal(b.of('start')[0].map, 'other'); assert.equal(r.match.world.map.id, 'other');
  await r.message(b, { t: 'maps', maps: BOTH }, 3500); r.match.finish('time'); dice = 0;
  for (const s of [a, b]) await r.message(s, { t: 'again' }, 4000);
  r.tick(7001); assert.equal(a.of('start')[1].map, 'dock'); assert.equal(b.of('found')[1].map, 'dock');
});

test('a page from before there was a second map plays the dock', async (t) => {
  withTwo(t); const { r, j } = room('abcd12', { rnd: () => 0.99 }), a = await j('Ann', 0, { hello: { maps: BOTH, map: 'other' } }); await j('Bo');
  r.tick(3001); assert.equal(a.of('start')[0].map, 'dock');
});

test('the host of a private match chooses, and both wait until the other one has that map', async (t) => {
  withTwo(t); const { r, j } = room('abcd12', { rnd: () => 0 }), a = await j('Ann', 0, has(...BOTH)); await r.message(a, { t: 'map', map: 'other' }, 10);
  const b = await j('Bo', 100, has('dock')); for (const s of [a, b]) { assert.equal(s.of('wait').at(-1).map, 'other'); assert.equal(s.of('found').length, 0); }
  assert.ok(!r.busy(), 'asleep meanwhile'); r.leave(b, 200); assert.equal(a.of('wait').at(-1).map, undefined);
  const c = await j('Cy', 300, has('dock')); await r.message(c, { t: 'maps', maps: BOTH }, 900); assert.equal(c.of('found')[0].map, 'other'); r.tick(3901);
  r.match.finish('time'); await r.message(a, { t: 'map', map: null }, 4000); for (const s of [a, c]) await r.message(s, { t: 'again' }, 4100);
  assert.equal(a.of('found')[1].map, 'dock');
  const p = room(undefined, { rnd: () => 0 }), d = await p.j('Di', 0, { hello: { maps: BOTH, map: 'other' } }); await p.j('Ed', 0, has(...BOTH)); assert.equal(d.of('found')[0].map, 'dock', 'strangers do not choose');
});

test('who wanted what survives the sleep, and a closed map is never played', async (t) => {
  withTwo(t); const kept = [], { r, j } = room('abcd12'), a = await j('Ann', 0, { keep: (v) => { kept[0] = structuredClone(v); }, hello: { maps: BOTH, map: 'other' } });
  const two = new Room({ id: r.id }), log = [], back = two.join({ send: (m) => log.push(m), was: kept[0] }, 5000), b = two.join({ send() {} }, 5000);
  await two.message(b, { t: 'hello', name: 'Bo', maps: BOTH }, 5000); assert.ok(back.here); assert.equal(log[0].map, 'other');
  MAPS.other.open = false; const x = room('abcd13'), c = await x.j('Cy', 0, { hello: { maps: BOTH, map: 'other' } }); await x.j('Di', 0, has(...BOTH)); assert.equal(c.of('found')[0].map, 'dock');
  assert.equal(a.of('found').length, 0);
});

// ---- strangers
test('names: rude ones and empty ones become Player, real ones stay', () => {
  for (const n of ['', '  ', null, {}, '<b></b>'.replace(/\w/g, ''), 'sh1t', 'f u c k', 'F.U.C.K']) assert.equal(cleanName(n), 'Player', String(n));
  for (const n of ['Rook', 'Müller', 'Scunthorpe', 'Cummings', 'Cass Grass', '李雷', 'x_X.42']) assert.equal(cleanName(n), n);
  assert.equal(cleanName('a'.repeat(50)).length, 16);
});

test('a match runs where it is fairest to both', () => {
  assert.equal(between(SEATTLE, SEATTLE), 'wnam'); assert.equal(between(NEW_YORK, LONDON), 'enam'); assert.equal(between(PARIS, LONDON), 'weur'); assert.equal(between(SYDNEY, SYDNEY), 'oc');
  assert.ok(Math.abs(apart(NEW_YORK, LONDON) - 5570) < 60); assert.equal(apart(null, LONDON), 0);
  assert.equal(place(null, undefined), null); assert.equal(place('', ''), null); assert.deepEqual(place('51.5', '0'), LONDON);
});

test('a player at full speed is never held back, somebody flooding is cut off', () => {
  const fair = new Tap(130, 260); for (let i = 0; i < 60 * 62; i++) assert.equal(fair.take(i * 1000 / 62), 'ok');
  const flood = new Tap(2, 12); let n = 0; while (flood.take(n++ * 5) !== 'cut') assert.ok(n < 100); assert.ok(n > 20);
});
