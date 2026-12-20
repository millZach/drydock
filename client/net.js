// Two sockets, the server's clock, and the enemy as seen a moment ago. One socket is the lobby, open all the time. The
// other is a room for two, open from the moment there is an opponent (or a private link) until you leave it.
// Add ?lag=80&jitter=20 to the page address to play with a worse connection than you have.
import { SERVER } from './files.js';

const q = new URLSearchParams(location.search);
const LAG = Number(q.get('lag') || 0) / 2, JITTER = Number(q.get('jitter') || 0) / 2;

const QUIET = 30000;               // ms between signs of life. The server answers this one without waking up

/** One socket. */
class Line {
  constructor(path, { open = () => {}, take, close }) {
    this.out = Object.assign([], { at: 0 }); this.in = Object.assign([], { at: 0 });
    const url = new URL(path, SERVER); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'; url.search = ''; url.hash = '';
    const ws = this.ws = new WebSocket(url); this.shut = false;
    ws.onopen = () => { if (this.shut) ws.close(); else { this.beat = setInterval(() => this.raw('ping'), QUIET); open(); } };
    ws.onclose = () => { clearInterval(this.beat); if (!this.shut) close(); };
    ws.onmessage = (e) => { if (e.data !== 'pong') this.late('in', () => { if (!this.shut) take(JSON.parse(e.data)); }); };
  }

  hangUp() { this.shut = true; clearInterval(this.beat); if (this.ws.readyState === WebSocket.OPEN) this.ws.close(); }

  /** Delay a delivery by the simulated lag without changing the order. */
  late(slot, fn) {
    if (!LAG && !JITTER) return fn();
    const now = performance.now();
    const line = this[slot];
    line.at = Math.max(line.at, now + LAG + Math.random() * JITTER);
    line.push(fn);
    setTimeout(() => line.shift()(), line.at - now);      // whichever timer fires first takes the oldest
  }

  raw(data) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(data); }
  send(m) { const data = JSON.stringify(m); this.late('out', () => this.raw(data)); }
}

export class Net {
  /** lobby and room: { messageType: handler, open, close } for what each of the two says. */
  constructor(lobby, room) {
    Object.assign(this, { on: { lobby, room }, room: null, at: null, rtt: 0, tries: 0 });
    this.resetClock();
    this.connect();
    setInterval(() => { if (this.timing) this.send({ t: 'ping', c: performance.now() }); }, 1000);
  }

  /** Come back by itself, slower each time and never all at once: after an update everybody does this together. */
  connect() {
    this.lobby = new Line('play', {
      open: () => { this.tries = 0; this.on.lobby.open(); }, take: (m) => this.on.lobby[m.t]?.(m),
      close: () => { this.on.lobby.close(); setTimeout(() => this.connect(), Math.min(30000, 1500 * 2 ** this.tries++) * (0.5 + Math.random())); },
    });
  }

  /** who() gives { name, maps, map }: the maps this player has ready and the one they want. */
  enter(id, who) {
    this.leave(); this.at = id; this.rtt = 0;
    const line = this.room = new Line(`match/${id}`, { open: () => line.send({ t: 'hello', ...who() }), take: (m) => this.take(m), close: () => { this.leave(); this.on.room.close(); } });
  }
  leave() { this.room?.hangUp(); this.room = this.at = null; this.timing = false; }

  /** To the opponent's side of things. The lobby has its own: net.lobby.send. */
  send(m) { this.room?.send(m); }

  take(m) {
    if (m.t === 'pong') { const r = performance.now() - m.c; this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r; return; }
    if (m.t === 's') this.snap(m);
    this.on.room[m.t]?.(m);
  }

  resetClock() { this.timing = !!this.room; this.offset = null; this.jitter = 4; this.delay = 45; this.buf = []; }

  snap(m) {
    const s = m.n - performance.now();
    // the fastest deliveries show the true offset; let it sag slowly so clock drift can't stick
    this.offset = this.offset === null ? s : Math.max(s, this.offset - 0.02);
    this.jitter = Math.max(this.offset - s, this.jitter * 0.995);
    const want = Math.min(160, Math.max(30, 25 + this.jitter * 1.1));
    this.delay += (want - this.delay) * (want > this.delay ? 0.12 : 0.01);
    this.buf.push({ t: m.n, e: m.e });
    if (this.buf.length > 90) this.buf.shift();
  }

  /** Server time as of the newest possible message. */
  serverNow() { return performance.now() + (this.offset ?? 0); }
  /** The past moment at which the enemy is drawn. Sent with every shot so the server can go back to it. */
  viewTime() { return this.serverNow() - this.delay; }

  enemyAt(t) {
    const b = this.buf;
    if (!b.length) return null;
    let i = b.length - 1;
    while (i > 0 && b[i].t > t) i--;
    const p = b[i], n = b[i + 1] ?? p, A = p.e, B = n.e;
    const jumped = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) > 3;      // a respawn, not a sprint
    const k = n === p || jumped ? 0 : Math.max(0, Math.min(1, (t - p.t) / (n.t - p.t)));
    const m = (j) => A[j] + (B[j] - A[j]) * k;
    const yaw = A[3] + Math.atan2(Math.sin(B[3] - A[3]), Math.cos(B[3] - A[3])) * k;
    return { x: m(0), y: m(1), z: m(2), yaw, pitch: m(4), eye: m(5), ads: m(6), dead: !!A[7], slide: !!A[8], bolt: !!A[9], ground: !!A[10], gun: A[11] };
  }
}
