// Plays Bolt in two real browsers with real keys and mouse, and saves screenshots to tools/out.
//   node tools/play.mjs [--url http://127.0.0.1:5180] [--lag 100] [--jitter 20]
// Walking and clicking are real input. Only the aim is computed, by turning the view toward the enemy
// as drawn on that player's screen, which is what a very good player would do.
import { browser, calm, check, done, get, player, problems, shot, snipe, until, walk, walkTo } from './lib.mjs';

try {
  // ---- one player: lobby, practice, the rifle, movement
  const a = await player('Rook');
  await shot(a, '01-lobby');
  await a.click('#range');
  await until(a, () => drydock.input.locked && drydock.game.live); await calm(a);
  await until(a, () => performance.now() - drydock.input.lockedAt > 100);
  // the pointer is read raw, so someone moving the real mouse shows up here too: compare totals
  await get(a, () => { const g = drydock.game; window.turn = { yaw: g.yaw, dx: 0 }; addEventListener('mousemove', (e) => { window.turn.dx += e.movementX; }); });
  await a.mouse.move(640, 360); await a.mouse.move(900, 350, { steps: 5 });
  await until(a, () => window.turn.dx !== 0 && Math.abs(window.turn.yaw - drydock.game.yaw - window.turn.dx * 0.0022 * drydock.settings.sens) < 1e-6);
  check(true, 'the view turns by exactly what the mouse moved, right for right');
  const flick = await get(a, () => { const g = drydock.game; window.turn = { yaw: g.yaw, dx: 0 }; return g.yaw; }); await a.mouse.move(-1500, 350);
  await until(a, () => Math.abs(window.turn.dx) > 2000); await a.waitForTimeout(50);
  const [far, turned] = await get(a, (y) => [window.turn.dx, y - drydock.game.yaw], flick); check(Math.abs(turned - far * 0.0022) < 0.05, `a flick of ${far} counts in one go turns the view ${(turned * 57.3).toFixed(0)} degrees, all of it`);
  await walk(a, [[31.6, 5.5], [26, 6.3], [14.5, 6.4]]);
  await get(a, () => { drydock.game.yaw = 1.35; drydock.game.pitch = 0.03; });
  await shot(a, '02-practice-hip');
  await a.mouse.down({ button: 'right' });
  await until(a, () => drydock.game.p.ads === 1); await shot(a, '03-scope-4x');
  await a.keyboard.press('KeyQ');
  await until(a, () => drydock.game.p.zoom === 2); await shot(a, '04-scope-8x');
  await a.mouse.down({ button: 'left' }); await a.mouse.up({ button: 'left' });
  await until(a, () => drydock.game.p.bolt > 0 && drydock.game.p.bolt < 0.55); await shot(a, '05-bolt');
  await a.mouse.up({ button: 'right' });
  await until(a, () => drydock.game.p.bolt === 0);
  await a.keyboard.press('KeyR');
  await until(a, () => drydock.game.p.reload > 1.0 && drydock.game.p.reload < 1.3); await shot(a, '06-reload');
  await until(a, () => drydock.game.p.reload === 0 && drydock.game.p.ammo === 5);
  check(true, 'scope, zoom, bolt and reload all run from real input');

  // recoil jump: space, look down, click
  await get(a, () => { drydock.game.pitch = -1.5; window.top0 = 0; window.peak = setInterval(() => { window.top0 = Math.max(window.top0, drydock.game.p.y); }, 4); });
  await a.keyboard.press('Space');
  await until(a, () => drydock.game.p.y > 0.6);
  await a.mouse.down({ button: 'left' }); await a.mouse.up({ button: 'left' });
  await until(a, () => !drydock.game.p.ground && drydock.game.p.vy < 0);
  const top = await get(a, () => window.top0);
  check(top > 3, `recoil jump reached ${top.toFixed(1)} m`);
  await until(a, () => drydock.game.p.ground);
  await a.keyboard.press('Escape');
  await get(a, () => document.exitPointerLock());                 // headless Chromium does not do this for Esc
  await until(a, () => drydock.screen === 'pause'); await shot(a, '07-pause');
  await a.click('#leave');

  // ---- two players through the lobby
  await a.click('#find');
  await until(a, () => drydock.place === 'queue');
  await until(a, () => /Looking for/.test(document.getElementById('note').textContent)); await shot(a, '08-queue');
  const b = await player('Kestrel');
  await until(b, () => /1 waiting/.test(document.getElementById('counts').textContent)); await shot(b, '09-lobby-someone-waiting');
  await b.click('#find');
  await until(a, () => /Opponent found/.test(document.getElementById('banner').textContent)); await shot(a, '10-found');
  await Promise.all([a, b].map((p) => until(p, () => drydock.game.mode === 'match' && drydock.game.live)));
  await until(a, () => !drydock.game.frozen()); await until(b, () => !drydock.game.frozen());
  check(true, 'two people who pressed Find match ended up in one match');

  // ---- meet across the gap in the ship and shoot
  const there = async () => {
    const at = await Promise.all([a, b].map((p) => get(p, () => { const q = drydock.game.p; return { x: q.x, y: q.y, z: q.z }; })));
    return at;
  };
  await Promise.all([walkTo(a, 2, 6), walkTo(b, -2, -6)]);
  for (const p of [a, b]) await until(p, () => Math.hypot(drydock.game.p.vx, drydock.game.p.vz) < 0.01);
  const mid = await there();
  await until(a, (m) => Math.hypot(drydock.game.foe.x - m.x, drydock.game.foe.z - m.z) < 0.05, mid[1], 2000).catch(() => {});
  await shot(a, '11-meet'); await shot(b, '12-meet-other-side');
  const seen = await get(a, () => { const f = drydock.game.foe; return { x: f.x, y: f.y, z: f.z }; });
  check(Math.hypot(seen.x - mid[1].x, seen.z - mid[1].z) < 0.05, `each sees the other where they are (${Math.hypot(seen.x - mid[1].x, seen.z - mid[1].z).toFixed(2)} m off)`);
  const fixes = await Promise.all([a, b].map((p) => get(p, () => drydock.game.corrections || 0)));
  check(fixes.every((n) => n <= 3), `prediction matched the server while walking (${fixes.join(' and ')} corrections)`);

  check(await snipe(a, 'chest') === 1, 'a chest shot is a body hit');
  await until(b, () => drydock.game.p.hp < 50);
  await shot(b, '13-hurt');
  check(await get(b, () => drydock.game.p.dead === 0), 'one body shot does not kill');

  // the other player strafes with real keys while being shot at
  let strafing = true;
  const strafe = (async () => { while (strafing) { for (const k of ['KeyD', 'KeyA']) { await b.keyboard.down(k); await b.waitForTimeout(330); await b.keyboard.up(k); } } })();
  const res = [];
  for (let i = 0; i < 4; i++) {
    if (await get(a, () => drydock.game.foe?.dead)) break;
    const r = await snipe(a, 'head'); res.push(r);
    if (r === 2) break;
  }
  strafing = false; await strafe;
  check(res.includes(2), `a head shot on a strafing player connects (results ${res.join(',')})`);
  await until(a, () => drydock.game.score[drydock.game.side] >= 1); await shot(a, '14-kill'); await shot(b, '15-killed');
  await until(b, () => drydock.game.p.dead === 0 && drydock.game.p.hp === 100);
  check(true, 'the dead player respawns at full health');

  console.log('corrections', await Promise.all([a, b].map((p) => get(p, () => drydock.game.corrections || 0))), 'rtt', await get(a, () => Math.round(drydock.net.rtt)), 'view delay', await get(a, () => Math.round(drydock.net.delay)));

  // ---- leave: the one who stays wins
  await b.close();
  await until(a, () => drydock.screen === 'over'); await shot(a, '16-over');
  check(await get(a, () => document.getElementById('over-title').textContent) === 'You won', 'the player who stays wins');
  await a.click('#p-over .to-lobby');

  // ---- private link
  await a.click('#friend'); await until(a, () => drydock.place === 'room'); await shot(a, '17-friend');
  const link = await a.inputValue('#link');
  const c = await browser.newContext({ viewport: { width: 1280, height: 720 } }).then((x) => x.newPage());
  await c.goto(link); await until(c, () => !document.getElementById('join').disabled); await shot(c, '18-invited');
  await c.click('#join');
  await Promise.all([a, c].map((p) => until(p, () => drydock.game.mode === 'match')));
  check(true, 'a private link starts a match');

  // ---- a link pasted into a tab where the game is open: only the hash changes, and it must do what a new tab does
  const d = await player('Wren');
  /** Marks the page, so a page that loaded again shows, and waits until it has heard of its new address. */
  const paste = async (p, to) => { await get(p, () => { window.same = true; window.heard = false; addEventListener('hashchange', () => { window.heard = true; }, { once: true }); }); await p.goto(to); };
  const invited = (p) => until(p, () => !window.same && window.drydock?.screen === 'home' && !document.getElementById('join').hidden && !document.getElementById('join').disabled, null, 30000);
  const both = (...two) => Promise.all(two.map((p) => until(p, () => drydock.game.mode === 'match' && drydock.game.live && drydock.input.locked)));
  const invite = async (p) => { await get(p, () => { window.same = true; }); await p.click('#friend'); await until(p, () => drydock.place === 'room'); return p.inputValue('#link'); };
  await both(a, c);
  for (const [p, to, what] of [[c, link, 'the same link again'], [a, link, 'your own link'], [c, link.replace(/#.*/, '#No-Invitation'), 'a hash that is no invitation']]) {
    await paste(p, to); await until(p, () => window.heard);
    await until(p, (t) => drydock.net.buf.at(-1).t > t + 1000, await get(p, () => drydock.net.buf.at(-1).t));
    check(await get(p, () => window.same && drydock.place === 'match' && !/^#[a-z0-9]+$/.test(location.hash)), `${what}: the match goes on`);
  }
  const wins = async (p, how) => { await until(p, () => drydock.screen === 'over'); check(await get(p, () => document.getElementById('over-title').textContent === 'You won' && /left the match/.test(document.getElementById('over-sub').textContent)), how); await p.click('#p-over .to-lobby'); };
  /** c accepts; neither making a link nor joining by one may load a page again. */
  const join = async (from) => {
    await get(c, () => { window.same = true; }); await c.click('#join'); await both(c, d);
    check(await get(c, () => window.same && !location.hash) && await get(d, () => window.same), `a link pasted ${from} leads to the friend who sent it`);
  };
  let next = await invite(d), link0;
  await paste(c, next); await wins(a, 'whoever leaves a match for a link loses it'); await invited(c); await join('during a match');
  const counts = (n) => until(a, (n) => document.getElementById('counts').textContent.includes(`, ${n} waiting`), n);
  for (const [from, go, left] of [
    ['in the menu', () => {}, () => {}],
    ['in practice', async () => { await c.click('#range'); await until(c, () => drydock.game.live && drydock.input.locked); }, () => {}],
    ['in the queue', async () => { await c.click('#find'); await counts(1); }, async () => { await counts(0); check(true, 'and the queue forgets whoever left it for a link'); }],
    ['in a room of their own', async () => { link0 = await invite(c); }, async () => {
      await paste(a, link0); await invited(a); await a.click('#join'); await until(a, () => /not here/.test(document.getElementById('note').textContent)); check(true, 'and nobody is matched in the room they left');
    }],
  ]) {
    await get(c, () => document.exitPointerLock()); await until(c, () => drydock.screen === 'pause'); await c.click('#leave'); await wins(d, `(${from}) the friend wins the match before`);
    next = await invite(d); await go(); await paste(c, next); await invited(c); await left(); await join(from);
  }
} catch (e) { problems.push(`stopped: ${e.message}`); }
await done();
