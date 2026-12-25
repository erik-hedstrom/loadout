#!/usr/bin/env python3
"""Gently warm a portrait and reduce glare on glasses.

Usage:
    python portrait_warm_deglare.py INPUT OUTPUT [--mask glasses_mask.png]
                                    [--warmth 0.06] [--glare 0.5]

    INPUT / OUTPUT   Any image Pillow can read/write (JPEG, PNG, TIFF...).
                     OUTPUT keeps the input's width, height and format.
    --mask           Optional grayscale PNG the same size as the photo:
                     white = glasses area (effects applied),
                     black = everything else (left untouched).
                     Strongly recommended, so skin and eyes are not touched
                     by the glare correction.
    --warmth         0.0-0.15. Default 0.06 (subtle). Applied mainly to
                     midtones; shadows and near-white highlights get less.
    --glare          0.0-1.0. Default 0.5. Strength of glare reduction.
                     Only very bright, nearly colourless pixels are treated
                     as glare, and they are blended toward the surrounding
                     non-glare tones.

Requires: pip install pillow numpy scipy
"""
import argparse
import sys

import numpy as np
from PIL import Image
from scipy import ndimage


def apply_warmth(rgb, amount):
    """Shift the white balance slightly toward warm, weighted to midtones."""
    if amount <= 0:
        return rgb
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    # 1 at 50% grey, 0 at pure black and pure white.
    midtone = np.clip(4.0 * lum * (1.0 - lum), 0.0, 1.0)[..., None]
    gain_r = 1.0 + amount * 0.8 * midtone
    gain_b = 1.0 - amount * 0.8 * midtone
    out = rgb.copy()
    out[..., 0] *= gain_r[..., 0]
    out[..., 2] *= gain_b[..., 0]
    return out


def reduce_glare(rgb, strength):
    """Blend very bright, nearly colourless pixels toward nearby non-glare tones."""
    if strength <= 0:
        return rgb
    maxc = rgb.max(axis=2)
    minc = rgb.min(axis=2)
    sat = (maxc - minc) / np.maximum(maxc, 1e-4)

    # Glare: high brightness AND low saturation.
    # Starts at 0.90 and is full at 0.97, so sclera (eye whites) at
    # typical 0.80-0.90 values is mostly left alone. Use the mask to be safe.
    bright = np.clip((maxc - 0.90) / 0.07, 0.0, 1.0)
    neutral = np.clip((0.20 - sat) / 0.12, 0.0, 1.0)
    spec = bright * neutral
    if spec.max() <= 0:
        return rgb

    # Grow the glare region slightly so its edges are also corrected.
    spec = ndimage.grey_dilation(spec, size=(5, 5))

    # Replacement colour: a blur of the image with glare pixels excluded
    # (normalised convolution), so highlights are filled with surrounding tones.
    keep = 1.0 - spec
    num = ndimage.gaussian_filter(rgb * keep[..., None], sigma=(6, 6, 0))
    den = ndimage.gaussian_filter(keep, sigma=6)
    fill = num / np.maximum(den, 1e-3)[..., None]

    weight = ndimage.gaussian_filter(spec, sigma=1.5)
    weight = np.clip(weight * strength, 0.0, 0.8)[..., None]  # keep some highlight
    return rgb * (1.0 - weight) + fill * weight


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--mask", default=None)
    parser.add_argument("--warmth", type=float, default=0.06)
    parser.add_argument("--glare", type=float, default=0.5)
    args = parser.parse_args()

    if not (0.0 <= args.warmth <= 0.15):
        sys.exit("--warmth must be between 0.0 and 0.15")
    if not (0.0 <= args.glare <= 1.0):
        sys.exit("--glare must be between 0.0 and 1.0")

    src = Image.open(args.input)
    src_format = src.format
    exif = src.info.get("exif")
    icc = src.info.get("icc_profile")
    size = src.size
    rgb8 = src.convert("RGB")
    arr = np.asarray(rgb8, dtype=np.float32) / 255.0

    # Start from the original; the edits below only change colour/brightness.
    out = apply_warmth(arr, args.warmth)
    glare_fixed = reduce_glare(out, args.glare)

    if args.mask:
        mask = Image.open(args.mask).convert("L")
        if mask.size != size:
            mask = mask.resize(size, Image.BILINEAR)
        m = np.asarray(mask, dtype=np.float32)[..., None] / 255.0
        # Limit the glare correction to the masked region only.
        out = out * (1.0 - m) + glare_fixed * m
    else:
        out = glare_fixed

    out8 = np.clip(np.rint(out * 255.0), 0, 255).astype(np.uint8)
    result = Image.fromarray(out8, mode="RGB")

    save_kwargs = {}
    if exif:
        save_kwargs["exif"] = exif
    if icc:
        save_kwargs["icc_profile"] = icc

    fmt = (src_format or "PNG").upper()
    if fmt in ("JPEG", "JPG"):
        save_kwargs.update(quality=95, subsampling=0)
        result.save(args.output, "JPEG", **save_kwargs)
    elif fmt == "PNG":
        result.save(args.output, "PNG", **save_kwargs)
    else:
        result.save(args.output, fmt, **save_kwargs)

    print(f"Saved {args.output} ({result.size[0]}x{result.size[1]}, {fmt})")


if __name__ == "__main__":
    main()
