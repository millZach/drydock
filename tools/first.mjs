// How long a new player waits: from opening the address to a menu they can use and to a rifle in their hands, at a few connection
// speeds, and when the other maps come. They must not take anything from the first minute: none of their files is asked for before
// the first map is complete, and practice goes on smoothly while they arrive. Run it alone.
//   node tools/first.mjs [--url ...] [--map dock] [--mbps 25,100]
import { arg, browser, check, done, MAP, out, URL0 } from './lib.mjs';
import path from 'node:path';

for (const mbps of arg('mbps', '25,100').split(',').map(Number)) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), files = new Map();
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 30, downloadThroughput: mbps * 125000, uploadThroughput: 1e6 });
  const t = Date.now(), now = () => (Date.now() - t) / 1000, mb = (list) => (list.reduce((n, f) => n + f.bytes, 0) / 1e6).toFixed(1);
  cdp.on('Network.requestWillBeSent', (e) => files.set(e.requestId, { name: new URL(e.request.url).pathname.slice(1), from: now(), to: Infinity, bytes: 0 }));
  cdp.on('Network.loadingFinished', (e) => { const f = files.get(e.requestId); if (f) Object.assign(f, { to: now(), bytes: e.encodedDataLength }); });
  const got = () => [...files.values()].filter((f) => f.to < Infinity), wait = (f) => page.waitForFunction(f, null, { timeout: 300000, polling: 50 });
  await page.goto(`${URL0}/${arg('map') ? `?map=${MAP}` : ''}`, { waitUntil: 'commit' }); await page.waitForSelector('#p-home:not([hidden])', { timeout: 180000 });
  console.log(`${mbps} Mbit/s: ${now().toFixed(1)} s to the menu, ${mb(got())} MB in ${got().length} files`);
  await page.click('#range'); await wait(() => drydock.game.live && drydock.view.on && drydock.input.locked); console.log(`     ${now().toFixed(1)} s to practice`); await page.screenshot({ path: path.join(out, `first-${mbps}.png`) });
  await page.evaluate(() => { window.gaps = []; let last = performance.now(); const f = (at) => { gaps.push(at - last); last = at; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const pace = () => page.evaluate(() => { const g = gaps.splice(0).slice(2).sort((a, b) => a - b); return `frames: half within ${g[g.length >> 1]?.toFixed(0)} ms, 99 of 100 within ${g[Math.floor(g.length * 0.99)]?.toFixed(0)} ms, the longest ${g.at(-1)?.toFixed(0)} ms, ${g.filter((v) => v > 50).length} over 50 ms of ${g.length}`; });
  await wait(() => drydock.view.sharp); check(await page.evaluate(() => drydock.view.sharp), `full textures ${now().toFixed(1)} s after opening, ${mb(got())} MB in all`); const whole = now(); console.log(`     ${await pace()}`);
  const rest = await page.evaluate(() => Object.keys(drydock.places).length > 1 || !document.getElementById('range-map').hidden);
  if (rest) {
    await wait(() => drydock.have().length === Object.keys(drydock.places).length && drydock.have().length > 1); const ready = now(), later = got().filter((f) => f.from >= whole - 0.1);
    console.log(`     ${ready.toFixed(1)} s until every other map can be played, ${mb(later)} MB more`); console.log(`     ${await pace()}`);
    const theirs = await page.evaluate(() => { const [first, ...others] = Object.values(drydock.places), of = ({ look, scans }) => [...look.models.map((n) => `models/${n}.bin`), `models/${look.from}.light.bin`, `textures/${look.from}.sky.avif`, ...scans.files('.1k.avif'), ...scans.files('.avif')], own = of(first); return others.flatMap(of).filter((f) => !own.includes(f)); });
    const early = [...files.values()].filter((f) => theirs.includes(f.name) && f.from < whole - 0.1); check(!early.length, `nothing of them is asked for before that${early.length ? `: ${early.map((f) => `${f.name} at ${f.from.toFixed(1)} s`).join(', ')}` : ''}`);
    let n = -1; while (n !== files.size || [...files.values()].some((f) => f.to === Infinity && !/play|match/.test(f.name) && now() - f.from < 60)) { n = files.size; await page.waitForTimeout(1500); }
    const twice = {}; for (const f of got()) (twice[f.name] ??= []).push(f.bytes); const again = Object.entries(twice).filter(([, b]) => b.filter((v) => v > 2000).length > 1);
    console.log(`     ${Math.max(...got().map((f) => f.to)).toFixed(1)} s until nothing more comes, ${mb(got())} MB in all; ${await pace()}`); if (again.length) console.log(`     fetched twice: ${again.map(([k]) => k).join(', ')}, ${(again.reduce((s, [, b]) => s + b[1], 0) / 1e6).toFixed(1)} MB`);
  }
  await ctx.close();
}
await done();
