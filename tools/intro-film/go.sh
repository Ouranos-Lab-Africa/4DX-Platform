#!/bin/sh
# Makes the first video. Run in a working folder that holds the two fonts:  sh go.sh <folder with the acted readings>
T=$(cd "$(dirname "$0")" && pwd); cp "$T/film.html" .
python3 "$T/voice.py" "$1" && python3 "$T/music.py" || exit 1
python3 -m http.server 8099 >/dev/null 2>&1 & H=$!; sleep 1; rm -f film.done
python3 "$T/render.py" 0,1,5,6,10 > r1.log 2>&1 & A=$!; python3 "$T/render.py" 2,3,4,7,8,9,11 > r2.log 2>&1 & B=$!; wait $A $B; kill $H
for i in 0 1 2 3 4 5 6 7 8 9 10 11; do echo "file 's$i.mp4'"; done > list
ffmpeg -y -loglevel error -f concat -safe 0 -i list -c copy v.mp4 && ffmpeg -y -loglevel error -i v.mp4 -i mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 160k -movflags +faststart -shortest intro.mp4 && echo ok > film.done
