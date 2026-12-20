// Two people with different maps ready end up on one that both have, the host of a private match chooses, and practice goes where
// you say. Two browsers, on a server of its own with a second map that exists nowhere else: a small yard without models.
//   node tools/maps.mjs [--port 5189]
import * as build from '../shared/maps/build.js';
import { MATCH } from '../shared/config.js';
import { MAPS } from '../shared/maps/index.js';

function yard({ layout }) {
  const { solids, box } = layout(), X = 20, Z = 15;
  box(0, -1, 0, 2 * X + 4, 1, 2 * Z + 4, 'paving'); box(0, 0, -11, 2 * X, 1.8, 8, 'stone');
  for (const s of [-1, 1]) {
    box(s * (X + 0.5), 0, 0, 1, 8, 2 * Z + 2, 'plaster'); box(0, 0, s * (Z + 0.5), 2 * X, 8, 1, 'plaster');
    for (let i = 0; i < 6; i++) box(s * 12, 0, -5.175 - 0.35 * i, 3, 0.3 * (i + 1), 0.35, 'steps');
    box(s * 9, 0, 7, 5, 3.4, 5, 'plaster'); box(s * 9, 3.4, 7, 5.4, 0.3, 5.4, 'roof'); box(s * 3, 1.8, -11, 1.4, 1.1, 1.4, 'crate');
  }
  const start = (s) => [11, 0].map((z) => ({ x: s * 17.5, y: 0, z, yaw: s * Math.PI / 2 }));
  return { id: 'yard', name: 'Test Yard', solids, ways: null, spawns: [start(1), start(-1)], grid: { x: 19.5, z: 14.5, top: 9 }, rest: (n) => n.y < 2, leaps: 99 };
}
MAPS.yard = yard(build); MATCH.kills = 1;
const at = process.argv.indexOf('--port'); process.env.PORT = at < 0 ? '5189' : process.argv[at + 1]; process.argv.push('--dev', '--url', `http://127.0.0.1:${process.env.PORT}`);
await import('../server/index.js');
const { check, done, duel, get, pad, player, problems, shot, snipe, until, walkTo } = await import('./lib.mjs');

/** Somebody whose second map does not arrive until arrive() is called. query: what stands behind the address, such as the map they keep to. */
async function person(name, query = '') {
  let arrive; const held = new Promise((go) => { arrive = go; });
  const p = await player(name, undefined, { query, prepare: async (ctx) => {
    await ctx.route(/\/shared\/maps\/index\.js/, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: `${await a.text()}\nimport * as BUILD from '/shared/maps/build.js';\nMAPS.yard = (${yard})(BUILD);` }); });
    // the yard has no file of its own to wait for, so it gets a sound
    await ctx.route(/\/client\/place\.js/, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: `${await a.text()}\nTOLD['./maps/yard.sounds.json'] = { ground: {}, bed: [{ loop: 'yard', gain: 0 }] };` }); });
    await ctx.route('**/audio/yard.ogg', async (r) => { if (!/map=yard/.test(query)) await held; await r.fulfill({ path: 'public/audio/sea.ogg' }); });
  } });
  return Object.assign(p, { arrive });
}
// the maps load one after the other and the yard is the last: whoever waits for it waits for all the open ones
const have = (p) => get(p, () => drydock.have()), drawn = (p, id) => until(p, (id) => drydock.game.mode === 'match' && drydock.game.world.map.id === id && drydock.view.on && drydock.view.place.map.id === id, id, 60000);
const open = Object.values(MAPS).filter((m) => m.open !== false).map((m) => m.name), others = open.slice(1);      // the button goes through them in this order
const label = (p, id) => get(p, (id) => document.getElementById(id).textContent, id), text = (p, id, like) => until(p, ([id, like]) => new RegExp(like).test(document.getElementById(id).textContent), [id, like]);

