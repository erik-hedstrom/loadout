"""Measure contrast and physical/pixel sizes for the two sample logo drafts.

Usage: python -I measure.py [pack_width_mm] [display_width_px]
"""
import sys

BG = "#F4F1EA"
PT_PER_MM = 72 / 25.4


def lum(hex_color):
    h = hex_color.lstrip("#")
    channels = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]

    def lin(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (lin(c) for c in channels)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(fg, bg):
    hi, lo = sorted([lum(fg), lum(bg)], reverse=True)
    return (hi + 0.05) / (lo + 0.05)


# (name, colour, background, minimum-for-print note)
CONTRAST_PAIRS = [
    ("A wordmark (sage on cream)", "#8A9A7B", BG),
    ("A tagline (pale sage on cream)", "#B5BCA8", BG),
    ("B wordmark (deep green on cream)", "#1F3A2E", BG),
    ("B vein knockout (cream on deep green)", BG, "#1F3A2E"),
]

# (name, size in viewBox units). Viewbox is 400 units wide.
VIEWBOX = 400.0
FEATURES = [
    ("A leaf outline stroke", 1.5),
    ("A vein hairline", 0.6),
    ("B vein knockout", 2.5),
    ("A wordmark font size (em)", 40),
    ("A tagline font size (em)", 7),
    ("B wordmark font size (em)", 34),
]

# Typical minimums (confirm with the printer; these vary by process/substrate):
#   positive line ~0.25 pt (offset, coated); knocked-out/reversed lines ~0.5 pt+;
#   body-ish text ~6 pt minimum for light weights, ~5-6 pt for bold sans.
MIN_LINE_PT = 0.25
MIN_KNOCKOUT_PT = 0.5
MIN_TEXT_PT = 6.0


def main():
    pack_mm = float(sys.argv[1]) if len(sys.argv) > 1 else 40.0
    display_px = float(sys.argv[2]) if len(sys.argv) > 2 else 24.0

    print("=== Contrast (WCAG ratio; 4.5:1 is the usual text target) ===")
    for name, fg, bg in CONTRAST_PAIRS:
        print(f"{name}: {contrast(fg, bg):.2f}:1")

    print()
    print(f"=== Print size: logo {pack_mm} mm wide on pack ===")
    for name, units in FEATURES:
        mm = units / VIEWBOX * pack_mm
        pt = mm * PT_PER_MM
        if "font" in name:
            flag = "OK" if pt >= MIN_TEXT_PT else "TOO SMALL for print"
        elif "knockout" in name or "hairline" in name:
            flag = "OK" if pt >= MIN_KNOCKOUT_PT else "RISKY (fills in / drops out)"
        else:
            flag = "OK" if pt >= MIN_LINE_PT else "RISKY"
        print(f"{name}: {units} units = {mm:.3f} mm = {pt:.2f} pt -> {flag}")

    print()
    print(f"=== Screen size: logo {display_px} px wide ===")
    for name, units in FEATURES:
        px = units / VIEWBOX * display_px
        flag = "sub-pixel (will vanish or antialias to grey)" if px < 1 else "at least 1 px"
        print(f"{name}: {px:.2f} px -> {flag}")


if __name__ == "__main__":
    main()
