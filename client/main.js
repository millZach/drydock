// Menus, lobby and the frame loop.
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';
import { View } from './view.js';
import { Place } from './place.js';
import { Input, PAD } from './input.js';
import { Hud, scores } from './hud.js';
import { Sound } from './audio.js';
import { Net } from './net.js';
import { Game } from './game.js';
import { Counter } from './pace.js';
import { FIELDS, save, settings } from './settings.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const view = new View(canvas, settings.quality, settings.rifle), input = new Input(canvas), hud = new Hud(), sound = new Sound();

let screen = 'home', backTo = 'home';
let place = 'lobby';                 // lobby | queue | joining (on the way to an opponent) | room (waiting for a friend) | found | match
let since = 0, foundAt = 0, foundName = '', rival = '';
const linked = () => /^#([a-z0-9]{4,12})$/.exec(location.hash)?.[1] ?? null, unlink = () => history.replaceState(null, '', location.pathname + location.search), invite = linked();
let code = null;
let guest = false, alone = false;      // in a room by somebody else's link; and nobody else is in it
let late = null;                       // both are in it, but one of them is still loading this map

// ---- maps. The first one is on the screen before the menu is; the others follow in the background
// ?map=<id>: that one first, finished or not, and if matches are played on it, no other
const asked = MAPS[new URLSearchParams(location.search).get('map')], first = asked ?? MAPS.dock, OPEN = Object.values(MAPS).filter((m) => m.open !== false && (!asked || asked.open === false || m === asked));
const places = {}, worlds = {}, placeOf = (id) => (places[id] ??= new Place(MAPS[id], view.full, tell)), worldOf = (id) => (worlds[id] ??= new World(MAPS[id]));
let ground = first.id, want = null, trip = 0;      // where to practise; what the host of a private match asks for, null for any; which journey this is
let ahead = first.id, chosen = null;   // the map behind the loading bar; the one to show behind the menu as soon as it is here
/** What a match can be on: nobody has to wait for a map. */
const have = () => OPEN.filter((m) => places[m.id]?.ready).map((m) => m.id);

/** Another map is there: whoever could meet this player wants to know, and so does somebody who has just chosen it. */
function tell() { const m = { t: 'maps', maps: have() }; if (place === 'queue') net.lobby.send(m); net.send(m); if (chosen) peek(chosen); }
/** The menu stands in front of the map you choose. */
function peek(id) { chosen = id; const p = placeOf(id); if (!p.ready) p.load().catch(() => {}); else if (game.mode === 'idle') travel(id); }

/** To another map: its rules at once, its picture and its sound as soon as the graphics card has it. */
function travel(id) {
  const p = placeOf(id); chosen = null; if (game.world.map.id !== id) game.enter(worldOf(id));
  view.show(p).then(() => { if (view.place === p) sound.enter(p.look.sounds, (f) => p.file(f)); }).catch((e) => { console.error(e); stop(`${MAPS[id].name} did not load (${e.message}). Reload the page.`); });
}

/** Every open map, while nobody would notice. */
async function stock() {
  for (const { id } of OPEN) {
    const p = placeOf(id);
    // unpacking a map holds everything up for a moment, so not while somebody fights bots, unless they look for an opponent or have asked for this map
    const rest = async () => { await view.idle(); while (game.mode === 'practice' && game.live && place === 'lobby' && id !== chosen && !p.hurry) await new Promise((go) => setTimeout(go, 100)); };
    for (let wait = 5; !p.ready; wait *= 2) await p.load(rest).catch((e) => { console.warn(e); return new Promise((go) => setTimeout(go, wait * 1000)); });
    await rest(); worldOf(id).nav;
    await p.stock(rest).catch((e) => console.warn(e));                      // fetched again when the map is on the screen
  }
}

function show(name) {
  screen = name;
  $('menu').hidden = name === null; $('notice').hidden = !$('notice').textContent;
  for (const s of document.querySelectorAll('.panel')) s.hidden = s.id !== `p-${name}`;
  $('keys').hidden = name === 'over' || name === 'settings';
  game.live = name === null;
  if (name !== null) { input.unlock(); if (input.device === 'pad') $(`p-${name}`).querySelector('button.main:not([hidden])')?.focus(); }
}

