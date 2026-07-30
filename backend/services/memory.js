import { v4 as uuidv4 } from "uuid";
import { getOrCreateCollection } from "./chromaClient.js";
import { getEmbedding } from "./embeddings.js";
import { simpleChat } from "./llm.js";
import dotenv from "dotenv";

dotenv.config();

const MEMORY_COLLECTION = process.env.CHROMA_MEMORY_COLLECTION || "user_memories";

let memoryCollection;

async function getMemoryCollection() {
  if (memoryCollection) return memoryCollection;

  memoryCollection = await getOrCreateCollection(MEMORY_COLLECTION, {
    "hnsw:space": "cosine",
  });

  return memoryCollection;
}

const REMEMBER_PATTERNS = [
  /^remember\s+(?:that\s+)?(.+)/i,
  /^don'?t\s+forget\s+(?:that\s+)?(.+)/i,
  /^keep\s+in\s+mind\s+(?:that\s+)?(.+)/i,
  /^save\s+this\s*[:\-]?\s*(.+)/i,
  /^note\s+(?:that\s+)?(.+)/i,
];

/**
 * detectRememberIntent()
 * Detects when the user wants to save a long-term memory.
 */
export function detectRememberIntent(message) {
  const trimmed = message.trim();

  for (const pattern of REMEMBER_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) {
      const content = match[1].replace(/[.!?]+$/, "").trim();
      if (content.length >= 3 && content.length <= 500) {
        return { isRemember: true, content };
      }
    }
  }

  return { isRemember: false, content: null };
}

/**
 * searchMemories()
 * Semantic search over stored user facts for a specific owner.
 */
export async function searchMemories(query, topK = 3, threshold = 0.35, ownerId = null) {
  const col = await getMemoryCollection();
  const where = ownerId ? { userId: ownerId } : undefined;

  const existing = await col.get({ where, include: ["documents"] });
  const count = existing.ids?.length || 0;
  if (count === 0) return [];

  const queryEmbedding = await getEmbedding(query);
  const results = await col.query({
    queryEmbeddings: [queryEmbedding],
    nResults: Math.min(topK, count),
    include: ["documents", "distances", "metadatas"],
    where,
  });

  if (!results.documents?.[0]) return [];

  return results.documents[0]
    .map((doc, i) => ({
      id: results.ids[0][i],
      content: doc,
      score: 1 - results.distances[0][i] / 2,
      metadata: results.metadatas[0][i] || {},
    }))
    .filter((r) => r.score >= threshold)
    .sort((a, b) => b.score - a.score);
}

/**
 * listMemories()
 * Returns all stored memories for an owner (newest first).
 */
export async function listMemories(ownerId = null) {
  const col = await getMemoryCollection();
  const where = ownerId ? { userId: ownerId } : undefined;

  const results = await col.get({
    where,
    include: ["documents", "metadatas"],
  });

  if (!results.ids?.length) return [];

  return results.ids
    .map((id, i) => ({
      id,
      content: results.documents[i],
      category: results.metadatas[i]?.category || "fact",
      source: results.metadatas[i]?.source || "explicit",
      createdAt: results.metadatas[i]?.createdAt || null,
    }))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

/**
 * addMemory()
 * Stores a user fact. Skips near-duplicates within the same owner.
 */
export async function addMemory({ content, category = "fact", source = "explicit", ownerId = null }) {
  const trimmed = content?.trim();
  if (!trimmed || trimmed.length < 3) {
    throw new Error("Memory content is too short");
  }
  if (trimmed.length > 500) {
    throw new Error("Memory content exceeds 500 characters");
  }

  const existing = await searchMemories(trimmed, 1, 0.88, ownerId);
  if (existing.length > 0) {
    return { id: existing[0].id, content: existing[0].content, duplicate: true };
  }

  const col = await getMemoryCollection();
  const id = uuidv4();
  const embedding = await getEmbedding(trimmed);
  const createdAt = new Date().toISOString();

  await col.add({
    ids: [id],
    embeddings: [embedding],
    documents: [trimmed],
    metadatas: [{ category, source, createdAt, userId: ownerId || "guest-shared" }],
  });

  console.log(`[Memory] Saved for ${ownerId || "guest"}: "${trimmed.slice(0, 60)}..."`);
  return { id, content: trimmed, duplicate: false };
}

/**
 * Parse a JSON array from LLM output that may include markdown fences or trailing prose.
 */
function parseFactsArray(raw) {
  if (!raw || typeof raw !== "string") return [];

  const stripped = raw
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  // Strict parse when the whole reply is valid JSON
  try {
    const parsed = JSON.parse(stripped);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // fall through
  }

  // Extract first [...] block (handles trailing explanation text)
  const start = stripped.indexOf("[");
  const end = stripped.lastIndexOf("]");
  if (start === -1 || end <= start) return [];

  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * deleteMemory()
 */
export async function deleteMemory(id, ownerId = null) {
  const col = await getMemoryCollection();

  if (ownerId) {
    const existing = await col.get({ ids: [id], include: ["metadatas"] });
    const owner = existing.metadatas?.[0]?.userId;
    if (owner && owner !== ownerId) {
      throw new Error("Memory not found");
    }
  }

  await col.delete({ ids: [id] });
  console.log(`[Memory] Deleted: ${id}`);
}

/**
 * extractMemoriesFromExchange()
 * Automatically extracts durable user facts from a conversation turn.
 * Runs in the background after each chat response.
 */
export async function extractMemoriesFromExchange(userMessage, assistantMessage, ownerId = null) {
  const user = userMessage?.trim() || "";
  const assistant = assistantMessage?.trim() || "";

  if (user.length < 15 || assistant.length < 40) return [];
  if (detectRememberIntent(user).isRemember) return [];

  const prompt = `Analyze this chat exchange and extract durable facts about the USER worth remembering in future conversations.

User message:
"${user.slice(0, 600)}"

Assistant reply:
"${assistant.slice(0, 800)}"

Rules:
- Only extract facts about the USER: projects, stack, preferences, skill level, goals, recurring context
- Do NOT extract generic technical knowledge, temporary debugging, or one-off questions
- Each fact must be one short sentence in third person, starting with "User"
- Max 2 facts per exchange — only high-confidence ones
- Return [] if nothing durable is worth remembering

Return ONLY a valid JSON array of strings. Example: ["User is building a RAG chatbot with Groq", "User prefers TypeScript"]`;

  try {
    const { content: reply } = await simpleChat([{ role: "user", content: prompt }], { temperature: 0.1 });
    const facts = parseFactsArray(reply);

    if (!Array.isArray(facts)) return [];

    const saved = [];
    for (const fact of facts.slice(0, 2)) {
      if (typeof fact !== "string") continue;
      const content = fact.trim();
      if (content.length < 10 || content.length > 500) continue;
      if (!content.toLowerCase().startsWith("user")) continue;

      const result = await addMemory({ content, source: "inferred", ownerId });
      if (!result.duplicate) saved.push(result);
    }

    if (saved.length > 0) {
      console.log(`[Memory] Auto-learned ${saved.length} fact(s) from conversation`);
    }
    return saved;
  } catch (err) {
    console.warn("[Memory] Auto-extract failed:", err.message);
    return [];
  }
}

/**
 * getMemoryStats()
 */
export async function getMemoryStats() {
  try {
    const col = await getMemoryCollection();
    const count = await col.count();
    return { collection: MEMORY_COLLECTION, memoryCount: count };
  } catch (err) {
    return { collection: MEMORY_COLLECTION, memoryCount: 0, error: err.message };
  }
}