try {
  const [a, b] = [await person('Rook', '&map=yard'), await person('Kestrel')];
  const [ha, hb] = [await have(a), await have(b)]; check(ha.join() === 'yard' && hb.includes('dock') && !hb.includes('yard'), `one has only the yard, the other everything else (${hb.join(', ')})`);
  for (const p of [a, b]) await p.click('#find');
  for (const p of [a, b]) await text(p, 'counts', '2 waiting'); check(await get(a, () => drydock.place) === 'queue', 'so they are not sent to each other');
  b.arrive(); for (const p of [a, b]) await drawn(p, 'yard');
  check((await have(b)).includes('yard'), 'as soon as the yard has arrived they play there, both with it on the screen');

  for (const p of [a, b]) await until(p, () => drydock.game.live && !drydock.game.frozen());
  const [near, far] = await duel(a); await Promise.all([walkTo(a, near.x, near.z, near.y), walkTo(b, far.x, far.z, far.y)]); await shot(a, '50-yard-match');
  check(await snipe(a, 'head') === 2, 'a shot at the head on the plain map is a head shot');
  for (const p of [a, b]) await until(p, () => drydock.screen === 'over');
  for (const p of [a, b]) await p.click('#again');
  for (const p of [a, b]) { await until(p, () => !drydock.game.over && drydock.game.score[0] === 0); await drawn(p, 'yard'); } check(true, 'the rematch is on one both have again');
  await a.close(); await until(b, () => drydock.screen === 'over'); await b.click('#p-over .to-lobby');

  // ---- practice where you say
  await shot(b, '51-home'); check(/Dry Dock/i.test(await label(b, 'range-map')), `practice offers a map: ${await label(b, 'range-map')}`);
  for (const name of others) { await b.click('#range-map'); check((await label(b, 'range-map')).endsWith(name), `one click further: ${name}`); } await b.click('#range');
  await until(b, () => drydock.game.mode === 'practice' && drydock.game.live && drydock.view.on && drydock.view.place.map.id === 'yard'); await shot(b, '52-yard-practice'); check(true, 'practice is there');
  await get(b, () => document.exitPointerLock()); await until(b, () => drydock.screen === 'pause'); await b.click('#leave');

  // ---- a private match where the host says
  await b.click('#friend'); await until(b, () => drydock.place === 'room'); check(/Any/.test(await label(b, 'friend-map')), 'a private match is left to chance');
  while (!/Test Yard/.test(await label(b, 'friend-map'))) await b.click('#friend-map'); await shot(b, '53-friend');
  const c = await person('Wren', /#.*/.exec(await b.inputValue('#link'))[0]); await c.click('#join');
  await b.click('#friend-range'); await text(b, 'note', 'Your friend is still loading Test Yard'); await shot(b, '54-friend-loading');
  c.arrive(); for (const p of [b, c]) await drawn(p, 'yard'); check(true, 'the host asked for the yard, and the match waited until the guest had it'); await shot(c, '55-guest');

  // ---- with a controller, and a map that is still on its way
  const d = await person('Merlin'), { tap } = await pad(d), behind = () => get(d, () => drydock.view.place?.map.id); await get(d, () => document.getElementById('range').focus());
  await tap(13, () => document.activeElement.id === 'range-map'); for (const name of others) await tap(0, (name) => document.activeElement.textContent.endsWith(name), name);
  const now = await behind(); check(now !== 'yard' && (await have(d)).includes(now), `a map chosen before it has arrived: the menu still stands in front of one that is here (${now})`); d.arrive();
  await until(d, () => drydock.view.on && drydock.view.place?.map.id === 'yard', null, 60000); check(await get(d, () => drydock.screen) === 'home', 'and in front of the yard as soon as that is here');
  await tap(12, () => document.activeElement.id === 'range'); await tap(0, () => drydock.screen === null && drydock.game.mode === 'practice'); check(await behind() === 'yard', 'practice starts there, all with the controller');
} catch (e) { problems.push(`stopped: ${e.stack}`); }
await done();
