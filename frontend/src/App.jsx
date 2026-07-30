import { useState, useCallback, useEffect, useRef } from "react";
import Sidebar from "./components/Sidebar.jsx";
import ChatWindow from "./components/ChatWindow.jsx";
import AuthModal from "./components/AuthModal.jsx";
import ShortcutsModal from "./components/ShortcutsModal.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts.js";
import { apiFetch } from "./utils/api.js";
import { v4 as uuidv4 } from "uuid";
import {
  createConversation,
  normalizeConversation,
  resolveActivePath,
  applyPathUpdaterToTree,
} from "./utils/messageTree.js";

const STORAGE_KEY = "devchat_conversations";
const ACTIVE_KEY = "devchat_active_id";

function isDesktopViewport() {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(min-width: 768px)").matches;
}

function isMobileViewport() {
  return !isDesktopViewport();
}

function normalizeAll(conversations) {
  return conversations.map((c) => normalizeConversation(c));
}

function loadGuestConversations() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeAll(parsed);
      }
    }
  } catch {
    // corrupted data — start fresh
  }
  return [createConversation(uuidv4())];
}

function loadGuestActiveId(conversations) {
  try {
    const saved = localStorage.getItem(ACTIVE_KEY);
    if (saved && conversations.find((c) => c.id === saved)) return saved;
  } catch {}
  return conversations[0].id;
}

function readGuestConversationsFromStorage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeAll(parsed);
      }
    }
  } catch {}
  return [];
}

/** Serialize conversation for localStorage / server (tree lives in `messages` field) */
function conversationForStorage(conv) {
  const normalized = normalizeConversation(conv);
  return {
    id: normalized.id,
    title: normalized.title,
    difficulty: normalized.difficulty || "intermediate",
    createdAt: normalized.createdAt,
    messageTree: normalized.messageTree,
    messages: normalized.messageTree,
  };
}

