export const CATEGORIES = [
  { value: "", label: "Select a category" },
  { value: "clothing", label: "Clothing" },
  { value: "electronics", label: "Electronics" },
];

// Subcategory options depend on the selected category.
export const SUBCATEGORIES = {
  clothing: ["Shirts", "Pants", "Shoes"],
  electronics: ["Phones", "Laptops"],
};

export function emptyValues() {
  return {
    name: "",
    email: "",
    quantity: "",
    category: "",
    subcategory: "",
  };
}
