// Menus, lobby and the frame loop.
import { MAPS } from '../shared/maps/index.js';
import { World } from '../shared/world.js';
import { View } from './view.js';
import { Input, PAD } from './input.js';
import { Hud, scores } from './hud.js';
import { Sound } from './audio.js';
import { Net } from './net.js';
import { Game } from './game.js';
import { FIELDS, save, settings } from './settings.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const view = new View(canvas, settings.quality, settings.rifle), input = new Input(canvas), hud = new Hud(), sound = new Sound();

let screen = 'home', backTo = 'home';
let place = 'lobby';                 // lobby | queue | joining (on the way to an opponent) | room (waiting for a friend) | found | match
let since = 0, foundAt = 0, foundName = '', rival = '';
const invite = /^#([a-z0-9]{4,12})$/.exec(location.hash)?.[1] ?? null;
let code = null;
let guest = false, alone = false;      // in a room by somebody else's link; and nobody else is in it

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
  $('pause-title').textContent = game.mode === 'match' ? 'Match running' : 'Practice range';
  $('pause-sub').textContent = game.mode === 'match' ? 'The match does not stop while this is open.' : place === 'queue' || place === 'joining' ? 'You are still in the queue.' : '';
  show('pause');
}
/** Out of the queue, the room or the match, whichever it was. */
function quit() { net.leave(); foundAt = 0; if (place !== 'lobby') net.lobby.send({ t: 'home' }); place = 'lobby'; }
function toLobby() { quit(); game.idle(); show('home'); }
function practice() { game.practice(); play(); }
function find() { $('notice').textContent = ''; if (place !== 'queue') since = performance.now(); place = 'queue'; net.lobby.send({ t: 'find' }); }
/** Into a room by private link: yours or a friend's. */
function visit(code, asGuest = false) { guest = asGuest; alone = false; $('notice').textContent = ''; net.lobby.send({ t: 'away' }); place = 'room'; net.enter(code, settings.name); }
/** The opponent is gone before the match began. */
function again() { net.leave(); foundAt = 0; find(); hud.banner('Opponent left. Back in the queue.', 3); }
/** Nothing doing online: say why, and leave the player wherever they can go on playing. */
function stop(why) { quit(); if (game.mode === 'match' || screen === 'over' || screen === 'friend') { game.idle(); show('home'); } $('notice').textContent = why; $('notice').hidden = false; hud.note('', 0); if (game.mode === 'practice') hud.banner(why, 6); }

const lobby = {
  open() {
    net.lobby.send({ t: 'hello', name: settings.name, where: place === 'lobby' || place === 'queue' ? 'home' : 'away' });
    if (place === 'queue') net.lobby.send({ t: 'find' });
    $('find').disabled = $('friend').disabled = $('join').disabled = false;
  },
  close() {
    $('counts').textContent = 'Not connected. Trying again…'; $('waiting').replaceChildren();
    $('find').disabled = $('friend').disabled = $('join').disabled = true;
  },
  you(m) { if (settings.name && m.name !== settings.name && document.activeElement !== $('name')) { settings.name = $('name').value = m.name; save(); } },
  go(m) { if (place !== 'queue') return; place = 'joining'; net.enter(m.room, settings.name); },
  closed() { stop('Online play is closed until next month. Practice still works.'); },
  lobby(m) {
    const n = m.queued, games = m.matches;
    $('limit').textContent = m.kills;
    $('counts').textContent = `${m.online} online, ${n} waiting, ${games} ${games === 1 ? 'match' : 'matches'} running`;
    $('waiting').replaceChildren(...m.waiting.map((w) => Object.assign(document.createElement('li'), { textContent: w })));
  },
};
const room = {
  wait() { foundAt = 0; alone = true; if (place !== 'joining') place = 'room'; },
  found(m) { foundAt = performance.now() + m.ms; foundName = m.name; place = 'found'; sound.play('found', { gain: 0.9 }); if (screen === 'over') { game.practice(); play(); } },
  lost: again,
  full() { stop('That match is full, or over. Ask for a new link.'); },
  closed() { lobby.closed(); },
  close() {
    if (place === 'joining') again();
    else if (screen === 'over' && game.mode === 'match') room.rivalGone();
    else stop('The connection was lost.');
  },
  start(m) { foundAt = 0; place = 'match'; rival = m.names[1 - m.you]; game.start(m); play(); },
  live() { hud.banner('Go', 0.8); sound.play('hitHead', { gain: 0.6 }); },
  s(m) { if (game.mode === 'match') game.onSnap(m); },
  shot(m) { game.onShot(m); },
  kill(m) { game.onKill(m); },
  spawn(m) { game.onSpawn(m); },
  over(m) {
    game.over = true;
    const me = game.side, won = m.winner === me;
    $('over-title').textContent = m.winner < 0 ? 'Draw' : won ? 'You won' : 'You lost';
    $('over-sub').textContent = m.why === 'left' ? `${rival} left the match.` : `${m.score[me]} to ${m.score[1 - me]} against ${rival}`;
    game.score = m.score; scores($('over-stats'), game.table().map((r) => { const s = m.stats[r.side]; return { ...r, h: s.heads, s: s.shots, hit: `${Math.round(s.hits / Math.max(1, s.shots) * 100)}%` }; }));
    $('again').disabled = m.why === 'left'; $('again').textContent = 'Rematch';
    hud.show(false);
    show('over');
  },
  rivalReady() { $('over-sub').textContent = `${rival} wants a rematch.`; },
  rivalGone() { const left = $('again').disabled && /left/.test($('over-sub').textContent); $('again').disabled = true; if (!left) $('over-sub').textContent = `${rival} went back to the lobby.`; },
};
const net = new Net(lobby, room);
const world = new World(MAPS[new URLSearchParams(location.search).get('map')]);      // ?map=<id>: that map, finished or not
const game = new Game({ world, view, input, hud, sound, net });
view.busy = () => game.mode === 'match' && !game.over;
/** Somebody has enough kills against the bots. */
game.onRound = (by) => {
  const all = game.table(), at = ['first', 'second', 'third', 'fourth', 'fifth', 'last'][all.findIndex((r) => r.me)];
  $('over-title').textContent = by.you ? 'You won' : `${by.name} won`;
  $('over-sub').textContent = `${by.you ? `First to ${game.limit} kills.` : `You came ${at}.`}${place === 'queue' || place === 'joining' ? ' You are still in the queue.' : place === 'room' ? ' Your friend is not here yet.' : ''}`;
  scores($('over-stats'), all); $('again').disabled = false; $('again').textContent = 'Play again';
  hud.show(false); show('over');
};

