import dotenv from "dotenv";
dotenv.config();

const OLLAMA_BASE = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const EMBED_MODEL = process.env.EMBEDDING_MODEL || "nomic-embed-text";

/**
 * getEmbedding()
 * Converts a text string into a vector embedding using Ollama.
 * nomic-embed-text is free, open source, and runs locally.
 *
 * @param {string} text
 * @returns {Promise<number[]>} embedding vector
 */
export async function getEmbedding(text) {
  const response = await fetch(`${OLLAMA_BASE}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: EMBED_MODEL,
      prompt: text,
    }),
  });

  if (!response.ok) {
    throw new Error(
      `Embedding failed (${response.status}): ${response.statusText}`
    );
  }

  const data = await response.json();

  if (!data.embedding || !Array.isArray(data.embedding)) {
    throw new Error("Invalid embedding response from Ollama");
  }

  return data.embedding;
}

/**
 * getBatchEmbeddings()
 * Embeds multiple texts — runs them sequentially to avoid overloading Ollama.
 *
 * @param {string[]} texts
 * @returns {Promise<number[][]>}
 */
export async function getBatchEmbeddings(texts) {
  const embeddings = [];
  for (const text of texts) {
    const emb = await getEmbedding(text);
    embeddings.push(emb);
  }
  return embeddings;
}