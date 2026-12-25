# Dropdown change clears every field

## Important: what this is based on

No React code was attached. The `work/none` folder was empty, and `work/native` contains only
Claude skill files with no `package.json` or `.jsx`/`.tsx` files. This project is therefore a
**sample reproduction** I built to match the symptom. Compare the trace below against your own
component; the same check applies to your code.

Bash was disabled in this session, so **I could not run `npm install` or the tests.** Everything
below was verified by reading the code. Run `npm install && npm test` to confirm.

## Form library

None is used. `package.json` has only `react`, `react-dom`, and test tooling. Had
react-hook-form, Formik, or similar been present, their `reset`/`defaultValues` behavior would
have been checked first.

## Parent and form identity

`src/App.jsx` renders `<ProfileForm onSubmit={setSaved} />` with no `key` and no conditional
rendering tied to region. The form is not remounted by its parent.

## Trace: what happens when the Region dropdown changes (before)

1. `handleChange` runs with `name="region"`, `value="CA"`, and calls
   `setValues(v => ({ ...v, region: "CA" }))`. Name and email are still intact.
2. Re-render. `values.region` is now `"CA"`, so the effect's dependency changed.
3. The effect in `ProfileForm.before.jsx` runs:
   `setValues({ ...EMPTY_FORM, region: values.region, city: CITIES[values.region][0] })`.
   This **replaces the whole object**, so `name` and `email` become `""`.
4. Re-render with the cleared values.

Classification:
- **Overwritten:** yes, by the effect (cause).
- **Reset:** not a `reset()` call. It is the effect's object replacement, though it behaves like a reset.
- **Remounted:** no. The same DOM input nodes persist. A key change or conditional render would
  produce new nodes, and `diagnose.test.jsx` rules that out.

## Cause

A `useEffect` syncs a dependent field (`city`) by writing the entire form state. It spreads
`EMPTY_FORM`, which wipes unrelated fields. The effect is also indirect: it runs after render,
causing an extra render and a brief frame where the old values are already gone.

## Diagnostic check

`src/diagnose.test.jsx` runs against the before component and asserts:
- name and email become `""` after a region change (overwrite confirmed);
- the city becomes `"Toronto"` (dependent behavior ran);
- the Name input is the same DOM node before and after (no remount).

If the remount assertion failed, the cause would be a parent `key` or conditional unmount. The
parent does not do this.

## Fix

`src/ProfileForm.jsx`:
- Removed the effect.
- Moved the dependent-field logic into `handleChange`. When `region` changes, `city` is set to
  the first city of the new region. All other fields are kept by spreading `v`.

Behavior kept:
- Changing region still resets city to a valid option (intentional dependent behavior).
- Submit, validation, and explicit Reset are unchanged.

## Verification (not executed here)

`src/ProfileForm.test.jsx` covers:
- name and email survive a region change;
- city resets to the first option of the new region;
- no remount on region change;
- empty fields block submit and show errors;
- submit after a region change sends the current values;
- Reset clears all fields and errors.

Run `npm test`. Expected: `diagnose.test.jsx` passes (it documents the bug on the before
component) and all `ProfileForm.test.jsx` tests pass.
