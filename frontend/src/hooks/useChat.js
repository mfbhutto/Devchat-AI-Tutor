import { useState, useRef, useCallback } from "react";
import { v4 as uuidv4 } from "uuid";
import { parseArtifacts } from "../utils/artifactParser.js";
import { API_URL, buildAuthHeaders } from "../utils/api.js";

export function useChat({
  messages,
  onUpdateMessages,
  onSetTitle,
  onArtifactOpen,
  getContextSource,
  consumePendingAttachment,
  onContextSourceSet,
  difficulty = "intermediate",
}) {
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState(null);
  const [providerFallbackNotice, setProviderFallbackNotice] = useState(null);
  const abortRef = useRef(null);

  const sendMessage = useCallback(
    async (userText, options = {}) => {
      if (!userText.trim() || isStreaming) return;

      const { regenerate = false, editResend = false } = options;

      setError(null);
      setProviderFallbackNotice(null);

      let history;
      let contextSource = null;

      if (!regenerate && !editResend) {
        const attachment = consumePendingAttachment?.() || null;
        const userMessage = {
          id: uuidv4(),
          role: "user",
          content: userText.trim(),
          ...(attachment ? { attachment } : {}),
        };
        onUpdateMessages((prev) => [...prev, userMessage]);

        if (messages.length === 0) {
          onSetTitle(userText.slice(0, 40) + (userText.length > 40 ? "…" : ""));
        }

        history = [...messages, userMessage].map(({ role, content, attachment }) => ({
          role,
          content,
          ...(attachment ? { attachment } : {}),
        }));
        contextSource = attachment?.type === "pdf" ? attachment.filename : null;
        if (contextSource) onContextSourceSet?.(contextSource);
      } else if (editResend) {
        history = messages.map(({ role, content, attachment }) => ({
          role,
          content,
          ...(attachment ? { attachment } : {}),
        }));
        const lastUser = [...messages].reverse().find((m) => m.role === "user");
        contextSource = lastUser?.attachment?.type === "pdf" ? lastUser.attachment.filename : null;
      } else {
        history = messages.map(({ role, content, attachment }) => ({
          role,
          content,
          ...(attachment ? { attachment } : {}),
        }));
        const lastUser = [...messages].reverse().find((m) => m.role === "user");
        contextSource = lastUser?.attachment?.type === "pdf" ? lastUser.attachment.filename : null;
      }

      const assistantId = uuidv4();
      onUpdateMessages((prev) => [
        ...prev,
        { id: assistantId, role: "assistant", content: "", artifacts: [], streaming: true, searching: false },
      ]);

      setIsStreaming(true);

      try {
        const controller = new AbortController();
        abortRef.current = controller;

        const response = await fetch(`${API_URL}/api/chat`, {
          method: "POST",
          headers: buildAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            messages: history,
            regenerate,
            contextSource: contextSource || getContextSource?.() || null,
            difficulty,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: "Unknown error" }));
          throw new Error(err.error || `HTTP ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let accumulated = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const raw = decoder.decode(value, { stream: true });
          const lines = raw.split("\n").filter((l) => l.startsWith("data: "));

          for (const line of lines) {
            const jsonStr = line.slice(6);
            try {
              const parsed = JSON.parse(jsonStr);
              if (parsed.done) {
                if (parsed.usage) {
                  window.dispatchEvent(
                    new CustomEvent("devchat:usage-updated", { detail: parsed.usage })
                  );
                }
                break;
              }
              if (parsed.error) throw new Error(parsed.error);
              if (parsed.searching) {
                onUpdateMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, searching: true } : m
                  )
                );
                continue;
              }
              if (parsed.providerFallback) {
                setProviderFallbackNotice(
                  parsed.message || "Switched to local model due to high demand"
                );
                continue;
              }
              if (parsed.token) {
                accumulated += parsed.token;
                onUpdateMessages((prev) => {
                  const current = prev.find((m) => m.id === assistantId);
                  const { cleanText, artifacts } = parseArtifacts(accumulated, {
                    existingArtifacts: current?.artifacts || [],
                  });
                  return prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, content: cleanText, artifacts, streaming: true, searching: false }
                      : m
                  );
                });
              }
            } catch (parseErr) {
              if (parseErr.message && !parseErr.message.includes("JSON")) throw parseErr;
            }
          }
        }

        onUpdateMessages((prev) => {
          const current = prev.find((m) => m.id === assistantId);
          const { cleanText, artifacts } = parseArtifacts(accumulated, {
            finalize: true,
            existingArtifacts: current?.artifacts || [],
          });
          return prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: cleanText, artifacts, streaming: false, searching: false }
              : m
          );
        });

        const { artifacts: finalArtifacts } = parseArtifacts(accumulated, { finalize: true });
        if (finalArtifacts.length > 0) {
          onArtifactOpen?.(finalArtifacts[0].id);
        }
      } catch (err) {
        if (err.name === "AbortError") {
          onUpdateMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, streaming: false, content: (m.content || "") + "\n\n*[Stopped]*" }
                : m
            )
          );
        } else {
          setError(err.message);
          onUpdateMessages((prev) =>
            prev.filter((m) => !(m.id === assistantId && m.content === "" && !m.artifacts?.length))
          );
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [isStreaming, messages, onUpdateMessages, onSetTitle, onArtifactOpen, getContextSource, consumePendingAttachment, onContextSourceSet, difficulty]
  );

  const stopStreaming = useCallback(() => {
    if (abortRef.current) abortRef.current.abort();
  }, []);

  return {
    sendMessage,
    stopStreaming,
    isStreaming,
    error,
    providerFallbackNotice,
    clearProviderFallbackNotice: () => setProviderFallbackNotice(null),
  };
}
