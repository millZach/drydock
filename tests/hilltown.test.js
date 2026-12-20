// What must stay true of Hill Town however it is dressed or moved about. The rules every map keeps are in shared.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/world.js';
import hilltown, { BELFRY, LEDGE } from '../shared/maps/hilltown.js';
import { solidTriangles } from '../shared/maps/build.js';
import { pickSpawn } from '../shared/nav.js';
import { Skirmish } from '../shared/bots.js';
import { newPlayer, stepPlayer } from '../shared/player.js';
import { BTN, DT, MOVE, TICK } from '../shared/config.js';
import { oddPlaces, run as reach, sees, sightLines, stairs } from '../tools/layout.mjs';

const world = new World(hilltown), { nav } = world, { solids, spawns, grid } = hilltown;
const dice = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const eyeOf = (p) => [p.x, p.y + p.eye, p.z], on = (x, y, z) => nav.cell(x, z).some((i) => Math.abs(nav.nodes[i].y - y) < 0.05);
let seq = 0;
const run = (p, secs, c) => { for (let i = 0; i < Math.round(secs * TICK); i++) stepPlayer(p, { s: ++seq, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, ...c(i) }, world); return p; };

test('left and right are the same, so neither side has the better half', () => {
  const id = (s, side) => `${s.mat} ${solidTriangles(s).map(([x, y, z]) => [x * side, y, z].map((v) => (Math.round(v * 1e4) / 1e4 + 0).toFixed(4)).join()).sort().join(' ')}`;
  const corners = (side) => solids.map((s) => [...new Set(id(s, side).split(' '))].join(' ')).sort();
  assert.deepEqual(corners(1), corners(-1));
  for (const [i, a] of spawns[0].entries()) { const b = spawns[1][i]; assert.deepEqual([a.x, a.y, a.z, a.yaw], [-b.x, b.y, b.z, -b.yaw]); }
});

test('small enough to find each other, and no more kinds of surface than a model can hold', () => {
  assert.ok(2 * grid.x + 1 <= 80 && 2 * grid.z + 1 <= 56); assert.ok(new Set(solids.map((s) => s.mat)).size <= 28);
  for (const s of spawns[0]) assert.ok(reach(world, s, { x: 0.5, y: s.y, z: s.z }) < 7, `${JSON.stringify(s)} is too far from the middle`);
});

test('a start is out of sight of the belfry, the roofs beside it and every start on the other side', () => {
  const high = nav.nodes.filter((n) => n.y > 12.5);
  for (const [i, l] of spawns.entries()) for (const s of l) { assert.ok(!high.some((n) => sees(world, n, s)), `somebody up high sees ${JSON.stringify(s)}`); assert.ok(!spawns[1 - i].some((e) => sees(world, s, e))); }
});

test('bots can walk to every floor: streets, yards, roofs, both storeys of the tall house, the boathouse, the belfry', () => {
  const level = (y) => nav.nodes.filter((n) => Math.abs(n.y - y) < 0.05).length;
  for (const [y, least] of [[0, 350], [3, 350], [6, 450], [9, 500], [12, 600], [LEDGE, 25], [BELFRY, 12]]) assert.ok(level(y) >= least, `${level(y)} places at ${y} m`);
  for (const side of [1, -1]) for (const [what, x, y, z] of [
    ['boathouse', 17.5, 0, 18.5], ['its roof', 18.5, 3, 20.5], ['roof on the promenade', 9.5, 6, 8.5], ['roof behind the boathouse', 18.5, 6, 13.5], ['tall house below', 20.5, 3, 6.5], ['and above', 20.5, 6, 6.5], ['its roof', 18.5, 9, 4.5],
    ['market street roof', 8.5, 9, -2.5], ['roof under the church terrace', 8.5, 12, -10.5], ['garden', 18.5, 9, -2.5], ['garden house roof', 21.5, 12, -6.5], ['wing of the gatehouse', 5.5, LEDGE, -17.5], ['belfry', 0.5, BELFRY, -15.5],
  ]) assert.ok(on(x * side, y, z), `nobody can get to the ${what}`);
});

test('three ways up from every terrace to the next, out of sight of each other', () => {
  const apart = (a, b) => !sees(world, a.foot, b.foot) && !sees(world, a.top, b.top), most = (l, got = []) => (l.length ? Math.max(most(l.slice(1), got), got.every((g) => apart(g, l[0])) ? most(l.slice(1), [...got, l[0]]) : 0) : got.length);
  for (const y of [0, 3, 6, 9]) { const l = stairs(hilltown).filter((s) => s.foot.y === y && s.top.y === y + 3); assert.ok(most(l) >= 3, `only ${most(l)} from ${y} m`); }
});