export default function App() {
  const { user, loading: authLoading, isAuthenticated, logout } = useAuth();
  const [conversations, setConversations] = useState(loadGuestConversations);
  const [activeId, setActiveId] = useState(() => loadGuestActiveId(loadGuestConversations()));
  const [sidebarOpen, setSidebarOpen] = useState(() => isDesktopViewport());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const syncTimerRef = useRef(null);
  const skipGuestPersistRef = useRef(false);
  const searchInputRef = useRef(null);
  const messageInputRef = useRef(null);
  const chatActionsRef = useRef({ isStreaming: false, stopStreaming: null });

  const activeConversation = conversations.find((c) => c.id === activeId);

  // ── Guest mode: persist to localStorage (includes branch tree) ──
  useEffect(() => {
    if (authLoading || isAuthenticated || skipGuestPersistRef.current) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(conversations.map(conversationForStorage))
      );
    } catch {
      // storage full or unavailable
    }
  }, [conversations, authLoading, isAuthenticated]);

  useEffect(() => {
    if (authLoading || isAuthenticated) return;
    try {
      localStorage.setItem(ACTIVE_KEY, activeId);
    } catch {}
  }, [activeId, authLoading, isAuthenticated]);

  // ── Logged in: load conversations from server ─────────────
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;

    let cancelled = false;

    async function loadUserConversations() {
      setConversationsLoading(true);
      try {
        const guestChats = readGuestConversationsFromStorage();
        const hasGuestContent = guestChats.some((c) => {
          const path = resolveActivePath(normalizeConversation(c).messageTree);
          return path.length > 0 || c.title !== "New conversation";
        });

        if (hasGuestContent) {
          await apiFetch("/api/conversations/import", {
            method: "POST",
            body: JSON.stringify({
              conversations: guestChats.map(conversationForStorage),
            }),
          });
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(ACTIVE_KEY);
        }

        const { conversations: serverConversations } = await apiFetch("/api/conversations");
        if (cancelled) return;

        skipGuestPersistRef.current = true;
        setConversations(normalizeAll(serverConversations));
        setActiveId(serverConversations[0]?.id || uuidv4());
      } catch (err) {
        console.error("[Conversations load]", err);
      } finally {
        if (!cancelled) setConversationsLoading(false);
      }
    }

    loadUserConversations();
    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, user?.id]);

  // ── Logged in: debounced sync active conversation ─────────
  useEffect(() => {
    if (!isAuthenticated || !activeId) return;

    const active = conversations.find((c) => c.id === activeId);
    if (!active) return;

    const path = resolveActivePath(normalizeConversation(active).messageTree);
    if (path.some((m) => m.streaming)) return;

    clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      const stored = conversationForStorage(active);
      apiFetch(`/api/conversations/${activeId}`, {
        method: "PUT",
        body: JSON.stringify({
          title: stored.title,
          difficulty: stored.difficulty,
          messages: stored.messageTree,
        }),
      }).catch((err) => console.error("[Conversation sync]", err));
    }, 1500);

    return () => clearTimeout(syncTimerRef.current);
  }, [conversations, activeId, isAuthenticated]);

  const handleLogout = useCallback(() => {
    logout();
    skipGuestPersistRef.current = false;
    const guest = loadGuestConversations();
    setConversations(guest);
    setActiveId(loadGuestActiveId(guest));
  }, [logout]);

  /** Apply a flat-path updater from useChat → reconcile into the message tree */
  const updateMessages = useCallback((id, updater) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const conv = normalizeConversation(c);
        const nextTree = applyPathUpdaterToTree(conv.messageTree, updater);
        return { ...conv, messageTree: nextTree };
      })
    );
  }, []);

  /** Direct tree mutation (branch switch, edit) */
  const updateMessageTree = useCallback((id, treeUpdater) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const conv = normalizeConversation(c);
        return { ...conv, messageTree: treeUpdater(conv.messageTree) };
      })
    );
  }, []);

  const updateArtifact = useCallback((convId, artifactId, content) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== convId) return c;
        const conv = normalizeConversation(c);
        const nodes = { ...conv.messageTree.nodes };
        for (const nodeId of Object.keys(nodes)) {
          if (!nodes[nodeId].artifacts?.length) continue;
          nodes[nodeId] = {
            ...nodes[nodeId],
            artifacts: nodes[nodeId].artifacts.map((a) =>
              a.id === artifactId ? { ...a, content } : a
            ),
          };
        }
        return { ...conv, messageTree: { ...conv.messageTree, nodes } };
      })
    );
  }, []);

  const setConversationTitle = useCallback((id, title) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title } : c))
    );
  }, []);

  const setConversationDifficulty = useCallback((id, difficulty) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, difficulty } : c))
    );
  }, []);

  const newConversation = useCallback(async () => {
    if (isAuthenticated) {
      try {
        const { conversation } = await apiFetch("/api/conversations", { method: "POST" });
        setConversations((prev) => [normalizeConversation(conversation), ...prev]);
        setActiveId(conversation.id);
        return;
      } catch (err) {
        console.error("[New conversation]", err);
      }
    }

    const conv = createConversation(uuidv4());
    setConversations((prev) => [conv, ...prev]);
    setActiveId(conv.id);
  }, [isAuthenticated]);

  const deleteConversation = useCallback(
    async (id) => {
      if (isAuthenticated) {
        try {
          const data = await apiFetch(`/api/conversations/${id}`, { method: "DELETE" });
          setConversations((prev) => {
            const next = prev.filter((c) => c.id !== id);
            if (next.length === 0 && data.created) {
              setActiveId(data.created.id);
              return [normalizeConversation(data.created)];
            }
            if (id === activeId && next.length > 0) setActiveId(next[0].id);
            return next.length > 0 ? next : prev;
          });
          return;
        } catch (err) {
          console.error("[Delete conversation]", err);
        }
      }

      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (next.length === 0) {
          const fresh = createConversation(uuidv4());
          setActiveId(fresh.id);
          return [fresh];
        }
        if (id === activeId) setActiveId(next[0].id);
        return next;
      });
    },
    [activeId, isAuthenticated]
  );

  const clearAllConversations = useCallback(async () => {
    if (isAuthenticated) {
      try {
        const { conversations: freshList } = await apiFetch("/api/conversations", {
          method: "DELETE",
        });
        setConversations(normalizeAll(freshList));
        setActiveId(freshList[0]?.id || uuidv4());
        return;
      } catch (err) {
        console.error("[Clear conversations]", err);
      }
    }

    const fresh = createConversation(uuidv4());
    setConversations([fresh]);
    setActiveId(fresh.id);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(ACTIVE_KEY);
  }, [isAuthenticated]);

  const focusSearch = useCallback(() => {
    setSidebarOpen(true);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select?.();
    });
  }, []);

  const focusMessageInput = useCallback(() => {
    messageInputRef.current?.focus();
  }, []);

  const handleSelectConversation = useCallback((id) => {
    setActiveId(id);
    if (isMobileViewport()) {
      setSidebarOpen(false);
    }
  }, []);

  // Close sidebar overlay when resizing to desktop (inline layout)
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (e) => {
      if (e.matches) setSidebarOpen(true);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useKeyboardShortcuts({
    enabled: !authLoading && !(isAuthenticated && conversationsLoading),
    showShortcuts,
    onNewConversation: newConversation,
    onShowShortcuts: () => setShowShortcuts(true),
    onCloseShortcuts: () => setShowShortcuts(false),
    chatActionsRef,
    onFocusSearch: focusSearch,
    onFocusMessageInput: focusMessageInput,
    hasSearchInput: true,
  });

  if (authLoading || (isAuthenticated && conversationsLoading)) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface text-text-secondary text-sm">
        Loading…
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-surface">
      <Sidebar
        open={sidebarOpen}
        conversations={conversations}
        activeId={activeId}
        onSelect={handleSelectConversation}
        onNew={newConversation}
        onDelete={deleteConversation}
        onClearAll={clearAllConversations}
        onToggle={() => setSidebarOpen((o) => !o)}
        onClose={() => setSidebarOpen(false)}
        searchInputRef={searchInputRef}
        user={user}
        isAuthenticated={isAuthenticated}
        onLogin={() => setShowAuthModal(true)}
        onLogout={handleLogout}
      />

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {activeConversation && (
          <ChatWindow
            key={activeId}
            conversation={activeConversation}
            onUpdateMessages={(updater) => updateMessages(activeId, updater)}
            onUpdateMessageTree={(treeUpdater) => updateMessageTree(activeId, treeUpdater)}
            onUpdateArtifact={(artifactId, content) => updateArtifact(activeId, artifactId, content)}
            onSetTitle={(title) => setConversationTitle(activeId, title)}
            difficulty={activeConversation.difficulty || "intermediate"}
            onSetDifficulty={(level) => setConversationDifficulty(activeId, level)}
            onToggleSidebar={() => setSidebarOpen((o) => !o)}
            sidebarOpen={sidebarOpen}
            user={user}
            isAuthenticated={isAuthenticated}
            onLogin={() => setShowAuthModal(true)}
            onLogout={handleLogout}
            messageInputRef={messageInputRef}
            chatActionsRef={chatActionsRef}
          />
        )}
      </div>

      {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
    </div>
  );
}
