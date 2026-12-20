// Takes turns on this computer, so several agents can work at once without spoiling each other's results or running out of memory.
//   node tools/turn.mjs browser -- node tools/bots.mjs          one browser (two may be open at a time, over all checkouts)
//   node tools/turn.mjs browsers -- node tools/play.mjs         both browsers: play, match
//   node tools/turn.mjs blender -- sh tools/model.sh town       one Blender job at a time
//   node tools/turn.mjs alone -- node tools/perf.mjs            everything: nothing else runs while you measure
// Whoever has waited a minute for several seats keeps the first while waiting for the next, or others would always be quicker.
// Everybody takes them in the same order, so nobody waits in a circle.
// It waits until it is its turn, runs the command and hands back its exit code. A turn ends when the command does, however it ends.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOM = join(tmpdir(), 'bolt-turns'), PATIENCE = 60000, SEATS = { browser: [['browser-0'], ['browser-1']], browsers: [['browser-0', 'browser-1']], blender: [['blender-0']], alone: [['browser-0', 'browser-1', 'blender-0']] };
const what = process.argv[2], cmd = process.argv.slice(process.argv.indexOf('--') + 1), mine = [];
if (!SEATS[what] || !process.argv.includes('--') || !cmd.length) { console.error(`node tools/turn.mjs ${Object.keys(SEATS).join('|')} -- command`); process.exit(2); }
mkdirSync(ROOM, { recursive: true });

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function take(seat) {
  const file = join(ROOM, seat); if (mine.includes(file)) return true;
  try { writeFileSync(file, String(process.pid), { flag: 'wx' }); mine.push(file); return true; } catch { /* somebody sits there */ }
  let pid = NaN; try { pid = Number(readFileSync(file, 'utf8')); } catch { return false; }
  if (pid && !alive(pid)) rmSync(file, { force: true });                 // left behind by one that was stopped; free from the next look on
  return false;
}
const give = () => { for (const f of mine.splice(0)) rmSync(f, { force: true }); };
process.on('exit', give); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(130));

const from = Date.now(); let told = false;
for (;;) {
  if (SEATS[what].some((seats) => { if (seats.every(take)) return true; if (Date.now() - from < PATIENCE) give(); return false; })) break;
  if (!told) { told = true; console.error(`waiting for a turn (${what})`); }
  await new Promise((go) => setTimeout(go, 400 + Math.random() * 400));
}
if (told) console.error(`my turn after ${Math.round((Date.now() - from) / 1000)} s`);
const child = spawn(cmd[0], cmd.slice(1), { stdio: 'inherit', windowsHide: true });
child.on('error', (e) => { console.error(e.message); process.exit(127); }); child.on('exit', (code) => process.exit(code ?? 1));
