# Bolt

A 1v1 sniper FPS for the browser. Sniping handles like Modern Warfare 2 (fast scope-in, quickscopes,
bolt rhythm) under Halo 3 rules (one head shot or two body shots, two zoom levels, a hit
knocks you out of the scope). Everybody carries a pistol too, for up close. Three.js client; the server runs on Cloudflare, or in Node on your own computer.
The repo, the folder, `window.drydock` and the saved settings keep the working title, Drydock. Nothing a player sees does.

Read `docs/design.md` first: what Zach has decided, what is still open, and the quality bar. A second map is being made:
`docs/hilltown.md` is its plan.

## Expensive to get wrong

- **Client and server must run the same rules.** `shared/` is the only place movement, the rifle, hit
  shapes and the map live. It has no clocks, no randomness of its own (it is passed in) and no browser or Node code. A rule copied
  into `client/` or `server/` becomes a shot that hits on one screen and misses on the other.
- **A client never reports a hit.** It sends where it was looking and which moment of the enemy it had
  on screen (`cmd.f`). The server goes back to that moment and decides.
- **`cmd.f` describes the last frame drawn**, not the next one. Changing the order inside
  `Game.frame` moves every shot by a frame of mouse travel.
- **What you see is what stops a bullet.** The map's meshes and its collision come from the same list
  (`shared/maps/<id>.js`). Move a model and its collision together, then run `node tools/fit.mjs`: it fires shots
  at the art and at the collision and compares them. `node tools/sink.mjs` walks a player into everything:
  nobody may stand with the body inside a drawn wall.
- **The soldier's head is drawn where head shots count.** `client/soldier.js` places the head first, from
  the eye height the server sends, and hangs the body from it. Keep it in step with `shared/hit.js`.
- **`shared/nav.js` learns where people can walk from the collision itself.** Bots move on it and everyone comes back
  to life on it (`pickSpawn`). The answer is saved in `shared/maps/<id>.ways.json`, because working it out takes a server too long.
  After changing the map, run `node tools/nav.mjs`; `npm test` fails if you forget, or if a place cannot be reached.
- **Two weapons, one set of rules.** `p.gun` (0 rifle, 1 pistol) picks the numbers in `shared/player.js`, and `harm` is the only place that
  knows what a hit takes. A shot, a kill, a snapshot and a recorded pose each say which weapon it was.
- **Every message to a Cloudflare object costs money, and so does every second one is awake.** Nothing may be sent to
  everybody at once, and the lobby must be able to sleep. `server/budget.js` adds up list prices and closes online play
  at `MATCH_DOLLARS` a month.

## Run it

    npm install
    npm run dev        # http://127.0.0.1:5180, client straight from source
    npm run build && npm start

`PORT` and `HOST` change the address. `MATCH_DOLLARS=0` shows the game with the month's money spent. Add `?lag=100&jitter=20` to the page to play with a worse connection.

`client/boot.js` runs before the game and turns phones and tablets away before anything big is downloaded.

## How online play is put together

The lobby (`server/lobby.js`) only introduces people: it holds one quiet connection per visitor, pairs whoever is
closest, and names a room. Each page says which maps it has loaded; the lobby pairs people with one in common and the room picks
the map (`server/maps.js`), again for every rematch. The match is a separate object (`server/room.js`) near the two players, with its own
connection, and it counts down, plays, offers the rematch and reports what it cost. Both are plain classes without
sockets or clocks of their own. `server/index.js` runs them in Node; `cloud/worker.js` runs them in Cloudflare
Durable Objects. `server/pacer.js` keeps 60 steps a second and cuts off anyone who floods.

## Put it online

    npm run build && npx wrangler deploy        # the test version, at an address nobody is told about

The Worker's name in `wrangler.jsonc` is the address. **This is the user-facing server: ask Zach before changing
its name, its limits, or pointing anything public at it.** A deploy lets running matches finish (15 minutes).
The spending limits that really stop the bill are set by Zach in the Cloudflare dashboard (Billing, Spend Management); wrangler
cannot read or set them. The connection limit in `wrangler.jsonc` is loose (60 a minute begins to bite near 190).

    npm run deploy:page                         # the public page, https://bolt-1v1.vercel.app, in Zach's Vercel account

That page is 1.2 MB with no models, textures or sounds: it takes those, the lobby and the matches from the Cloudflare
address in `vite.config.js`. **Deploy both together, Cloudflare first**, or the page and the server may not understand each
other. The repo is not connected to Vercel on purpose: pushes must not publish anything, and the free plan refuses commits
from a private repo whose author it doesn't know. So commits here are signed with millZach's GitHub no-reply
address, set in this repo's own git config (`git config --local user.email`); a fresh clone needs it again.

## Art

