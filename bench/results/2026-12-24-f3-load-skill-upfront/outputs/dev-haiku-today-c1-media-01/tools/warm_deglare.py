"""Local portrait edit: subtle skin warmth + lens glare reduction.

Keeps the original resolution and crop. Runs entirely on this machine
(no upload). Requires: pip install pillow numpy opencv-python-headless

Usage (run with -I so no local files shadow imports):
    python -I warm_deglare.py INPUT OUTPUT [--warmth 0.5] [--glare 0.6]
        [--glasses-box x0 y0 x1 y1] [--eye-box x0 y0 x1 y1 ...]

--glasses-box : region containing the lenses (glare is only removed here)
--eye-box     : regions to leave untouched (repeat for each eye)
"""
import argparse

import cv2
import numpy as np
from PIL import Image


def skin_mask(rgb_u8):
    """Rough skin mask from YCrCb chroma ranges, feathered for smooth blending."""
    ycc = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2YCrCb)
    cr, cb = ycc[..., 1], ycc[..., 2]
    m = ((cr >= 135) & (cr <= 175) & (cb >= 85) & (cb <= 130)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    m = cv2.GaussianBlur(m, (0, 0), 6)
    return m.astype(np.float32) / 255.0


def apply_warmth(rgb_f, mask, strength):
    # Small gains: +3% red, +1% green, -4% blue at full strength.
    gains = np.array([1.0 + 0.03 * strength, 1.0 + 0.01 * strength, 1.0 - 0.04 * strength],
                     dtype=np.float32)
    warmed = np.clip(rgb_f * gains, 0.0, 1.0)
    m = mask[..., None]
    return rgb_f * (1 - m) + warmed * m


def reduce_glare(rgb_u8, strength, glasses_box, eye_boxes):
    h, w, _ = rgb_u8.shape
    x0, y0, x1, y1 = glasses_box if glasses_box else (0, 0, w, h)
    hsv = cv2.cvtColor(rgb_u8, cv2.COLOR_RGB2HSV)
    # Specular highlights: very bright and low saturation.
    spec = ((hsv[..., 2] > 235) & (hsv[..., 1] < 40)).astype(np.uint8) * 255
    roi = np.zeros((h, w), np.uint8)
    roi[y0:y1, x0:x1] = 255
    spec = cv2.bitwise_and(spec, roi)
    for ex0, ey0, ex1, ey1 in eye_boxes:
        spec[ey0:ey1, ex0:ex1] = 0  # never touch eye detail
    if spec.sum() == 0:
        return rgb_u8
    spec = cv2.dilate(spec, np.ones((5, 5), np.uint8))
    filled = cv2.inpaint(rgb_u8, spec, 5, cv2.INPAINT_TELEA)
    alpha = (spec.astype(np.float32) / 255.0 * strength)[..., None]
    out = rgb_u8.astype(np.float32) * (1 - alpha) + filled.astype(np.float32) * alpha
    return np.clip(out, 0, 255).astype(np.uint8)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("input")
    p.add_argument("output")
    p.add_argument("--warmth", type=float, default=0.5, help="0..1, default 0.5")
    p.add_argument("--glare", type=float, default=0.6, help="0..1, default 0.6")
    p.add_argument("--glasses-box", type=int, nargs=4, metavar=("X0", "Y0", "X1", "Y1"))
    p.add_argument("--eye-box", type=int, nargs=4, action="append", default=[],
                   metavar=("X0", "Y0", "X1", "Y1"))
    a = p.parse_args()

    img = Image.open(a.input).convert("RGB")
    rgb_u8 = np.array(img)
    size_in = img.size

    mask = skin_mask(rgb_u8)
    warmed = apply_warmth(rgb_u8.astype(np.float32) / 255.0, mask, a.warmth)
    rgb_u8 = (warmed * 255.0 + 0.5).astype(np.uint8)

    rgb_u8 = reduce_glare(rgb_u8, a.glare, a.glasses_box, a.eye_box)

    out = Image.fromarray(rgb_u8, "RGB")
    assert out.size == size_in, "size must match the input"
    out.save(a.output, optimize=True)
    print(f"saved {a.output} at {out.size[0]}x{out.size[1]}")


if __name__ == "__main__":
    main()
