import test from 'node:test';
import assert from 'node:assert/strict';
import { BTN, DT, GUN, LIFE, MOVE, PISTOL, TICK } from '../shared/config.js';
import { canFire, harm, newPlayer, spreadOf, stepPlayer } from '../shared/player.js';
import { Skirmish } from '../shared/bots.js';
import { Match } from '../server/match.js';
import { World } from '../shared/world.js';

const world = new World(), MS = 1000 / TICK, RAD = Math.PI / 180;
const dice = (s) => () => ((s = Math.imul(s ^ (s >>> 15), s | 1), s ^= s + Math.imul(s ^ (s >>> 7), s | 61), (s ^ (s >>> 14)) >>> 0) / 4294967296);
/** One player on an empty piece of dock; press(i) gives the buttons, and fire(i) whether the trigger is pulled. */
function alone() {
  const p = newPlayer({ x: 33, y: 0, z: 8 }); let s = 0;
  const run = (n, press = () => 0, fire = () => false) => { const out = []; for (let i = 0; i < n; i++) { s++; const ev = stepPlayer(p, { s, b: press(i), mx: 0, mz: 0, yaw: 0, pitch: 0, ...(fire(i) ? { f: { o: [p.x, p.y + p.eye, p.z], yaw: 0, pitch: 0, t: 0 } } : {}) }, world); out.push({ ...ev, i }); } return out; };
  return { p, run };
}
const ticks = (s) => Math.ceil(s * TICK - 1e-6), tap = (b) => (i) => (i === 0 ? b : 0);

test('three body shots, two with a head shot, one on somebody the rifle has hit; weak from afar', () => {
  const shots = (...hits) => { let hp = LIFE.hp, n = 0; for (const h of hits) { if (hp <= 0) break; hp -= h; n++; } return hp <= 0 ? n : Infinity; };
  for (const d of [1, 8, PISTOL.near]) {
    const body = harm(1, false, d), head = harm(1, true, d), rifle = harm(0, false, d);
    assert.equal(shots(body, body, body), 3); assert.equal(shots(body, body), Infinity); assert.equal(shots(head, body), 2); assert.equal(shots(head), Infinity); assert.equal(shots(rifle, body), 2); assert.equal(shots(body, rifle), 2);
  }
  assert.ok(harm(1, false, 25) * 3 < LIFE.hp, 'not three at 25 m'); assert.ok(harm(1, false, 60) * 6 < LIFE.hp, 'not six at 60 m'); assert.ok(harm(1, true, 60) < LIFE.hp / 2);
  for (const d of [1, 30, 200]) { assert.equal(harm(0, true, d), LIFE.hp); assert.equal(harm(0, false, d), GUN.bodyDamage); }
});

test('changing weapons takes its time, cancels a reload and leaves the bolt where it was', () => {
  const { p, run } = alone(); run(5); run(1, () => 0, () => true); run(ticks(0.3)); const bolt = p.bolt; assert.ok(bolt > 0.5);
  run(1, tap(BTN.PISTOL)); assert.equal(p.gun, 1); assert.ok(!canFire(p)); run(ticks(PISTOL.draw) + 1); assert.ok(canFire(p), 'ready after the draw'); assert.ok(Math.abs(p.bolt - bolt) < DT * 1.5, 'nobody works the bolt meanwhile');
  run(120); assert.ok(Math.abs(p.bolt - bolt) < DT * 1.5); run(1, tap(BTN.RIFLE)); run(ticks(GUN.draw) + 1); assert.ok(!canFire(p), 'the bolt is still to be worked'); run(ticks(bolt) + 2); assert.ok(canFire(p));
  run(1, tap(BTN.RELOAD)); assert.ok(p.reload > 0); run(20); run(1, tap(BTN.PISTOL)); assert.equal(p.reload, 0); run(1, tap(BTN.RIFLE)); run(60); assert.equal(p.ammo, GUN.mag - 1, 'a reload that was broken off gives nothing');
});

test('R right after a pistol shot is not lost', () => {
  const { p, run } = alone(); run(2); run(1, tap(BTN.PISTOL)); run(ticks(PISTOL.draw)); run(1, () => 0, () => true); assert.ok(p.gap > 0.1 && p.clip === PISTOL.mag - 1);
  run(1, tap(BTN.RELOAD)); assert.ok(p.reload > 0); run(ticks(PISTOL.reload) + 1); assert.equal(p.clip, PISTOL.mag);
});

test('turning round halfway through a change takes as long as getting there did', () => {
  const { p, run } = alone(); run(2); run(1, tap(BTN.PISTOL)); run(6); const done = 1 - p.draw / PISTOL.draw; run(1, tap(BTN.RIFLE)); assert.equal(p.gun, 0); assert.ok(Math.abs(p.draw / GUN.draw - done) < 0.06, `${p.draw / GUN.draw} left, ${done} had been done`);
});

