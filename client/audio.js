// Recorded sounds only (see CREDITS.md). World sounds are placed in space, so you can hear where a
// shot or a footstep came from.
import { settings } from './settings.js';
import { FILES } from './files.js';

const SETS = {
  shot: ['gun_m14_1', 'gun_m14_2', 'gun_m14_3', 'gun_m14_4'], body: ['gun_remington870_1'],
  scopeIn: ['ads_in_1', 'ads_in_2'], scopeOut: ['ads_out_1'],
  boltBack: ['bolt_pull_1', 'bolt_pull_2'], boltHome: ['bolt_release_1', 'bolt_release_2'], shell: ['shell_drop_1'],
  dry: ['dry_fire_1'], magOut: ['reload_rifle_out_1'], magIn: ['reload_rifle_in_1'],
  step: ['footstep_concrete_1', 'footstep_concrete_2', 'footstep_concrete_3', 'footstep_concrete_4'],
  land: ['land_soft_1', 'land_soft_2'], landHard: ['land_hard_1'],
  flesh: ['flesh_hit_1', 'flesh_hit_2'], headshot: ['headshot_1', 'headshot_2'],
  metal: ['impact_metal_1', 'impact_metal_2', 'impact_metal_3'], concrete: ['impact_concrete_1', 'impact_concrete_2', 'impact_concrete_3'], wood: ['impact_wood_1', 'impact_wood_2'],
  hit: ['hitmarker_1'], hitHead: ['hitmarker_head_1'], click: ['ui_click_1'], back: ['ui_back_1'], found: ['found'],
};

export class Sound {
  constructor() { this.buffers = new Map(); this.ctx = null; }

  /** Browsers only allow sound after a click or key, so this runs from the first one. */
  async start() {
    if (this.ctx) { this.ctx.resume(); return; }
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.out = this.ctx.createGain();
    const limit = this.ctx.createDynamicsCompressor();
    limit.threshold.value = -8; limit.ratio.value = 8; limit.attack.value = 0.002;
    this.out.connect(limit).connect(this.ctx.destination);
    await Promise.all([...new Set(Object.values(SETS).flat())].map(async (n) => {
      try {
        const r = await fetch(`${FILES}audio/${n}.ogg`);
        this.buffers.set(n, await this.ctx.decodeAudioData(await r.arrayBuffer()));
      } catch (e) { console.warn('sound missing', n, e); }
    }));
  }

  listen(pos, yaw, pitch) {
    if (!this.ctx) return;
    this.out.gain.value = settings.volume;
    const l = this.ctx.listener, c = Math.cos(pitch);
    if (!l.positionX) { l.setPosition(...pos); l.setOrientation(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c, 0, 1, 0); return; }
    [l.positionX.value, l.positionY.value, l.positionZ.value] = pos;
    l.forwardX.value = -Math.sin(yaw) * c; l.forwardY.value = Math.sin(pitch); l.forwardZ.value = -Math.cos(yaw) * c;
  }

  play(set, { at = null, gain = 1, rate = 1, delay = 0, near = 4 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const names = SETS[set], buf = this.buffers.get(names[Math.floor(Math.random() * names.length)]);
    if (!buf) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate * (0.97 + Math.random() * 0.06); g.gain.value = gain;
    let end = src.connect(g);
    if (at) {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = near; p.rolloffFactor = 1;
      p.positionX.value = at[0]; p.positionY.value = at[1]; p.positionZ.value = at[2];
      end = end.connect(p);
    }
    end.connect(this.out);
    src.start(this.ctx.currentTime + delay);
  }

  /** slow: how fast it is played, for slow motion. */
  rifle(at, own, slow = 1) {
    if (own) { this.play('shot', { gain: 0.9, rate: 0.78 * slow }); this.play('body', { gain: 0.5, rate: 0.6 * slow }); }
    else { this.play('shot', { at, gain: 1.5, rate: 0.78 * slow, near: 14 }); this.play('body', { at, gain: 0.8, rate: 0.55 * slow, near: 14 }); }
  }

  impact(mat, at) {
    const set = mat === 'steel' || mat === 'container' || mat === 'crane' ? 'metal' : mat === 'crate' || mat === 'timber' ? 'wood' : 'concrete';
    this.play(set, { at, gain: 1, near: 6 });
  }
}
