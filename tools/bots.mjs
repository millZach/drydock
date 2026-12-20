// Practice in a real browser: the bots move, shoot each other and you, you come back somewhere new, the score follows, and it ends.
//   node tools/bots.mjs [--url http://127.0.0.1:5180] [--map dock]
import { check, done, duel, get, player, problems, shot, until } from './lib.mjs';

try {
  const a = await player('Rook'); await a.click('#range'); await until(a, () => drydock.input.locked && drydock.game.live);
  const first = await get(a, () => drydock.game.bots.bots.map((b) => [b.p.x, b.p.z])); await a.waitForTimeout(3000); await shot(a, '40-bots');
  const moved = await get(a, (was) => drydock.game.bots.bots.map((b, i) => Math.hypot(b.p.x - was[i][0], b.p.z - was[i][1])), first); check(moved.filter((d) => d > 2).length >= 3, `bots are on the move (${moved.map((d) => d.toFixed(0))} m in 3 s)`);
  // a real minute for everyone else, as fast as this computer plays it: you stand still and are shot
  const r = await get(a, async () => {
    const g = drydock.game; g.bots.limit = Infinity; const feed = document.getElementById('feed'), lines = new Set(), at = new Set(), seen = new MutationObserver(() => { for (const d of feed.children) lines.add(d.textContent); }); seen.observe(feed, { childList: true });
    for (let i = 0; i < 60 * 480 && (at.size < 4 || i < 60 * 60); i++) { const was = g.p; g.fight(); if (g.p !== was) at.add(`${g.p.x},${g.p.y},${g.p.z}`); if (i % 60 === 0) await new Promise(requestAnimationFrame); }
    await new Promise(requestAnimationFrame); seen.disconnect(); return { lines: [...lines], at: [...at], deaths: g.bots.you.deaths, shown: document.getElementById('my-d').textContent, hp: g.p.hp, dead: g.p.dead };
  });
  check(r.lines.some((l) => /killed you/.test(l)) && r.lines.some((l) => !/you/i.test(l)), `they shoot you and each other: ${r.lines.slice(0, 3).join(' | ')}`);
  check(new Set(r.at).size >= 4 && new Set(r.at).size === r.at.length, `you came back in ${new Set(r.at).size} different places`); check(r.shown === String(r.deaths), `the screen says ${r.shown} deaths`);
  // and your own rifle counts: put one in front of you and shoot it with a real click, whoever moves this computer's mouse meanwhile
  const spots = await duel(a), target = () => get(a, ([near, far]) => { const g = drydock.game, b = g.bots.bots[0]; drydock.settings.sens = 0; g.bots.still = true; Object.assign(g.p, { ...near, vx: 0, vz: 0, hp: 100, dead: 0, ammo: 5, reload: 0, bolt: 0 }); for (const [i, o] of g.bots.bots.entries()) { o.p.y = i ? -40 : 0; o.was = { ...o.p }; } Object.assign(b.p, { ...far, dead: 0, hp: 100, eye: 1.62 }); b.was = { ...b.p }; g.yaw = Math.atan2(near.x - far.x, near.z - far.z); g.pitch = Math.atan2(0.05, Math.hypot(near.x - far.x, near.z - far.z)); window.kills = g.bots.you.kills; }, spots);
  await target(); await a.mouse.down({ button: 'right' }); await until(a, () => { const g = drydock.game; return g.p.ads === 1 && g.hurt === 0 && Math.hypot(g.kick.p, g.kick.vp, g.kick.y, g.kick.vy) < 0.001; }); await a.mouse.down(); await a.mouse.up(); await until(a, () => drydock.game.bots.you.kills === window.kills + 1);
  await shot(a, '41-bot-killed'); check(/Headshot/.test(await get(a, () => document.getElementById('note').textContent)), 'a shot through the scope kills a bot and says headshot');
  const still = await get(a, async () => { const g = drydock.game; g.bots.still = false; g.live = false; const t = g.bots.t; await new Promise((ok) => setTimeout(ok, 400)); const same = g.bots.t === t; g.live = true; return same; }); check(still, 'nobody fights while the menu is open');
  // everybody's numbers while Tab is held
  const table = (id) => get(a, (id) => [...document.querySelectorAll(`#${id} tr`)].map((r) => [...r.children].map((c) => c.textContent)), id), truth = () => get(a, () => [['', 'Kills', 'Deaths', 'Headshots', 'Assists'], ...drydock.game.bots.ranking().map((f) => [f.name, f.kills, f.deaths, f.heads, f.assists].map(String))]);
  await get(a, () => { drydock.game.bots.still = true; }); await a.keyboard.down('Tab'); await until(a, () => !document.getElementById('board').hidden); await shot(a, '42-board');
  const all = await truth(); check(JSON.stringify(await table('board-rows')) === JSON.stringify(all) && all.length === 7, `Tab shows all six: ${all.slice(1).map((l) => l.join(' ')).join(', ')}`); check(all.slice(1).some((l) => l[4] !== '0'), 'somebody had an assist');
  const own = await get(a, () => ['k', 'd', 'h', 'a'].map((k) => document.getElementById(`my-${k}`).textContent)); check(JSON.stringify(own) === JSON.stringify(all.find((l) => l[0] === 'You').slice(1)), `your own line on screen: ${own.join(' ')}`);
  await a.keyboard.up('Tab'); await until(a, () => document.getElementById('board').hidden);
  // your last kill ends it
  await until(a, () => drydock.game.p.bolt === 0); await target(); await get(a, () => { drydock.game.bots.limit = drydock.game.bots.you.kills + 1; }); await until(a, () => { const g = drydock.game; return g.p.ads === 1 && Math.hypot(g.kick.p, g.kick.vp, g.kick.y, g.kick.vy) < 0.001; }); await a.mouse.down(); await a.mouse.up(); await until(a, () => drydock.screen === 'over');
  await a.mouse.up({ button: 'right' }); await shot(a, '43-round-won'); const text = (id) => get(a, (id) => document.getElementById(id).textContent, id); check(await text('over-title') === 'You won' && JSON.stringify(await table('over-stats')) === JSON.stringify(await truth()), `the round ends: ${await text('over-title')}. ${await text('over-sub')}`);
  await a.click('#again'); await until(a, () => drydock.screen === null && drydock.input.locked); check(await get(a, () => drydock.game.bots.all.every((f) => f.kills + f.deaths + f.assists === 0) && drydock.game.bots.limit === 20), 'Play again starts a new one from nothing, to 20');
  // in the queue, a bot wins, and then an opponent turns up while you are reading the result
  await a.evaluate(() => document.exitPointerLock()); await until(a, () => drydock.screen === 'pause'); await a.click('#leave'); await a.click('#find'); await until(a, () => drydock.place === 'queue' && drydock.game.live);
  await get(a, async () => { const g = drydock.game; g.bots.limit = 2; for (let i = 0; i < 60 * 240 && !g.over; i++) { g.fight(); if (i % 60 === 0) await new Promise(requestAnimationFrame); } }); await until(a, () => drydock.screen === 'over'); await shot(a, '44-round-lost');
  check(/ won$/.test(await text('over-title')) && /^You came .*still in the queue/.test(await text('over-sub')), `a bot can win: ${await text('over-title')}. ${await text('over-sub')}`);
  const b = await player('Kestrel'); await b.click('#find'); for (const p of [a, b]) await until(p, () => drydock.game.mode === 'match' && drydock.screen === null); await shot(a, '45-match');
  check(await get(a, () => document.getElementById('my-a').parentElement.hidden && /^First to 10, 8:00 left$/.test(document.getElementById('clock').textContent)), 'the match starts over the result, says how far it goes, and has no assists'); check(await get(a, () => document.getElementById('feed').children.length === 0), 'no kills left over from practice');
} catch (e) { problems.push(`stopped: ${e.message}`); }
await done();
