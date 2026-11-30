import { ERR } from "../../../../utils/toastMessages";
import { apiErrorToast } from "../../../../utils/ToastControllers";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { listEmployees, createEmployee } from "../../../../api/employee.api";
import { listOffices } from "../../../../api/office.api";
import { getErrorMessage } from "../../../../api/client";
import { parseEmployeeCsv, mapCsvRowToEmployee } from "../../../../utils/employeeCsvImport";
import { downloadEmployeeCsv } from "../../../../utils/employeeCsvExport";
import { successToast, errorToast } from "../../../../utils/ToastControllers";
import { getEmployeeStatus } from "../../../../utils/employeeStatus";
import "../../../../utils/employeeDisplay";
function assignmentOptions(employees, idField, labelField) {
  const options = new Map();
  for (const employee of employees) {
    if (employee[idField] == null) continue;
    const value = String(employee[idField]);
    const option = options.get(value) || { value, label: employee[labelField] || value, count: 0 };
    option.count += 1;
    options.set(value, option);
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function useEmployeeData() {
  const csvInputRef = useRef(null);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("grid");
  const [selectedTab, setSelectedTab] = useState("All");
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState(new Set());
  const [filterDept, setFilterDept] = useState(new Set());
  const [filterType, setFilterType] = useState(new Set());
  const [filterBranch, setFilterBranch] = useState(new Set());
  const [filterDesignation, setFilterDesignation] = useState(new Set());
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const refreshEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data, meta }, offices] = await Promise.all([
        listEmployees({ limit: 100 }),
        listOffices().catch(() => []),
      ]);
      const allEmployees = [...data];
      for (let page = 2; page <= (meta?.totalPages || 1); page += 1) {
        const result = await listEmployees({ page, limit: 100 });
        allEmployees.push(...result.data);
      }
      const branchNames = new Map(offices.map((office) => [String(office.office_id), office.office_name]));
      setEmployees(allEmployees.map((employee) => ({
        ...employee,
        branch_name: branchNames.get(String(employee.office_id)) || employee.location,
      })));
    } catch (err) {
      errorToast(getErrorMessage(err, ERR.LOAD_FAILED("employee list")));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { refreshEmployees(); }, [refreshEmployees]);
  const deptOptions = useMemo(() => {
    const counts = {};
    employees.forEach((e) => {
      const d = e.department_name || "General";
      counts[d] = (counts[d] || 0) + 1;
    });
    return Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, count]) => ({ value: name, label: name, count }));
  }, [employees]);
  const statusOptions = useMemo(() => {
    const counts = {};
    employees.forEach((e) => {
      const { label } = getEmployeeStatus(e);
      counts[label] = (counts[label] || 0) + 1;
    });
    return Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([value, count]) => ({ value, label: value, count }));
  }, [employees]);
  const typeOptions = useMemo(() => {
    const counts = {};
    employees.forEach((employee) => {
      const type = employee.employee_type || "Full-Time";
      counts[type] = (counts[type] || 0) + 1;
    });
    return Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([value, count]) => ({ value, label: value, count }));
  }, [employees]);
  const filteredEmployees = useMemo(() => {
    let list = employees;
    if (filterStatus.size > 0) {
      list = list.filter((e) => {
        const { label } = getEmployeeStatus(e);
        return filterStatus.has(label);
      });
    }
    if (filterDept.size > 0) {
      list = list.filter((e) => filterDept.has(e.department_name || "General"));
    }
    if (filterType.size > 0) {
      list = list.filter((e) => filterType.has(e.employee_type || "Full-Time"));
    }
    if (filterBranch.size) list = list.filter((e) => filterBranch.has(String(e.office_id)));
    if (filterDesignation.size) list = list.filter((e) => filterDesignation.has(String(e.designation_id)));
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((e) => {
        const name = [e.first_name, e.last_name].filter(Boolean).join(" ").toLowerCase();
        return (
          name.includes(q) ||
          e.email?.toLowerCase().includes(q) ||
          e.emp_code?.toLowerCase().includes(q) ||
          e.department_name?.toLowerCase().includes(q) ||
          e.emp_job_title?.toLowerCase().includes(q) ||
          e.mobile?.includes(q)
        );
      });
    }
    return list;
  }, [employees, search, filterStatus, filterDept, filterType, filterBranch, filterDesignation]);
  const activeFilterCount = filterStatus.size + filterDept.size + filterType.size + filterBranch.size + filterDesignation.size;
  const branchOptions = useMemo(() => assignmentOptions(employees, "office_id", "branch_name"), [employees]);
  const designationOptions = useMemo(() => assignmentOptions(employees, "designation_id", "designation_name"), [employees]);
  const clearAllFilters = useCallback(() => {
    setFilterStatus(new Set());
    setFilterDept(new Set());
    setFilterType(new Set());
    setFilterBranch(new Set());
    setFilterDesignation(new Set());
    setSearch("");
  }, []);
  const activePills = useMemo(() => {
    const pills = [];
    filterStatus.forEach((v) =>
      pills.push({
        id: `status:${v}`,
        label: `Status: ${v}`,
        remove: () => setFilterStatus((s) => { const n = new Set(s); n.delete(v); return n; }),
      })
    );
    filterDept.forEach((v) =>
      pills.push({
        id: `dept:${v}`,
        label: `Dept: ${v}`,
        remove: () => setFilterDept((s) => { const n = new Set(s); n.delete(v); return n; }),
      })
    );
    filterType.forEach((v) =>
      pills.push({
        id: `type:${v}`,
        label: `Type: ${v}`,
        remove: () => setFilterType((s) => { const n = new Set(s); n.delete(v); return n; }),
      })
    );
    for (const [label, options, selection, setSelection] of [
      ["Location", branchOptions, filterBranch, setFilterBranch],
      ["Designation", designationOptions, filterDesignation, setFilterDesignation],
    ]) {
      for (const value of selection) {
        pills.push({
          id: `${label}:${value}`,
          label: `${label}: ${options.find((option) => option.value === value)?.label || value}`,
          remove: () => setSelection((current) => new Set([...current].filter((item) => item !== value))),
        });
      }
    }
    return pills;
  }, [filterStatus, filterDept, filterType, branchOptions, filterBranch, designationOptions, filterDesignation]);
  const handleCsvImport = useCallback(
    (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (event) => {
        let rows = [];
        try { rows = parseEmployeeCsv(event.target.result); }
        catch (err) { apiErrorToast(err, "Failed to parse CSV. Check file format."); e.target.value = ""; return; }
        const codeToId = new Map();
        employees.forEach((emp) => { if (emp.emp_code) codeToId.set(String(emp.emp_code), emp.employee_id); });
        let created = 0, failed = 0;
        for (const row of rows) {
          const { employee, contactInfo, bankDetails, managerEmployeeNumber } = mapCsvRowToEmployee(row);
          if (!employee.first_name && !employee.email) continue;
          const reportingTo =
            managerEmployeeNumber && codeToId.has(managerEmployeeNumber)
              ? codeToId.get(managerEmployeeNumber)
              : null;
          try {
            await createEmployee({
              ...employee,
              role_id: Number(employee.role) || 2,
              reporting_to: reportingTo,
              contactInfo,
              bankDetails,
            });
            created++;
          } catch { failed++; }
        }
        await refreshEmployees();
        if (created) successToast(`${created} employee(s) imported from CSV`);
        if (failed) errorToast(`${failed} row(s) failed to import`);
        e.target.value = "";
      };
      reader.readAsText(file);
    },
    [employees, refreshEmployees]
  );
  const handleCsvExport = useCallback(() => {
    if (!employees.length) { errorToast("No employees found to export."); return; }
    downloadEmployeeCsv(employees, `employees-${new Date().toISOString().slice(0, 10)}.csv`);
    successToast("Employee list exported");
  }, [employees]);
  const filterSections = useMemo(
    () => [
      { id: "status", label: "Status", options: statusOptions, selected: filterStatus, onChange: setFilterStatus },
      { id: "dept", label: "Department", options: deptOptions, selected: filterDept, onChange: setFilterDept },
      { id: "type", label: "Employee Type", options: typeOptions, selected: filterType, onChange: setFilterType },
      { id: "branch", label: "Location", options: branchOptions, selected: filterBranch, onChange: setFilterBranch },
      { id: "designation", label: "Designation", options: designationOptions, selected: filterDesignation, onChange: setFilterDesignation },
    ],
    [statusOptions, deptOptions, typeOptions, filterStatus, filterDept, filterType, branchOptions, filterBranch, designationOptions, filterDesignation]
  );
  return {
    csvInputRef,
    employees,
    refreshEmployees,
    loading,
    viewMode,
    setViewMode,
    selectedTab,
    setSelectedTab,
    search,
    setSearch,
    filterPanelOpen,
    setFilterPanelOpen,
    filteredEmployees,
    activeFilterCount,
    activePills,
    clearAllFilters,
    filterSections,
    handleCsvImport,
    handleCsvExport,
  };
}
