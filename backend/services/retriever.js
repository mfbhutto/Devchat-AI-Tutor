import { getOrCreateCollection } from "./chromaClient.js";
import { getEmbedding } from "./embeddings.js";
import dotenv from "dotenv";
dotenv.config();

const CHROMA_URL = process.env.CHROMA_URL || "http://localhost:8000";
const COLLECTION_NAME = process.env.CHROMA_COLLECTION || "skills_knowledge";

// Singleton collection
let collection;

async function getCollection() {
  if (collection) return collection;

  collection = await getOrCreateCollection(COLLECTION_NAME, {
    "hnsw:space": "cosine",
  });

  return collection;
}

/**
 * searchKnowledge()
 * Finds the most semantically relevant chunks from your knowledge base.
 *
 * @param {string} query      - User's question
 * @param {number} topK       - How many results to return (default 4)
 * @param {number} threshold  - Minimum similarity score 0–1 (default 0.5)
 * @returns {Promise<Array<{document: string, score: number, metadata: object}>>}
 */
export async function searchKnowledge(query, topK = 4, threshold = 0.35, ownerId = null) {
  const col = await getCollection();
  const where = ownerId ? { userId: ownerId } : undefined;

  const queryEmbedding = await getEmbedding(query);

  const results = await col.query({
    queryEmbeddings: [queryEmbedding],
    nResults: topK,
    include: ["documents", "distances", "metadatas"],
    where,
  });

  if (!results.documents?.[0]) return [];

  // Zip results and filter by threshold
  const docs = results.documents[0];
  const distances = results.distances[0]; // cosine distance: 0 = identical, 2 = opposite
  const metadatas = results.metadatas[0];

  return docs
    .map((doc, i) => ({
      document: doc,
      // Convert cosine distance to similarity score (0–1)
      score: 1 - distances[i] / 2,
      metadata: metadatas[i] || {},
    }))
    .filter((r) => r.score >= threshold)
    .sort((a, b) => b.score - a.score); // highest relevance first
}

/**
 * getDocumentsBySource()
 * Returns all chunks from a specific uploaded file, in order.
 */
export async function getDocumentsBySource(sourceFilename, ownerId = null) {
  const col = await getCollection();
  const where = ownerId
    ? { $and: [{ userId: ownerId }, { source: sourceFilename }] }
    : { source: sourceFilename };

  try {
    const results = await col.get({
      where,
      include: ["documents", "metadatas"],
    });

    if (!results.documents?.length) return [];

    return results.documents
      .map((doc, i) => ({
        document: doc,
        metadata: results.metadatas[i] || {},
        chunkIndex: results.metadatas[i]?.chunkIndex ?? i,
      }))
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
  } catch (err) {
    console.warn("[Retriever] Source filter failed, scanning collection:", err.message);
    const all = await col.get({ include: ["documents", "metadatas"] });
    if (!all.documents?.length) return [];

    return all.documents
      .map((doc, i) => ({
        document: doc,
        metadata: all.metadatas[i] || {},
        chunkIndex: all.metadatas[i]?.chunkIndex ?? i,
      }))
      .filter((d) => {
        const sourceMatch = d.metadata.source === sourceFilename;
        const ownerMatch = !ownerId || d.metadata.userId === ownerId;
        return sourceMatch && ownerMatch;
      })
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
  }
}

/**
 * buildContextFromSource()
 * Builds RAG context string from an uploaded file's chunks.
 */
export async function buildContextFromSource(sourceFilename, maxChars = 12000, ownerId = null) {
  const chunks = await getDocumentsBySource(sourceFilename, ownerId);
  if (chunks.length === 0) return "";

  const combined = chunks.map((c) => c.document).join("\n\n");
  const trimmed = combined.length > maxChars
    ? combined.slice(0, maxChars) + "\n\n[... truncated ...]"
    : combined;

  return `[Uploaded file: ${sourceFilename}]\n${trimmed}`;
}

/**
 * addDocuments()
 * Add new chunks to the knowledge base at runtime.
 * Mainly used by ingest.js, but can also support dynamic ingestion.
 *
 * @param {Array<{id: string, text: string, metadata?: object}>} documents
 */
export async function addDocuments(documents) {
  const col = await getCollection();

  const ids = documents.map((d) => sanitizeDocId(d.id));
  const texts = documents.map((d) => d.text);
  const metadatas = documents.map((d) => sanitizeMetadata(d.metadata || {}));

  const embeddings = [];
  for (const text of texts) {
    const emb = await getEmbedding(text);
    embeddings.push(emb);
  }

  await col.add({
    ids,
    embeddings,
    documents: texts,
    metadatas,
  });

  console.log(`[Retriever] Added ${documents.length} documents to ChromaDB`);
}

/**
 * ChromaDB metadata only accepts string, number, or boolean — no null/undefined.
 */
function sanitizeMetadata(metadata) {
  const clean = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (value === null || value === undefined) continue;
    if (typeof value === "string" || typeof value === "boolean") {
      clean[key] = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      clean[key] = value;
    } else {
      clean[key] = String(value);
    }
  }
  return clean;
}

/** Safe ID for ChromaDB (no spaces or special chars). */
function sanitizeDocId(id) {
  return String(id).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 200);
}

/**
 * getCollectionStats()
 * Returns count of indexed documents — useful for health checks.
 */
export async function getCollectionStats(ownerId = null) {
  try {
    const col = await getCollection();
    if (ownerId) {
      const results = await col.get({ where: { userId: ownerId } });
      return { collection: COLLECTION_NAME, documentCount: results.ids?.length || 0 };
    }
    const count = await col.count();
    return { collection: COLLECTION_NAME, documentCount: count };
  } catch (err) {
    return { collection: COLLECTION_NAME, documentCount: 0, error: err.message };
  }
}