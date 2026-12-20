// What online play costs on Cloudflare, so it can stop itself before the month's limit. List prices, ignoring what the
// plan includes for free, so it always guesses high. Practice runs in the browser and costs nothing.
// https://developers.cloudflare.com/durable-objects/platform/pricing/
const SECOND = 0.128 * 12.5 / 1e6, MESSAGE = 0.15 / 1e6 / 20;       // dollars: one match object awake, one message in
const TYPICAL = 360 * (SECOND + 120 * MESSAGE);                       // set aside for a match that is still running
const month = (now) => new Date(now).toISOString().slice(0, 7);

export class Budget {
  constructor(limit, saved) { this.limit = limit; this.month = saved?.month ?? ''; this.spent = saved?.spent ?? 0; }
  turn(now) { const m = month(now); if (m !== this.month) { this.month = m; this.spent = 0; } }
  spend(seconds, messages, now) { this.turn(now); this.spent += seconds * SECOND + messages * MESSAGE; }
  covers(matches, now) { this.turn(now); return this.spent + matches * TYPICAL <= this.limit; }
  save() { return { month: this.month, spent: this.spent }; }
}
