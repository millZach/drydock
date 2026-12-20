// A whole match to the kill limit against a player who never stands still, then a rematch.
// Reports how many shots aimed at a head on the shooter's screen the server agreed were head shots.
//   node tools/match.mjs [--gun pistol] [--url ...] [--map dock] [--lag 100] [--jitter 20] [--far http://127.0.0.1:9333]   (far: the second player's browser is on another computer)
import { LAG, arg, check, done, duel, farPlayer, get, player, problems, shot, snipe, until, walkTo } from './lib.mjs';

try {
  const [a, b] = [await player('Rook'), await farPlayer('Kestrel')];
  for (const p of [a, b]) await p.click('#find');
  for (const p of [a, b]) await until(p, () => drydock.game.mode === 'match' && drydock.game.live && !drydock.game.frozen());
  const limit = await get(a, () => drydock.game.limit);
  const [near, far] = await duel(a); await walkTo(a, near.x, near.z, near.y);
  const PISTOL = arg('gun') === 'pistol', ready = async () => { if (PISTOL) { await until(a, () => !drydock.game.p.dead); if (!await get(a, () => drydock.game.p.gun)) await a.keyboard.press('Digit2'); await until(a, () => drydock.game.p.gun === 1); await until(b, () => drydock.game.foe?.gun === 1); } };
  await ready(); if (PISTOL) { await shot(b, '18-pistol-seen'); check(true, 'the other one sees the pistol in your hands'); }
  const got = { head: 0, body: 0, miss: 0 };
  let kills = 0, shots = 0, agreed = 0;
  while (kills < limit && shots < 40) {
    await until(b, () => drydock.game.p.dead === 0 && drydock.game.live);
    await walkTo(b, far.x, far.z, far.y);
    let on = true;
    const strafe = (async () => { while (on) for (const k of ['KeyD', 'KeyA']) { await b.keyboard.down(k); await b.waitForTimeout(280 + Math.random() * 160); await b.keyboard.up(k); } })();
    for (let tries = 0; tries < 6; tries++) {
      const r = await snipe(a, 'head'); shots++;
      const d = await get(a, () => { const m = window.mine, w = drydock.game.saw; return { off: Math.hypot(...m.end.map((v, i) => v - w.end[i])), same: m.hit === (w.target ? (w.head ? 2 : 1) : 0) }; });
      if (d.same && d.off < 0.05) agreed++; else console.log('server and screen disagree', JSON.stringify(d));
      got[['miss', 'body', 'head'][r]]++;
      if ((r === 2 && !PISTOL) || await get(a, (k) => drydock.game.score[drydock.game.side] > k, kills)) break;
    }
    on = false; await strafe;
    await until(a, (k) => drydock.game.score[drydock.game.side] > k, kills, 8000);
    kills++;
  }
  console.log(`lag ${LAG}: ${shots} shots at a moving head: ${JSON.stringify(got)}; corrections`, await get(a, () => drydock.game.corrections || 0), await get(b, () => drydock.game.corrections || 0));
  check(agreed === shots, `the server agreed with the shooter's screen on ${agreed} of ${shots} shots`);
  check(got.head / shots >= 0.9, 'at least 9 in 10 shots that were on the head counted as head shots');
  // the last kill: the body falls, then both see it again through the winner's eyes, and either may skip it
  await until(a, () => drydock.game.foe?.dead && drydock.view.avatars[0].fall === 1); check(await get(a, () => !drydock.game.killcam), 'the loser is on the ground before anything else happens');
  for (const p of [a, b]) await until(p, () => drydock.game.killcam); const film = (p) => get(p, () => { const { own, rest, shot, ...f } = drydock.game.killcam.film; return JSON.stringify([f, shot, own[shot], rest[0].at[shot]]); });
  check(await film(a) === await film(b), 'both see the same final kill'); check(await get(b, (how) => document.getElementById('film-who').textContent.startsWith(`Rook, ${how}`) && drydock.screen === null, PISTOL ? 'pistol headshot' : 'headshot'), 'it says whose it is');
  const skipped = (async () => { await b.waitForTimeout(1300); await b.keyboard.press('KeyF'); await until(b, () => drydock.screen === 'over'); return get(b, () => drydock.game.killcam.t); })();
  await until(a, () => drydock.game.killcam.f > drydock.game.killcam.film.shot + 14); await shot(a, '19-final-kill'); check(await get(a, () => { const k = drydock.game.killcam, f = k.film, c = drydock.view.camera, v = f.rest[0].at[Math.floor(k.f)], d = [v[0] - c.position.x, v[1] + 0.9 - c.position.y, v[2] - c.position.z], l = Math.hypot(...d), e = c.matrixWorld.elements; return (-e[8] * d[0] - e[9] * d[1] - e[10] * d[2]) / l > 0.99; }), 'the winner’s eyes stay on the one who falls');
  check(await skipped < 3, `a key skips it, after ${(await skipped).toFixed(1)} s`);
  for (const p of [a, b]) await until(p, () => drydock.screen === 'over');
  await shot(a, '20-won'); await shot(b, '21-lost');
  check(await get(b, () => document.getElementById('over-title').textContent) === 'You lost', 'the loser is told so');
  const rows = await get(b, () => [...document.querySelectorAll('#over-stats tr')].map((r) => [...r.children].map((c) => c.textContent).join(' '))); check(rows[0] === ' Kills Deaths Headshots Shots Hit' && rows[1].startsWith('Rook 10 0 10 ') && rows[2].startsWith('Kestrel 0 10 0 '), `the result: ${rows.slice(1).join(', ')}`);
  await a.click('#again');
  await until(b, () => /wants a rematch/.test(document.getElementById('over-sub').textContent));
  await b.click('#again');
  for (const p of [a, b]) await until(p, () => drydock.game.mode === 'match' && !drydock.game.over && drydock.game.score[0] === 0);
  check(true, 'a rematch starts from 0 : 0');
} catch (e) { problems.push(`stopped: ${e.message}`); }
await done();
