// The stance the soldier's clothes are sewn and baked in (art/soldier.py): asks client/soldier.js, so model and game agree.
//   node tools/pose.mjs bones.json out.json     bones.json: { bones: [{name, at}], at: { rifle: places } }
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
const [from, to] = process.argv.slice(2), model = JSON.parse(readFileSync(from, 'utf8'));
model.meshes = Object.keys(model.at).map((n) => ({ name: `rifle ${n}` }));
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { Soldier } = await vite.ssrLoadModule('/client/soldier.js');
  const s = new Soldier(model, null, { id: 0 }, Object.keys(model.at)[0]), out = {};
  for (const [name, state] of Object.entries({ bind: { ads: 0.5 }, ready: { ads: 0 }, aim: { ads: 1 } })) {
    s.reset(); for (let i = 0; i < 3; i++) s.update({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, eye: 1.62, dead: false, ground: true, ...state }, 1 / 60);
    out[name] = { ...Object.fromEntries(Object.entries(s.b).map(([n, b]) => [n, { p: b.position.toArray(), q: b.quaternion.toArray() }])), gun: { p: s.gun.position.toArray(), q: s.gun.quaternion.toArray() } };
  }
  writeFileSync(to, JSON.stringify(out));
} finally { await vite.close(); }
process.exit(0);
