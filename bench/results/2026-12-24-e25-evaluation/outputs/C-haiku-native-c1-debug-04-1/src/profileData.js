// Shared form data. Region drives which cities are valid.
export const CITIES = {
  US: ["New York", "Austin"],
  CA: ["Toronto", "Vancouver"],
};

export const REGIONS = Object.keys(CITIES);

export const EMPTY_FORM = {
  name: "",
  email: "",
  region: "US",
  city: CITIES.US[0],
};

export function validate(values) {
  const errors = {};
  if (!values.name.trim()) errors.name = "Name is required";
  if (!values.email.includes("@")) errors.email = "Email must contain @";
  return errors;
}
