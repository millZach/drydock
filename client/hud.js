// What sits on top of the picture while you play.
import { GUN, LIFE, MODS } from '../shared/config.js';

const $ = (id) => document.getElementById(id);
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export class Hud {
  constructor() {
    this.el = Object.fromEntries(['hud', 'scope', 'scope-info', 'hurt', 'cross', 'marker', 'me', 'pts', 'them', 'clock', 'banner', 'note', 'feed', 'mods', 'hp', 'breath', 'ammo', 'net'].map(k => [k, $(k)]));
    this.was = {};
    this.mark = 0; this.noteT = 0; this.bannerT = 0;
  }

  text(k, v) { if (this.was[k] !== v) { this.was[k] = v; this.el[k].textContent = v; } }
  show(on) { this.el.hud.hidden = !on; if (!on) { this.el.scope.style.opacity = 0; this.el.hurt.style.opacity = 0; } }

  banner(v, secs = 2) { this.text('banner', v); this.bannerT = secs; }
  note(v, secs = 2) { this.text('note', v); this.noteT = secs; }
  hit(head) { this.mark = 1; this.el.marker.className = head ? 'head' : ''; }
  feed(v) {
    const d = document.createElement('div'); d.textContent = v;
    this.el.feed.append(d);
    while (this.el.feed.children.length > 4) this.el.feed.firstChild.remove();
    setTimeout(() => d.remove(), 5000);
  }

  mods(mods) {
    this.el.mods.replaceChildren(...Object.entries(MODS).map(([k, m], i) => {
      const d = document.createElement('div'), b = document.createElement('b');
      b.textContent = i + 1; d.append(b, `${m.label}: ${mods[k] ? 'on' : 'off'}`); d.className = mods[k] ? '' : 'off';
      return d;
    }));
  }

  frame(dt, s) {
    const e = this.el;
    this.mark = Math.max(0, this.mark - dt * 3.2); e.marker.style.opacity = Math.min(1, this.mark * 1.6);
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.text('banner', '');
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.text('note', '');
    this.text('me', s.me); this.text('pts', s.pts); this.text('them', s.them);
    this.text('clock', s.left === null ? s.sub : clock(s.left));
    this.text('net', s.net);

    const p = s.p, on = Math.max(0, Math.min(1, (p.ads - 0.6) / 0.25));
    e.scope.style.opacity = on;
    e.scope.style.transform = on > 0 && on < 1 ? `scale(${1.25 - on * 0.25})` : '';
    this.text('scope-info', on > 0 ? `${GUN.zoom[p.zoom]}x  ${s.range ? Math.round(s.range) + ' m' : ''}` : '');
    e.cross.style.opacity = p.dead || p.ads > 0.2 ? 0 : 0.9;
    e.hurt.style.opacity = Math.max(s.hurt, p.dead ? 0.6 : (1 - p.hp / LIFE.hp) * 0.7);
    e.hp.style.width = `${p.hp / LIFE.hp * 100}%`; e.hp.className = p.hp <= GUN.bodyDamage ? 'low' : '';
    e.breath.style.width = `${s.breath * 100}%`; e.breath.parentElement.style.opacity = p.ads > 0.5 ? 1 : 0;
    this.text('ammo', p.reload > 0 ? 'Reloading' : `${p.ammo} / ${GUN.mag}`);
  }
}
