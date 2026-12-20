// What is heard in the highlight film: the game's own recordings, at the moments and places the shots have them (heard.json from film.mjs), each shot with
// its own ears, and under it all the sea and the wind of the town. Writes tools/out/film/mix.wav.   node tools/film/sound.mjs [--url http://127.0.0.1:5195]
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SHOTS } from './shots.js';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../out/film'), i = process.argv.indexOf('--url'), url = i < 0 ? 'http://127.0.0.1:5195' : process.argv[i + 1], heard = JSON.parse(readFileSync(`${out}/heard.json`, 'utf8'));
let at = 0; const shots = SHOTS.map((s) => { const r = { name: s.name, map: s.map, from: at, secs: s.secs, heard: heard[s.name] }; at += s.secs; return r; }), errs = new Set();
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } }); page.on('pageerror', (e) => errs.add(e.stack)); page.on('console', (m) => { if (m.text().startsWith('film:')) console.log(m.text()); });
  await page.goto(`${url}/?map=hilltown`); await page.waitForFunction(() => window.drydock?.view.ready && drydock.screen === 'home', null, { timeout: 90000 });
  const r = await page.evaluate(async ({ shots, secs }) => {
    let seed = 11; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };                        // the same takes every time
    const { Sound } = { Sound: drydock.game.sound.constructor }, RATE = 48000, TAIL = 3, mix = [0, 1].map(() => new Float32Array((secs + TAIL) * RATE)), town = drydock.places.hilltown.look.sounds, buffers = new Map(), counts = {};
    const file = async (n) => { if (!buffers.has(n)) { const a = await fetch(`audio/${n}.ogg`); buffers.set(n, await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await a.arrayBuffer())); } return buffers.get(n); };
    drydock.settings.volume = 1; const names = new Set(['sea', 'wind', 'gull', 'bell']);
    const stage = (length) => { const ctx = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE), s = new Sound(); Object.defineProperty(ctx, 'state', { get: () => 'running' }); s.ctx = ctx; s.out = ctx.createGain(); s.out.connect(ctx.destination); s.here = ctx.createGain(); s.here.connect(s.out); s.buffers = buffers; s.surround = () => {}; return s; };
    const add = (buf, from, g = 1) => { for (const c of [0, 1]) { const d = buf.getChannelData(c), o = Math.round(from * RATE); for (let i = 0; i < d.length && o + i < mix[c].length; i++) mix[c][o + i] += d[i] * g; } };
    // every recording the game can ask for: the names behind its sets are only known to itself, so ask it
    for (const shot of shots) for (const h of shot.heard) if (Array.isArray(h.set)) h.set.forEach((n) => names.add(n)); const asked = []; { const s = new Sound(); s.ctx = { state: 'running' }; s.buffers = { get: (n) => { asked.push(n); } }; for (const shot of shots) for (const h of shot.heard) if (h.set && !Array.isArray(h.set)) for (let i = 0; i < 24; i++) s.play(h.set); }
    asked.forEach((n) => names.add(n)); await Promise.all([...names].map(file));
    for (const shot of shots) {
      const s = stage(shot.secs + TAIL), by = new Map(); for (const h of shot.heard) { const f = Math.max(0, h.f); (by.get(f) ?? by.set(f, []).get(f)).push(h); }
      for (const [f, list] of by) {
        const run = () => { for (const h of list.filter((h) => h.ear)) s.listen(...h.ear); for (const h of list.filter((h) => h.set)) { const slow = h.slow < 0.97 ? Math.max(0.62, h.slow ** 0.38) : 1; s.play(h.set, { ...h.how, rate: (h.how.rate ?? 1) * slow }); counts[h.set] = (counts[h.set] ?? 0) + 1; } };
        if (f === 0) run(); else s.ctx.suspend(f / 60).then(() => { try { run(); } finally { s.ctx.resume(); } });
      }
      add(await s.ctx.startRendering(), shot.from); console.log(`film: ${shot.name}`);
    }
    // the place: the town's sea and wind all along, quieter on the dock, a gull over the first sunset and the church bell over the last
    const bed = new OfflineAudioContext(2, (secs + TAIL) * RATE, RATE), loop = (n, level) => { const b = bed.createBufferSource(), g = bed.createGain(); b.buffer = buffers.get(n); b.loop = true; g.gain.value = 0; for (const s of shots) g.gain.setTargetAtTime(level(s), Math.max(0, s.from - 0.02), 0.03); b.connect(g).connect(bed.destination); b.start(0, 2); };
    loop('sea', (s) => (s.map === 'dock' ? 0.05 : s.name === 'boathouse' ? 0.1 : s.name === 'sun' || s.name === 'fall' ? 0.2 : 0.13)); loop('wind', (s) => (s.map === 'dock' ? 0.14 : s.name === 'airshot' || s.name === 'fling' ? 0.2 : 0.09));
    const once = (n, t, gain, pan) => { const b = bed.createBufferSource(), g = bed.createGain(), p = bed.createStereoPanner(); b.buffer = buffers.get(n); g.gain.value = gain; p.pan.value = pan; b.connect(g).connect(p).connect(bed.destination); b.start(t); }, last = shots.at(-1).from;
    once('gull', 1.15, 0.22, -0.5); once('bell', last + 1.35, 0.5, 0.15); add(await bed.startRendering(), 0);
    const n = secs * RATE, d = new Float32Array(n * 2); let peak = 0; for (let i = 0; i < n; i++) { const out = Math.min(1, (n - i) / (0.45 * RATE)); for (const c of [0, 1]) { d[2 * i + c] = mix[c][i] * out; peak = Math.max(peak, Math.abs(d[2 * i + c])); } }
    const bytes = new Uint8Array(d.buffer); let str = ''; for (let i = 0; i < bytes.length; i += 32768) str += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { data: btoa(str), peak, counts, missing: [...names].filter((n) => !buffers.has(n)), long: Object.fromEntries(['gull', 'bell'].map((n) => [n, buffers.get(n).duration])) };
  }, { shots, secs: at });
  const pcm = Buffer.from(r.data, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(48000 * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(`${out}/mix.wav`, Buffer.concat([h, pcm])); console.log(`mix.wav: peak ${r.peak.toFixed(2)}`, JSON.stringify(r.counts), JSON.stringify(r.long), r.missing.length ? `MISSING ${r.missing}` : '');
  if (errs.size) { console.log([...errs].join('\n---\n')); process.exitCode = 1; }
} finally { await browser.close(); }
