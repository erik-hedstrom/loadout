#!/usr/bin/env python3
"""Assemble a relaxed ~60 second vacation montage from video clips using ffmpeg.

What it does
- Keeps the predominant orientation (duration-weighted). Clips in the other
  orientation are skipped and listed.
- Takes the middle of each clip, skipping the fumbling start and stop, so the
  sequence favours steadier footage.
- Optional --stabilize runs ffmpeg's built-in deshake filter on every clip.
- Cross-dissolves video (fade) and audio (acrossfade) between clips. Original
  sound is kept; no music is added.
- Normalises the final audio to a gentle, consistent level and fades in and out.

Requires ffmpeg and ffprobe on PATH. Standard library only.

Example:
    python build_montage.py --input-dir sample_clips --output montage.mp4
"""
import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

VIDEO_EXT = {".mp4", ".mov", ".m4v", ".mkv", ".avi"}
FPS = 30


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, check=True)


def probe(path):
    out = run(["ffprobe", "-v", "error", "-print_format", "json",
               "-show_streams", "-show_format", str(path)]).stdout
    data = json.loads(out)
    streams = data.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if v is None:
        return None
    w, h = int(v["width"]), int(v["height"])
    # ffmpeg auto-rotates decoded frames, so swap dimensions for 90/270 degree tags.
    rot = 0
    for sd in v.get("side_data_list", []):
        if "rotation" in sd:
            rot = int(sd["rotation"])
    if "rotate" in v.get("tags", {}):
        rot = int(v["tags"]["rotate"])
    if abs(rot) % 180 == 90:
        w, h = h, w
    dur = float(data.get("format", {}).get("duration") or v.get("duration") or 0)
    return {"path": path, "w": w, "h": h, "dur": dur, "has_audio": a is not None}


def allocate(avails, duration, xfade):
    """Split the target duration across clips, capping each at its available length.

    Each crossfade overlaps two clips, so the clip lengths must sum to
    duration + (n - 1) * xfade.
    """
    n = len(avails)
    remaining = duration + (n - 1) * xfade
    alloc = [0.0] * n
    idx = list(range(n))
    while idx:
        share = remaining / len(idx)
        capped = [i for i in idx if avails[i] <= share]
        if not capped:
            for i in idx:
                alloc[i] = share
            break
        for i in capped:
            alloc[i] = avails[i]
            remaining -= avails[i]
        idx = [i for i in idx if i not in capped]
    return alloc


def build_filter_graph(clips, durs, W, H, xfade, stabilize, total):
    parts = []
    n = len(clips)
    for i, (c, d) in enumerate(zip(clips, durs)):
        s = c["start"]
        vf = [f"trim=start={s:.3f}:duration={d:.3f}", "setpts=PTS-STARTPTS"]
        if stabilize:
            vf.append("deshake")
        vf += [f"scale={W}:{H}:force_original_aspect_ratio=decrease",
               f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=black",
               "setsar=1", f"fps={FPS}", "format=yuv420p"]
        parts.append(f"[{i}:v]" + ",".join(vf) + f"[v{i}]")

        if c["has_audio"]:
            af = [f"atrim=start={s:.3f}:duration={d:.3f}", "asetpts=PTS-STARTPTS",
                  "aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo"]
            parts.append(f"[{i}:a]" + ",".join(af) + f"[a{i}]")
        else:
            parts.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={d:.3f}[a{i}]")

    cur_v, cur_a, cur_len = "v0", "a0", durs[0]
    for k in range(1, n):
        off = cur_len - xfade
        parts.append(f"[{cur_v}][v{k}]xfade=transition=fade:"
                     f"duration={xfade:.3f}:offset={off:.3f}[xv{k}]")
        parts.append(f"[{cur_a}][a{k}]acrossfade=d={xfade:.3f}:c1=tri:c2=tri[xa{k}]")
        cur_v, cur_a = f"xv{k}", f"xa{k}"
        cur_len += durs[k] - xfade

    parts.append(f"[{cur_a}]loudnorm=I=-16:TP=-1.5:LRA=11,"
                 f"afade=t=in:st=0:d=1.5,"
                 f"afade=t=out:st={max(total - 2.5, 0):.3f}:d=2.5[aout]")
    parts.append(f"[{cur_v}]fade=t=in:st=0:d=1,"
                 f"fade=t=out:st={max(total - 1.5, 0):.3f}:d=1.5[vout]")
    return ";".join(parts)


