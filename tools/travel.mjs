// Changing maps again and again must leave nothing behind: not on the graphics card, not in the page's memory, not in the ears.
// Needs a server on which at least two maps are open.
//   node tools/travel.mjs [--changes 20] [--url http://127.0.0.1:5180]
import { arg, browser, check, done, get, player, problems, until } from './lib.mjs';

/** Counts everything that is put on the graphics card and taken off again, with its size: three.js counts only some of it. */
function watch() {
  const G = WebGL2RenderingContext.prototype, things = window.card = new Map(), mine = (gl) => gl.canvas.id === 'view';
  const PIXEL = { R8: 1, RG8: 2, RGBA8: 4, SRGB8_ALPHA8: 4, R16F: 2, RG16F: 4, RGBA16F: 8, R32F: 4, RGBA32F: 16, RGB9_E5: 4, R11F_G11F_B10F: 4, DEPTH_COMPONENT16: 2, DEPTH_COMPONENT24: 4, DEPTH_COMPONENT32F: 4, DEPTH24_STENCIL8: 4, RGBA: 4 }, size = {}; for (const [k, v] of Object.entries(PIXEL)) size[G[k]] = v;
  const around = (name, after) => { const was = G[name]; G[name] = function (...a) { const r = was.apply(this, a); if (mine(this)) after(this, a, r); return r; }; };
  for (const kind of ['Texture', 'Buffer', 'Renderbuffer', 'Framebuffer', 'VertexArray', 'Program', 'Shader']) {
    around(`create${kind}`, (gl, a, o) => things.set(o, { kind, bytes: 0, what: '' })); around(`delete${kind}`, (gl, [o]) => things.delete(o));
  }
  const holds = (gl, name, bytes, what) => { const t = things.get(gl.getParameter(gl[`${name}_BINDING`] ?? gl[name.replace(/^TEXTURE_/, 'TEXTURE_BINDING_')])); if (t) Object.assign(t, { bytes, what }); };
  const named = (gl, target) => ({ [gl.TEXTURE_2D]: 'TEXTURE_2D', [gl.TEXTURE_3D]: 'TEXTURE_3D', [gl.TEXTURE_2D_ARRAY]: 'TEXTURE_2D_ARRAY' })[target] ?? 'TEXTURE_CUBE_MAP';
  const texture = (gl, target, levels, format, w, h, d, flat) => {
    let n = 0; for (let l = 0; l < levels; l++) n += Math.max(1, w >> l) * Math.max(1, h >> l) * (flat ? d : Math.max(1, d >> l));
    if (!size[format]) console.error(`travel.mjs does not know texture format ${format}`); holds(gl, named(gl, target), n * size[format], `${w}x${h}x${d}`);
  };
  around('texStorage2D', (gl, [t, levels, f, w, h]) => texture(gl, t, levels, f, w, h, t === gl.TEXTURE_2D ? 1 : 6, true));
  around('texStorage3D', (gl, [t, levels, f, w, h, d]) => texture(gl, t, levels, f, w, h, d, t === gl.TEXTURE_2D_ARRAY));
  around('texImage2D', (gl, a) => { if (a[1] === 0 && a.length > 6) texture(gl, a[0], 1, a[2], a[3], a[4], 1, true); });
  around('texImage3D', (gl, a) => { if (a[1] === 0) texture(gl, a[0], 1, a[2], a[3], a[4], a[5], true); });
  around('renderbufferStorage', (gl, [, f, w, h]) => holds(gl, 'RENDERBUFFER', w * h * size[f], `${w}x${h}`));
  around('renderbufferStorageMultisample', (gl, [, n, f, w, h]) => holds(gl, 'RENDERBUFFER', w * h * size[f] * Math.max(1, n), `${w}x${h} x${n}`));
  around('bufferData', (gl, [t, d]) => holds(gl, t === gl.ELEMENT_ARRAY_BUFFER ? 'ELEMENT_ARRAY_BUFFER' : t === gl.UNIFORM_BUFFER ? 'UNIFORM_BUFFER' : 'ARRAY_BUFFER', d?.byteLength ?? d ?? 0, ''));
  // and everything that sounds, until it has ended
  const S = AudioBufferSourceNode.prototype, start = S.start; window.sounding = new Set();
  S.start = function (...a) { sounding.add(this); this.addEventListener('ended', () => sounding.delete(this)); return start.apply(this, a); };
}

const p = await player('Nomad', browser, { query: '', prepare: (ctx) => ctx.addInitScript(watch) }), cdp = await p.context().newCDPSession(p), CHANGES = Number(arg('changes', 20));
const names = await get(p, () => document.getElementById('range-map').hidden ? null : drydock.view.place.map.id);
if (!names) { problems.push('only one map is open on this server'); await done(); }
await until(p, () => drydock.have().length > 1, null, 180000); await get(p, () => drydock.view.sharp);