Models are Python, run by Blender 5.2. `art/<name>.py` builds one, `art/export.py` writes
`public/models/<name>.bin`. Finished models and textures are in the repo, so playing needs no Blender.

    python art/fetch.py && python art/pack.py   # scans from Poly Haven into public/textures; pack.py hilltown for the town's
    bash tools/model.sh rifle_a rifle_b hands soldier   # rebuild models; town:hill_walls is one part of Hill Town
    node tools/bake.mjs                         # light bounced round the dock; after changing big shapes. The town: bake.mjs hilltown --rays 256
    node tools/see.mjs name 24,0,6.2,1.57,0,0   # pictures from the running game: x,y,z,yaw,pitch,ads[,act]
    node tools/see.mjs gun 24,0,6.2,1.57,0,1,+pistol 24,0,6.2,1.57,0,0,reload:0.7+pistol   # the same with the pistol in hand, in any act
    node tools/clip.mjs name --seed 972 --from 1080   # a film of a real practice fight; tools/ghost.mjs finds good ones
    node tools/see.mjs man 24,0,6.2,1.57,-0.1,0,show:ads/0.5/1.9/1.35   # a soldier: pose/turned/metres/camera height
    node tools/film/film.mjs sheet              # the 20 second highlight film (shots.js): a contact sheet per shot. `film` makes every picture, then sound.mjs and assemble.sh
    node tools/gait.mjs name                    # how soldiers move: a sheet of pictures, --film 1 for a film, --check 1 for numbers
    python art/gait.py                          # client/gait.json again, from the recordings in art/src/mocap
    sh tools/frames.sh                          # the bolt and the reload, frame by frame
    python -I tools/sounds.py                   # Hill Town's recordings, from their sources into public/audio
    sh tools/pair.sh                            # both rifles from the same views, side by side

