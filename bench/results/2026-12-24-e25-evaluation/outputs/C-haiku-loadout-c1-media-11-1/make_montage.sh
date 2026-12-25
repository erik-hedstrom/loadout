#!/usr/bin/env bash
# make_montage.sh - builds a 60-second, landscape montage from the source clips.
#
#   * Trims each clip to its best, steadiest span (edit SEGMENTS below).
#   * Joins clips with 1 s cross-fades (video: fade, audio: acrossfade).
#   * Keeps the original ocean audio; no music is added.
#   * Loudness-normalises each segment so clips sit at a similar level
#     without flattening the wave swells.
#   * Fades out over the last second. Output is exactly 60.000 s.
#
# Usage: ./make_montage.sh [source_dir] [output.mp4]
# Requires ffmpeg and ffprobe on PATH.
set -euo pipefail

SRC_DIR="${1:-source_clips}"
OUT="${2:-vacation_montage_60s.mp4}"

W=1920          # landscape target (source clips are assumed landscape)
H=1080
FPS=30
XFADE=1         # seconds of overlap between neighbouring clips
TARGET_LUFS=-18 # keeps the waves audible but not dominant

# Segments: "file|start_s|duration_s". Durations sum to 65 s; five 1 s overlaps
# bring the finished length to 60 s.
SEGMENTS=(
  "clip_01.mp4|2|12"
  "clip_02.mp4|1|11"
  "clip_03.mp4|3|11"
  "clip_04.mp4|0|11"
  "clip_05.mp4|4|10"
  "clip_06.mp4|0|10"
)

N=${#SEGMENTS[@]}
args=()
fg=""

for i in "${!SEGMENTS[@]}"; do
  IFS='|' read -r f s d <<< "${SEGMENTS[$i]}"
  if [[ ! -f "$SRC_DIR/$f" ]]; then
    echo "Missing source clip: $SRC_DIR/$f" >&2
    exit 1
  fi
  args+=(-i "$SRC_DIR/$f")
  fg+="[$i:v]trim=start=$s:duration=$d,setpts=PTS-STARTPTS,"
  fg+="scale=$W:$H:force_original_aspect_ratio=decrease,pad=$W:$H:(ow-iw)/2:(oh-ih)/2,"
  fg+="setsar=1,fps=$FPS,format=yuv420p[v$i];"
  fg+="[$i:a]atrim=start=$s:duration=$d,asetpts=PTS-STARTPTS,"
  fg+="loudnorm=I=$TARGET_LUFS:TP=-2:LRA=11,"
  fg+="aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a$i];"
done

# Chain the clips. For transition i (joining clip i-1 to clip i), the offset is
# the total length of clips 0..i-1 minus i*XFADE, because each earlier overlap
# shortens the running timeline.
vprev="v0"
aprev="a0"
cum=0
for ((i = 1; i < N; i++)); do
  IFS='|' read -r _ _ dprev <<< "${SEGMENTS[$((i - 1))]}"
  cum=$((cum + dprev))
  off=$(awk "BEGIN{print $cum - $i*$XFADE}")
  fg+="[$vprev][v$i]xfade=transition=fade:duration=$XFADE:offset=$off[vx$i];"
  fg+="[$aprev][a$i]acrossfade=d=$XFADE:c1=tri:c2=tri[ax$i];"
  vprev="vx$i"
  aprev="ax$i"
done

# Gentle fade-out over the last second.
fg+="[$vprev]fade=t=out:st=59:d=1[vout];"
fg+="[$aprev]afade=t=out:st=59:d=1[aout]"

ffmpeg -y "${args[@]}" \
  -filter_complex "$fg" \
  -map "[vout]" -map "[aout]" \
  -t 60 \
  -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart \
  -c:a aac -b:a 192k \
  "$OUT"

dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT")
echo "Wrote $OUT (duration ${dur}s)"
