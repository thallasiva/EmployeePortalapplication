import React, { useRef } from "react";
import { Upload, CheckCircle, Loader2 } from "lucide-react";
import { Field } from "../../shared";
const ResumeUploadStep = React.memo(function ResumeUploadStep({
  jobs, form, file, parsing,
  onFileChange, onFormChange, onBulkImport
}) {
  const fileRef = useRef(null);
  return (
    <div>
      <div className="mb-4 px-3.5 py-2.5 bg-amber-50 rounded-lg border-l-[3px] border-l-[#e87500] text-sm text-amber-800">
        Select the job position, then upload a resume to auto-extract candidate details.
      </div>
      <Field label="Job / Position" required>
        <select
          name="jobReqId"
          disabled={parsing}
          value={form.jobReqId}
          onChange={onFormChange}
          className={`w-full text-sm px-2.5 py-2 border border-gray-200 rounded-lg bg-white outline-none ${form.jobReqId ? "text-gray-900" : "text-gray-400"}`}>
          <option value="">Select job requirement</option>
          {jobs.map((j) =>
            <option key={j.job_req_id} value={String(j.job_req_id)}>
              {j.job_req_code} — {j.title} ({j.client})
            </option>
          )}
        </select>
      </Field>
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="text-[12px] font-bold text-gray-500 uppercase tracking-wide">Upload one resume</div>
        {onBulkImport && <button type="button" onClick={onBulkImport}
          className="text-sm font-semibold text-[#b75f00] underline">Upload multiple CVs</button>}
      </div>
      <div
        onClick={() => !parsing && fileRef.current?.click()}
        className={`border-2 border-dashed rounded-xl px-6 py-7 text-center cursor-pointer transition-all ${file ? "border-[#e87500] bg-amber-50" : "border-gray-300 bg-gray-50"}`}>
        <input ref={fileRef} type="file" accept=".pdf,.docx" disabled={parsing} onChange={onFileChange} className="hidden" />
        {file ? (
          <>
            <div className="flex justify-center mb-2"><CheckCircle size={28} color="#e87500" /></div>
            <div className="text-sm font-bold text-gray-900 mb-0.5">{file.name}</div>
            <div className="text-[11px] text-gray-500">{(file.size / 1024).toFixed(1)} KB — click to change</div>
          </>
        ) : (
          <>
            <div className="flex justify-center mb-2.5"><Upload size={28} color="#9ca3af" /></div>
            <div className="text-sm font-semibold text-gray-700 mb-1">Click to upload resume</div>
            <div className="text-xs text-gray-400">PDF or DOCX, up to 5 MB</div>
          </>
        )}
      </div>
      {parsing && <div role="status" className="mt-3 flex items-center gap-2 text-sm text-gray-600">
        <Loader2 size={16} className="animate-spin" /> Extracting candidate details…
      </div>}
    </div>
  );
});
export default ResumeUploadStep;
