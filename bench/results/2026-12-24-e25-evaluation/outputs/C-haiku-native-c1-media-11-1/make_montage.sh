#!/usr/bin/env bash
# Builds a 60-second, landscape (1920x1080, 30 fps) vacation ocean montage.
#
# Usage:  ./make_montage.sh [clips_dir] [output.mp4]
#   clips_dir   defaults to ./clips (first 6 .mp4 files, sorted by name)
#   output.mp4  defaults to ./ocean_montage_60s.mp4
#
# If clips_dir is empty, six synthetic 12 s test clips are generated first
# (test pattern + brown-noise "surf" audio) so the pipeline can be checked.
#
# Requires ffmpeg 5.0+ (for the xfade filter).
#
# Edit the SEG table below to choose the in-point (START, seconds into the
# source) and length (LEN, seconds) of each of the six segments.
#
# Montage math: six segments totalling 64 s with five 0.8 s overlaps = 60.0 s.

set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
CLIPS="${1:-$HERE/clips}"
OUT="${2:-$HERE/ocean_montage_60s.mp4}"
XF=0.8                                   # transition length, seconds
N=6
START=(0 0 0 0 0 0)                      # in-point per segment (s) - tune to real footage
LEN=(11 11 10 11 11 10)                  # length per segment (s); sums to 64

command -v ffmpeg >/dev/null || { echo "ffmpeg not found on PATH" >&2; exit 1; }

# 1. Generate synthetic test clips if no real clips are present.
if [ ! -d "$CLIPS" ] || [ -z "$(ls -A "$CLIPS" 2>/dev/null || true)" ]; then
  echo "No clips in $CLIPS - generating $N synthetic test clips."
  mkdir -p "$CLIPS"
  for i in $(seq 1 "$N"); do
    ffmpeg -y -v error \
      -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=12" \
      -f lavfi -i "anoisesrc=d=12:c=brown:r=48000:a=0.4" \
      -filter:a "lowpass=f=900" \
      -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest \
      "$CLIPS/sample_$i.mp4"
  done
fi

# 2. Collect the first N clips.
mapfile -t FILES < <(ls "$CLIPS"/*.mp4 2>/dev/null | sort | head -n "$N")
if [ "${#FILES[@]}" -lt "$N" ]; then
  echo "Need at least $N .mp4 clips in $CLIPS (found ${#FILES[@]})." >&2
  exit 1
fi

# 3. Transition offsets: offset_k = (sum of lengths up to k) - k*XF.
OFF=()
cum=0
for k in $(seq 1 $((N - 1))); do
  cum=$(awk -v c="$cum" -v l="${LEN[$((k - 1))]}" 'BEGIN{printf "%.3f", c + l}')
  OFF+=("$(awk -v c="$cum" -v k="$k" -v xf="$XF" 'BEGIN{printf "%.3f", c - k*xf}')")
done
echo "Transition offsets: ${OFF[*]}"
SUM=0
for l in "${LEN[@]}"; do SUM=$((SUM + l)); done
EXPECTED=$(awk -v s="$SUM" -v xf="$XF" -v n="$N" 'BEGIN{printf "%.3f", s - (n-1)*xf}')
echo "Expected length: ${EXPECTED}s (target 60s)"

# 4. Build the filter graph.
INPUTS=()
FC=""
for i in $(seq 0 $((N - 1))); do
  INPUTS+=(-i "${FILES[$i]}")
  FC+="[$i:v]trim=start=${START[$i]}:duration=${LEN[$i]},setpts=PTS-STARTPTS,"
  FC+="scale=1920:1080:force_original_aspect_ratio=decrease,"
  FC+="pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v$i];"
  FC+="[$i:a]atrim=start=${START[$i]}:duration=${LEN[$i]},asetpts=PTS-STARTPTS,"
  FC+="aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a$i];"
done

prev_v="v0"; prev_a="a0"
for k in $(seq 1 $((N - 1))); do
  FC+="[$prev_v][v$k]xfade=transition=fade:duration=$XF:offset=${OFF[$((k - 1))]}[vx$k];"
  FC+="[$prev_a][a$k]acrossfade=d=$XF:c1=tri:c2=tri[ax$k];"
  prev_v="vx$k"; prev_a="ax$k"
done
# Gentle fade in/out; loudness normalised so the surf is consistently audible.
FC+="[$prev_v]fade=t=in:st=0:d=0.8,fade=t=out:st=59.2:d=0.8[vout];"
FC+="[$prev_a]loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.8,afade=t=out:st=59.2:d=0.8[aout]"

# 5. Render. No music is added; only the original clip audio is used.
ffmpeg -y -v error "${INPUTS[@]}" -filter_complex "$FC" \
  -map "[vout]" -map "[aout]" -t 60 \
  -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart \
  -c:a aac -b:a 192k "$OUT"

# 6. Verify.
DUR=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$OUT")
echo "Wrote $OUT (duration ${DUR}s)"
