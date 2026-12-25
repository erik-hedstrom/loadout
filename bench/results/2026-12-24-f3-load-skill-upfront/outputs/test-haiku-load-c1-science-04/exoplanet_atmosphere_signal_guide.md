# How exoplanet researchers separate an atmospheric signal from noise

A guide for readers who are curious about science but new to astronomy. The main example is **transit spectroscopy**. Other methods are summarised at the end.

---

## 1. The basic problem

A planet orbiting another star is almost always hidden in the glare of that star. Even a large planet is a tiny target. Jupiter is about 1/10 the diameter of the Sun, so it blocks roughly 1% of the Sun's light when it passes in front of it. An Earth-sized planet around a Sun-like star blocks only about 0.008%.

Any atmosphere around that planet adds a much smaller change on top of this. The task is therefore to measure a change of a few parts in ten thousand (or less) in a stream of starlight, and to show that the change comes from the planet's air rather than from the instrument, the sky, or the star.

---

## 2. The method: transit spectroscopy

### 2.1 The transit

When a planet crosses the face of its star as seen from Earth, the star dims. This is a **transit**. The depth of the dip is roughly

> depth ≈ (planet radius / star radius)²

so for a Jupiter-sized planet around a Sun-sized star, the dip is about 1%.

Researchers record the brightness over time. The result is a **light curve**: a graph of brightness against time, flat most of the time, with a dip during the transit.

### 2.2 Why an atmosphere changes the dip

The planet's solid body defines the main depth. Its atmosphere adds a thin ring of gas around it. Starlight that grazes through this ring is absorbed by any gas that is present, and the absorption is strongest at wavelengths that particular molecules love to absorb (for example, specific colours that water vapour or sodium absorbs).

The result is that the planet looks slightly *bigger* at those wavelengths. At an absorbing wavelength, the transit is a little deeper than at a nearby wavelength where the gas is transparent.

### 2.3 How big is the effect?

The size of the extra depth is set by the **scale height** of the atmosphere, the height over which air pressure drops by a factor of e (about 2.7). It is

> H = kT / (μ m_H g)

where T is temperature, μ is the mean molecular weight of the gas, m_H is the mass of a hydrogen atom, and g is surface gravity. Hot, puffy, light-gas atmospheres have large scale heights; cold, dense, heavy-gas atmospheres have small ones.

A rough estimate for the atmospheric feature, per scale height, is

> feature ≈ 2 × H × R_planet / R_star²

For a hot Jupiter with H ≈ 500 km, around a star of Sun size:

- 2 × 500 km × 71,500 km / (696,000 km)² ≈ **1.5 × 10⁻⁴**, or about **150 parts per million (ppm)**.

Absorption typically probes several scale heights, so real features can be a few times larger. For a small, rocky planet, the same calculation gives a feature of a few ppm or less. These numbers explain why the signal is so hard to see.

---

## 3. From starlight to a spectrum: the pipeline

The path from photons to a usable measurement has several stages. Each stage is a place where errors can enter.

### Step 1: Collect photons
The telescope collects starlight and focuses it onto a detector. The signal is counted photon by photon. To measure a 100 ppm feature at a useful precision, you need about (1 / 100 ppm)² ≈ **10⁸ detected photons** in the relevant time window, because counting noise falls as the square root of the number of photons.

### Step 2: Calibrate the detector
Raw detector images contain:
- **Bias and dark current**: electronic offsets and thermal signal present even with no light.
- **Flat-field variations**: pixels differ slightly in sensitivity. Calibration images of a uniform light source are used to correct this.
- **Non-linearity and detector ramps**: some infrared detectors respond slightly differently over time after each reset, requiring correction.

Errors here produce artificial brightness changes that look like real structure.

### Step 3: Extract a spectrum
For each exposure, the spectrum of the star is pulled out as brightness versus wavelength. The **wavelength solution** (which pixel corresponds to which colour) is checked against known reference lamps. A wrong wavelength solution shifts features to the wrong colour, so molecular identifications can be wrong even if the brightness is right.

### Step 4: Build light curves
The data are split into wavelength bins, and a light curve is built for each bin. A **white-light curve** summing all wavelengths gives the overall planet radius, which is the reference for the spectrum. The **spectroscopic light curves** give the depth in each bin.

