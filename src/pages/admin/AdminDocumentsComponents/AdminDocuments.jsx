import React, { useEffect, useMemo, useState } from "react";
import { FileText, Search, Upload } from "lucide-react";
import { getDocumentCategories, listCompanyDocuments, uploadCompanyDocument } from "../../../api/document.api";
import { getErrorMessage } from "../../../api/client";
import { successToast } from "../../../utils/ToastControllers";
import { DocIcon } from "./DocIcon";
import { UploadDocumentModal } from "./UploadDocumentModal";
function AdminDocuments() {
  const [documents, setDocuments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const params = { limit: 100 };
      const { data, meta } = await listCompanyDocuments(params);
      const rows = [...data];
      for (let page = 2; active && page <= (meta?.totalPages || 1); page += 1) {
        rows.push(...(await listCompanyDocuments({ ...params, page })).data);
      }
      if (active) setDocuments((current) => [...current, ...rows.filter((row) =>
        !current.some((document) => document.document_id === row.document_id))]);
    }
    load().catch((err) => {
      if (active) setError(getErrorMessage(err, "Could not load documents"));
    }).finally(() => { if (active) setLoading(false); });
    getDocumentCategories().then((rows) => { if (active) setCategories(rows || []); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const filteredDocs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return documents.filter(doc => {
      const matchesTab = activeTab === "all" || String(doc.category_id) === activeTab;
      const matchesSearch = !query || [doc.title, doc.description].some((value) => value?.toLowerCase().includes(query));
      return matchesTab && matchesSearch;
    });
  }, [documents, activeTab, search]);
  const handleUpload = async (payload) => {
    const form = new FormData();
    form.append("file", payload.file);
    form.append("title", payload.title);
    form.append("description", payload.description);
    if (payload.category) form.append("category_id", payload.category);
    const saved = await uploadCompanyDocument(form);
    setDocuments((current) => [saved, ...current.filter((document) => document.document_id !== saved.document_id)]);
    setActiveTab("all");
    setSearch("");
    successToast("Document uploaded");
  };
  return <div className="admin-docs">
      <div className="admin-docs__header">
        <div className="admin-docs__title-row">
          <span className="admin-docs__icon-wrap">
            <FileText size={20} />
          </span>
          <div>
            <h1 className="admin-docs__title">Documents</h1>
            <p className="admin-docs__subtitle">
              Company policies, handbooks, templates, and forms
            </p>
          </div>
        </div>
        <button type="button" className="admin-docs__upload-btn" onClick={() => setUploadOpen(true)}>
          <Upload size={16} />
          Upload Document
        </button>
      </div>
      <div className="admin-docs__search">
        <Search size={16} className="admin-docs__search-icon" />
        <input type="search" placeholder="Search documents..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <div className="admin-docs__tabs">
        {[{ id: "all", label: "All documents" }, ...categories.map((category) => ({
          id: String(category.category_id), label: category.category_name,
        }))].map(tab => <button key={tab.id} type="button" className={`admin-docs__tab ${activeTab === tab.id ? "active" : ""}`} onClick={() => setActiveTab(tab.id)}>
            {tab.label}
          </button>)}
      </div>
      <section className="admin-docs__list">
        {error && <p role="alert" className="admin-docs__empty">{error}</p>}
        {loading ? <p className="admin-docs__empty" role="status">Loading documents…</p> : !error && filteredDocs.length === 0 ? <p className="admin-docs__empty">{search || activeTab !== "all" ? "No documents match these filters." : "No documents uploaded yet."}</p> : filteredDocs.map(doc => <article key={doc.document_id} className="admin-docs__item">
              <span className="admin-docs__item-icon">
                <DocIcon icon={doc.file_type === "PPTX" ? "slides" : doc.file_type === "XLSX" ? "sheet" : "pdf"} />
              </span>
              <div className="admin-docs__item-body">
                <div className="admin-docs__item-title-row">
                  <h3 className="admin-docs__item-title">{doc.title}</h3>
                  <span className="admin-docs__type-badge">{doc.file_type}</span>
                </div>
                <p className="admin-docs__item-desc">{doc.description}</p>
              </div>
              <div className="admin-docs__item-meta">
                <span className="admin-docs__item-size">{doc.file_size}</span>
                <span className="admin-docs__item-author">{doc.uploaded_by_name}</span>
                <span className="admin-docs__item-date">{doc.created_at?.slice(0, 10)}</span>
              </div>
            </article>)}
      </section>
      {uploadOpen && <UploadDocumentModal categories={categories} onClose={() => setUploadOpen(false)} onUpload={handleUpload} />}
    </div>;
}
export { AdminDocuments };
