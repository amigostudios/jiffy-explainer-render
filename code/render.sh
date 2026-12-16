#!/bin/zsh
# render.sh <tall|wide> <tag> : renders the whole film as five segments side by side, then joins them. Output: renders/<tag>_<fmt>.mp4 (picture only)
cd "$(dirname "$0")/.." || exit 1
fmt=$1; tag=$2; T=$(python3 -c "import json;print(json.load(open('code/script.json'))['t'])")
b=(0 3.6 16 28 39.4 $T); mkdir -p renders/seg; : > renders/seg/${tag}_${fmt}.txt
for i in 1 2 3 4 5; do node code/capture.mjs $fmt renders/seg/${tag}_${fmt}_$i.mp4 ${b[$i]} ${b[$((i+1))]} > renders/seg/${tag}_${fmt}_$i.log 2>&1 & echo "file '${tag}_${fmt}_$i.mp4'" >> renders/seg/${tag}_${fmt}.txt; done
wait
grep -L "^done" renders/seg/${tag}_${fmt}_*.log | sed 's/^/SEGMENT FAILED: /'
ffmpeg -v error -y -f concat -safe 0 -i renders/seg/${tag}_${fmt}.txt -c copy -movflags +faststart renders/${tag}_${fmt}.mp4 && echo "joined renders/${tag}_${fmt}.mp4 $(ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 renders/${tag}_${fmt}.mp4) frames"
