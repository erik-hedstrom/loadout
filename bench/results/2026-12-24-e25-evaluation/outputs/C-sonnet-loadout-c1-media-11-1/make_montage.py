"""Build a 60-second vacation montage that keeps the original sound.

  python make_montage.py            uses the videos in .\\clips      -> montage.mp4
  python make_montage.py --demo     makes test clips first          -> montage_sample.mp4

Needs Python 3.8+ and ffmpeg/ffprobe on PATH. No music is added.
"""
import json
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
FPS, RATE = 30, 48000
TOTAL = 60 * FPS          # finished length, in frames
FADE = 1 * FPS            # dissolve between shots
MIN_LEN = 3 * FPS         # shortest shot
EDGE = 0.3                # seconds dropped at each end (button-press wobble)
MAX_CLIPS = 12
VIDEO_TYPES = {".mp4", ".mov", ".m4v", ".mkv", ".avi", ".mts", ".webm", ".3gp"}


def run(args, **kw):
    p = subprocess.run([str(a) for a in args], capture_output=True, **kw)
    if p.returncode:
        sys.exit("Command failed:\n" + p.stderr.decode(errors="replace")[-3000:])
    return p


def ff(*args, level="error"):
    return run(["ffmpeg", "-hide_banner", "-nostdin", "-y", "-v", level, *args])


def probe(path):
    out = run(["ffprobe", "-v", "error", "-show_streams", "-show_format",
               "-of", "json", path]).stdout
    info = json.loads(out)
    video = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    if video is None:
        return None
    w, h = video["width"], video["height"]
    sar = video.get("sample_aspect_ratio", "1:1")
    if re.fullmatch(r"[1-9]\d*:[1-9]\d*", sar):
        num, den = map(int, sar.split(":"))
        w = w * num / den
    rotation = video.get("tags", {}).get("rotate", 0)
    for side in video.get("side_data_list", []):
        rotation = side.get("rotation", rotation)
    if round(float(rotation)) % 180:
        w, h = h, w
    return {
        "path": path,
        "duration": float(info["format"]["duration"]),
        "portrait": h > w,
        "audio": any(s["codec_type"] == "audio" for s in info["streams"]),
        "hdr": video.get("color_transfer") in ("smpte2084", "arib-std-b67"),
        "created": info["format"].get("tags", {}).get("creation_time", ""),
    }


def analyse(path):
    """Per-sample (sharpness, motion, brightness) at 5 samples a second."""
    w, h = 64, 36
    raw = ff("-i", path, "-an", "-vf", f"fps=5,scale={w}:{h},format=gray",
             "-f", "rawvideo", "-").stdout
    rows, prev = [], None
    for i in range(0, len(raw) - w * h + 1, w * h):
        f = raw[i:i + w * h]
        sharp = sum(abs(f[j] - f[j - 1]) for j in range(1, len(f))) / len(f)
        motion = sum(map(lambda a, b: abs(a - b), f, prev)) / len(f) if prev else 0
        rows.append((sharp, motion, sum(f) / len(f)))
        prev = f
    return rows


def score(rows):
    """Higher is better: crisp, steady, sensibly exposed."""
    if not rows:
        return -1e9
    sharp = statistics.fmean(r[0] for r in rows)
    motion = [r[1] for r in rows]
    light = statistics.fmean(r[2] for r in rows)
    penalty = 20 if light < 35 or light > 225 else 0
    return sharp - statistics.fmean(motion) - 2 * statistics.pstdev(motion) - penalty


def best_window(rows, lo, hi, length):
    """Start time (s) of the best window of `length` seconds inside [lo, hi]."""
    starts = [lo]
    while starts[-1] + 0.5 + length <= hi:
        starts.append(starts[-1] + 0.5)
    return max(starts, key=lambda s: score(rows[int(s * 5):int((s + length) * 5)]))


