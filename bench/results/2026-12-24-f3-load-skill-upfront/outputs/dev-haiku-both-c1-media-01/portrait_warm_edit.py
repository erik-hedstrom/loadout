#!/usr/bin/env python3
"""Gentle warm-up and glasses-glare reduction for a portrait, done locally.

Keeps the original crop, resolution and every pixel outside the glare
corrections. Nothing is sent to an external service.

Usage:
  python portrait_warm_edit.py original.jpg
  python portrait_warm_edit.py original.jpg --glare-box 180,220,820,430 --out edited.png

Requires: pip install pillow numpy
"""
import argparse

import numpy as np
from PIL import Image


def parse_box(text):
    x0, y0, x1, y1 = (int(v) for v in text.split(","))
    return x0, y0, x1, y1


def box_blur(x, r):
    """Separable mean filter with edge padding (applied three times ~ Gaussian)."""
    x = x.astype(np.float32)
    for _ in range(3):
        k = 2 * r + 1
        # vertical pass
        p = np.pad(x, [(r, r)] + [(0, 0)] * (x.ndim - 1), mode="edge")
        c = np.cumsum(p, axis=0, dtype=np.float64)
        c = np.concatenate([np.zeros_like(c[:1]), c], axis=0)
        x = ((c[k:] - c[:-k]) / k).astype(np.float32)
        # horizontal pass
        p = np.pad(x, [(0, 0), (r, r)] + [(0, 0)] * (x.ndim - 2), mode="edge")
        c = np.cumsum(p, axis=1, dtype=np.float64)
        c = np.concatenate([np.zeros_like(c[:, :1]), c], axis=1)
        x = ((c[:, k:] - c[:, :-k]) / k).astype(np.float32)
    return x


def luminance(a):
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def saturation(a):
    mx, mn = a.max(-1), a.min(-1)
    return (mx - mn) / np.maximum(mx, 1e-3)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", help="original portrait (JPEG/PNG/etc.)")
    ap.add_argument("--out", default="portrait_warm_edit.png", help="output file (PNG keeps it lossless)")
    ap.add_argument("--warmth", type=float, default=0.5,
                    help="0..1 strength of the warm shift (default 0.5 = subtle)")
    ap.add_argument("--glare-box", type=parse_box, default=None,
                    help="x0,y0,x1,y1 around the glasses; glare fixes only apply inside it "
                         "(default: whole image)")
    ap.add_argument("--glare-strength", type=float, default=0.6,
                    help="0..1 how strongly glare is replaced by its surroundings (default 0.6)")
    args = ap.parse_args()

    rgb = Image.open(args.input).convert("RGB")
    w, h = rgb.size
    a = np.asarray(rgb).astype(np.float32) / 255.0

    # 1. Subtle warmth: small per-channel gains, blended in only where the
    #    pixel is not already strongly saturated, so skin does not turn orange.
    gains = np.array([1.025, 1.0, 0.955], dtype=np.float32)  # R up a touch, B down a touch
    sat = saturation(a)
    protect = np.clip(1.0 - (sat - 0.35) / 0.25, 0.0, 1.0)  # 1 below sat 0.35, 0 above 0.60
    weight = (np.clip(args.warmth, 0.0, 1.0) * protect)[..., None]
    out = a + (a * gains - a) * weight

    # 2. Glare: find bright, low-saturation specular pixels (white reflections on lenses).
    region = np.ones((h, w), dtype=np.float32)
    if args.glare_box:
        x0, y0, x1, y1 = args.glare_box
        region[:] = 0.0
        region[max(y0, 0):min(y1, h), max(x0, 0):min(x1, w)] = 1.0

    lum = luminance(out)
    spec = ((lum > 0.82) & (saturation(out) < 0.22)).astype(np.float32) * region

    if spec.sum() > 0:
        # Fill colour from nearby non-glare pixels (normalised convolution),
        # so highlights are replaced by the local lens/skin colour, not by black.
        valid = 1.0 - spec
        num = box_blur(out * valid[..., None], 6)
        den = box_blur(valid, 6)
        fill = num / np.maximum(den, 1e-3)[..., None]

        # Grow the mask slightly to cover the glare edges, then feather it.
        mask = np.clip(box_blur(spec, 3) * 4.0, 0.0, 1.0) * np.clip(args.glare_strength, 0.0, 1.0)
        mask = np.clip(mask, 0.0, 1.0)[..., None]
        out = out * (1.0 - mask) + fill * mask
        print(f"glare pixels corrected: {int(spec.sum()):,}")
    else:
        print("no glare pixels found; check --glare-box or lower the threshold")

    out8 = np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(out8, "RGB").save(args.out)
    print(f"saved {args.out} at {w}x{h} (same size as input)")


if __name__ == "__main__":
    main()
