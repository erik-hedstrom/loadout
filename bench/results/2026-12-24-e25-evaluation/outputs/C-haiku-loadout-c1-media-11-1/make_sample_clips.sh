#!/usr/bin/env bash
# make_sample_clips.sh - creates six 20 s synthetic placeholder clips (1920x1080,
# 30 fps, with a slowly swelling brown-noise "surf" track) in source_clips/.
# Use these only to test the pipeline; replace them with real footage.
# Requires ffmpeg on PATH.
set -euo pipefail

DIR="${1:-source_clips}"
mkdir -p "$DIR"

for n in 1 2 3 4 5 6; do
  ffmpeg -y \
    -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=20" \
    -f lavfi -i "anoisesrc=d=20:c=brown:a=0.4:r=48000" \
    -filter_complex "[1:a]volume=eval=frame:volume='0.5+0.5*sin(2*PI*0.12*t)'[a]" \
    -map 0:v -map "[a]" \
    -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 192k \
    "$DIR/clip_0$n.mp4"
done

echo "Sample clips written to $DIR/"
