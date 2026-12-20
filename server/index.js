// The whole game on one port of this computer, for playing at home and for every test. On Cloudflare the same lobby and
// rooms run in cloud/worker.js.
//   node server/index.js          built client from dist/
//   node server/index.js --dev    client straight from source through Vite
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { World } from '../shared/world.js';
import { Lobby } from './lobby.js';
import { Room, isRoom } from './room.js';
import { Pacer, Tap, LOBBY_TAP, LONGEST, ROOM_TAP } from './pacer.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.resolve(root, process.env.DIST || 'dist');
const PORT = Number(process.env.PORT || 5180), HOST = process.env.HOST || '127.0.0.1', LIMIT = Number(process.env.MATCH_DOLLARS ?? Infinity);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.mp4': 'video/mp4', '.jpg': 'image/jpeg' };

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

const world = new World(), clock = () => performance.now(), rooms = new Map();
const lobby = new Lobby({ limit: LIMIT, roomId: randomUUID });
setInterval(() => { const due = lobby.due(); if (due !== null && Date.now() >= due) lobby.tick(Date.now()); }, 50);

/** A room exists while somebody is in it. */
function roomOf(id) {
  let r = rooms.get(id); if (r) return r;
  r = new Room({ id, world, begin: () => lobby.begin(id, Date.now()), end: (used) => lobby.end(id, used, Date.now()) });
  const pacer = new Pacer({ clock, step: (t) => r.tick(t), busy: () => r.busy(), early: 1 }); r.wake = () => pacer.wake(); r.behind = () => pacer.worst;
  rooms.set(id, r); return r;
}

const wss = new WebSocketServer({ noServer: true, maxPayload: LONGEST, perMessageDeflate: false });
server.on('upgrade', (req, socket, head) => {
  const { pathname } = new URL(req.url, 'http://x'), id = pathname.startsWith('/match/') ? pathname.slice(7) : null;
  if (pathname !== '/play' && !(id && isRoom(id))) return;                 // Vite's own socket in dev
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws._socket.setNoDelay(true); ws.alive = true; ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => ws.terminate());
    const send = (m) => { if (ws.readyState === ws.OPEN && ws.bufferedAmount < 1 << 20) ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
    const room = id && roomOf(id), who = room ? room.join({ send }, clock()) : lobby.join({ send });
    if (!who) { send({ t: 'full' }); ws.close(1008, 'Full'); return; }
    room?.wake();
    const tap = new Tap(...(room ? ROOM_TAP : LOBBY_TAP));
    ws.on('message', (data) => {
      ws.alive = true; if (String(data) === 'ping') return void send('pong');
      const may = tap.take(clock()); if (may === 'cut') return ws.close(1008, 'Too many messages'); if (may === 'drop') return;
      let m; try { m = JSON.parse(data); } catch { return; }
      if (room) { room.message(who, m, clock()); room.wake(); } else lobby.message(who, m, Date.now());
    });
    ws.on('close', () => { if (!room) return lobby.leave(who, Date.now()); room.leave(who, clock()); if (!room.seats.length) rooms.delete(id); });
  });
});
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
}, 10000);

server.listen(PORT, HOST, () => console.log(`Playing on http://${HOST}:${PORT}`));
