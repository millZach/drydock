// Pictures from inside the running game.   node tools/see.mjs name x,y,z,yaw,pitch[,ads] [...] [--url http://127.0.0.1:5190] [--size 1600x900] [--quality high] [--rifle b] [--map dock] [--part 0.7, how much of each side is drawn]
// An act may end in +pistol: +pistol, fire+pistol, reload:0.5+pistol, draw:0.2+pistol, shot:0.03+pistol (the slide, that long after a shot), show:ads+pistol, orbit:port/0.2/0.1/0.1+pistol
import { chromium } from 'playwright';
const args = process.argv.slice(2), opt = {}, rest = [];
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else rest.push(args[i]);
const [name, ...views] = rest, [w, h] = (opt.size ?? '1600x900').split('x').map(Number);
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } }), errs = new Set();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.add(m.text().slice(0, 900)); }); page.on('pageerror', (e) => errs.add(e.stack));
  await page.addInitScript((q) => localStorage.setItem('drydock.settings', JSON.stringify(q)), { quality: opt.quality ?? 'high', rifle: opt.rifle ?? 'a' });
  const t = Date.now(); await page.goto(`${opt.url ?? 'http://127.0.0.1:5190'}/${opt.map ? `?map=${opt.map}` : ''}`);
  await page.waitForFunction(() => window.drydock?.view.ready && drydock.view.sharp, null, { timeout: 90000 }).catch(() => errs.add('never became ready')); console.log(`loaded in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  await page.screenshot({ path: `tools/out/${name}-home.png` });
  await page.evaluate((part) => { drydock.view.pace.fixed = true; if (part) drydock.view.frame.cut(part); }, Number(opt.part ?? 0));
  await page.evaluate(() => { drydock.game.practice(); drydock.game.live = true; drydock.game.bots.still = true; drydock.game.bots.bots.forEach((b) => { b.p.y = b.was.y = -40; }); document.getElementById('menu').hidden = true; });
  for (const [i, v] of views.entries()) {
    const [x, y, z, yaw, pitch, ads = 0, act = ''] = v.split(',').map((n) => (Number.isNaN(Number(n)) ? n : Number(n)));
    await page.evaluate(async ([x, y, z, yaw, pitch, ads, full]) => {
      const gun = /\+pistol$/.test(full) ? 1 : 0, act = String(full).replace('+pistol', '');
      const g = drydock.game; g.tick0 ??= g.tick; g.tick = () => ({}); g.still = true;
      Object.assign(g.p, { x, y, z, ads, vx: 0, vy: 0, vz: 0, ground: true, bolt: 0, gun, draw: 0, gap: 0, clip: act.startsWith('empty') ? 0 : 10 }); g.prev = { ...g.p }; g.yaw = yaw; g.pitch = pitch;
      const wait = (n) => new Promise((ok) => { const f = () => (n-- ? requestAnimationFrame(f) : ok()); f(); });
      const [what, at] = act.split(':'), side = g.view.rifle.side; delete side.since; side.since = what === 'shot' ? 0 : 9; if (what === 'shot') Object.defineProperty(side, 'since', { get: () => +at, set() {}, configurable: true }); if (what === 'draw') g.p.draw = (gun ? 0.35 : 0.5) - at; g.p.bolt = what === 'bolt' ? 1.0 - at : 0; g.p.reload = what === 'reload' ? (gun ? 1.5 : 2.4) - at : 0; g.prev = { ...g.p };
      if (what === 'show') {      // one soldier in front of the camera: show:<pose>[/<turned by>/<metres away>/<camera height>], the last three without our own rifle
        const [pose, turned = 0.9, away = 2.9, high] = at.split('/').map((s, i) => (i ? +s : s)); g.view.rifle.hold.visible = high === undefined; if (high !== undefined) { g.p.y = g.prev.y = y + high - 1.62; document.getElementById('hud')?.setAttribute('hidden', ''); }
        const f = { stand: {}, ads: { ads: 1 }, crouch: { eye: 1.05, ads: 1 }, run: { v: 7.2 }, walk: { v: 4 }, air: { v: 5, up: 1, ground: false }, slide: { v: 8, eye: 0.85 }, dead: { dead: true }, up: { ads: 1, pitch: 0.5 } }[pose];
        const a = (window.pose ??= { i: 0 }); a.i++; const c = [x - Math.sin(yaw) * away, z - Math.cos(yaw) * away], face = yaw + Math.PI + turned; let n = 0;
        g.bots.bots.length = 1; g.bots.seen = () => g.one; g.targets = [g.one = { x: c[0], y, z: c[1], yaw: face, pitch: f.pitch ?? 0, eye: f.eye ?? 1.62, ads: f.ads ?? 0, dead: !!f.dead, ground: f.ground ?? true, gun }];
        const t = g.targets[0], d = (f.v ?? 0) / 60; t.x += Math.sin(face) * d * 40; t.z += Math.cos(face) * d * 40; const draw = (i, s, dt) => Object.getPrototypeOf(g.view).drawPlayer.call(g.view, i, s, dt);
        g.view.drawPlayer = (i, s) => draw(i, s, 1 / 60);
        for (let k = 0; k < 40; k++) { t.x -= Math.sin(face) * d; t.z -= Math.cos(face) * d; if (f.up) t.y = y + 0.5 + k * 0.01; await wait(1); }
        g.view.drawPlayer = (i, s) => draw(i, s, 0);
      }
      if (what === 'orbit') {     // the rifle in hand from outside: orbit:<place>/<x>/<y>/<z from it>[/bolt=0.4 | /reload=0.6 | /gap=0.1]
        const [place, ox, oy, oz, state = ''] = at.split('/'), r = g.view.rifle, it = gun ? r.side : r, [k, n] = state.split('='); if (k === 'bolt') g.p.bolt = 1 - n; if (k === 'reload') g.p.reload = (gun ? 1.5 : 2.4) - n;
        const to = it.at[place].clone(), from = to.clone(); from.x += +ox; from.y += +oy; from.z += +oz; const follow = Object.getPrototypeOf(r).follow;
        r.follow = (cam) => { follow.call(r, cam); r.scene.updateMatrixWorld(true); r.camera.position.copy(it.root.localToWorld(from.clone())); r.camera.up.set(0, 1, 0); r.camera.lookAt(it.root.localToWorld(to.clone())); r.camera.updateMatrixWorld(); };
      } else delete g.view.rifle.follow;
      g.p.sprint = act === 'sprint'; if (act === 'sprint') { g.p.vx = -7; await wait(50); }
      await wait(12);
      if (act === 'fire') { const a = [Math.sin(-yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]; g.fired({ o: g.cam.pos, d: a }, false); await wait(7); }
      if (act === 'flash') { const a = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]; g.fired({ o: g.cam.pos, d: a }, false); g.view.render = ((f) => { let n = 0; return (dt, s) => { if (n++ < 1) f(0.012, s); }; })(g.view.render.bind(g.view)); await wait(3); }
      if (act === 'hole') { const a = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]; g.fired({ o: g.cam.pos, d: a }, false); await new Promise((ok) => setTimeout(ok, 3200)); }
    }, [x, y, z, yaw, pitch, ads, act]);
    await page.screenshot({ path: `tools/out/${name}-${i + 1}.png` });
  }
  if (errs.size) console.log([...errs].join('\n---\n'));
} finally { await browser.close(); }
