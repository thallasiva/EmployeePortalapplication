import React, { useEffect, useState } from "react";
import api, { getErrorMessage, unwrap } from "../../api/client";

const keyOf = ({ module, action }) => `${module}:${action}`;
const input = "rounded-md border bg-white px-2 py-2 text-sm";

export default function PermissionMatrix() {
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [roleId, setRoleId] = useState("");
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(new Set());
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([api.get("/access-control/roles").then(unwrap), api.get("/access-control/permissions").then(unwrap)])
      .then(([roleRows, permissions]) => {
        if (active) {
          setRoles(roleRows.filter((role) => role.role_key !== "SUPER_ADMIN"));
          setCatalog(permissions);
        }
      }).catch((err) => { if (active) setMessage(getErrorMessage(err)); });
    return () => { active = false; };
  }, []);
  const fetchRole = async (id) => {
    const data = unwrap(await api.get(`/access-control/roles/${id}/permissions`));
    return new Set(data.permissions.filter((item) => Number(item.allowed) === 1).map(keyOf));
  };
  async function select(id, copy = false) {
    setMessage("");
    setBusy(true);
    if (!copy) { setRoleId(id); setSaved(null); }
    try {
      if (!id) return;
      const allowed = await fetchRole(id);
      setDraft(allowed);
      if (!copy) setSaved(allowed);
    } catch (err) { setMessage(getErrorMessage(err)); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      await api.put(`/access-control/roles/${roleId}/permissions`, {
        permissions: catalog.map((item) => ({ module: item.module, action: item.action, allowed: draft.has(keyOf(item)) })),
      });
      setSaved(draft);
      setMessage("Role permissions saved.");
    } catch (err) { setMessage(getErrorMessage(err)); }
    finally { setBusy(false); }
  }
  const modules = [...new Set(catalog.map((item) => item.module))];
  const actions = [...new Set(catalog.map((item) => item.action))];
  const known = new Set(catalog.map(keyOf));
  function toggle(keys, enabled) {
    setDraft((current) => {
      const next = new Set(current);
      for (const key of keys) { if (enabled) next.add(key); else next.delete(key); }
      return next;
    });
  }
  return <div className="space-y-4">
    <label className="flex items-center gap-2 text-sm">Role
      <select className={input} value={roleId} disabled={busy} onChange={(event) => select(event.target.value)}>
        <option value="">Choose a role</option>{roles.map((role) => <option key={role.role_id} value={role.role_id}>{role.role_name}</option>)}
      </select>
    </label>
    {message && <p role="status" className="text-sm">{message}</p>}
    {saved && <fieldset disabled={busy} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button className={input} type="button" onClick={() => toggle(known, true)}>Select all</button>
        <button className={input} type="button" onClick={() => toggle(known, false)}>Clear all</button>
        <button className={input} type="button" onClick={() => setDraft(saved)}>Reset changes</button>
        <select className={input} aria-label="Copy permissions from another role" value="" onChange={(event) => select(event.target.value, true)}>
          <option value="">Copy from another role</option>
          {roles.filter((role) => String(role.role_id) !== roleId).map((role) =>
            <option key={role.role_id} value={role.role_id}>{role.role_name}</option>)}
        </select>
      </div>
      <div className="overflow-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100"><tr><th className="p-2">Module</th>{actions.map((action) =>
            <th key={action} scope="col" className="p-2 capitalize">{action}</th>)}</tr></thead>
          <tbody className="divide-y">{modules.map((module) => {
            const keys = actions.map((action) => `${module}:${action}`).filter((key) => known.has(key));
            return <tr key={module}><th scope="row" className="p-2 text-left font-medium">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={keys.every((key) => draft.has(key))} onChange={(event) => toggle(keys, event.target.checked)} />
                {module.replaceAll("_", " ")}
              </label>
            </th>{actions.map((action) => {
              const key = `${module}:${action}`;
              return <td className="p-2" key={action}>{known.has(key) && <input type="checkbox"
                aria-label={`${action} ${module}`} checked={draft.has(key)} onChange={(event) => toggle([key], event.target.checked)} />}</td>;
            })}</tr>;
          })}</tbody>
        </table>
      </div>
      <button type="button" className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white" disabled={!catalog.length} onClick={save}>Save permissions</button>
    </fieldset>}
  </div>;
}
