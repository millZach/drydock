// Changes rifles from the settings panel during practice and checks that the hands, the soldiers and the saved setting follow.
//   node tools/swap.mjs [--url http://127.0.0.1:5180]
import { chromium } from 'playwright';
const i = process.argv.indexOf('--url'), url = i < 0 ? 'http://127.0.0.1:5180' : process.argv[i + 1], browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] }); let bad = 0;
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errs = new Set();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.add(m.text().slice(0, 400)); }); page.on('pageerror', (e) => errs.add(e.stack));
  const ready = () => page.waitForFunction(() => window.drydock?.view.ready, null, { timeout: 90000 }), held = () => page.evaluate(() => { const v = drydock.view; return { name: v.rifle.name, fore: v.rifle.at.fore.y.toFixed(3), parts: v.rifle.root.children.length, guns: v.avatars.filter(Boolean).map((a) => Object.entries(a.guns).filter(([, o]) => o.visible).map(([n]) => n).join()) }; });
  const pick = (v) => page.evaluate((v) => { const s = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'b') && s.options.length === 2); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  await page.goto(url); await ready(); await page.click('#range'); await page.waitForFunction(() => drydock.game.live && drydock.view.avatars.filter(Boolean).length > 1); await page.evaluate(() => { drydock.game.bots.still = true; });
  const a = await held(); check(a.name === 'a' && a.guns.every((g) => g === 'a'), `starts with A in every hand (${a.guns.length} soldiers)`);
  await pick('b'); await page.waitForFunction((y) => drydock.view.rifle.at.fore.y.toFixed(3) !== y, a.fore); const b = await held();
  check(b.name === 'b' && b.guns.every((g) => g === 'b'), 'B replaces it without a reload, soldiers too'); check(b.parts === a.parts, `nothing of the old rifle is left behind (${a.parts} and ${b.parts} pieces)`);
  await page.evaluate(() => { drydock.game.p.ammo = 2; }); await page.screenshot({ path: 'tools/out/swap-b.png' });
  for (const v of ['a', 'b', 'a', 'b', 'a']) await pick(v);
  await page.waitForFunction((y) => drydock.view.rifle.at.fore.y.toFixed(3) === y, a.fore); await page.waitForTimeout(600); const c = await held();
  check(c.name === 'a' && c.fore === a.fore && c.parts === a.parts, 'switching quickly ends on the last one chosen');
  // the menu the way a player uses it: choose B, press Done, load the page again
  await page.reload(); await ready(); await page.click('#p-home .to-settings'); await page.locator('#fields label', { hasText: /^Rifle/ }).locator('select').selectOption('b'); await page.screenshot({ path: 'tools/out/swap-settings.png' });
  await page.click('#settings-back'); await page.reload(); await ready(); await page.waitForFunction((y) => drydock.view.rifle.at.fore.y.toFixed(3) !== y, a.fore, { timeout: 10000 }).catch(() => {}); const d = await held();
  check(d.name === 'b' && d.fore === b.fore, 'the choice is still there after loading the page again');
  check(!errs.size, `no errors${errs.size ? `: ${[...errs].join(' | ')}` : ''}`);
} finally { await browser.close(); }
process.exit(bad ? 1 : 0);
