import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/world.js';
import { MAPS } from '../shared/maps/index.js';
import { solidTriangles } from '../shared/maps/build.js';
import dock, { QUAY, BRIDGE } from '../shared/maps/dock.js';
import { Nav, pickSpawn } from '../shared/nav.js';
import { Skirmish } from '../shared/bots.js';
import { newPlayer, stepPlayer, spreadOf, aimDir } from '../shared/player.js';
import { trace } from '../shared/hit.js';
import { BTN, DT, FINALE, GUN, MOVE, TICK } from '../shared/config.js';

const world = new World(dock), SPAWNS = dock.spawns, WORLDS = Object.values(MAPS).map((m) => (m === dock ? world : new World(m)));
let seq = 0;
const cmd = (o = {}) => ({ s: ++seq, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, ...o });
const at = (x, y, z) => newPlayer({ x, y, z });
/** Run `secs` with a command (or a function of the tick number) and collect events. */
function run(p, secs, c, on = world) {
  const evs = [];
  for (let i = 0; i < Math.round(secs * TICK); i++) evs.push(stepPlayer(p, cmd(typeof c === 'function' ? c(i) : c), on));
  return evs;
}
const dice = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const eyeOf = (p) => [p.x, p.y + p.eye, p.z];

test('every solid is closed and wound outward', () => {
  for (const s of Object.values(MAPS).flatMap((m) => m.solids)) {
    const t = solidTriangles(s);
    let vol = 0;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    if (s.kind === 'mesh') {
      const edges = new Map(), id = (p) => p.map((v) => v.toFixed(5)).join();
      for (let i = 0; i < t.length; i += 3) for (let j = 0; j < 3; j++) {
        const a = id(t[i + j]), b = id(t[i + (j + 1) % 3]);
        if (a !== b) { edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1); edges.set(`${b}|${a}`, (edges.get(`${b}|${a}`) ?? 0) - 1); }
      }
      assert.ok([...edges.values()].every((n) => n === 0), 'a shape has a hole in it');
      assert.ok(vol > 0, `volume ${vol}: inside out`);
      continue;
    }
    const want = s.kind === 'box' ? s.w * s.h * s.d : Math.abs((s.x1 - s.x0) * (s.z1 - s.z0) * (s.y1 - s.y0)) / 2;
    assert.ok(Math.abs(vol - want) < 1e-6 * Math.max(1, want), `${JSON.stringify(s)} volume ${vol} want ${want}`);
  }
});

test('no spawn can see an enemy spawn, at any height or while jumping', () => {
  for (const w of WORLDS) for (const a of w.map.spawns[0]) for (const b of w.map.spawns[1]) for (const ha of [1.05, 1.62, 3.0]) for (const hb of [0.5, 1.05, 1.7, 3.1]) {
    assert.ok(!w.clear(a.x, a.y + ha, a.z, b.x, b.y + hb, b.z), `${w.map.id}: ${JSON.stringify(a)} sees ${JSON.stringify(b)} at ${ha}/${hb}`);
  }
});

test('players stand still where they spawn', () => {
  for (const w of WORLDS) for (const s of w.map.spawns.flat()) {
    const p = newPlayer(s);
    run(p, 1, {}, w);
    assert.ok(Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 0.02, `moved from ${JSON.stringify(s)} to ${p.x},${p.y},${p.z}`);
  }
});

test('the saved ways belong to the map as it is now: if not, run node tools/nav.mjs', () => {
  for (const w of WORLDS) assert.deepEqual(new Nav(new World(w.map)).save(), w.nav.save(), w.map.id);
});

