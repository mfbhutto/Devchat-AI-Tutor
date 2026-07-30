import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { useState, useRef, useEffect, useMemo } from "react";
import CodeRunner from "./CodeRunner.jsx";
import BranchNavigator from "./BranchNavigator.jsx";
import { isRunnableLanguage } from "../hooks/useCodeExecution.js";

const UNCERTAIN_PREFIX_RE = /^\s*\[UNCERTAIN\]\s*/i;
const UNCERTAIN_MARKER_RE = /\s*\[UNCERTAIN\]\s*/gi;

/** Remove markers from copied text; hide trailing partial marker while streaming. */
function sanitizeUncertainMarkers(text, streaming = false) {
  let out = String(text || "").replace(UNCERTAIN_MARKER_RE, " ");
  if (streaming) {
    out = out.replace(/\[(?:UNCERTAIN(?:\])?)?$/i, "");
  }
  return out;
}

/**
 * Split assistant markdown into segments, marking paragraphs that start with [UNCERTAIN].
 * Code fences and <artifact> blocks are never parsed for markers.
 */
function parseUncertainSegments(raw) {
  const segments = [];
  let remaining = String(raw || "");

  while (remaining.length > 0) {
    remaining = remaining.replace(/^\n+/, "");
    if (!remaining) break;

    const fenceMatch = remaining.match(/^```[\s\S]*?```/);
    if (fenceMatch) {
      segments.push({ uncertain: false, text: fenceMatch[0] });
      remaining = remaining.slice(fenceMatch[0].length);
      continue;
    }

    const artifactMatch = remaining.match(/^<artifact[\s\S]*?<\/artifact>/i);
    if (artifactMatch) {
      segments.push({ uncertain: false, text: artifactMatch[0] });
      remaining = remaining.slice(artifactMatch[0].length);
      continue;
    }

    const nextSpecial = remaining.search(/(?:^|\n)(?:```|<artifact)/i);
    const chunkEnd = nextSpecial === -1 ? remaining.length : nextSpecial;
    const chunk = remaining.slice(0, chunkEnd);
    const paragraphs = chunk.split(/\n\n+/).filter((p) => p.trim());

    for (const paragraph of paragraphs) {
      const uncertain = UNCERTAIN_PREFIX_RE.test(paragraph);
      const text = uncertain ? paragraph.replace(UNCERTAIN_PREFIX_RE, "") : paragraph;
      segments.push({ uncertain, text });
    }

    remaining = remaining.slice(chunkEnd);
  }

  return segments;
}

/** Merge adjacent segments that share the same uncertainty flag for fewer markdown roots. */
function groupUncertainSegments(segments) {
  const groups = [];
  for (const segment of segments) {
    const last = groups[groups.length - 1];
    if (last && last.uncertain === segment.uncertain) {
      last.text += `\n\n${segment.text}`;
    } else {
      groups.push({ ...segment });
    }
  }
  return groups;
}

const markdownComponents = {
  code({ inline, className, children, ...props }) {
    const match = /language-(\w+)/.exec(className || "");
    const language = match ? match[1] : "";
    if (!inline && language) {
      return (
        <CodeBlock language={language}>
          {String(children).replace(/\n$/, "")}
        </CodeBlock>
      );
    }
    return (
      <code className={className} {...props}>
        {children}
      </code>
    );
  },
  a({ href, children }) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
};

function MarkdownBody({ text, streaming = false }) {
  const display = sanitizeUncertainMarkers(text, streaming);
  if (!display?.trim()) return null;
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
      {display}
    </ReactMarkdown>
  );
}

function UncertainCallout({ children }) {
  return (
    <div
      className="my-3 flex gap-2.5 rounded-lg border-l-4 border-amber-500/80 bg-amber-500/10 px-3 py-2.5"
      role="note"
      aria-label="Uncertain statement"
    >
      <WarningIcon />
      <div className="min-w-0 flex-1 text-amber-100/95 [&_.prose]:text-amber-100/95 [&_.prose_a]:text-amber-300 [&_.prose_code]:bg-amber-500/15 [&_.prose_code]:text-amber-100">
        {children}
      </div>
    </div>
  );
}

function AssistantMarkdown({ content, streaming }) {
  const groups = useMemo(() => {
    const segments = parseUncertainSegments(content);
    return groupUncertainSegments(segments).filter((g) => g.text?.trim());
  }, [content]);

  const hasUncertain = groups.some((g) => g.uncertain);

  if (groups.length === 0) return null;

  if (!hasUncertain) {
    return <MarkdownBody text={content} streaming={streaming} />;
  }

  return (
    <>
      {groups.map((group, index) =>
        group.uncertain ? (
          <UncertainCallout key={index}>
            <MarkdownBody text={group.text} streaming={streaming} />
          </UncertainCallout>
        ) : (
          <MarkdownBody key={index} text={group.text} streaming={streaming} />
        )
      )}
    </>
  );
}

/**
 * MessageBubble
 * Renders a single chat message.
 * - User messages: right-aligned pill + edit + branch navigator
 * - Assistant messages: full-width with markdown + copy + regenerate buttons
 */
export default function MessageBubble({
  message,
  onRegenerate,
  isLast,
  onOpenArtifact,
  branchInfo,
  onEdit,
  onBranchPrev,
  onBranchNext,
  branchDisabled,
}) {
  const isUser = message.role === "user";

  return (
    <div className={`message-enter flex gap-2 sm:gap-3 md:gap-4 py-3 md:py-4 ${isUser ? "justify-end" : "justify-start"}`}>

      {!isUser && (
        <div className="w-6 h-6 md:w-7 md:h-7 rounded-full bg-brand flex items-center justify-center flex-shrink-0 mt-0.5">
          <span className="text-white text-[10px] md:text-xs font-bold">D</span>
        </div>
      )}

      <div className={`max-w-[96%] sm:max-w-[92%] md:max-w-[85%] min-w-0 ${isUser ? "order-first" : ""}`}>
        {isUser ? (
          <UserMessage
            message={message}
            branchInfo={branchInfo}
            onEdit={onEdit}
            onBranchPrev={onBranchPrev}
            onBranchNext={onBranchNext}
            branchDisabled={branchDisabled}
          />
        ) : (
          <AssistantMessage
            content={message.content}
            artifacts={message.artifacts}
            streaming={message.streaming}
            searching={message.searching}
            onRegenerate={onRegenerate}
            isLast={isLast}
            onOpenArtifact={onOpenArtifact}
          />
        )}
      </div>

      {/* ── Avatar (user only) ─────────────────────────────── */}
      {isUser && (
        <div className="w-6 h-6 md:w-7 md:h-7 rounded-full bg-surface-border flex items-center justify-center flex-shrink-0 mt-0.5">
          <span className="text-text-secondary text-[10px] md:text-xs font-bold">U</span>
        </div>
      )}
    </div>
  );
}

// ── User bubble with edit + branch navigation ─────────────────
function UserMessage({
  message,
  branchInfo,
  onEdit,
  onBranchPrev,
  onBranchNext,
  branchDisabled,
}) {
  const { content, attachment, id } = message;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(content);
  const [showActions, setShowActions] = useState(false);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(draft.length, draft.length);
    }
  }, [editing, draft.length]);

  const handleStartEdit = () => {
    setDraft(content);
    setEditing(true);
  };

  const handleCancel = () => {
    setDraft(content);
    setEditing(false);
  };

  const handleSave = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === content) {
      setEditing(false);
      return;
    }
    onEdit?.(id, trimmed);
    setEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSave();
    }
    if (e.key === "Escape") {
      handleCancel();
    }
  };

  return (
    <div
      className="flex flex-col items-end gap-1.5"
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      {attachment?.type === "image" && attachment.dataUrl && (
        <img
          src={attachment.dataUrl}
          alt={attachment.filename || "Attached image"}
          className="rounded-xl border border-surface-border max-w-[240px] max-h-48 object-cover"
        />
      )}
      {attachment?.type === "pdf" && attachment.filename && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-brand/10 border border-brand/25 text-xs text-text-primary max-w-full">
          <PdfIcon />
          <span className="truncate">{attachment.filename}</span>
        </div>
      )}

      <div className="relative group max-w-full">
        {editing ? (
          <div className="w-full min-w-[240px] max-w-lg space-y-2">
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={3}
              className="w-full rounded-2xl rounded-tr-sm border border-brand/40 bg-surface-input text-text-primary px-4 py-2.5 text-sm leading-relaxed resize-none focus:outline-none focus:border-brand"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="px-3 py-1 rounded-md text-xs text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!draft.trim()}
                className="px-3 py-1 rounded-md text-xs bg-brand hover:bg-brand-hover text-white disabled:opacity-50 transition-colors"
              >
                Save &amp; send
              </button>
            </div>
          </div>
        ) : (
          <>
            {content && (
              <div className="bg-surface-input text-text-primary px-4 py-2.5 rounded-2xl rounded-tr-sm text-sm leading-relaxed whitespace-pre-wrap">
                {content}
              </div>
            )}
            {!editing && onEdit && (
              <button
                type="button"
                onClick={handleStartEdit}
                className={`absolute -left-8 top-2 p-1.5 rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover transition-opacity ${
                  showActions ? "opacity-100" : "opacity-0"
                }`}
                title="Edit message"
                aria-label="Edit message"
              >
                <PencilIcon />
              </button>
            )}
          </>
        )}
      </div>

      {!editing && (
        <BranchNavigator
          branchInfo={branchInfo}
          onPrev={onBranchPrev}
          onNext={onBranchNext}
          disabled={branchDisabled}
        />
      )}
    </div>
  );
}

function PdfIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-brand flex-shrink-0">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

// ── Assistant message with markdown + action buttons ──────────
function AssistantMessage({ content, artifacts = [], streaming, searching, onRegenerate, isLast, onOpenArtifact }) {
  const [copied, setCopied] = useState(false);
  const [showActions, setShowActions] = useState(false);

  const handleCopyMessage = async () => {
    try {
      const artifactText = artifacts.map((a) => a.content).join("\n\n");
      const cleanContent = sanitizeUncertainMarkers(content);
      await navigator.clipboard.writeText(cleanContent + (artifactText ? "\n\n" + artifactText : ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard not available
    }
  };

  return (
    <div
      className="relative"
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      <div className="text-text-primary text-sm leading-relaxed">
        {searching && !content ? (
          <div className="flex items-center gap-2 py-2 text-text-secondary">
            <SearchSpinner />
            <span className="text-xs">Searching the web…</span>
          </div>
        ) : content === "" && streaming && !artifacts?.length ? (
          // Pulsing dots while waiting for first token
          <div className="flex gap-1 items-center py-2">
            <span className="w-2 h-2 rounded-full bg-text-muted animate-bounce [animation-delay:0ms]" />
            <span className="w-2 h-2 rounded-full bg-text-muted animate-bounce [animation-delay:150ms]" />
            <span className="w-2 h-2 rounded-full bg-text-muted animate-bounce [animation-delay:300ms]" />
          </div>
        ) : content?.trim() ? (
          <div className={`prose prose-invert prose-sm max-w-none ${streaming ? "typing-cursor" : ""}`}>
            <AssistantMarkdown content={content} streaming={streaming} />
          </div>
        ) : !streaming ? (
          <p className="text-text-muted text-sm py-1 italic">
            No response was generated. Try again or rephrase your question.
          </p>
        ) : streaming ? (
          <p className="text-text-muted text-xs py-1">Generating artifact…</p>
        ) : null}
      </div>

      {/* ── Artifact cards ─────────────────────────────────── */}
      {artifacts?.length > 0 && (
        <div className="mt-3 space-y-2">
          {artifacts.map((artifact) => (
            <button
              key={artifact.id}
              onClick={() => onOpenArtifact?.(artifact.id)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border border-surface-border bg-surface hover:border-brand/50 hover:bg-surface-hover transition-all text-left group"
            >
              <div className="w-8 h-8 rounded-lg bg-brand/15 flex items-center justify-center flex-shrink-0">
                <FileIcon />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-text-primary text-sm font-medium truncate">{artifact.title}</p>
                <p className="text-text-muted text-xs">
                  {artifact.type}{artifact.language ? ` · ${artifact.language}` : ""} · Click to open
                </p>
              </div>
              <span className="text-text-muted group-hover:text-brand text-xs flex-shrink-0">Open →</span>
            </button>
          ))}
        </div>
      )}

      {/* ── Action buttons — visible on hover, hidden while streaming ── */}
      {!streaming && !!(content?.trim() || artifacts?.length) && (
        <div
          className={`
            flex items-center gap-1 mt-2 transition-opacity duration-150
            ${showActions ? "opacity-100" : "opacity-0"}
          `}
        >
          {/* Copy full message */}
          <button
            onClick={handleCopyMessage}
            className="flex items-center gap-1.5 px-2 py-1 rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover text-xs transition-colors"
            title="Copy message"
          >
            {copied ? <><CheckIcon /><span>Copied</span></> : <><CopyIcon /><span>Copy</span></>}
          </button>

          {/* Regenerate — only show on last assistant message */}
          {isLast && onRegenerate && (
            <button
              onClick={onRegenerate}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover text-xs transition-colors"
              title="Regenerate response"
            >
              <RegenerateIcon />
              <span>Regenerate</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ── Code block with copy + run ────────────────────────────────
function CodeBlock({ language, children }) {
  const [copied, setCopied] = useState(false);
  const code = String(children).replace(/\n$/, "");
  const canRun = isRunnableLanguage(language);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group my-3 rounded-lg overflow-hidden border border-surface-border">
      <div className="flex items-center justify-between px-4 py-1.5 bg-[#1a1a1a] border-b border-surface-border">
        <span className="text-text-muted text-xs font-mono">{language}</span>
        <button
          onClick={handleCopy}
          className="text-text-muted hover:text-text-primary text-xs transition-colors flex items-center gap-1"
        >
          {copied ? <><CheckIcon /> Copied</> : <><CopyIcon /> Copy</>}
        </button>
      </div>
      <SyntaxHighlighter
        language={language}
        style={oneDark}
        customStyle={{ margin: 0, padding: "1rem", background: "#1a1a1a", fontSize: "0.8rem", lineHeight: "1.6" }}
        showLineNumbers={code.split("\n").length > 5}
      >
        {code}
      </SyntaxHighlighter>
      {canRun && <CodeRunner code={code} language={language} />}
    </div>
  );
}

// ── Icons ─────────────────────────────────────────────────────
function CopyIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  );
}

function SearchSpinner() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-brand animate-spin"
    >
      <circle cx="11" cy="11" r="8" className="opacity-25" />
      <path d="M21 12a9 9 0 0 0-9-9" />
    </svg>
  );
}

function WarningIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 flex-shrink-0 text-amber-400"
      aria-hidden="true"
    >
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function RegenerateIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

function FileIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-brand">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}