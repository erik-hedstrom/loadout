import { useState } from 'react';

export const REGIONS = {
  us: ['CA', 'NY', 'TX'],
  uk: ['England', 'Scotland', 'Wales'],
};

export const EMPTY_VALUES = {
  name: '',
  email: '',
  country: 'us',
  region: '',
  notes: '',
};

export function validate(values) {
  const errors = {};
  if (!values.name.trim()) errors.name = 'Name is required';
  if (!/^\S+@\S+\.\S+$/.test(values.email)) errors.email = 'Valid email is required';
  if (!values.region) errors.region = 'Region is required';
  return errors;
}

export default function OrderForm({ onSubmit, onCountryChange }) {
  const [values, setValues] = useState(EMPTY_VALUES);
  const [errors, setErrors] = useState({});

  function handleChange(e) {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
  }

  // Country drives the region list, so the region is the only dependent field cleared here.
  function handleCountryChange(e) {
    const country = e.target.value;
    setValues((prev) => ({ ...prev, country, region: '' }));
    onCountryChange?.(country);
  }

  function handleSubmit(e) {
    e.preventDefault();
    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      onSubmit?.(values);
    }
  }

  function handleReset() {
    setValues(EMPTY_VALUES);
    setErrors({});
    // Keep the parent in step with the form's country after an explicit reset.
    onCountryChange?.(EMPTY_VALUES.country);
  }

  const regionOptions = REGIONS[values.country] ?? [];

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div>
        <label htmlFor="name">Name</label>
        <input id="name" name="name" value={values.name} onChange={handleChange} />
        {errors.name && <span role="alert">{errors.name}</span>}
      </div>

      <div>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" value={values.email} onChange={handleChange} />
        {errors.email && <span role="alert">{errors.email}</span>}
      </div>

      <div>
        <label htmlFor="country">Country</label>
        <select id="country" name="country" value={values.country} onChange={handleCountryChange}>
          <option value="us">US</option>
          <option value="uk">UK</option>
        </select>
      </div>

      <div>
        <label htmlFor="region">Region</label>
        <select id="region" name="region" value={values.region} onChange={handleChange}>
          <option value="">Select a region</option>
          {regionOptions.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        {errors.region && <span role="alert">{errors.region}</span>}
      </div>

      <div>
        <label htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" value={values.notes} onChange={handleChange} />
      </div>

      <button type="submit">Place order</button>
      <button type="button" onClick={handleReset}>Reset</button>
    </form>
  );
}