test('the walkable map: every floor is on it, and every edge can really be walked by a player', () => {
  const nav = world.nav, level = (y) => nav.nodes.filter((n) => Math.abs(n.y - y) < 0.05).length;
  assert.ok(level(0) > 1500 && level(QUAY) > 450 && level(BRIDGE) > 90 && level(8.5) > 200, `${level(0)}, ${level(QUAY)}, ${level(BRIDGE)}, ${level(8.5)}`);
  const r = dice(3);
  for (let i = 0; i < 25; i++) {
    const a = nav.nodes[Math.floor(r() * nav.nodes.length)], b = nav.nodes[Math.floor(r() * nav.nodes.length)], way = nav.route(a, b, (n, e) => (e.how === 2 ? 1e6 : 1)), p = at(a.x, a.y, a.z);
    for (const [k, n] of way.entries()) {
      if (k && a !== n && way[k - 1].to.find((e) => e.n === n.i).how === 2) break;                          // a jump: the bots' own test covers those
      for (let t = 0; t < 120 && Math.hypot(n.x - p.x, n.z - p.z) > 0.3; t++) run(p, DT, { mz: 1, yaw: Math.atan2(p.x - n.x, p.z - n.z) });
      assert.ok(Math.hypot(n.x - p.x, n.z - p.z) <= 0.3, `stuck at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} on the way to ${n.x},${n.y},${n.z}`);
    }
  }
});

test('respawns: out of sight, not close, and never the same few places', () => {
  const r = dice(5), seen = new Set(), eyes = [[2, 0, 6], [0.5, BRIDGE, 3], [-20, QUAY, 19.5], [33, 0, 0], [12, 8.5, 2]];
  for (const [x, y, z] of eyes) for (let i = 0, last = []; i < 60; i++) {
    const foe = { x, y, z, eye: MOVE.eye }, s = pickSpawn(world.nav, [foe], { last, rnd: r }); last = [...last, s].slice(-3);
    assert.ok(!world.clear(x, y + foe.eye, z, s.x, s.y + 1.65, s.z) && !world.clear(x, y + foe.eye, z, s.x, s.y + 0.9, s.z), 'in plain sight');
    assert.ok(Math.hypot(s.x - x, s.y - y, s.z - z) >= 18); seen.add(`${s.x},${s.y},${s.z}`);
    const p = newPlayer(s); run(p, 0.5, {}); assert.ok(Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 0.02, 'does not stand still');
  }
  assert.ok(seen.size > 200, `${seen.size} places in 300 respawns`);
});

test('bots: they roam, fight each other and you, miss sometimes, and come back somewhere new', () => {
  const g = new Skirmish(world, { rnd: dice(11), limit: Infinity }), been = g.bots.map(() => new Set()), back = new Set(), idle = g.bots.map(() => 0); let shots = 0, hits = 0, among = 0, you = 0, longest = 0;
  for (let i = 0; i < 240 * TICK; i++) {
    for (const e of g.step()) {
      if (e.shot) { shots++; if (e.shot.hit) hits++; }
      if (e.kill) { if (e.kill.who.you) you++; else among++; }
      if (e.spawn) back.add(`${e.spawn.at.x},${e.spawn.at.y},${e.spawn.at.z}`);
    }
    g.bots.forEach((b, k) => { if (b.p.dead) return; been[k].add(`${Math.round(b.p.x / 3)},${Math.round(b.p.y / 3)},${Math.round(b.p.z / 3)}`); idle[k] = Math.hypot(b.p.vx, b.p.vz) < 0.3 ? idle[k] + DT : 0; longest = Math.max(longest, idle[k]); });
  }
  assert.ok(among > 25, `${among} bots shot by bots in four minutes`); assert.ok(you > 2, `a player who stands still died ${you} times`);
  assert.ok(hits / shots > 0.3 && hits / shots < 0.75, `${hits} of ${shots} shots hit`);
  assert.ok(been.every((s) => s.size > 100), `places visited: ${been.map((s) => s.size)}`); assert.ok(back.size > 30, `${back.size} respawn places`); assert.ok(longest < 7, `one stood still for ${longest.toFixed(1)} s`);
});

