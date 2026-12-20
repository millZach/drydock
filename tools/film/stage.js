// The stage of the highlight film, inside the page. Everybody in a shot is played by a script that can only do what a player can: press buttons and
// turn the head. The legs, the rifle, the hits and what is heard are the game's own. tools/film/film.mjs loads it, tools/film/shots.js says who does what.
window.stage = (() => {
  const { game: g, view: V, settings } = drydock, DT = 1 / 60, TAU = Math.PI * 2, real = Object.getPrototypeOf(g).frame, aim = Object.getPrototypeOf(V).aim, render = Object.getPrototypeOf(V).render, draw = V.frame.render;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k, ease = (u) => { u = clamp(u); return u * u * u * (u * (6 * u - 15) + 10); }, turn = (a) => a - TAU * Math.round(a / TAU);
  const drift = (t, a) => Math.sin(t * 1.13 + a) * 0.5 + Math.sin(t * 2.37 + a * 2.3) * 0.32 + Math.sin(t * 5.9 + a * 3.7) * 0.18;
  const toward = (o, p) => [Math.atan2(o[0] - p[0], o[2] - p[2]), Math.atan2(p[1] - o[1], Math.hypot(p[0] - o[0], p[2] - o[2]))];
  let seed = 1, shot, sk, cast, t, heard, log, now, lately = []; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => (ms === 5000 ? lately.push({ f, at: 300 }) : wait(f, ms, ...a));      // the lines top right leave by the film's clock
  g.frame = () => {}; document.body.classList.add('film');

  const within = (list, t) => (list ?? []).some(([a, b]) => t >= a && t < b), tap = (list, t) => within((list ?? []).map((a) => [a, a + 0.1]), t);
  /** Where somebody is as drawn now. */
  const pose = (name) => (name === 'you' ? { x: g.cam.pos[0], y: g.cam.pos[1] - g.p.eye, z: g.cam.pos[2], eye: g.p.eye } : sk.seen(cast[name].b, g.acc / DT)), head = (q) => [q.x, q.y + q.eye + 0.05, q.z];

  /** What a script wants now. eye: where it looks from. off: what breath and recoil add to the aim by themselves. */
  function play(a, p, t, eye, off = [0, 0], targets = null) {
    const s = a.s; let wx = 0, wz = 0, way = a.way ?? s.yaw ?? 0;
    if (s.path && t >= (s.start ?? 0)) { let q = s.path[a.k]; while (q && Math.hypot(q[0] - p.x, q[1] - p.z) < (q[2] ?? 0.4)) q = s.path[++a.k]; if (q) { const l = Math.hypot(q[0] - p.x, q[1] - p.z); wx = (q[0] - p.x) / l; wz = (q[1] - p.z) / l; way = Math.atan2(-wx, -wz); } }
    a.way = a.way === undefined ? way : a.way + turn(way - a.way) * 0.12;
    const at = (to) => (to === 'go' || to === undefined ? [a.way, s.down ?? -0.02] : Array.isArray(to) ? toward(eye, to) : typeof to === 'string' ? toward(eye, head(targets?.(to) ?? pose(to))) : [to.yaw, to.pitch]);
    const look = s.look ?? [{ to: 'go' }]; let [yaw, pitch] = at(look[0].to);
    for (const k of look.slice(1)) {
      if (t < k.t) break; const n = (t - k.t) / k.secs, [y, q] = at(k.to); let d = turn(y - yaw); if (k.dir && Math.sign(d) !== k.dir) d += TAU * k.dir;
      const after = t - k.t - k.secs, u = ease(n) + (k.over && after > -k.secs * 0.3 ? k.over * Math.exp(-Math.max(0, after) * 10) * Math.sin(clamp(after / k.secs + 0.3, 0, 2) * Math.PI) : 0); yaw += d * u; pitch = mix(pitch, q, u);
    }
    const next = (s.fire ?? []).filter((f) => f >= t - 0.02).sort((x, y) => x - y)[0], calm = next === undefined ? 1 : clamp((next - t) / 0.22), lock = 1 - calm, shake = (s.shake ?? 1) * mix(0.005, 0.0016, p.ads) * calm;
    yaw += drift(t * 1.9, a.n + 0.7) * shake - off[0] * lock; pitch += drift(t * 1.6, a.n + 3.1) * shake * 0.8 - off[1] * lock;
    const fire = (s.fire ?? []).find((f, i) => t >= f - 1e-6 && !a.fired.has(i) && a.fired.add(i)), sn = Math.sin(yaw), cs = Math.cos(yaw), scope = within(s.scope, t);
    return { mx: cs * wx - sn * wz, mz: -sn * wx - cs * wz, jump: tap(s.jump, t), crouch: within(s.crouch, t), sprint: !scope && (s.sprint ?? true), scope, zoom: tap(s.zoom, t), reload: tap(s.reload, t), yaw, pitch, fire: fire !== undefined, steady: true };
  }

  /** Before the first picture: everybody to their places, and then the fight up to where the film comes in. */
  async function begin(which) {
    shot = SHOTS.find((s) => s.name === which); seed = shot.seed ?? 7; t = 0; heard = []; log = []; lately = [];
    settings.fov = shot.fov ?? 90; if (V.carry !== (shot.rifle ?? 'a')) await V.arm(shot.rifle ?? 'a');
    document.body.classList.toggle('cam', !!shot.cam); document.body.classList.toggle('score', !!shot.score);
    if (g.sound.sounds !== V.place.look.sounds) g.sound.enter(V.place.look.sounds, (f) => V.place.file(f));      // what this map's ground sounds like
    V.clear(); g.practice(); g.live = true; g.limit = 10; sk = g.bots; sk.limit = Infinity; sk.notice = () => {}; sk.birth = () => {}; sk.heardBy = () => {}; cast = {};
    const you = sk.you; you.backAt = 1e9; Object.assign(sk, { think: (b) => think(b), seen: (b, k) => seen(b, k) });
    sk.bots.forEach((b) => { Object.assign(b.p, { y: -40, dead: 1 }); b.was = { ...b.p }; b.backAt = 1e9; });
    const put = (p, at) => Object.assign(p, { x: at[0], y: at[1], z: at[2], vx: 0, vy: 0, vz: 0, hp: 100, dead: 0, ammo: 5, bolt: 0, reload: 0, ads: 0, eye: 1.62, ground: 1, crouch: 0, slideT: 0, slideCd: 0, b: 0, calm: 99 });
    Object.entries(shot.cast ?? {}).forEach(([name, s], i) => { const b = sk.bots[i]; put(b.p, s.at); b.was = { ...b.p }; b.name = s.name ?? name; cast[name] = { b, s, k: 0, n: i + 1, fired: new Set() }; b.yaw = b.yaw0 = s.yaw ?? 0; b.pitch = b.pitch0 = 0; b.kills = s.kills ?? 0; b.me = name; });
    if (shot.you) { put(g.p, shot.you.at); you.kills = shot.you.kills ?? 0; } else Object.assign(g.p, { x: 0, y: -40, z: 0, dead: 1 });
    you.p = g.p; g.prev = { ...g.p }; g.me = { s: shot.you ?? {}, k: 0, n: 0, fired: new Set() }; g.yaw = shot.you?.yaw ?? 0; g.pitch = 0; g.acc = 0; g.cam = { pos: [g.p.x, g.p.y + g.p.eye, g.p.z], t: 0, offP: 0, offY: 0 };
    g.targets = sk.bots.map((b) => sk.seen(b, 0)); g.hud.note('', 0); g.hud.banner('', 0); document.getElementById('feed').replaceChildren();
    // film time: the moment `on` of the fight comes `at` seconds into the shot; speed is a list of [seconds from it, how fast]
    const sp = shot.speed ?? [[0, 1]], N = 240 * 14, speed = (d) => { const j = sp.findIndex((q) => q[0] > d); if (j === 0) return sp[0][1]; if (j < 0) return sp.at(-1)[1]; const [a, b] = [sp[j - 1], sp[j]], u = (d - a[0]) / (b[0] - a[0]), w = u * u * (3 - 2 * u); return a[1] * (b[1] / a[1]) ** w; };
    const film = new Float64Array(N); for (let i = 1; i < N; i++) film[i] = film[i - 1] + 1 / 240 / speed((i - 0.5) / 240 - shot.on); const i0 = shot.on * 240, f0 = mix(film[Math.floor(i0)], film[Math.floor(i0) + 1], i0 % 1) - shot.at;
    now = { speed, at: (s) => { let lo = 0, hi = N - 1; const f = s + f0; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (film[m] <= f) lo = m; else hi = m; } return (lo + (f - film[lo]) / (film[hi] - film[lo])) / 240; }, f: 0, pre: true };
    const from = now.at(0); if (f0 < 0) log.push(`WARN comes in ${(-f0).toFixed(2)} s too early`); V.frame.render = () => {};
    while (t < from - 1e-6) step(Math.min(DT, from - t)); now.pre = false; V.frame.render = draw; return { from, till: now.at(shot.secs) };
  }

  function seen(b, k) { const s = Object.getPrototypeOf(sk).seen.call(sk, b, k); s.yaw = b.yaw0 + turn(b.yaw - b.yaw0) * k; s.pitch = mix(b.pitch0, b.pitch, k); return s; }
  function think(b) {
    const a = cast[b.me]; if (!a) return { s: 0, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0 };
    const p = b.p, eye = [p.x, p.y + p.eye, p.z], w = play(a, p, sk.t, eye, [0, 0], (n) => (n === 'you' ? { ...g.p } : cast[n].b.p)); b.yaw0 = b.yaw; b.pitch0 = b.pitch; b.yaw = w.yaw; b.pitch = w.pitch;
    return { s: ++sk.seq, b: (w.jump ? 1 : 0) | (w.crouch ? 2 : 0) | (w.sprint ? 4 : 0) | (w.scope ? 8 : 0) | (w.zoom ? 16 : 0) | (w.reload ? 32 : 0), mx: w.mx, mz: w.mz, yaw: w.yaw, pitch: w.pitch, ...(w.fire ? { f: { o: eye, yaw: w.yaw, pitch: w.pitch, t: 0 } } : {}) };
  }

  function step(dt) {
    if (shot.you && !g.p.dead) { const w = play(g.me, g.p, t, g.cam.pos, [g.cam.offY, g.cam.offP], (n) => g.targets[cast[n].b.i]); g.yaw = w.yaw; g.pitch = clamp(w.pitch, -1.54, 1.54); g.input.wants = () => w; } else g.input.wants = () => ({ mx: 0, mz: 0 });
    g.breath = 1; g.winded = 0; real.call(g, dt); t += dt;
    for (const l of lately.slice()) if ((l.at -= dt * 60) <= 0) { l.f(); lately.splice(lately.indexOf(l), 1); }
  }

  // ---- what is seen and heard. Without `cam` through your own eyes
  V.aim = (pos, yaw, pitch, roll, vfov) => {
    if (!shot?.cam) return aim.call(V, pos, yaw, pitch, roll, vfov);
    const s = now?.pre ? 0 : now.f / 60, c = shot.cam({ t, s, u: clamp(s / shot.secs), pose, head, mix, ease, clamp }), h = c.hand ?? 1, [y, p] = toward(c.at, c.to), v = 2 * Math.atan(Math.tan((c.fov ?? 60) * Math.PI / 360) * 9 / 16);
    const n = shot.n ?? 1; now.ear = [c.at, y, p]; aim.call(V, c.at.map((x, i) => x + drift(s * 1.1, n * 1.7 + i * 2.1) * 0.012 * h), y + drift(s * 0.9, n + 5.2) * 0.005 * h, p + drift(s, n + 7.7) * 0.004 * h, (c.roll ?? 0) + drift(s * 0.8, n + 1.3) * 0.004 * h, v);
  };
  V.render = (dt, own) => render.call(V, dt, own && !shot?.cam);
  const S = g.sound; S.listen = (pos, yaw, pitch) => { if (now && !now.pre) heard.push({ f: now.f, ear: shot.cam ? now.ear : [pos, yaw, pitch] }); };
  S.play = (set, how = {}) => { if (now && !now.pre) heard.push({ f: now.f, set, how: { ...how, into: undefined }, slow: now.speed(t - shot.on) }); };
  const killed = g.killed; g.killed = function (by, who, part, dist, mine, me) { log.push(`${t.toFixed(2)} s ${by} > ${who} ${part ? 'HEAD' : 'body'} ${dist} m`); return killed.call(this, by, who, part, dist, mine, me); };
  const fired = g.fired; g.fired = function (s, flung) { log.push(`${t.toFixed(2)} s you fire${flung ? ' in the air' : ''} at y ${g.p.y.toFixed(1)}`); return fired.call(this, s, flung); };

  return { begin, log: () => log, heard: () => heard, where: () => ({ t, you: shot.you && [g.p.x, g.p.y, g.p.z].map((v) => +v.toFixed(1)), ...Object.fromEntries(Object.entries(cast).map(([n, a]) => [n, [a.b.p.x, a.b.p.y, a.b.p.z].map((v) => +v.toFixed(1)).join(' ') + (a.b.p.dead ? ' dead' : '')])) }),
    /** The next n pictures of the film, of which the last is drawn. */
    next(n = 1) { for (let i = 0; i < n; i++) { V.frame.render = i === n - 1 ? draw : () => {}; step(now.at((now.f + 1) / 60) - now.at(now.f / 60)); now.f++; } V.frame.render = draw; shot.page?.(now.f / 60, shot); } };
})();
