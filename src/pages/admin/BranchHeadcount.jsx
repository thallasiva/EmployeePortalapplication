import React, { useEffect, useState } from 'react';
import client, { getErrorMessage, unwrap } from '../../api/client';
import { listDepartments, listDesignations } from '../../api/department.api';

const emptyForm = { branch_id: '', department_id: '', designation_id: '', approved_headcount: '' };
const inputClass = 'block w-full rounded-md border border-slate-300 p-2 text-sm';

export default function BranchHeadcount({ offices }) {
  const [positions, setPositions] = useState(null);
  const [branchFilter, setBranchFilter] = useState('');
  const [form, setForm] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const companyId = offices.find((office) => String(office.office_id) === form?.branch_id)?.company_id;

  useEffect(() => {
    let active = true;
    client.get('/positions').then(unwrap).then((rows) => {
      if (active) setPositions(rows);
    }).catch((err) => {
      if (active) setError(getErrorMessage(err, 'Unable to load positions'));
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setDepartments([]);
    if (companyId) {
      listDepartments({ company_id: companyId }).then((rows) => {
        if (active) setDepartments(rows);
      }).catch((err) => {
        if (active) setError(getErrorMessage(err, 'Unable to load departments'));
      });
    }
    return () => { active = false; };
  }, [companyId]);

  const departmentId = form?.department_id;
  useEffect(() => {
    let active = true;
    setDesignations([]);
    if (departmentId) {
      listDesignations({ department_id: departmentId }).then((rows) => {
        if (active) setDesignations(rows);
      }).catch((err) => {
        if (active) setError(getErrorMessage(err, 'Unable to load designations'));
      });
    }
    return () => { active = false; };
  }, [departmentId]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    const approved_headcount = Number(form.approved_headcount);
    try {
      if (form.position_id) {
        await client.patch(`/positions/${form.position_id}`, { approved_headcount });
      } else {
        await client.post('/positions', { ...form, approved_headcount });
      }
      setForm(null);
      setPositions(unwrap(await client.get('/positions')));
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to update headcount'));
    } finally {
      setSaving(false);
    }
  }

  const activeOffices = offices.filter((office) => office.status !== 'Inactive');
  const selectedBranch = offices.find((office) => String(office.office_id) === branchFilter);
  const visiblePositions = (positions || []).filter((position) =>
    !branchFilter || String(position.branch_id ?? 'unassigned') === branchFilter);
  const canAdd = branchFilter ? selectedBranch && selectedBranch.status !== 'Inactive' : activeOffices.length > 0;
  return (
    <section className="mt-6 space-y-4 rounded-xl border bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-900">Positions and Headcount</h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">Location
            <select className={inputClass} value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)}>
              <option value="">All locations</option>
              {positions?.some((position) => position.branch_id == null) && <option value="unassigned">Unassigned location</option>}
              {offices.map((office) => <option key={office.office_id} value={office.office_id}>
                {office.office_name}{office.branch_code ? ` (${office.branch_code})` : ''}
              </option>)}
            </select>
          </label>
          <button type="button" className="rounded-md border px-3 py-2 text-sm" disabled={!canAdd || !positions || saving}
            onClick={() => { setError(''); setForm({ ...emptyForm, branch_id: branchFilter }); }}>Add position</button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {form && (
        <form onSubmit={save} className="space-y-3 rounded-md border bg-slate-50 p-3">
          <fieldset disabled={saving} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {form.position_id ? <p className="text-sm">{form.designation_name} · {form.branch_name}</p> : <>
              <label className="text-sm">Branch
                <select required className={inputClass} value={form.branch_id}
                  onChange={(event) => setForm({ ...form, branch_id: event.target.value, department_id: '', designation_id: '' })}>
                  <option value="">Choose branch</option>
                  {activeOffices.map((office) => <option key={office.office_id} value={office.office_id}>{office.office_name} · {office.branch_code || office.location || office.office_id}</option>)}
                </select>
              </label>
              <label className="text-sm">Department
                <select required className={inputClass} value={form.department_id} disabled={!form.branch_id}
                  onChange={(event) => setForm({ ...form, department_id: event.target.value, designation_id: '' })}>
                  <option value="">Choose department</option>
                  {departments.map((row) => <option key={row.department_id} value={row.department_id}>{row.department_name}</option>)}
                </select>
              </label>
              <label className="text-sm">Designation
                <select required className={inputClass} value={form.designation_id} disabled={!form.department_id}
                  onChange={(event) => setForm({ ...form, designation_id: event.target.value })}>
                  <option value="">Choose designation</option>
                  {designations.map((row) => <option key={row.designation_id} value={row.designation_id}>{row.designation_name}</option>)}
                </select>
              </label>
            </>}
            <label className="text-sm">Approved headcount
              <input required type="number" min="0" max="2147483647" className={inputClass} value={form.approved_headcount}
                onChange={(event) => setForm({ ...form, approved_headcount: event.target.value })} />
            </label>
          </fieldset>
          <div className="flex justify-end gap-2">
            <button type="button" disabled={saving} onClick={() => setForm(null)} className="rounded-md border px-3 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saving} className="rounded-md bg-orange-600 px-3 py-2 text-sm text-white">{saving ? 'Saving…' : 'Save position'}</button>
          </div>
        </form>
      )}
      {visiblePositions.length ? (
        <div className="overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50"><tr>
              {['Branch', 'Department', 'Position', 'Approved', 'Filled', 'Vacant', 'Actions'].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}
            </tr></thead>
            <tbody className="divide-y">
              {visiblePositions.map((position) => <tr key={`${position.company_id}:${position.branch_id}:${position.department_id}:${position.designation_id}`}>
                {[position.branch_name || 'Unassigned', position.department_name || 'Unassigned', position.designation_name || 'Unassigned',
                  position.approved_headcount ?? 'Not set', position.filled_headcount, position.vacant_headcount ?? '—']
                  .map((value, index) => <td key={index} className="p-2">{value}</td>)}
                <td className="p-2">{position.position_id && <button type="button" disabled={saving} className="rounded-md border px-2 py-1"
                  onClick={() => { setError(''); setForm(position); }}>Edit headcount</button>}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      ) : <p className="text-sm text-slate-500">
        {positions ? (selectedBranch ? `No staffing positions configured for ${selectedBranch.office_name}.` : 'No staffing positions configured.') : error ? null : 'Loading positions…'}
      </p>}
    </section>
  );
}
