// Diagnostic: separates "values overwritten" from "remounted" on the BEFORE component.
// Each assertion names the hypothesis it rules in or out.
import { render, screen, fireEvent } from "@testing-library/react";
import ProfileFormBefore from "./ProfileForm.before.jsx";

it("before: changing region overwrites name/email (overwrite, not remount)", () => {
  render(<ProfileFormBefore onSubmit={() => {}} />);

  const nameInput = screen.getByLabelText("Name");
  fireEvent.change(nameInput, { target: { value: "Ada" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@x.io" } });
  expect(nameInput.value).toBe("Ada");

  fireEvent.change(screen.getByLabelText("Region"), { target: { value: "CA" } });

  // Overwrite: the effect replaced the whole form with EMPTY_FORM.
  expect(screen.getByLabelText("Name").value).toBe("");
  expect(screen.getByLabelText("Email").value).toBe("");
  expect(screen.getByLabelText("City").value).toBe("Toronto");

  // Not a remount: the same input element is still in the DOM.
  // If this failed, a key change or conditional unmount would be the cause instead.
  expect(screen.getByLabelText("Name")).toBe(nameInput);
});
