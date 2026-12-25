# Missingness assessment: age and income (sample test run)

**Data:** `data/sample_survey.csv`, a synthetic test file (40 rows, 3 waves). The real dataset was not attached, so every number here comes from this sample.
**Method:** Counts were tallied by hand from the 40 rows, because no code could be executed in this session. The audit script `scripts/missingness_audit.py` (standard library, read-only) reproduces these numbers on your real file, but it has **not been run**. The input file was not modified.

---

## 1. Missing counts

| Field | Blank | Placeholder code | Zero (flagged, not treated as missing) | Treated missing | Valid |
|---|---|---|---|---|---|
| age | 4 | 2 (`999`) | 0 | **6 (15.0%)** | 34 |
| income | 6 | 4 (`.` ×2, `-1` ×2) | 2 (`0`) | **10 (25.0%)** | 28 |

- **Both missing:** 2 rows (5.0%): rows 16 and 35.
- **Either missing:** 14 rows (35.0%).
- **Neither missing:** 26 rows (65.0%).
- **Age only:** 4 rows. **Income only:** 8 rows.

Blank-only counts understate the problem. Counting only blanks gives 10% for age and 15% for income. Placeholders add 5 percentage points to age and 10 to income.

## 2. Placeholder and implausible values

- **Age `999`** (rows 13, 29): an out-of-range sentinel. Including it in a naive mean gives 95.4 instead of 42.3.
- **Income `-1`** (rows 7, 22) and **`.`** (rows 15, 28): non-response codes. Treat as missing.
- **Income `0`** (rows 10, 38): ambiguous. Both rows are employed = N, which makes a true zero plausible (e.g., no earnings). Row 38 is also a 24-year-old, which might mean a student. Do not recode until the codebook says what zero means. Zeros pull the income mean down: 42.8k with the `-1`/`0` values included, versus 48.9k for the valid values (median 46.0k).
- Valid ranges: age 19–70; income 12k–88k (plausible).

## 3. Patterns across variables (descriptive only; cells have 8–15 rows)

| Group | n | Age missing | Income missing |
|---|---|---|---|
| North | 11 | 1 (9%) | **5 (45%)** |
| South | 11 | **3 (27%)** | 1 (9%) |
| East | 10 | 2 (20%) | 3 (30%) |
| West | 8 | 0 (0%) | 1 (13%) |
| Wave 1 | 10 | 1 (10%) | 2 (20%) |
| Wave 2 | 15 | 2 (13%) | **6 (40%)** |
| Wave 3 | 15 | 3 (20%) | 2 (13%) |
| Employed = N | 12 | **4 (33%)** | 2 (17%) |
| Employed = Y | 28 | 2 (7%) | **8 (29%)** |

Other observations:
- Income-missing rows have a mean age of 38.1 (n = 8, age known) versus 43.6 for income-observed rows (n = 26).
- Among the 4 age-missing rows with income observed, mean income is 41.5k versus 48.9k overall.
- P(income missing | age missing) = 2/6 = 33%, versus 8/34 = 24% when age is observed. This is a weak signal.

I did not run significance tests. Cells this small cannot support them, and the apparent gaps (e.g., North 45% vs West 13%) could be chance.

## 4. Which mechanisms fit, and what can't be established

- **Placeholders** (`999`, `-1`, `.`) are recorded non-response, not random missingness. Treat as missing; this is a data-handling fact, not a modeling choice.
- **Blank cells** could be:
  - **MCAR:** consistent with the data, but the variation by region, wave, and employment status argues against it at face value. At n = 40 this variation could also be chance.
  - **MAR** (missingness depends on observed variables such as employment, wave, or region): consistent with the pattern. Income missingness varies by these variables, and that is the situation MAR-based methods assume.
  - **MNAR** (missingness depends on the unobserved value itself, e.g., high earners not reporting income): **cannot be tested** from these data. No variable in the file measures the missing values.
- **Income missing more often among employed respondents** (29% vs 17%) is the reverse of what you'd expect if income were employment income (structurally missing for non-workers). Either income isn't employment income, or a different process is at work. Check the codebook.
- **Not establishable from the dataset alone:** whether zeros and `999` are codes; whether missingness is by design (skip logic); whether the frame or wave changes are representative; whether income missingness depends on the income itself; and the exact missingness rate of any real population.

## 5. Treatment options

| Option | When it's reasonable | Risks |
|---|---|---|
| **Retain NA** (use methods that handle NA, report N per field) | Descriptive reporting; likelihood-based models using all data | Different N across analyses; results are interpreted for observed respondents only |
| **Complete-case / listwise deletion** | Only if both fields are in the same model, MCAR is plausible, and the complete-case N is adequate | Here: loses 14 of 40 rows (35%); the lost rows concentrate in North and wave 2, so the remaining sample is shifted; loses power |
| **Mean/median single imputation** | Not recommended | Shrinks variance and understates SEs; attenuates associations; hides the uncertainty |
| **Regression single imputation** | Not recommended for inference | Same variance understatement, plus over-precision |
| **Multiple imputation** (chained equations, PMM for age and log-income, m ≥ 20, Rubin's rules) | Default if the analysis is inferential and MAR is plausible | Unstable with n = 40 and 14 incomplete rows; keep the predictor set small; the imputation model must include the analysis outcome; still assumes MAR |
| **MNAR sensitivity** (delta-adjusted or tipping-point analysis on income) | Always, as a companion to MI | Needs an assumed shift; results are only as credible as that assumption |

Recommended plan (pending answers below):

1. **Before any change:** confirm the meaning of `0`, `999`, `-1`, and `.` with the codebook or data owner. Keep the raw file read-only; write a separate analysis file.
2. **Recode** `999`, `-1`, and `.` to missing. Leave `0` as-is until confirmed; if it is not a true zero, treat it as missing.
3. **Compare** complete-case and MI results. If they agree, report the simpler one; if they differ, report MI as primary and complete-case as a check.
4. **Imputation model:** age, income (log-transformed for PMM), with region, wave, employment status, and sex as predictors, plus the analysis outcome. Limit predictors given n.
5. **Sensitivity:** run an MNAR delta adjustment on income and report the range of conclusions.
6. **If prediction is the goal:** split by person or wave first, then fit imputation on training data only.

## 6. Questions that would change this recommendation

1. What is the analysis? Income as outcome, predictor, or descriptive? Age as predictor? Inference or prediction?
2. Is income employment income or household income? Would non-employed respondents have a structural missing or zero?
3. Does `0` mean "no income" or "not asked/not reported"?
4. Are `999` and `-1` codes from the survey instrument, and are they used for other fields too?
5. How large is the real dataset, and how many rows have both fields missing? The MI model's feasibility depends on it.
