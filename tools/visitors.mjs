// People the game can't let straight in are told why: a phone, a browser without 3D or without its graphics card, an old link.
//   node tools/visitors.mjs [--url http://127.0.0.1:5180]
import { chromium, devices } from 'playwright';
const at = process.argv.indexOf('--url'), url = at > 0 ? process.argv[at + 1] : 'http://127.0.0.1:5180', GPU = ['--use-angle=d3d11', '--ignore-gpu-blocklist'];
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };
const text = (p, id) => p.evaluate((id) => { const e = document.getElementById(id); return e.offsetParent || e.closest('#hud') ? e.textContent : ''; }, id);
async function visit(args, context, work) { const b = await chromium.launch({ channel: 'msedge', args }); try { await work(await b.newContext(context)); } finally { await b.close(); } }
const come = async (c, to = url) => { const p = await c.newPage(); p.asked = []; p.on('request', (r) => p.asked.push(r.url())); await p.goto(to); return p; };
const menu = (p) => p.waitForFunction(() => window.drydock?.view.ready && drydock.screen === 'home', null, { timeout: 90000 });

await visit(GPU, devices['iPhone 15'], async (c) => { const p = await come(c); await p.waitForFunction(() => document.getElementById('sorry').textContent); check(/on a computer/.test(await text(p, 'sorry')) && !p.asked.some((u) => /models|textures/.test(u)), `a phone: ${await text(p, 'sorry')}`); });
await visit(['--disable-3d-apis'], {}, async (c) => { const p = await come(c); await p.waitForFunction(() => document.getElementById('sorry').textContent); check(/graphics acceleration/.test(await text(p, 'sorry')) && !await text(p, 'loading-text') && !p.asked.some((u) => /models|textures/.test(u)), `no 3D: ${await text(p, 'sorry')}`); await p.screenshot({ path: 'tools/out/60-no-3d.png' }); });
await visit(['--disable-gpu'], {}, async (c) => { const p = await come(c); await p.waitForFunction(() => /graphics card/.test(document.getElementById('loading-text').textContent)); check(true, `no graphics card: ${await text(p, 'loading-text')}`); });
await visit(GPU, {}, async (c) => {
  const host = await come(c); await menu(host); check(!await text(host, 'notice'), 'a computer with a graphics card gets no warning');
  await host.click('#friend'); const link = await host.inputValue('#link'); await host.waitForFunction(() => drydock.place === 'room'); await host.close();
  const p = await come(c, link); await menu(p); await p.click('#join'); await p.waitForFunction(() => /not here/.test(document.getElementById('note').textContent), null, { timeout: 15000 }); check(/new link/.test(await text(p, 'note')), `an old link: ${await text(p, 'note')}`); await p.screenshot({ path: 'tools/out/61-old-link.png' });
});
console.log(bad ? `\n${bad} wrong` : '\nAll good'); process.exit(bad ? 1 : 0);
