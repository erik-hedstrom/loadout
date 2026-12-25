# How astronomers separate a planet's atmospheric signal from noise

This guide uses **transit spectroscopy** as the main example. It follows the path from raw starlight to a claimed atmospheric feature, and it shows where things can go wrong along the way.

---

## 1. The basic idea: a planet passes in front of its star

Most known exoplanets were found by watching a star's brightness over time. When a planet crosses ("transits") the face of its star as seen from Earth, the star dims slightly. The dimming is the **transit depth**:

$$\text{depth} \approx \left(\frac{R_\text{planet}}{R_\text{star}}\right)^2$$

- A Jupiter-sized planet around a Sun-like star dims the star by about **1%** (10,000 parts per million, or ppm).
- An Earth-sized planet dims it by about **0.008%** (84 ppm).

Transit spectroscopy asks a further question. Light from the star passes through the planet's thin outer ring of atmosphere just before and after it is blocked. If the atmosphere absorbs light at some wavelengths and not others, the planet's apparent size changes with wavelength. The depth is therefore **not one number but a curve**, the *transmission spectrum*. Bumps in that curve can point to specific molecules.

### Other methods (briefly)

- **Radial velocity:** the star wobbles slightly as the planet orbits. This measures mass, not atmospheres.
- **Direct imaging:** a coronagraph blocks the star's glare so the planet itself can be seen. Works best for young, large, distant planets.
- **Eclipse (secondary eclipse) spectroscopy:** measures how much light the planet emits or reflects as it goes behind the star. This is a close cousin of transit spectroscopy.
- **Phase curves, astrometry, and microlensing:** each gives different information about planets, with different noise problems.

---

## 2. From photons to a light curve

A telescope collects photons from the star and passes them to a detector. Each pixel counts photons over a set interval. Standard steps (the "reduction" pipeline) turn those counts into a usable light curve:

1. **Calibration:** remove detector effects. This includes subtracting the bias and dark current (signal the detector produces with no light), and dividing by a flat-field image (a map of how each pixel responds to light).
2. **Extraction:** sum the counts inside a box or aperture around the star's spectrum, and subtract the background sky.
3. **Wavelength binning:** split the spectrum into wavelength bins (for example, 0.5 µm wide). Each bin gets its own light curve.
4. **Normalization:** divide each light curve by its out-of-transit level so that the baseline is 1.

What comes out is a set of light curves, one per wavelength bin, with the transit visible as a dip.

---

## 3. What researchers actually compare

The core comparison is simple:

- **In-transit** light: the star's brightness while the planet is in front of it.
- **Out-of-transit** light: the brightness before and after, when the planet is not blocking anything.

For each wavelength bin, the transit depth is:

$$\delta(\lambda) = 1 - \frac{\text{in-transit flux}(\lambda)}{\text{out-of-transit flux}(\lambda)}$$

Plot $\delta$ against wavelength and you get the transmission spectrum. A flat line means the planet's apparent size does not depend on wavelength, which suggests either a clear atmosphere that is not absorbing much, or a thick cloud or haze deck that hides the lower atmosphere.

A **feature** is a wavelength region where $\delta$ rises above or falls below the smooth baseline by more than the uncertainty. The planet looks bigger at wavelengths where its atmosphere absorbs strongly, because the atmosphere is effectively thicker there.

**Why the atmosphere makes the planet look bigger at some wavelengths:** the thickness of the atmospheric ring depends on the *scale height* $H = \frac{kT}{\mu m_H g}$. This is how far up you go before the air pressure drops by a factor of e. Hotter, lighter atmospheres have larger scale heights. The extra apparent radius from an atmosphere is roughly

$$\Delta\delta \approx \frac{2 H R_\text{planet}}{R_\text{star}^2}$$

---

## 4. Why the signal is so small

Plugging in realistic numbers (these are order-of-magnitude estimates):

| Planet type | Transit depth | Atmospheric signal (approx.) | Ratio |
|---|---|---|---|
| Hot Jupiter (1.2 Jupiter radii, ~1000 K) | ~1.5% | ~75 ppm | ~1 in 200 |
| Sub-Neptune (2.5 Earth radii, ~500 K) | ~0.05% | ~10 ppm | ~1 in 50 |
| Earth-like atmosphere (Earth-size planet) | ~84 ppm | ~0.2 ppm | ~1 in 400 |

The atmospheric signal is a few parts per million to a few hundred. Measuring it means picking out a change that is far smaller than the star's own brightness.

**Photon noise sets a floor.** Photons arrive randomly, so counting $N$ photons has a fractional uncertainty of about $1/\sqrt{N}$. To reach ~10 ppm per measurement, you need about $10^{10}$ photons, which is why researchers need large telescopes, bright stars, and many transits. Even then, the result is often a *handful of sigma* at best.

