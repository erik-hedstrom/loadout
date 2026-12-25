# Vacation ocean montage – plan and status

## Status
**The MP4 has not been rendered.** This session has no shell (Bash is disabled), so ffmpeg cannot run and binary video can't be written with the file tools. `ocean_montage_60s.mp4` does not exist yet.

To render, run from this folder (ffmpeg 5.0+ on PATH):

    bash make_montage.sh            # uses ./clips, or makes six synthetic test clips if empty
    bash make_montage.sh "D:/Vacation/clips"   # real footage

## Source material
No clips were provided, and the `clips` folder is empty. The script generates six 12 s synthetic test clips (test pattern video, brown-noise surf audio) so the pipeline can be checked end to end. Replace them with real footage before delivery.

## Edit decisions (defaults, to be tuned on real footage)
- **Length:** 60.0 s. Six segments of 11, 11, 10, 11, 11, 10 s (64 s total) with five 0.8 s crossfades.
- **Orientation:** landscape 1920x1080, 30 fps. Portrait or other-aspect clips are letterboxed rather than cropped. Check the predominant orientation of the real clips before rendering.
- **Transitions:** 0.8 s video dissolve (`xfade fade`) and matching 0.8 s audio crossfade. Fade in and out at the start and end.
- **Audio:** only the original clip audio. No music. Loudness is normalised to −16 LUFS (`loudnorm`) with no ducking, so the waves stay clearly audible. Audio is 48 kHz stereo AAC 192 kbps.
- **Video:** H.264, CRF 20, `yuv420p`, faststart for web playback.

## Still to do with real footage
1. **Pick the strongest moments.** Edit the `START`/`LEN` arrays in `make_montage.sh`. Good candidates are wide shots of the horizon, long wave sets, and sunset or calm water. Avoid handheld or jerky sections.
2. **Trim shaky footage.** Keep the shakiest clips out of the cut. If a shaky clip is essential, stabilise it first (for example, `vidstab`) before adding it to the montage.
3. **Order for flow.** Suggested arc: wide establishing shot → waves close-up → mid-length calm water → one peak moment → wide sunset-style closer. Swap segments by reordering the `FILES` order or the `START`/`LEN` entries.
4. **Check the output.** Confirm the file is 60.0 s, the audio is not clipped, and the waves are audible over the transitions.

## Files
- `make_montage.sh` – build script (test-clip generation, transitions, audio normalisation, render, duration check)
- `MONTAGE_PLAN.md` – this file
- `ocean_montage_60s.mp4` – **not yet created** (see Status)
