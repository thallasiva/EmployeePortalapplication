import apiClient from "./client";
import { listRecruiters } from "./recruitment.api";

jest.mock("./client", () => ({ __esModule: true, default: { get: jest.fn() } }));

test("displays recruiter names when the database full name is null", async () => {
  apiClient.get.mockResolvedValue({ data: { data: [
    { employee_id: 42, name: null, first_name: "Anita", last_name: null },
    { employee_id: 43, name: "Vikram Rao", first_name: "Vikram", last_name: "Rao" },
  ] } });
  const recruiters = await listRecruiters();
  expect(recruiters.map(({ employee_id, name }) => [employee_id, name])).toEqual([
    [42, "Anita"],
    [43, "Vikram Rao"],
  ]);
});