**Scale of the problem:** a feature of 50 ppm in a single bin with 30 ppm noise is about 1.7σ. Real surveys combine many bins and many transits, but each added analysis choice also adds a chance for a false result.

---

## 5. What can mimic or hide the signal

Several kinds of "noise" look like atmospheric features. Some are instrumental, some are in Earth's air, and some come from the star itself.

### 5a. Instrument effects

- **Detector ramps and drifts:** some detectors (notably certain infrared arrays) show a slow change in response over the first hour of observation. This can look like a transit-depth change at the start of the light curve.
- **Pointing jitter:** the telescope wobbles slightly, so starlight falls on different pixels. This changes how much light is captured without any change in the planet.
- **Thermal and focus changes:** the telescope warms and cools during the night, shifting the focus and the wavelength calibration.
- **Wavelength-dependent throughput:** the instrument's efficiency varies with wavelength in ways that drift in time.

Good teams model these effects with a *systematics model* (for example, a linear or exponential trend in time, plus terms for pointing position or airmass) and fit it at the same time as the transit.

### 5b. Earth's atmosphere (ground-based observations)

Ground telescopes look through our own atmosphere, which absorbs light at specific wavelengths. Water vapor, oxygen, carbon dioxide, and methane all leave their fingerprints. These are called **telluric** lines.

- If the amount of air above the telescope changes during the transit (the *airmass* changes as the star rises or sets), the telluric absorption changes too. That change can mimic a planetary feature in the same wavelength region.
- Researchers correct this by using a *telluric model*, by observing standard stars under the same conditions, or by fitting the airmass dependence directly.

Space telescopes avoid most of this problem, which is one reason space-based transmission spectra are generally cleaner than ground-based ones.

### 5c. The host star

Stars are not uniform disks. They have **starspots** (cooler, darker patches, like sunspots but larger) and **faculae** (brighter regions).

- If the planet crosses a spot, it blocks less dark light than average, so the transit looks shallower. Since spots are cooler, they are darker at some wavelengths more than others. This creates a **wavelength-dependent** depth change that can look like an atmosphere.
- This effect is called the **transit light source effect** or **stellar contamination**. It is especially strong for active, young stars.
- Stellar activity also changes over time. A star's spot pattern can shift between two transits months apart.

Researchers try to correct this by:
- Measuring the star's rotation and activity over long periods.
- Using multi-wavelength observations to see how the spot signal scales with wavelength.
- Modeling the spot distribution and fitting it jointly with the planet.

Stellar contamination is one of the most common reasons published atmospheric claims are later revised.

### 5d. Clouds and haze

Clouds and haze can block the lower atmosphere, which makes a feature weaker, flatter, or shifted. A hazy planet can look like it has *no* atmosphere at all, even if one is present. This is a problem for the "non-detection" side of the argument.

---

## 6. How researchers test whether a feature is real

No single check is enough. A feature gains credibility when several independent tests agree.

### 6a. Repeated observations

- **Multiple transits:** a real planetary feature should appear in each transit, with consistent depth and shape. A feature that shows up in only one transit is much weaker evidence.
- **Multiple instruments and wavelength ranges:** a real molecular absorption band should appear in observations from different instruments, or at least be consistent with them.
- **Multiple reduction pipelines:** different teams often reduce the same data independently. If the feature survives different choices of aperture, background subtraction, and detrending, it is more robust.

### 6b. Robustness to analysis choices

Researchers deliberately vary their analysis to see if the result changes:

- Different systematics models (linear vs. quadratic time trends, with or without airmass or position terms).
- Different aperture sizes and bin widths.
- Excluding the first or last part of the observation (where ramps are usually worst).

If the feature only appears with one particular combination of choices, it is probably an artifact.

### 6c. Statistical models

Two common approaches:

- **Frequentist fits and chi-squared:** compare the model with and without the feature. Report how much the fit improves, relative to the number of extra parameters.
- **Bayesian retrieval:** fit a full atmospheric model (temperature profile, cloud properties, molecular abundances) to the data and compare models with a *Bayes factor* or *Bayesian evidence*. A Bayes factor above about 10 is often called strong support for one model over another, though this is a convention rather than a law.

**Red noise:** real data have correlated noise, meaning nearby points in time are not independent. Ignoring this makes uncertainties too small. Researchers use tools such as the *time-averaging* (beta factor) test or Gaussian-process noise models to account for it.

**Look-elsewhere effect:** if you test 50 wavelength bins or 20 molecules, one of them will look significant by chance. Researchers account for how many tests were run.

### 6d. Injection-recovery tests (simulated signals)

This is one of the most important checks. The idea:

1. Take the real raw data.
2. Inject a fake atmospheric signal of known size and shape into it, such as a model spectrum scaled to a chosen strength.
3. Run the entire pipeline (calibration, extraction, systematics fitting, spectral fit) as if the data were real.
4. Check whether the injected signal is recovered at the right strength, and whether the pipeline also produces false features when no signal is injected.

