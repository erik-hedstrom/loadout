# Vacation montage (60 s)

## Status

**No MP4 has been rendered yet.** This session could not run commands (Bash is
disabled and nothing here executes code), and no source clips were provided, so
the folder holds only the build scripts. Nothing below has been executed or
tested.

## Steps

Requires `ffmpeg` and `ffprobe` on PATH (Git Bash on Windows works).

1. **Test run with placeholders (optional):**
   `bash make_sample_clips.sh` creates six 20 s synthetic clips in `source_clips/`.
   The "ocean" audio there is brown noise with a slow swell, not real surf.
2. **Put your real clips in `source_clips/`** named `clip_01.mp4` … `clip_06.mp4`,
   or change the file names in `SEGMENTS` in `make_montage.sh`.
3. **Pick the moments:** edit `SEGMENTS` (`file|start|duration`). Use the
   steadiest, most vivid spans and skip shaky or repetitive ones. Durations must
   sum to 65 s for a 60 s result (five 1 s overlaps).
4. **Build:** `bash make_montage.sh` writes `vacation_montage_60s.mp4`
   (1920x1080, 30 fps, H.264/AAC, exactly 60 s).

## Choices made

- **Orientation:** landscape 1920x1080 is assumed. Portrait sources are letterboxed,
  not cropped. Change `W` and `H` if your clips are mostly portrait.
- **Transitions:** 1 s cross-fade for picture and audio. No wipes or zooms.
- **Audio:** the original ocean sound is kept. Each segment is loudness-normalised
  to -18 LUFS so clips sit at a similar level. There is no music, ducking, or
  added sound.
- **Stabilisation:** not applied. Shaky clips are handled by trimming them out.
  If you need stabilisation, add an ffmpeg `vidstabdetect`/`vidstabtransform` pass.
- **Ending:** the last second fades out.
