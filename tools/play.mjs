// Plays Drydock in two real browsers with real keys and mouse, and saves screenshots to tools/out.
//   node tools/play.mjs [--url http://127.0.0.1:5180] [--lag 100] [--jitter 20]
// Walking and clicking are real input. Only the aim is computed, by turning the view toward the enemy
// as drawn on that player's screen, which is what a very good player would do.
import { browser, check, done, get, player, problems, shot, snipe, until, walk } from './lib.mjs';

try {
  // ---- one player: lobby, practice, the rifle, movement
  const a = await player('Rook');
  await shot(a, '01-lobby');
  await a.click('#range');
  await until(a, () => drydock.input.locked && drydock.game.live);
  await until(a, () => performance.now() - drydock.input.lockedAt > 100);
  // the pointer is read raw, so someone moving the real mouse shows up here too: compare totals
  await get(a, () => { const g = drydock.game; window.turn = { yaw: g.yaw, dx: 0 }; addEventListener('mousemove', (e) => { window.turn.dx += e.movementX; }); });
  await a.mouse.move(640, 360); await a.mouse.move(900, 350, { steps: 5 });
  await until(a, () => window.turn.dx !== 0 && Math.abs(window.turn.yaw - drydock.game.yaw - window.turn.dx * 0.0022 * drydock.settings.sens) < 1e-6);
  check(true, 'the view turns by exactly what the mouse moved, right for right');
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
  // switch it off with the key and try again
  await a.keyboard.press('Digit2');
  check(await get(a, () => drydock.game.mods.recoil === false), 'key 2 switches the recoil jump off');
  await a.keyboard.press('Digit2');
  // mag grip on the hull side
  await walk(a, [[12, 5.6]]);
  await get(a, () => { drydock.game.yaw = 0; drydock.game.pitch = 0; });
  await a.keyboard.down('Space');
  await until(a, () => drydock.game.p.grip > 0, null, 4000).then(() => check(true, 'mag grip catches a container or hull')).catch(() => check(false, 'mag grip catches a container or hull'));
  await a.keyboard.up('Space');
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
  await Promise.all([walk(a, [[31.6, 5.5], [26, 6.3], [2, 6]]), walk(b, [[-31.6, -5.5], [-26, -6.3], [-2, -6]])]);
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
} catch (e) { problems.push(`stopped: ${e.message}`); }
await done();
