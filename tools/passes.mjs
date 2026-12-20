// What one frame is made of: time on the graphics card and on the processor for every pass, from fixed places with the same crowd.
//   node tools/turn.mjs alone -- node tools/passes.mjs [--url ...] [--map dock,hilltown] [--size 2560x1440] [--quality high]
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const [width, height] = arg('size', '2560x1440').split('x').map(Number);
/** Nothing here may hang: it holds the whole computer's turn. */
const within = (secs, what, p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what} took more than ${secs} s`)), secs * 1000); })]).finally(() => clearTimeout(t)); };
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--mute-audio'] });
try {
  for (const map of arg('map', 'dock,hilltown').split(',')) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('console', (m) => { if (m.text().startsWith('passes:') || m.type() === 'error') console.error(map, m.text()); }); page.on('pageerror', (e) => console.error(map, e.message));
    await page.addInitScript((s) => localStorage.setItem('drydock.settings', JSON.stringify(s)), { quality: arg('quality', 'high') });
    await page.goto(`${arg('url', 'http://127.0.0.1:5180')}/?map=${map}`);
    await page.waitForFunction(() => window.drydock?.view.ready && !document.getElementById('find').disabled && drydock.view.sharp, null, { timeout: 90000 });
    await within(60, 'full textures', page.evaluate(async () => { await drydock.view.sharp; })); console.error(map, 'full textures are here'); await page.click('#range'); await page.waitForFunction(() => drydock.game.live);
    const out = await within(90, 'measuring', page.evaluate(async () => {
      const g = drydock.game, v = drydock.view, r = v.renderer, f = v.frame; v.pace.fixed = true; const gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const mid = (a) => +[...a].sort((x, y) => x - y)[Math.floor(a.length / 2)].toFixed(2);
      const name = () => { const t = r.getRenderTarget(); return t === v.day.who ? 'people shadow' : t === f.depth ? 'depth' : t === f.hdr ? 'picture' : t === f.toned ? 'grade' : t === null ? 'screen' : f.ao.includes(t) ? 'contact' : f.mips.includes(t) ? 'glow' : 'other'; };
      let cpu = {}, open = [], gpu = {}, on = false, info = {};
      const render = r.render.bind(r);
      r.render = (s, c) => {
        if (!on) return render(s, c); const n = s === v.rifle.scene ? 'rifle' : name(), q = ext && gl.createQuery(), was = { ...r.info.render }, t = performance.now();
        if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q); render(s, c); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); open.push([n, q]); }
        cpu[n] = (cpu[n] ?? 0) + performance.now() - t; info[n] = [(info[n]?.[0] ?? 0) + r.info.render.calls - was.calls, (info[n]?.[1] ?? 0) + Math.round((r.info.render.triangles - was.triangles) / 1000)];
      };
      const next = () => new Promise(requestAnimationFrame), frame = g.frame.bind(g);
      let spent = 0; g.frame = (dt) => { const t = performance.now(); frame(dt); spent = performance.now() - t; };
      const tick = g.tick.bind(g), look = async (n) => {
        // the card answers some frames later, so the answers are collected as they come: waiting for each one took minutes on a full card
        const rows = {}, whole = [], due = [], row = (k) => (rows[k] ??= { cpu: [], gpu: [] });
        const collect = () => { while (due.length && gl.getQueryParameter(due[0].at(-1)[1], gl.QUERY_RESULT_AVAILABLE)) {
          const mine = due.shift(), sum = {}; if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) for (const [k, q] of mine) sum[k] = (sum[k] ?? 0) + gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
          for (const [, q] of mine) gl.deleteQuery(q); for (const k in sum) row(k).gpu.push(sum[k]);
        } };
        on = true; await next();
        for (let i = 0; i < n; i++) { cpu = {}; open = []; info = {}; await next(); whole.push(spent); for (const k in cpu) row(k).cpu.push(cpu[k]); if (open.length) due.push(open); open = []; if (ext) collect(); gpu = { ...info }; }
        on = false; for (let i = 0; i < 120 && due.length; i++) { await next(); collect(); } if (due.length) console.log(`passes: ${due.length} of ${n} frames were never timed`);
        const res = {}; let all = 0; for (const k in rows) { const a = rows[k].gpu.length ? mid(rows[k].gpu) : 0; all += a; res[k] = `gpu ${a}  cpu ${mid(rows[k].cpu)}  ${gpu[k]?.[0]} calls ${gpu[k]?.[1]}k`; }
        return { gpuMs: +all.toFixed(2), cpuMs: mid(whole), ...res };
      };
      const dock = g.world.map.id === 'dock', starts = g.world.map.spawns.flat();
      const views = dock ? { crane: [0.3, 10, 14, 0.3, -0.25, 0], lane: [33, 0, 6.2, 1.57, 0.02, 0], scope: [33, 0, 6.2, 1.57, 0.02, 1] } : { start1: [starts[0].x, starts[0].y, starts[0].z, starts[0].yaw, 0, 0], start2: [starts[1].x, starts[1].y, starts[1].z, starts[1].yaw, 0, 0], scope: [starts[1].x, starts[1].y, starts[1].z, starts[1].yaw, 0, 1] };
      const crowd = dock ? [[0, 0, 9.5], [17.5, 0, 10.5], [-17, 0, 13], [0.2, 10, 0], [-18, 4.5, 20]] : starts.slice(-5).map((s) => [s.x, s.y, s.z]);
      g.tick = () => ({}); g.still = true; drydock.settings.sens = 0; crowd.forEach(([x, y, z], i) => { const b = g.bots.bots[i]; Object.assign(b.p, { x, y, z }); b.was = { ...b.p }; });
      const res = {};
      for (const [k, [x, y, z, yaw, pitch, ads]] of Object.entries(views)) { Object.assign(g.p, { x, y, z, vx: 0, vy: 0, vz: 0, ads }); g.prev = { ...g.p }; g.yaw = yaw; g.pitch = pitch; for (let i = 0; i < 30; i++) await next(); res[k] = await look(90); console.log(`passes: ${k} done`); }
      // the rules alone, with bots
      g.tick = tick; g.still = false; const t0 = performance.now(); for (let i = 0; i < 300; i++) g.tick({ mx: 0, mz: 0 }); res.tickMs = +((performance.now() - t0) / 300).toFixed(3); return res;
    })).catch(async (e) => ({ failed: e.message, state: await within(5, 'asking', page.evaluate(() => ({ screen: drydock.screen, mode: drydock.game.mode, over: drydock.game.over, on: drydock.view.on, ready: drydock.view.ready, hidden: document.hidden, lost: drydock.view.renderer.getContext().isContextLost() }))).catch((x) => x.message) }));
    console.log(map, JSON.stringify(out, null, 1)); await page.close();
  }
} finally { await browser.close(); }
