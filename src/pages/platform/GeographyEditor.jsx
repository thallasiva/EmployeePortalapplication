import React, { useCallback, useEffect, useState } from "react";
import api, { getErrorMessage, unwrap } from "../../api/client";

const field = "rounded-md border bg-white px-3 py-2 text-sm";
const configs = {
  countries: { key: "country", fields: [["country_code", "Country code"], ["country_name", "Country name"],
    ["default_currency", "Default currency"], ["default_timezone", "Default timezone"]] },
  regions: { key: "region", fields: [["region_code", "Region code"], ["region_name", "Region name"]] },
};

export default function GeographyEditor({ type }) {
  const { key, fields } = configs[type];
  const endpoint = `/geography/${type}`;
  const idField = `${key}_id`;
  const [rows, setRows] = useState(null);
  const [countries, setCountries] = useState([]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [records, countryRows] = await Promise.all([
      api.get(endpoint).then(unwrap),
      type === "regions" ? api.get("/geography/countries").then(unwrap) : Promise.resolve([]),
    ]);
    setRows(records);
    setCountries(countryRows);
  }, [endpoint, type]);
  useEffect(() => { load().catch((err) => setError(getErrorMessage(err))); }, [load]);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const values = Object.fromEntries(fields.map(([name]) => [name, form[name] || null]));
      const payload = { ...values, status: form.status, ...(type === "regions" ? { country_id: Number(form.country_id) } : {}) };
      if (form[idField]) await api.put(`${endpoint}/${form[idField]}`, payload);
      else await api.post(endpoint, payload);
      setForm(null);
      await load();
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <button type="button" className={field} onClick={() => { setError(""); setForm({ status: "Active" }); }}>Add {key}</button>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {form && <form className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4" onSubmit={save}>
      {type === "regions" && <label className="grid gap-1 text-sm">Country
        <select required className={field} value={form.country_id || ""} onChange={(event) => setForm({ ...form, country_id: event.target.value })}>
          <option value="">Choose country</option>{countries.map((country) =>
            <option key={country.country_id} value={country.country_id}>{country.country_name}</option>)}
        </select>
      </label>}
      {fields.map(([name, label], index) => <label key={name} className="grid gap-1 text-sm">{label}
        <input required={index < 2} className={field} value={form[name] || ""} onChange={(event) => setForm({ ...form, [name]: event.target.value })} />
      </label>)}
      <label className="grid gap-1 text-sm">Status
        <select className={field} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
          <option>Active</option><option>Inactive</option>
        </select>
      </label>
      <button disabled={busy} className={field}>Save {key}</button>
      <button type="button" disabled={busy} className={field} onClick={() => setForm(null)}>Cancel</button>
    </form>}
    {rows == null && !error && <p role="status">Loading…</p>}
    {rows?.length === 0 && <p className="text-sm">No {type} configured.</p>}
    {rows?.length > 0 && <ul className="divide-y rounded-lg border bg-white">
      {rows.map((row) => <li key={row[idField]} className="flex items-center justify-between gap-3 p-3 text-sm">
        <span>{row[`${key}_name`]} ({row[`${key}_code`]}) · {row.status}</span>
        <button type="button" className={field} onClick={() => { setError(""); setForm(row); }}>Edit</button>
      </li>)}
    </ul>}
  </div>;
}
