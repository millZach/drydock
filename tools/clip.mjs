// Films a few seconds of a practice fight, seen through your eyes, with a bot's brain playing you (tools/ghost.mjs finds good ones).
// The game is stepped one tick at a time and every second one is a picture, so the film is smooth however slow the pictures are.
//   node tools/clip.mjs <name> --seed 3 --from 2280 [--take 12] [--size 640x360] [--scale 2] [--fov 90] [--rifle a] [--crf 27] [--stills 4] [--hud 1] [--map dock] [--url http://127.0.0.1:5180]
// --hud 1: with the score, the kills, the health and the rounds, which are too much for a small picture.
// --stills n: only n pictures spread over the clip, to judge it before filming. Writes tools/out/<name>.mp4 and <name>.jpg (its first frame).
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { dice, haunt, will } from './ghost.mjs';

const args = process.argv.slice(2), name = args[0], opt = {}; for (let i = 1; i < args.length; i += 2) opt[args[i].slice(2)] = args[i + 1];
const [width, height] = (opt.size ?? '640x360').split('x').map(Number), ticks = (opt.take ?? 12) * 60, stills = Number(opt.stills ?? 0), tall = height > width;
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] }), errs = new Set();
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(opt.scale ?? 2) });
  page.on('pageerror', (e) => errs.add(e.stack));
  await page.addInitScript((q) => localStorage.setItem('drydock.settings', JSON.stringify(q)), { quality: 'high', rifle: opt.rifle ?? 'a', fov: Number(opt.fov ?? 90) });
  await page.goto(`${opt.url ?? 'http://127.0.0.1:5180'}/?map=${opt.map ?? 'dock'}`); await page.waitForFunction(() => window.drydock?.view.ready && drydock.screen === 'home', null, { timeout: 90000 }); await page.evaluate(() => drydock.view.sharp);
  // on an upright screen the scope is as wide as the screen, not as tall
  await page.addStyleTag({ content: `#menu${opt.hud ? '' : ', #score, #feed, #mine, #life, #ammo, #net'} { display: none !important } ${tall ? '#scope { background: radial-gradient(circle at center, transparent 0 45.4vw, rgba(8, 9, 10, .9) 46vw, #08090a 46.6vw) } #scope svg { width: 92vw; height: 92vw } #banner { font-size: 24px }' : ''}` });
  await page.evaluate(`window.ghost = { dice: ${dice}, haunt: ${haunt}, will: ${will} }`);
  await page.evaluate(({ seed, from }) => {
    const g = drydock.game, late = [], wait = window.setTimeout; g.frame = () => {}; g.practice();
    const sk = g.bots = new g.bots.constructor(g.world, { rnd: ghost.dice(seed), limit: Infinity }), y = ghost.haunt(sk); g.reset(y.at); y.p = g.p; g.live = true; let n = 0;
    window.setTimeout = (f, ms, ...a) => (ms === 5000 ? late.push({ f, at: n + 300 }) : wait(f, ms, ...a));          // the lines top right leave by the film's clock
    g.targets = sk.bots.map((b) => sk.seen(b, 0));
    window.step = (draw) => {
      const cmd = ghost.will(sk, n++), b = cmd?.b ?? 0, want = { mx: cmd?.mx ?? 0, mz: cmd?.mz ?? 0, jump: b & 1, crouch: b & 2, sprint: b & 4, scope: b & 8, zoom: b & 16, reload: b & 32, steady: true }, y0 = g.yaw, p0 = g.pitch;
      if (cmd) { g.yaw = cmd.yaw; g.pitch = cmd.pitch; if (cmd.f) g.shot = cmd.f; }
      const was = sk.you.p; g.acc = 0; g.breath = 1; g.tick(want);
      if (sk.you.p !== was) { g.p.b = sk.you.p.b; sk.you.p = g.p; ghost.haunt(sk); }
      if (draw) { const V = drydock.view.constructor; g.draw(1 / 60, want, V.vfov(drydock.settings.fov), Math.atan2(Math.sin(g.yaw - y0), Math.cos(g.yaw - y0)), g.pitch - p0); } else g.targets = sk.bots.map((o) => sk.seen(o, 0));
      for (const l of late.filter((l) => l.at <= n)) { l.f(); late.splice(late.indexOf(l), 1); }
    };
    while (n < from - 30) step(false);
    drydock.view.clear(); g.hud.banner('', 0); g.hud.note('', 0); document.getElementById('feed').replaceChildren(); for (let i = 0; i < 30; i++) step(true);
    sk.you.kills = sk.you.deaths = 0;
  }, { seed: Number(opt.seed), from: Number(opt.from) });
  const look = async (type = 'jpeg') => page.screenshot(type === 'jpeg' ? { type, quality: 96 } : { type });
  const on = (n) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) step(true); await new Promise(requestAnimationFrame); }, n);
  if (stills) for (let i = 0; i < stills; i++) { await on(Math.floor(ticks / stills)); writeFileSync(`tools/out/${name}-${i + 1}.png`, await look('png')); }
  else {
    const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(opt.crf ?? 27), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `tools/out/${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }), end = once(film, 'close');
    for (let i = 0; i < ticks / 2; i++) { await on(2); const f = await look(); if (!i) writeFileSync(`tools/out/${name}.jpg`, f); if (!film.stdin.write(f)) await once(film.stdin, 'drain'); }
    film.stdin.end(); await end;
  }
  const y = await page.evaluate(() => { const y = drydock.game.bots.you; return { kills: y.kills, deaths: y.deaths }; }); console.log(`${name}: ${y.kills} kills, ${y.deaths} deaths`);
  if (errs.size) console.log([...errs].join('\n---\n'));
} finally { await browser.close(); }
