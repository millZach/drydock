// How often a frame is drawn and how sharp it is. A browser can only show a picture when the monitor takes one, so a frame
// rate is always an even share of the monitor's: 60 on a 144 Hz monitor is every second picture, 72. When the graphics
// card cannot keep up with what was asked for, the picture gets a little softer, step by step, and sharp again when there is room.
const LEAST = 0.55, LOOK = 500;          // the softest it gets, as a share of each side; ms between two looks at how it goes
const mid = (a, q = 0.5) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];

/** How many frames were really drawn, twice a second. say(text) puts it on the screen. */
export class Counter {
  constructor(say) { this.say = say; this.from = this.last = undefined; this.n = 0; }
  drawn(now) {
    if (this.last === undefined || now - this.last >= 1000) { this.from = now; this.n = 0; }
    else if (++this.n, now - this.from >= 500) { this.say(`${Math.round(this.n * 1000 / (now - this.from))} FPS`); this.from = now; this.n = 0; }
    this.last = now;
  }
}

export class Pace {
  constructor() { Object.assign(this, { want: 0, beat: 1000 / 60, known: false, part: 1, last: null, drawn: null, gaps: [], frames: [], gpu: [], asked: [], hold: 0, trying: 0, wait: 8000, calm: 0, deaf: 0 }); }

  /** '60', '120', '240' or 'monitor'. */
  aim(rate) { const want = Number(rate) || 0; if (want === this.want) return; this.want = want; this.fresh(); }
  fresh() { this.frames.length = this.gpu.length = 0; this.drawn = null; this.calm = 0; this.deaf = 0; this.wait = 8000; }

  /** Every how many pictures of the monitor one of ours comes. Never fewer than asked for, unless the monitor is slower. */
  get every() { return this.want ? Math.max(1, Math.floor(1000 / this.beat / this.want + 0.1)) : 1; }
  /** Milliseconds a frame may take. */
  get room() { return Math.max(this.beat * this.every, this.want ? 1000 / this.want : 0); }
  get monitor() { return Math.round(1000 / this.beat); }

  /** How fast the monitor is, learnt from when the browser calls. Slow frames stretch some of the gaps, never shrink them. */
  listen(now) {
    const gap = this.last === null ? 0 : now - this.last; this.last = now; if (gap < 1.5 || gap > 60) return;
    this.gaps.push(gap); if (this.gaps.length < 40) return;
    const beat = mid(this.gaps, 0.2); this.gaps.length = 0;
    if (!this.known || beat < this.beat * 0.97) { this.beat = beat; this.known = true; }
    // a slower monitor, and not a slow computer, when even the softest picture changes nothing or the card is idle
    else if (beat > this.beat * 1.08 && (this.load === undefined ? this.part <= LEAST : this.load < beat * 0.5)) { if (++this.deaf > 5) { this.beat = beat; this.part = 1; this.fresh(); } }
    else this.deaf = 0;
  }

  /** Is this call one to draw at? */
  due(now) {
    this.listen(now);
    if (this.every > 1 && this.drawn !== null && now - this.drawn < this.beat * (this.every - 0.5)) return false;
    if (this.drawn !== null) this.frames.push(now - this.drawn); this.drawn = now; return true;
  }

  /** After a drawn frame. steady: nothing is loading, and the player is looking. Returns true when the sharpness changed. */
  judge(now, steady) {
    if (this.fixed) { const was = this.part; this.part = 1; return was !== 1; }      // tools that take pictures or measure: all of it, whatever came before
    if (!steady) { this.frames.length = this.gpu.length = 0; this.hold = now + LOOK; return false; }
    if (now < this.hold || this.frames.length < 12) return false;
    const { room, part } = this, late = this.frames.filter((f) => f > room * 1.25).length / this.frames.length, load = this.load = this.gpu.length ? mid(this.gpu) : undefined;
    this.frames.length = this.gpu.length = 0; this.hold = now + LOOK;
    if (late > 0.12) {
      this.calm = now;
      if (this.trying) { this.wait = Math.min(120000, this.wait * 2); this.part = this.trying; this.trying = 0; return true; }           // that was too much after all
      if (load !== undefined && load < room * 0.7) return false;                                                                         // it is not the pixels
      this.part = Math.max(LEAST, part * (load === undefined ? 0.9 : Math.min(0.95, Math.max(0.75, Math.sqrt(room * 0.8 / load)))));
    } else if (part < 1 && late < 0.04) {
      this.trying = 0; const next = Math.min(1, part * 1.06), fits = load !== undefined && load * (next / part) ** 2 < room * 0.7;
      if (!fits && now - this.calm < this.wait) return false;
      this.trying = part; this.calm = now; this.part = next;
    } else if (late < 0.04) this.trying = 0;
    return this.part !== part;
  }

  // ---- how long the graphics card works on a frame, where the browser tells
  start(gl) {
    if (this.ext === undefined) this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!this.ext || this.fixed || this.asked.length > 4) return; this.open = gl.createQuery(); gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.open);
  }
  stop(gl) {
    if (this.open) { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.asked.push(this.open); this.open = null; }
    const q = this.asked[0]; if (!q || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
    if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) this.gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); this.asked.shift();
  }
}
