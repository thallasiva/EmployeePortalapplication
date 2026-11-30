import React, { useEffect, useState } from "react";
import { getErrorMessage } from "../../../../api/client";
import { transferEmployee } from "../../../../api/employee.api";
import { listOffices } from "../../../../api/office.api";

export default function EmployeeBranchTransfer({ employee, onTransferred }) {
  const [open, setOpen] = useState(false);
  const [offices, setOffices] = useState(null);
  const [destination, setDestination] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    listOffices().then((rows) => {
      if (active) setOffices(rows);
    }).catch((err) => {
      if (active) setError(getErrorMessage(err, "Could not load locations"));
    });
    return () => { active = false; };
  }, [open]);

  const locations = (offices || []).filter((office) =>
    Number(office.company_id) === Number(employee.company_id)
    && Number(office.office_id) !== Number(employee.office_id)
    && office.status === "Active");

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await transferEmployee(employee.employee_id, {
        branch_id: Number(destination),
        department_id: employee.department_id ?? null,
      });
      setOpen(false);
      setStatus("Employee location updated.");
      await onTransferred();
    } catch (err) {
      setError(getErrorMessage(err, "Could not update employee location"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-4 border-t pt-4">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {status && <p role="status" className="text-sm text-slate-700">{status}</p>}
      {open ? (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">Destination branch
            <select required value={destination} onChange={(event) => setDestination(event.target.value)}
              disabled={saving || !locations.length} className="block rounded-md border p-2">
              <option value="">{offices ? "Choose a branch" : "Loading branches…"}</option>
              {locations.map((office) => <option key={office.office_id} value={office.office_id}>{office.office_name} ({office.branch_code})</option>)}
            </select>
          </label>
          <button type="submit" disabled={saving || !destination} className="rounded-md bg-orange-600 px-3 py-2 text-sm text-white disabled:opacity-50">Confirm transfer</button>
          <button type="button" disabled={saving} onClick={() => setOpen(false)} className="rounded-md border px-3 py-2 text-sm">Cancel</button>
          {offices && !locations.length && <p className="text-sm text-slate-600">No other active branches are available for this company.</p>}
        </form>
      ) : (
        <button type="button" disabled={saving} onClick={() => { setDestination(""); setError(""); setStatus(""); setOpen(true); }}
          className="rounded-md border px-3 py-2 text-sm">Transfer location</button>
      )}
    </section>
  );
}
