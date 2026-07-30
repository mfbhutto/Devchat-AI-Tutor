import { normalizeConversation, resolveActivePath } from "./messageTree.js";

const DEFAULT_CONVERSATION_LIMIT = 10;
const MIN_MESSAGES = 2;

/** True if conversation has enough active-path content for a quiz. */
export function conversationHasQuizContent(conversation) {
  const normalized = normalizeConversation(conversation);
  const path = resolveActivePath(normalized.messageTree);
  const withContent = path.filter((m) => m?.content?.trim());
  return withContent.length >= MIN_MESSAGES;
}

/**
 * Prepare the last N conversations for quiz generation (active path only).
 */
export function prepareConversationsForQuiz(
  conversations,
  limit = DEFAULT_CONVERSATION_LIMIT
) {
  return [...conversations]
    .filter(conversationHasQuizContent)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, limit)
    .map((conv) => {
      const normalized = normalizeConversation(conv);
      const path = resolveActivePath(normalized.messageTree);

      return {
        id: conv.id,
        title: conv.title || "Untitled",
        messages: path
          .filter((m) => m?.content?.trim())
          .map((m) => ({
            role: m.role,
            content: m.content.trim(),
          })),
      };
    });
}
