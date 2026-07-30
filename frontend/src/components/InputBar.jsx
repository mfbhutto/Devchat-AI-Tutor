import { useState, useRef, useEffect, useCallback } from "react";

/**
 * InputBar — chat input with PDF + image attachment (single paperclip).
 */
export default function InputBar({
  onSend,
  onStop,
  isStreaming,
  disabled,
  inputRef,
  onAttachFile,
  attaching = false,
  pendingAttachment,
  onClearPendingAttachment,
  uploadError,
  onClearUploadError,
}) {
  const [value, setValue] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const textareaRef = useRef(null);
  const pdfInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const menuRef = useRef(null);

  const setTextareaRef = useCallback(
    (el) => {
      textareaRef.current = el;
      if (!inputRef) return;
      if (typeof inputRef === "function") inputRef(el);
      else inputRef.current = el;
    },
    [inputRef]
  );

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
    ta.style.overflowY = ta.scrollHeight > 200 ? "auto" : "hidden";
  }, [value]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  const handleSend = useCallback(() => {
    const text = value.trim();
    if (!text || isStreaming) return;
    onSend(text);
    setValue("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [value, isStreaming, onSend]);

  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file && onAttachFile) onAttachFile(file);
    e.target.value = "";
    setMenuOpen(false);
  };

  const openPdfPicker = () => {
    setMenuOpen(false);
    pdfInputRef.current?.click();
  };

  const openImagePicker = () => {
    setMenuOpen(false);
    imageInputRef.current?.click();
  };

  const canSend = value.trim().length > 0 && !isStreaming;
  const attachDisabled = disabled || isStreaming || attaching || !onAttachFile;

  return (
    <div className="space-y-2">
      {uploadError && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs bg-red-900/20 border border-red-700/50 text-red-400">
          <span className="truncate">{uploadError}</span>
          {onClearUploadError && (
            <button
              onClick={onClearUploadError}
              className="text-red-300 hover:text-red-200 flex-shrink-0 px-1"
              aria-label="Dismiss error"
            >
              ×
            </button>
          )}
        </div>
      )}

      <div className="relative flex flex-col gap-2 bg-surface-input border border-surface-border rounded-2xl px-2.5 sm:px-3 py-2.5 sm:py-3 focus-within:border-brand/50 transition-colors">
        {pendingAttachment && (
          <PendingAttachmentPreview
            attachment={pendingAttachment}
            onClear={onClearPendingAttachment}
          />
        )}

        <div className="flex items-end gap-2">
          <div className="relative flex-shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => !attachDisabled && setMenuOpen((o) => !o)}
              disabled={attachDisabled}
              className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors touch-manipulation ${
                attachDisabled
                  ? "text-text-muted opacity-40 cursor-not-allowed"
                  : menuOpen
                  ? "text-text-primary bg-surface-hover cursor-pointer"
                  : "text-text-muted hover:text-text-primary hover:bg-surface-hover cursor-pointer"
              }`}
              title="Attach file"
              aria-label="Attach file"
            >
              {attaching ? <SpinnerIcon /> : <AttachIcon />}
            </button>

            {menuOpen && !attachDisabled && (
              <div className="absolute bottom-full left-0 mb-2 w-48 py-1 rounded-xl border border-surface-border bg-surface-sidebar shadow-xl z-50">
                <button
                  type="button"
                  onClick={openImagePicker}
                  className="w-full flex items-center gap-2.5 px-3 py-3 min-h-[44px] text-sm text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors text-left touch-manipulation"
                >
                  <ImageIcon />
                  Upload image
                </button>
                <button
                  type="button"
                  onClick={openPdfPicker}
                  className="w-full flex items-center gap-2.5 px-3 py-3 min-h-[44px] text-sm text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors text-left touch-manipulation"
                >
                  <PdfIcon />
                  Upload PDF
                </button>
              </div>
            )}
          </div>

          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={imageInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <textarea
            ref={setTextareaRef}
            data-devchat-input="message"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message DevChat…"
            disabled={disabled}
            rows={1}
            className="flex-1 bg-transparent text-text-primary placeholder:text-text-muted text-base sm:text-sm leading-relaxed outline-none disabled:opacity-50 min-w-0 py-1"
            style={{ minHeight: "28px", maxHeight: "200px" }}
          />

          <button
            onClick={isStreaming ? onStop : handleSend}
            disabled={!isStreaming && !canSend}
            className={`
              flex-shrink-0 w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-all duration-150 touch-manipulation
              ${
                isStreaming
                  ? "bg-text-secondary hover:bg-text-primary text-surface cursor-pointer"
                  : canSend
                  ? "bg-brand hover:bg-brand-hover text-white cursor-pointer"
                  : "bg-surface-border text-text-muted cursor-not-allowed opacity-50"
              }
            `}
            title={isStreaming ? "Stop generating" : "Send message"}
            aria-label={isStreaming ? "Stop generating" : "Send message"}
          >
            {isStreaming ? <StopIcon /> : <SendIcon />}
          </button>
        </div>
      </div>
    </div>
  );
}

function PendingAttachmentPreview({ attachment, onClear }) {
  if (attachment.type === "image" && attachment.dataUrl) {
    return (
      <div className="relative inline-flex max-w-[200px]">
        <img
          src={attachment.dataUrl}
          alt={attachment.filename}
          className="rounded-lg border border-brand/25 max-h-24 object-cover"
        />
        {onClear && (
          <button
            onClick={onClear}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-surface-border text-text-primary text-xs flex items-center justify-center hover:bg-red-500 hover:text-white"
            aria-label="Remove image"
          >
            ×
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-brand/10 border border-brand/25 text-xs text-text-primary">
      <PdfIcon />
      <span className="truncate flex-1">
        <strong>{attachment.filename}</strong>
        <span className="text-text-muted ml-1">· ready to send</span>
      </span>
      {onClear && (
        <button
          onClick={onClear}
          className="text-text-muted hover:text-text-primary flex-shrink-0 px-1"
          aria-label="Remove attachment"
        >
          ×
        </button>
      )}
    </div>
  );
}

function PdfIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-brand flex-shrink-0">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-brand flex-shrink-0">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M21 15l-5-5L5 21" />
    </svg>
  );
}

function AttachIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" className="animate-spin" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
      <rect x="3" y="3" width="18" height="18" rx="2" />
    </svg>
  );
}
