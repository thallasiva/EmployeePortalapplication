import React, { useState } from "react";
import { getErrorMessage } from "../../../../api/client";
import { transferEmployee } from "../../../../api/employee.api";
import { listOffices } from "../../../../api/office.api";
import { getEmployeeDisplayName } from "../../../../utils/employeeDisplay";

export default function BulkBranchTransfer({ employees, onComplete }) {
  const [open, setOpen] = useState(false);
  const [offices, setOffices] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [destination, setDestination] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState([]);
  const people = employees.filter((employee) => selected.has(employee.employee_id));
  const companyId = people[0]?.company_id;
  const branches = offices.filter((office) => office.status === "Active"
    && Number(office.company_id) === Number(companyId)
    && people.some((employee) => Number(employee.office_id) !== Number(office.office_id)));
  const branch = branches.find((office) => String(office.office_id) === destination);
  const transfers = branch ? people.filter((employee) => Number(employee.office_id) !== Number(branch.office_id)) : [];

  async function begin() {
    setOpen(true);
    setBusy(true);
    setErrors([]);
    setStatus("");
    setSelected(new Set());
    setDestination("");
    try {
      setOffices(await listOffices());
    } catch (error) {
      setErrors([getErrorMessage(error, "Could not load branches")]);
    } finally {
      setBusy(false);
    }
  }

  function toggle(id) {
    const next = new Set(people.map((employee) => employee.employee_id));
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
    setDestination("");
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !transfers.length) return;
    setBusy(true);
    setStatus("");
    setErrors([]);
    const failures = [];
    const retryIds = new Set();
    try {
      for (const employee of transfers) {
        try {
          await transferEmployee(employee.employee_id, {
            branch_id: branch.office_id,
            department_id: employee.department_id ?? null,
          });
        } catch (error) {
          retryIds.add(employee.employee_id);
          failures.push(`${getEmployeeDisplayName(employee)} — ${getErrorMessage(error, "Transfer failed")}`);
        }
      }
      const completed = transfers.length - retryIds.size;
      setSelected(retryIds);
      setErrors(failures);
      setStatus(`${completed} transferred to ${branch.office_name}.`);
      if (completed) await onComplete();
    } finally {
      setBusy(false);
    }
  }

  if (!open) return (
    <button type="button" disabled={!employees.length} onClick={begin}
      className="rounded-md border px-3 py-2 text-sm disabled:opacity-50">Transfer employees</button>
  );

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="font-semibold">Transfer employees</h2>
      <label className="block text-sm">Employee
        <select value="" disabled={busy} className="ml-2 rounded-md border p-2"
          onChange={(event) => {
            const employee = employees.find((person) => String(person.employee_id) === event.target.value);
            if (employee) toggle(employee.employee_id);
          }}>
          <option value="">Choose an employee</option>
          {employees.filter((employee) => employee.company_id && !selected.has(employee.employee_id)
            && (!people.length || Number(employee.company_id) === Number(companyId))).map((employee) => (
              <option key={employee.employee_id} value={employee.employee_id}>
                {getEmployeeDisplayName(employee)} · {employee.branch_name || employee.location || "Unassigned"}
              </option>
          ))}
        </select>
      </label>
      {people.length > 0 && <ul className="flex flex-wrap gap-2" aria-label="Selected employees">
        {people.map((employee) => <li key={employee.employee_id}>
          <button type="button" disabled={busy} onClick={() => toggle(employee.employee_id)}
            aria-label={`Remove ${getEmployeeDisplayName(employee)}`}
            className="rounded-md border px-2 py-1 text-sm">{getEmployeeDisplayName(employee)} ×</button>
        </li>)}
      </ul>}
      <label className="block text-sm">Destination branch
        <select required disabled={busy || !branches.length} value={destination} onChange={(event) => setDestination(event.target.value)}
          className="ml-2 rounded-md border p-2">
          <option value="">Choose a branch</option>
          {branches.map((office) => <option key={office.office_id} value={office.office_id}>{office.office_name}</option>)}
        </select>
      </label>
      {people.length > 0 && !branches.length && !busy && <p className="text-sm">No other active branches are available for this selection.</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !transfers.length}
          className="rounded-md bg-orange-600 px-3 py-2 text-sm text-white disabled:opacity-50">
          {busy ? "Working…" : `Confirm transfer (${transfers.length})`}
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className="rounded-md border px-3 py-2 text-sm">Close</button>
      </div>
      {status && <p role="status" className="text-sm">{status}</p>}
      {errors.length > 0 && <ul role="alert" className="text-sm text-red-700">
        {errors.map((error, index) => <li key={index}>{error}</li>)}
      </ul>}
    </form>
  );
}
