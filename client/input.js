// Keyboard, mouse and controller, turned into one state the game reads each frame.
// Pointer lock handling and the stick curve come from doom-town-zombies.
import { settings } from './settings.js';

const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13 };

function radial(x, y, dead) {
  const m = Math.hypot(x, y);
  if (m < dead) return [0, 0];
  const s = Math.min(1, (m - dead) / (1 - dead)) / m;
  return [x * s, y * s];
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.locked = false;
    this.raw = false;                 // the mouse itself, not the Windows pointer
    this.lastMove = { x: 0, y: 0, t: 0 };
    this.device = 'mouse';            // whichever was used last: 'mouse' or 'pad'
    this.dx = this.dy = 0;
    this.left = this.right = false;
    this.click = null;                // mouse travel at the instant of the click, so flicks land true
    this.wheel = 0;
    this.stick = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.padOn = new Array(17).fill(false);
    this.padHit = new Array(17).fill(false);
    this.padSprint = this.padCrouch = this.scopeLatch = false;
    this.onLock = () => {};
    this.onPause = () => {};

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (this.locked && (e.code === 'Space' || e.code === 'Tab' || e.ctrlKey)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.device = 'mouse';
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.device = 'mouse';
      if (e.button === 0) { this.left = true; this.click = { dx: this.dx, dy: this.dy }; }
      if (e.button === 2) { this.right = true; this.scopeLatch = !this.scopeLatch; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.left = false; if (e.button === 2) this.right = false; });
    // as the mouse reports it, where the browser hands that on, and not only once a frame
    addEventListener('onpointerrawupdate' in window ? 'pointerrawupdate' : 'mousemove', (e) => {
      // browsers can report one bogus jump as the pointer is captured
      const now = performance.now(); if (!this.locked || now - this.lockedAt < 60) return;
      if (!this.raw && this.bogus(e.movementX, e.movementY, now)) return;
      this.dx += e.movementX; this.dy += e.movementY;
    });
    addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.lockedAt = performance.now();
      if (!this.locked) this.release();
      this.onLock(this.locked);
    });
  }

  /** Without raw input the browser keeps putting the pointer back in the middle, and can report that as a jump against the
   * way the hand is going. However far a flick goes in one frame it is real, so only a sudden turn back counts. */
  bogus(x, y, now) {
    const was = this.lastMove, back = now - was.t < 50 && x * was.x + y * was.y < 0 && Math.hypot(x, y) > 500;
    if (!back) this.lastMove = { x, y, t: now };
    return back;
  }

  release() {
    this.keys.clear(); this.left = this.right = this.scopeLatch = false; this.click = null;
  }

  /** Raw mouse counts where the browser offers them, so Windows acceleration stays out of the aim. */
  async lock() {
    this.raw = false;
    try { const asked = this.canvas.requestPointerLock({ unadjustedMovement: true }); await asked; this.raw = !!asked; }      // a browser that knows nothing of it returns nothing
    catch { try { await this.canvas.requestPointerLock(); } catch { /* needs a click first */ } }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  poll() {
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(p => p && p.connected && p.mapping === 'standard') : null;
    this.padHit.fill(false);
    if (!gp) { if (this.device === 'pad') this.device = 'mouse'; this.padOn.fill(false); this.stick = { lx: 0, ly: 0, rx: 0, ry: 0 }; return; }
    this.gp = gp;
    gp.buttons.forEach((b, i) => {
      if (i > 16) return;
      const on = i === PAD.LT || i === PAD.RT ? b.value > 0.3 : b.pressed;
      this.padHit[i] = on && !this.padOn[i];
      this.padOn[i] = on;
    });
    const [lx, ly] = radial(gp.axes[0] || 0, gp.axes[1] || 0, 0.16);
    const [rx, ry] = radial(gp.axes[2] || 0, gp.axes[3] || 0, 0.1);
    const curve = (x, y) => { const m = Math.hypot(x, y); const s = m ? Math.pow(m, 1.9) / m : 0; return [x * s, y * s]; };
    const [cx, cy] = curve(rx, ry);
    this.stick = { lx, ly, rx: cx, ry: cy };
    if (this.padOn.some(Boolean) || lx || ly || rx || ry) this.device = 'pad';
    if (this.padHit[PAD.START]) this.onPause();
    if (this.padHit[PAD.L3]) this.padSprint = true;
    if (ly > -0.3) this.padSprint = false;
    if (this.padHit[PAD.B]) this.padCrouch = !this.padCrouch;
    if (this.padHit[PAD.A]) this.padCrouch = false;
  }

  /** What the player wants right now, whichever device they hold. */
  wants() {
    // a tap can start and end inside one frame, so a fresh press counts even if the key is already up
    const p = this.padOn, has = (c) => this.keys.has(c) || this.pressed.has(c);
    const mx = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0) + this.stick.lx;
    const mz = (has('KeyW') ? 1 : 0) - (has('KeyS') ? 1 : 0) - this.stick.ly;
    return {
      mx: Math.max(-1, Math.min(1, mx)), mz: Math.max(-1, Math.min(1, mz)),
      jump: has('Space') || p[PAD.A],
      crouch: has('KeyC') || has('ControlLeft') || this.padCrouch,
      sprint: has('ShiftLeft') || this.padSprint,
      steady: has('ShiftLeft') || p[PAD.L3],
      scope: (settings.toggleScope ? this.scopeLatch : this.right) || p[PAD.LT],
      zoom: this.pressed.has('KeyQ') || this.padHit[PAD.R3] || this.padHit[PAD.RB],
      wheel: this.wheel !== 0,        // zooms in the scope, changes weapons out of it
      rifle: this.pressed.has('Digit1'), pistol: this.pressed.has('Digit2'), swap: this.padHit[PAD.Y],
      reload: has('KeyR') || p[PAD.X],
      board: has('Tab') || p[PAD.VIEW],
      fire: !!this.click || this.padHit[PAD.RT],
    };
  }

  /** Any key, click or button that went down just now. */
  fresh() { return this.pressed.size > 0 || !!this.click || this.padHit.some(Boolean); }

  rumble(strong, ms) {
    if (this.device !== 'pad') return;
    this.gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 })?.catch?.(() => {});
  }

  endFrame() {
    this.pressed.clear(); this.dx = this.dy = 0; this.click = null; this.wheel = 0;
  }
}
export { PAD };
