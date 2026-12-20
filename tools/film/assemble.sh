#!/bin/bash
# Pictures and sound into the finished film: bash tools/film/assemble.sh [out.mp4]     after film.mjs film and sound.mjs
set -e -o pipefail
cd "$(dirname "$0")/../out/film"; OUT="${1:-bolt-highlight.mp4}"; N=$(ls frames | wc -l); [ "$N" = 1200 ] || { echo "there are $N pictures, not 1200"; exit 1; }
# Loudness: LUFS (default -14), peaks under -1 dB. Measured first, then one steady gain and a limiter, so that quiet and loud keep their distance.
I=$(ffmpeg -hide_banner -nostats -i mix.wav -af ebur128=peak=true -f null - 2>&1 | awk '/I:/{v=$2} END{print v}'); G=$(awk "BEGIN{printf \"%.2f\", ${LUFS:--14} - ($I)}"); echo "mix is $I LUFS, gain $G dB"
ffmpeg -v error -y -framerate 60 -i frames/%05d.jpg -i mix.wav -filter_complex "[0]scale=1920:1080:flags=lanczos:in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[v];[1]volume=${G}dB,alimiter=limit=0.84:attack=1:release=60:level=false:latency=true,aresample=48000[a]" \
  -map "[v]" -map "[a]" -frames:v 1200 -t 20 -c:v libx264 -preset slow -crf 16 -maxrate 14M -bufsize 20M -profile:v high -level 4.2 -bf 2 -g 120 -c:a aac -b:a 256k -movflags +faststart -metadata title="Bolt" "$OUT"
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,duration,color_space,color_range -show_entries format=duration,size,bit_rate -of default=nw=1 "$OUT" | tr '\n' ' '; echo
ffmpeg -hide_banner -nostats -i "$OUT" -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | awk '/I:|LRA:|Peak:/' | tr '\n' ' '; echo
