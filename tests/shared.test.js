import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../shared/world.js';
import { SPAWNS, SOLIDS, TARGET_PATHS, QUAY, BRIDGE, solidTriangles } from '../shared/map.js';
import { newPlayer, stepPlayer, spreadOf, aimDir } from '../shared/player.js';
import { trace } from '../shared/hit.js';
import { BTN, DT, GUN, MOVE, TICK } from '../shared/config.js';

const world = new World();
let seq = 0;
const cmd = (o = {}) => ({ s: ++seq, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, ...o });
const at = (x, y, z) => newPlayer({ x, y, z });
/** Run `secs` with a command (or a function of the tick number) and collect events. */
function run(p, secs, c) {
  const evs = [];
  for (let i = 0; i < Math.round(secs * TICK); i++) evs.push(stepPlayer(p, cmd(typeof c === 'function' ? c(i) : c), world));
  return evs;
}
const eyeOf = (p) => [p.x, p.y + p.eye, p.z];

test('every solid is closed and wound outward', () => {
  for (const s of SOLIDS) {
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
      assert.ok([...edges.values()].every((n) => n === 0), 'the hull has a hole in it');
      assert.ok(vol > 500, `hull volume ${vol}`);
      continue;
    }
    const want = s.kind === 'box' ? s.w * s.h * s.d : Math.abs((s.x1 - s.x0) * (s.z1 - s.z0) * (s.y1 - s.y0)) / 2;
    assert.ok(Math.abs(vol - want) < 1e-6 * Math.max(1, want), `${JSON.stringify(s)} volume ${vol} want ${want}`);
  }
});

test('no spawn can see an enemy spawn, at any height or while jumping', () => {
  for (const a of SPAWNS[0]) for (const b of SPAWNS[1]) for (const ha of [1.05, 1.62, 3.0]) for (const hb of [0.5, 1.05, 1.7, 3.1]) {
    assert.ok(!world.clear(a.x, a.y + ha, a.z, b.x, b.y + hb, b.z), `${JSON.stringify(a)} sees ${JSON.stringify(b)} at ${ha}/${hb}`);
  }
});

test('players stand still where they spawn', () => {
  for (const s of SPAWNS.flat()) {
    const p = newPlayer(s);
    run(p, 1, {});
    assert.ok(Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 0.02, `moved from ${JSON.stringify(s)} to ${p.x},${p.y},${p.z}`);
  }
});

test('practice targets stand on something and do not walk through walls', () => {
  for (const [a, b] of TARGET_PATHS) for (let i = 0; i <= 20; i++) {
    const k = i / 20, x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k;
    const g = world.ground(x, y + 1, z, 3);
    assert.ok(g !== null && Math.abs(g - y) < 0.05, `floor at ${x},${z} is ${g}, path says ${y}`);
    assert.ok(i === 0 || world.clear(a[0], a[1] + 1, a[2], x, y + 1, z), `path blocked at ${x},${z}`);
  }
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
