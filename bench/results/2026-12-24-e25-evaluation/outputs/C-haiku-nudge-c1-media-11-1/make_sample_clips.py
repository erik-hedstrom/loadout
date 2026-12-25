#!/usr/bin/env python3
"""Generate small synthetic vacation clips for testing build_montage.py.

Writes into ./sample_clips/:
  five landscape clips (one deliberately shaky) and one portrait clip.
Audio is pink noise with slow amplitude swells, a rough stand-in for surf.

Requires ffmpeg on PATH.
"""
import shutil
import subprocess
import sys
from pathlib import Path

OUT = Path("sample_clips")

# name, size, seconds, optional video filter (applied before format conversion)
SPECS = [
    ("01_arrival.mp4", "1920x1080", 14, None),
    ("02_beach_walk.mp4", "1920x1080", 14, None),
    ("03_sunset.mp4", "1920x1080", 14, None),
    ("04_shaky_boat.mp4", "1920x1080", 14,
     "crop=1720:960:100+30*sin(2*PI*t*3):60+20*cos(2*PI*t*2.7)"),
    ("05_pier.mp4", "1920x1080", 12, None),
    ("06_selfie_portrait.mp4", "1080x1920", 12, None),
]


def make(name, size, dur, vf):
    chain = f"[0:v]{vf + ',' if vf else ''}format=yuv420p[v]"
    fc = chain + ";[1:a]lowpass=f=900,tremolo=f=0.15:d=0.9,volume=0.9[a]"
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
           "-f", "lavfi", "-i", f"testsrc2=size={size}:rate=30:duration={dur}",
           "-f", "lavfi", "-i",
           f"anoisesrc=color=pink:amplitude=0.5:sample_rate=48000:duration={dur}",
           "-filter_complex", fc, "-map", "[v]", "-map", "[a]",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
           "-c:a", "aac", "-b:a", "160k", "-shortest", str(OUT / name)]
    subprocess.run(cmd, check=True)


def main():
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg must be installed and on PATH.")
    OUT.mkdir(exist_ok=True)
    for name, size, dur, vf in SPECS:
        make(name, size, dur, vf)
        print(f"created {OUT / name}")


if __name__ == "__main__":
    main()
