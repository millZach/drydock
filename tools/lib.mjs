// Shared by the scripts that play the game in real browsers. See play.mjs.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
export const URL0 = arg('url', 'http://127.0.0.1:5180'), LAG = arg('lag', '0'), JITTER = arg('jitter', '0'), MAP = arg('map', 'dock');
export const tag = LAG === '0' ? '' : `lag${LAG}-`;
export const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(out, { recursive: true });

export const problems = [];
export const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) problems.push(what); };
export const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

/** query: what stands behind the address. One map, unless it says otherwise: so a match is on the map a check was written for. */
export async function player(name, where = browser, { query = `&map=${MAP}`, prepare } = {}) {
  const ctx = await where.newContext({ viewport: { width: 1280, height: 720 } }); await prepare?.(ctx);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|GL Driver/.test(t)) problems.push(`${name} console: ${t}`); } });
  page.on('pageerror', (e) => problems.push(`${name} threw: ${e.message}`));
  await page.goto(`${URL0}/?lag=${LAG}&jitter=${JITTER}${query}`);
  await page.waitForFunction(() => !document.getElementById('find').disabled);
  await page.fill('#name', name); await page.press('#name', 'Tab');
  return page;
}
export const get = (p, fn, a) => p.evaluate(fn, a);
export const until = (p, fn, a, timeout = 15000) => p.waitForFunction(fn, a, { timeout, polling: 'raf' });
export const shot = (p, n) => p.screenshot({ path: path.join(out, `${tag}${n}.png`) });

/** The same on another computer: start Chromium there with --remote-debugging-port and pass --far http://127.0.0.1:<tunnelled port>. */
const far = arg('far') ? await chromium.connectOverCDP(arg('far')) : null;
export const farPlayer = (name) => player(name, far ?? browser);

/** A controller, simulated at the browser's gamepad interface: press(button, on), stick(...axes), tap(button, what to wait for). */
export async function pad(p) {
  await get(p, () => {
    window.pad = { connected: true, mapping: 'standard', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [window.pad];
  });
  const press = (i, on) => get(p, ([i, on]) => { window.pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; }, [i, on]);
  return { press, stick: (...v) => get(p, (v) => { window.pad.axes = v; }, v), tap: async (i, seen, a) => { await press(i, true); await until(p, seen, a); await press(i, false); await until(p, (i) => !drydock.input.padOn[i], i); } };
}

/** Walk with W held, turning toward each point in turn. */
export async function walk(p, points) {
  await p.keyboard.down('KeyW');
  for (const [x, z] of points) {
    await until(p, ([x, z]) => { const g = drydock.game, d = Math.hypot(x - g.p.x, z - g.p.z); if (d > 0.35) g.yaw = Math.atan2(-(x - g.p.x), -(z - g.p.z)); return d <= 0.35; }, [x, z], 20000);
  }
  await p.keyboard.up('KeyW');
}
/** Walk to a spot from wherever this player came to life, the way a bot would find it, without jumping. */
export async function walkTo(p, x, z, y = 0) {
  const way = await get(p, ([x, y, z]) => { const g = drydock.game, n = g.world.nav; return n.route(n.near(g.p), n.near({ x, y, z }), (i, e) => (e.how === 2 ? 1e6 : 1)).slice(1).map((a) => [a.x, a.z]); }, [x, y, z]);
  await walk(p, [...way, [x, z]]);
}
/** Two spots to duel between on any map, near its middle: on foot from anywhere, level, in plain sight, with room to strafe around both. */
export const duel = (p) => get(p, () => {
  const w = drydock.game.world, n = w.nav, seen = new Set([n.near(w.map.spawns[0][0]).i]), todo = [...seen], round = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [1.8 * Math.cos(k * Math.PI / 4), 1.8 * Math.sin(k * Math.PI / 4)]);
  while (todo.length) for (const e of n.nodes[todo.pop()].to) if (e.how === 0 && !seen.has(e.n)) { seen.add(e.n); todo.push(e.n); }
  const level = (s) => round.every(([x, z]) => { const y = w.ground(s.x + x, s.y + 0.3, s.z + z, 0.6); return y !== null && Math.abs(y - s.y) < 0.05 && n.stands(s.x + x, s.y, s.z + z); });
  const all = [...seen].map((i) => n.nodes[i]).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).filter(level);
  for (const a of all) for (const b of all) {
    const d = Math.hypot(b.x - a.x, b.z - a.z); if (d < 9 || d > 14 || Math.abs(b.y - a.y) > 0.05) continue;
    if ([[0, 0], ...round].every(([x, z]) => [0.3, 1.7].every((h) => w.clear(a.x, a.y + 1.6, a.z, b.x + x, b.y + h, b.z + z)))) return [a, b].map(({ x, y, z }) => ({ x, y, z }));
  }
  throw new Error('no two such spots on this map');
});
/** Practice without being shot at: the bots stand where they are and you stand where you are put. */
export const calm = (p, at = { x: 24, y: 0, z: 6.2, yaw: Math.PI / 2 }) => get(p, (at) => { const g = drydock.game; g.bots.still = true; Object.assign(g.p, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, hp: 100 }); g.prev = { ...g.p }; g.yaw = at.yaw; g.pitch = 0; }, at);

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
  await until(p, () => drydock.game.p.ads === 1 && (drydock.game.p.gun ? drydock.game.p.gap : drydock.game.p.bolt) === 0 && drydock.game.p.draw === 0 && drydock.game.p.reload === 0 && drydock.game.foe && !drydock.game.foe.dead && window.aims > 5);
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
