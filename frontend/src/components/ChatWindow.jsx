import { useEffect, useRef, useCallback, useState, useMemo } from "react";
import { useChat } from "../hooks/useChat.js";
import { useAttachments } from "../hooks/useAttachments.js";
import MessageBubble from "./MessageBubble.jsx";
import InputBar from "./InputBar.jsx";
import FollowUpSuggestions from "./FollowUpSuggestions.jsx";
import ArtifactPanel from "./ArtifactPanel.jsx";
import { findArtifactInConversation } from "../utils/artifactParser.js";
import {
  normalizeConversation,
  resolveActivePath,
  getBranchInfo,
  switchBranch,
  createUserBranch,
} from "../utils/messageTree.js";

export default function ChatWindow({
  conversation,
  onUpdateMessages,
  onUpdateMessageTree,
  onUpdateArtifact,
  onSetTitle,
  difficulty = "intermediate",
  onSetDifficulty,
  onToggleSidebar,
  sidebarOpen,
  user,
  isAuthenticated,
  onLogin,
  onLogout,
  messageInputRef,
  chatActionsRef,
}) {
  const normalized = useMemo(
    () => normalizeConversation(conversation),
    [conversation]
  );
  const messages = useMemo(
    () => resolveActivePath(normalized.messageTree),
    [normalized.messageTree]
  );

  const bottomRef = useRef(null);
  const [activeArtifactId, setActiveArtifactId] = useState(null);
  const contextSourceRef = useRef(null);
  const {
    attachFile,
    uploading: attaching,
    pendingAttachment,
    error: attachError,
    clearPendingAttachment,
    clearError: clearAttachError,
    consumePendingAttachment,
  } = useAttachments();

  const activeArtifact = activeArtifactId
    ? findArtifactInConversation(messages, activeArtifactId)
    : null;

  const { sendMessage, stopStreaming, isStreaming, error, providerFallbackNotice, clearProviderFallbackNotice } = useChat({
    messages,
    onUpdateMessages,
    onSetTitle,
    onArtifactOpen: setActiveArtifactId,
    getContextSource: () => contextSourceRef.current,
    consumePendingAttachment,
    onContextSourceSet: (filename) => {
      contextSourceRef.current = filename;
    },
    difficulty,
  });

  if (chatActionsRef) {
    chatActionsRef.current.stopStreaming = stopStreaming;
    chatActionsRef.current.isStreaming = isStreaming;
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleRegenerate = useCallback(() => {
    if (isStreaming) return;

    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUserMsg) return;

    onUpdateMessages((prev) => {
      const lastAssistantIndex = [...prev].map((m) => m.role).lastIndexOf("assistant");
      if (lastAssistantIndex === -1) return prev;
      return prev.filter((_, i) => i !== lastAssistantIndex);
    });

    setActiveArtifactId(null);

    setTimeout(() => {
      sendMessage(lastUserMsg.content, { regenerate: true });
    }, 50);
  }, [isStreaming, messages, onUpdateMessages, sendMessage]);

  const handleEditMessage = useCallback(
    (messageId, newContent) => {
      if (isStreaming) return;

      onUpdateMessageTree((tree) => createUserBranch(tree, messageId, newContent));
      setActiveArtifactId(null);

      setTimeout(() => {
        sendMessage(newContent, { editResend: true });
      }, 50);
    },
    [isStreaming, onUpdateMessageTree, sendMessage]
  );

  const handleSwitchBranch = useCallback(
    (messageId, direction) => {
      if (isStreaming) return;
      setActiveArtifactId(null);
      onUpdateMessageTree((tree) => switchBranch(tree, messageId, direction));
    },
    [isStreaming, onUpdateMessageTree]
  );

  const handleUpdateArtifact = useCallback(
    (artifactId, content) => {
      onUpdateArtifact?.(artifactId, content);
    },
    [onUpdateArtifact]
  );

  const isEmpty = messages.length === 0;
  const lastAssistantIndex = [...messages].map((m) => m.role).lastIndexOf("assistant");
  const lastAssistantMsg = lastAssistantIndex !== -1 ? messages[lastAssistantIndex] : null;
  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");

  const showSuggestions =
    !isStreaming &&
    !!lastAssistantMsg &&
    !!(lastAssistantMsg.content?.trim() || lastAssistantMsg.artifacts?.length) &&
    !lastAssistantMsg.streaming &&
    !!lastUserMsg;

  return (
    <div className="flex h-full bg-surface overflow-hidden">
      <div className={`flex flex-col min-w-0 ${activeArtifact ? "flex-1" : "w-full"}`}>
        <header className="flex items-center min-h-12 md:h-12 px-3 md:px-4 py-2 md:py-0 flex-shrink-0 border-b border-surface-border/60 gap-2">
          <div className="flex items-center min-w-0 flex-1 gap-1 md:gap-2">
            {!sidebarOpen && (
              <button
                onClick={onToggleSidebar}
                className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors touch-manipulation flex-shrink-0"
                title="Open menu"
                aria-label="Open menu"
              >
                <span className="md:hidden">
                  <MenuIcon />
                </span>
                <span className="hidden md:inline">
                  <SidebarIcon />
                </span>
              </button>
            )}
            <span className="text-text-secondary text-sm font-medium truncate min-w-0">
              {conversation?.title || "New conversation"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 md:gap-2 flex-shrink-0">
            <DifficultySelect
              value={difficulty}
              onChange={onSetDifficulty}
              disabled={isStreaming}
            />
            {isAuthenticated ? (
              <>
                <span className="hidden lg:inline text-text-muted text-xs truncate max-w-[120px]">
                  {user?.name || user?.email}
                </span>
                <button
                  onClick={onLogout}
                  className="px-2.5 md:px-3 py-2 md:py-1.5 min-h-[44px] md:min-h-0 rounded-lg text-xs text-text-secondary hover:text-text-primary hover:bg-surface-hover transition-colors touch-manipulation"
                >
                  Log out
                </button>
              </>
            ) : (
              <button
                onClick={onLogin}
                className="px-2.5 md:px-3 py-2 md:py-1.5 min-h-[44px] md:min-h-0 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-medium transition-colors touch-manipulation whitespace-nowrap"
              >
                <span className="sm:hidden">Log in</span>
                <span className="hidden sm:inline">Log in / Sign up</span>
              </button>
            )}
          </div>
        </header>

        {providerFallbackNotice && (
          <div className="flex-shrink-0 px-3 sm:px-4 py-2 border-b border-amber-500/30 bg-amber-500/10">
            <div className="max-w-3xl mx-auto flex items-start gap-2">
              <span className="text-amber-400 text-sm flex-shrink-0" aria-hidden="true">⚡</span>
              <p className="text-amber-200/90 text-xs sm:text-sm flex-1">{providerFallbackNotice}</p>
              <button
                type="button"
                onClick={clearProviderFallbackNotice}
                className="text-amber-300/70 hover:text-amber-100 text-lg leading-none px-1 touch-manipulation"
                aria-label="Dismiss notice"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto overscroll-contain">
          {isEmpty ? (
            <EmptyState onSend={sendMessage} />
          ) : (
            <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 md:py-6 space-y-1">
              {messages.map((msg, index) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isLast={index === lastAssistantIndex}
                  branchInfo={getBranchInfo(normalized.messageTree, msg.id)}
                  onRegenerate={handleRegenerate}
                  onEdit={handleEditMessage}
                  onBranchPrev={() => handleSwitchBranch(msg.id, -1)}
                  onBranchNext={() => handleSwitchBranch(msg.id, 1)}
                  branchDisabled={isStreaming}
                  onOpenArtifact={setActiveArtifactId}
                />
              ))}

              {showSuggestions && (
                <FollowUpSuggestions
                  key={lastAssistantMsg.id}
                  userMessage={lastUserMsg.content}
                  assistantMessage={lastAssistantMsg.content}
                  onSelect={(question) => sendMessage(question)}
                />
              )}

              {error && (
                <div className="flex justify-center mt-2">
                  <div className="bg-red-900/30 border border-red-700 text-red-300 text-sm px-4 py-2 rounded-lg max-w-md text-center">
                    ⚠ {error}
                  </div>
                </div>
              )}

              <div ref={bottomRef} className="h-1" />
            </div>
          )}
        </main>

        <div className="flex-shrink-0 px-3 sm:px-4 pb-3 md:pb-4 pt-2 max-w-3xl mx-auto w-full">
          <InputBar
            onSend={sendMessage}
            onStop={stopStreaming}
            isStreaming={isStreaming}
            disabled={false}
            inputRef={messageInputRef}
            onAttachFile={attachFile}
            attaching={attaching}
            pendingAttachment={pendingAttachment}
            onClearPendingAttachment={clearPendingAttachment}
            uploadError={attachError}
            onClearUploadError={clearAttachError}
          />
          <p className="text-text-muted text-[11px] sm:text-xs text-center mt-2 px-1">
            DevChat can make mistakes. Verify important information.
          </p>
        </div>
      </div>

      {activeArtifact && (
        <ArtifactPanel
          artifact={activeArtifact}
          onClose={() => setActiveArtifactId(null)}
          onUpdate={handleUpdateArtifact}
        />
      )}
    </div>
  );
}

function EmptyState({ onSend }) {
  const suggestions = [
    "Write Express error middleware for my project",
    "What's the difference between useCallback and useMemo?",
    "How do I handle async errors in Express middleware?",
    "Explain REST vs GraphQL trade-offs",
  ];

  return (
    <div className="flex flex-col items-center justify-center h-full px-3 sm:px-4 pb-12 md:pb-16">
      <div className="mb-6 md:mb-8 text-center">
        <div className="w-11 h-11 md:w-12 md:h-12 rounded-2xl bg-brand flex items-center justify-center mx-auto mb-3 md:mb-4">
          <span className="text-white text-lg md:text-xl font-bold">D</span>
        </div>
        <h1 className="text-text-primary text-xl md:text-2xl font-semibold">DevChat</h1>
        <p className="text-text-secondary text-sm mt-1">Your personal skill-enhancement assistant</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-xl">
        {suggestions.map((s) => (
          <button
            key={s}
            onClick={() => onSend(s)}
            className="text-left px-3 sm:px-4 py-3 min-h-[44px] rounded-xl border border-surface-border bg-surface-message hover:border-brand/50 hover:bg-surface-hover text-text-secondary hover:text-text-primary text-sm transition-all duration-150 touch-manipulation"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function DifficultySelect({ value, onChange, disabled }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      disabled={disabled}
      aria-label="Explanation difficulty"
      title="Explanation difficulty"
      className="rounded-lg border border-surface-border bg-surface-input text-text-secondary text-xs px-2 py-2 md:py-1.5 min-h-[44px] md:min-h-0 focus:outline-none focus:border-brand/50 disabled:opacity-50 cursor-pointer hover:text-text-primary transition-colors touch-manipulation max-w-[7.5rem] sm:max-w-none"
    >
      <option value="beginner">Beginner</option>
      <option value="intermediate">Intermediate</option>
      <option value="advanced">Advanced</option>
    </select>
  );
}

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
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
