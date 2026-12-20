// The pistol with real keys, clicks and wheel in practice: changing weapons, shooting somebody up close, reloading, and the frame rate in Settings.
// A match with it, over a bad line: node tools/match.mjs --gun pistol --lag 100 --jitter 20
//   node tools/pistol.mjs [--url http://127.0.0.1:5180] [--map dock]
import { check, done, duel, get, player, problems, shot, until } from './lib.mjs';

try {
  const a = await player('Rook'), text = (id) => get(a, (id) => document.getElementById(id).textContent.replace(/\s+/g, ' ').trim(), id);
  await a.click('#range'); await until(a, () => drydock.input.locked && drydock.game.live);
  // every sound that starts, by its name
  await get(a, () => { const s = drydock.game.sound, play = s.play.bind(s); window.heard = []; s.play = (n, o) => { window.heard.push(n); return play(n, o); }; });
  const heard = (n) => get(a, (n) => window.heard.includes(n), n), quiet = () => get(a, () => { window.heard.length = 0; });

  // alone with one bot, face to face, the way bots.mjs does it: nobody else's mouse may move the aim
  const spots = await duel(a), put = (dist, up) => get(a, ([[near, far], dist, up]) => {
    const g = drydock.game, b = g.bots.bots[0], l = Math.hypot(far.x - near.x, far.z - near.z), at = { x: near.x + (far.x - near.x) * dist / l, y: far.y, z: near.z + (far.z - near.z) * dist / l }; drydock.settings.sens = 0; g.bots.still = true;
    Object.assign(g.p, { ...near, vx: 0, vz: 0, hp: 100, dead: 0 }); for (const [i, o] of g.bots.bots.entries()) { o.p.y = i ? -40 : 0; o.was = { ...o.p }; } Object.assign(b.p, { ...at, dead: 0, hp: 100, eye: 1.62 }); b.was = { ...b.p };
    g.yaw = Math.atan2(near.x - far.x, near.z - far.z); g.pitch = Math.atan2(up - 1.62, dist); window.kills = g.bots.you.kills;
  }, [spots, dist, up]);
  const steady = () => until(a, () => { const g = drydock.game, p = g.p; return (p.gun ? p.gap : p.bolt) === 0 && p.draw === 0 && p.reload === 0 && g.hurt === 0 && Math.hypot(g.kick.p, g.kick.vp, g.kick.y, g.kick.vy) < 0.002; });
  const click = async () => { const n = await get(a, () => { const p = drydock.game.p; return [p.clip, p.ammo]; }); await a.mouse.down(); await a.mouse.up(); await until(a, ([c, r]) => drydock.game.p.clip < c || drydock.game.p.ammo < r, n); };
  const hp = () => get(a, () => drydock.game.bots.bots[0].p.hp), holds = (gun) => until(a, (g) => { const { p } = drydock.game; return p.gun === g && p.draw === 0 && drydock.view.rifle.shown === g; }, gun, 4000);
  const later = async (n) => { const s = await get(a, () => drydock.game.seq); await until(a, (s) => drydock.game.seq >= s, s + n); };      // that many ticks of the game
  await put(8, 1.0);

  // keys and wheel
  const arms = await get(a, () => [...document.getElementById('arms').children].map((e) => e.textContent).join(', ')); check(arms === '1 Rifle, 2 Pistol', `the corner says what there is: ${arms}`);
  await a.keyboard.press('Digit2'); await holds(1); check(await text('rounds') === '10 / 10', `2 takes the pistol, ${await text('rounds')}`); check(await heard('drawPistol'), 'and it is heard'); await shot(a, '50-pistol');
  await a.keyboard.press('Digit2'); await later(8); check(await get(a, () => drydock.game.p.gun === 1 && drydock.game.p.draw === 0), '2 again changes nothing');
  await a.keyboard.press('Digit1'); await holds(0); check(await text('rounds') === '5 / 5', `1 takes the rifle, ${await text('rounds')}`);
  for (let i = 0; i < 4; i++) await a.mouse.wheel(0, 120); await holds(1); await later(20); check(await get(a, () => drydock.game.p.gun === 1), 'a flick of four notches changes once');
  await a.mouse.wheel(0, -120); await holds(0); await later(20); check(true, 'and the wheel goes back too');
  await a.mouse.down({ button: 'right' }); await until(a, () => drydock.game.p.ads === 1); await a.mouse.wheel(0, 120); await until(a, () => drydock.game.p.zoom === 2); check(await get(a, () => drydock.game.p.gun === 0), 'in the scope the wheel zooms and leaves the rifle up');
  await a.mouse.wheel(0, 120); await until(a, () => drydock.game.p.zoom === 1); await a.keyboard.press('Digit2'); await holds(1); await until(a, () => drydock.game.p.ads === 1);
  check(await get(a, () => Number(getComputedStyle(document.getElementById('sight')).opacity) === 0 && drydock.view.rifle.lens[2] === 0), 'over the pistol’s sights there is no scope'); await steady(); await shot(a, '51-pistol-sights');

  // three in the body
  const left = []; for (let i = 0; i < 3; i++) { await steady(); await click(); await until(a, (h) => drydock.game.bots.bots[0].p.hp < h, left.at(-1) ?? 100); left.push(Math.max(0, await hp())); }
  check(left.join() === '60,20,0', `three body shots at 8 m: ${left.join(', ')} left`); await until(a, () => drydock.game.bots.you.kills === window.kills + 1);
  const said = await get(a, () => document.getElementById('feed').lastElementChild?.textContent ?? ''); check(/You killed .*, pistol, 8 m/.test(said) || /killed .*, pistol, 8 m/.test(said), `it says "${said}"`); check(await heard('pistol'), 'the shots are heard'); await shot(a, '52-pistol-kill');
  // one in the head, one in the body
  await put(8, 1.69); await steady(); await click(); await until(a, () => drydock.game.bots.bots[0].p.hp < 100); const head = await hp(); await put(8, 1.0); await get(a, (h) => { drydock.game.bots.bots[0].p.hp = h; }, head); await steady(); await click(); await until(a, () => drydock.game.bots.you.kills === window.kills + 1); check(head === 20, `a head shot leaves ${head}, the next one kills`);
  // the rifle first, then the pistol: what a miss up close is answered with
  await a.keyboard.press('Digit1'); await put(8, 1.0); await holds(0); await until(a, () => drydock.game.p.ads === 1); await steady(); await click(); await until(a, () => drydock.game.bots.bots[0].p.hp < 100); await a.keyboard.press('Digit2'); await holds(1); await until(a, () => drydock.game.p.ads === 1);
  const at = await get(a, () => drydock.game.p.bolt); check(at > 0.5, `the pistol is up while the rifle still needs its bolt (${at.toFixed(2)} s of it)`); await steady(); await click(); await until(a, () => drydock.game.bots.you.kills === window.kills + 1); check(true, 'and one round finishes what the rifle began');

  // empty, and a reload
  await a.mouse.up({ button: 'right' }); await put(8, 1.0); await get(a, () => { drydock.game.bots.bots[0].p.y = -40; drydock.game.bots.bots[0].was = { ...drydock.game.bots.bots[0].p }; }); await quiet();
  while (await get(a, () => drydock.game.p.clip > 0)) { await until(a, () => drydock.game.p.gap === 0); await click(); }
  await until(a, () => drydock.game.p.reload > 0); check(await text('rounds') === 'Reloading', 'the empty pistol reloads by itself'); await until(a, () => drydock.game.p.clip === 10); check(await heard('clipOut') && await heard('clipIn') && await heard('slide'), 'magazine out, in and the slide are heard');
  await click(); await a.keyboard.press('KeyR'); await until(a, () => drydock.game.p.reload > 0); await a.keyboard.press('Digit1'); await holds(0); check(await get(a, () => drydock.game.p.reload === 0 && drydock.game.p.clip === 9), 'changing weapons breaks off a reload');

  // Settings, the way a player gets there
  await get(a, () => document.exitPointerLock()); await until(a, () => drydock.screen === 'pause'); await a.click('#p-pause .to-settings'); const rate = a.locator('#fields label', { hasText: /^Frame rate/ }).locator('select');
  check((await rate.locator('option').allTextContents()).join(' | ') === 'As fast as the monitor | 60 | 120 | 240', `Frame rate offers ${(await rate.locator('option').allTextContents()).join(', ')}`);
  const pace = () => get(a, () => new Promise((ok) => { const g = drydock.game, real = g.frame, t = []; g.frame = function (dt) { t.push(performance.now()); if (t.length > 90) { g.frame = real; ok({ fps: 1000 * (t.length - 1) / (t.at(-1) - t[0]), monitor: drydock.view.pace.monitor, every: drydock.view.pace.every }); } return real.call(g, dt); }; }));
  for (const r of ['60', '120', '240', 'monitor']) { await rate.selectOption(r); const p = await pace(), most = r === 'monitor' ? p.monitor : Math.min(p.monitor, Number(r)); check(p.fps > most * 0.85 && (r === 'monitor' || p.monitor / p.every >= Math.min(p.monitor, Number(r)) * 0.9), `${r}: ${p.fps.toFixed(0)} a second on a ${p.monitor} Hz screen. ${await text('limit-rate')}`); if (r === '240') await shot(a, '53-settings'); }
  await rate.selectOption('120'); await a.click('#settings-back'); await a.reload(); await a.waitForFunction(() => window.drydock?.screen === 'home'); check(await get(a, () => drydock.settings.rate === '120' && drydock.view.pace.want === 120), 'the choice is still there after loading the page again');
} catch (e) { problems.push(`stopped: ${e.message}`); }
await done();
