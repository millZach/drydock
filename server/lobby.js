// Who is online, who is waiting, and who plays whom. First come, first served.
import { Match } from './match.js';
import { MATCH } from '../shared/config.js';

const FOUND_MS = 3000;        // time between "opponent found" and the match loading
const cleanName = (v) => String(v ?? '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16) || 'Player';
const cleanCode = (v) => (/^[a-z0-9]{4,12}$/.test(v) ? v : null);

export class Lobby {
  constructor(world) {
    this.world = world;
    this.people = new Set();
    this.queue = [];
    this.rooms = new Map();    // code -> the person waiting in it
    this.pairs = new Set();    // found, not started yet: { a, b, at }
    this.matches = new Set();
  }

  /** `send(msg)` delivers one message. Returns the person to pass to the other calls. */
  join(send) {
    const who = { name: 'Player', send, at: 'lobby', match: null, pair: null, room: null, rival: null, again: false };
    this.people.add(who);
    return who;
  }

  leave(who) {
    this.stepOut(who);
    this.people.delete(who);
    this.tell();
  }

  /** Take someone out of whatever they are in. */
  stepOut(who) {
    this.queue = this.queue.filter(w => w !== who);
    if (who.room && this.rooms.get(who.room) === who) this.rooms.delete(who.room);
    who.room = null;
    if (who.pair) {
      const { a, b } = who.pair, other = a === who ? b : a;
      this.pairs.delete(who.pair);
      a.pair = b.pair = null;
      other.at = 'lobby';
      other.send({ t: 'lost' });
      this.enqueue(other, true);          // they did nothing wrong: back to the front
    }
    if (who.match) who.match.drop(who);
    if (who.rival) { who.rival.send({ t: 'rivalGone' }); who.rival.rival = null; who.rival = null; }
    who.again = false;
    who.at = 'lobby';
  }

  enqueue(who, front = false) {
    if (this.queue.includes(who)) return;
    who.at = 'queue';
    if (front) this.queue.unshift(who); else this.queue.push(who);
  }

  message(who, m, now) {
    switch (m?.t) {
      case 'hello': who.name = cleanName(m.name); this.tell(); break;
      case 'find': if (who.at === 'lobby') { this.stepOut(who); this.enqueue(who); this.pairUp(now); this.tell(); } break;
      case 'cancel': if (who.at === 'queue' || who.at === 'room') { this.stepOut(who); this.tell(); } break;
      case 'room': this.enterRoom(who, cleanCode(m.code), now); break;
      case 'again': this.again(who, now); break;
      case 'quit': this.stepOut(who); this.tell(); break;
      case 'c': who.match?.receive(who, m.c); break;
      case 'mod': who.match?.setMod(m.k, m.on); break;
      case 'ping': who.send({ t: 'pong', c: m.c }); break;
    }
  }

  pairUp(now) {
    while (this.queue.length >= 2) this.found(this.queue.shift(), this.queue.shift(), now);
  }

  enterRoom(who, code, now) {
    if (!code || who.at !== 'lobby') return;
    this.stepOut(who);
    const host = this.rooms.get(code);
    if (host) { this.rooms.delete(code); host.room = null; this.found(host, who, now); }
    else { this.rooms.set(code, who); who.room = code; who.at = 'room'; }
    this.tell();
  }

  again(who, now) {
    const other = who.rival;
    if (!other) return;
    who.again = true;
    other.send({ t: 'rivalReady' });
    if (other.again) { who.rival = other.rival = null; who.again = other.again = false; this.found(who, other, now); this.tell(); }
  }

  found(a, b, now) {
    const pair = { a, b, at: now + FOUND_MS };
    this.pairs.add(pair);
    for (const w of [a, b]) { w.pair = pair; w.at = 'found'; }
    a.send({ t: 'found', name: b.name, ms: FOUND_MS });
    b.send({ t: 'found', name: a.name, ms: FOUND_MS });
  }

  tick(now) {
    for (const pair of this.pairs) {
      if (now < pair.at) continue;
      this.pairs.delete(pair);
      const { a, b } = pair;
      a.pair = b.pair = null;
      const match = new Match(this.world, [a, b], now, (m) => {
        this.matches.delete(m);
        for (const w of [a, b]) { w.match = null; w.at = 'lobby'; }
        a.rival = b; b.rival = a;
        this.tell();
      });
      this.matches.add(match);
      for (const w of [a, b]) { w.match = match; w.at = 'match'; w.again = false; }
      this.tell();
    }
    for (const m of this.matches) m.tick(now);
  }

  /** Everyone's lobby screen, whenever something on it changes. */
  tell() {
    const msg = {
      t: 'lobby', online: this.people.size, matches: this.matches.size, kills: MATCH.kills,
      waiting: this.queue.slice(0, 20).map(w => w.name), queued: this.queue.length,
    };
    for (const w of this.people) w.send({ ...msg, you: w.at, name: w.name });
  }
}
