// A place for two: wait for each other, play, and play again. A private link names one; the lobby names one for every
// pair it makes (those names have a dot in them). Nobody else gets in.
import { Match } from './match.js';
import { isOpen, loaded, shared, worldOf } from './maps.js';
import { cleanName, NOBODY } from './names.js';

const FOUND_MS = 3000;                    // between "opponent found" and the match loading
const LATE_MS = 9000;                     // how long the first of a pair waits for the second
export const isRoom = (v) => /^([a-z0-9]{4,12}|[a-z-]{2,8}\.[a-z0-9-]{20,40})$/.test(v);

export class Room {
  /** begin() says whether a match may start (it may take its time), end({ seconds, messages }) that one is over. */
  constructor({ id, begin = () => true, end = () => {}, rnd = Math.random }) {
    Object.assign(this, { id, begin, end, rnd, seats: [], phase: 'wait', at: 0, map: null, match: null, late: null, messages: 0 });
    this.made = id.includes('.');
  }

  /** Returns the seat to pass to the other calls, or null when both are taken. send, keep and was are as in the lobby. */
  join({ send, keep = () => {}, was = null }, now) {
    if (this.seats.length >= 2 || (this.phase === 'over' && !was)) return null;
    const seat = { send, keep, name: NOBODY, here: false, again: false, over: false, maps: null, want: null, ...was };
    this.seats.push(seat);
    if (seat.over) this.phase = 'over';
    else if (this.made && !was) this.late ??= now + LATE_MS;
    return seat;
  }

  remember() { for (const { keep, name, here, again, over, maps, want } of this.seats) keep({ name, here, again, over, maps, want }); }
  other(seat) { return this.seats.find((s) => s !== seat); }

  message(seat, m, now) {
    this.messages++;
    switch (m?.t) {
      case 'hello': if (seat.here) break; seat.name = cleanName(m.name); seat.here = true; seat.maps = loaded(m.maps); seat.want = isOpen(m.map) ? m.map : null; this.remember(); if (this.both()) return this.ready(now); seat.send({ t: 'wait' }); break;
      case 'maps': seat.maps = loaded(m.maps); this.remember(); if (this.phase === 'wait' && this.both()) return this.ready(now); break;
      case 'map': seat.want = isOpen(m.map) ? m.map : null; this.remember(); if (this.phase === 'wait' && this.both()) return this.ready(now); break;
      case 'c': this.match?.receive(seat, m.c); break;
      case 'ping': seat.send({ t: 'pong', c: m.c, w: Math.round(this.behind?.() ?? 0) }); break;
      case 'again':
        if (this.phase !== 'over' || this.seats.length < 2 || seat.again) break;
        seat.again = true; this.remember(); this.other(seat).send({ t: 'rivalReady' });
        if (this.seats.every((s) => s.again)) return this.ready(now);
        break;
    }
  }

  both() { return this.seats.length === 2 && this.seats.every((s) => s.here); }

  /**
   * The map for the next match: what the host of a private one asked for, or any that both have loaded. null: it is still on
   * its way to one of them. A page that knows only the dock never gets anything else.
   */
  pick() {
    const [a, b] = this.seats, can = shared(a, b), want = this.made || !a.maps || !b.maps ? null : a.want ?? b.want;
    return want ? (can.includes(want) ? want : null) : can[Math.floor(this.rnd() * can.length)] ?? null;
  }

  /** Both are here and want to play. */
  async ready(now) {
    const pair = this.seats.slice(), map = this.pick();
    if (!map) { this.phase = 'wait'; for (const s of pair) { s.again = s.over = false; s.send({ t: 'wait', map: pair[0].want ?? pair[1].want ?? 'dock' }); } this.remember(); return; }
    this.phase = 'asking'; this.late = null;
    const yes = await this.begin();
    if (this.phase !== 'asking' || pair.some((s) => !this.seats.includes(s))) { if (yes) this.end({}); return; }
    if (!yes) { this.phase = 'over'; for (const s of pair) { s.over = true; s.send({ t: 'closed' }); } this.remember(); return; }
    for (const s of pair) { s.again = s.over = false; s.send({ t: 'found', name: this.other(s).name, map, ms: FOUND_MS }); }
    this.remember(); this.map = map; this.phase = 'found'; this.at = now + FOUND_MS; this.wake?.();
  }

  leave(seat, now) {
    if (!this.seats.includes(seat)) return;
    const was = this.phase, left = this.other(seat);
    if (was === 'match') this.match.drop(seat);                      // the one who stays wins
    this.seats = this.seats.filter((s) => s !== seat);
    if (!left) { this.phase = 'wait'; this.late = null; return; }     // empty: the next two can have it
    if (was === 'asking' || was === 'found' || (was === 'wait' && left.here && seat.here)) {
      if (was === 'found') this.end({});
      if (this.made) { this.phase = 'over'; left.over = true; this.remember(); left.send({ t: 'lost' }); } else { this.phase = 'wait'; left.send({ t: 'wait' }); }
    } else if (was === 'over') left.send({ t: 'rivalGone' });
  }

  /** Does tick need calling? When not, everything that matters is in the seats and this may sleep. */
  busy() { return this.phase === 'found' || this.phase === 'match' || this.late !== null; }

  tick(now) {
    if (this.late !== null && now >= this.late) { this.late = null; if (this.seats.length) this.phase = 'over'; for (const s of this.seats) { s.over = true; s.send({ t: 'lost' }); } this.remember(); }
    if (this.phase === 'found' && now >= this.at) {
      const from = now, before = this.messages; this.phase = 'match';
      this.match = new Match(worldOf(this.map), this.seats, now, () => {
        this.phase = 'over'; this.match = null; for (const s of this.seats) { s.over = true; s.again = false; } this.remember();
        this.end({ seconds: ((this.clock ?? now) - from) / 1000 + 10, messages: this.messages - before });       // it stays awake a little after
      }, this.rnd);
    }
    this.clock = now;
    this.match?.tick(now);
  }
}
