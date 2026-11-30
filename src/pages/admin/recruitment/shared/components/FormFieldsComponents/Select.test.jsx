import React from "react";
import { render, screen } from "@testing-library/react";
import { Select } from "./Select";

test("renders options with missing labels using their values", () => {
  render(<Select
    value="42"
    onChange={() => {}}
    options={["Applied", { value: "42", label: null }, { value: "43", label: "Engineer" }]}
  />);

  expect(screen.getByRole("option", { name: "Applied" }).value).toBe("Applied");
  expect(screen.getByRole("option", { name: "42" }).selected).toBe(true);
  expect(screen.getByRole("option", { name: "Engineer" }).value).toBe("43");
});
