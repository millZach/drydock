// A whole match to the kill limit against a player who never stands still, then a rematch.
// Reports how many shots aimed at a head on the shooter's screen the server agreed were head shots.
//   node tools/match.mjs [--url ...] [--lag 100] [--jitter 20]
import { LAG, check, done, get, player, problems, shot, snipe, until, walk } from './lib.mjs';

const spot = (p) => get(p, () => { const q = drydock.game.p; return { x: q.x, y: q.y, z: q.z }; });
/** From any spawn to the gap amidships, on whichever side of the ship it starts. */
async function toGap(p, stopX) {
  const { x, y, z } = await spot(p), sx = Math.sign(x), sz = Math.sign(z) || 1;
  await walk(p, [...(y > 2 ? [[sx * 33, sz * 14]] : []), [sx * 31.2, sz * 4.4], [sx * 26.5, sz * 4.4], [sx * 23.5, sz * 6.1], [sx * stopX, sz * 6]]);
}
try {
  const [a, b] = [await player('Rook'), await player('Kestrel')];
  for (const p of [a, b]) await p.click('#find');
  for (const p of [a, b]) await until(p, () => drydock.game.mode === 'match' && drydock.game.live && !drydock.game.frozen());
  const limit = await get(a, () => drydock.game.limit);
  await toGap(a, 1.5);
  const got = { head: 0, body: 0, miss: 0 };
  let kills = 0, shots = 0, agreed = 0;
  while (kills < limit && shots < 40) {
    await until(b, () => drydock.game.p.dead === 0 && drydock.game.live);
    await toGap(b, 1.5);
    let on = true;
    const strafe = (async () => { while (on) for (const k of ['KeyD', 'KeyA']) { await b.keyboard.down(k); await b.waitForTimeout(280 + Math.random() * 160); await b.keyboard.up(k); } })();
    for (let tries = 0; tries < 6; tries++) {
      const r = await snipe(a, 'head'); shots++;
      const d = await get(a, () => { const m = window.mine, w = drydock.game.saw; return { off: Math.hypot(...m.end.map((v, i) => v - w.end[i])), same: m.hit === (w.target ? (w.head ? 2 : 1) : 0) }; });
      if (d.same && d.off < 0.05) agreed++; else console.log('server and screen disagree', JSON.stringify(d));
      got[['miss', 'body', 'head'][r]]++;
      if (r === 2 || await get(a, (k) => drydock.game.score[drydock.game.side] > k, kills)) break;
    }
    on = false; await strafe;
    await until(a, (k) => drydock.game.score[drydock.game.side] > k, kills, 8000);
    kills++;
  }
  console.log(`lag ${LAG}: ${shots} shots at a moving head: ${JSON.stringify(got)}; corrections`, await get(a, () => drydock.game.corrections || 0), await get(b, () => drydock.game.corrections || 0));
  check(agreed === shots, `the server agreed with the shooter's screen on ${agreed} of ${shots} shots`);
  check(got.head / shots >= 0.9, 'at least 9 in 10 shots that were on the head counted as head shots');
  for (const p of [a, b]) await until(p, () => drydock.screen === 'over');
  await shot(a, '20-won'); await shot(b, '21-lost');
  check(await get(b, () => document.getElementById('over-title').textContent) === 'You lost', 'the loser is told so');
  await a.click('#again');
  await until(b, () => /wants a rematch/.test(document.getElementById('over-sub').textContent));
  await b.click('#again');
  for (const p of [a, b]) await until(p, () => drydock.game.mode === 'match' && !drydock.game.over && drydock.game.score[0] === 0);
  check(true, 'a rematch starts from 0 : 0');
} catch (e) { problems.push(`stopped: ${e.message}`); }
await done();
