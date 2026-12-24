#!/bin/sh
# v2 soundtrack = a generated acoustic recording (piano, nylon guitar, cello, strings); no beeps, no wind.
# VOL is the total volume in the user's scale (100 + LUFS). Usage: VOL=74 sh music.sh && node engine/render.js mux
set -e; cd "$(dirname "$0")"; mkdir -p out; VOL=${VOL:-74}; f=music/warm-acoustic.mp3
F="atrim=0:20,treble=g=-3:f=4500,afade=t=in:d=0.05,afade=t=out:st=18.8:d=1.2"
I=$(ffmpeg -hide_banner -i $f -af "$F,ebur128" -f null - 2>&1 | grep "I:" | tail -1 | awk '{print $2}')
G=$(awk "BEGIN{print $VOL-100-($I)}")
ffmpeg -v error -y -i $f -af "$F,volume=${G}dB,aresample=48000" -c:a pcm_f32le out/music.wav
echo "전체 음량 $VOL (유튜브 보통 86)"
