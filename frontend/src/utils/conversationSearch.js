import { normalizeConversation, resolveActivePath } from "./messageTree.js";

const SNIPPET_RADIUS = 48;

/**
 * Collect message bodies for search — active path first, then other branches.
 */
export function getOrderedMessageTexts(conversation) {
  const conv = normalizeConversation(conversation);
  const tree = conv.messageTree;
  if (!tree?.nodes) return [];

  const activePath = resolveActivePath(tree);
  const activeIds = new Set(activePath.map((m) => m.id));

  const activeTexts = activePath
    .map((m) => m?.content)
    .filter((c) => typeof c === "string" && c.trim());

  const branchTexts = Object.values(tree.nodes)
    .filter((n) => n?.id && !activeIds.has(n.id))
    .map((n) => n.content)
    .filter((c) => typeof c === "string" && c.trim());

  return [...activeTexts, ...branchTexts];
}

/** Pre-index one conversation for fast repeated filtering. */
export function indexConversation(conversation) {
  const title = String(conversation?.title || "");
  const texts = getOrderedMessageTexts(conversation);
  const body = texts.join("\n");

  return {
    conversation,
    title,
    titleLower: title.toLowerCase(),
    bodyLower: body.toLowerCase(),
    texts,
  };
}

/** Build index for all conversations (memoize in Sidebar when list changes). */
export function indexConversations(conversations) {
  return conversations.map(indexConversation);
}

/**
 * Extract a short snippet around the first case-insensitive match in message texts.
 */
export function extractMatchSnippet(texts, query) {
  const q = query.trim();
  if (!q) return null;

  const qLower = q.toLowerCase();

  for (const text of texts) {
    const lower = text.toLowerCase();
    const matchIndex = lower.indexOf(qLower);
    if (matchIndex === -1) continue;

    const start = Math.max(0, matchIndex - SNIPPET_RADIUS);
    const end = Math.min(text.length, matchIndex + q.length + SNIPPET_RADIUS);
    const prefix = start > 0 ? "…" : "";
    const suffix = end < text.length ? "…" : "";
    return prefix + text.slice(start, end) + suffix;
  }

  return null;
}

/**
 * Split text into highlight / non-highlight segments (all matches, case-insensitive).
 * @returns {{ text: string, highlight: boolean }[]}
 */
export function highlightParts(text, query) {
  if (!text) return [];
  const q = query?.trim();
  if (!q) return [{ text, highlight: false }];

  const qLower = q.toLowerCase();
  const parts = [];
  let remaining = text;
  let lowerRemaining = remaining.toLowerCase();

  while (remaining.length > 0) {
    const idx = lowerRemaining.indexOf(qLower);
    if (idx === -1) {
      parts.push({ text: remaining, highlight: false });
      break;
    }
    if (idx > 0) {
      parts.push({ text: remaining.slice(0, idx), highlight: false });
    }
    parts.push({
      text: remaining.slice(idx, idx + q.length),
      highlight: true,
    });
    remaining = remaining.slice(idx + q.length);
    lowerRemaining = remaining.toLowerCase();
  }

  return parts;
}

/**
 * Filter conversations by query against title + all message content.
 * @returns {{ conversation, match: null | { query, titleMatch, contentMatch, snippet } }[]}
 */
export function filterConversations(indexed, query) {
  const q = query.trim();
  if (!q) {
    return indexed.map(({ conversation }) => ({ conversation, match: null }));
  }

  const qLower = q.toLowerCase();
  const results = [];

  for (const entry of indexed) {
    const { conversation, titleLower, bodyLower, texts } = entry;
    const titleMatch = titleLower.includes(qLower);
    const contentMatch = bodyLower.includes(qLower);

    if (!titleMatch && !contentMatch) continue;

    results.push({
      conversation,
      match: {
        query: q,
        titleMatch,
        contentMatch,
        snippet: contentMatch ? extractMatchSnippet(texts, q) : null,
      },
    });
  }

  return results;
}
