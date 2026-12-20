// Recorded sounds only (see CREDITS.md). World sounds are placed in space, so you can hear where a
// shot or a footstep came from. What the ground of a map sounds like and what is always to be heard there, its bed, says
// client/maps/<id>.sounds.json.
import { settings } from './settings.js';
import { FILES } from './files.js';
import { makeReport, soften } from './report.js';

const SETS = {
  shot: ['gun_m14_1', 'gun_m14_2', 'gun_m14_3', 'gun_m14_4'], body: ['gun_remington870_1'],
  pistol: ['gun_m1911_1', 'gun_m1911_2', 'gun_m1911_3', 'gun_m1911_4'], clipOut: ['reload_pistol_out_1'], clipIn: ['reload_pistol_in_1'], slide: ['slide_release_1'], drawPistol: ['weapon_raise_1'], drawRifle: ['weapon_switch_1'],
  scopeIn: ['ads_in_1', 'ads_in_2'], scopeOut: ['ads_out_1'],
  boltBack: ['bolt_pull_1', 'bolt_pull_2'], boltHome: ['bolt_release_1', 'bolt_release_2'], shell: ['shell_drop_1'],
  dry: ['dry_fire_1'], magOut: ['reload_rifle_out_1'], magIn: ['reload_rifle_in_1'],
  step: ['footstep_concrete_1', 'footstep_concrete_2', 'footstep_concrete_3', 'footstep_concrete_4'],
  land: ['land_soft_1', 'land_soft_2'], fall: ['land_hard_1'],
  flesh: ['flesh_hit_1', 'flesh_hit_2'], headshot: ['headshot_1', 'headshot_2'],
  metal: ['impact_metal_1', 'impact_metal_2', 'impact_metal_3'], concrete: ['impact_concrete_1', 'impact_concrete_2', 'impact_concrete_3'], wood: ['impact_wood_1', 'impact_wood_2'],
  hit: ['hitmarker_1'], hitHead: ['hitmarker_head_1'], click: ['ui_click_1'], back: ['ui_back_1'], found: ['found'],
};

const METAL = ['steel', 'container', 'crane'], WOOD = ['crate', 'timber'];

/** The recordings a map brings along, each once. */
export const recordings = (sounds) => (sounds ? [...new Set([...Object.values(sounds.ground).flatMap((g) => [g.step, g.land, g.fall, g.hit]), ...sounds.bed.map((b) => b.loop ?? b.some)].flat())].filter(Boolean) : []);

export class Sound {
  constructor() { this.buffers = new Map(); this.ctx = null; this.sounds = null; this.ground = {}; this.bed = []; }

  /** Browsers only allow sound after a click or key, so this runs from the first one. */
  async start() {
    if (this.ctx) { this.ctx.resume(); return; }
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.out = this.ctx.createGain();
    const limit = this.ctx.createDynamicsCompressor();
    limit.threshold.value = -8; limit.ratio.value = 8; limit.attack.value = 0.002;
    const top = soften(this.ctx); this.out.connect(limit).connect(top.in); top.out.connect(this.ctx.destination); this.report = makeReport(this.ctx); this.move();
    this.settle();
    await this.bring([...new Set(Object.values(SETS).flat())], (path) => fetch(`${FILES}${path}`));
  }

  bring(names, file) {
    return Promise.all(names.filter((n) => !this.buffers.has(n)).map(async (n) => {
      try { this.buffers.set(n, await this.ctx.decodeAudioData(await (await file(`audio/${n}.ogg`)).arrayBuffer())); } catch (e) { console.warn('sound missing', n, e); }
    }));
  }

  /** Whatever sounds somewhere in the world goes through `here`. The next map has its own, and the last one, a bell still ringing in it, is silent in a moment. */
  move() {
    const { ctx, here } = this; if (!ctx) return;
    if (here) { here.gain.setTargetAtTime(0, ctx.currentTime, 0.05); setTimeout(() => here.disconnect(), 400); for (const b of this.bed) b.src?.stop(ctx.currentTime + 0.4); }
    this.here = ctx.createGain(); this.here.connect(this.out);
  }

  /** Onto a map. file(path) hands over a recording the map has loaded. */
  enter(sounds, file) {
    if (sounds === this.sounds) return;
    this.move();
    this.sounds = sounds; this.file = file; this.bed = []; this.ground = {};
    for (const g of Object.values(sounds?.ground ?? {})) for (const m of g.mats) this.ground[m] = g;
    return this.settle();
  }

  /** Once there is both a map with sounds and somebody who may hear them: the bed. */
  async settle() {
    const { ctx, sounds } = this; if (!ctx || !sounds) return;
    await this.bring(recordings(sounds), this.file); if (this.sounds !== sounds || this.bed.length) return;
    this.air = ctx.createGain(); this.air.gain.value = 0; this.air.connect(this.here); this.heard = 0;
    this.bed = sounds.bed.filter((b) => !b.loop || this.buffers.has(b.loop)).map((b) => {
      if (!b.loop) return { ...b, next: ctx.currentTime + b.every[0] * Math.random() };
      const src = ctx.createBufferSource(), g = ctx.createGain(), p = b.along ? this.place([0, b.y, 0], b.near) : null;
      src.buffer = this.buffers.get(b.loop); src.loop = true; g.gain.value = b.gain; src.connect(g); (p ? g.connect(p) : g).connect(this.air); src.start();
      return { ...b, src, g, p };
    });
  }

