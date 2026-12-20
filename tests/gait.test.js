import test from 'node:test'; import assert from 'node:assert/strict';
import { gait, stride } from '../client/gait.js'; import { MOVE } from '../shared/config.js';
const LEG = 0.868, PACES = [['walking', 1.4, 0], ['jogging', 3.5, 0], ['running', MOVE.walk, 0], ['sprinting', MOVE.sprint, 0], ['scoped', MOVE.walk * MOVE.scopedMul, 1], ['crouched', MOVE.crouch, 1]];
// the ball of the foot, which the heel lifts off around: how far ahead of the hips, in legs
const ball = (f) => f.z + (f.toe < 0 ? 0.095 * Math.sin(f.toe) + 0.13 * Math.cos(f.toe) : 0.13) / LEG;

test('people take as many steps a second as people do', () => {
  for (const [name, v, creep] of PACES) { const steps = 2 * v / (stride(v, creep) * LEG); assert.ok(steps > 1.7 && steps < 4.4, `${name}: ${steps.toFixed(1)} steps a second`); }
  assert.ok(stride(MOVE.sprint) > stride(MOVE.walk) && stride(MOVE.walk) > stride(2), 'faster is also longer');
});

test('a foot on the ground stays where it is', () => {
  for (const [name, v, creep] of PACES) {
    let held = 0; const S = stride(v, creep), N = 240;
    for (let i = 0; i < N; i++) { const a = gait(v, i / N, creep).L, b = gait(v, (i + 1) / N, creep).L; if (Math.abs((ball(b) - ball(a)) * N / S + 1) < 0.06) held++; }
    assert.ok(held / N > 0.12, `${name}: holds for ${(held / N).toFixed(2)} of a stride`);
  }
});

test('both legs do the same, half a stride apart, and the end of a stride meets its start', () => {
  for (const [, v, creep] of PACES) for (const u of [0, 0.13, 0.4, 0.77]) {
    const a = gait(v, u, creep), b = gait(v, u + 0.5, creep); for (const k of ['x', 'y', 'z', 'toe']) assert.ok(Math.abs(a.L[k] - b.R[k]) < 1e-9);
    assert.ok(Math.abs(gait(v, 0.9999, creep).L.z - gait(v, 1.0001, creep).L.z) < 0.01); assert.ok(a.L.y >= -0.001 && a.R.y >= -0.001, 'no foot under the floor');
  }
});
