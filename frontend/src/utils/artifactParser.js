import { v4 as uuidv4 } from "uuid";

function parseAttrs(attrString) {
  const attrs = {};
  const re = /(\w+)="([^"]*)"/g;
  let match;
  while ((match = re.exec(attrString)) !== null) {
    attrs[match[1]] = match[2];
  }
  return attrs;
}

/**
 * parseArtifacts()
 * Extracts <artifact> blocks from assistant text.
 * Strips complete blocks from display text; hides incomplete blocks while streaming.
 *
 * @param {string} text
 * @param {object} options - { finalize: bool, existingIds?: Map }
 * @returns {{ cleanText: string, artifacts: Array }}
 */
export function parseArtifacts(text, { finalize = false, existingArtifacts = [] } = {}) {
  if (!text) return { cleanText: "", artifacts: [] };

  const artifacts = [];
  let index = 0;

  const artifactRe = /<artifact\s+([^>]*)>([\s\S]*?)<\/artifact>/gi;

  const cleanText = text
    .replace(artifactRe, (_, attrString, body) => {
      const attrs = parseAttrs(attrString);
      const existing = existingArtifacts[index];
      artifacts.push({
        id: existing?.id || uuidv4(),
        type: attrs.type || "code",
        title: attrs.title || "Untitled",
        language: attrs.language || "",
        content: body.trim(),
      });
      index += 1;
      return "";
    })
    .replace(/<artifact[\s\S]*$/i, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!finalize && !text.includes("</artifact>")) {
    // Still streaming inside an artifact — keep any parsed partials but text is already stripped
  }

  return { cleanText, artifacts };
}

export function findArtifactInConversation(messages, artifactId) {
  for (const msg of messages) {
    if (!msg.artifacts?.length) continue;
    const found = msg.artifacts.find((a) => a.id === artifactId);
    if (found) return found;
  }
  return null;
}