/** Hand control to the player. Without a click the browser may refuse the mouse, so fall back to a menu. */
async function play() {
  show(null);
  canvas.focus();
  if (input.device === 'pad') return;
  await input.lock();
  setTimeout(() => { if (screen === null && !input.locked && input.device !== 'pad') pause(); }, 250);
}
function pause() {
  if (screen !== null) return;
  if (game.killcam) return game.killcam.skip();
  $('pause-title').textContent = game.mode === 'match' ? 'Match running' : 'Practice range';
  $('pause-sub').textContent = game.mode === 'match' ? 'The match does not stop while this is open.' : place === 'queue' || place === 'joining' ? 'You are still in the queue.' : '';
  show('pause');
}
/** Out of the queue, the room or the match, whichever it was. */
function quit() { net.leave(); foundAt = 0; if (place !== 'lobby') net.lobby.send({ t: 'home' }); place = 'lobby'; }
function toLobby() { trip++; quit(); game.idle(); show('home'); }
/** Practice, once that map is there: only a player who asks for one that is still on its way waits. */
async function practice(id = ground) {
  const mine = ++trip, p = placeOf(id); ahead = id;
  if (!p.ready) {
    $('loading-text').textContent = `Loading ${p.map.name}`; show('loading');
    try { await p.load(); } catch (e) { console.error(e); if (mine === trip) { toLobby(); stop(`${p.map.name} did not load (${e.message}). Try again.`); } return; }
    if (mine !== trip) return;
  }
  travel(id); game.practice(); play();
}
function find() { $('notice').textContent = ''; if (place !== 'queue') since = performance.now(); place = 'queue'; net.lobby.send({ t: 'find', maps: have() }); }
/** Into a room by private link: yours or a friend's. */
function visit(code, asGuest = false) { guest = asGuest; alone = false; late = null; $('notice').textContent = ''; net.lobby.send({ t: 'away' }); place = 'room'; net.enter(code, () => ({ name: settings.name, maps: have(), map: asGuest ? null : want })); }
/** The opponent is gone before the match began. */
function again() { net.leave(); foundAt = 0; find(); hud.banner('Opponent left. Back in the queue.', 3); }
/** Nothing doing online: say why, and leave the player wherever they can go on playing. */
function stop(why) { quit(); if (game.mode === 'match' || screen === 'over' || screen === 'friend') { game.idle(); show('home'); } $('notice').textContent = why; $('notice').hidden = false; hud.note('', 0); if (game.mode === 'practice') hud.banner(why, 6); }

const lobby = {
  open() {
    net.lobby.send({ t: 'hello', name: settings.name, where: place === 'lobby' || place === 'queue' ? 'home' : 'away' });
    if (place === 'queue') net.lobby.send({ t: 'find', maps: have() });
    $('find').disabled = $('friend').disabled = $('join').disabled = false;
  },
  close() {
    $('counts').textContent = 'Not connected. Trying again…'; $('waiting').replaceChildren();
    $('find').disabled = $('friend').disabled = $('join').disabled = true;
  },
  you(m) { if (settings.name && m.name !== settings.name && document.activeElement !== $('name')) { settings.name = $('name').value = m.name; save(); } },
  go(m) { if (place !== 'queue') return; place = 'joining'; net.enter(m.room, () => ({ name: settings.name, maps: have() })); },
  closed() { stop('Online play is closed until next month. Practice still works.'); },
  lobby(m) {
    const n = m.queued, games = m.matches;
    $('limit').textContent = m.kills;
    $('counts').textContent = `${m.online} online, ${n} waiting, ${games} ${games === 1 ? 'match' : 'matches'} running`;
    $('waiting').replaceChildren(...m.waiting.map((w) => Object.assign(document.createElement('li'), { textContent: w })));
  },
};
const room = {
  wait({ map = null }) { foundAt = 0; alone = !map; late = map; if (place !== 'joining') place = 'room'; if (map) placeOf(map).load().catch(() => {}); },
  found({ name, ms, map = 'dock' }) {
    foundAt = performance.now() + ms; foundName = name; place = 'found'; sound.play('found', { gain: 0.9 });
    if (screen === 'loading' || (game.over && game.mode === 'practice')) practice(map);
    else if (map !== game.world.map.id) { travel(map); if (game.mode === 'practice') game.practice(); }       // so the map is there before the match is
  },
  lost: again,
  full() { stop('That match is full, or over. Ask for a new link.'); },
  closed() { lobby.closed(); },
  close() {
    if (place === 'joining') again();
    else if (game.over && game.mode === 'match') room.rivalGone();
    else stop('The connection was lost.');
  },
  start(m) { trip++; foundAt = 0; place = 'match'; rival = m.names[1 - m.you]; travel(m.map ?? 'dock'); game.start(m); if (OPEN.length > 1) hud.note(game.world.map.name, 3); play(); },
  live() { hud.banner('Go', 0.8); sound.play('hitHead', { gain: 0.6 }); },
  s(m) { if (game.mode === 'match') game.onSnap(m); },
  shot(m) { game.onShot(m); },
  kill(m) { game.onKill(m); },
  spawn(m) { game.onSpawn(m); },
  over(m) {
    const me = game.side, won = m.winner === me;
    $('over-title').textContent = m.winner < 0 ? 'Draw' : won ? 'You won' : 'You lost';
    $('over-sub').textContent = m.why === 'left' ? `${rival} left the match.` : `${m.score[me]} to ${m.score[1 - me]} against ${rival}`;
    game.score = m.score; scores($('over-stats'), game.table().map((r) => { const s = m.stats[r.side]; return { ...r, h: s.heads, s: s.shots, hit: `${Math.round(s.hits / Math.max(1, s.shots) * 100)}%` }; }));
    $('again').disabled = m.why === 'left'; $('again').textContent = 'Rematch';
    game.finale(m.film, result);
  },
  rivalReady() { $('over-sub').textContent = `${rival} wants a rematch.`; },
  rivalGone() { const left = $('again').disabled && /left/.test($('over-sub').textContent); $('again').disabled = true; if (!left) $('over-sub').textContent = `${rival} went back to the lobby.`; },
};
const net = new Net(lobby, room);
const game = new Game({ world: worldOf(first.id), view, input, hud, sound, net });
view.busy = () => game.mode === 'match' && (game.over ? !!game.killcam && !game.killcam.ended : !game.frozen() && !game.p.dead);
const result = () => { hud.show(false); show('over'); };
/** Somebody has enough kills against the bots. */
game.onRound = (by, film) => {
  const all = game.table(), at = ['first', 'second', 'third', 'fourth', 'fifth', 'last'][all.findIndex((r) => r.me)];
  $('over-title').textContent = by.you ? 'You won' : `${by.name} won`;
  $('over-sub').textContent = `${by.you ? `First to ${game.limit} kills.` : `You came ${at}.`}${place === 'queue' || place === 'joining' ? ' You are still in the queue.' : place === 'room' ? ' Your friend is not here yet.' : ''}`;
  scores($('over-stats'), all); $('again').disabled = false; $('again').textContent = 'Play again';
  game.finale(film, result);
};

