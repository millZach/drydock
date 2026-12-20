// The way into the scope, what your own shot sounds and feels like, and what the graphics card is asked for. Most of these came with the patch that brought client/optics.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GUN } from '../shared/config.js';
import { FULL, HIDE, Zoom, magOf, raise } from '../client/optics.js';
import { Counter } from '../client/pace.js';
import { makeReport, soften } from '../client/report.js';

test('things grow evenly on the way into the scope, and 4x to 8x turns round where it is', () => {
  assert.equal(magOf(4, 0), 1); assert.equal(magOf(4, 0.5), 2); assert.equal(magOf(4, 1), 4);
  for (const hz of [60, 120, 240]) {
    const z = new Zoom(), run = (zoom, ads = 1) => z.update(1 / hz, zoom, ads); assert.equal(run(1), GUN.zoom[1]);
    for (const zoom of [2, 1]) { let last = run(1, 1), steps = 0; for (let i = 0; i < hz / 6; i++) { const now = run(zoom); assert.ok(Math.abs(GUN.zoom[zoom] - now) <= Math.abs(GUN.zoom[zoom] - last) + 1e-9); if (now !== last) steps++; last = now; } assert.equal(last, GUN.zoom[zoom]); if (zoom === 2) assert.ok(steps > hz * 0.09); }
    let last = run(1); for (const zoom of [2, 2, 2, 1, 2, 1]) { const now = run(zoom); assert.ok(Math.abs(Math.log(now / last)) < 10 / hz); last = now; }
  }
  const z = new Zoom(); assert.equal(z.update(0.001, 2, 0), GUN.zoom[2], 'with the rifle down nobody sees it change');
});

test('the glass fills the scope picture, in the middle, before the rifle is gone; on an upright screen too', () => {
  const set = function (x, y, z) { Object.assign(this, { x, y, z }); };
  for (const name of ['a', 'b']) for (const aspect of [16 / 9, 9 / 16]) for (const [ads, kick] of [[0.5, 0], [HIDE - 0.001, 0], [HIDE, 0], [1, 0.1]]) {
    const root = { position: { x: 0.15, y: -0.178, z: -0.43, set }, rotation: { x: 0, y: 0, z: 0, set }, matrix: { elements: new Float32Array(16) }, updateMatrix() { const m = this.matrix.elements; m[5] = m[10] = 1; m[12] = this.position.x; m[13] = this.position.y; m[14] = this.position.z; } };
    const camera = { near: 0.01, aspect, projectionMatrix: { elements: { 5: 1 / Math.tan(25 * Math.PI / 180) } } }, lens = new Float32Array(4), glass = { position: { set() {} }, scale: { setScalar() {} } }, full = FULL * Math.min(1, aspect);
    raise(root, camera, name, ads, kick, lens, glass); assert.equal(glass.visible, ads < HIDE);
    if (ads >= HIDE - 0.001) { assert.ok(Math.abs(lens[0]) + Math.abs(lens[1]) < 1e-6); assert.ok(Math.abs(lens[2] + kick * 0.11 - full) < 1e-6, `${lens[2]} of ${full}`); assert.equal(lens[3], 1); } else assert.ok(lens[2] > 0 && lens[2] < full);
    raise(root, camera, name, 0, 0, lens, glass); assert.deepEqual([...lens], [0, 0, 0, 0]); assert.equal(glass.visible, false);
  }
});

test('the thump under a shot is sound, not too loud, and over when it ends; peaks are bent, quiet is untouched', () => {
  for (const sampleRate of [44100, 48000]) {
    const r = makeReport({ sampleRate, createBuffer(n, l) { const d = Array.from({ length: n }, () => new Float32Array(l)); return { getChannelData: (i) => d[i] }; } });
    for (const ear of [0, 1]) { const w = r.getChannelData(ear); assert.ok(w.every((x) => Number.isFinite(x) && Math.abs(x) < 1)); assert.ok(w.some((x) => Math.abs(x) > 0.3)); assert.ok(Math.abs(w.at(-1)) < 1e-4); }
  }
  const node = () => ({ gain: {}, connect(o) { return o; } }), s = soften({ createGain: node, createWaveShaper: node }), at = (x) => s.out.curve[Math.round(2048 + x * 1024)];
  assert.equal(s.in.gain.value, 0.5); for (const x of [-0.75, 0, 0.5, 0.75]) assert.equal(at(x), x); assert.ok(at(2) < 0.985 && at(2) > at(1) && at(1) > 0.8 && at(-2) === -at(2));
});

test('the frame counter counts drawn frames and starts again after a pause', () => {
  let said = ''; const c = new Counter((t) => { said = t; });
  for (let i = 0; i <= 60; i++) c.drawn(i * 1000 / 120); assert.equal(said, '120 FPS');
  for (let i = 0; i <= 120; i++) c.drawn(5000 + i * 1000 / 240); assert.equal(said, '240 FPS');
});
