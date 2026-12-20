// What sits on top of the picture while you play.
import { GUN, LIFE, PISTOL } from '../shared/config.js';
import { FULL, OFF, ease } from './optics.js';

const $ = (id) => document.getElementById(id);
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const COLUMNS = [['Kills', 'k'], ['Deaths', 'd'], ['Headshots', 'h'], ['Assists', 'a'], ['Shots', 's'], ['Hit', 'hit']];
/** A scoreboard from Game.table(). Columns nobody has a number for are left out. */
export function scores(el, rows) {
  const cols = COLUMNS.filter(([, k]) => rows[0][k] !== undefined), cell = (tag, v) => Object.assign(document.createElement(tag), { textContent: v });
  const line = (tag, cells, me) => { const tr = document.createElement('tr'); if (me) tr.className = 'me'; tr.append(...cells.map((c) => cell(tag, c))); return tr; };
  el.replaceChildren(line('th', ['', ...cols.map(([n]) => n)]), ...rows.map((r) => line('td', [r.name, ...cols.map(([, k]) => r[k])], r.me)));
}

/** What somebody was killed with, in words. */
export const weapon = (gun, head) => (gun ? `pistol${head ? ' headshot' : ''}` : head ? 'headshot' : 'body shots');

export class Hud {
  constructor() {
    this.el = Object.fromEntries(['hud', 'sight', 'scope-info', 'hurt', 'cross', 'marker', 'me', 'pts', 'them', 'clock', 'banner', 'note', 'feed', 'hp', 'breath', 'ammo', 'rounds', 'net', 'my-k', 'my-d', 'my-h', 'my-a', 'board', 'board-title', 'board-rows', 'film', 'film-who'].map(k => [k, $(k)]));
    this.was = {};
    this.mark = 0; this.noteT = 0; this.bannerT = 0;
  }

  text(k, v) { if (this.was[k] !== v) { this.was[k] = v; this.el[k].textContent = v; } }
  show(on) { this.el.hud.hidden = !on; this.el.feed.replaceChildren(); if (!on) { this.el.sight.style.opacity = 0; this.el.hurt.style.opacity = 0; } }

  banner(v, secs = 2) { this.text('banner', v); this.bannerT = secs; }
  note(v, secs = 2) { this.text('note', v); this.noteT = secs; }
  hit(head) { this.mark = 1; this.el.marker.className = head ? 'head' : ''; }
  feed(v) {
    const d = document.createElement('div'); d.textContent = v;
    this.el.feed.append(d);
    while (this.el.feed.children.length > 4) this.el.feed.firstChild.remove();
    setTimeout(() => d.remove(), 5000);
  }

  /** The final kill cam is on: whose kill it is, or null when it is over. */
  film(who) { this.el.hud.classList.toggle('filming', who !== null); this.el.film.hidden = who === null; if (who) this.text('film-who', who); }
  reel(dt, p, range, lens, gun) { this.el.hurt.style.opacity = 0; this.fade(dt); this.sights(p, range, lens, gun); }

  fade(dt) { this.mark = Math.max(0, this.mark - dt * 3.2); this.el.marker.style.opacity = Math.min(1, this.mark * 1.6); this.el.marker.style.scale = this.mark > 0.62 ? 1 + 0.38 * ((this.mark - 0.62) / 0.38) ** 2 : ''; }

  /** lens: where the glass of the rifle in your hands is on the screen (optics.js). The reticle lies in it. gun: the pistol has its own sights. */
  sights(p, range, lens = OFF, gun = 0) {
    const e = this.el, on = gun || p.dead ? 0 : ease(0.36, 0.56, p.ads), big = lens[2] / (FULL * Math.min(1, innerWidth / innerHeight));
    e.sight.style.opacity = on; e.sight.style.transform = on > 0 && lens[2] > 0 && Math.abs(big - 1) > 1e-4 ? `translate(${(lens[0] * 100).toFixed(3)}vh, ${(-lens[1] * 100).toFixed(3)}vh) scale(${big.toFixed(4)})` : '';
    this.text('scope-info', on > 0 ? `${GUN.zoom[p.zoom]}x  ${range ? Math.round(range) + ' m' : ''}` : '');
    e.cross.style.opacity = p.dead || p.ads > 0.2 ? 0 : 0.9;
  }

  frame(dt, s) {
    const e = this.el; this.fade(dt);
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.text('banner', '');
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.text('note', '');
    this.text('me', s.me); this.text('pts', s.pts); this.text('them', s.them);
    this.text('clock', s.left === null ? s.sub : `${s.sub}, ${clock(s.left)} left`);
    for (const k of ['k', 'd', 'h', 'a']) this.text(`my-${k}`, s.mine[k] ?? ''); e['my-a'].parentElement.hidden = s.mine.a === undefined;
    e.hud.classList.toggle('reading', !!s.table); e.board.hidden = !s.table;
    if (s.table) { const now = JSON.stringify(s.table); this.text('board-title', s.sub); if (this.shown !== now) { this.shown = now; scores(e['board-rows'], s.table); } }
    this.text('net', s.net);

    const p = s.p; this.sights(s.eye, s.range, s.lens, s.gun);
    e.hurt.style.opacity = Math.max(s.hurt, p.dead ? 0.6 : (1 - p.hp / LIFE.hp) * 0.7);
    e.hp.style.width = `${p.hp / LIFE.hp * 100}%`; e.hp.className = p.hp <= GUN.bodyDamage ? 'low' : '';
    e.breath.style.width = `${s.breath * 100}%`; e.breath.parentElement.style.opacity = p.ads > 0.5 && !p.gun ? 1 : 0;
    this.text('rounds', p.reload > 0 ? 'Reloading' : p.gun ? `${p.clip} / ${PISTOL.mag}` : `${p.ammo} / ${GUN.mag}`); e.ammo.className = p.gun ? 'pistol' : 'rifle';
  }
}