// ---- buttons
const click = (id, fn) => $(id).addEventListener('click', () => { sound.start().then(() => sound.play('click', { gain: 0.4 })); fn(); });
click('find', () => { find(); practice(); });
click('join', () => { visit(invite, true); unlink(); $('join').hidden = true; $('find').className = 'main'; practice(); });
click('friend', () => {
  code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  visit(code);
  $('link').value = `${location.origin}${location.pathname}${location.search}#${code}`; $('copy').textContent = 'Copy link';
  show('friend');
});
click('copy', async () => { try { await navigator.clipboard.writeText($('link').value); $('copy').textContent = 'Copied'; } catch { $('link').select(); $('copy').textContent = 'Press Ctrl+C to copy'; } });
click('friend-range', () => practice(want ?? ground));
click('range', () => practice());
for (const id of ['range-map', 'friend-map']) $(id).hidden = OPEN.length < 2;
const next = (list, v) => list[(list.indexOf(v) + 1) % list.length], label = () => { $('range-map').lastChild.textContent = MAPS[ground].name; $('friend-map').lastChild.textContent = MAPS[want]?.name ?? 'Any'; }; label();
click('range-map', () => { ground = next(OPEN.map((m) => m.id), ground); label(); peek(ground); });
click('friend-map', () => { want = next([null, ...OPEN.map((m) => m.id)], want); label(); net.send({ t: 'map', map: want }); chosen = null; if (want) peek(want); });
click('resume', play);
click('again', () => { if (game.mode === 'practice') return practice(game.world.map.id); net.send({ t: 'again' }); $('again').disabled = true; $('again').textContent = `Waiting for ${rival}…`; });
click('settings-back', () => { save(); show(backTo); });
for (const b of document.querySelectorAll('.to-settings')) b.addEventListener('click', () => { backTo = screen; limit(); show('settings'); });
for (const b of document.querySelectorAll('.to-lobby')) b.addEventListener('click', toLobby);
if (invite) { $('join').hidden = false; $('find').className = ''; }
// A link opened in this tab changes only the hash. Leave whatever this is and start as a new tab would, unless it leads to where the player is.
addEventListener('hashchange', () => { const to = linked(); if (to && to === net.at) unlink(); else if (to) { save(); quit(); location.reload(); } });

