import React, { useRef, useState } from "react";
import { ChevronRight, Loader2, ArrowLeft } from "lucide-react";
import { Btn, SlideOver } from "../../shared";
import { parseResume, quickResumeMatch, uploadResumeMatch, createCandidate, getErrorMessage } from "../../../../../api/recruitment.api";
import { apiErrorToast, successToast, errorToast } from "../../../../../utils/ToastControllers";
import { BLANK } from "../constants";
import { missingFields, resumeFormFields } from "../utils";
import StepBar from "./StepBar";
import ResumeUploadStep from "./ResumeUploadStep";
import CandidateFormStep from "./CandidateFormStep";
const AddCandidateWizard = React.memo(function AddCandidateWizard({
  open, onClose, jobs, recruiters, isRecruiter, onSuccess, initialImport, onBulkImport
}) {
  const [step, setStep] = useState(initialImport ? 2 : 1);
  const [file, setFile] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [parseErr, setParseErr] = useState("");
  const [parsed, setParsed] = useState(initialImport?.parsed || null);
  const [matchScore, setMatchScore] = useState(initialImport?.parsed?.matching || null);
  const [autoFilled, setAutoFilled] = useState(() => initialImport ? Object.keys(resumeFormFields(initialImport.parsed)) : []);
  const [form, setForm] = useState(() => initialImport
    ? { ...BLANK, ...resumeFormFields(initialImport.parsed), jobReqId: String(initialImport.jobId) }
    : BLANK);
  const [saving, setSaving] = useState(false);
  const requestId = useRef(0);
  const editedFields = useRef(new Set());
  function reset() {
    requestId.current += 1;
    editedFields.current.clear();
    setStep(1); setFile(null); setParsing(false); setParseErr("");
    setParsed(null); setMatchScore(null); setAutoFilled([]); setForm(BLANK); setSaving(false);
  }
  function handleClose() { reset(); onClose(); }
  function handleFileChange(e) {
    const f = e.target.files[0];
    if (!f) return;
    setFile(f);
    const cleared = Object.fromEntries(autoFilled.map(field => [field, BLANK[field]]));
    setForm(previous => ({ ...previous, ...cleared }));
    setAutoFilled([]);
    handleParse(f, form.jobReqId);
  }
  function handleChange(e) {
    const { name, value, type, checked } = e.target;
    const newVal = type === "checkbox" ? checked : value;
    editedFields.current.add(name);
    setAutoFilled(fields => fields.filter(field => field !== name));
    setForm((f) => ({ ...f, [name]: newVal }));
    if (name === "jobReqId") {
      const current = ++requestId.current;
      setMatchScore(null);
      if (newVal && parsed && form.skillSet.trim()) {
        quickResumeMatch(Number(newVal), form.skillSet, Number(form.totalExperience) || 0)
          .then(score => {
            if (current === requestId.current) setMatchScore(score);
          })
          .catch(() => {});
      }
    }
  }
  async function handleParse(resume, jobId) {
    const current = ++requestId.current;
    setParsing(true); setParseErr(""); setParsed(null); setMatchScore(null);
    try {
      const score = jobId ? await uploadResumeMatch(Number(jobId), resume).catch(() => null) : null;
      if (current !== requestId.current) return;
      const data = score?.parsed ?? await parseResume(resume);
      if (current !== requestId.current) return;
      const updates = Object.fromEntries(Object.entries(resumeFormFields(data))
        .filter(([field]) => !editedFields.current.has(field)));
      setParsed(data);
      setForm((prev) => ({ ...prev, ...updates }));
      setAutoFilled(Object.keys(updates));
      setMatchScore(score);
    } catch (err) {
      if (current !== requestId.current) return;
      setParseErr(getErrorMessage(err, "Could not parse resume. Please fill in details manually."));
    } finally {
      if (current === requestId.current) {
        setParsing(false);
        setStep(2);
      }
    }
  }
  async function handleSubmit() {
    const missing = missingFields(form);
    if (missing.length) { errorToast("Please fill in all required fields: " + missing.join(", ")); return; }
    setSaving(true);
    try {
      await createCandidate({
        jobReqId: Number(form.jobReqId), name: form.name, email: form.email,
        mobile: form.mobile || null, gender: form.gender || null,
        totalExperience: Number(form.totalExperience) || 0,
        relevantExperience: Number(form.relevantExperience) || 0,
        currentCtc: Number(form.currentCtc) || 0, expectedCtc: Number(form.expectedCtc) || 0,
        noticePeriodServing: form.noticePeriodServing, lastWorkingDay: form.lastWorkingDay || null,
        skillSet: form.skillSet || null, source: form.source || null,
        pinCode: form.pinCode || null, city: form.city || null,
        state: form.state || null, district: form.district || null,
        recruiterId: form.recruiterId ? Number(form.recruiterId) : undefined
      });
      successToast("Candidate added successfully");
      reset();
      onSuccess();
    } catch (err) {
      apiErrorToast(err, "Failed to add candidate");
    } finally {
      setSaving(false);
    }
  }
  const missing = missingFields(form);
  const canSubmit = missing.length === 0;
  return (
    <SlideOver open={open} onClose={handleClose} title="Add Candidate" width={600}
      footer={
        step === 1 ? (
          <>
            <Btn variant="secondary" onClick={handleClose}>Cancel</Btn>
            <Btn onClick={() => setStep(2)} disabled={parsing}>
              {parsing
                ? <><Loader2 size={14} className="animate-spin" /> Parsing…</>
                : <>Review candidate <ChevronRight size={14} /></>}
            </Btn>
          </>
        ) : (
          <>
            <Btn variant="secondary" onClick={initialImport ? handleClose : () => setStep(1)}><ArrowLeft size={13} className="inline -mt-0.5" /> Back</Btn>
            <Btn variant="secondary" onClick={handleClose}>Cancel</Btn>
            <Btn onClick={handleSubmit} disabled={saving || !canSubmit}>
              {saving ? "Submitting…" : "Submit Candidate"}
            </Btn>
          </>
        )
      }>
      <StepBar step={step} />
      {step === 1 && (
        <ResumeUploadStep
          onBulkImport={onBulkImport ? () => {
            reset();
            onBulkImport();
          } : undefined}
          jobs={jobs} form={form} file={file}
          parsing={parsing}
          onFileChange={handleFileChange} onFormChange={handleChange} />
      )}
      {step === 2 && (
        <CandidateFormStep
          form={form} jobs={jobs} recruiters={recruiters} isRecruiter={isRecruiter}
          parsed={parsed} parseErr={parseErr} matchScore={matchScore}
          autoFilled={autoFilled} missing={missing}
          onFormChange={handleChange} />
      )}
    </SlideOver>
  );
});
export default AddCandidateWizard;
