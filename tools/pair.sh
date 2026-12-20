#!/bin/sh
# Both rifles from the same places, one sheet each:  sh tools/pair.sh view [view ...]   (views as in tools/see.mjs)
for r in a b; do node tools/see.mjs pair-$r "$@" --rifle $r & done; wait
for r in a b; do ffmpeg -v error -y -framerate 1 -start_number 1 -i tools/out/pair-$r-%d.png -frames:v 1 -vf "scale=1000:-1,tile=2x$((($# + 1) / 2))" tools/out/pair-$r.png; done
