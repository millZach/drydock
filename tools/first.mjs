// How long a new player waits: from opening the address to a menu they can use, at a few connection speeds. Run it alone.
//   node tools/first.mjs [--url ...] [--map dock] [--mbps 25,100]
import { arg, browser, check, done, MAP, out, URL0 } from './lib.mjs';
import path from 'node:path';

for (const mbps of arg('mbps', '25,100').split(',').map(Number)) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); let bytes = 0, files = 0;
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 30, downloadThroughput: mbps * 125000, uploadThroughput: 1e6 });
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; files++; });
  const t = Date.now(); await page.goto(`${URL0}/${arg('map') ? `?map=${MAP}` : ''}`, { waitUntil: 'commit' }); await page.waitForSelector('#p-home:not([hidden])', { timeout: 180000 });
  const s = (Date.now() - t) / 1000, mb = bytes / 1e6; console.log(`${mbps} Mbit/s: ${s.toFixed(1)} s to the menu, ${mb.toFixed(1)} MB in ${files} files`);
  await page.click('#range'); await page.screenshot({ path: path.join(out, `first-${mbps}.png`) });
  await page.waitForFunction(() => drydock.view.sharp, null, { timeout: 180000 }); check(await page.evaluate(() => drydock.view.sharp), `full textures ${((Date.now() - t) / 1000).toFixed(1)} s after opening, ${(bytes / 1e6).toFixed(1)} MB in all`);
  await ctx.close();
}
await done();
