// Frame times from the widest views in the dock, or from where players start on another map. Run it with nothing else going.
//   node tools/perf.mjs [--url ...] [--map dock] [--size 2560x1440] [--quality high] [--rifle a] [--parts 1]
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const [width, height] = arg('size', '2560x1440').split('x').map(Number);
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width, height } });
await page.addInitScript((s) => localStorage.setItem('drydock.settings', JSON.stringify(s)), { quality: arg('quality', 'high'), rifle: arg('rifle', 'a') });
await page.goto(`${arg('url', 'http://127.0.0.1:5180')}/?map=${arg('map', 'dock')}`);
await page.waitForFunction(() => window.drydock?.view.ready && !document.getElementById('find').disabled && drydock.view.sharp, null, { timeout: 90000 });
await page.click('#range');
await page.waitForFunction(() => window.drydock.game.live);
const out = await page.evaluate(async (parts) => {
  const g = drydock.game, v = drydock.view, r = v.renderer, gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const at = (a, q) => +[...a].sort((x, y) => x - y)[Math.floor(a.length * q)].toFixed(2), px = new Uint8Array(4);
  // free running: what a player gets. finished: every frame waits for the GPU, so its time is the whole cost of a frame
  const run = async (n, wait) => {
    const gaps = []; let last = 0; const frame = v.render.bind(v);
    if (wait) v.render = (...a) => { frame(...a); r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    await new Promise((done) => { const f = (t) => { const now = performance.now(); if (last) gaps.push(now - last); last = now; if (gaps.length < n) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
    delete v.render; return gaps.slice(20);
  };
  const dock = g.world.map.id === 'dock', starts = g.world.map.spawns.flat(), res = {};
  const views = dock ? { crane: [0.3, 10, 14, 0.3, -0.25], lane: [33, 0, 6.2, 1.57, 0.02], hull: [12, 0, 2.2, 1.9, 0], wall: [9, 0, 7.6, 3.14, 0] } : Object.fromEntries(starts.slice(0, 4).map((s, i) => [`start ${i + 1}`, [s.x, s.y, s.z, s.yaw, 0]]));
  const crowd = dock ? [[0, 0, 9.5], [17.5, 0, 10.5], [-17, 0, 13], [0.2, 10, 0], [-18, 4.5, 20]] : starts.slice(-5).map((s) => [s.x, s.y, s.z]);
  g.tick = () => ({}); drydock.settings.sens = 0;      // the view stays put, whoever moves this computer's mouse
  crowd.forEach(([x, y, z], i) => { const b = g.bots.bots[i]; Object.assign(b.p, { x, y, z }); b.was = { ...b.p }; });      // the same crowd every time
  for (const [k, [x, y, z, yaw, pitch]] of Object.entries(views)) {
    Object.assign(g.p, { x, y, z, vx: 0, vy: 0, vz: 0 }); g.prev = { ...g.p }; g.yaw = yaw; g.pitch = pitch; await run(40, true);
    const a = await run(220, true); res[k] = { finishedMs: at(a, 0.5), p99: at(a, 0.99), calls: r.info.render.calls, ktris: Math.round(r.info.render.triangles / 1000) };
  }
  const free = await run(700, false), mean = free.reduce((a, b) => a + b) / free.length;
  res.free = { view: Object.keys(views).at(-1), fps: Math.round(1000 / mean), meanMs: +mean.toFixed(2) };
  if (parts) {
    const [x, y, z, yaw, pitch] = Object.values(views)[1]; Object.assign(g.p, { x, y, z }); g.prev = { ...g.p }; g.yaw = yaw; g.pitch = pitch;
    const cost = async (name, on, off) => { on(); await run(40, true); res[name] = at(await run(160, true), 0.5); off(); };
    const f = v.frame;
    await cost('as it is', () => {}, () => {});
    await cost('no contact shadows', () => f.quality({ samples: 4, ao: false }), () => f.quality({ samples: 4, ao: true }));
    await cost('2x antialiasing', () => f.quality({ samples: 2, ao: true }), () => f.quality({ samples: 4, ao: true }));
    await cost('no antialiasing', () => f.quality({ samples: 0, ao: true }), () => f.quality({ samples: 4, ao: true }));
    const cast = v.day.castPlayers; await cost('no player shadows', () => { v.day.castPlayers = () => {}; }, () => { v.day.castPlayers = cast; });
    const paint = []; v.scene.traverse((o) => { if (o.isMesh && o.material.defines?.DECAL !== undefined) paint.push(o); }); await cost('no painted marks', () => paint.forEach((o) => { o.visible = false; }), () => paint.forEach((o) => { o.visible = true; }));
    await cost('half the pixels', () => { v.q = { ...v.q, scale: 0.707 }; v.resize(); }, () => { v.q = { ...v.q, scale: 1 }; v.resize(); });
  }
  return { rifle: v.rifle.name, gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '?', drawn: `${r.domElement.width}x${r.domElement.height}`, ...res };
}, arg('parts', '0') === '1');
console.log(JSON.stringify(out, null, 1));
await browser.close();