Hill Town is built on its own collision. `art/front.py` reads the solids of `shared/maps/hilltown.js` and decides what goes on every wall
(doors, windows, lamps, spouts, by the side's own style and dice; `BY_HAND` overrules it); run it alone to see the list, it needs no Blender.
`art/town.py` puts that there and adds what makes each terrace its own; `art/town_rim.py` is the houses round the edge, the hillside and the
harbour. `art/lime.py` turns the solids into one soft mass of plaster, and `house.py`, `street.py`, `garden.py`, `cloth_line.py` and `quay.py`
hold the parts that go on it. Both halves are drawn for x > 0; the west is mirrored. Nothing may stand out more than 15 cm into where a body can be,
unless it has a solid or hangs over people's heads. After a change of the layout run every `town:hill_*`, the bake and `node tools/fit.mjs hilltown`.
In `client/maps/hilltown.json`, `thin` and `glow` are leaves and cloth the sun shines through, and lamps; `roam` and `vary` keep stains and pieces
from looking the same twice; `light.dusk` and `light.gold` (`art/pack.py`) and `baked` (`tools/bake.mjs`) make the evening. Walls stand on half metres, so `baked.min`
puts the points of the light grid between them: a point inside a wall is a dark smear on both sides. `art/export.py` joins everything in one of the
town's models and cuts it up by where it stands, because every mesh costs time to draw, however small.

`art/pistol.py` is the pistol, `client/pistol.js` moves its slide, barrel and magazine, and `client/hands.js` has the arms and the grips for both
weapons. `client/rifle.js` decides which of them is up. The line over the pistol's sights is y = 0 in its model, so it points where the bullet goes.
In the soldier's hands the rifle hangs on the back while the pistol is out.

`art/arms.py` holds what both rifles share: it maps pixels of a concept picture to rifle space, so a part is
placed where the picture shows it. The soldier carries a light copy of each rifle, so rebuild `soldier` after
changing either one.

The build packs the models to a third (`tools/shrink.mjs`, undone by `client/unpack.js`, bit for bit). Textures come in
two sizes: the half size (`.1k.avif`, written by `art/pack.py`) is on screen first and the full one replaces it.

Soldiers run on recorded steps. `art/gait.py` averages motion capture into one stride per speed (`client/gait.json`),
`client/gait.js` reads it and `client/soldier.js` hangs the body between those feet and the fixed head. The legs turn
the way they run while the chest keeps its aim; past a right angle they step backwards. After a change, look at
`tools/gait.mjs` and run it with `--check 1`: 3 to 4 steps a second at a run, a planted boot that stays put.
`tools/gait.mjs` and `tools/see.mjs` show whatever the address serves, so pass `--url` of a `--dev` server for unbuilt code.

The soldier is made in three steps. `art/human.py` is the body. `python art/wardrobe.py` (needs numpy, scipy and
node) cuts shirt and trousers (`suit.py`) and drapes them on the body in the stance of `client/soldier.js`
(`cloth.py`, `drape.mjs`, `tools/pose.mjs`); the first run takes minutes, later ones use `art/build`. Then
`bash tools/model.sh soldier` fits the kit (`soldier.py`, `headgear.py`, `worn.py`) and `dress.py` takes everything back
to the resting skeleton, so the game's own skinning puts each fold where it was solved. Run `wardrobe.py` again
after changing the body, the cut, the stance or how the hands hold a rifle. The model holds two versions: `soldier`,
and `soldier far` for anyone small on the screen and for every shadow.

`art/marks.py` draws every painted number and sign into one atlas. Changing it moves the others, so rebuild
every model that has marks. How a map looks (models, finishes, sun, sea, shadow boxes) is `client/maps/<id>.json`, read by
`client/place.js`; `docs/hilltown.md` lists the parts. How it sounds is `client/maps/<id>.sounds.json`. `client/materials.json` names the finishes of things held or worn
(`gear.js`). `client/light.js` draws sun, shade, sky and haze.

`client/pace.js` holds the frame rate the player chose and lowers the sharpness (`view.frame.cut`) when the graphics card is too slow. A tool that takes
pictures or measures sets `drydock.view.pace.fixed = true` first, or it may look at a softer picture. `client/frame.js` draws depth first, so each
point on the screen is shaded once. Only solid things may be on layer 0: whatever is see-through, or bends its shape in the shader, goes on layer 1.
The last pass sharpens the picture and draws the edge of the scope (`RING`), so the edge never comes a frame after what is in it.

`client/optics.js` is the way into the scope: where the rifle goes, how big things look and where the glass is (`lens`). The reticle in `client/hud.js`
follows that glass. `client/report.js` is the low thump under your own rifle shot. `View` asks the browser for a canvas that skips a step on its
way to the screen (`direct`) and does without where there is none.

In practice nothing waits for a server, so `Game.soon` shows you one tick ahead and `Game.feel` shows and sounds a shot on the frame of the click.
The tick still decides what it hits. A tool that stops `game.tick` or puts the player somewhere sets `game.still = true`, or the picture moves on without it.

Every open map is loaded in the background, but only one at a time is on the graphics card: `Place.show` puts it there and
`Place.hide` takes it off. Whatever a map puts on the card must go in `hide`. A map without models is drawn plain from its solids.

## Prove a change

    npm test                                    # rules, server, lobby
    node tools/play.mjs                         # two browsers: lobby, practice, match, private link, a link pasted into an open tab
    node tools/match.mjs --lag 100 --jitter 20  # a full match and rematch; do shots land as drawn?
    node tools/match.mjs --gun pistol --lag 100 --jitter 20   # the same with the pistol
    node tools/pistol.mjs                       # real keys, wheel and clicks: changing weapons, damage, reload, the frame rate setting
    node tools/visitors.mjs                     # a phone, no 3D, no graphics card, an old link: each is told why
    node tools/bots.mjs                         # practice: bots roam, fight each other and you, come back anywhere
    node tools/finale.mjs name --by bot        # the final kill cam in practice, as pictures (--film 1: as a film); match.mjs checks it in a match
    node tools/pad.mjs                          # controller, simulated
    node tools/swap.mjs                         # changing rifles in Settings during practice
    node tools/travel.mjs                       # twenty changes of map: nothing may stay behind on the graphics card, in memory or in the ears; two maps must be open
    node tools/maps.mjs                         # two people with different maps ready meet on one both have; starts its own server
    node tools/seen.mjs hilltown --against dock # can a person be seen? contrast at 15 to 65 m in every light, with pictures; run it for the dock first
    node tools/through.mjs hilltown             # who sees whom through what: walls that stop no bullet, bullets stopped by nothing visible, people behind leaves. No browser
    node tools/hear.mjs --map hilltown          # can a step be heard over the sea? do loops jump, do shots clip? leaves recordings in tools/out
    node tools/perf.mjs                         # frame rate; run it alone
    node tools/passes.mjs                       # where the time of a frame goes, pass by pass; run it alone
    node tools/scope.mjs                        # does the view move evenly while scoping in? run it alone
    node tools/first.mjs --mbps 25              # how long a new visitor waits
    node tools/crowd.mjs --idle 1000 --matches 20   # a crowd of made-up players; run it alone

`?map=<id>` in the address starts on that map, also one with `open: false` (practice only), and keeps the page to it when it is
open. The checks use it: `--map <id>` for `match`, `bots`, `perf`, `first`, `see`, `look`, `clip` and `ghost`, the dock without it;
`node tools/fit.mjs <id>`, `node tools/sink.mjs <id>` and `node tools/nav.mjs <id>` take the name alone.

The tools need a running server (`--url` for another one) and use installed Edge. Several agents share this computer, so start
anything with a browser or Blender through `tools/turn.mjs`, which waits for a free place: `node tools/turn.mjs browsers -- node tools/play.mjs`.
 Against Cloudflare, `crowd.mjs` needs
`CROWD_KEY` from `.dev.vars` (ignored by git, also a Worker secret; never print it), or the connection limit stops it. Screenshots land in `tools/out`: look at them.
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
