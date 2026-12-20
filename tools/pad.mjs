// Plays with a controller. The controller is simulated at the browser's gamepad interface, so this
// proves the game's side of it; the feel and a real pad still need a person.
import { calm, check, done, get, player, problems, shot, until, walk } from './lib.mjs';

try {
  const a = await player('Pad');
  await get(a, () => {
    window.pad = { connected: true, mapping: 'standard', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [window.pad];
    window.press = (i, on) => { window.pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; };
  });
  const press = (i, on) => get(a, ([i, on]) => press(i, on), [i, on]), stick = (...v) => get(a, (v) => { window.pad.axes = v; }, v);
  const tap = async (i, seen) => { await press(i, true); await until(a, seen); await press(i, false); };

  // menu: from Find match down to Practice range, then A
  await get(a, () => document.getElementById('find').focus());
  for (const id of ['friend', 'range']) { await tap(13, `document.activeElement.id === '${id}'`); await until(a, () => !drydock.input.padOn[13]); }
  await shot(a, '30-pad-menu');
  await tap(0, () => drydock.screen === null && drydock.game.mode === 'practice');
  check(true, 'the menu works with the d-pad and A'); await calm(a);

  await stick(0, -1, 0, 0); await until(a, () => drydock.game.p.vx < -4);
  await tap(10, () => drydock.game.p.sprint === 1); check(true, 'left stick walks, L3 sprints');
  await stick(0, 0, 0, 0);
  await until(a, () => !drydock.game.p.sprint);
  const y = await get(a, () => drydock.game.yaw);
  await stick(0, 0, 1, 0); await until(a, (y) => drydock.game.yaw < y - 0.3, y); await stick(0, 0, 0, 0);
  check(true, 'right stick turns');
  await press(8, true); await until(a, () => !document.getElementById('board').hidden); await press(8, false); await until(a, () => document.getElementById('board').hidden); check(true, 'View shows the scores');

  // stand where a bot is in the open, look a little beside it, then scope in
  await get(a, () => { const b = drydock.game.bots.bots[1]; Object.assign(b.p, { x: 14, y: 0, z: 6.4 }); b.was = { ...b.p }; });
  await walk(a, [[31.2, 4.4], [26.5, 4.4], [23.8, 6.2]]);
  const offBy = () => { const g = drydock.game, e = g.cam.pos, t = g.targets[1], dx = t.x - e[0], dz = t.z - e[2], dy = t.y + t.eye * 0.78 - e[1]; return Math.hypot(Math.atan2(-dx, -dz) - g.yaw, Math.atan2(dy, Math.hypot(dx, dz)) - g.pitch); };
  const look = () => get(a, () => { const g = drydock.game, e = g.cam.pos, t = g.targets[1]; const dx = t.x - e[0], dz = t.z - e[2], dy = t.y + t.eye * 0.78 - e[1]; g.yaw = Math.atan2(-dx, -dz) + 0.07; g.pitch = Math.atan2(dy, Math.hypot(dx, dz)) + 0.03; });
  const visible = await get(a, () => { const g = drydock.game, e = g.cam.pos, t = g.targets[1]; return g.world.clear(...e, t.x, t.y + t.eye * 0.8, t.z); });
  check(visible, 'the test target is in view');
  for (const assist of [true, false]) {
    await get(a, (v) => { drydock.settings.assist = v; }, assist);
    await look(); const before = await get(a, offBy);
    await press(6, true); await until(a, () => drydock.game.p.ads === 1);
    const after = await get(a, offBy);
    if (assist) { check(after < before * 0.6 && after > 0.0005, `scoping in pulls toward the chest (${(before * 57.3).toFixed(1)} to ${(after * 57.3).toFixed(1)} degrees)`); await shot(a, '31-pad-scoped'); }
    else check(Math.abs(after - before) < 0.004, 'and does nothing when aim assist is switched off');
    await press(6, false); await until(a, () => drydock.game.p.ads === 0);
  }
  await tap(7, () => drydock.game.p.ammo === 4); check(true, 'RT fires');
  await tap(9, () => drydock.screen === 'pause'); check(true, 'Start pauses');
} catch (e) { problems.push(`stopped: ${e.message}`); }
await done();