  /** The bed around an ear at pos. It fades by itself when nobody listens any more: in the menu, or with the page out of sight. */
  surround([x, y, z]) {
    const { ctx, bed } = this, now = ctx.currentTime; if (!bed.length) return;
    if (now > this.heard) { const a = this.air.gain; a.cancelScheduledValues(now); a.setTargetAtTime(1, now, 0.6); a.setTargetAtTime(0, now + 0.8, 0.3); this.heard = now + 0.4; }
    for (const b of bed) {
      if (b.p) { const [[x0, z0], [x1, z1]] = b.along, k = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (z - z0) * (z1 - z0)) / ((x1 - x0) ** 2 + (z1 - z0) ** 2))); b.p.positionX.value = x0 + (x1 - x0) * k; b.p.positionZ.value = z0 + (z1 - z0) * k; }
      if (b.high) b.g.gain.value = b.gain * Math.max(0, Math.min(1, (y - b.high[0]) / (b.high[1] - b.high[0]))) * (1 - b.gust * (0.5 + 0.5 * Math.sin(now * 0.31) * Math.sin(now * 0.83)));
      if (now > b.next) {
        const a = Math.random() * 2 * Math.PI, off = b.fly && [Math.cos(a) * b.fly[0], b.fly[1], Math.sin(a) * b.fly[0]];
        this.play(b.some, { at: off ? [x + off[0], y + off[1], z + off[2]] : b.at, to: off && [x - off[0], y + off[1], z - off[2]], gain: b.gain, near: b.near, into: this.air });
        b.next = now + b.every[0] + (b.every[1] - b.every[0]) * Math.random();
      }
    }
  }

  place([x, y, z], near) {
    const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = near; p.rolloffFactor = 1;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; return p;
  }

  listen(pos, yaw, pitch) {
    if (!this.ctx) return;
    this.out.gain.value = settings.volume; this.surround(pos);
    const l = this.ctx.listener, c = Math.cos(pitch);
    if (!l.positionX) { l.setPosition(...pos); l.setOrientation(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c, 0, 1, 0); return; }
    [l.positionX.value, l.positionY.value, l.positionZ.value] = pos;
    l.forwardX.value = -Math.sin(yaw) * c; l.forwardY.value = Math.sin(pitch); l.forwardZ.value = -Math.cos(yaw) * c;
  }

  /** set: one of SETS, or recordings a map brings along. to: where it has got to when it ends. */
  play(set, { at = null, to = null, gain = 1, rate = 1, delay = 0, near = 4, into = at ? this.here : this.out } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const names = SETS[set] ?? set, buf = this.buffers.get(names[Math.floor(Math.random() * names.length)]);
    if (!buf) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate * (0.97 + Math.random() * 0.06); g.gain.value = gain;
    let end = src.connect(g);
    if (at) end = end.connect(this.place(at, near));
    if (to) ['positionX', 'positionY', 'positionZ'].forEach((k, i) => { end[k].setValueAtTime(at[i], this.ctx.currentTime); end[k].linearRampToValueAtTime(to[i], this.ctx.currentTime + buf.duration); });
    end.connect(into);
    src.start(this.ctx.currentTime + delay);
  }

  /** A shot: gun 1 is the pistol. slow: how fast it is played, for slow motion. */
  gun(gun, at, own, slow = 1) {
    if (gun) return this.play('pistol', own ? { gain: 0.85, rate: 1.04 * slow } : { at, gain: 1.3, rate: 1.04 * slow, near: 10 });
    if (own) {
      this.play('shot', { gain: 0.92, rate: 0.86 * slow }); this.play('body', { gain: 0.48, rate: 0.61 * slow, delay: 0.006 });
      if (this.ctx?.state === 'running') { const s = this.ctx.createBufferSource(); s.buffer = this.report; s.playbackRate.value = slow; s.connect(this.out); s.start(); }
    }
    else { this.play('shot', { at, gain: 1.5, rate: 0.78 * slow, near: 14 }); this.play('body', { at, gain: 0.8, rate: 0.55 * slow, near: 14 }); }
  }

  /** A foot on the ground, by what the ground is: 'step', 'land' or 'fall'. */
  foot(what, mat, how) { this.play(this.ground[mat]?.[what] ?? what, how); }

  impact(mat, at) { this.play(this.ground[mat]?.hit ?? (METAL.includes(mat) ? 'metal' : WOOD.includes(mat) ? 'wood' : 'concrete'), { at, gain: 1, near: 6 }); }
}
