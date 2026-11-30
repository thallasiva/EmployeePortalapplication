import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getPhoneInterviewReadiness, listAIInterviews, listCandidates, listJobs } from "../../../api/recruitment.api";
import { AIInterviewSetup } from "./AIInterviewSetup";

jest.mock("../../../api/recruitment.api");
jest.mock("../../../utils/ToastControllers");

beforeEach(() => {
  getPhoneInterviewReadiness.mockResolvedValue({ configured: true });
  listCandidates.mockResolvedValue({ data: [] });
  listJobs.mockResolvedValue({ data: [] });
  listAIInterviews.mockResolvedValue({ data: [] });
});

test("phone interview has a dedicated scheduler and requests phone call history", async () => {
  render(<AIInterviewSetup deliveryMethod="phone" />);
  expect(screen.getByRole("heading", { name: "Phone Interview", exact: true })).toBeDefined();
  expect(screen.getByLabelText(/Call date and time/)).toBeDefined();
  await waitFor(() => expect(screen.getByRole("button", { name: "Schedule phone interview" }).disabled).toBe(false));
  expect(screen.queryByText(/Require an identity check/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Call History" }));
  await screen.findByText("No phone interviews scheduled yet.");
  expect(listAIInterviews).toHaveBeenCalledWith({ limit: 50, deliveryMethod: "phone" });
});

test("explains missing configuration and disables scheduling", async () => {
  getPhoneInterviewReadiness.mockResolvedValue({ configured: false });
  render(<AIInterviewSetup deliveryMethod="phone" />);
  await screen.findByText(/Phone calling is unavailable/);
  expect(screen.getByRole("button", { name: "Schedule phone interview" }).disabled).toBe(true);
});

test("AI interview keeps the email invitation form and email session history", async () => {
  render(<AIInterviewSetup />);
  expect(screen.getByRole("button", { name: "Send AI Interview Invitation" })).toBeDefined();
  expect(screen.queryByLabelText(/Call date and time/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Session History" }));
  await waitFor(() => expect(listAIInterviews).toHaveBeenCalledWith({ limit: 50, deliveryMethod: "email" }));
});
