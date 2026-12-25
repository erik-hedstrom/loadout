#!/usr/bin/env python3
"""Build a 60-second vacation montage with the original sound. Needs ffmpeg and ffprobe on PATH.

  python make_montage.py --samples          test run on generated sample clips
  python make_montage.py                    uses the videos in .\\clips
  python make_montage.py --cuts cuts.csv    re-render after editing the cut list
"""
import argparse, csv, json, re, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
FPS = 30
TOTAL = 60 * FPS        # frames
FADE = FPS              # 1 s dissolve / audio crossfade
MIN_SRC = 3.0           # ignore clips shorter than this (seconds)
EXTS = {".mp4", ".mov", ".m4v", ".avi", ".mkv", ".mts", ".3gp"}


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode:
        sys.exit(f"Command failed: {' '.join(map(str, cmd))}\n{p.stderr[-3000:]}")
    return p


def ff(*args):
    return run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *map(str, args)])


def probe(path):
    info = json.loads(run(["ffprobe", "-v", "error", "-show_streams", "-show_format",
                           "-of", "json", str(path)]).stdout)
    v = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    if not v:
        return None
    w, h = v["width"], v["height"]
    rot = next((d["rotation"] for d in v.get("side_data_list", []) if "rotation" in d), 0)
    if abs(int(rot)) % 180 == 90:
        w, h = h, w
    return {
        "path": path, "w": w, "h": h,
        "dur": float(info["format"]["duration"]),
        "audio": any(s["codec_type"] == "audio" for s in info["streams"]),
        "time": info["format"].get("tags", {}).get("creation_time", ""),
    }


def make_samples(folder):
    folder.mkdir(exist_ok=True)
    specs = [("1280x720", 16), ("1280x720", 22), ("720x1280", 12),
             ("1280x720", 14), ("1280x720", 18), ("1280x720", 11)]
    for i, (size, dur) in enumerate(specs):
        waves = f"volume='0.25+0.75*pow(sin(PI*t/{5 + i % 3}),2)':eval=frame"
        ff("-f", "lavfi", "-i", f"testsrc2=size={size}:rate={FPS}:duration={dur}",
           "-f", "lavfi", "-i", f"anoisesrc=color=brown:amplitude=0.5:duration={dur}:seed={i + 1}",
           "-vf", f"hue=h={i * 55}", "-af", waves,
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
           folder / f"sample_{i + 1:02d}.mp4")


def motion(path):
    """(time, frame-to-frame difference) samples: a rough stand-in for camera shake."""
    log = ff("-i", path, "-an", "-vf",
             "scale=160:-2,fps=5,signalstats,metadata=print:key=lavfi.signalstats.YDIF",
             "-f", "null", "-").stderr
    times = re.findall(r"pts_time:([\d.]+)", log)
    diffs = re.findall(r"YDIF=([\d.]+)", log)
    return [(float(t), float(d)) for t, d in zip(times, diffs)][1:]


def calmest_start(samples, lo, hi, length):
    """Start of the window in [lo, hi] with the least average motion."""
    best, best_score = lo + max(0, hi - lo - length) / 2, float("inf")
    start = lo
    while start + length <= hi + 1e-6:
        window = [d for t, d in samples if start <= t < start + length]
        if window and sum(window) / len(window) < best_score:
            best, best_score = start, sum(window) / len(window)
        start += 0.5
    return best