$('name').value = settings.name;
$('name').addEventListener('change', () => { settings.name = $('name').value.trim(); save(); net.lobby.send({ t: 'hello', name: settings.name }); });
/** A browser cannot show more than the monitor does: say so to whoever asks for more. */
const limit = () => { const p = view.pace, over = p.known && p.want > p.monitor * 1.03; $('limit-rate').textContent = over ? `Your monitor shows ${p.monitor} a second, so that is the most you get.` : ''; };
for (const f of FIELDS) {
  const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('output');
  l.append(f.label);
  if (f.options) {
    const s = document.createElement('select');
    s.append(...f.options.map((v, i) => new Option(f.names?.[i] ?? v[0].toUpperCase() + v.slice(1), v)));
    s.value = settings[f.k]; s.addEventListener('change', () => { settings[f.k] = s.value; if (f.k === 'quality') view.quality(s.value); if (f.k === 'rifle') view.arm(s.value); if (f.k === 'rate') { view.pace.aim(s.value); limit(); } }); l.append(s);
  } else if (f.min === undefined) { i.type = 'checkbox'; i.checked = settings[f.k]; i.addEventListener('change', () => { settings[f.k] = i.checked; }); l.append(i); }
  else {
    Object.assign(i, { type: 'range', min: f.min, max: f.max, step: f.step, value: settings[f.k] });
    const t = () => { o.textContent = f.step < 1 ? settings[f.k].toFixed(2) : settings[f.k]; };
    i.addEventListener('input', () => { settings[f.k] = Number(i.value); t(); }); t(); l.append(o, i);
  }
  $('fields').append(l);
}

// ---- leaving and entering play
input.onLock = (locked) => { if (!locked && input.device !== 'pad') pause(); };
input.onPause = () => { if (screen === null) pause(); else if (screen === 'pause') play(); };

/** Walk the open menu with the stick or d-pad. */
let navWait = 0;
function padMenu(dt) {
  navWait -= dt;
  const up = input.padOn[PAD.UP] || input.stick.ly < -0.6, down = input.padOn[PAD.DOWN] || input.stick.ly > 0.6;
  if (!up && !down) navWait = 0;
  else if (navWait <= 0) {
    navWait = 0.22;
    const list = [...$(`p-${screen}`).querySelectorAll('button:not([hidden]):not(:disabled)')], i = list.indexOf(document.activeElement);
    list[(i + (down ? 1 : -1) + list.length) % list.length]?.focus();
  }
  if (input.padHit[PAD.A] && document.activeElement instanceof HTMLButtonElement) { document.activeElement.click(); input.padHit[PAD.A] = false; }
}

let last = performance.now(), playing = false; const counter = new Counter((t) => { $('rate').textContent = t; });
view.pace.aim(settings.rate);
/** While things load nothing is drawn: the best time to learn how fast the monitor is. */
requestAnimationFrame(function learn(now) { if (playing) return; view.pace.listen(now); requestAnimationFrame(learn); });
function frame(now) {
  requestAnimationFrame(frame);
  if (!view.pace.due(now)) return;
  const dt = Math.min(0.25, Math.max(0, (now - last) / 1000)); last = now;
  input.poll();
  if (screen !== null && input.device === 'pad') padMenu(dt);
  if (screen === 'loading') $('loaded').style.width = `${placeOf(ahead).part * 100}%`;
  if (game.mode === 'practice') {
    if (foundAt) { hud.note(OPEN.length > 1 ? game.world.map.name : '', 0.1); hud.banner(`Opponent found: ${foundName}. ${Math.max(1, Math.ceil((foundAt - now) / 1000))}`, 0.3); }
    else if (place === 'queue' || place === 'joining') { const s = Math.floor((now - since) / 1000); hud.note(`Looking for an opponent, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. Practice until then.`, 0.3); }
    else if (place === 'room') hud.note(late ? (placeOf(late).ready ? `Your friend is still loading ${MAPS[late].name}.` : `Loading ${MAPS[late].name}. The match starts when it is here.`) : !guest ? 'Waiting for your friend to open the link.' : alone ? 'Your friend is not here. Ask them for a new link, or wait.' : 'Joining your friend\u2026', 0.3);
  }
  game.frame(dt);
  input.endFrame(); $('rate').hidden = !settings.count; counter.drawn(now);
  if (view.pace.judge(now, view.on && !document.hidden && screen !== 'loading')) view.frame.cut(view.pace.part);
}
// nothing starts until the map is there: the first thing anyone sees is the finished place
show('loading');
view.load(placeOf(first.id), (k) => { $('loaded').style.width = `${k * 100}%`; }).then(() => { game.world.nav; show('home'); last = performance.now(); playing = true; requestAnimationFrame(frame); view.sharp.then(stock); }, (e) => {
  console.error(e); $('loading-text').textContent = `The map did not load (${e.message}). Reload the page, or open it in Chrome or Edge.`;
});

// read by tools/play.mjs, which plays the game in two real browsers
window.drydock = { game, places, have, net, view, input, settings, get screen() { return screen; }, get place() { return place; } };
