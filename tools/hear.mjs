// What a map sounds like, in numbers: the game's own sound code plays into a file instead of a loudspeaker. How loud the bed is
// at a few places, how far a step of the enemy stands out of it at 10 and 20 m, whether a loop jumps where it begins again, whether
// anything clips. Leaves recordings in tools/out to listen to.
//   node tools/hear.mjs --map hilltown [--url http://127.0.0.1:5180]
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { MAPS } from '../shared/maps/index.js';
import { MAP, browser, check, get, out, player, problems } from './lib.mjs';

const RATE = 48000, VOLUME = 0.7, db = (v) => 10 * Math.log10(v + 1e-14);
const ear = () => player('Ear', browser, { query: `&map=${MAP}`, prepare: (ctx) => ctx.addInitScript(() => {
  window.Live = window.AudioContext;
  window.record = async (seconds, what) => {          // a Sound of its own, whose context writes instead of playing
    const own = drydock.game.sound, look = drydock.view.place, live = window.AudioContext;
    window.AudioContext = class extends OfflineAudioContext { constructor() { super(2, seconds * 48000, 48000); } get state() { return 'running'; } resume() {} };
    const s = new own.constructor(); window.first ??= s; try { await s.start(); } finally { window.AudioContext = live; }
    await s.enter(look.look.sounds, (f) => look.file(f));
    const volume = drydock.settings.volume; drydock.settings.volume = 1; s.listen(what.ear, 0, 0); drydock.settings.volume = volume;
    if (s.air) { s.air.gain.cancelScheduledValues(0); s.air.gain.value = what.bed ? 1 : 0; }
    // each at its own moment, as in the game. Never at 0: the first instant of a context swallows part of it
    const soon = (when, go) => s.ctx.suspend(when).then(() => { go(); OfflineAudioContext.prototype.resume.call(s.ctx); });
    for (const { set, at, to, gain, near, when } of what.birds ?? []) soon(when, () => s.play(set, { at, to, gain, near, into: s.air }));
    for (const { mat, at, when } of what.steps ?? []) soon(when, () => s.foot('step', mat, { at, gain: 0.9, near: 2.5 }));
    for (const { mat, at, when } of what.hits ?? []) soon(when, () => s.impact(mat, at));
    const b = await s.ctx.startRendering(), ears = [0, 1].map((i) => b.getChannelData(i)), both = new Float32Array(b.length * 2); for (let i = 0; i < both.length; i++) both[i] = ears[i % 2][i >> 1];
    const bytes = new Uint8Array(both.buffer);
    let t = ''; for (let i = 0; i < bytes.length; i += 32768) t += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(t);
  };
}) });
let p = await ear();
const record = async (seconds, what) => {
  const text = await get(p, ([n, w]) => Promise.race([window.record(n, w), new Promise((go) => setTimeout(go, 15000))]), [seconds, what]);
  // Edge sometimes stops for good at the first sound that has a place, less often as long as an earlier recording is kept. Only another page helps
  if (!text) { console.log('     a recording hung: once more on a new page'); p.context().close().catch(() => {}); p = await ear(); return record(seconds, what); }
  const b = Buffer.from(text, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};

/** A second-order band filter an octave wide, both ears, then the energy of every 50 ms. */
const OCTAVES = [125, 250, 500, 1000, 2000, 4000, 8000];
function energies(x, f) {
  const w = 2 * Math.PI * f / RATE, a = Math.sin(w) / (2 * 1.414), b0 = a / (1 + a), a1 = -2 * Math.cos(w) / (1 + a), a2 = (1 - a) / (1 + a), n = RATE / 20, e = [];
  for (const ear of [0, 1]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = ear, k = 0; i < x.length; i += 2, k++) { const v = x[i], y = b0 * (v - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; e[Math.floor(k / n)] = (e[Math.floor(k / n)] ?? 0) + y * y / n / 2; }
  }
  return e;
}
const part = (e, share) => [...e].sort((a, b) => a - b)[Math.floor((e.length - 1) * share)];
const total = (x) => { let s = 0, top = 0; for (const v of x) { s += v * v; top = Math.max(top, Math.abs(v)); } return { rms: db(s / x.length), top: 2 * db(top) }; };
function wav(name, x) {
  const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2)); writeFileSync(path.join(out, `${name}.wav`), b); console.log(`     tools/out/${name}.wav`);
}

const sounds = await get(p, () => drydock.view.place.look.sounds);
const EARS = { dock: { middle: [0, 1.6, 0] }, hilltown: { 'on the quay, at the water': [0, 1.6, 24], 'in a street': [0, 4.6, 8], 'on a high roof': [8, 13.6, -10] } }[MAP] ?? { middle: [0, 1.6, 0] };
const ground = sounds ? Object.values(sounds.ground).filter((g) => g.step).map((g) => g.mats[0]).concat('roof') : ['concrete'];