def plan(clips):
    """Decide how many shots each clip gives and how long each one is."""
    for longest in (8 * FPS, 15 * FPS):
        usable = [int((c["duration"] - 2 * EDGE) * FPS) for c in clips]
        count = [1 if u >= MIN_LEN else 0 for u in usable]
        while True:
            need = TOTAL + max(sum(count) - 1, 0) * FADE
            if sum(min(u, k * longest) for u, k in zip(usable, count)) >= need:
                shots = []  # [clip index, part, parts, max frames]
                for i, (u, k) in enumerate(zip(usable, count)):
                    shots += [[i, p, k, min(longest, u // k)] for p in range(k)]
                if sum(s[3] for s in shots) >= need:
                    lengths, left = [0] * len(shots), need
                    order = sorted(range(len(shots)), key=lambda j: shots[j][3])
                    for n, j in enumerate(order):
                        lengths[j] = min(shots[j][3], left // (len(shots) - n))
                        left -= lengths[j]
                    if min(lengths) >= MIN_LEN:
                        return [(s[0], s[1], s[2], n) for s, n in zip(shots, lengths)]
                    return None
            spare = [(u - k * longest, i) for i, (u, k) in enumerate(zip(usable, count))
                     if k and u - k * longest > 0 and u // (k + 1) >= MIN_LEN]
            if not spare:
                break
            count[max(spare)[1]] += 1
    return None


def loudness(path, start, length):
    log = ff("-ss", start, "-t", length, "-i", path, "-vn", "-af", "volumedetect",
             "-f", "null", "-", level="info").stderr.decode(errors="replace")
    m = re.search(r"mean_volume: (-?[\d.]+) dB", log)
    return float(m.group(1)) if m else None


def render_shot(clip, start, frames, gain, size, out):
    w, h = size
    seconds = frames / FPS
    video = (
        f"[0:v:0]scale='trunc(iw*sar/2)*2':ih,setsar=1,split[a][b];"
        f"[a]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},boxblur=20:2[bg];"
        f"[b]scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2[fg];"
        f"[bg][fg]overlay=(W-w)/2:(H-h)/2,fps={FPS},format=yuv420p,"
        f"tpad=stop_mode=clone:stop_duration=1[v]"
    )
    source = ["-ss", start, "-t", seconds + 0.5, "-i", clip["path"]]
    audio_in = "0:a:0"
    if not clip["audio"]:
        source += ["-f", "lavfi", "-i", f"anullsrc=r={RATE}:cl=stereo"]
        audio_in = "1:a:0"
    audio = (f"[{audio_in}]aresample={RATE}:async=1:first_pts=0,"
             f"aformat=sample_fmts=fltp:channel_layouts=stereo,volume={gain:.2f}dB,"
             f"apad,atrim=end_sample={frames * RATE // FPS}[s]")
    ff(*source, "-filter_complex", video + ";" + audio, "-map", "[v]", "-map", "[s]",
       "-frames:v", frames, "-c:v", "libx264", "-preset", "veryfast", "-crf", 14,
       "-c:a", "pcm_s16le", out)


def join(files, lengths, out):
    args, graph = [], []
    for f in files:
        args += ["-i", f]
    for i in range(len(files)):
        graph.append(f"[{i}:v]settb=AVTB,fps={FPS}[v{i}]")
    v, a, elapsed = "v0", "0:a", lengths[0]
    for i in range(1, len(files)):
        offset = (elapsed - FADE) / FPS
        graph.append(f"[{v}][v{i}]xfade=transition=fade:duration={FADE / FPS}:offset={offset:.5f}[x{i}]")
        graph.append(f"[{a}][{i}:a]acrossfade=d={FADE / FPS}:c1=qsin:c2=qsin[y{i}]")
        v, a = f"x{i}", f"y{i}"
        elapsed += lengths[i] - FADE
    end = TOTAL / FPS - 1
    graph.append(f"[{v}]fade=t=in:d=0.8,fade=t=out:st={end}:d=1,format=yuv420p[vout]")
    graph.append(f"[{a}]afade=t=in:d=0.8,afade=t=out:st={end}:d=1,"
                 f"alimiter=limit=0.89:level=false[aout]")
    ff(*args, "-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "[aout]",
       "-c:v", "libx264", "-preset", "medium", "-crf", 19, "-r", FPS,
       "-c:a", "aac", "-b:a", "192k", "-ar", RATE, "-t", TOTAL / FPS,
       "-map_metadata", -1, "-movflags", "+faststart", out)


def make_demo(folder):
    """Synthetic stand-ins: moving test patterns with surf-like noise."""
    folder.mkdir(exist_ok=True)
    for i, seconds in enumerate([11, 9, 14, 8, 12, 10, 9, 13, 10], 1):
        size = "720x1280" if i == 4 else "1280x720"
        ff("-f", "lavfi", "-i", f"testsrc2=s={size}:r={FPS}:d={seconds}",
           "-f", "lavfi", "-i", f"anoisesrc=c=brown:r={RATE}:d={seconds}:a=0.5:seed={i}",
           "-vf", f"hue=h={i * 40}", "-af", "tremolo=f=0.15:d=0.7",
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
           folder / f"sample_{i:02d}.mp4")


def main():
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"{tool} not found. Install with: winget install Gyan.FFmpeg  (then reopen the terminal)")
    demo = "--demo" in sys.argv
    folder = HERE / ("sample_clips" if demo else "clips")
    out = HERE / ("montage_sample.mp4" if demo else "montage.mp4")
    if demo:
        make_demo(folder)
    paths = sorted(p for p in folder.glob("*") if p.suffix.lower() in VIDEO_TYPES) if folder.is_dir() else []
    if not paths:
        folder.mkdir(exist_ok=True)
        sys.exit(f"Put your vacation clips in {folder} and run this again.")

    clips = [c for c in map(probe, paths) if c]
    clips.sort(key=lambda c: (c["created"], c["path"].name))
    for c in clips:
        print("Analysing", c["path"].name)
        c["rows"] = analyse(c["path"])
        c["score"] = score(c["rows"])
        if not c["audio"]:
            print("  WARNING: no sound in this clip; its shot will be silent")
        if c["hdr"]:
            print("  WARNING: HDR footage; colours may look washed out (export an SDR copy)")

    best = sorted(clips, key=lambda c: c["score"], reverse=True)[:MAX_CLIPS]
    chosen = [c for c in clips if c in best]
    shots = plan(chosen)
    if shots is None:
        chosen, shots = clips, plan(clips)
    if shots is None:
        sys.exit("Could not fill 60 seconds: add more footage (about 70 s or more in clips "
                 "of at least 4 s), or remove some if you have dozens of very short ones.")

    portrait_time = sum(c["duration"] for c in clips if c["portrait"])
    portrait = portrait_time > sum(c["duration"] for c in clips) / 2
    size = (1080, 1920) if portrait else (1920, 1080)

    picks = []
    for index, part, parts, frames in shots:
        c = chosen[index]
        zone = (c["duration"] - 2 * EDGE) / parts
        lo = EDGE + part * zone
        start = best_window(c["rows"], lo, lo + zone, frames / FPS)
        picks.append((c, start, frames, loudness(c["path"], start, frames / FPS) if c["audio"] else None))

    levels = [p[3] for p in picks if p[3] is not None]
    target = statistics.median(levels) if levels else 0
    with tempfile.TemporaryDirectory() as tmp:
        files = []
        for n, (c, start, frames, level) in enumerate(picks):
            gain = 0 if level is None else max(-6, min(6, target - level))
            files.append(Path(tmp) / f"shot{n:02d}.mkv")
            print(f"Shot {n + 1}/{len(picks)}: {c['path'].name} from {start:.1f}s for {frames / FPS:.1f}s")
            render_shot(c, start, frames, gain, size, files[-1])
        print("Joining...")
        join(files, [p[2] for p in picks], out)

    print(f"Done: {out}  ({probe(out)['duration']:.2f} s, {size[0]}x{size[1]})")


if __name__ == "__main__":
    main()
