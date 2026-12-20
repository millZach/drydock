// The game on Cloudflare. Files are served without running any of this; only sockets come here: /play is the lobby,
// /match/<room> a match. The lobby is one object for everybody. Every match is an object of its own, started near its
// two players, and asleep (and free) whenever nobody is playing in it.
import { DurableObject } from 'cloudflare:workers';
import { World } from '../shared/world.js';
import { Lobby } from '../server/lobby.js';
import { Room, isRoom } from '../server/room.js';
import { Pacer, Tap, LOBBY_TAP, LONGEST, ROOM_TAP } from '../server/pacer.js';
import { isSite, place } from '../server/sites.js';

const QUIET = 100000;                     // ms without a ping before somebody is not matched any more
const MOST = 30000;                       // sockets one object may hold, a little under Cloudflare's own limit
let dock = null;                          // the map: the same for every match on this machine, and never changed

const no = (status, text) => new Response(text, { status });
const text = (m) => (typeof m === 'string' ? m : JSON.stringify(m));
const read = (data) => { if (typeof data !== 'string' || data.length > LONGEST) return null; try { return JSON.parse(data); } catch { return null; } };
const bye = (ws, code, reason) => { try { if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason); else ws.close(); } catch { /* already closed */ } };

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url), room = pathname.startsWith('/match/') ? pathname.slice(7) : null;
    if (pathname !== '/play' && !(room && isRoom(room))) return no(404, 'Not found');
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return no(426, 'This address is for the game itself');
    const testing = env.CROWD_KEY && request.headers.get('x-crowd') === env.CROWD_KEY;       // tools/crowd.mjs, all from one address
    if (!testing && !(await env.DOOR.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' })).success) return no(429, 'Too many connections');
    if (room) { const site = room.split('.')[0]; return env.ROOM.getByName(room, isSite(site) ? { locationHint: site } : undefined).fetch(request); }
    const headers = new Headers(request.headers), at = place(request.cf?.latitude, request.cf?.longitude);
    headers.delete('x-place'); if (at) headers.set('x-place', at.join());
    return env.LOBBY.getByName('main', { locationHint: 'enam' }).fetch(new Request(request, { headers }));
  },
};

/** What both objects do with sockets. A subclass gives each socket a person: enter, hear, exit. */
class Sockets extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));       // answered without waking up
    this.who = new Map(); this.taps = new Map();
  }

  open() { const [client, server] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(server); return [new Response(null, { status: 101, webSocket: client }), server]; }

  link(ws, extra = {}) {
    return {
      send: (m) => { try { ws.send(text(m)); } catch { /* closing */ } },
      keep: (was) => { try { ws.serializeAttachment({ ...extra, was }); } catch { /* closing */ } },
    };
  }

  webSocketMessage(ws, data) {
    const who = this.who.get(ws), now = Date.now(); if (!who) return;
    let tap = this.taps.get(ws); if (!tap) this.taps.set(ws, tap = new Tap(...this.rate));
    const may = tap.take(now); if (may === 'cut') { ws.close(1008, 'Too many messages'); return this.gone(ws); }
    const m = may === 'ok' ? read(data) : null; if (m) return this.hear(who, m);
  }
  webSocketClose(ws, code, reason) { bye(ws, code, reason); this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { const who = this.who.get(ws); this.who.delete(ws); this.taps.delete(ws); if (who) this.exit(who); }
}

export class LobbyObject extends Sockets {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = LOBBY_TAP; this.timer = null; this.timerAt = Infinity;
    const { kv } = ctx.storage;
    this.lobby = new Lobby({ saved: kv.get('lobby'), save: (v) => kv.put('lobby', v), limit: Number(env.MATCH_DOLLARS), roomId: () => crypto.randomUUID() });
    for (const ws of ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a) this.enter(ws, a.came, a.was); }
  }

  enter(ws, came, was, at) {
    const alive = () => Date.now() - Math.max(came, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0) < QUIET;
    const who = this.lobby.join({ ...this.link(ws, { came }), alive, at, was }); this.who.set(ws, who);
    return who;
  }

  fetch(request) {
    if (this.who.size >= MOST) return no(503, 'Full');
    const [answer, ws] = this.open(), at = request.headers.get('x-place')?.split(',').map(Number) ?? null;
    this.lobby.remember(this.enter(ws, Date.now(), null, at));
    return answer;
  }

  hear(who, m) { this.lobby.message(who, m, Date.now()); this.wake(); }
  exit(who) { this.lobby.leave(who, Date.now()); this.wake(); }

  begin(room) { const yes = this.lobby.begin(room, Date.now()); this.wake(); return yes; }
  end(room, used) { this.lobby.end(room, used, Date.now()); this.wake(); }

  /** One timer, set for when the lobby next has something to do. */
  wake() {
    const due = this.lobby.due(); if (due === null || this.timerAt <= due) return;
    clearTimeout(this.timer); this.timerAt = due;
    this.timer = setTimeout(() => { this.timerAt = Infinity; this.lobby.tick(Math.max(due, Date.now())); this.wake(); }, Math.max(0, due - Date.now()));
  }
}

export class RoomObject extends Sockets {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = ROOM_TAP; this.from = Date.now(); this.room = null;
    for (const ws of ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a) this.enter(ws, a.id, a.was); }
  }

  clock() { return Date.now() - this.from; }

  build(id) {
    const lobby = this.env.LOBBY.getByName('main'), lost = (e) => { console.error('lobby', id, String(e)); return true; };
    this.room = new Room({
      id, world: (dock ??= new World()),
      begin: () => lobby.begin(id).catch(lost), end: (used) => this.ctx.waitUntil(lobby.end(id, used).catch(lost)),
    });
    this.pacer = new Pacer({ clock: () => this.clock(), step: (t) => this.room.tick(t), busy: () => this.room.busy() });
    this.room.wake = () => this.pacer.wake(); this.room.behind = () => this.pacer.worst;
  }

  enter(ws, id, was) {
    if (!this.room) this.build(id);
    const seat = this.room.join({ ...this.link(ws, { id }), was }, this.clock()); if (seat) this.who.set(ws, seat);
    return seat;
  }

  fetch(request) {
    const [answer, ws] = this.open();
    if (this.enter(ws, new URL(request.url).pathname.slice(7), null)) { this.room.remember(); this.pacer.wake(); }
    else { ws.send('{"t":"full"}'); ws.close(1008, 'Full'); }
    return answer;
  }

  async hear(seat, m) { await this.room.message(seat, m, this.clock()); this.pacer.wake(); }
  exit(seat) { this.room.leave(seat, this.clock()); }
}
