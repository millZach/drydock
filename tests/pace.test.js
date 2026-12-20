import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../client/pace.js';

/** The loading screen: nothing to draw yet, so the browser calls as often as the monitor allows. */
const learn = (pace, hz) => { for (let i = 0; i < hz; i++) pace.listen(i * 1000 / hz - 1000); return pace; };

/** A monitor, a graphics card that needs `cost` ms for the sharpest picture, and `secs` seconds. Returns how it went at the end. */
function play(pace, { hz, cost, secs = 20, timer = true, from = 0, rest = 0.6 }) {
  const beat = 1000 / hz, end = from + secs * 1000; let now = from, free = from, last = null; const gaps = [];
  while (now < end) {
    if (free <= now) {                                       // the browser asks again only once the last picture is out of the way
      if (pace.due(now)) { const work = rest + (typeof cost === 'function' ? cost(now) : cost) * pace.part ** 2; if (timer) pace.gpu.push(work); pace.judge(now, true); free = now + work; if (last !== null && now > end - 4000) gaps.push(now - last); last = now; }
    }
    now += beat;
  }
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length; return { fps: 1000 / mean, worst: Math.max(...gaps), part: pace.part, at: now };
}
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what ?? ''} ${a}, not ${b}`);

test('it learns how fast the monitor is and draws at what was asked for', () => {
  for (const [hz, want, fps] of [[60, 'monitor', 60], [165, 'monitor', 165], [144, '60', 72], [240, '120', 120], [240, '60', 60], [120, '240', 120], [60, '240', 60], [165, '120', 165]]) {
    const pace = new Pace(); pace.aim(want); const r = play(pace, { hz, cost: 1.5 }); near(pace.monitor, hz, 2, 'monitor'); near(r.fps, fps, 2, `${want} on ${hz} Hz:`); assert.equal(r.part, 1, 'as sharp as it gets');
  }
});

test('a card that cannot keep up gets a softer picture and holds the rate, with or without a timer', () => {
  for (const timer of [true, false]) for (const [hz, want, cost] of [[120, '120', 11], [240, '240', 6], [165, 'monitor', 8]]) {
    const pace = learn(new Pace(), hz); pace.aim(want); const r = play(pace, { hz, cost, timer, secs: 40 }); near(r.fps, Math.min(hz, Number(want) || hz), hz * 0.04, `${cost} ms on ${hz} Hz, timer ${timer}:`); assert.ok(r.part < 1 && r.part >= 0.55, `${r.part}`);
  }
});

test('sharp again when there is room, and no flicker between the two', () => {
  const pace = learn(new Pace(), 120); pace.aim('120'); const busy = play(pace, { hz: 120, cost: 12, secs: 20 }); assert.ok(busy.part < 0.9); const calm = play(pace, { hz: 120, cost: 3, secs: 60, from: busy.at }); assert.equal(calm.part, 1);
  const edge = learn(new Pace(), 120); edge.aim('120'); play(edge, { hz: 120, cost: 9, secs: 20 }); let turns = 0, was = edge.part; const judge = edge.judge.bind(edge); edge.judge = (...a) => { const r = judge(...a); if (edge.part !== was) { turns++; was = edge.part; } return r; };
  play(edge, { hz: 120, cost: 9, secs: 60, from: 20000 }); assert.ok(turns <= 6, `${turns} changes in a minute`);
});

test('a slow moment that is not the card does not cost sharpness, and tools can hold it still', () => {
  const pace = new Pace(); pace.aim('monitor'); let now = 0; for (let i = 0; i < 1200; i++) { now += i % 5 === 0 ? 33.3 : 16.7; if (pace.due(now)) { pace.gpu.push(4); pace.judge(now, true); } } assert.equal(pace.part, 1);
  const still = new Pace(); still.fixed = true; play(still, { hz: 60, cost: 40, secs: 10 }); assert.equal(still.part, 1);
});

test('fixed means full sharpness, also when it had been lowered before', () => {
  const p = new Pace(); p.part = 0.7; p.fixed = true; assert.equal(p.judge(0, true), true, 'the picture has to be told'); assert.equal(p.part, 1); assert.equal(p.judge(16, true), false);
});
