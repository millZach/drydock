# Drydock

A 1v1 sniper FPS for the browser. Sniping handles like Modern Warfare 2 (fast scope-in, quickscopes,
bolt rhythm) under Halo 3 rules (one head shot or two body shots, two zoom levels, a trail that shows
where you fired from, a hit knocks you out of the scope). Three.js client, Node server, one port.
"Drydock" is a working title.

Read `docs/design.md` first: what Zach has decided, what is still open, and the quality bar.

## Expensive to get wrong

- **Client and server must run the same rules.** `shared/` is the only place movement, the rifle, hit
  shapes and the map live. It has no clocks, no randomness and no browser or Node code. A rule copied
  into `client/` or `server/` becomes a shot that hits on one screen and misses on the other.
- **A client never reports a hit.** It sends where it was looking and which moment of the enemy it had
  on screen (`cmd.f`). The server goes back to that moment and decides.
- **`cmd.f` describes the last frame drawn**, not the next one. Changing the order inside
  `Game.frame` moves every shot by a frame of mouse travel.
- **What you see is what stops a bullet.** The map's meshes and its collision come from the same list
  (`shared/map.js`). Move a model and its collision together, then run `node tools/fit.mjs`: it fires shots
  at the art and at the collision and compares them.
- **The soldier's head is drawn where head shots count.** `client/soldier.js` places the head first, from
  the eye height the server sends, and hangs the body from it. Keep it in step with `shared/hit.js`.

## Run it

    npm install
    npm run dev        # http://127.0.0.1:5180, client straight from source
    npm run build && npm start

`PORT` and `HOST` change the address. Add `?lag=100&jitter=20` to the page to play with a worse connection.

## Art

Models are Python, run by Blender 5.2. `art/<name>.py` builds one, `art/export.py` writes
`public/models/<name>.bin`. Finished models and textures are in the repo, so playing needs no Blender.

    python art/fetch.py && python art/pack.py   # scans from Poly Haven into public/textures
    bash tools/model.sh rifle soldier           # rebuild models
    node tools/bake.mjs                         # light bounced round the dock; after changing big shapes
    node tools/see.mjs name 24,0,6.2,1.57,0,0   # pictures from the running game: x,y,z,yaw,pitch,ads[,act]
    sh tools/frames.sh                          # the bolt and the reload, frame by frame

`art/marks.py` draws every painted number and sign into one atlas. Changing it moves the others, so rebuild
every model that has marks. `client/materials.json` names the finishes: `materials` for the dock
(`surface.js`), `gear` for things held or worn (`gear.js`). `client/light.js` owns sun, shade, sky and haze.

## Prove a change

    npm test                                    # rules, server, lobby
    node tools/play.mjs                         # two browsers: lobby, practice, match, private link
    node tools/match.mjs --lag 100 --jitter 20  # a full match and rematch; do shots land as drawn?
    node tools/pad.mjs                          # controller, simulated
    node tools/perf.mjs                         # frame rate; run it alone

The tools need a running server and use installed Edge. Screenshots land in `tools/out`: look at them.
Numbers about feel (sensitivity, kick, sway) cannot be proved by a script. Say so and ask Zach.

## Merge bar

The `test` job in `.github/workflows/ci.yml`: unit tests and a build.

## Agent skills

### Issue tracker

GitHub Issues on this repo, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. See `docs/agents/domain.md`.
