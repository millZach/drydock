// Pictures of a model in the game's own renderer.
//   node tools/look.mjs container --view 7.5,1.7,4.6,0.4,2.2,0 [--view ...] [--fov 45] [--size 1600x900] [--map dock] [--light 1] [--ground 1] [--out name]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const args = process.argv.slice(2), opt = {}, views = [];
for (let i = 1; i < args.length; i += 2) { const k = args[i].slice(2); if (k === 'view') views.push(args[i + 1].split(',').map(Number)); else opt[k] = args[i + 1]; }
const [w, h] = (opt.size ?? '1600x900').split('x').map(Number), out = opt.out ?? args[0].split(',')[0];
mkdirSync('tools/out', { recursive: true });
const vite = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'warn' });
await vite.listen();
const url = vite.resolvedUrls?.local[0] ?? `http://127.0.0.1:${vite.httpServer.address().port}/`;
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } }), errs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text().slice(0, 1500)); }); page.on('pageerror', (e) => errs.push(e.message));
  const t = Date.now();
  await page.goto(`${url}look.html?m=${encodeURIComponent(args[0])}&map=${opt.map ?? 'dock'}&light=${opt.light ?? ''}&ground=${opt.ground ?? ''}&tex=${opt.tex ?? 2048}`);
  await page.waitForFunction(() => window.ready || window.fail, null, { timeout: 90000 }).catch(() => errs.push('never became ready'));
  console.log(`loaded in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  for (const [i, v] of views.entries()) {
    const info = await page.evaluate(([a, f]) => window.shoot?.(a, f), [v, Number(opt.fov ?? 45)]);
    const file = `tools/out/${out}${views.length > 1 ? `-${i + 1}` : ''}.png`;
    await page.screenshot({ path: file }); console.log(file, JSON.stringify(info));
  }
  if (errs.length) console.log([...new Set(errs)].slice(0, 6).join('\n---\n'));
} finally { await browser.close(); await vite.close(); }
