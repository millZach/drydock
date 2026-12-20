// Is the way into the scope smooth? Scopes in and out with the real button and looks at every frame that was drawn.
//   node tools/turn.mjs alone -- node tools/scope.mjs [--url ...] [--map dock] [--size 2560x1440]
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, [width, height] = arg('size', '2560x1440').split('x').map(Number);
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width, height } }); page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`${arg('url', 'http://127.0.0.1:5180')}/?map=${arg('map', 'dock')}`);
  await page.waitForFunction(() => window.drydock?.view.ready && !document.getElementById('find').disabled, null, { timeout: 90000 }); await page.click('#range'); await page.waitForFunction(() => drydock.game.live);
  const out = await page.evaluate(async () => {
    const g = drydock.game, v = drydock.view, { input } = drydock, rows = [], frame = g.frame.bind(g), base = () => Math.tan(v.constructor.vfov(drydock.settings.fov) / 2); if (v.pace) v.pace.fixed = true; g.bots.still = true;
    g.frame = (dt) => { frame(dt); rows.push({ t: performance.now(), ads: g.p.ads, big: base() / Math.tan(v.camera.fov * Math.PI / 360) }); };
    const until = async (f) => { const end = performance.now() + 3000; while (!f() && performance.now() < end) await new Promise(requestAnimationFrame); };
    const ways = []; await until(() => rows.length > 60);
    for (let n = 0; n < 12; n++) { rows.length = 0; input.device = 'mouse'; input.right = true; await until(() => g.p.ads === 1); ways.push(rows.slice()); await until(() => rows.length > ways.at(-1).length + 20); input.right = false; await until(() => g.p.ads === 0 && rows.at(-1).big < 1.001); await new Promise(requestAnimationFrame); }
    let frames = 0, still = 0, worst = 0, gap = 0; const secs = [];
    for (const w of ways) { const go = w.filter((r, i) => i && r.ads > 0); secs.push((go.at(-1).t - go[0].t) / 1000); for (let i = 1; i < go.length; i++) { const step = Math.log(go[i].big / go[i - 1].big); frames++; if (Math.abs(step) < 1e-6) still++; worst = Math.max(worst, step); gap = Math.max(gap, go[i].t - go[i - 1].t); } }
    secs.sort((a, b) => a - b); return { frames: Math.round(frames / ways.length), standingStill: `${Math.round(still / frames * 100)}%`, biggestJump: `${((Math.exp(worst) - 1) * 100).toFixed(1)}%`, slowestFrameMs: +gap.toFixed(1), seconds: +secs[secs.length >> 1].toFixed(3) };
  });
  console.log(JSON.stringify(out));
} finally { await browser.close(); }
