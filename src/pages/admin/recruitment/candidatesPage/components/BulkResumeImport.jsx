import React, { useCallback, useEffect, useRef, useState } from "react";
import { Btn, SlideOver } from "../../shared";
import {
  createBulkResumeBatch, getBulkResumeManifest, getBulkResumeResults, getErrorMessage,
  listBulkResumeBatches, retryBulkResume, reviewBulkResume, uploadBulkResume,
} from "../../../../../api/recruitment.api";

const maxFiles = 10000;
const maxFileSize = 5 * 1024 * 1024;
const pageSize = 50;

async function checksum(file) {
  const hash = await window.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, "0")).join("");
}

async function remainingFiles(files, manifest) {
  const occupied = new Set(manifest.map(entry => entry.slot));
  const uploadedByHash = new Map();
  for (const entry of manifest) {
    uploadedByHash.set(entry.file_digest, (uploadedByHash.get(entry.file_digest) || 0) + 1);
  }
  const pending = [];
  let slot = 1;
  for (const file of files) {
    if (manifest.length) {
      const hash = await checksum(file);
      if (uploadedByHash.get(hash) > 0) {
        uploadedByHash.set(hash, uploadedByHash.get(hash) - 1);
        continue;
      }
    }
    while (occupied.has(slot)) slot += 1;
    pending.push({ slot, file });
    slot += 1;
  }
  if ([...uploadedByHash.values()].some(count => count > 0)) {
    throw new Error("Select the same CVs as the original batch to resume.");
  }
  return pending;
}

