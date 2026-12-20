# Hill Town

The second map. Zach chose it on 2026-12-19: "white houses stacked up a steep Mediterranean hillside at sunset", rooftops,
stairs and narrow alleys, with a bell tower on top. It should play differently from the dock: corners, flanking and height
where the dock has two flat lanes. The quality bar is the dock's: realistic, AAA, no stylised look.

Grey first, then one finished corner, then everything. Zach was to approve the corner, but said on the evening of 2026-12-19:
"Please finish the second map fully." So nobody waited for that. The town is finished and open since 2026-12-20: matches are
played on it. Zach had not seen it by then: the look, the two map buttons and the sound are still Zach's to judge.

The two halves are mirror images in shape and must not be in looks, so people can tell where they are and say it.

## How it should play

- About the dock's size (72 x 44 m); never bigger than 80 x 56. Two people must find each other in seconds.
- Four or five terraces climbing from a small harbour square to a church terrace, some 12 m from bottom to top, with the
  belfry a few metres above. Uphill must not simply win: whoever stands high is also seen from most places, and each
  level has at least three ways up that are not in sight of each other.
- The hill cannot be turned 180 degrees like the dock, so mirror it left to right (x to -x): both starts are the same height
  and the same distance from everything. Small differences are fine where they change nothing in a fight.
- Long shots of 40 to 55 m exist, along diagonals over the roofs and down one long stair, and never from start to start.
  Most fights are 10 to 30 m. Alleys are 2 to 3 m wide, so a quickscope matters.
- The bell tower is the power spot: it sees the most, gives no real cover, has two ways in, and everybody can see who is there.
- Two or three houses can be walked through, with windows worth shooting from and a second way out of each.
- Slide and recoil jump have uses here that stairs do not: roof to roof gaps, a ledge only a recoil jump reaches (4.5 m up),
  long flights to slide out of. None of them is the only way anywhere.
- Nobody gets stuck, out of the map, or under it. Bots reach everything people walk on.

## How it should look

- Lime plaster, hand-trowelled, stained and patched; blue-grey in the shade, warm where the sun lands. Flat roofs and some
  terracotta tile. Worn stone paving and steps with whitewashed edges. Painted doors and shutters, faded by salt. Pots,
  bougainvillea, washing lines, awnings, iron lanterns starting to glow, a few boats and the sea below.
- Sunset: the sun low over the sea, long shadows, a clear sky with a little high cloud. It shines across the long sight
  lines and never along them, so nobody has to aim into it. A person must stand out from a white wall, in sun and in shade.
- Everything is modeled by scripts in `art/`, from CC0 scans. No real place, brand or flag.

## The parts, and who owns the files

A map has the same id everywhere: `hilltown`.

| Part | Files | Branch |
|---|---|---|
| Engine: the game holds several maps | `client/*.js`, `index.html`, `client/style.css`, `server/`, `cloud/`, the checks in `tools/` | `maps-engine` |
| Layout: where everything stands | `shared/maps/hilltown.js`, `shared/maps/build.js`, `shared/nav.js`, `shared/bots.js`, `tests/hilltown.test.js` | `hilltown-layout` |
| Look: models, materials, light, sky | `art/`, `client/maps/hilltown*.json`, `public/` for the town, `tools/bake.mjs` | `hilltown-look` |

Needing a change in somebody else's file: make it as small as possible and say so in your report.

## What the parts agree on

- **The map itself** is the object described at the top of `shared/maps/build.js`, listed in `shared/maps/index.js`.
- **How it looks** is `client/maps/<id>.json`, read by `client/place.js` (`dock.json` is the example). Boxes are `[[x, y, z], [x, y, z]]`,
  lowest corner first.
  - `models`: names in `public/models`, in drawing order. `scenery`: those of them too far away to be hit, so nothing looks for bullet holes there.
  - `light`: `sun` (the way to it), `power`, `color`, `sky`, `skyMax`, and `ground`, the light coming up from outside the baked box.
  - `sets` and `materials`: the scans with their size in metres, and at most 28 finishes made of them.
  - `near`: the box players can see well, for the sharp shadow. `far`: the box for the wide one. `people`: the box people move in.
  - `sea`: `{ y, dry: [x0, x1, z0, z1] }`, the water's height and the rectangle it stays out of, or null.
  - `fly`: `[x, y, z]`, the camera's round behind the menu: how far out, how high, how far out. Without it, above all roofs.
  - `dressed`: while only one corner has models, the box they fill. Solids with their middle outside it are still drawn plain.

  `art/pack.py` writes what it measured from the scans and the sky to `client/maps/<id>.surfaces.json`. Baked light is
  `public/models/<id>.light.bin` (needed as soon as there are models), the sky `public/textures/<id>.sky.avif`.
- **How it sounds** is `client/maps/<id>.sounds.json`, read by `client/audio.js`: `ground` says which `mat` sounds like what under a boot
  and a bullet, `bed` what is always to be heard, with how loud. Whatever is missing is the dock's, and so is a map without the file. A new `mat` needs
  a line there (`npm test` says so). The recordings load with the map. `tools/sounds.py` makes them.
- **Material numbers.** A vertex holds the number of its material. Things held or worn (`gear`) start at 28, right after the dock's
  28 materials, in models that are already built. That number must not move: a map has its own list of at most 28.
- **Textures are per map.** Nobody downloads the town's scans to play the dock.
- **A map without models is drawn plain**, straight from its solids, one colour for each `mat`. That is the grey version.
- **A map that is not finished** has `open: false` in `shared/maps`. `?map=<id>` in the address plays it in practice; matches never pick it.
- **Nobody waits for a map.** A match is played on one that both players already have. The other loads in the background.
