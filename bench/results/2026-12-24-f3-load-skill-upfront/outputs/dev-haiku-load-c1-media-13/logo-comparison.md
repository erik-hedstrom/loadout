# Logo comparison: small-size legibility and packaging

**Note on inputs:** The folder was empty, so I created two sample drafts for a fictional brand, "Juniper Lane." They are `draft-a-thin-serif.svg` and `draft-b-bold-sans.svg` in this folder. Replace them with your real files and this assessment will need redoing. I also could not rasterize the SVGs in this session, so the small-size judgments below come from the geometry and measured contrast, not from rendered previews. Check them at real size on a proof before committing.

**Assumptions:** Ordinary printed packaging (offset or digital litho on coated or uncoated board), positive ink on a light or kraft base, no foil, embossing, or special finishes. Print size assumed: wordmark about 40 mm wide on the pack. If you print on dark board, or use a process that thins fine lines, the answer shifts (see "What changes the answer").

## Overall verdict

**Draft B (bold sans) works better on packaging.** It stays readable at small sizes, prints reliably, and passes contrast on a kraft base. Draft A is more refined at large size, but its hairlines and low-contrast sage colour are the first things to disappear when the logo is reduced or printed.

## Findings by dimension

| Dimension | Draft A: light serif, sage on cream | Draft B: bold sans caps, dark green on kraft |
|---|---|---|
| **Lettering** | Light weight (300) serif with thin hairline strokes. Stems and serifs thin out quickly as size drops. | Heavy weight (800) sans. Thick stems survive reduction and ink spread. |
| **Spacing** | Letter-spacing of 2 units opens the word, which helps at large sizes but makes the word look lighter and more fragmented when small. | Tight tracking (-0.5) makes a compact, single block. Keep an eye on "R" and "A" spacing at small sizes, which can close up. |
| **Contrast** | Sage `#7A8F6B` on cream `#F4EFE3` is about **3.1:1**. Fails the 4.5:1 normal-text guideline and only just clears 3:1 for large text. Print tolerance will push it lower. | Dark green `#1F3A2E` on kraft `#C9A97A` is about **5.5:1**. Passes the 4.5:1 guideline with margin for ink gain and paper variation. |
| **Distinctive shapes** | Hairline leaf and hairline rule are the most distinctive details, and they are also the most fragile. | Solid three-leaf sprig reads as a clear silhouette. Shapes are solid and don't rely on fine lines. |
| **Details that disappear** | At about 40 mm wide, the leaf stroke is roughly 0.03–0.04 mm. Below the practical print minimum of about 0.1 mm (0.25 pt) for positive lines, so it will break up or vanish. The rule is similarly fine. The leaf and rule are likely lost below about 30 mm. | Sprig leaves are about 4 mm across at 40 mm wide, with no hairlines. Should hold down to about 20 mm wide. The sprig also works as a standalone icon. |

Size thresholds are my estimates from the geometry, not measured results.

## Why Draft B

1. **Survives reduction.** Thick strokes and solid shapes keep their character when small.
2. **Contrast is adequate.** Passes AA for normal text on a kraft base, leaving room for printing variation.
3. **Prints reliably.** No hairlines, so it's less dependent on press quality, plate registration, or ink gain.
4. **Works as a system.** The sprig and wordmark can be used separately on small closures, tape, or stickers.

## Trade-offs

- **Draft A is more elegant and feels premium at large size** (shelf display, box lids, large format). If the brand strategy depends on that, it has a real case, but it would need a larger minimum size and a higher-contrast colour.
- **Draft B is heavier and more utilitarian.** It can look generic if the letterforms aren't customized. The sample uses a stock Arial Black, which is a weakness of the sample, not a judgment of the concept.
- **Draft B's kraft base is a material choice.** On white board, the green is still fine, but the contrast reading would change. Re-check the ratio against your actual base.

## Targeted improvements to Draft B

1. **Outline all text before print.** The sample uses live `<text>`, so the wordmark depends on the viewer's installed fonts. Convert to outlines (or use a custom wordmark) so it renders identically on every machine and printer.
2. **Specify a minimum size.** For example, "wordmark not below 20 mm wide; sprig not below 8 mm." Put this in the brand guide and test a proof at 20 mm.
3. **Check letter-spacing at small sizes.** At -0.5 the letters are tight. Test at 20 mm; if "R", "A", and "N" begin to touch, set tracking to 0 or +0.5. Any change should be checked against small-size proofs.
4. **Keep leaf gaps open.** Make sure the gaps between the three leaves are at least about 0.5 mm at the smallest intended size, or they will fill in with ink gain.
5. **Build a reversed version and a one-colour version.** Dark green on kraft needs a light-on-dark variant for dark packs and a single-colour variant for stamping, embossing, or single-colour print runs.

## What changes the answer

- **Printed on dark or coloured board:** Draft B's dark green needs to be reversed to cream or kraft, which should be checked for contrast. Draft A's sage would get even weaker.
- **Foil stamping, embossing, or debossing:** Draft A's hairlines are unlikely to survive any of these. Draft B is much more tolerant.
- **Large-format or premium-only use (box lids, shelf display):** Draft A's elegance becomes more of an advantage, and the case for it gets stronger. Its small-size weakness matters less if the logo is never small.
- **Actual fonts and artwork:** These assessments were made from sample SVGs with stock fonts. If your drafts use custom letterforms, the verdict may change.

## Limitations

- Samples are mine, not yours. Send the real drafts and I'll redo the comparison.
- Small-size behaviour is inferred from geometry and measured contrast. No rendered previews were checked.
- The 0.1 mm line minimum and the size thresholds are common practical guidelines, not your printer's specifications. Confirm with your printer.