export default function BulkResumeImport({ open, onClose, onAddCandidate, jobs }) {
  const [batches, setBatches] = useState([]);
  const [batchId, setBatchId] = useState("");
  const [jobId, setJobId] = useState("");
  const [files, setFiles] = useState([]);
  const [results, setResults] = useState(null);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [updating, setUpdating] = useState(null);
  const paused = useRef(false);
  const requestSequence = useRef(0);
  const selectedBatch = batches.find(batch => String(batch.batch_id) === String(batchId));

  const loadBatches = useCallback(async () => {
    try {
      setBatches(await listBulkResumeBatches());
    } catch (err) {
      setError(getErrorMessage(err, "Could not load CV batches."));
    }
  }, []);

  const loadResults = useCallback(async () => {
    const sequence = ++requestSequence.current;
    if (!open || !batchId) return;
    try {
      const response = await getBulkResumeResults(batchId, page, filter);
      if (sequence === requestSequence.current) setResults(response);
    } catch (err) {
      if (sequence === requestSequence.current) setError(getErrorMessage(err, "Could not load CV results."));
    }
  }, [open, batchId, page, filter]);

  useEffect(() => {
    if (open) loadBatches();
  }, [open, loadBatches]);

  useEffect(() => {
    if (!open || !batchId) return;
    loadResults();
    const timer = setInterval(loadResults, 4000);
    return () => {
      clearInterval(timer);
      requestSequence.current += 1;
    };
  }, [open, batchId, loadResults]);

  function selectFiles(selectedFiles) {
    const added = Array.from(selectedFiles);
    setFiles(previous => [...previous, ...added]);
    setError("");
  }

  async function handleUpload(event) {
    event.preventDefault();
    if (uploading) return;
    if (!files.length || files.length > maxFiles || (!batchId && !jobId)) {
      setError("Select a job and 1 to 10,000 CVs.");
      return;
    }
    const invalid = files.find(file => !/\.(pdf|docx)$/i.test(file.name) || !file.size || file.size > maxFileSize);
    if (invalid) {
      setError(`${invalid.name} must be a PDF or DOCX between 1 byte and 5 MB.`);
      return;
    }
    if (selectedBatch && files.length !== selectedBatch.expected_files) {
      setError(`Reselect all ${selectedBatch.expected_files} original CVs to resume this batch.`);
      return;
    }
    setUploading(true);
    setError("");
    paused.current = false;
    try {
      const id = batchId || String((await createBulkResumeBatch(Number(jobId), files.length)).batch_id);
      if (!batchId) {
        setBatchId(id);
        loadBatches();
      }
      const manifest = await getBulkResumeManifest(id);
      setUploadProgress(manifest.length);
      const pending = await remainingFiles(files, manifest);
      for (let index = 0; index < pending.length && !paused.current; index += 3) {
        const group = pending.slice(index, index + 3);
        const uploads = await Promise.allSettled(group.map(({ slot, file }) => uploadBulkResume(id, slot, file)));
        setUploadProgress(count => count + uploads.filter(upload => upload.status === "fulfilled").length);
        const failure = uploads.find(upload => upload.status === "rejected");
        if (failure) throw failure.reason;
      }
      await loadResults();
    } catch (err) {
      setError(getErrorMessage(err, "Upload paused. Resume the batch to continue."));
    } finally {
      setUploading(false);
    }
  }

  async function updateFile(slot, decision) {
    setUpdating(slot);
    setError("");
    try {
      if (decision === "retry") await retryBulkResume(batchId, slot);
      else await reviewBulkResume(batchId, slot, decision);
      await loadResults();
    } catch (err) {
      setError(getErrorMessage(err, "Could not update this CV."));
    } finally {
      setUpdating(null);
    }
  }

  const uploaded = Number(results?.counts?.uploaded || 0);
  const expected = selectedBatch?.expected_files ?? results?.batch?.expected_files;
  const showUpload = !batchId || expected == null || uploaded < expected || uploading;
  return <SlideOver open={open} onClose={onClose} title="Bulk CV import" width={1050}>
    <div className="flex flex-wrap items-end gap-3">
      <label>Batch
        <select className="ml-2 rounded border px-2 py-1" value={batchId} disabled={uploading} onChange={event => {
          setBatchId(event.target.value); setResults(null); setPage(1); setFilter(""); setFiles([]); setError("");
        }}>
          <option value="">New batch</option>
          {batches.map(batch => <option key={batch.batch_id} value={batch.batch_id}>
            {batch.job_title} · {batch.expected_files} CVs · {batch.created_at}
          </option>)}
        </select>
      </label>
      {!batchId && <label>Job
        <select className="ml-2 rounded border px-2 py-1" value={jobId} disabled={uploading} onChange={event => setJobId(event.target.value)}>
          <option value="">Select a job</option>
          {jobs.map(job => <option key={job.job_req_id} value={job.job_req_id}>{job.title}</option>)}
        </select>
      </label>}
    </div>
    {showUpload && <div className="my-4 rounded border p-3"
      onDragOver={event => event.preventDefault()}
      onDrop={event => {
        event.preventDefault();
        event.stopPropagation();
        if (!uploading && event.dataTransfer.files.length) selectFiles(event.dataTransfer.files);
      }}>
      <p className="mb-2 text-sm">{batchId ? "Reselect the original CVs to resume." : "Choose up to 10,000 PDF or DOCX files, 5 MB each."}</p>
      <label className={`inline-block rounded border px-3 py-1 text-sm font-semibold focus-within:outline focus-within:outline-2 ${uploading ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
        {files.length ? "Add more CVs" : "Choose CV files"}
        <input key={batchId || "new"} type="file" multiple
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          disabled={uploading} className="sr-only" onChange={event => {
            selectFiles(event.target.files);
            event.target.value = "";
          }} />
      </label>
      {files.length > 0 && !uploading && <p className="mt-2 text-sm text-gray-700">{files.length} CVs selected</p>}
      <div className="mt-3 flex items-center gap-3">
        <Btn type="button" onClick={handleUpload} disabled={uploading || !files.length}>{batchId ? "Resume upload" : "Upload CVs"}</Btn>
        {!uploading && files.length > 0 && <Btn variant="secondary" onClick={() => {
          setFiles([]);
          setError("");
        }}>Clear selection</Btn>}
        {uploading && <>
          <Btn variant="secondary" onClick={() => { paused.current = true; }}>Pause upload</Btn>
          <span role="status">{uploadProgress} of {files.length} uploaded</span>
        </>}
      </div>
    </div>}
    {error && <p role="alert" className="my-3 text-sm text-red-700">{error}</p>}
    {results && <>
      <div className="my-4 flex flex-wrap gap-4 text-sm" aria-live="polite">
        <span>{uploaded}/{expected} uploaded</span>
        <span>{results.counts.ready} scored</span>
        <span>{results.counts.failed} failed</span>
        <span>{results.counts.shortlisted} shortlisted</span>
      </div>
      <p className="mb-3 text-sm">Scores of {results.shortlistThreshold}% or higher are suggested for shortlisting. Use the decision column to record your review.</p>
      <label>Show
        <select className="ml-2 rounded border px-2 py-1" value={filter} onChange={event => { setFilter(event.target.value); setPage(1); }}>
          <option value="">All CVs</option>
          <option value="suggested">Suggested for shortlist</option>
          <option value="shortlisted">Shortlisted</option>
          <option value="not_shortlisted">Not shortlisted</option>
          <option value="failed">Failed</option>
        </select>
      </label>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead><tr className="border-b">
            <th className="p-2">Candidate / CV</th><th className="p-2">Match</th><th className="p-2">Decision</th><th className="p-2">Action</th>
          </tr></thead>
          <tbody>
            {results.rows.map(row => {
              const data = typeof row.result === "string" ? JSON.parse(row.result) : row.result;
              return <tr key={row.slot} className="border-b align-top">
                <td className="p-2">
                  <strong>{data?.name || row.file_name}</strong>
                  <div className="break-all text-gray-600">{data?.email || row.file_name}</div>
                  {Boolean(row.potential_duplicate) && <div className="text-amber-800">Potential duplicate</div>}
                </td>
                <td className="p-2">
                  {row.status === "ready" ? <>
                    <strong>{row.match_score}%</strong> · {data?.matching?.recommendation}
                    {row.match_score >= results.shortlistThreshold && <div className="text-green-800">Suggested for shortlist</div>}
                    <details>
                      <summary className="cursor-pointer">Match details</summary>
                      <div>Matched skills: {data?.matching?.matched?.join(", ") || "None"}</div>
                      <div>Missing skills: {data?.matching?.missing?.join(", ") || "None listed"}</div>
                      <div>Experience: {data?.matching?.expScore}%</div>
                    </details>
                  </> : data?.error || row.status}
                </td>
                <td className="p-2">{row.status === "ready" && <select aria-label={`Shortlist decision for ${data?.name || row.file_name}`}
                  value={row.decision} disabled={updating !== null} onChange={event => updateFile(row.slot, event.target.value)}>
                  <option value="pending">Pending review</option>
                  <option value="shortlisted">Shortlisted</option>
                  <option value="not_shortlisted">Not shortlisted</option>
                </select>}</td>
                <td className="p-2">
                  {row.status === "failed" && <Btn size="sm" disabled={updating !== null} onClick={() => updateFile(row.slot, "retry")}>Retry</Btn>}
                  {row.status === "ready" && !row.potential_duplicate && <Btn size="sm" onClick={() => onAddCandidate(data, results.batch.job_req_id)}>Review and add</Btn>}
                </td>
              </tr>;
            })}
            {!results.rows.length && <tr><td colSpan={4} className="p-4 text-gray-600">No CVs in this view.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Btn variant="secondary" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</Btn>
        <span>Page {page} of {Math.max(1, Math.ceil(results.total / pageSize))}</span>
        <Btn variant="secondary" disabled={page * pageSize >= results.total} onClick={() => setPage(value => value + 1)}>Next</Btn>
      </div>
    </>}
  </SlideOver>;
}
