import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrderForm } from "./OrderForm";
import { OrderPage } from "./OrderPage";

function changeSelect(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

async function fillBasics(user) {
  await user.type(screen.getByLabelText("Name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Email"), "ada@example.com");
  await user.type(screen.getByLabelText("Quantity"), "3");
}

describe("OrderForm: dropdown changes", () => {
  it("diagnostic: changing category does NOT remount the name input", async () => {
    const user = userEvent.setup();
    render(<OrderForm onSubmit={() => {}} />);
    await user.type(screen.getByLabelText("Name"), "Ada");
    const before = screen.getByLabelText("Name");

    changeSelect("Category", "clothing");

    expect(screen.getByLabelText("Name")).toBe(before);
  });

  it("keeps name, email and quantity when category changes", async () => {
    const user = userEvent.setup();
    render(<OrderForm onSubmit={() => {}} />);
    await fillBasics(user);

    changeSelect("Category", "electronics");

    expect(screen.getByLabelText("Name").value).toBe("Ada Lovelace");
    expect(screen.getByLabelText("Email").value).toBe("ada@example.com");
    expect(screen.getByLabelText("Quantity").value).toBe("3");
    expect(screen.getByLabelText("Category").value).toBe("electronics");
  });

  it("clears only the subcategory when category changes", async () => {
    render(<OrderForm onSubmit={() => {}} />);
    changeSelect("Category", "clothing");
    changeSelect("Subcategory", "Shirts");

    changeSelect("Category", "electronics");

    expect(screen.getByLabelText("Subcategory").value).toBe("");
    const options = [...screen.getByLabelText("Subcategory").options].map((o) => o.value);
    expect(options).toEqual(["", "Phones", "Laptops"]);
  });
});

describe("OrderForm: validation and submission", () => {
  it("blocks submit and shows errors when required fields are missing", () => {
    const onSubmit = vi.fn();
    render(<OrderForm onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: "Place order" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });

  it("submits the entered values when valid", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<OrderForm onSubmit={onSubmit} />);
    await fillBasics(user);
    changeSelect("Category", "clothing");
    changeSelect("Subcategory", "Pants");

    fireEvent.click(screen.getByRole("button", { name: "Place order" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Ada Lovelace",
      email: "ada@example.com",
      quantity: "3",
      category: "clothing",
      subcategory: "Pants",
    });
  });

  it("keeps entered values after a category change and still submits them", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<OrderForm onSubmit={onSubmit} />);
    await fillBasics(user);
    changeSelect("Category", "electronics");
    changeSelect("Subcategory", "Laptops");

    fireEvent.click(screen.getByRole("button", { name: "Place order" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Ada Lovelace", subcategory: "Laptops" }),
    );
  });
});

describe("OrderForm: explicit reset", () => {
  it("Reset clears every field and errors", async () => {
    const user = userEvent.setup();
    render(<OrderForm onSubmit={() => {}} />);
    await fillBasics(user);
    changeSelect("Category", "clothing");
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    expect(screen.getByLabelText("Name").value).toBe("");
    expect(screen.getByLabelText("Email").value).toBe("");
    expect(screen.getByLabelText("Quantity").value).toBe("");
    expect(screen.getByLabelText("Category").value).toBe("");
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  });
});

describe("OrderPage: parent key", () => {
  it("'New order' remounts the form with empty values", async () => {
    const user = userEvent.setup();
    render(<OrderPage />);
    await fillBasics(user);

    fireEvent.click(screen.getByRole("button", { name: "New order" }));

    expect(screen.getByLabelText("Name").value).toBe("");
  });
});