/** To the next map by the button in the menu. Returns its name once all of it is there. */
const change = async () => {
  await p.click('#range-map');
  return get(p, async () => { for (let t = null; t !== drydock.view.turn;) { t = drydock.view.turn; await t; } await drydock.view.sharp; await drydock.view.place.index(() => null); return drydock.view.place.map.id; });
};
const held = async () => {
  // a thing goes onto the card the first time it is in sight: have everything in sight for a moment, or chance decides what is counted
  await get(p, async () => {
    const all = []; drydock.view.place.group.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; all.push(o); } });
    for (let n = 5; n--;) await new Promise((go) => requestAnimationFrame(go)); for (const o of all) o.frustumCulled = true;
  });
  const card = await get(p, () => {
    const out = { ...drydock.view.renderer.info.memory, shaders: drydock.view.renderer.info.programs.length }, big = {}; let bytes = 0;
    for (const { kind, bytes: n, what } of card.values()) { out[kind] = (out[kind] ?? 0) + 1; bytes += n; if (n > 4e6) big[`${kind} ${what}`] = (big[`${kind} ${what}`] ?? 0) + 1; }
    return { ...out, MB: Math.round(bytes / 1e5) / 10, big };
  });
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize, backingStorageSize = 0, embedderHeapUsedSize = 0 } = await cdp.send('Runtime.getHeapUsage');
  return { card, page: (usedSize + backingStorageSize + embedderHeapUsedSize) / 1e6 };
};

const seen = {}, list = ({ big, ...rest }) => Object.entries(rest).map(([k, v]) => `${k} ${v}`).join(', ');
for (let n = 1; n <= CHANGES + 2; n++) {
  const id = await change(); if (n > 2 && n !== CHANGES / 2 + 1 && n !== CHANGES / 2 + 2 && n <= CHANGES) continue;
  const now = await held(), first = seen[id]; console.log(`     change ${n}, ${id}: ${list(now.card)}; page ${now.page.toFixed(1)} MB`);
  if (!first) { seen[id] = now; continue; }
  check(JSON.stringify(now.card) === JSON.stringify(first.card), `${id} after ${n} changes: the graphics card holds exactly what it held the first time`);
  check(now.page - first.page < 5, `${id} after ${n} changes: the page has ${(now.page - first.page).toFixed(1)} MB more than the first time`);
}
// somebody who cannot make up their mind
for (let i = 0; i < 7; i++) await p.click('#range-map');
const last = await change(), now = await held(); check(JSON.stringify(now.card) === JSON.stringify(seen[last].card), `eight clicks in a row: ${last}, and nothing is left of the others`);

// ---- nothing of a map is heard on the next one, not even what had only just begun
const town = async (want) => { while (await get(p, () => drydock.view.place.map.id) !== want) await change(); };
const loud = (await get(p, () => Object.entries(drydock.places).filter(([, v]) => v.look.sounds).map(([k]) => k)))[0], quiet = Object.keys(seen).find((id) => id !== loud);
if (loud) {
  await town(loud); await p.click('#range'); await until(p, () => drydock.game.live && drydock.view.on && drydock.game.sound.bed.length);
  await get(p, () => {
    const s = drydock.game.sound, meter = s.ctx.createAnalyser(), x = new Float32Array(2048); meter.fftSize = 2048; s.out.connect(meter);
    drydock.game.bots.still = true; window.level = () => { meter.getFloatTimeDomainData(x); return 10 * Math.log10(x.reduce((a, v) => a + v * v, 0) / x.length + 1e-14); };
    window.ofMap = () => [...sounding].map((n) => [...s.buffers].find(([, b]) => b === n.buffer)?.[0]).filter((n) => n && s.file && window.theirs.includes(n)); window.theirs = [...s.bed.flatMap((b) => b.loop ?? b.some), ...Object.values(s.ground).flatMap((g) => g.hit)];
    for (const b of s.bed) if (b.some) b.next = 0; for (const mat in s.ground) s.impact(mat, drydock.game.cam.pos);      // and a bullet into everything, the bell too
  });
  await until(p, () => ofMap().length > 3); console.log(`     on ${loud}: ${(await get(p, () => ofMap())).join(', ')}, all at once`);
  // the way a match takes somebody out of practice: at once, with everything still sounding
  const after = await get(p, async (to) => {
    const s = drydock.game.sound, was = s.sounds, out = []; drydock.game.hitWall = () => {}; drydock.net.on.room.found({ name: 'Nobody', ms: 1e6, map: to }); drydock.game.bots.still = true;
    while (s.sounds === was) await new Promise((go) => requestAnimationFrame(go));
    const t = performance.now(); while (performance.now() - t < 2000) { out.push([Math.round(performance.now() - t), Math.round(level()), ofMap().length]); await new Promise((go) => setTimeout(go, 100)); }
    return out;
  }, quiet);
  const still = after.filter(([ms, db]) => ms > 500 && db > -80); console.log(`     on ${quiet}, ms / dB / recordings of ${loud} still running: ${after.filter((_, i) => i % 2 === 0).map((a) => a.join('/')).join('  ')}`);
  check(!still.length, `${quiet} is silent half a second after ${loud}`); check((await get(p, () => drydock.game.sound.bed.length)) === 0, `${quiet} has no bed of its own`);
}
await done();
