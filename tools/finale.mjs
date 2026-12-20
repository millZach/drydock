// The final kill cam in practice, as a film and as pictures. The fight is real; only the game's clock is driven by hand, so it is smooth.
//   node tools/finale.mjs <name> [--seed 5] [--by you|bot] [--part head] [--size 1280x720] [--film 1] [--url http://127.0.0.1:5180]
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const args = process.argv.slice(2), name = args[0], opt = { by: 'you', size: '1280x720' }; for (let i = 1; i < args.length; i += 2) opt[args[i].slice(2)] = args[i + 1];
const [width, height] = opt.size.split('x').map(Number), errs = new Set(), browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width, height } }); page.on('pageerror', (e) => errs.add(e.stack)); page.on('console', (m) => { if (m.type() === 'error') errs.add(m.text()); });
  await page.goto(opt.url ?? 'http://127.0.0.1:5180'); await page.waitForFunction(() => window.drydock?.view.ready && drydock.screen === 'home', null, { timeout: 90000 }); await page.evaluate(() => { drydock.view.pace.fixed = true; return drydock.view.sharp; });
  await page.click('#range'); await page.waitForFunction(() => drydock.game.mode === 'practice' && drydock.game.live);
  // you run across the quay and shoot whoever crosses ahead of you, or stand and are shot; the next kill is the last
  await page.evaluate(({ by, part }) => {
    const g = drydock.game, G = g.bots, real = g.frame.bind(g); window.ms = 0; g.frame = () => {}; window.step = (want) => { const w = g.input.wants; if (want) g.input.wants = () => ({ mx: 0, mz: 0, ...want }); real(1 / 60); g.input.wants = w; };
    G.still = true; for (const b of G.bots) { b.p.y = -40; b.was = { ...b.p }; }
    const t = G.bots[0], put = (p, at) => Object.assign(p, { vx: 0, vy: 0, vz: 0, hp: 100, dead: 0, ammo: 5, bolt: 0, reload: 0, eye: 1.62, ground: 1, ...at });
    const [me, foe] = by === 'you' ? [g.p, t.p] : [t.p, g.p]; put(me, { x: 24, y: 0, z: 8 }); put(foe, { x: 4, y: 0, z: 4.5 }); t.was = { ...t.p }; g.prev = { ...g.p }; G.limit = (by === 'you' ? G.you : t).kills + 1;
    const run = (p, i) => { t.was = { ...t.p }; p.vz = Math.sin(i / 22) * 4; p.z += p.vz / 60; }, aimAt = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, y = b.y + (part === 'body' ? 1.1 : b.eye + 0.05); return [Math.atan2(-dx, -dz), Math.atan2(y - a.y - a.eye, Math.hypot(dx, dz))]; };
    if (by === 'you') for (let i = 0; i < 260 && !G.winner; i++) {
      run(t.p, i); const [yaw, pitch] = aimAt(g.p, { ...t.p, ...g.targets[0] }), late = Math.exp(-Math.max(0, i - 60) / 18), scope = i > 80; g.yaw = yaw + 0.5 * late * (i < 60 ? 1.4 : 1); g.pitch = pitch - 0.05 * late;
      if (part === 'body' && t.p.hp === 100) t.p.hp = 60; if (i > 170) { const [y, q] = aimAt({ x: g.cam.pos[0], y: g.cam.pos[1] - g.p.eye, z: g.cam.pos[2], eye: g.p.eye }, g.targets[0]); g.yaw = y - g.cam.offY; g.pitch = q - g.cam.offP; }
      step({ mx: i < 60 ? 1 : 0, mz: i < 60 ? 1 : 0.3, sprint: i < 60, scope, steady: true, fire: i > 175 }); g.trigger &&= { ...g.trigger, yaw: g.yaw, pitch: g.pitch };
    } else for (let i = (g.yaw = aimAt(g.p, t.p)[0], 0); i < 260 && !G.winner; i++) {
      const [yaw, pitch] = aimAt(t.p, g.p); t.yaw = yaw + 0.4 * Math.exp(-i / 25); t.pitch = pitch; t.p.ads = Math.min(1, Math.max(0, (i - 60) / 17)); t.was = { ...t.p }; step({ mx: Math.sin(i / 25) });
      if (i === 200) { const d = [g.p.x - t.p.x, g.p.y + g.p.eye + 0.05 - t.p.y - t.p.eye, g.p.z - t.p.z], l = Math.hypot(...d); t.yaw = yaw; t.p.bolt = 1; G.out = []; G.shoot(t, { o: [t.p.x, t.p.y + t.p.eye, t.p.z], d: d.map((v) => v / l) }); g.mine = G.out; }
    }
    window.won = !!G.winner;
  }, opt);
  if (!await page.evaluate(() => won)) throw new Error('nobody was killed');
  const frames = []; let n = 0, stage = '', shots = 0; const film = opt.film ? spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `tools/out/${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }) : null, ended = film && once(film, 'exit');
  for (; n < 1200; n++) {
    const s = await page.evaluate(() => { step({}); const k = drydock.game.killcam; return { screen: drydock.screen, f: k?.f ?? null, shot: k?.film.shot, title: document.getElementById('film-who').textContent, shown: !document.getElementById('film').hidden, hurt: Number(document.getElementById('hurt').style.opacity) }; });
    frames.push(s); const now = s.screen === 'over' ? 'over' : s.f === null ? 'falling' : s.f < s.shot - 120 ? 'lead' : s.f < s.shot - 2 ? 'aim' : s.f < s.shot + 10 ? 'hit' : s.f < s.shot + 32 ? 'fall' : 'down';
    if (film) { const j = await page.screenshot({ type: 'jpeg', quality: 94 }); if (!film.stdin.write(j)) await once(film.stdin, 'drain'); }
    if (now !== stage || (now === 'aim' && Math.abs(s.f - s.shot + 12) < 0.6) || (now === 'falling' && n === 45)) { stage = now; writeFileSync(`tools/out/${name}-${++shots}-${now}.png`, await page.screenshot()); }
    if (now === 'over' && frames.filter((f) => f.screen === 'over').length > (film ? 60 : 3)) break;
  }
  if (film) { film.stdin.end(); await ended; }
  const first = (f) => frames.findIndex(f), cam = first((s) => s.f !== null), over = first((s) => s.screen === 'over');
  console.log(`${name}: ${(cam / 60).toFixed(2)} s from the kill to the kill cam, ${((over - cam) / 60).toFixed(2)} s of it, then the result. It said "${frames[cam]?.title}"`);
  if (errs.size) { console.log([...errs].join('\n---\n')); process.exitCode = 1; } if (cam < 0 || over < 0) { console.log('FAIL: no kill cam, or no result'); process.exitCode = 1; }
  if (frames.slice(cam + 1, over).some((s) => !s.shown || s.hurt > 0)) { console.log('FAIL: the kill cam is not shown, or your own wounds are on it'); process.exitCode = 1; }
} finally { await browser.close(); }
