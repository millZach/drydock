// Many fake players without browsers: do they get matched, and does every match keep its 60 updates a second?
//   node tools/crowd.mjs [--url http://127.0.0.1:5180] [--matches 10] [--seconds 30] [--idle 0] [--ramp 5]
// idle: people who only sit in the lobby. ramp: seconds over which everybody arrives. Costs money on Cloudflare: one
// match for a minute is about 0.00015 dollars. More than 60 connections a minute need CROWD_KEY, as in .dev.vars.
import WebSocket from 'ws';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const base = new URL(arg('url', 'http://127.0.0.1:5180')), M = Number(arg('matches', 10)), SECS = Number(arg('seconds', 30)), IDLE = Number(arg('idle', 0)), RAMP = Number(arg('ramp', 5)) * 1000;
base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
const pct = (a, p) => (a.length ? a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : NaN), f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '-');
const tally = { refused: {}, dropped: 0, lobbyIn: 0, lobbyBytes: 0, lost: 0, closed: 0 }, all = [], connect = [], matched = [];
const refuse = (why) => { tally.refused[why] = (tally.refused[why] || 0) + 1; };

function socket(path, take, name) {
  return new Promise((ok) => {
    const t = performance.now(), ws = new WebSocket(new URL(path, base), { perMessageDeflate: false, headers: process.env.CROWD_KEY ? { 'x-crowd': process.env.CROWD_KEY } : {} }); let up = false;
    ws.on('open', () => { up = true; connect.push(performance.now() - t); ws.send(JSON.stringify({ t: 'hello', name })); ok(ws); });
    ws.on('message', (d) => { const s = String(d); if (s !== 'pong') take(JSON.parse(s), s.length); });
    ws.on('unexpected-response', (_, res) => { refuse(res.statusCode); ok(null); });
    ws.on('error', (e) => { if (!up) { refuse(e.code ?? e.message); ok(null); } });
    ws.on('close', () => { if (up && !ws.mine) tally.dropped++; });
  });
}

async function person(i, plays) {
  const p = { gaps: [], steps: [], rtt: [], behind: [], snaps: 0, from: 0, seq: 0 };
  let asked = 0;
  const lobby = await socket('play', (m, n) => {
    tally.lobbyIn++; tally.lobbyBytes += n;
    if (m.t === 'closed') tally.closed++;
    if (m.t === 'go') { matched.push(performance.now() - asked); fight(m.room); }
  }, `Bot ${i}`);
  if (!lobby) return; p.lobby = lobby;
  if (plays) { asked = performance.now(); lobby.send('{"t":"find"}'); all.push(p); }

  async function fight(room) {
    let last = 0, was = null;
    const ws = p.room = await socket(`match/${room}`, (m) => {
      const now = performance.now();
      if (m.t === 'lost') tally.lost++;
      if (m.t === 'pong') { p.rtt.push(now - m.c); p.behind.push(m.w); }
      if (m.t === 'start') { p.from = now; play(); }
      if (m.t !== 's') return;
      p.snaps++; p.to = now; if (last) p.gaps.push(now - last); if (was !== null) p.steps.push(m.n - was); last = now; was = m.n;
    }, `Bot ${i}`);
    if (!ws) return;
    let yaw = Math.random() * 6, owed = 0, at = 0;
    function play() {
      at = performance.now();
      p.hand = setInterval(() => {
        const now = performance.now(); owed += (now - at) / (1000 / 60); at = now; const c = [];
        for (; owed >= 1; owed--) { yaw += (Math.random() - 0.5) * 0.2; c.push({ s: ++p.seq, b: p.seq % 90 === 0 ? 1 : 8, mx: Math.sin(p.seq / 50), mz: 1, yaw, pitch: 0, ...(p.seq % 70 === 0 && { f: { o: [0, 1.6, 0], yaw, pitch: 0, t: 0 } }) }); }
        if (c.length) ws.send(JSON.stringify({ t: 'c', c }));
      }, 15);
      p.clock = setInterval(() => ws.send(JSON.stringify({ t: 'ping', c: performance.now() })), 1000);
    }
  }
}

const total = M * 2 + IDLE, t0 = performance.now();
await Promise.all(Array.from({ length: total }, (_, i) => new Promise((r) => setTimeout(r, i / total * RAMP)).then(() => person(i, i % Math.max(1, Math.floor(total / Math.max(1, M * 2))) === 0 && i / Math.max(1, Math.floor(total / Math.max(1, M * 2))) < M * 2))));
console.log(`${total} people came in ${((performance.now() - t0) / 1000).toFixed(1)} s; connecting took ${f1(pct(connect, 0.5))} ms, 99 in 100 under ${f1(pct(connect, 0.99))} ms; refused ${JSON.stringify(tally.refused)}`);
await new Promise((r) => setTimeout(r, SECS * 1000));
const ran = all.filter((p) => p.snaps > 60);
for (const p of all) { clearInterval(p.hand); clearInterval(p.clock); }
console.log(`lobby: ${tally.lobbyIn} messages, ${(tally.lobbyBytes / 1e6).toFixed(2)} MB to everybody together; matched in ${f1(pct(matched, 0.5) / 1000)} s, 99 in 100 within ${f1(pct(matched, 0.99) / 1000)} s; opponents lost ${tally.lost}, told it is closed ${tally.closed}, dropped ${tally.dropped}`);
if (M) {
  const rate = ran.map((p) => (p.snaps - 1) / ((p.to - p.from) / 1000)), gaps = ran.flatMap((p) => p.gaps), rtt = ran.map((p) => pct(p.rtt, 0.5));
  console.log(`${ran.length / 2} of ${M} matches ran. Updates a second: typical ${f1(pct(rate, 0.5))}, worst ${f1(Math.min(...rate))}. Gap between updates: typical ${f1(pct(gaps, 0.5))} ms, 95 in 100 under ${f1(pct(gaps, 0.95))}, 99 in 100 under ${f1(pct(gaps, 0.99))}, longest ${f1(pct(gaps, 1))} ms`);
  console.log(`round trip: typical ${f1(pct(rtt, 0.5))} ms, worst player ${f1(pct(rtt, 1))} ms; server steps skipped: ${ran.flatMap((p) => p.steps).filter((s) => s > 25).length}`);
  const behind = ran.flatMap((p) => p.behind); console.log(`the server itself ran late by: typical ${f1(pct(behind, 0.5))} ms, 95 in 100 under ${f1(pct(behind, 0.95))}, worst ${f1(pct(behind, 1))} ms (its worst moment each second)`);
  if (ran.length < M * 2) process.exitCode = 1;
}
for (const p of all) for (const ws of [p.lobby, p.room]) if (ws) { ws.mine = true; ws.terminate(); }
process.exit();
