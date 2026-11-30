import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createBulkResumeBatch, getBulkResumeManifest, getBulkResumeResults, listBulkResumeBatches,
  reviewBulkResume, uploadBulkResume,
} from "../../../../../api/recruitment.api";
import BulkResumeImport from "./BulkResumeImport";

jest.mock("../../../../../api/recruitment.api");

test("uploads seven selected PDF and DOCX files without submitting a parent form", async () => {
  const batch = { batch_id: 1, expected_files: 7, job_req_id: 2, job_title: "Developer" };
  listBulkResumeBatches.mockResolvedValue([batch]);
  createBulkResumeBatch.mockResolvedValue(batch);
  getBulkResumeManifest.mockResolvedValue([]);
  uploadBulkResume.mockResolvedValue(null);
  getBulkResumeResults.mockResolvedValue({
    batch, counts: { uploaded: 7, ready: 0, failed: 0, shortlisted: 0 },
    rows: [], total: 0, shortlistThreshold: 80,
  });
  const onSubmit = jest.fn(event => event.preventDefault());
  const { container } = render(<form onSubmit={onSubmit}><BulkResumeImport open jobs={[{ job_req_id: 2, title: "Developer" }]} /></form>);
  fireEvent.change(screen.getByLabelText("Job"), { target: { value: "2" } });
  const files = Array.from({ length: 7 }, (_, index) => new File(["resume"], `cv-${index}.${index % 2 ? "docx" : "pdf"}`));
  const picker = container.querySelector('input[type="file"]');
  expect(picker.multiple).toBe(true);
  fireEvent.change(picker, { target: { files: files.slice(0, 3) } });
  expect(screen.getByText("3 CVs selected")).toBeDefined();
  fireEvent.change(picker, { target: { files: files.slice(3) } });
  expect(screen.getByText("7 CVs selected")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Upload CVs" }));
  await waitFor(() => expect(uploadBulkResume).toHaveBeenCalledTimes(7));
  expect(createBulkResumeBatch).toHaveBeenCalledWith(2, 7);
  expect(uploadBulkResume).toHaveBeenLastCalledWith("1", 7, files[6]);
  expect(onSubmit).not.toHaveBeenCalled();
  await screen.findByText("7/7 uploaded");
});

test("shows a suggested shortlist independently of the recruiter's saved decision", async () => {
  const batch = { batch_id: 1, expected_files: 1, job_req_id: 2, job_title: "Developer", created_at: "2026-11-30" };
  const row = { slot: 1, file_name: "resume.pdf", status: "ready", match_score: 90, decision: "pending",
    result: { name: "Example Candidate", matching: { recommendation: "Highly Suitable", matched: ["Java"] } } };
  listBulkResumeBatches.mockResolvedValue([batch]);
  getBulkResumeResults.mockImplementation(async () => ({
    batch, counts: { uploaded: 1, ready: 1, failed: 0, shortlisted: Number(row.decision === "shortlisted") },
    rows: [{ ...row }], total: 1, shortlistThreshold: 80,
  }));
  reviewBulkResume.mockImplementation(async (_batch, _slot, decision) => { row.decision = decision; });
  render(<BulkResumeImport open jobs={[]} />);
  await screen.findByRole("option", { name: /Developer/ });
  fireEvent.change(screen.getByLabelText("Batch"), { target: { value: "1" } });
  const decision = await screen.findByRole("combobox", { name: "Shortlist decision for Example Candidate" });
  expect(screen.getByText("90%")).toBeDefined();
  expect(decision.value).toBe("pending");
  fireEvent.change(decision, { target: { value: "shortlisted" } });
  await waitFor(() => expect(decision.value).toBe("shortlisted"));
  expect(reviewBulkResume).toHaveBeenCalledWith("1", 1, "shortlisted");
});
