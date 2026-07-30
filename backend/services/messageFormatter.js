/**
 * formatMessagesForLlm()
 * Converts API messages (with optional attachments) into LLM-ready format.
 * Images become multimodal content arrays for vision models.
 */
export function formatMessagesForLlm(messages) {
  return messages.map((msg) => {
    if (msg.role !== "user") {
      return { role: msg.role, content: msg.content };
    }

    const att = msg.attachment;
    if (att?.type === "image" && att.dataUrl) {
      const parts = [];
      if (msg.content?.trim()) {
        parts.push({ type: "text", text: msg.content.trim() });
      } else {
        parts.push({ type: "text", text: "What is in this image? Describe and help me understand it." });
      }
      parts.push({ type: "image_url", image_url: { url: att.dataUrl } });
      return { role: "user", content: parts };
    }

    return { role: msg.role, content: msg.content };
  });
}

export function conversationHasImages(messages) {
  return messages.some(
    (m) => m.attachment?.type === "image" && m.attachment?.dataUrl
  );
}