test('practice: kills, deaths, headshots and assists are counted, and it ends at the limit', () => {
  const g = new Skirmish(world, { rnd: dice(3), limit: 2 }), [x, y, z] = g.bots, you = g.you; g.still = true;
  /** by hits who from 4 m away, in the head or the chest */
  const hit = (by, who, head) => { for (const f of g.all) f.p.y = f === by || f === who ? 0 : -40; Object.assign(by.p, { x: 24, z: 6.2, eye: 1.62 }); Object.assign(who.p, { x: 20, z: 6.2, eye: 1.62 }); g.out = []; const o = [24, 1.62, 6.2], y = head ? who.p.eye + 0.05 : 1.1, l = Math.hypot(4, y - 1.62); g.shoot(by, { o, d: [-4 / l, (y - 1.62) / l, 0] }); return g.out; };
  const again = (f) => { f.p.dead = 0; f.p.hp = 100; }, tally = (f) => [f.kills, f.deaths, f.heads, f.assists];
  hit(you, x, false); assert.deepEqual(tally(you), [0, 0, 0, 0]);
  const out = hit(y, x, false); assert.deepEqual(out.find((e) => e.kill).kill.assists, [you]); assert.deepEqual(tally(you), [0, 0, 0, 1], 'you wounded, somebody else finished'); assert.deepEqual(tally(y), [1, 0, 0, 0]); assert.deepEqual(tally(x), [0, 1, 0, 0]);
  again(x); hit(you, x, false); x.p.hp = 100; hit(z, x, true); assert.deepEqual(tally(you), [0, 0, 0, 1], 'healed since: no assist'); assert.deepEqual(tally(z), [1, 0, 1, 0], 'a headshot');
  again(x); hit(you, x, false); hit(you, x, false); assert.deepEqual(tally(you), [1, 0, 0, 1], 'your own two shots are a kill, not an assist'); assert.equal(g.winner, null);
  again(x); hit(you, x, true); assert.equal(g.winner, you); assert.equal(g.ranking()[0], you);
  again(x); hit(z, x, true); assert.deepEqual(tally(z), [1, 0, 1, 0], 'nothing counts after the end');
  const ends = []; let ticks = 0; while (!ends.length && ticks < 200) { ticks++; ends.push(...g.step().filter((e) => e.over)); }
  assert.ok(Math.abs(ticks * DT - FINALE.hold) < 0.05, `the body has ${(ticks * DT).toFixed(2)} s to fall`); assert.equal(ends[0].over, you); assert.equal(g.all[ends[0].film.who], x); g.still = false; assert.deepEqual(g.step(), []);
});

test('speeds and jump height', () => {
  const p = at(20, 0, 5.6);
  run(p, 0.8, { mz: 1, yaw: Math.PI / 2 });
  assert.ok(Math.abs(Math.hypot(p.vx, p.vz) - MOVE.walk) < 0.05);
  run(p, 0.8, { mz: 1, yaw: Math.PI / 2, b: BTN.SPRINT });
  assert.ok(Math.abs(Math.hypot(p.vx, p.vz) - MOVE.sprint) < 0.05);
  const q = at(33, 0, 0);
  let top = 0;
  run(q, 1.2, (i) => { top = Math.max(top, q.y); return { b: i < 2 ? BTN.JUMP : 0 }; });
  assert.ok(top > 1.3 && top < 1.55, `jump peaked at ${top}`);
  assert.equal(q.ground, 1);
});

test('the crane is reachable on foot from the floor: stairs, quay, stairs, bridge', () => {
  const p = at(27, 0, 15.9);
  const go = (tx, tz, secs) => run(p, secs, () => ({ mz: Math.hypot(tx - p.x, tz - p.z) > 0.2 ? 1 : 0, yaw: Math.atan2(-(tx - p.x), -(tz - p.z)) }));
  go(16, 15.9, 3.5);
  assert.ok(Math.abs(p.y - QUAY) < 0.05, `top of the first stair at ${p.y}`);
  go(16, 21, 2); go(2, 21, 4.5);
  assert.ok(Math.abs(p.y - BRIDGE) < 0.05, `landing at ${p.y}`);
  go(0, 18.5, 1.5); go(0, 0, 5);
  assert.ok(Math.abs(p.y - BRIDGE) < 0.05 && Math.abs(p.z) < 0.5, `bridge at ${p.x},${p.y},${p.z}`);
});

test('nobody leaves the dock, whatever they press', () => {
  let r = 12345;
  const rnd = () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let n = 0; n < 12; n++) {
    const p = newPlayer(SPAWNS[n % 2][n % 5]);
    let c = {};
    run(p, 40, (i) => {
      if (i % 25 === 0) {
        c = { mx: rnd() * 2 - 1, mz: rnd() * 1.6 - 0.6, yaw: rnd() * 7, pitch: rnd() * 3 - 1.5, b: Math.floor(rnd() * 64) };
        return { ...c, f: { o: eyeOf(p), yaw: c.yaw, pitch: -1.5, t: 0 } };
      }
      return c;
    });
    assert.ok(Math.abs(p.x) < 36.1 && Math.abs(p.z) < 22.1 && p.y > -0.05 && p.y < 30, `ended at ${p.x},${p.y},${p.z}`);
    assert.ok(Object.values(p).every(Number.isFinite));
  }
});

