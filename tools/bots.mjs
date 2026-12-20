// Practice in a real browser: the bots move, shoot each other and you, you come back somewhere new, and the score follows.
//   node tools/bots.mjs [--url http://127.0.0.1:5180]
import { check, done, get, player, problems, shot, until } from './lib.mjs';

try {
  const a = await player('Rook'); await a.click('#range'); await until(a, () => drydock.input.locked && drydock.game.live);
  const first = await get(a, () => drydock.game.bots.bots.map((b) => [b.p.x, b.p.z])); await a.waitForTimeout(3000); await shot(a, '40-bots');
  const moved = await get(a, (was) => drydock.game.bots.bots.map((b, i) => Math.hypot(b.p.x - was[i][0], b.p.z - was[i][1])), first); check(moved.filter((d) => d > 2).length >= 3, `bots are on the move (${moved.map((d) => d.toFixed(0))} m in 3 s)`);
  // a real minute for everyone else, as fast as this computer plays it: you stand still and are shot
  const r = await get(a, async () => {
    const g = drydock.game, feed = document.getElementById('feed'), lines = new Set(), at = new Set(), seen = new MutationObserver(() => { for (const d of feed.children) lines.add(d.textContent); }); seen.observe(feed, { childList: true });
    for (let i = 0; i < 60 * 240 && (at.size < 4 || i < 60 * 60); i++) { const was = g.p; g.fight(); if (g.p !== was) at.add(`${g.p.x},${g.p.y},${g.p.z}`); if (i % 60 === 0) await new Promise(requestAnimationFrame); }
    await new Promise(requestAnimationFrame); seen.disconnect(); return { lines: [...lines], at: [...at], deaths: g.bots.you.deaths, shown: document.getElementById('them').textContent, hp: g.p.hp, dead: g.p.dead };
  });
  check(r.lines.some((l) => /killed you/.test(l)) && r.lines.some((l) => !/you/i.test(l)), `they shoot you and each other: ${r.lines.slice(0, 3).join(' | ')}`);
  check(new Set(r.at).size >= 4 && new Set(r.at).size === r.at.length, `you came back in ${new Set(r.at).size} different places`); check(r.shown === `${r.deaths} deaths`, `the board says ${r.shown}`);
  // and your own rifle counts: put one in front of you and shoot it with a real click
  await get(a, () => { const g = drydock.game, b = g.bots.bots[0]; g.bots.still = true; Object.assign(g.p, { x: 24, y: 0, z: 6.2, vx: 0, vz: 0, hp: 100, dead: 0, ammo: 5, reload: 0, bolt: 0 }); for (const [i, o] of g.bots.bots.entries()) { o.p.y = i ? -40 : 0; o.was = { ...o.p }; } Object.assign(b.p, { x: 14, y: 0, z: 6.2, dead: 0, hp: 100, eye: 1.62 }); b.was = { ...b.p }; g.yaw = Math.PI / 2; g.pitch = Math.atan2(0.05, 10); window.kills = g.bots.you.kills; });
  await a.mouse.down({ button: 'right' }); await until(a, () => { const g = drydock.game; return g.p.ads === 1 && g.hurt === 0 && Math.hypot(g.kick.p, g.kick.vp, g.kick.y, g.kick.vy) < 0.001; }); await a.mouse.down(); await a.mouse.up(); await until(a, () => drydock.game.bots.you.kills === window.kills + 1);
  await shot(a, '41-bot-killed'); check(/Headshot/.test(await get(a, () => document.getElementById('note').textContent)), 'a shot through the scope kills a bot and says headshot');
  const still = await get(a, async () => { const g = drydock.game; g.bots.still = false; g.live = false; const t = g.bots.t; await new Promise((ok) => setTimeout(ok, 400)); const same = g.bots.t === t; g.live = true; return same; }); check(still, 'nobody fights while the menu is open');
} catch (e) { problems.push(`stopped: ${e.message}`); }
await done();
