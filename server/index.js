// Serves the game and runs the lobby on one port.
//   node server/index.js          built client from dist/
//   node server/index.js --dev    client straight from source through Vite
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { World } from '../shared/world.js';
import { TICK } from '../shared/config.js';
import { Lobby } from './lobby.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.resolve(root, process.env.DIST || 'dist');
const PORT = Number(process.env.PORT || 5180), HOST = process.env.HOST || '127.0.0.1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif' };

let vite = null;
const server = http.createServer(async (req, res) => {
  if (vite) return vite.middlewares(req, res);
  let name;
  try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  const file = path.join(dist, name === '/' ? 'index.html' : name);
  if (!file.startsWith(dist + path.sep)) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(file);
    const cache = name.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': cache }).end(body);
  } catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); }
});
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  vite = await createServer({ root, server: { middlewareMode: true, hmr: { server }, allowedHosts: ['.ts.net'] } });
}

const world = new World(); world.nav;                                   // worked out now, not during somebody's match
const lobby = new Lobby(world);
const clock = () => performance.now();
const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024, perMessageDeflate: false });
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://x').pathname !== '/play') return;      // Vite's own socket in dev
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
});
wss.on('connection', (ws) => {
  ws._socket.setNoDelay(true);
  ws.alive = true;
  const who = lobby.join((msg) => { if (ws.readyState === ws.OPEN && ws.bufferedAmount < 1 << 20) ws.send(JSON.stringify(msg)); });
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    lobby.message(who, m, clock());
  });
  ws.on('close', () => lobby.leave(who));
  ws.on('error', () => ws.terminate());
});
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
}, 10000);

// setTimeout alone drifts and rounds to ~15 ms on Windows, so tick on the clock and catch up
let next = clock();
(function loop() {
  const now = clock();
  if (now - next > 250) next = now;
  while (next <= now) { lobby.tick(next); next += 1000 / TICK; }
  setTimeout(loop, Math.max(0, next - clock() - 1));
})();

server.listen(PORT, HOST, () => console.log(`Drydock on http://${HOST}:${PORT}`));
