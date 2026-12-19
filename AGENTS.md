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
  (`shared/map.js`). When modeled art replaces the boxes, collision has to follow it.

## Run it

    npm install
    npm run dev        # http://127.0.0.1:5180, client straight from source
    npm run build && npm start

`PORT` and `HOST` change the address. Add `?lag=100&jitter=20` to the page to play with a worse connection.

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
