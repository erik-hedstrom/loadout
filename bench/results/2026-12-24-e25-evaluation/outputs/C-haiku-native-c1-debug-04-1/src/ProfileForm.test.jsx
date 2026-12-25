import { render, screen, fireEvent } from "@testing-library/react";
import { vi } from "vitest";
import ProfileForm from "./ProfileForm.jsx";

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("ProfileForm: dependent region/city", () => {
  it("keeps name and email when region changes", () => {
    render(<ProfileForm onSubmit={() => {}} />);
    fill("Name", "Ada");
    fill("Email", "ada@x.io");

    fill("Region", "CA");

    expect(screen.getByLabelText("Name").value).toBe("Ada");
    expect(screen.getByLabelText("Email").value).toBe("ada@x.io");
  });

  it("resets city to the first option of the new region", () => {
    render(<ProfileForm onSubmit={() => {}} />);
    expect(screen.getByLabelText("City").value).toBe("New York");

    fill("Region", "CA");

    expect(screen.getByLabelText("City").value).toBe("Toronto");
    const options = [...screen.getByLabelText("City").options].map((o) => o.value);
    expect(options).toEqual(["Toronto", "Vancouver"]);
  });

  it("does not remount the form when region changes", () => {
    render(<ProfileForm onSubmit={() => {}} />);
    const nameInput = screen.getByLabelText("Name");
    fill("Region", "CA");
    expect(screen.getByLabelText("Name")).toBe(nameInput);
  });
});

describe("ProfileForm: submit and validation", () => {
  it("shows errors and does not submit when fields are empty", () => {
    const onSubmit = vi.fn();
    render(<ProfileForm onSubmit={onSubmit} />);

    fireEvent.click(screen.getByText("Save"));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Name is required")).toBeTruthy();
    expect(screen.getByText("Email must contain @")).toBeTruthy();
  });

  it("submits the current values, including after a region change", () => {
    const onSubmit = vi.fn();
    render(<ProfileForm onSubmit={onSubmit} />);
    fill("Name", "Ada");
    fill("Email", "ada@x.io");
    fill("Region", "CA");

    fireEvent.click(screen.getByText("Save"));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Ada",
      email: "ada@x.io",
      region: "CA",
      city: "Toronto",
    });
  });
});

describe("ProfileForm: explicit reset", () => {
  it("clears all fields and errors", () => {
    const onSubmit = vi.fn();
    render(<ProfileForm onSubmit={onSubmit} />);
    fill("Name", "Ada");
    fill("Email", "ada@x.io");
    fill("Region", "CA");

    fireEvent.click(screen.getByText("Reset"));

    expect(screen.getByLabelText("Name").value).toBe("");
    expect(screen.getByLabelText("Email").value).toBe("");
    expect(screen.getByLabelText("Region").value).toBe("US");
    expect(screen.getByLabelText("City").value).toBe("New York");
  });
});
