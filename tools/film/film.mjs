// The 20 second highlight film: scripted fights in the real game, filmed picture by picture.
//   node tools/film/film.mjs sheet [shot,shot] [--n 12]     a contact sheet of every shot, to judge it: tools/out/film/<shot>.jpg
//   node tools/film/film.mjs film [shot,shot]               every picture (tools/out/film/frames/00000.jpg) and what is heard when (heard.json)
// Then sound.mjs and assemble.sh. Needs the built game on --url (default http://127.0.0.1:5195).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../out/film'), args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const mode = args[0], film = mode === 'film', only = args[1] && !args[1].startsWith('--') ? args[1].split(',') : null, url = opt('url', 'http://127.0.0.1:5195'), FPS = 60;
mkdirSync(`${out}/frames`, { recursive: true });
const { SHOTS } = await import('./shots.js'); let f0 = 0; const shots = SHOTS.map((s) => { const frames = Math.round(s.secs * FPS), r = { name: s.name, map: s.map, first: f0, frames }; f0 += frames; return r; });
console.log(`${shots.length} shots, ${(f0 / FPS).toFixed(2)} s`);
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] }), errs = new Set(), want = shots.filter((s) => !only || only.includes(s.name)), part = `${out}/heard.json`, heard = existsSync(part) ? JSON.parse(readFileSync(part, 'utf8')) : {};
try {
  for (const map of [...new Set(want.map((s) => s.map))]) {
    const page = await browser.newPage({ viewport: film ? { width: 1920, height: 1080 } : { width: 960, height: 540 }, deviceScaleFactor: film ? Number(opt('scale', 2)) : 1 });
    page.on('pageerror', (e) => errs.add(e.stack)); page.on('console', (m) => { if (m.type() === 'error') errs.add(m.text()); });
    await page.addInitScript(() => localStorage.setItem('drydock.settings', JSON.stringify({ quality: 'high', rifle: 'a' })));
    await page.goto(`${url}/?map=${map}`); await page.waitForFunction(() => window.drydock?.view.ready && drydock.screen === 'home', null, { timeout: 90000 }); await page.evaluate(() => { drydock.view.pace.fixed = true; return drydock.view.sharp; });
    await page.addStyleTag({ path: path.join(here, 'film.css') });
    await page.addScriptTag({ content: readFileSync(path.join(here, 'shots.js'), 'utf8').replace('export const SHOTS', 'window.SHOTS') }); await page.addScriptTag({ path: path.join(here, 'stage.js') });
    for (const s of want.filter((s) => s.map === map)) {
      const t0 = Date.now(), r = await page.evaluate((n) => stage.begin(n), s.name), N = Number(opt('n', 12)), marks = film ? null : new Set(Array.from({ length: N }, (_, i) => Math.round(i * (s.frames - 1) / (N - 1)))), tiles = [], where = [];
      for (let i = 0; i < s.frames; i++) {
        if (!film && !marks.has(i)) { await page.evaluate(() => stage.next()); continue; }
        await page.evaluate(async () => { stage.next(); await new Promise(requestAnimationFrame); });
        const file = film ? `${out}/frames/${String(s.first + i).padStart(5, '0')}.jpg` : `${out}/_${String(tiles.length).padStart(2, '0')}.jpg`; await page.screenshot({ path: file, type: 'jpeg', quality: film ? 96 : 88 }); tiles.push(file); if (!film) where.push(JSON.stringify(await page.evaluate(() => stage.where())));
      }
      heard[s.name] = await page.evaluate(() => stage.heard()); const log = await page.evaluate(() => stage.log());
      console.log(`${s.name} (${s.first / FPS} s, ${s.frames / FPS} s long): fight ${r.from.toFixed(2)} to ${r.till.toFixed(2)} s, made in ${((Date.now() - t0) / 1000).toFixed(0)} s\n   ${log.join('\n   ')}`); if (opt('tell')) console.log('   ' + where.join('\n   '));
      if (!film) { const q = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', `${out}/_%02d.jpg`, '-frames:v', '1', '-vf', `scale=640:-1,tile=${N > 12 ? 4 : 3}x${Math.ceil(N / (N > 12 ? 4 : 3))}:padding=4`, '-q:v', '3', `${out}/${s.name}.jpg`]); if (q.status) console.log(String(q.stderr)); for (const t of tiles) rmSync(t); }
    }
    await page.close();
  }
  writeFileSync(part, JSON.stringify(heard));
  if (errs.size) { console.log('ERRORS\n' + [...errs].join('\n---\n')); process.exitCode = 1; }
} finally { await browser.close(); }
