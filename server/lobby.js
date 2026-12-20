// Who is online and who is waiting. It introduces two people to each other and sends them to a room of their own
// (room.js), where the match happens. It must stay quick with thousands of people here: what everybody sees goes out
// on a timer, slower the more people there are, never once per change.
import { MATCH } from '../shared/config.js';
import { apart, between } from './sites.js';
import { cleanName, NOBODY } from './names.js';
import { loaded, shared } from './maps.js';
import { Budget } from './budget.js';

const NEAR = 2500, WIDER = 1200;          // km somebody accepts at once, and how much more for every second they wait
const LOOK = 250;                         // ms between looks through the queue
const TELL = 1000, EACH = 2;              // ms between status messages: at least TELL, and EACH more per person reading them
const KEEPS_PLACE = 25000;                // if the other one never turned up, you wait on as if you had never left
const STUCK = (MATCH.minutes * 60 + 120) * 1000;

export class Lobby {
  /** saved/save: what must outlive a sleep (matches running, money spent). roomId: a name nobody can guess. */
  constructor({ saved = {}, save = () => {}, limit = Infinity, roomId }) {
    this.people = new Set(); this.queue = new Set(); this.save = save; this.roomId = roomId;
    this.running = new Map(saved.running ?? []);          // room -> when its match started
    this.budget = new Budget(limit, saved.budget);
    this.lookAt = this.tellAt = null; this.told = -Infinity;
  }

  /**
   * `send(msg)` delivers one message (an object, or the same thing as text). `keep(data)` remembers a person through a
   * sleep; `was` is what it remembered. `alive()` is false when nothing has been heard from them for a while.
   */
  join({ send, keep = () => {}, alive = () => true, at = null, was = null }) {
    const who = { send, keep, alive, name: NOBODY, where: 'home', since: 0, paired: -Infinity, place: at, maps: null, ...was };
    this.people.add(who); this.sort(who);
    return who;
  }

  remember(who) { who.keep({ name: who.name, where: who.where, since: who.since, paired: who.paired, place: who.place, maps: who.maps }); }

  sort(who) { if (who.where === 'queue') this.queue.add(who); else this.queue.delete(who); }
  move(who, where, now) { if (who.where === where) return; who.where = where; this.sort(who); this.remember(who); this.changed(now); }

  leave(who, now) { this.queue.delete(who); if (this.people.delete(who)) this.changed(now); }

  message(who, m, now) {
    switch (m?.t) {
      case 'hello':
        who.name = cleanName(m.name); if (m.where === 'away') this.move(who, 'away', now);
        this.remember(who); this.changed(now); who.send({ t: 'you', name: who.name }); who.send(this.status());
        break;
      case 'find':
        who.maps = loaded(m.maps); if (who.where === 'queue') { this.remember(who); break; }
        if (!this.open(now)) { who.send({ t: 'closed' }); break; }
        if (now - who.paired > KEEPS_PLACE) who.since = now;
        this.move(who, 'queue', now); this.lookAt ??= now + LOOK;
        break;
      case 'maps': who.maps = loaded(m.maps); this.remember(who); if (who.where === 'queue') this.lookAt ??= now + LOOK; break;
      case 'home': this.move(who, 'home', now); break;
      case 'away': this.move(who, 'away', now); break;
    }
  }

  // ---- matching
  /** Longest wait first, without those who have gone quiet: their computer may be asleep. */
  waiting() { return [...this.queue].filter((w) => w.alive()).sort((a, b) => a.since - b.since); }

  /** Each takes the nearest person within reach with a map in common, and reach grows until it is the whole world. Says whether waiting will help. */
  pairUp(now) {
    const queue = this.waiting(), taken = new Set(); let later = false;
    for (const a of queue) {
      if (taken.has(a)) continue;
      const reach = NEAR + Math.max(0, now - a.since) / 1000 * WIDER; let best = null, least = Infinity;
      for (const b of queue) { if (b === a || taken.has(b)) continue; const d = apart(a.place, b.place); if (d < least && shared(a, b).length) { least = d; best = b; } }
      if (!best) continue;
      if (least > reach) { later = true; continue; }
      taken.add(a); taken.add(best);
      const room = `${between(a.place, best.place)}.${this.roomId()}`;
      for (const w of [a, best]) { w.paired = now; this.move(w, 'away', now); w.send({ t: 'go', room }); }
    }
    return later;
  }

  // ---- what rooms report
  open(now) { return this.budget.covers(this.running.size + 1, now); }

  /** A room has two people and wants to start. False means there is no money left this month. */
  begin(room, now) {
    for (const [r, at] of this.running) if (now - at > STUCK) this.running.delete(r);
    if (!this.running.has(room) && !this.open(now)) return false;
    this.running.set(room, now); this.store(); this.changed(now);
    return true;
  }

  end(room, { seconds = 0, messages = 0 } = {}, now) { if (this.running.delete(room)) { this.budget.spend(seconds, messages, now); this.store(); this.changed(now); } }

  store() { this.save({ running: [...this.running], budget: this.budget.save() }); }

  // ---- what everybody sees
  status() {
    const queue = this.waiting();
    return { t: 'lobby', online: this.people.size, matches: this.running.size, kills: MATCH.kills, waiting: queue.slice(0, 20).map((w) => w.name), queued: queue.length };
  }

  changed(now) { this.tellAt ??= Math.max(now, this.told + Math.max(TELL, this.people.size * EACH)); }

  /** When tick wants to be called next, or null: then this may sleep. */
  due() { return this.lookAt === null ? this.tellAt : this.tellAt === null ? this.lookAt : Math.min(this.lookAt, this.tellAt); }

  tick(now) {
    if (this.lookAt !== null && now >= this.lookAt) { this.lookAt = null; if (this.pairUp(now)) this.lookAt = now + LOOK; }
    if (this.tellAt !== null && now >= this.tellAt) {
      this.tellAt = null; this.told = now;
      const text = JSON.stringify(this.status());
      for (const w of this.people) if (w.where !== 'away') w.send(text);
    }
  }
}
