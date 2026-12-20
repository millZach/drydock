// Calls step(t) on an even 60 a second while there is something to do, and lets go of the clock when there is not.
// A timer alone drifts (and rounds to 15 ms on Windows), so steps follow the clock and catch up.
import { TICK } from '../shared/config.js';

const MS = 1000 / TICK;
export class Pacer {
  constructor({ clock, step, busy, early = 0 }) { Object.assign(this, { clock, step, busy, early, timer: null, next: 0, worst: 0 }); }
  wake() { if (this.timer === null && this.busy()) { this.next = this.clock(); this.run(); } }
  run() {
    const now = this.clock();
    this.worst = Math.max(now - this.next, this.worst * 0.99);             // ms behind, lately: tools/crowd.mjs asks for it
    if (now - this.next > 250) this.next = now;
    while (this.next <= now && this.busy()) { this.step(this.next); this.next += MS; }
    this.timer = this.busy() ? setTimeout(() => this.run(), Math.max(0, this.next - now - this.early)) : null;
  }
}

/** How many messages somebody may send: `rate` a second on average, `burst` at once. */
export class Tap {
  constructor(rate, burst) { this.rate = rate; this.burst = this.left = burst; this.at = null; this.over = 0; }
  /** 'ok', 'drop' this one, or 'cut' them off. */
  take(now) {
    if (this.at !== null) this.left = Math.min(this.burst, this.left + (now - this.at) / 1000 * this.rate);
    this.at = now;
    if (this.left >= 1) { this.left--; this.over = Math.max(0, this.over - 0.5); return 'ok'; }
    return ++this.over > this.burst * 4 ? 'cut' : 'drop';
  }
}
export const LOBBY_TAP = [2, 12], ROOM_TAP = [130, 260], LONGEST = 16384;
