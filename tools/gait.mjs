// Looks at how soldiers move: one row of pictures per way of moving, evenly spaced over one second, from a camera that runs alongside.
//   node tools/gait.mjs <name> [case ...] [--view side|front|three|back] [--frames 10] [--film 1 [--seconds 3]] [--url http://127.0.0.1:5180]
// A case is speed/direction[/eye[/ads[/air]]]: 7.4/0 sprints forward, 5/90 goes right, 5/180 backwards, 2.6/0/1.05 crouches, 2.75/0/1.62/1 walks
// scoped, 8/0/0.85 slides, 5/0/1.62/0/1 is in the air.
// --check 1: measures instead of taking pictures: steps a second, how fast a boot on the ground slips, and what goes through the floor.
// --film 1: writes tools/out/<name>.mp4 instead, every case for that long, at 60 pictures a second.
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { writeFileSync } from 'node:fs'; import { chromium } from 'playwright';
const args = process.argv.slice(2), name = args.shift(), opt = {}, cases = []; while (args.length) { const a = args.shift(); if (a.startsWith('--')) opt[a.slice(2)] = args.shift(); else cases.push(a); }
if (!cases.length) cases.push('7.4/0', '5/0', '5/90', '5/180', '2.6/0/1.05', '2.75/0/1.62/1');
const N = Number(opt.frames ?? 10), film = !!opt.film, size = film ? { width: 960, height: 720 } : { width: 300, height: 400 };
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: size }); page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.addInitScript(() => localStorage.setItem('drydock.settings', JSON.stringify({ quality: 'high' })));
  await page.goto(opt.url ?? 'http://127.0.0.1:5180'); await page.waitForFunction(() => window.drydock?.view.ready && drydock.screen === 'home', null, { timeout: 90000 }); await page.evaluate(() => { drydock.view.pace.fixed = true; return drydock.view.sharp; });
  await page.addStyleTag({ content: '#menu, #hud, #scope, #hurt, #proto { display: none !important }' });
  await page.evaluate((view) => {
    const g = drydock.game, v = drydock.view; g.frame = () => {}; v.hidePlayers();
    window.begin = (c) => { const [speed, dir, eye = 1.62, ads = 0, air = 0] = c.split('/').map(Number); window.run = { speed, dir: dir * Math.PI / 180, eye, ads, air, x: speed < 2.5 ? 22 : 29 }; v.avatars[0]?.reset(); if (v.avatars[0]) v.avatars[0].was = null; };
    // always along -x, which is forward when yaw is a quarter turn; dir turns the soldier instead of the path
    window.step = (n) => { const r = window.run; for (let i = 0; i < n; i++) { r.x -= r.speed / 60; if (r.x < 9) { r.x += 18; const a = v.avatars[0]; if (a?.was) a.was.x += 18; } const s = { x: r.x, y: 0, z: 6.4, yaw: Math.PI / 2 + r.dir, pitch: 0, eye: r.eye, ads: r.ads, dead: false, ground: !r.air };
      v.drawPlayer(0, s, 1 / 60); if (r.only) { r.only(v.avatars[0]); continue; } const [cx, cy, cz, yaw, pitch] = { side: [r.x, 1.0, 9.9, 0, -0.02], front: [r.x - 3.6, 1.1, 6.4, -Math.PI / 2, -0.03], back: [r.x + 3.6, 1.1, 6.4, Math.PI / 2, -0.03], three: [r.x - 2.6, 1.3, 8.8, -0.82, -0.09] }[view]; v.aim([cx, cy, cz], yaw, pitch, 0, 0.66); v.render(1 / 60, false); } return r.only ? 0 : new Promise(requestAnimationFrame); };
    window.measure = (c) => { begin(c); step(1); window.run.only = () => {}; step(90); const V3 = v.avatars[0].g.position.constructor, t = { slip: [], step: 0, low: 9, knee: 9, reach: 0, hips: [9, -9], waist: [9, -9] }, was = {}; let frame = 0;
      const from = window.run.x; window.run.only = (a) => { frame++; const at = (n, p = [0, 0, 0]) => a.g.localToWorld(new V3(...p).applyQuaternion(a.b[n].quaternion).add(a.b[n].position));
        for (const n of 'LR') { const ball = at('foot' + n, [0, -0.095, -0.13]), heel = at('foot' + n, [0, -0.085, 0.07]), toe = at('foot' + n, [0, -0.07, -0.205]), low = Math.min(ball.y, heel.y, toe.y); t.low = Math.min(t.low, low); t.knee = Math.min(t.knee, at('knee' + n).y); t.reach = Math.max(t.reach, at('thigh' + n).distanceTo(at('foot' + n)) / (a.size.thigh + a.size.shin));
          const point = ball.y < 0.025 ? ball : null, w = was[n]; if (point && w && Math.abs(point.x - w.x) < 1) t.slip.push(Math.hypot(point.x - w.x, point.z - w.z) * 60); if (point && !w) t.step++; was[n] = point; }
        const h = a.b.hips.position.y, w = a.b.chest.position.distanceTo(a.b.hips.position); t.hips = [Math.min(t.hips[0], h), Math.max(t.hips[1], h)]; t.waist = [Math.min(t.waist[0], w), Math.max(t.waist[1], w)]; };
      step(360); t.slip.sort((a, b) => a - b); const f = (x) => x.toFixed(2); return `${c}: ${f(t.step / 6)} steps a second, boot slips ${f(t.slip[t.slip.length >> 1] ?? 0)} m/s (worst tenth ${f(t.slip[Math.floor(t.slip.length * 0.9)] ?? 0)}), on the ground ${Math.round(t.slip.length / 7.2)}%, lowest sole ${f(t.low)}, lowest knee ${f(t.knee)}, leg ${f(t.reach)}, hips ${t.hips.map(f)}, waist ${t.waist.map(f)} (0.29 at rest)`; };
  }, opt.view ?? 'side');
  if (opt.check) { for (const c of cases) console.log(await page.evaluate((c) => measure(c), c)); process.exitCode = 0; await browser.close(); process.exit(); }
  const ff = film && spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `tools/out/${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }), end = ff && once(ff, 'close'); let k = 0;
  for (const c of cases) {
    await page.evaluate((c) => begin(c), c); await page.evaluate(() => step(60));
    for (let i = 0; i < (film ? Math.round(60 * (opt.seconds ?? 3)) : N); i++) { await page.evaluate((n) => step(n), film ? 1 : Math.round(60 / N)); const f = await page.screenshot(film ? { type: 'jpeg', quality: 93 } : {}); if (film) { if (!ff.stdin.write(f)) await once(ff.stdin, 'drain'); } else writeFileSync(`tools/out/${name}-${String(++k).padStart(3, "0")}.png`, f); }
  }
  if (film) { ff.stdin.end(); await end; } else execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-start_number', '1', '-i', `tools/out/${name}-%03d.png`, '-vf', `tile=${N}x${cases.length}`, '-frames:v', '1', `tools/out/${name}.png`]);
} finally { await browser.close(); }
