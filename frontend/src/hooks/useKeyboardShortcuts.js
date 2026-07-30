import { useEffect } from "react";

function isMessageTextarea(target) {
  return (
    target?.tagName?.toLowerCase() === "textarea" &&
    target.dataset?.devchatInput === "message"
  );
}

function isModKey(e) {
  return e.metaKey || e.ctrlKey;
}

/**
 * Global keyboard shortcuts for DevChat.
 * Shortcuts are suppressed while typing in the message textarea (Esc still works).
 */
export function useKeyboardShortcuts({
  enabled = true,
  showShortcuts = false,
  onNewConversation,
  onShowShortcuts,
  onCloseShortcuts,
  chatActionsRef,
  onFocusSearch,
  onFocusMessageInput,
  hasSearchInput = true,
}) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e) => {
      const inMessageInput = isMessageTextarea(e.target);
      const streaming = chatActionsRef?.current?.isStreaming;
      const stopStreaming = chatActionsRef?.current?.stopStreaming;

      // Esc — always available; close help first, then stop streaming
      if (e.key === "Escape") {
        if (showShortcuts) {
          e.preventDefault();
          onCloseShortcuts?.();
          return;
        }
        if (streaming) {
          e.preventDefault();
          stopStreaming?.();
        }
        return;
      }

      if (inMessageInput) return;

      if (!isModKey(e)) return;

      const key = e.key.toLowerCase();

      if (key === "k") {
        e.preventDefault();
        onNewConversation?.();
        return;
      }

      if (key === "/") {
        e.preventDefault();
        if (showShortcuts) onCloseShortcuts?.();
        else onShowShortcuts?.();
        return;
      }

      if (key === "f") {
        e.preventDefault();
        if (hasSearchInput) onFocusSearch?.();
        else onFocusMessageInput?.();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    enabled,
    showShortcuts,
    chatActionsRef,
    onNewConversation,
    onShowShortcuts,
    onCloseShortcuts,
    onFocusSearch,
    onFocusMessageInput,
    hasSearchInput,
  ]);
}

export function isMacPlatform() {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPod|iPad/i.test(navigator.platform);
}

export function modKeyLabel() {
  return isMacPlatform() ? "⌘" : "Ctrl";
}
