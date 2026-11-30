import React, { useCallback, useEffect, useState } from "react";
import { NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { Building2, ClipboardList, CreditCard, Gauge, Layers, Users } from "lucide-react";
import api, { clearAuthSession, getErrorMessage, unwrap } from "../../api/client";
import { logout } from "../../api/auth.api";
import Company from "../admin/Company";
import PermissionMatrix from "./PermissionMatrix";
import GeographyEditor from "./GeographyEditor";

const field = "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
const button = "rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
const links = [
  ["", "Dashboard", Gauge], ["companies", "Companies", Building2],
  ["plans", "Plans & Pricing", Layers], ["subscriptions", "Subscriptions", ClipboardList],
  ["administrators", "Company Administrators", Users], ["billing", "Billing", CreditCard],
  ["permissions", "Permission Management", Layers],
  ["countries", "Countries", Layers], ["regions", "Regions", Layers],
  ["audit", "Audit Logs", ClipboardList],
];

function Table({ headers, rows, empty }) {
  if (!rows.length) return <p className="rounded-lg border bg-white p-5 text-sm text-slate-600">{empty}</p>;
  return <div className="overflow-x-auto rounded-lg border bg-white">
    <table className="w-full text-left text-sm">
      <thead className="bg-slate-100"><tr>{headers.map((label) =>
        <th key={label} scope="col" className="whitespace-nowrap p-3">{label}</th>)}</tr></thead>
      <tbody className="divide-y">{rows.map(({ id, cells }) => <tr key={id}>{cells.map((cell, index) =>
        <td key={index} className="whitespace-nowrap p-3">{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function usePlatformData(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      setError("");
      setData(unwrap(await api.get(`/platform/${path}`)));
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load platform data"));
    }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}

function DataStatus({ error }) {
  return error ? <p role="alert" className="text-red-700">{error}</p> : <p role="status">Loading…</p>;
}

function Dashboard() {
  const { data, error } = usePlatformData("overview");
  if (!data) return <DataStatus error={error} />;
  const counts = [
    ["Companies", data.companies.length],
    ["Active companies", data.companies.filter((company) => company.status === "Active").length],
    ["Branches", data.companies.reduce((total, company) => total + Number(company.branch_count), 0)],
    ["Active subscriptions", data.subscriptions.filter((item) => !item.expired && ["active", "trial"].includes(item.status)).length],
    ["Expired subscriptions", data.subscriptions.filter((item) => item.expired).length],
  ];
  return <div className="space-y-6">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {counts.map(([label, value]) => <div key={label} className="rounded-lg border bg-white p-4">
        <div className="text-sm text-slate-600">{label}</div><div className="mt-2 text-2xl font-semibold">{value}</div>
      </div>)}
    </div>
    <Table headers={["Company", "Status", "Branches", "Employees"]}
      rows={data.companies.map((company) => ({ id: company.company_id, cells: [company.company_name, company.status, company.branch_count, company.employee_count] }))}
      empty="No companies configured." />
    {data.payments.length > 0 && <Table headers={["Currency", "Recorded revenue"]}
      rows={data.payments.map((payment) => ({ id: payment.currency, cells: [payment.currency, payment.total] }))} />}
  </div>;
}

const newPlan = { name: "", price: "", currency: "INR", employee_limit: "", branch_limit: "", active: true };
function Plans() {
  const { data, error, reload } = usePlatformData("plans");
  const [form, setForm] = useState(null);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const change = (event) => setForm({ ...form, [event.target.name]: event.target.value });
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      const { plan_id, price, employee_limit, branch_limit, ...payload } = form;
      const body = { ...payload, price: Number(price), employee_limit: employee_limit ? Number(employee_limit) : null, branch_limit: branch_limit ? Number(branch_limit) : null };
      if (plan_id) await api.put(`/platform/plans/${plan_id}`, body);
      else await api.post("/platform/plans", body);
      setForm(null);
      await reload();
    } catch (err) { setSaveError(getErrorMessage(err, "Unable to save plan")); }
    finally { setSaving(false); }
  }
  if (!data) return <DataStatus error={error} />;
  return <div className="space-y-4">
    <button className={button} type="button" onClick={() => setForm(newPlan)}>Add plan</button>
    {form && <form onSubmit={save} className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4">
      {[["name", "Name", "text"], ["price", "Price", "number"], ["currency", "Currency", "text"],
        ["employee_limit", "Employee limit", "number"], ["branch_limit", "Branch limit", "number"]].map(([name, label, type]) =>
        <label key={name} className="grid gap-1 text-sm">{label}
          <input className={field} name={name} type={type} value={form[name] ?? ""} onChange={change}
            required={["name", "price", "currency"].includes(name)} min={name === "price" ? 0 : 1} step={name === "price" ? "0.01" : undefined} />
        </label>)}
      <label className="flex gap-2 p-2 text-sm"><input type="checkbox" checked={Boolean(form.active)}
        onChange={(event) => setForm({ ...form, active: event.target.checked })} /> Active</label>
      <button className={button} disabled={saving}>Save plan</button>
      <button className={field} type="button" onClick={() => setForm(null)}>Cancel</button>
      {saveError && <p role="alert" className="w-full text-red-700">{saveError}</p>}
    </form>}
    <Table headers={["Plan", "Price", "Employee limit", "Branch limit", "Status", "Actions"]} empty="No subscription plans configured."
      rows={data.map((plan) => ({ id: plan.plan_id, cells: [plan.name, `${plan.currency} ${plan.price}`,
        plan.employee_limit ?? "Unlimited", plan.branch_limit ?? "Unlimited", plan.active ? "Active" : "Inactive",
        <button type="button" className={field} onClick={() => setForm(plan)}>Edit</button>] }))} />
  </div>;
}

function Subscriptions() {
  const { data, error, reload } = usePlatformData("overview");
  const plans = usePlatformData("plans");
  const [companyId, setCompanyId] = useState("");
  const [form, setForm] = useState({ plan_id: "", status: "trial", expires_on: "", employee_limit: "" });
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const select = (event) => {
    const id = event.target.value;
    setCompanyId(id);
    const existing = data.subscriptions.find((row) => String(row.company_id) === id);
    setForm(existing ? { plan_id: existing.plan_id, status: existing.status, expires_on: existing.expires_on, employee_limit: existing.employee_limit ?? "" }
      : { plan_id: "", status: "trial", expires_on: "", employee_limit: "" });
  };
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      await api.put(`/platform/subscriptions/${companyId}`, { ...form, plan_id: Number(form.plan_id), employee_limit: form.employee_limit ? Number(form.employee_limit) : null });
      await reload();
      setMessage("Subscription saved.");
    } catch (err) { setMessage(getErrorMessage(err, "Unable to save subscription")); }
    finally { setSaving(false); }
  }
  if (!data || !plans.data) return <DataStatus error={error || plans.error} />;
  return <div className="space-y-4">
    <form onSubmit={save} className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4">
      <label className="grid gap-1 text-sm">Company<select required className={field} value={companyId} onChange={select}>
        <option value="">Choose company</option>{data.companies.map((company) =>
          <option key={company.company_id} value={company.company_id}>{company.company_name}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Plan<select required className={field} value={form.plan_id} onChange={(event) => setForm({ ...form, plan_id: event.target.value })}>
        <option value="">Choose plan</option>{plans.data.map((plan) => <option key={plan.plan_id} value={plan.plan_id}>{plan.name}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Status<select className={field} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
        {["trial", "active", "suspended", "cancelled"].map((status) => <option key={status}>{status}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Expiration<input className={field} required type="date" value={form.expires_on}
        onChange={(event) => setForm({ ...form, expires_on: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">Employee limit override<input className={field} type="number" min="1" value={form.employee_limit}
        onChange={(event) => setForm({ ...form, employee_limit: event.target.value })} /></label>
      <button className={button} disabled={saving || !companyId}>Save subscription</button>
      {message && <p role="status" className="w-full text-sm">{message}</p>}
    </form>
    <Table headers={["Company", "Plan", "Status", "Expires"]} empty="No subscriptions configured."
      rows={data.subscriptions.map((row) => ({ id: row.company_id, cells: [row.company_name, row.plan_name, row.expired ? "Expired" : row.status, row.expires_on] }))} />
  </div>;
}

function CompanyAdministrators() {
  const { data, error } = usePlatformData("overview");
  const [company, setCompany] = useState("");
  if (!data) return <DataStatus error={error} />;
  return <div className="space-y-4">
    <label className="grid w-fit gap-1 text-sm">Company<select className={field} value={company} onChange={(event) => setCompany(event.target.value)}>
      <option value="">Choose company</option>{data.companies.map((row) => <option key={row.company_id} value={row.company_id}>{row.company_name}</option>)}
    </select></label>
    {company && <AdministratorList key={company} company={company} />}
  </div>;
}

function AdministratorList({ company }) {
  const { data, error, reload } = usePlatformData(`companies/${company}/administrators`);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  async function grant(employeeId) {
    setSaving(true);
    setMessage("");
    try {
      await api.post(`/platform/companies/${company}/administrators`, { employee_id: employeeId });
      setMessage("Company Admin access assigned.");
      await reload();
    } catch (err) { setMessage(getErrorMessage(err, "Unable to assign Company Admin")); }
    finally { setSaving(false); }
  }
  if (!data) return <DataStatus error={error} />;
  return <>
    {message && <p role="status" className="text-sm">{message}</p>}
    <Table headers={["Employee", "Company Admin access"]} empty="No active employee accounts in this company."
      rows={data.map((row) => ({ id: row.employee_id, cells: [row.name, row.is_company_admin ? "Assigned"
        : <button type="button" className={field} disabled={saving} onClick={() => grant(row.employee_id)}>Assign Company Admin</button>] }))} />
  </>;
}

function PlatformRecords({ type }) {
  const { data, error } = usePlatformData(type);
  if (!data) return <DataStatus error={error} />;
  return type === "billing" ? <Table headers={["Company", "Reference", "Amount", "Paid on"]} empty="No payments recorded."
    rows={data.map((row) => ({ id: row.payment_id, cells: [row.company_name, row.reference, `${row.currency} ${row.amount}`, row.paid_on] }))} />
    : <Table headers={["Date", "Action", "Company", "Actor ID"]} empty="No platform audit events recorded."
      rows={data.map((row) => ({ id: row.event_id, cells: [row.created_at, row.action, row.company_name || "Platform", row.actor_user_id] }))} />;
}

export default function PlatformAdmin() {
  const navigate = useNavigate();
  async function signOut() {
    try { await logout(); } finally { clearAuthSession(); navigate("/login", { replace: true }); }
  }
  return <div className="min-h-screen bg-slate-50 text-slate-900 lg:grid lg:grid-cols-[240px_1fr]">
    <aside className="bg-slate-950 p-5 text-white">
      <div className="mb-5 text-lg font-semibold">HRMS Platform</div>
      <nav aria-label="Platform administration" className="grid gap-1">
        {links.map(([path, label, Icon]) => <NavLink key={path} to={path || "."} end={!path}
          className={({ isActive }) => `flex items-center gap-2 rounded-md px-3 py-2 text-sm ${isActive ? "bg-slate-700" : "text-slate-300 hover:bg-slate-800"}`}>
          <Icon size={17} aria-hidden="true" />{label}
        </NavLink>)}
      </nav>
      <button type="button" onClick={signOut} className="mt-6 px-3 py-2 text-sm text-slate-300 hover:text-white">Sign out</button>
    </aside>
    <main className="min-w-0 p-5 lg:p-8">
      <Routes>
        {[
          ["", <Dashboard />], ["companies", <Company />], ["plans", <Plans />],
          ["subscriptions", <Subscriptions />], ["administrators", <CompanyAdministrators />],
          ["permissions", <PermissionMatrix />],
          ["countries", <GeographyEditor key="countries" type="countries" />],
          ["regions", <GeographyEditor key="regions" type="regions" />],
          ["billing", <PlatformRecords key="billing" type="billing" />], ["audit", <PlatformRecords key="audit" type="audit" />],
        ].map(([path, page]) => <Route key={path} path={path} element={<>
          {path !== "companies" && <h1 className="mb-5 text-2xl font-semibold">{links.find(([link]) => link === path)[1]}</h1>}
          {page}
        </>} />)}
      </Routes>
    </main>
  </div>;
}
