// Shared by the scripts that play the game in real browsers. See play.mjs.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
export const URL0 = arg('url', 'http://127.0.0.1:5180'), LAG = arg('lag', '0'), JITTER = arg('jitter', '0'), KILLS = Number(arg('kills', 10));
export const tag = LAG === '0' ? '' : `lag${LAG}-`;
export const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(out, { recursive: true });

export const problems = [];
export const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) problems.push(what); };
export const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

export async function player(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|GL Driver/.test(t)) problems.push(`${name} console: ${t}`); } });
  page.on('pageerror', (e) => problems.push(`${name} threw: ${e.message}`));
  await page.goto(`${URL0}/?lag=${LAG}&jitter=${JITTER}`);
  await page.waitForFunction(() => !document.getElementById('find').disabled);
  await page.fill('#name', name); await page.press('#name', 'Tab');
  return page;
}
export const get = (p, fn, a) => p.evaluate(fn, a);
export const until = (p, fn, a, timeout = 15000) => p.waitForFunction(fn, a, { timeout, polling: 'raf' });
export const shot = (p, n) => p.screenshot({ path: path.join(out, `${tag}${n}.png`) });

/** Walk with W held, turning toward each point in turn. */
export async function walk(p, points) {
  await p.keyboard.down('KeyW');
  for (const [x, z] of points) {
    await until(p, ([x, z]) => { const g = drydock.game, d = Math.hypot(x - g.p.x, z - g.p.z); if (d > 0.35) g.yaw = Math.atan2(-(x - g.p.x), -(z - g.p.z)); return d <= 0.35; }, [x, z], 20000);
  }
  await p.keyboard.up('KeyW');
}
/** Scope in, keep the sight on the enemy's head or chest, click. Returns what the server made of it. */
export async function snipe(p, part = 'head') {
  await p.mouse.down({ button: 'right' });
  await get(p, (part) => {
    const g = drydock.game;
    clearInterval(window.aimer); window.aims = 0;
    window.aimer = setInterval(() => {
      const f = g.foe, c = g.cam; if (!f || f.dead) return;
      window.aims++;
      const y = f.y + (part === 'head' ? f.eye + 0.05 : f.eye * 0.6), dx = f.x - c.pos[0], dy = y - c.pos[1], dz = f.z - c.pos[2];
      g.yaw = Math.atan2(-dx, -dz) - c.offY; g.pitch = Math.atan2(dy, Math.hypot(dx, dz)) - c.offP;
    }, 1);
  }, part);
  await until(p, () => drydock.game.p.ads === 1 && drydock.game.p.bolt === 0 && drydock.game.p.reload === 0 && drydock.game.foe && !drydock.game.foe.dead && window.aims > 5);
  const n = await get(p, () => { window.mine = null; const g = drydock.game; if (!window.hooked) { window.hooked = true; const o = g.onShot.bind(g); g.onShot = (m) => { if (m.by === g.side) window.mine = m; o(m); }; } return true; });
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' });
  await until(p, () => window.mine);
  const hit = await get(p, () => window.mine.hit);
  await get(p, () => clearInterval(window.aimer));
  return n && hit;
}

export async function done() {
  await browser.close();
  console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join('\n- ')}` : '\nAll good');
  process.exit(problems.length ? 1 : 0);
}
