import React, { useMemo } from "react";
import { Eye, Loader2, X } from "lucide-react";
import { Card, Btn, Select, Table, SearchBar } from "../../shared";
import CandidateStatusBadge from "../../../../../features/recruitment/components/CandidateStatusBadge";
import { STATUS_OPTS } from "../constants";
const CandidateTable = React.memo(function CandidateTable({
  loading, filtered, jobs, search, filterJob, filterStatus,
  filterSkill, filterRole, filterSource, minExperience, maxExperience,
  isRecruiter, isHRMgr, isTL,
  setSearch, setFilterJob, setFilterStatus,
  setFilterSkill, setFilterRole, setFilterSource, setMinExperience, setMaxExperience,
  setDetail, updateStatus, tableRef
}) {
  const jobOpts = useMemo(() => [
    { value: "", label: "All Jobs" },
    ...jobs.map((job) => ({
      value: String(job.job_req_id),
      label: job.title || job.job_req_code || `Job #${job.job_req_id}`,
    }))
  ], [jobs]);
  const statusOpts = useMemo(() => [
    { value: "", label: "All Statuses" },
    ...STATUS_OPTS.map((s) => ({ value: s, label: s }))
  ], []);
  const columns = useMemo(() => [
    { header: "ID", key: "candidate_code", width: 90 },
    { header: "Name", key: "name", render: (v, row) =>
      <div>
        <div className="font-semibold text-gray-900">{v}</div>
        <div className="text-[11px] text-gray-500">{row.email}</div>
      </div>
    },
    { header: "Applied For", key: "job_title", render: (v, row) =>
      <div>
        <div className="font-medium">{v}</div>
        <div className="text-[11px] text-gray-500">{row.job_client}</div>
      </div>
    },
    { header: "Experience", key: "total_experience", render: (v) => (v || 0) + " Yrs" },
    { header: "Current CTC", key: "current_ctc", render: (v) => v ? (v / 100000).toFixed(1) + " LPA" : "N/A" },
    { header: "Expected CTC", key: "expected_ctc", render: (v) => v ? (v / 100000).toFixed(1) + " LPA" : "N/A" },
    { header: "Notice", key: "notice_period_serving", render: (v) => v ? "Serving" : "Immediate" },
    { header: "Status", key: "status", render: (v) => <CandidateStatusBadge status={v} /> },
    { header: "Source", key: "source" },
    { header: "", key: "candidate_id", width: 180, render: (_, row) =>
      <div className="flex gap-1 flex-wrap">
        <Btn size="sm" variant="ghost" icon={<Eye size={14} />} onClick={(e) => { e.stopPropagation(); setDetail(row); }}>View</Btn>
      </div>
    }
  ], [setDetail]);
  return (
    <div ref={tableRef} className="scroll-mt-4">
      <Card style={{ padding: 0 }}>
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-gray-100 flex-wrap">
          <SearchBar value={search} onChange={setSearch} placeholder="Search by name, email, ID..." />
          <Select value={filterJob} onChange={(e) => setFilterJob(e.target.value)} options={jobOpts} />
          <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} options={statusOpts} />
          <input value={filterSkill} onChange={(e) => setFilterSkill(e.target.value)} placeholder="Skill"
            aria-label="Filter by skill" className="h-9 w-28 rounded-lg border border-gray-200 px-2.5 text-xs" />
          <input value={filterRole} onChange={(e) => setFilterRole(e.target.value)} placeholder="Role"
            aria-label="Filter by role" className="h-9 w-28 rounded-lg border border-gray-200 px-2.5 text-xs" />
          <input value={filterSource} onChange={(e) => setFilterSource(e.target.value)} placeholder="Source"
            aria-label="Filter by source" className="h-9 w-28 rounded-lg border border-gray-200 px-2.5 text-xs" />
          <input type="number" min="0" value={minExperience} onChange={(e) => setMinExperience(e.target.value)} placeholder="Min years"
            aria-label="Minimum experience" className="h-9 w-24 rounded-lg border border-gray-200 px-2.5 text-xs" />
          <input type="number" min="0" value={maxExperience} onChange={(e) => setMaxExperience(e.target.value)} placeholder="Max years"
            aria-label="Maximum experience" className="h-9 w-24 rounded-lg border border-gray-200 px-2.5 text-xs" />
          <div className="ml-auto flex items-center gap-2">
            {filterStatus &&
              <button type="button" onClick={() => setFilterStatus("")}
                className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-[#e87500] border border-orange-200 cursor-pointer inline-flex items-center gap-1">
                {filterStatus} <X size={12} aria-hidden="true" />
              </button>
            }
            <span className="text-xs text-gray-500">
              {loading ? "Loading..." : filtered.length + " candidate" + (filtered.length !== 1 ? "s" : "")}
            </span>
          </div>
        </div>
        {loading ? (
          <div className="flex items-center justify-center gap-2.5 py-12 text-gray-500">
            <Loader2 size={20} className="animate-spin" /> Loading candidates...
          </div>
        ) : (
          <Table columns={columns} data={filtered} onRowClick={(r) => setDetail(r)} />
        )}
      </Card>
    </div>
  );
});
export default CandidateTable;