test('long shots exist, up the long stair and over the roofs, and none runs the whole width of the town', () => {
  assert.ok(world.clear(0.5, MOVE.eye, 23.5, 0.5, 12 + MOVE.eye, -12.9), 'the long stair is blocked');
  const [longest] = sightLines(world); assert.ok(longest.d > 50 && longest.d < 61, `${longest.d.toFixed(1)} m from ${JSON.stringify([longest.a, longest.b].map((n) => [n.x, n.y, n.z]))}`);
});

test('wherever somebody lands, they can walk away from it', () => {
  assert.deepEqual(oddPlaces(world).traps, []);
});

test('nobody leaves the town, whatever they press', () => {
  const r = dice(8), from = [...spawns.flat(), ...nav.nodes.filter((n) => n.y > 16 && n.i % 5 === 0)];
  for (const at of from) {
    const p = newPlayer(at); let c = {};
    run(p, 30, (i) => {
      if (i % 25 === 0) { c = { mx: r() * 2 - 1, mz: r() * 1.6 - 0.6, yaw: r() * 7, pitch: r() * 3 - 1.5, b: Math.floor(r() * 64) }; return { ...c, f: { o: eyeOf(p), yaw: c.yaw, pitch: -1.5, t: 0 } }; }
      return c;
    });
    assert.ok(Math.abs(p.x) < 31.1 && p.z < 25.1 && p.z > -25.1 && p.y > -0.05 && p.y < 35, `ended at ${p.x},${p.y},${p.z}`);
  }
});

test('a recoil jump gets onto the wing of the gatehouse, 4.5 m up, and onto a one-storey roof; a plain jump onto neither', () => {
  /** Up a wall to the north, still pressing forward at the top. */
  const up = (x, y, z, shoot) => { const p = newPlayer({ x, y, z }); return run(p, 2, (i) => ({ mz: 1, b: i < 3 ? BTN.JUMP : 0, f: shoot && i === 12 ? { o: eyeOf(p), yaw: 0, pitch: -1.56, t: 0 } : undefined })).y; };
  for (const x of [5.5, -5.5]) { assert.ok(Math.abs(up(x, 12, -12.6, true) - LEDGE) < 0.05, `reached ${up(x, 12, -12.6, true)}`); assert.ok(up(x, 12, -12.6, false) < 12.1); }
  for (const x of [10, -10]) { assert.ok(Math.abs(up(x, 3, 11.5, true) - 6) < 0.05); assert.ok(up(x, 3, 11.5, false) < 3.1); }
  assert.equal(LEDGE - 12, 4.5);
});

test('people come back in streets, yards and squares: not on a roof, a stair or in a house, and out of sight', () => {
  const r = dice(5), seen = new Set(), eyes = [[0.5, 0, 22.5], [0.5, 6, 3.5], [0.5, BELFRY, -13.5], [-18.5, 9, 4.5], [20.5, 3, 9.5]];
  for (const [x, y, z] of eyes) for (let i = 0, last = []; i < 40; i++) {
    const s = pickSpawn(nav, [{ x, y, z, eye: MOVE.eye }], { last, rnd: r }); last = [...last, s].slice(-3); seen.add(`${s.x},${s.y},${s.z}`);
    assert.ok(hilltown.rest(s)); assert.ok(!world.clear(x, y + MOVE.eye, z, s.x, s.y + 1.65, s.z) && !world.clear(x, y + MOVE.eye, z, s.x, s.y + 0.9, s.z), 'in plain sight'); assert.ok(Math.hypot(s.x - x, s.y - y, s.z - z) >= 18);
    assert.equal(world.raycast(s.x, s.y + 0.1, s.z, 0, 1, 0, 2), null, 'under a roof or a stair');
  }
  assert.ok(seen.size > 150, `${seen.size} places in 200 respawns`);
});

test('bots use the whole hill, fight on it, and never get stuck', () => {
  const g = new Skirmish(world, { rnd: dice(21), limit: Infinity }), been = g.bots.map(() => new Set()), floors = new Set(), idle = g.bots.map(() => 0); let kills = 0, longest = 0;
  for (let i = 0; i < 240 * TICK; i++) {
    for (const e of g.step()) if (e.kill) kills++;
    g.bots.forEach((b, k) => { if (b.p.dead) return; floors.add(Math.round(b.p.y / 1.5) * 1.5); been[k].add(`${Math.round(b.p.x / 3)},${Math.round(b.p.y / 3)},${Math.round(b.p.z / 3)}`); idle[k] = Math.hypot(b.p.vx, b.p.vz) < 0.3 ? idle[k] + DT : 0; longest = Math.max(longest, idle[k]); });
  }
  assert.ok(kills > 30, `${kills} kills in four minutes`); assert.ok(longest < 7, `one stood still for ${longest.toFixed(1)} s`); assert.ok(been.every((s) => s.size > 100), `places visited: ${been.map((s) => s.size)}`);
  for (const y of [0, 3, 6, 9, 12]) assert.ok(floors.has(y), `nobody went to ${y} m`);
});
