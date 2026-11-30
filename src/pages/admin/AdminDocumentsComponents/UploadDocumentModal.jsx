import React, { useState } from "react";
import { X } from "lucide-react";
import { getErrorMessage } from "../../../api/client";
function UploadDocumentModal({
  categories,
  onClose,
  onUpload
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || !title.trim() || !file) return;
    setSaving(true);
    setError("");
    try {
      await onUpload({ title: title.trim(), description: description.trim(), category, file });
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Could not upload the document"));
      setSaving(false);
    }
  };
  return <div className="admin-docs-modal-backdrop" onClick={saving ? undefined : onClose}>
      <div className="admin-docs-modal" role="dialog" aria-modal="true" aria-labelledby="document-upload-title" onClick={e => e.stopPropagation()}>
        <div className="admin-docs-modal__header">
          <h2 id="document-upload-title" className="admin-docs-modal__title">Upload Document</h2>
          <button type="button" className="admin-docs-modal__close" disabled={saving} onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <form className="admin-docs-modal__form" onSubmit={handleSubmit}>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="admin-docs-modal__field">
            <label htmlFor="doc-title">Title</label>
            <input id="doc-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Document title" required />
          </div>
          <div className="admin-docs-modal__field">
            <label htmlFor="doc-desc">Description</label>
            <textarea id="doc-desc" rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Brief description" />
          </div>
          <div className="admin-docs-modal__field">
            <label htmlFor="doc-category">Category</label>
            <select id="doc-category" value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">No category</option>
              {categories.map(c => <option key={c.category_id} value={c.category_id}>
                  {c.category_name}
                </option>)}
            </select>
          </div>
          <div className="admin-docs-modal__field">
            <label htmlFor="doc-file">File</label>
            <input id="doc-file" type="file" required accept=".pdf,.doc,.docx,.xlsx,.pptx" onChange={e => setFile(e.target.files?.[0] || null)} />
          </div>
          <div className="admin-docs-modal__footer">
            <button data-cancel-button type="button" disabled={saving} className="admin-docs-modal__btn admin-docs-modal__btn--cancel" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className="admin-docs-modal__btn admin-docs-modal__btn--submit">
              {saving ? "Uploading…" : "Upload"}
            </button>
          </div>
        </form>
      </div>
    </div>;
}
export { UploadDocumentModal };
