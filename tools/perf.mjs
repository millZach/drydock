// Frame times at 2560x1440 from the crane, the widest view in the dock. Run it with nothing else going.
//   node tools/perf.mjs [--url ...]
import { chromium } from 'playwright';

const i = process.argv.indexOf('--url'), url = i < 0 ? 'http://127.0.0.1:5180' : process.argv[i + 1];
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width: 2560, height: 1440 } });
await page.goto(url);
await page.waitForFunction(() => !document.getElementById('find').disabled);
await page.click('#range');
await page.waitForFunction(() => window.drydock.game.live);
console.log(await page.evaluate(async () => {
  const g = drydock.game, gl = drydock.view.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  Object.assign(g.p, { x: 0.5, y: 10, z: 16 }); g.prev = { ...g.p }; g.yaw = 0.3; g.pitch = -0.25;
  const cpu = [], gaps = []; let last = 0;
  const frame = g.frame.bind(g); g.frame = (dt) => { const t = performance.now(); frame(dt); cpu.push(performance.now() - t); };
  await new Promise((done) => { const f = (t) => { if (last) gaps.push(t - last); last = t; if (gaps.length < 900) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
  const at = (a, q) => +[...a].sort((x, y) => x - y)[Math.floor(a.length * q)].toFixed(2);
  return { gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '?', frameMs: { median: at(gaps, 0.5), p99: at(gaps, 0.99), worst: at(gaps, 0.999) }, scriptMs: { median: at(cpu, 0.5), p99: at(cpu, 0.99) }, triangles: drydock.view.renderer.info.render.triangles };
}));
await browser.close();