// how loud a step is, over 24 of them, because the game picks a recording by chance: each ground against the dock's concrete
const steps = {}, N = 24;
for (const mat of ['concrete', ...ground]) for (const d of [10, 20]) {
  const x = await record(N / 2, { ear: [0, 1.6, 0], steps: Array.from({ length: N }, (_, i) => ({ mat, at: [0, 0, -d], when: 0.1 + i / 2 })) });
  steps[`${mat} ${d}`] = OCTAVES.map((f) => { const e = energies(x, f); let s = 0; for (let i = 0; i < N; i++) s += Math.max(...e.slice(i * 10, i * 10 + 10)); return s / N; });
}
const sum = (e) => db(e.reduce((a, b) => a + b));
for (const mat of ground) { const off = sum(steps[`${mat} 10`]) - sum(steps['concrete 10']); check(Math.abs(off) < 3, `a step on ${mat} is as loud as on the dock's concrete (${off >= 0 ? '+' : ''}${off.toFixed(1)} dB)`); }

if (sounds) {
  for (const [where, ear] of Object.entries(EARS)) {
    const x = await record(20, { ear, bed: true }), t = total(x), bed = OCTAVES.map((f) => part(energies(x, f), 0.9));
    console.log(`\n${where}: the bed is ${t.rms.toFixed(0)} dB, its peaks ${t.top.toFixed(0)} dB`);
    for (const d of [10, 20]) for (const mat of ground) {
      const over = steps[`${mat} ${d}`].map((e, i) => db(e) - db(bed[i])), best = Math.max(...over);
      check(best > (d === 10 ? 24 : 18), `${mat}, ${d} m: a step stands ${best.toFixed(0)} dB out of the bed at ${OCTAVES[over.indexOf(best)]} Hz (${over.map((v) => v.toFixed(0)).join(' ')})`);
    }
  }
  // what comes by: never louder than a step at 20 m
  console.log('');
  for (const b of sounds.bed.filter((b) => b.some)) {
    const ear = [0, 4.6, 8], off = b.fly && [b.fly[0], b.fly[1], 0], at = off ? ear.map((v, i) => v + off[i]) : b.at, to = off && [ear[0] - off[0], at[1], at[2]];
    const x = await record(10, { ear, bed: true, birds: [{ set: [b.some[0]], at, to, gain: b.gain, near: b.near, when: 0.1 }] }), e = OCTAVES.map((f) => Math.max(...energies(x, f)));
    const over = sum(e) - sum(steps['concrete 20']); check(over < -6, `${b.some[0]} at its loudest is ${over.toFixed(0)} dB against a step at 20 m (${e.map((v) => db(v).toFixed(0)).join(' ')})`);
  }
  // a loop goes round without a jump: the step from its last sample to its first is like any other step in it
  const jumps = await get(p, async (names) => {
    const c = new OfflineAudioContext(1, 48000, 48000), all = [];
    for (const n of names) {
      const d = (await c.decodeAudioData(await (await drydock.view.place.file(`audio/${n}.ogg`)).arrayBuffer())).getChannelData(0), s = []; for (let i = 1; i < d.length; i++) s.push(Math.abs(d[i] - d[i - 1]));
      const level = (a) => Math.sqrt(a.reduce((x, v) => x + v * v, 0) / a.length); all.push({ n, jump: Math.abs(d[0] - d[d.length - 1]), usual: [...s].sort((a, b) => a - b)[Math.floor(s.length * 0.99)], before: level([...d.slice(-4800)]), after: level([...d.slice(0, 4800)]) });
    }
    return all;
  }, sounds.bed.filter((b) => b.loop).map((b) => b.loop));
  for (const j of jumps) check(j.jump <= j.usual && Math.abs(2 * db(j.after / j.before)) < 4, `${j.n} goes round without a jump (${j.jump.toFixed(4)}; 99 of 100 steps in it are below ${j.usual.toFixed(4)}; ${(2 * db(j.after / j.before)).toFixed(1)} dB across)`);

  const round = ground.flatMap((mat, j) => Array.from({ length: 8 }, (_, i) => ({ mat, at: [10 - i, 0, 8], when: 1 + j * 4 + i * 0.4 })));
  wav(`hear-${MAP}-steps`, await record(2 + ground.length * 4, { ear: [0, 1.6, 8], bed: true, steps: round })); console.log(`     in this order, coming from 10 m to 3: ${ground.join(', ')}`);
  for (const [where, ear] of Object.entries(EARS)) wav(`hear-${MAP}-${where.replace(/\W+/g, '-')}`, await record(30, { ear, bed: true, birds: sounds.bed.filter((b) => b.some).map((b, i) => ({ set: [b.some[0]], at: b.fly ? [ear[0] + b.fly[0], ear[1] + b.fly[1], ear[2]] : b.at, to: b.fly && [ear[0] - b.fly[0], ear[1] + b.fly[1], ear[2]], gain: b.gain, near: b.near, when: 4 + i * 7 })) }));
}
const every = [...new Set(MAPS[MAP].solids.map((s) => s.mat))].filter((m) => m !== 'bound'), x = await record(every.length + 2, { ear: [0, 1.6, 6], bed: true, hits: every.map((mat, i) => ({ mat, at: [0, 1.6, 3], when: i + 0.5 })) });
const tops = every.map((mat, i) => [mat, total(x.subarray((i + 0.45) * RATE * 2, (i + 1.4) * RATE * 2)).top + 20 * Math.log10(VOLUME)]);
check(Math.max(...tops.map((t) => t[1])) < 0, `bullets into every surface 3 m away do not clip, at the volume the game comes with (${tops.map(([m, t]) => `${m} ${t.toFixed(1)}`).join(', ')} dB)`); wav(`hear-${MAP}-bullets`, x);
await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.join('\n')}` : '\nall good'); process.exit(problems.length ? 1 : 0);
