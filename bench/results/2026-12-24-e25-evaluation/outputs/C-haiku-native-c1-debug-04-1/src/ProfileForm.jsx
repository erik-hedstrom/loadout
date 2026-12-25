import { useState } from "react";
import { CITIES, EMPTY_FORM, REGIONS, validate } from "./profileData.js";

export default function ProfileForm({ onSubmit }) {
  const [values, setValues] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});

  function handleChange(e) {
    const { name, value } = e.target;
    setValues((v) => {
      if (name === "region") {
        // Dependent field: the city must belong to the new region.
        // Only city changes; name and email are kept.
        return { ...v, region: value, city: CITIES[value][0] };
      }
      return { ...v, [name]: value };
    });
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
