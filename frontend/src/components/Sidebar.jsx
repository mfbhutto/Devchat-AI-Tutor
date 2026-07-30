import { useState, useMemo, useEffect } from "react";
import FileUpload from "./FileUpload.jsx";
import QuizMode from "./QuizMode.jsx";
import {
  indexConversations,
  filterConversations,
  highlightParts,
} from "../utils/conversationSearch.js";

function HighlightedText({ text, query, className = "" }) {
  const parts = useMemo(() => highlightParts(text, query), [text, query]);

  return (
    <span className={className}>
      {parts.map((part, i) =>
        part.highlight ? (
          <mark
            key={i}
            className="bg-brand/25 text-brand rounded-sm px-0.5 not-italic font-medium"
          >
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </span>
  );
}

export default function Sidebar({
  open,
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onClearAll,
  onToggle,
  onClose,
  searchInputRef,
  user,
  isAuthenticated,
  onLogin,
  onLogout,
}) {
  const [hoveredId, setHoveredId] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const searchIndex = useMemo(
    () => indexConversations(conversations),
    [conversations]
  );

  const filteredConversations = useMemo(
    () => filterConversations(searchIndex, searchQuery),
    [searchIndex, searchQuery]
  );

  const isSearching = searchQuery.trim().length > 0;
  const listItems = isSearching ? filteredConversations : searchIndex.map(({ conversation }) => ({
    conversation,
    match: null,
  }));

  const handleClearAll = () => {
    if (confirmClear) {
      onClearAll();
      setConfirmClear(false);
    } else {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3000);
    }
  };

  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(max-width: 767px)");
    if (!mq.matches) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={onClose ?? onToggle}
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
        />
      )}

      <aside
        className={`
          flex flex-col h-full bg-surface-sidebar overflow-hidden
          fixed inset-y-0 left-0 z-50 w-[min(100vw,16rem)] shadow-2xl
          transition-transform duration-300 ease-in-out
          ${open ? "translate-x-0" : "-translate-x-full pointer-events-none"}
          md:pointer-events-auto md:relative md:z-auto md:shadow-none md:flex-shrink-0
          md:translate-x-0 md:transition-[width] md:duration-300
          ${open ? "md:w-64" : "md:w-0"}
        `}
        aria-hidden={!open}
      >
        <div className="flex flex-col h-full w-full min-h-0 md:w-64">

          {/* ── Header ───────────────────────────────────────── */}
          <div className="flex items-center justify-between px-3 pt-3 pb-2 md:pt-4">
            <button
              onClick={onToggle}
              className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors touch-manipulation"
              title="Close sidebar"
            >
              <SidebarIcon />
            </button>
            <button
              onClick={onNew}
              className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors touch-manipulation"
              title="New conversation"
            >
              <PencilIcon />
            </button>
          </div>

          {/* ── Upload knowledge button ───────────────────────── */}
          <div className="px-3 pb-2 space-y-2">
            <button
              onClick={() => setShowUpload(true)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-surface-border text-text-muted hover:text-text-primary hover:border-brand/50 hover:bg-surface-hover text-xs transition-all duration-150"
            >
              <UploadIcon />
              <span>Upload knowledge file</span>
            </button>
            <button
              onClick={() => setShowQuiz(true)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-surface-border bg-brand/10 text-brand hover:bg-brand/20 text-xs font-medium transition-all duration-150"
            >
              <QuizIcon />
              <span>Quiz me</span>
            </button>
          </div>

          {/* ── Search ──────────────────────────────────────────── */}
          <div className="px-3 pb-2">
            <div className="relative">
              <SearchIcon />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search conversations…"
                aria-label="Search conversations"
                className="w-full rounded-lg border border-surface-border bg-surface-input text-text-primary text-sm pl-8 pr-8 py-2 placeholder:text-text-muted focus:outline-none focus:border-brand/50 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-text-muted hover:text-text-primary transition-colors"
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <ClearIcon />
                </button>
              )}
            </div>
          </div>

          {/* ── Conversation list ─────────────────────────────── */}
          <nav className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
            {!isSearching && conversations.length === 0 && (
              <p className="text-text-muted text-xs px-3 py-2">No conversations yet</p>
            )}
            {isSearching && listItems.length === 0 && (
              <div className="px-3 py-6 text-center">
                <p className="text-text-secondary text-sm">No results</p>
                <p className="text-text-muted text-xs mt-1">
                  Nothing matched &ldquo;{searchQuery.trim()}&rdquo;
                </p>
              </div>
            )}
            {listItems.map(({ conversation: conv, match }) => (
              <div
                key={conv.id}
                className="relative group"
                onMouseEnter={() => setHoveredId(conv.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                <button
                  onClick={() => onSelect(conv.id)}
                  className={`
                    w-full text-left px-3 py-2 rounded-lg text-sm transition-colors
                    ${conv.id === activeId
                      ? "bg-surface-hover text-text-primary"
                      : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                    }
                  `}
                >
                  <span className={`block ${match ? "" : "truncate"}`}>
                    {match?.titleMatch ? (
                      <HighlightedText text={conv.title} query={match.query} />
                    ) : (
                      conv.title
                    )}
                  </span>
                  {match?.snippet && (
                    <span className="block text-xs text-text-muted mt-0.5 line-clamp-2 leading-relaxed">
                      <HighlightedText text={match.snippet} query={match.query} />
                    </span>
                  )}
                </button>
                {hoveredId === conv.id && (
                  <button
                    onClick={(e) => { e.stopPropagation(); onDelete(conv.id); }}
                    className="absolute right-2 top-2 p-1 rounded text-text-muted hover:text-red-400 transition-colors"
                    title="Delete"
                  >
                    <TrashIcon />
                  </button>
                )}
              </div>
            ))}
          </nav>

          {/* ── Footer ───────────────────────────────────────── */}
          <div className="flex-shrink-0 px-3 py-4 border-t border-surface-border space-y-3">
            <button
              onClick={handleClearAll}
              className={`
                w-full text-xs px-3 py-1.5 rounded-lg transition-colors text-left
                ${confirmClear
                  ? "bg-red-900/40 text-red-400 border border-red-700"
                  : "text-text-muted hover:text-text-secondary hover:bg-surface-hover"
                }
              `}
            >
              {confirmClear ? "⚠ Click again to confirm" : "Clear all conversations"}
            </button>
            <div className="flex items-center gap-3 px-1">
              <div className="w-7 h-7 rounded-full bg-brand flex items-center justify-center text-white text-xs font-semibold flex-shrink-0">
                {isAuthenticated ? (user?.name?.[0] || user?.email?.[0] || "U").toUpperCase() : "G"}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-text-primary text-sm font-medium truncate">
                  {isAuthenticated ? user?.name || user?.email : "Guest"}
                </p>
                <p className="text-text-muted text-xs truncate">
                  {isAuthenticated ? "Chats synced to account" : "Local chats only"}
                </p>
              </div>
            </div>
            {isAuthenticated ? (
              <button
                onClick={onLogout}
                className="w-full text-xs px-3 py-1.5 rounded-lg text-text-muted hover:text-text-secondary hover:bg-surface-hover transition-colors text-left"
              >
                Log out
              </button>
            ) : (
              <button
                onClick={onLogin}
                className="w-full text-xs px-3 py-1.5 rounded-lg bg-brand/10 text-brand hover:bg-brand/20 transition-colors text-left"
              >
                Log in / Sign up
              </button>
            )}
          </div>

        </div>
      </aside>

      {/* ── File upload modal ─────────────────────────────────── */}
      {showUpload && <FileUpload onClose={() => setShowUpload(false)} />}
      {showQuiz && (
        <QuizMode conversations={conversations} onClose={() => setShowQuiz(false)} />
      )}
    </>
  );
}

function SearchIcon() {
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
      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function ClearIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function SidebarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M9 3v18" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4h6v2" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function QuizIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}