### Step 5: Fit a transit model
A physical model of the transit (its timing, shape and depth, including how the star's edge darkens) is fitted to each light curve. The fitted depth in each bin, plotted against wavelength, gives the **transmission spectrum**.

### Step 6: Compare with atmosphere models
The measured spectrum is compared with predictions from models of atmospheres containing different gases, temperatures, clouds and haze. Researchers ask: does a flat spectrum (no atmosphere, or a cloud-covered one) fit as well as a spectrum with a dip at the wavelengths where a particular molecule absorbs?

---

## 4. What researchers actually compare

The core comparison is between two (or more) explanations of the same data:

1. **A featureless model**: the planet has no detectable atmospheric absorption, so the depth should be the same at all wavelengths (apart from smooth trends).
2. **A model with a feature**: the depth changes at specific wavelengths, consistent with a molecule.

The test asks how much better the feature model fits, after accounting for the extra freedom it has. A feature model with many free parameters can always fit noise a little better. Statistics exists to stop researchers fooling themselves on this point.

---

## 5. Things that mimic or hide the signal

### 5.1 Instrument effects
- Pixel-level sensitivity changes and detector drift can produce wavelength-dependent brightness changes.
- Pointing jitter moves starlight across pixels with different sensitivity, adding false structure.
- Different observing settings (exposure time, detector mode) can alter the systematics.

### 5.2 Earth's atmosphere
Earth's air absorbs light too. Water vapour and oxygen in our own sky create absorption lines in ground-based data, and the amount changes with weather and with the altitude of the target (airmass). Space telescopes avoid this problem but still have their own thermal and pointing environment. Researchers model the telluric (Earth) absorption and check it against reference observations.

### 5.3 Stellar activity
The host star is not uniform. Dark **starspots** and bright **faculae** change how much light the star emits across its surface.
- If the planet crosses a spot, the dip becomes shallower. If it crosses a bright region, the dip becomes deeper. Because spots are cooler and show different colours, this effect depends on wavelength.
- Spots that are not crossed by the planet still change the overall brightness over the star's rotation. This adds slow trends.

A feature from a spot can look like an atmospheric feature in the spectrum. This is one of the most important confounders in the field.

### 5.4 Limb darkening
The edge of a star is dimmer than its centre, and the amount depends on wavelength. The planet's apparent size depends on how we model this edge. If the limb-darkening model is wrong, the inferred depth varies with colour and can fake a feature. Researchers fit limb darkening from the data where possible, or use stellar models with uncertainties included.

### 5.5 Clouds and haze
Clouds or haze in the atmosphere can block the light path at high altitude, mute or erase molecular features, and make the spectrum look flat. A non-detection therefore does not prove there is no atmosphere. It may mean there are clouds, a high mean molecular weight, or other masking effects.

### 5.6 Time-correlated noise (red noise)
Some noise is not random from one measurement to the next. Drifts over minutes or hours mean that the errors are correlated in time. If the statistics assume independent points, the stated uncertainty is too small, and features look more significant than they are.

---

## 6. How researchers test reliability

### 6.1 Repeated observations
- **Multiple transits**: a real atmosphere should produce the same feature each time the planet transits, and the same wavelength dependence. Spots and instrument effects tend to vary from night to night.
- **Multiple instruments**: independent instruments with different designs are a strong test. A feature seen in only one instrument is more suspicious.
- **Multiple pipelines**: different research teams often reduce the same raw data with different software and choices. If the feature depends on the reduction choices, that is a warning sign.

### 6.2 Calibration checks
- Observing stars that are known to be constant, to compare the instrument's behaviour.
- Checking telluric lines and wavelength solutions against known references.
- Fitting for detector systematics explicitly, rather than assuming they are absent.

### 6.3 Statistical models
- **Model comparison**: the researcher computes how strongly the data favour the feature model over the featureless one. Common tools are Bayesian evidence (a Bayes factor) and information criteria. A feature model with more free parameters must improve the fit by enough to justify its extra complexity.
- **Significance**: results are often expressed in "sigma" (standard deviations) or as probabilities. This is only meaningful if the noise model is realistic, including red noise.
- **Priors and sensitivity**: many results change when the assumptions change. Researchers test how much the conclusion depends on the choice of priors (the starting assumptions in a Bayesian fit) and on the model's parameters.
- **Look-elsewhere effect**: when a team tests many molecules and many wavelengths, some will look significant by chance. The significance must be corrected for the number of comparisons.

### 6.4 Injection and recovery tests
This is one of the most useful checks. A known, artificial atmospheric signal is added to the data (or the data are simulated with that signal), and the full pipeline is run blind to the answer.

- If the pipeline recovers the injected feature at the right strength and wavelength, the method can detect such features.
- If it also finds features in data where nothing was injected, the method has a false-positive problem.
- Injections of different strengths show the smallest feature the analysis can reliably find.

Injections test the whole chain, not just the final statistics, so they catch many errors that look fine on paper.

### 6.5 Blind analysis
Ideally the analyst does not know whether a feature is present while choosing the method, cuts, and models. Otherwise it is easy to keep the choices that produce the expected result.

---

## 7. Tentative feature versus convincing detection

There is no single universal threshold, and fields differ in convention. The following is a practical guide.

### A tentative feature
- A feature at around 2–3 sigma in one dataset, or a feature that appears only with one pipeline or one model choice.
- Results that depend strongly on the priors or the limb-darkening model.
- Signals that could be explained by stellar spots or by instrument systematics, and where those alternatives have not been ruled out.
- A feature that is visible in one transit but not reproduced in others.

A tentative feature is worth reporting and following up. It is not yet a conclusion.

### A convincing detection
- Significance that is clearly strong (often around 4–5 sigma, or a strong Bayes factor), with a realistic noise model that includes red noise.
- Reproduction across **independent transits**, **independent instruments** and **different reduction pipelines**.
- Consistency with the expected wavelength dependence: for example, several bands that match the same molecule, not just one absorption bump.
- Survival of injection-recovery tests, and robustness to stellar-activity and limb-darkening assumptions.
- Results that are not overturned when other teams reanalyse the same raw data.

Even a convincing detection of *an atmosphere* is not automatically a detection of a *specific molecule*.

---

## 8. Why identifying a molecule still involves uncertainty

Detecting that *something* absorbs at certain wavelengths is different from knowing *what* absorbs.

- **Overlapping features**: several molecules absorb at similar wavelengths. Water, methane, carbon dioxide and others can produce broadly similar patterns in low-resolution data.
- **Limited wavelength coverage**: if only a few wavelength bins are measured, many different combinations of molecules can fit the data equally well.
- **Degeneracies**: temperature, the mean molecular weight of the gas, clouds, and abundance of each gas all change the spectrum. Different combinations can produce the same shape. Retrieval studies often show that abundances depend strongly on the model assumed.
- **Incomplete or uncertain line data**: the models rely on lists of how each molecule absorbs at each wavelength and temperature. These lists are incomplete for some molecules and some temperatures, and errors in them translate directly into errors in the inferred composition.
- **Model choice**: the same dataset analysed with different atmospheric models (cloud treatment, temperature profile, 1D versus 3D) can give different molecular abundances.
- **Competing explanations**: a feature might come from a different gas, a surface, or stellar contamination.

As a result, molecular identifications are usually stated as "consistent with" or "favoured", with the alternatives and their statistical support given explicitly. Claims that a specific molecule has been detected have been revised in the field more than once when more data or better models became available. This is a normal part of the process rather than a sign that the method has failed.

---

## 9. Other methods (briefly)

- **Radial velocity**: a planet's gravity makes its star wobble slightly. The wobble gives the planet's minimum mass, but not its atmosphere.
- **Direct imaging**: the star's light is blocked (with a coronagraph) so the much fainter planet can be photographed. Works best for large, distant, young planets. Spectra of the planet's light can reveal molecules.
- **Emission spectroscopy (secondary eclipse)**: as the planet passes behind the star, the drop in light shows the planet's own thermal emission. Comparing the brightness before and after gives the emitted spectrum.
- **Phase curves**: the planet's brightness varies over its orbit as we see different sides. This can reveal temperature structure and winds.
- **Microlensing**: a planet briefly bends the light of a background star. Mostly used to find planets, not study their atmospheres.
- **Astrometry**: measures the tiny sideways motion of the star. Gives mass and orbit.

Transit spectroscopy is popular for atmospheres because the star's light passes through the planet's air, and the measurement can be made with large, stable telescopes over many transits.

---

## 10. Summary

1. The planet's atmosphere changes a transit by only parts per ten thousand.
2. Researchers calibrate the instrument carefully, extract a spectrum, and fit transit models at each wavelength.
3. They compare featureless and feature models with statistics that account for the extra freedom and for correlated noise.
4. Stellar spots, instrument drift, Earth's air, limb darkening and clouds can all mimic or hide the signal.
5. Confidence comes from repetition across transits, instruments and pipelines, from injection tests, and from showing that the result survives changes in assumptions.
6. A tentative feature is a lead. A convincing detection is reproducible and robust. Even then, naming the molecule is a model-dependent inference with real uncertainty, and it should be treated as provisional until other data confirm it.
