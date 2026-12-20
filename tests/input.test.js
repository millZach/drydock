import assert from 'node:assert/strict';
import test from 'node:test';
import { Input } from '../client/input.js';

test('without raw input only a sudden jump back is thrown away, never a flick', () => {
  const i = Object.assign(Object.create(Input.prototype), { lastMove: { x: 0, y: 0, t: 0 } });
  assert.equal(i.bogus(3000, 200, 1000), false, 'a flick from standing still');
  assert.equal(i.bogus(2500, 100, 1016), false, 'and its next frame');
  assert.equal(i.bogus(-960, -40, 1032), true, 'the browser putting the pointer back');
  assert.equal(i.bogus(400, 10, 1048), false, 'the flick goes on');
  assert.equal(i.bogus(-300, 0, 1064), false, 'a hand turning back');
  assert.equal(i.bogus(2000, 0, 1400), false, 'a flick the other way after a pause');
});