// ---- buttons
const click = (id, fn) => $(id).addEventListener('click', () => { sound.start().then(() => sound.play('click', { gain: 0.4 })); fn(); });
click('find', () => { find(); practice(); });
click('join', () => { visit(invite, true); history.replaceState(null, '', location.pathname + location.search); $('join').hidden = true; $('find').className = 'main'; practice(); });
click('friend', () => {
  code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  visit(code);
  $('link').value = `${location.origin}${location.pathname}${location.search}#${code}`; $('copy').textContent = 'Copy link';
  show('friend');
});
click('copy', async () => { try { await navigator.clipboard.writeText($('link').value); $('copy').textContent = 'Copied'; } catch { $('link').select(); $('copy').textContent = 'Press Ctrl+C to copy'; } });
click('friend-range', practice);
click('range', practice);
click('resume', play);
click('again', () => { if (game.mode === 'practice') return practice(); net.send({ t: 'again' }); $('again').disabled = true; $('again').textContent = `Waiting for ${rival}…`; });
click('settings-back', () => { save(); show(backTo); });
for (const b of document.querySelectorAll('.to-settings')) b.addEventListener('click', () => { backTo = screen; show('settings'); });
for (const b of document.querySelectorAll('.to-lobby')) b.addEventListener('click', toLobby);
if (invite) { $('join').hidden = false; $('find').className = ''; }

$('name').value = settings.name;
$('name').addEventListener('change', () => { settings.name = $('name').value.trim(); save(); net.lobby.send({ t: 'hello', name: settings.name }); });
for (const f of FIELDS) {
  const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('output');
  l.append(f.label);
  if (f.options) {
    const s = document.createElement('select');
    s.append(...f.options.map((v) => new Option(v[0].toUpperCase() + v.slice(1), v)));
    s.value = settings[f.k]; s.addEventListener('change', () => { settings[f.k] = s.value; if (f.k === 'quality') view.quality(s.value); if (f.k === 'rifle') view.arm(s.value); }); l.append(s);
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

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, Math.max(0, (now - last) / 1000)); last = now;
  input.poll();
  if (screen !== null && input.device === 'pad') padMenu(dt);
  if (game.mode === 'practice') {
    if (foundAt) { hud.note('', 0.1); hud.banner(`Opponent found: ${foundName}. ${Math.max(1, Math.ceil((foundAt - now) / 1000))}`, 0.3); }
    else if (place === 'queue' || place === 'joining') { const s = Math.floor((now - since) / 1000); hud.note(`Looking for an opponent, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}. Practice until then.`, 0.3); }
    else if (place === 'room') hud.note(!guest ? 'Waiting for your friend to open the link.' : alone ? 'Your friend is not here. Ask them for a new link, or wait.' : 'Joining your friend\u2026', 0.3);
  }
  game.frame(dt);
  input.endFrame();
}
// nothing starts until the map is there: the first thing anyone sees is the finished place
show('loading');
view.world = game.world;
view.load(world.map, (k) => { $('loaded').style.width = `${k * 100}%`; }).then(() => { world.nav; show('home'); last = performance.now(); requestAnimationFrame(frame); }, (e) => {
  console.error(e); $('loading-text').textContent = `The map did not load (${e.message}). Reload the page, or open it in Chrome or Edge.`;
});

// read by tools/play.mjs, which plays the game in two real browsers
window.drydock = { game, net, view, input, settings, get screen() { return screen; }, get place() { return place; } };
