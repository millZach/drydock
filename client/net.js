// The socket, the server's clock, and the enemy as seen a moment ago.
// Add ?lag=80&jitter=20 to the page address to play with a worse connection than you have.
const q = new URLSearchParams(location.search);
const LAG = Number(q.get('lag') || 0) / 2, JITTER = Number(q.get('jitter') || 0) / 2;

export class Net {
  constructor(on) {
    this.on = on;                 // { messageType: handler, open, close }
    this.rtt = 0;
    this.out = Object.assign([], { at: 0 }); this.in = Object.assign([], { at: 0 });
    this.resetClock();
    this.connect();
    setInterval(() => this.send({ t: 'ping', c: performance.now() }), 1000);
  }

  connect() {
    const url = new URL('play', location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = ''; url.hash = '';
    const ws = this.ws = new WebSocket(url);
    ws.onopen = () => this.on.open();
    ws.onclose = () => { this.on.close(); setTimeout(() => this.connect(), 1500); };
    ws.onmessage = (e) => this.late('in', () => this.take(JSON.parse(e.data)));
  }

  /** Delay a delivery by the simulated lag without changing the order. */
  late(slot, fn) {
    if (!LAG && !JITTER) return fn();
    const now = performance.now();
    const line = this[slot];
    line.at = Math.max(line.at, now + LAG + Math.random() * JITTER);
    line.push(fn);
    setTimeout(() => line.shift()(), line.at - now);      // whichever timer fires first takes the oldest
  }

  send(m) {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const data = JSON.stringify(m), ws = this.ws;
    this.late('out', () => { if (ws.readyState === WebSocket.OPEN) ws.send(data); });
  }

  take(m) {
    if (m.t === 'pong') { const r = performance.now() - m.c; this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r; return; }
    if (m.t === 's') this.snap(m);
    this.on[m.t]?.(m);
  }

  resetClock() { this.offset = null; this.jitter = 4; this.delay = 45; this.buf = []; }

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
    return { x: m(0), y: m(1), z: m(2), yaw, pitch: m(4), eye: m(5), ads: m(6), dead: !!A[7], slide: !!A[8], bolt: !!A[9], ground: !!A[10] };
  }
}
