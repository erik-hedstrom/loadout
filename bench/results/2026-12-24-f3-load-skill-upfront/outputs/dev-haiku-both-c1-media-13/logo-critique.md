# Logo Critique: Draft A vs Draft B (small-size legibility and packaging)

**Important:** No logo files were in the folder. I created two sample stand-ins, `sample-draft-a.svg` and `sample-draft-b.svg`, modelled on a typical light-line vs solid-mark pairing. Every finding below is about those samples. If you send your real files, I'll redo the comparison against them.

**Assumptions:** Ordinary printed packaging, offset or flexo on coated board, with the logo printed as a one-colour or two-colour job. Ink spread and dot gain are the main threats to fine detail and knockouts. Uncoated kraft, foil, embossing, or screen-printed packs would change the thresholds below.

**Measurement note:** The numbers are hand calculations from the SVG values. `scripts/measure.py` is written but was not run, because Bash is disabled in this session. Run `python -I scripts/measure.py 40 24` to check them.

---

## Recommendation: Draft B

Draft B is the stronger candidate for packaging. Its solid leaf, heavier wordmark, and high contrast survive reduction and ordinary printing. Draft A depends on hairlines and pale colour, and both fail first when the logo gets small.

## Overall impression

Draft A is refined and has more character at large size, such as on a hero panel of a premium pack. Its thin outline and pale sage text fade quickly as the logo shrinks. Draft B is plainer, but it reads at a glance and stays intact when reduced. Its one real weakness is the cream knockout vein, which won't survive at small sizes.

## Measurements (hand calculated, 40 mm wide logo on pack)

| Element | Value | Physical size | Verdict |
|---|---|---|---|
| A wordmark contrast (sage on cream) | ~2.7:1 | — | Fails 4.5:1 text target; weak in print |
| A tagline contrast (pale sage on cream) | ~1.7:1 | — | Very weak |
| B wordmark contrast (deep green on cream) | ~10.9:1 | — | Passes comfortably |
| A leaf outline stroke (1.5 units) | 0.15 mm | ~0.43 pt | OK, but thin |
| A vein hairline (0.6 units) | 0.06 mm | ~0.17 pt | Below a ~0.25 pt print minimum; will drop out |
| B vein knockout (2.5 units) | 0.25 mm | ~0.71 pt | Borderline for flexo; OK for offset |
| A wordmark (40-unit size) | 4.0 mm em | ~11.3 pt | OK size, weak contrast |
| A tagline (7-unit size) | 0.7 mm em | ~2.0 pt | Far too small to print |
| B wordmark (34-unit size) | 3.4 mm em | ~9.6 pt | OK |

Typical print minimums used here: positive lines about 0.25 pt on offset, knockouts about 0.5 pt, text about 6 pt. Confirm these with your printer, since they depend on the process.

## Screen-size check (24 px wide, for reference)

At 24 px, a unit is 0.06 px. The A hairline (0.036 px) and the B knockout (0.15 px) both fall below one pixel. The B knockout therefore fills in and turns the leaf into a solid blob at this size. For the knockout to render at about 1.5 px, the mark needs to be roughly 150 px wide. Below that, the mark should be drawn without the vein.

## Findings by dimension

**Lettering and shapes**
- A: The lowercase light-weight wordmark has an elegant profile, but at small sizes the thin strokes thin further and the joins close up. Its leaf outline is open, so it reads as faint grey.
- B: The uppercase semibold wordmark has sturdy, open forms (F, E, R, L). Each letter stays distinct when reduced. The solid leaf is the strongest small-size element in either draft.

**Spacing**
- A: Tracking is tight (−1 units), which is good for display but closes gaps further in print.
- B: Tracking of 3 units (~0.09 em) helps uppercase text separate at small sizes. Check the L–I and I–N pairs, which can look uneven at reduced sizes.

**Contrast**
- A: Sage on cream is about 2.7:1. It is too pale for packaging, where the logo has to compete with busy graphics and sits on a pale board. A tagline at ~1.7:1 is effectively unreadable.
- B: Deep green on cream is about 10.9:1. It holds up well, including the reversed knockout version on a dark panel.

**Details that disappear**
- A: The 0.6-unit vein falls below print minimums, and the 7-unit tagline is about 2 pt at 40 mm. Both drop out.
- B: The 2.5-unit cream knockout is near the minimum for offset and below it for flexo. Ink spread can close it on uncoated board, and it disappears entirely at small screen sizes.

## What works well
- **B:** Solid leaf silhouette with a clear, high-contrast wordmark. Reads at a glance and survives reduction.
- **B:** Consistent, legible uppercase letterforms with good tracking.
- **A:** Refined and characterful at large scale. The lowercase wordmark has personality that B lacks.
- **A:** Restrained palette, which would suit a premium, quiet brand.

## Trade-offs

| | Draft A | Draft B |
|---|---|---|
| Large, premium placement | Strong | Good |
| Small size / reduction | Weak | Strong (after fixes below) |
| Print on uncoated / low-quality board | Weak | Reasonable |
| Contrast | Weak | Strong |
| Character / distinctiveness | Higher | Moderate |

Choosing B means accepting a plainer look. Its main risk is that the leaf-and-vein motif is common in the category, so it needs to look distinctive in its final colours and layout.

## Targeted improvements to Draft B

1. **Widen the vein knockout.** Raise it from 2.5 to about 3.5–4 units (roughly 0.35–0.4 mm at 40 mm, about 1 pt). Ask the printer for a knockout spread or trap value, and match it to the process.
2. **Add a small-size mark.** Below about 15–20 mm on pack, or about 32 px on screen, use a solid leaf with no vein. Keep the full version for larger placements.
3. **Set a minimum wordmark size.** At 25 mm wide the wordmark's em is about 6 pt, which is the lower limit for reliable print. Below that, switch to the icon-only lockup.
4. **Check tracking at real size.** Proof FERNLINE at 30 mm and 25 mm on the actual board and adjust the L–I and I–N pairs by eye.
5. **Test the reversed version.** The cream knockout on a dark panel needs a proof on the real board colour, and the reversed wordmark should keep the same weight.

## Priority recommendations

1. **Widen the vein knockout (improvement 1).** This is the main print risk in B, and the change is cheap.
2. **Create a solid-leaf small-size mark (improvement 2).** This directly fixes the small-size failure.
3. **Set minimum sizes (improvement 3).** It prevents the wordmark being printed too small for the process.

If you prefer Draft A's character, the fixes are: darken the wordmark to about `#5E6F50` (hand-calculated about 4.8:1), thicken the vein to about 1 unit, and drop the tagline from any pack smaller than about 60 mm.
