#!/bin/sh
# Contact sheets of the bolt and reload as the player sees them:  sh tools/frames.sh
V="24,0,6.2,1.57,0,0"; B=""; R=""
for t in 0.08 0.18 0.30 0.43 0.55 0.68 0.80 0.92; do B="$B $V,bolt:$t"; done
for t in 0.2 0.45 0.7 0.95 1.2 1.4 1.6 1.9; do R="$R $V,reload:$t"; done
node tools/see.mjs b $B & node tools/see.mjs r $R & wait
for n in b r; do ffmpeg -v error -y -framerate 1 -start_number 1 -i tools/out/$n-%d.png -frames:v 1 -vf "crop=1200:720:400:180,scale=860:-1,tile=2x4" tools/out/sheet-$n.png; done