test('the pistol: one shot per pull, ten rounds, a reload of its own, no recoil jump and no zoom', () => {
  const { p, run } = alone(); run(2); run(1, tap(BTN.PISTOL)); run(ticks(PISTOL.draw));
  const shots = run(TICK * 2, () => 0, () => true).filter((e) => e.shot); assert.equal(shots.length, PISTOL.mag); assert.ok(shots.every((e) => e.shot.gun === 1));
  for (let i = 1; i < shots.length; i++) assert.ok((shots[i].i - shots[i - 1].i) * DT >= PISTOL.gap - DT); assert.equal(p.ammo, GUN.mag, 'the rifle keeps its rounds');
  run(ticks(PISTOL.reload)); assert.equal(p.clip, PISTOL.mag); run(1, tap(BTN.JUMP)); run(12); assert.ok(!p.ground); const { vx, vz } = p; run(1, () => 0, () => true); assert.ok(Math.hypot(p.vx - vx, p.vz - vz) < 0.01); assert.equal(p.clip, PISTOL.mag - 1);
  run(90); run(ticks(PISTOL.scopeIn) + 1, () => BTN.SCOPE); assert.equal(p.ads, 1); assert.equal(spreadOf(p), 0); run(1, () => BTN.SCOPE | BTN.ZOOM); assert.equal(p.zoom, 1);
});

test('the pistol beats the rifle only up close: from the hip it finds a body at 8 m, not at 25', () => {
  const { p, run } = alone(); run(2); run(1, tap(BTN.PISTOL)); run(ticks(PISTOL.draw)); const still = spreadOf(p) * RAD; assert.ok(still * 8 < 0.31, `${still * 8} m wide at 8 m`); assert.ok(still * 25 > 0.5); p.vx = MOVE.sprint; assert.ok(spreadOf(p) > PISTOL.hipSpread + 1);
});

test('a match: the server counts the pistol, tells everyone which weapon it was, and shows it in the hands', () => {
  const log = [[], []], people = log.map((l, i) => ({ name: 'AB'[i], send: (m) => l.push(structuredClone(m)) })), m = new Match(world, people, 0, () => {}, dice(5)); let now = 0, seq = 0;
  const step = (n, a = {}) => { for (; n > 0; n--) { now += MS; seq++; people.forEach((who, i) => m.receive(who, [{ s: seq, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, ...(i ? {} : a) }])); m.tick(now); } };
  step(3 * TICK + 2); const [p, q] = m.sides.map((s) => s.p); Object.assign(p, { x: 33, y: 0, z: 8 }); Object.assign(q, { x: 33, y: 0, z: 0 }); step(30); step(1, { b: BTN.PISTOL }); step(ticks(PISTOL.draw));
  const shoot = (up = -0.5) => step(1, { b: BTN.SCOPE, f: { o: [p.x, p.y + p.eye, p.z], yaw: 0, pitch: Math.atan2(up, 8), t: now } }), hp = []; step(20, { b: BTN.SCOPE });
  shoot(0.05); assert.equal(q.hp, 20, 'a head shot alone does not kill'); assert.equal(m.sides[0].heads, 0, 'and is no headshot kill yet'); step(ticks(PISTOL.gap), { b: BTN.SCOPE }); q.hp = 100;
  for (let i = 0; i < 3; i++) { shoot(); hp.push(q.hp); step(ticks(PISTOL.gap), { b: BTN.SCOPE }); }
  assert.deepEqual(hp.slice(0, 2), [60, 20]); const kill = log[1].find((x) => x.t === 'kill'); assert.ok(kill && kill.g === 1 && !kill.head && kill.dist === 8);
  assert.ok(log[1].filter((x) => x.t === 'shot').every((x) => x.g === 1)); assert.equal(log[1].filter((x) => x.t === 's').at(-1).e[11], 1, 'the other one sees the pistol');
});

test('bots draw the pistol when somebody is close and put it away again', () => {
  let drawn = 0, away = 0, close = 0, far = 0, kills = 0, all = 0;
  for (const seed of [4, 19, 77]) {
    const g = new Skirmish(world, { rnd: dice(seed), limit: Infinity }), was = new Map(); Object.assign(g.you.p, { dead: 1 }); g.you.backAt = Infinity;
    for (let i = 0; i < TICK * 180; i++) for (const e of g.step()) { if (e.shot?.by.p.gun) { const d = e.shot.hit ? Math.hypot(e.shot.hit.p.x - e.shot.by.p.x, e.shot.hit.p.z - e.shot.by.p.z) : 0; if (d > 20) far++; else close++; } if (e.kill) { all++; kills += e.kill.gun; } for (const b of g.bots) { if (was.get(b) !== undefined && was.get(b) !== b.p.gun && !b.p.dead) b.p.gun ? drawn++ : away++; was.set(b, b.p.gun); } }
  }
  assert.ok(drawn > 5, `${drawn} times drawn`); assert.ok(away > 3, `${away} times put away`); assert.ok(close > 10 && far <= close * 0.1, `${close} shots up close, ${far} from afar`); assert.ok(kills > 2 && kills < all * 0.6, `${kills} of ${all} kills: the rifle stays the weapon of this game`);
});
