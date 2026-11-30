import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { parseResume, uploadResumeMatch } from "../../../../../api/recruitment.api";
import AddCandidateWizard from "./AddCandidateWizard";

jest.mock("../../../../../api/recruitment.api");

test("shows recruiter names and emails while keeping employee IDs as option values", () => {
  render(<AddCandidateWizard open jobs={[]} initialImport={{ parsed: {}, jobId: 1 }}
    recruiters={[{ employee_id: 42, name: "Anita", email: "anita@example.com" }]} />);
  expect(screen.getByRole("option", { name: "Anita · anita@example.com" }).value).toBe("42");
});

test("opens the populated review form after a resume is uploaded", async () => {
  parseResume.mockResolvedValue({
    name: "Anita Sharma",
    email: "anita@example.com",
    phone: "+919876543210",
    gender: "Female",
    experience: 5.5,
    relevant_experience: 3.5,
    notice_period_serving: true,
    skills: ["Java", "MySQL"],
  });
  const { container } = render(<AddCandidateWizard open jobs={[]} recruiters={[]} />);
  const file = new File(["sample"], "resume.pdf", { type: "application/pdf" });
  fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } });

  expect(await screen.findByDisplayValue("Anita Sharma")).toBeDefined();
  expect(screen.getByDisplayValue("anita@example.com")).toBeDefined();
  expect(screen.getByDisplayValue("+919876543210")).toBeDefined();
  expect(screen.getByDisplayValue("Female")).toBeDefined();
  expect(screen.getByDisplayValue("5.5")).toBeDefined();
  expect(screen.getByDisplayValue("3.5")).toBeDefined();
  expect(screen.getByRole("checkbox", { name: "Yes, currently serving" }).checked).toBe(true);
  expect(screen.getByDisplayValue("Java, MySQL")).toBeDefined();
  expect(parseResume).toHaveBeenCalledTimes(1);
  expect(uploadResumeMatch).not.toHaveBeenCalled();
});
