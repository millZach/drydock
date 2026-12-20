// Who wins on a map, and where? Plays whole matches between two equally good bots without drawing anything: the same starts, respawns
// and score as a real match (server/match.js), only the people are bots. What they do is saved for tools/plan.mjs --heat.
//   node tools/duels.mjs [hilltown] [--matches 400] [--from 1] [--skill 0.6] [--workers 4]
import { mkdirSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { MATCH } from '../shared/config.js';
import { Skirmish } from '../shared/bots.js';
import { MAPS } from '../shared/maps/index.js';
import { pickSpawn } from '../shared/nav.js';
import { World } from '../shared/world.js';
import { dice } from './ghost.mjs';

const r1 = (v) => Math.round(v * 10) / 10, spot = (p) => [r1(p.x), r1(p.y), r1(p.z)];

function duel(world, seed, skill) {
  const rnd = dice(seed), g = new Skirmish(world, { count: 2, rnd, limit: MATCH.kills }), { spawns } = world.map, which = Math.floor(rnd() * spawns[0].length), first = g.bots.map((b) => ({ ...spawns[b.i ^ (seed & 1)][which] }));
  g.all = g.bots; g.you.p.dead = 1; g.you.backAt = Infinity;
  g.place = (f) => { const at = first[f.i] ?? pickSpawn(world.nav, g.living(f).map((e) => e.p), { last: f.came.slice(-3), rnd }); first[f.i] = null; f.came.push(at); f.yaw = at.yaw; f.pitch = 0; return (f.at = at); };
  for (const b of g.bots) { b.skill = skill; b.side = 0; b.came = []; g.birth(b); }
  const out = { which, shot: null, seen: null, kills: [], been: [], shots: 0, hits: 0, still: 0, met: [] }; let since = 0, met = -9;
  while (!g.winner && g.t < MATCH.minutes * 60) {
    for (const e of g.step()) {
      if (e.shot) { out.shots++; out.shot ??= g.t; if (e.shot.hit) out.hits++; }
      if (e.kill) { const { by, who } = e.kill; out.kills.push({ t: r1(g.t - since), d: e.kill.dist, from: spot(by.p), at: spot(who.p), head: e.kill.head, side: by.i ^ (seed & 1) }); }
      if (e.spawn) since = g.t;
    }
    if (g.bots.some((b) => b.foe)) { if (g.t - met > 3) out.met.push({ d: Math.round(Math.hypot(...['x', 'y', 'z'].map((k) => g.bots[0].p[k] - g.bots[1].p[k]))), a: spot(g.bots[0].p), b: spot(g.bots[1].p) }); met = g.t; }
    if (out.seen === null && g.bots.some((b) => b.foe)) out.seen = g.t;
    if (Math.round(g.t * 60) % 30 === 0) for (const b of g.bots) if (!b.p.dead) { out.been.push(...spot(b.p)); if (Math.hypot(b.p.vx, b.p.vz) < 0.3) out.still++; }
  }
  const [a, b] = g.bots.map((f) => f.kills); return { ...out, time: g.t, won: a === b ? -1 : (a > b ? 0 : 1) ^ (seed & 1), score: [a, b] };
}

if (!isMainThread) {
  const { id, seeds, skill } = workerData, world = new World(MAPS[id]); for (const s of seeds) parentPort.postMessage(duel(world, s, skill));
} else {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : Number(process.argv[i + 1]); }, id = process.argv[2]?.startsWith('--') ? 'hilltown' : process.argv[2] ?? 'hilltown', N = arg('matches', 400), from = arg('from', 1), W = Math.min(4, arg('workers', 4)), all = [];
  await Promise.all(Array.from({ length: W }, (_, k) => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { id, skill: arg('skill', 0.6), seeds: Array.from({ length: N }, (_, i) => from + i).filter((s) => s % W === k) } }); w.on('message', (m) => all.push(m)); w.on('error', no); w.on('exit', ok);
  })));
  const kills = all.flatMap((m) => m.kills), met = all.flatMap((m) => m.met.map((v) => v.d)), pc = (v) => `${(100 * v).toFixed(1)}%`, mid = (l, q = 0.5) => l.slice().sort((a, b) => a - b)[Math.floor(l.length * q)], won = all.filter((m) => m.won === 0).length, lost = all.filter((m) => m.won === 1).length, part = (f) => pc(kills.filter(f).length / kills.length);
  console.log(`${id}: ${all.length} matches, ${kills.length} kills, ${pc(all.reduce((s, m) => s + m.hits, 0) / all.reduce((s, m) => s + m.shots, 0))} of shots hit`);
  console.log(`right side won ${pc(won / (won + lost))} of ${won + lost} (chance alone gives ${pc(0.5 - 1 / Math.sqrt(won + lost))} to ${pc(0.5 + 1 / Math.sqrt(won + lost))}), ${all.length - won - lost} drawn; right side's share of kills ${part((k) => k.side === 0)}`);
  console.log(`a match takes ${mid(all.map((m) => m.time)).toFixed(0)} s, half see somebody within ${mid(all.filter((m) => m.seen !== null).map((m) => m.seen)).toFixed(1)} s of the start, first shot after ${mid(all.filter((m) => m.shot !== null).map((m) => m.shot)).toFixed(1)} s (nine in ten within ${mid(all.filter((m) => m.shot !== null).map((m) => m.shot), 0.9).toFixed(1)} s), a kill ${mid(kills.map((k) => k.t)).toFixed(1)} s after the last respawn (nine in ten ${mid(kills.map((k) => k.t), 0.9).toFixed(1)} s)`);
  console.log(`kill distances: ${[[0, 5], [5, 10], [10, 20], [20, 30], [30, 40], [40, 60], [60, 99]].map(([a, b]) => `${a}-${b} m ${part((k) => k.d >= a && k.d < b)}`).join(', ')}; middle ${mid(kills.map((k) => k.d))} m. Somebody was first noticed at ${mid(met)} m in the middle, ${pc(met.filter((d) => d >= 10 && d <= 30).length / met.length)} at 10 to 30 m, ${pc(met.filter((d) => d > 30).length / met.length)} beyond`);
  const up = kills.filter((k) => k.from[1] - k.at[1] > 1.5).length, down = kills.filter((k) => k.at[1] - k.from[1] > 1.5).length; console.log(`the higher one won ${pc(up / (up + down))} of the ${pc((up + down) / kills.length)} of fights with more than 1.5 m between them`);
  // zones of 6 x 6 m on one floor, left and right together
  const zone = ([x, y, z]) => `${Math.floor(Math.abs(x) / 6) * 6 + 3},${Math.round(y / 3) * 3},${Math.floor(z / 6) * 6 + 3}`, z = new Map(), at = (k) => z.get(k) ?? z.set(k, { won: 0, lost: 0, time: 0 }).get(k);
  for (const k of kills) { at(zone(k.from)).won++; at(zone(k.at)).lost++; } let total = 0; for (const m of all) for (let i = 0; i < m.been.length; i += 3) { at(zone(m.been.slice(i, i + 3))).time++; total++; }
  const rows = [...z].filter(([, v]) => v.won + v.lost > kills.length * 0.004), say = ([k, v]) => `(${k}) ${pc(v.won / kills.length)} of kills, ${pc(v.time / total)} of the time, won ${pc(v.won / (v.won + v.lost))}`;
  console.log(`where the most kills are made (x, y, z of a 6 m square, left and right together):\n  ${rows.slice().sort((a, b) => b[1].won - a[1].won).slice(0, 8).map(say).join('\n  ')}`);
  console.log(`the best places to fight from:\n  ${rows.slice().sort((a, b) => b[1].won / (b[1].won + b[1].lost) - a[1].won / (a[1].won + a[1].lost)).slice(0, 6).map(say).join('\n  ')}`);
  console.log(`the worst:\n  ${rows.slice().sort((a, b) => a[1].won / (a[1].won + a[1].lost) - b[1].won / (b[1].won + b[1].lost)).slice(0, 6).map(say).join('\n  ')}`);
  const tops = Math.max(...world0(id)), top = kills.filter((k) => k.from[1] > tops - 0.5).length, hit = kills.filter((k) => k.at[1] > tops - 0.5).length; console.log(`from the highest place (${tops} m): ${pc(top / kills.length)} of kills; of the fights there the one on top won ${pc(top / (top + hit))}`);
  const starts = MAPS[id].spawns[0].map((s, i) => { const l = all.filter((m) => m.which === i && m.won >= 0); return `${i}: ${pc(l.filter((m) => m.won === 0).length / l.length)} of ${l.length}`; }); console.log(`right side's wins by start: ${starts.join(', ')}`);
  const out = new URL(`./out/${id}/`, import.meta.url); mkdirSync(out, { recursive: true }); writeFileSync(new URL('duels.json', out), JSON.stringify({ kills, met: all.flatMap((m) => m.met), been: all.flatMap((m) => m.been) }));
}
function world0(id) { const { ways } = MAPS[id]; return ways.places.map((p) => p[1]); }
