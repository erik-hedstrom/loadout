import { useState } from "react";
import { CATEGORIES, SUBCATEGORIES, emptyValues } from "./formConfig";

export function validate(values) {
  const errors = {};
  if (!values.name.trim()) errors.name = "Name is required";
  if (!/^\S+@\S+\.\S+$/.test(values.email)) errors.email = "Valid email is required";
  if (!values.category) errors.category = "Category is required";
  if (values.category && !values.subcategory) errors.subcategory = "Subcategory is required";
  const qty = Number(values.quantity);
  if (!Number.isInteger(qty) || qty < 1) errors.quantity = "Quantity must be at least 1";
  return errors;
}

export function OrderForm({ onSubmit }) {
  const [values, setValues] = useState(() => emptyValues());
  const [errors, setErrors] = useState({});

  function handleChange(e) {
    const { name, value } = e.target;
    setValues((prev) => ({
      ...prev,
      [name]: value,
      // Dependent field: subcategory options belong to the category, so only it is cleared.
      ...(name === "category" ? { subcategory: "" } : {}),
    }));
    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) onSubmit(values);
  }

  function handleReset() {
    setValues(emptyValues());
    setErrors({});
  }

  const subcategoryOptions = SUBCATEGORIES[values.category] ?? [];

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
        <label htmlFor="quantity">Quantity</label>
        <input id="quantity" name="quantity" type="number" value={values.quantity} onChange={handleChange} />
        {errors.quantity && <span role="alert">{errors.quantity}</span>}
      </div>

      <div>
        <label htmlFor="category">Category</label>
        <select id="category" name="category" value={values.category} onChange={handleChange}>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
        {errors.category && <span role="alert">{errors.category}</span>}
      </div>

      <div>
        <label htmlFor="subcategory">Subcategory</label>
        <select
          id="subcategory"
          name="subcategory"
          value={values.subcategory}
          onChange={handleChange}
          disabled={!values.category}
        >
          <option value="">Select a subcategory</option>
          {subcategoryOptions.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {errors.subcategory && <span role="alert">{errors.subcategory}</span>}
      </div>

      <button type="submit">Place order</button>
      <button type="button" onClick={handleReset}>Reset</button>
    </form>
  );
}
