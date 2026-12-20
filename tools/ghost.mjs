// Somebody to play while the camera rolls: one of the practice bots' brains in your body. Used by tools/clip.mjs.
// The same numbers give the same fight, here and in the browser, so a good one can be looked for without drawing anything:
//   node tools/ghost.mjs [--from 1] [--fights 300] [--seconds 60] [--take 12] [--map dock]
import { fileURLToPath } from 'node:url';

/** A random number generator that can be started again from the same place. Runs in the browser too. */
export function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Gives `you` what a bot has. */
export function haunt(g) { const y = g.you, p = y.p, at = y.at; g.birth(Object.assign(y, { i: 77, skill: 1 })); Object.assign(y, { p, at, yaw: at.yaw, scan: at.yaw }); Object.assign(p, { x: at.x, y: at.y, z: at.z }); return y; }
/** What the ghost wants this tick. Call before anybody moves. */
export function will(g, n) { const y = g.you; if (y.p.dead) return null; if (n % 6 === 0) g.notice(y); return g.think(y); }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  (await import('node:os')).setPriority(10);          // out of the way of whatever else this computer is doing
  const { World } = await import('../shared/world.js'), { MAPS } = await import('../shared/maps/index.js'), { Skirmish } = await import('../shared/bots.js'), { stepPlayer, newPlayer } = await import('../shared/player.js');
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : Number(process.argv[i + 1]); }, FROM = arg('from', 1), FIGHTS = arg('fights', 300), SECONDS = arg('seconds', 60), TAKE = arg('take', 12) * 60;
  const world = new World(MAPS[process.argv.includes('--map') ? process.argv[process.argv.indexOf('--map') + 1] : 'dock']), best = [];
  for (let seed = FROM; seed < FROM + FIGHTS; seed++) {
    const g = new Skirmish(world, { rnd: dice(seed), limit: Infinity }), y = haunt(g), log = []; let targets = g.bots.map((b) => g.seen(b, 0)), mine = [];
    for (let n = 0; n < SECONDS * 60; n++) {
      const cmd = will(g, n), ev = stepPlayer(y.p, cmd ?? { s: 0, b: 0, mx: 0, mz: 0, yaw: y.yaw, pitch: y.pitch }, world), row = { n }; mine = [];
      if (ev.shot) { g.out = []; g.shoot(y, ev.shot, targets); mine = g.out; row.shot = 1; }
      const was = y.p; for (const e of [...mine, ...g.step()]) { if (e.kill?.by === y) row.kill = e.kill; if (e.kill?.who === y) row.died = 1; if (e.shot?.hit === y) row.hurt = 1; }
      if (y.p !== was) { haunt(g); row.back = 1; }
      targets = g.bots.map((b) => g.seen(b, 0)); row.slide = y.p.slideT > 0; row.v = Math.hypot(y.p.vx, y.p.vz); row.air = !y.p.ground; row.y = y.p.y; row.x = y.p.x; row.z = y.p.z; log.push(row);
    }
    for (let s = 0; s + TAKE <= log.length; s += 30) {
      const w = log.slice(s, s + TAKE), kills = w.filter((r) => r.kill); if (kills.length < 2 || w.some((r) => r.died || r.back)) continue;
      const heads = kills.filter((r) => r.kill.head).length, first = (kills[0].n - w[0].n) / 60, last = (w.at(-1).n - kills.at(-1).n) / 60, shots = w.filter((r) => r.shot).length, slides = w.filter((r, i) => r.slide && !w[i - 1]?.slide).length, ran = w.reduce((a, r) => a + r.v / 60, 0), far = kills.map((r) => r.kill.dist), high = Math.max(...w.map((r) => r.y));
      if (last < 0.8 || last > 3 || first < 0.6) continue;
      const score = kills.length * 3 + heads * 2 + Math.min(2, slides) * 1.5 + Math.min(40, ran) / 10 - (shots - kills.length) * 0.7 - Math.abs(first - 2) * 0.6 + (high > 2 ? 1 : 0) - far.filter((d) => d < 8 || d > 55).length;
      best.push({ score: +score.toFixed(1), seed, from: w[0].n, kills: kills.length, heads, shots, slides, ran: Math.round(ran), high: +high.toFixed(1), far: far.join(' '), first: +first.toFixed(1), last: +last.toFixed(1) });
    }
  }
  best.sort((a, b) => b.score - a.score); const seen = new Set(); console.log(JSON.stringify(best.filter((b) => !seen.has(b.seed) && seen.add(b.seed)).slice(0, 12)));
}