def main():
    ap = argparse.ArgumentParser(description="Build a relaxed vacation montage with ffmpeg.")
    ap.add_argument("--input-dir", default=".", help="folder containing the source clips")
    ap.add_argument("--output", default="montage.mp4", help="output MP4 path")
    ap.add_argument("--duration", type=float, default=60.0, help="target length in seconds")
    ap.add_argument("--xfade", type=float, default=1.0, help="crossfade length in seconds")
    ap.add_argument("--min-clip", type=float, default=3.0,
                    help="skip clips shorter than this after trimming (seconds)")
    ap.add_argument("--stabilize", action="store_true", help="apply deshake to all clips")
    args = ap.parse_args()

    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        sys.exit("ffmpeg and ffprobe must be installed and on PATH.")

    out = Path(args.output).resolve()
    files = sorted(p for p in Path(args.input_dir).iterdir()
                   if p.is_file() and p.suffix.lower() in VIDEO_EXT and p.resolve() != out)
    if not files:
        sys.exit(f"No video clips found in {args.input_dir}. Add clips and re-run.")

    probes = []
    for f in files:
        try:
            info = probe(f)
        except (subprocess.CalledProcessError, json.JSONDecodeError, KeyError, ValueError):
            print(f"skip (unreadable): {f.name}")
            continue
        if info and info["dur"] > 0:
            probes.append(info)
        else:
            print(f"skip (no video stream): {f.name}")

    def is_land(p):
        return p["w"] >= p["h"]

    land_secs = sum(p["dur"] for p in probes if is_land(p))
    port_secs = sum(p["dur"] for p in probes if not is_land(p))
    want_land = land_secs >= port_secs
    W, H = (1920, 1080) if want_land else (1080, 1920)
    print(f"predominant orientation: {'landscape' if want_land else 'portrait'} -> {W}x{H}")

    kept = []
    for p in probes:
        if is_land(p) != want_land:
            print(f"skip (other orientation): {p['path'].name}")
            continue
        lead = min(1.0, 0.05 * p["dur"])          # drop the fumbled start
        avail = p["dur"] - lead - 0.5              # and the fumbled stop
        if avail < args.min_clip:
            print(f"skip (too short after trimming): {p['path'].name}")
            continue
        p["lead"], p["avail"] = lead, avail
        kept.append(p)
    if not kept:
        sys.exit("No clips left after orientation and length filtering.")

    durs = allocate([p["avail"] for p in kept], args.duration, args.xfade)
    for p, d in zip(kept, durs):
        # centre the chosen segment inside the usable part of the clip
        p["start"] = p["lead"] + max(0.0, (p["avail"] - d) / 2)
    total = sum(durs) - (len(kept) - 1) * args.xfade
    if total < args.duration - 0.5:
        print(f"warning: source footage only supports {total:.1f}s (target {args.duration:.0f}s)")
    if any(d < 2 * args.xfade for d in durs):
        print("warning: some clips are shorter than twice the crossfade; transitions may look rough")

    print("sequence:")
    for p, d in zip(kept, durs):
        print(f"  {p['path'].name}: {d:.1f}s from {p['start']:.1f}s")

    graph = build_filter_graph(kept, durs, W, H, args.xfade, args.stabilize, total)
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    for p in kept:
        cmd += ["-i", str(p["path"])]
    cmd += ["-filter_complex", graph, "-map", "[vout]", "-map", "[aout]",
            "-t", f"{total:.3f}",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)]
    subprocess.run(cmd, check=True)
    print(f"wrote {out} ({total:.1f}s, {W}x{H})")


if __name__ == "__main__":
    main()