def auto_cuts(clips):
    clips = [c for c in clips if c["dur"] >= MIN_SRC]
    clips.sort(key=lambda c: (c["time"], c["path"].name))
    if len(clips) > 10:   # spread the picks across the whole trip
        clips = [clips[round(i * (len(clips) - 1) / 9)] for i in range(10)]
    if not clips:
        sys.exit("No usable clips (each needs to be at least 3 seconds).")

    # Use long clips more than once when there are only a few.
    count = [1] * len(clips)
    while sum(count) < 9:
        i = max(range(len(clips)), key=lambda k: clips[k]["dur"] / (count[k] + 1))
        if clips[i]["dur"] / (count[i] + 1) < 8:
            break
        count[i] += 1

    slots = []
    for c, n in zip(clips, count):
        part = c["dur"] / n
        slots += [(c, k * part, (k + 1) * part) for k in range(n)]

    need = TOTAL + (len(slots) - 1) * FADE
    caps = [int((hi - lo) * FPS) for _, lo, hi in slots]
    if sum(caps) < need:
        sys.exit(f"Not enough footage: {sum(caps) / FPS:.0f}s usable, "
                 f"about {need / FPS:.0f}s needed. Add more clips.")
    lengths = [0] * len(slots)
    left = need
    while left:           # hand out frames evenly, respecting each slot's size
        open_ = [i for i in range(len(slots)) if lengths[i] < caps[i]]
        share = max(1, left // len(open_))
        for i in open_:
            add = min(share, caps[i] - lengths[i], left)
            lengths[i] += add
            left -= add

    cache, cuts = {}, []
    for (c, lo, hi), frames in zip(slots, lengths):
        if c["path"] not in cache:
            cache[c["path"]] = motion(c["path"])
        start = calmest_start(cache[c["path"]], lo, hi, frames / FPS)
        cuts.append((c, start, frames))
    return cuts


def read_cuts(file, clips):
    by_name = {c["path"].name: c for c in clips}
    cuts = []
    with open(file, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            c = by_name.get(row["file"])
            start, frames = float(row["start"]), round(float(row["seconds"]) * FPS)
            if not c or start < 0 or frames <= 2 * FADE or start + frames / FPS > c["dur"] + 0.1:
                sys.exit(f"Bad row in cut list (unknown file, under 2s, or past the end): {row}")
            cuts.append((c, start, frames))
    total = sum(x[2] for x in cuts) - (len(cuts) - 1) * FADE
    if abs(total - TOTAL) > 2:
        sys.exit(f"Cut list runs {total / FPS:.2f}s after crossfades; it must be 60s.")
    cuts[-1] = (cuts[-1][0], cuts[-1][1], cuts[-1][2] + TOTAL - total)
    return cuts


def render_segment(clip, start, frames, W, H, out):
    secs = frames / FPS
    gain = 0.0
    if clip["audio"]:
        log = ff("-ss", start, "-t", secs, "-i", clip["path"], "-vn",
                 "-af", "volumedetect", "-f", "null", "-").stderr
        m = re.search(r"mean_volume: (-?[\d.]+) dB", log)
        if m:   # one fixed gain per segment, so the waves still swell naturally
            gain = max(-12.0, min(12.0, -23.0 - float(m.group(1))))
        source, a_in = [], "[0:a:0]"
    else:
        print(f"  warning: {clip['path'].name} has no audio; that stretch will be silent")
        source, a_in = ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"], "[1:a]"
    graph = (
        f"[0:v:0]scale=iw*sar:ih,setsar=1,split[a][b];"
        f"[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},gblur=sigma=30[bg];"
        f"[b]scale={W}:{H}:force_original_aspect_ratio=decrease:force_divisible_by=2[fg];"
        f"[bg][fg]overlay=(W-w)/2:(H-h)/2,fps={FPS},tpad=stop_mode=clone:stop_duration=1,"
        f"trim=end_frame={frames},setpts=PTS-STARTPTS,format=yuv420p[v];"
        f"{a_in}aresample=48000,aformat=channel_layouts=stereo,volume={gain:.2f}dB,"
        f"alimiter=limit=0.9:level=false,apad,atrim=end_sample={frames * 48000 // FPS},"
        f"asetpts=PTS-STARTPTS[s]"
    )
    ff("-ss", start, "-t", secs, "-i", clip["path"], *source,
       "-filter_complex", graph, "-map", "[v]", "-map", "[s]",
       "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-c:a", "pcm_s16le", out)


def join(parts, frames, out):
    inputs, graph = [], []
    for i, p in enumerate(parts):
        inputs += ["-i", p]
        graph.append(f"[{i}:v]settb=AVTB,fps={FPS}[v{i}]")
    v, a, length = "v0", "0:a", frames[0]
    for i in range(1, len(parts)):
        graph.append(f"[{v}][v{i}]xfade=transition=fade:duration={FADE / FPS}:"
                     f"offset={(length - FADE) / FPS:.6f}[x{i}]")
        graph.append(f"[{a}][{i}:a]acrossfade=d={FADE / FPS}:c1=qsin:c2=qsin[y{i}]")
        v, a, length = f"x{i}", f"y{i}", length + frames[i] - FADE
    graph.append(f"[{v}]fade=t=in:d=0.5,fade=t=out:st=59:d=1,format=yuv420p[vout]")
    graph.append(f"[{a}]afade=t=in:d=0.5,afade=t=out:st=58.5:d=1.5[aout]")
    ff(*inputs, "-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "[aout]",
       "-t", "60", "-c:v", "libx264", "-crf", "19", "-c:a", "aac", "-b:a", "192k",
       "-movflags", "+faststart", out)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--samples", action="store_true", help="generate and use sample clips")
    ap.add_argument("--cuts", type=Path, help="CSV with columns file,start,seconds")
    args = ap.parse_args()

    folder = HERE / ("sample_clips" if args.samples else "clips")
    out = HERE / ("sample_montage.mp4" if args.samples else "montage.mp4")
    if args.samples:
        make_samples(folder)
    if not folder.is_dir():
        sys.exit(f"Put your videos in {folder}")

    clips = [probe(p) for p in sorted(folder.iterdir()) if p.suffix.lower() in EXTS]
    clips = [c for c in clips if c]
    if not clips:
        sys.exit(f"No videos found in {folder}")

    portrait = sum(c["dur"] for c in clips if c["h"] > c["w"])
    W, H = (1080, 1920) if portrait > sum(c["dur"] for c in clips) / 2 else (1920, 1080)

    cuts = read_cuts(args.cuts, clips) if args.cuts else auto_cuts(clips)

    if not args.cuts:
        with open(HERE / "cuts.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["file", "start", "seconds"])
            w.writerows((c["path"].name, round(s, 2), round(n / FPS, 4)) for c, s, n in cuts)

    with tempfile.TemporaryDirectory() as tmp:
        parts = []
        for i, (clip, start, frames) in enumerate(cuts):
            print(f"[{i + 1}/{len(cuts)}] {clip['path'].name} from {start:.1f}s for {frames / FPS:.1f}s")
            parts.append(Path(tmp) / f"seg{i:02d}.mov")
            render_segment(clip, start, frames, W, H, parts[-1])
        join(parts, [c[2] for c in cuts], out)

    print(f"Wrote {out} ({W}x{H}, {probe(out)['dur']:.2f}s)")


if __name__ == "__main__":
    main()
