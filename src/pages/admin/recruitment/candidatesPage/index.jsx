import React, { useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { PageHeader, Btn } from "../shared";
import { useCandidatesData } from "./hooks/useCandidatesData";
import StatusStrips from "./components/StatusStrips";
import CandidateTable from "./components/CandidateTable";
import AddCandidateWizard from "./components/AddCandidateWizard";
import BulkResumeImport from "./components/BulkResumeImport";
import CandidateProfileModal from "./components/CandidateProfileModal";
import "./constants";
export default function CandidatesPage({ role }) {
  const [bulkOpen, setBulkOpen] = useState(false);
  const [resumeImport, setResumeImport] = useState(null);
  const {
    candidates, jobs, recruiters, loading, filtered,
    search, filterStatus, filterJob, filterSkill, filterRole, filterSource, minExperience, maxExperience,
    addOpen, detail, tableRef,
    isAdmin, isTL, isHRMgr, isRecruiter,
    setSearch, setFilterStatus, setFilterJob, setFilterSkill, setFilterRole, setFilterSource, setMinExperience, setMaxExperience,
    setAddOpen, setDetail,
    loadCandidates, updateStatus,
  } = useCandidatesData({ role });
  const openJobs = jobs.filter((job) => !job.assignment_status || job.assignment_status === "Open");
  function closeCandidate() {
    setAddOpen(false);
    if (resumeImport) setBulkOpen(true);
    setResumeImport(null);
  }
  return (
    <div>
      <PageHeader
        breadcrumbs={["Dashboard", "Candidates"]}
        title={isRecruiter ? "My Candidates" : "Candidates"}
        subtitle="Track all candidate profiles and pipeline status"
        action={
          <div className="flex gap-2">
            <Btn variant="secondary" icon={<RefreshCw size={14} />} onClick={loadCandidates} />
            <Btn variant="secondary" onClick={() => setBulkOpen(true)}>Bulk CV import</Btn>
            <Btn icon={<Plus size={16} />} onClick={() => setAddOpen(true)}>Add Candidate</Btn>
          </div>
        } />
      <StatusStrips
        candidates={candidates}
        filterStatus={filterStatus}
        setFilterStatus={setFilterStatus}
        tableRef={tableRef} />
      <CandidateTable
        loading={loading} filtered={filtered} jobs={jobs}
        search={search} filterJob={filterJob} filterStatus={filterStatus}
        filterSkill={filterSkill} filterRole={filterRole} filterSource={filterSource}
        minExperience={minExperience} maxExperience={maxExperience}
        isRecruiter={isRecruiter} isHRMgr={isHRMgr} isTL={isTL}
        setSearch={setSearch} setFilterJob={setFilterJob} setFilterStatus={setFilterStatus}
        setFilterSkill={setFilterSkill} setFilterRole={setFilterRole} setFilterSource={setFilterSource}
        setMinExperience={setMinExperience} setMaxExperience={setMaxExperience}
        setDetail={setDetail} updateStatus={updateStatus}
        tableRef={tableRef} />
      <BulkResumeImport open={bulkOpen} jobs={openJobs} onClose={() => setBulkOpen(false)}
        onAddCandidate={(parsed, jobId) => {
          setResumeImport({ parsed, jobId });
          setBulkOpen(false);
          setAddOpen(true);
        }} />
      <AddCandidateWizard key={resumeImport ? "bulk" : "single"}
        open={addOpen}
        onClose={closeCandidate}
        jobs={openJobs}
        recruiters={recruiters}
        isRecruiter={isRecruiter}
        initialImport={resumeImport}
        onBulkImport={() => { closeCandidate(); setBulkOpen(true); }}
        onSuccess={() => { closeCandidate(); loadCandidates(); }} />
      <CandidateProfileModal
        detail={detail} role={role}
        isAdmin={isAdmin} isTL={isTL} isHRMgr={isHRMgr} isRecruiter={isRecruiter}
        onClose={() => setDetail(null)}
        updateStatus={updateStatus}
/>
    </div>
  );
}