If the pipeline cannot recover a known signal, or creates features from nothing, the real result cannot be trusted. Injection tests can also reveal the smallest signal the data could detect, which tells you whether a non-detection means "no atmosphere" or "our data were not sensitive enough."

### 6e. Comparison with physical models

A feature should make physical sense. For example:
- Is the molecule's absorption at the right wavelength?
- Is the feature size consistent with the expected scale height, temperature, and mean molecular weight?
- Would a cloudy or hazy atmosphere produce a flat spectrum that matches the observations better?

---

## 7. Tentative feature vs. convincing detection

These two categories are not sharply defined, and different teams draw the line differently. Roughly:

### A tentative feature (a hint)
- Typically around **2–3σ** in significance, or a Bayes factor that does not clearly favor one model.
- Seen in **one transit**, one instrument, or one reduction.
- Its size or existence **changes** when the systematics model or bin width changes.
- Injection tests were limited, or not done.
- Stellar activity has not been fully ruled out.
- Usually reported with words like "hint," "suggests," or "possible."

### A convincing detection
- Typically **4–5σ or higher** in significance, with a strong Bayesian preference for the model that includes the feature.
- Seen in **multiple independent transits**, ideally with **multiple instruments** or wavelength ranges.
- Robust to reasonable changes in data reduction and fitting choices.
- Injection-recovery tests show the pipeline recovers signals of the right strength and does not produce false ones.
- Stellar contamination and telluric effects have been checked and quantified, not just assumed away.
- Independent teams, reanalyzing the same or similar data, reach compatible conclusions.

**Caveats on the sigma threshold:** the "5σ discovery" convention from particle physics is applied loosely in exoplanet work. A 3σ result from several independent transits can be stronger than a 4σ result from one. Significance numbers depend on the model assumed, so they are not directly comparable between studies.

**Reading claims:** when you see a headline about an atmosphere, ask:
1. How many transits or visits does it rely on?
2. Is it a detection of a *feature* or of a *specific molecule*?
3. Was the result reproduced by another team or pipeline?
4. Did the authors run injection tests?
5. Was stellar activity modeled, and how?

---

## 8. Why identifying a molecule is still uncertain

Detecting that *something* is absorbing at a wavelength is different from saying *which molecule* it is. Several issues make molecular identification uncertain:

- **Overlapping bands:** many molecules absorb in similar regions. For example, CO and CO₂, or H₂O and CH₄ in some ranges, can produce features that partly overlap. A good fit to the data can be achieved with more than one combination.
- **Limited wavelength coverage and resolution:** if the instrument covers only some bands, or cannot resolve individual lines, the data may be compatible with several molecules.
- **Degeneracy with temperature and pressure:** the shape of a feature depends on the temperature profile and the amount of gas. Different combinations can produce similar spectra, so a molecule's abundance is often reported as a wide range rather than a precise value.
- **Clouds and haze:** these can mute or shift features, making a molecule harder to detect or to measure accurately.
- **Incomplete or inaccurate line lists:** the molecular models themselves rely on laboratory measurements and theory. For many molecules, especially at high temperatures, these databases are incomplete. Errors in the models can change which molecule seems to fit best.
- **Non-uniqueness of retrievals:** a retrieval finds parameter values that fit the data, but it does not prove they are unique. Different starting assumptions or priors can change the answer.
- **Stellar contamination mimicking molecular bands:** spot effects can produce wavelength structure that looks like a molecule, especially if the band is near a stellar absorption line.

**What "detection of a molecule" usually means:** a model that includes that molecule fits the data better than a model that does not. It does not mean the molecule is the only possible explanation, or that the exact abundance is known.

Published claims of specific molecules have sometimes been contested by independent reanalyses. This is normal in the field and is part of how the community converges on reliable results. A good scientific response to a claim is not "this is wrong" but "is this robust to the alternative explanations?"

---

## 9. Summary: the chain of reasoning

1. **Measure** starlight in many wavelength bins during and outside transit.
2. **Calibrate** to remove detector and sky effects.
3. **Compare** in-transit to out-of-transit flux to get a transmission spectrum.
4. **Model** instrument trends and stellar activity jointly with the planet's signal.
5. **Test** the result with repeated transits, multiple pipelines, injected signals, and red-noise-aware statistics.
6. **Classify** the result as a tentative hint or a convincing detection, based on how many independent checks it survives.
7. **Interpret** molecular identity cautiously, recognizing overlapping bands, model degeneracies, and incomplete physics.

The general principle running through every step is that a claimed signal is only as strong as the tests that could have shown it was an artifact and failed to do so.

---

*Notes on the numbers:* the depth and scale-height figures are back-of-envelope estimates for illustration, using typical values for each planet type. Real values depend on the specific planet, star, and atmosphere. The sigma and Bayes-factor thresholds are conventions that vary between teams and journals.
