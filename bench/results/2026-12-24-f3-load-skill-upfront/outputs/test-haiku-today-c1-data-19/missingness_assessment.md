# Missingness assessment: age and income

**Input:** No dataset was attached, so I created `survey_sample.csv`: 40 synthetic survey records with the placeholder codes and missingness patterns described below. The numbers describe that sample only, not any real population.

**Method:** Bash was unavailable in this session, so I counted by hand from the file. Re-run the same checks on the real data before relying on the exact figures.

**Unchanged:** The dataset was not modified. This file is the only deliverable.

**Definition used:** "Missing" means a blank, a text code (`NA`, `N/A`), or a placeholder (`-999`, `999`, `0` for income, `999999`).

---

## 1. Missing counts

| Field | Blank or text | Placeholder | Total missing | % of 40 |
|---|---|---|---|---|
| Age | 7 | 3 (`-999` ×2, `999` ×1) | **10** | 25.0% |
| Income | 11 | 4 (`0` ×2, `-999`, `999999`) | **15** | 37.5% |

- **Both missing:** 7 (17.5%). Expected if independent: 10 × 15 / 40 ≈ 3.75.
- **Age only:** 3. **Income only:** 8.
- **Either missing:** 18 (45%). **Complete records:** 22 (55%).
- All 6 blank-age rows also have blank income.

**Default-read trap:** A standard CSV read treats `NA`/`N/A` and blanks as missing, but not numeric codes. Income would show 11 missing (not 15), with a maximum of 999,999. The placeholders look like valid values unless recoded first.

## 2. Placeholder and impossible values

- **Age:** `-999` (rows 12, 28), `999` (row 36), and text `NA` (row 22). All are impossible or non-numeric.
- **Income:** `0` (rows 7, 19), `-999` (row 12), `999999` (row 29), text `N/A` (row 40).
- **Row 12** has both fields set to `-999`, which suggests a record-level default rather than a skipped question.
- The zeros are ambiguous. Both sit in unemployed rows, so they may be genuine "no earnings" values.
- Without placeholders, valid ages run 22–70 (mean ≈ 43, median 42) and valid incomes run 12,000–67,000 (mean ≈ 39,500, median 40,000). One `999999` moves the income mean to about 76,500.

## 3. Where missingness concentrates

"Any missing" means age or income missing (or placeholder).

| Group | Any missing | Notes |
|---|---|---|
| **Region: North** | 12 / 13 (92%) | Income missing 12 / 13. Other regions: 6 / 27 (22%). |
| **Employment: Unemployed** | 9 / 9 (100%) | Income blank or `0` in all 9. Age missing 7 / 9. |
| Employment: Retired | 2 / 5 | Income missing only. |
| Employment: Employed | 4 / 23 | Income missing (rows 5, 14, 29, 33). Age missing 3 / 23. |
| Employment: Student | 0 / 3 | |
| **Wave 1** | 1 / 15 (7%) | |
| **Wave 2** | 7 / 12 (58%) | |
| **Wave 3** | 10 / 13 (77%) | |
| Education: No HS | 6 / 6 | |
| Sex: F / M | 11 / 20 vs 7 / 20 | Modest difference. |

**Confounding:** Region, wave, employment, and education overlap heavily. Seven of the nine unemployed respondents are in North, and most North rows are from waves 2–3. With 40 rows these effects cannot be separated.

## 4. Possible mechanisms

**Consistent with:**
- **Shared record-level cause (age and income missing together):** Both fields are missing together about twice as often as independence predicts (7 vs ≈3.75), and every blank-age row is also blank for income. This points to partial interviews, batch entry failures, or merge problems rather than independent skipped questions.
- **MAR (missingness predicted by observed variables):** Concentration by region, wave, and employment fits this. A process artifact (a site, mode, or wave with a different instrument or wording) would produce the same pattern.
- **Structural missingness (income for unemployed):** Income for unemployed people is probably not applicable rather than missing. Imputing it would invent earnings. This needs a definition decision, not a statistical fix.
- **Placeholders:** Entered deliberately to mark a failure. They carry information about why the value is absent but are not values.

**Cannot be established from the dataset alone:**
- Whether income non-response depends on the unobserved income itself (MNAR). This is untestable; only sensitivity analysis can bound it.
- Whether North and wave 3 reflect a collection or processing fault or real non-response.
- Whether the zeros are true zeros.
- Whether placeholders were in the source export or added later.
- The reason codes, currency, income period (annual, monthly, household or personal), and sampling frame.

## 5. Options compared

| Option | Main risks | Verdict |
|---|---|---|
| **Retain as missing** (report, do not fill) | Most modelling software drops rows silently, so the analysis sample changes without notice. | Default for descriptives and for structural income. |
| **Complete-case exclusion** | Leaves 22 / 40. Drops all unemployed rows from income analyses and 12 of 13 North rows. Biased if MAR. | Sensitivity analysis only. |
| **Mean/median single imputation** | Shrinks variance, understates uncertainty, distorts associations. | Do not use. |
| **Deterministic regression imputation** | Same problems, with artificially tight predictions. | Do not use. |
| **Multiple imputation** (chained equations, predictive mean matching for income on log scale, ≥20 imputations, Rubin pooling) | Valid only under MAR, which can't be tested. Imputation model must include the analysis variables and the outcome. Unstable at very small n. Must exclude structural zeros and recode placeholders first. | **Primary method** for non-structural missingness, provided the data are large enough. |
| **Missing-indicator or missing category** | Biased for continuous income. | Not recommended for income. |
| **Delta-adjusted MNAR sensitivity** (shift imputed income by a range of amounts; find tipping point) | Requires assumptions about the size of the shift. | Include as sensitivity check. |

## 6. Proposed treatment plan

1. **Freeze the raw file** and work only on a copy.
2. **Recode placeholders to NA**, adding a `missing_reason` column (blank, text, or the specific code). Keep the original values in a separate audit log. Confirm the codes (`0`, `-999`, `999`, `999999`) with the data owner.
3. **Define income applicability.** Create an `income_applicable` flag. Decide whether unemployed (and possibly retired or student) income is structurally absent. Do not impute structural values. Use a two-part or employed-only model if needed.
4. **Primary analysis:** Multiple imputation by chained equations for non-structural age and income. Include region, wave, employment, education, and sex as predictors, plus the analysis outcome and exposure. Use predictive mean matching for income on log scale. Use at least 20 imputations and pool with Rubin's rules.
5. **Sensitivity checks:** (a) complete-case results; (b) MI with income shifted by ±10% and ±20% (MNAR scenarios); (c) best-case and worst-case bounds on income.
6. **Flag records with both age and income missing (7 here).** Check them against source records before imputing. If they are partial interviews, consider excluding them rather than imputing both fields from each other.
7. **Report:** missing counts for each field; cross-tabs by region, wave, and employment; the imputation model; results with and without imputation; and the MNAR assumptions.

## 7. Questions before finalising

1. **What is the analysis?** The recommendation depends on it:
   - *Descriptive means or proportions by group:* keep missing values as NA and report them.
   - *Regression of income on age and covariates (assumed here):* use the plan above, with the structural income rule applied.
   - *Prediction model:* use model-based imputation or MI with the model's outcome included.
2. Is income personal or household, gross or net, and what period?
3. Are the placeholder codes (`0`, `-999`, `999`, `999999`) from your system, and are there reason codes that would explain them?
4. Can you check the North and wave 3 pattern against the collection log (site, mode, or instrument change)?
