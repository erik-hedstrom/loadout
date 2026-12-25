// BEFORE: reproduces the bug. Kept for the diagnostic test in diagnose.test.jsx.
import { useEffect, useState } from "react";
import { CITIES, EMPTY_FORM, REGIONS, validate } from "./profileData.js";

export default function ProfileFormBefore({ onSubmit }) {
  const [values, setValues] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});

  // Intended: when region changes, reset only the dependent city.
  // Actual: this replaces the entire form, wiping name and email.
  useEffect(() => {
    setValues({
      ...EMPTY_FORM,
      region: values.region,
      city: CITIES[values.region][0],
    });
  }, [values.region]);

  function handleChange(e) {
    const { name, value } = e.target;
    setValues((v) => ({ ...v, [name]: value }));
  }

  function handleSubmit(e) {
    e.preventDefault();
    const errs = validate(values);
    setErrors(errs);
    if (Object.keys(errs).length === 0) onSubmit(values);
  }

  function handleReset() {
    setValues(EMPTY_FORM);
    setErrors({});
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="name">Name</label>
      <input id="name" name="name" value={values.name} onChange={handleChange} />
      {errors.name && <p role="alert">{errors.name}</p>}

      <label htmlFor="email">Email</label>
      <input id="email" name="email" value={values.email} onChange={handleChange} />
      {errors.email && <p role="alert">{errors.email}</p>}

      <label htmlFor="region">Region</label>
      <select id="region" name="region" value={values.region} onChange={handleChange}>
        {REGIONS.map((r) => (
          <option key={r} value={r}>{r}</option>
        ))}
      </select>

      <label htmlFor="city">City</label>
      <select id="city" name="city" value={values.city} onChange={handleChange}>
        {CITIES[values.region].map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>

      <button type="button" onClick={handleReset}>Reset</button>
      <button type="submit">Save</button>
    </form>
  );
}