test('a slide is faster than a sprint and bleeds off', () => {
  const p = at(24, 0, 6.3);
  let v = 0;
  run(p, 1.2, (i) => { v = Math.max(v, Math.hypot(p.vx, p.vz)); return { mz: 1, yaw: Math.PI / 2, b: i < 50 ? BTN.SPRINT : BTN.SPRINT | BTN.CROUCH }; });
  assert.ok(v > 9.5);
  run(p, 1, { mz: 1, yaw: Math.PI / 2, b: BTN.CROUCH });
  assert.ok(Math.hypot(p.vx, p.vz) < MOVE.crouch + 0.1);
});

test('shooting at your feet in the air lifts you onto the quay, a plain jump does not', () => {
  const peak = (shoot) => {
    const p = at(0, 0, 16);
    let y = 0;
    run(p, 1.6, (i) => {
      y = Math.max(y, p.y);
      const c = { b: i < 3 ? BTN.JUMP : 0, pitch: -1.5 };
      if (shoot && i === 12) c.f = { o: eyeOf(p), yaw: 0, pitch: -1.5, t: 0 };
      return c;
    });
    return y;
  };
  assert.ok(peak(true) > QUAY + 0.1, `recoil jump reached ${peak(true)}`);
  assert.ok(peak(false) < 1.6);
});

test('quickscope: wild from the hip, exact once the scope is up, slower while scoped', () => {
  const p = at(33, 0, 0);
  assert.ok(spreadOf(p) > 1);
  run(p, GUN.scopeIn * GUN.trueAt + 0.02, { b: BTN.SCOPE });
  assert.equal(spreadOf(p), 0);
  run(p, 0.1, { b: BTN.SCOPE });
  const evs = run(p, 0.5, (i) => ({ b: BTN.SCOPE, f: i === 0 ? { o: eyeOf(p), yaw: 0.3, pitch: 0.1, t: 0 } : undefined }));
  assert.deepEqual(evs[0].shot.d, aimDir(0.3, 0.1));
  assert.equal(p.ads, 0, 'working the bolt drops you out of the scope');
  run(p, 0.8, { b: BTN.SCOPE });
  assert.equal(p.ads, 1, 'and holding the button brings it back');
});

test('bolt, magazine and reload', () => {
  const p = at(33, 0, 0);
  const f = () => ({ f: { o: eyeOf(p), yaw: 0, pitch: 0, t: 0 } });
  const shots = run(p, 10, f).filter(e => e.shot).length;
  assert.equal(shots, 5 + Math.floor((10 - 5 * GUN.bolt - GUN.reload) / GUN.bolt) + 1);
});

test('head above body, and walls stop bullets', () => {
  const o = [33, 1.62, 4], t = { x: 33, y: 0, z: -4, eye: MOVE.eye };
  const aim = (y) => { const d = [0, y - 1.62, -8], l = Math.hypot(...d); return d.map(v => v / l); };
  assert.equal(trace(world, o, aim(1.67), [t]).head, true);
  assert.equal(trace(world, o, aim(1.1), [t]).head, false);
  assert.equal(trace(world, o, aim(1.1), [t]).target, t);
  assert.equal(trace(world, o, aim(2.2), [t]).target, null);
  const far = { x: -33, y: 0, z: 0, eye: MOVE.eye };
  assert.equal(trace(world, [33, 1.62, 0], [-1, 0, 0], [far]).target, null);
});

test('the same commands always give the same result', () => {
  const play = () => {
    const p = newPlayer(SPAWNS[0][1]);
    for (let i = 0; i < 900; i++) stepPlayer(p, { s: i, b: (i >> 4) & 63, mx: Math.sin(i / 30), mz: 1, yaw: i / 90, pitch: -0.4, f: i % 70 === 0 ? { o: eyeOf(p), yaw: i / 90, pitch: -0.4, t: 0 } : undefined }, world);
    return p;
  };
  assert.deepEqual(play(), play());
  assert.ok(DT > 0);
});
