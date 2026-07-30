import { useState, useEffect, useRef, useCallback } from "react";
import CodeRunner from "./CodeRunner.jsx";
import { isRunnableLanguage } from "../hooks/useCodeExecution.js";

const SAVE_DELAY_MS = 500;

/**
 * ArtifactPanel
 * Side panel for viewing and editing generated artifacts.
 * Edits stay local while typing; parent state updates are debounced.
 */
export default function ArtifactPanel({ artifact, onClose, onUpdate }) {
  const [content, setContent] = useState(artifact?.content || "");
  const [copied, setCopied] = useState(false);
  const saveTimerRef = useRef(null);
  const latestContentRef = useRef(content);

  useEffect(() => {
    const initial = artifact?.content || "";
    setContent(initial);
    latestContentRef.current = initial;
  }, [artifact?.id]);

  const persist = useCallback(
    (value) => {
      if (!artifact?.id) return;
      onUpdate?.(artifact.id, value);
    },
    [artifact?.id, onUpdate]
  );

  const scheduleSave = useCallback(
    (value) => {
      latestContentRef.current = value;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => persist(value), SAVE_DELAY_MS);
    },
    [persist]
  );

  const flushSave = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    persist(latestContentRef.current);
  }, [persist]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  if (!artifact) return null;

  const filename = artifact.language
    ? `${artifact.title.replace(/\s+/g, "_").toLowerCase()}.${extForLanguage(artifact.language)}`
    : `${artifact.title.replace(/\s+/g, "_").toLowerCase()}.txt`;

  const handleChange = (value) => {
    setContent(value);
    scheduleSave(value);
  };

  const handleClose = () => {
    flushSave();
    onClose?.();
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="flex flex-col w-[45%] min-w-[320px] max-w-[640px] border-l border-surface-border bg-surface-sidebar h-full flex-shrink-0">
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border flex-shrink-0">
        <div className="min-w-0">
          <h2 className="text-text-primary text-sm font-semibold truncate">{artifact.title}</h2>
          <p className="text-text-muted text-xs mt-0.5">
            {artifact.type}{artifact.language ? ` · ${artifact.language}` : ""}
          </p>
        </div>
        <button
          onClick={handleClose}
          className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors flex-shrink-0 ml-2"
          title="Close panel"
        >
          <CloseIcon />
        </button>
      </div>

      <div className="flex items-center gap-2 px-4 py-2 border-b border-surface-border flex-shrink-0">
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover text-xs transition-colors"
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <button
          onClick={handleDownload}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover text-xs transition-colors"
        >
          Download
        </button>
        {isRunnableLanguage(artifact.language) && (
          <span className="text-text-muted text-xs ml-auto">Runnable in panel below</span>
        )}
      </div>

      <div className="flex-1 overflow-hidden flex flex-col min-h-0">
        <textarea
          value={content}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={flushSave}
          spellCheck={false}
          className="flex-1 w-full p-4 bg-[#1a1a1a] text-text-primary text-xs font-mono leading-relaxed resize-none focus:outline-none border-0 min-h-[120px]"
        />
        {isRunnableLanguage(artifact.language) && (
          <div className="flex-shrink-0 border-t border-surface-border max-h-[45%] overflow-y-auto">
            <CodeRunner code={content} language={artifact.language} />
          </div>
        )}
      </div>
    </aside>
  );
}

function extForLanguage(lang) {
  const map = {
    javascript: "js",
    typescript: "ts",
    python: "py",
    jsx: "jsx",
    tsx: "tsx",
    html: "html",
    css: "css",
    json: "json",
    markdown: "md",
  };
  return map[lang.toLowerCase()] || "txt";
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
