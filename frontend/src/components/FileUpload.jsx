import { useState, useRef, useCallback } from "react";
import { API_URL, buildAuthHeaders } from "../utils/api.js";

/**
 * FileUpload
 * Drag-and-drop or click-to-upload for .md, .txt, and .pdf files.
 */
export default function FileUpload({ onClose }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null); // { success, filename, chunksAdded, totalInDB } | { error }
  const fileInputRef = useRef(null);

  // ── Process the selected file ────────────────────────────
  const processFile = useCallback(async (file) => {
    const ext = "." + file.name.split(".").pop().toLowerCase();
    const allowed = [".md", ".txt", ".pdf"];

    if (!allowed.includes(ext)) {
      setResult({ error: `Supported files: .md, .txt, .pdf (got ${ext})` });
      return;
    }

    const maxSize = ext === ".pdf" ? 10 * 1024 * 1024 : 500 * 1024;
    if (file.size > maxSize) {
      setResult({
        error: ext === ".pdf"
          ? "PDF is too large (max 10MB)"
          : "File is too large (max 500KB)",
      });
      return;
    }

    setUploading(true);
    setResult(null);

    try {
      let response;

      if (ext === ".pdf") {
        const formData = new FormData();
        formData.append("file", file);
        response = await fetch(`${API_URL}/api/ingest/pdf`, {
          method: "POST",
          headers: buildAuthHeaders(),
          body: formData,
        });
      } else {
        const content = await readFileAsText(file);
        response = await fetch(`${API_URL}/api/ingest`, {
          method: "POST",
          headers: buildAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ filename: file.name, content }),
        });
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Upload failed");
      }

      setResult(data);
    } catch (err) {
      setResult({ error: err.message });
    } finally {
      setUploading(false);
    }
  }, []);

  // ── Drag and drop handlers ───────────────────────────────
  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  }, [processFile]);

  const handleDragOver = (e) => { e.preventDefault(); setDragging(true); };
  const handleDragLeave = () => setDragging(false);

  // ── File input change ────────────────────────────────────
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) processFile(file);
    e.target.value = ""; // reset so same file can be re-uploaded
  };

  const handleUploadAnother = () => {
    setResult(null);
    setUploading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="bg-surface-sidebar border border-surface-border rounded-2xl w-full max-w-md p-4 sm:p-6 shadow-2xl max-h-[min(90dvh,100%)] overflow-y-auto my-auto">

        {/* ── Header ──────────────────────────────────────── */}
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-text-primary font-semibold text-base">Upload Knowledge File</h2>
            <p className="text-text-muted text-xs mt-0.5">Add .md, .txt, or .pdf files to your knowledge base</p>
          </div>
          <button
            onClick={onClose}
            className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors touch-manipulation"
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>

        {/* ── Success state ────────────────────────────────── */}
        {result?.success && (
          <div className="space-y-4">
            <div className="bg-brand/10 border border-brand/30 rounded-xl p-4 text-center">
              <div className="text-2xl mb-2">✅</div>
              <p className="text-text-primary font-medium text-sm">{result.filename}</p>
              <p className="text-text-secondary text-xs mt-1">
                {result.chunksAdded} chunks added · {result.totalInDB} total in knowledge base
                {result.extractedChars ? ` · ${result.extractedChars.toLocaleString()} chars extracted` : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleUploadAnother}
                className="flex-1 px-4 py-2 rounded-lg border border-surface-border text-text-secondary hover:text-text-primary hover:bg-surface-hover text-sm transition-colors"
              >
                Upload another
              </button>
              <button
                onClick={onClose}
                className="flex-1 px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* ── Error state ──────────────────────────────────── */}
        {result?.error && (
          <div className="space-y-4">
            <div className="bg-red-900/20 border border-red-700/50 rounded-xl p-4 text-center">
              <div className="text-2xl mb-2">⚠️</div>
              <p className="text-red-400 text-sm">{result.error}</p>
            </div>
            <button
              onClick={handleUploadAnother}
              className="w-full px-4 py-2 rounded-lg border border-surface-border text-text-secondary hover:text-text-primary hover:bg-surface-hover text-sm transition-colors"
            >
              Try again
            </button>
          </div>
        )}

        {/* ── Upload state ─────────────────────────────────── */}
        {uploading && (
          <div className="text-center py-8">
            <div className="w-10 h-10 border-2 border-brand border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-text-secondary text-sm">Ingesting file into knowledge base...</p>
            <p className="text-text-muted text-xs mt-1">Extracting text and generating embeddings…</p>
          </div>
        )}

        {/* ── Default drop zone ─────────────────────────────── */}
        {!result && !uploading && (
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={() => fileInputRef.current?.click()}
            className={`
              border-2 border-dashed rounded-xl p-5 sm:p-8 text-center cursor-pointer transition-all duration-150 touch-manipulation
              ${dragging
                ? "border-brand bg-brand/10 scale-[1.02]"
                : "border-surface-border hover:border-brand/50 hover:bg-surface-hover"
              }
            `}
          >
            <div className="text-3xl mb-3">{dragging ? "📂" : "📄"}</div>
            <p className="text-text-primary text-sm font-medium">
              {dragging ? "Drop it here!" : "Drop a file or click to browse"}
            </p>
            <p className="text-text-muted text-xs mt-1">Supports .md, .txt, .pdf · Max 500KB text / 10MB PDF</p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.txt,.pdf,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        )}

        {/* ── Tips ─────────────────────────────────────────── */}
        {!result && !uploading && (
          <div className="mt-4 p-3 bg-surface rounded-lg border border-surface-border">
            <p className="text-text-muted text-xs font-medium mb-1">💡 Tips</p>
            <ul className="text-text-muted text-xs space-y-0.5">
              <li>• PDFs are converted to text automatically</li>
              <li>• Use markdown headers to organize topics</li>
              <li>• One topic per file works best</li>
            </ul>
          </div>
        )}

      </div>
    </div>
  );
}

// ── Utility ───────────────────────────────────────────────────
function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file, "utf-8");
  });
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}