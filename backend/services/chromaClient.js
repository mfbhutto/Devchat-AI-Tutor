import { ChromaClient } from "chromadb";
import dotenv from "dotenv";

dotenv.config();

const CHROMA_URL = process.env.CHROMA_URL || "http://localhost:8000";

let client;

function parseChromaUrl(url) {
  try {
    const parsed = new URL(url);
    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : parsed.protocol === "https:" ? 443 : 80,
      ssl: parsed.protocol === "https:",
    };
  } catch {
    return { host: "localhost", port: 8000, ssl: false };
  }
}

/**
 * Shared Chroma client (v2 API — requires chromadb npm ^3.x).
 */
export function getChromaClient() {
  if (!client) {
    const { host, port, ssl } = parseChromaUrl(CHROMA_URL);
    client = new ChromaClient({ host, port, ssl });
  }
  return client;
}

export async function getOrCreateCollection(name, metadata = {}) {
  const chroma = getChromaClient();
  return chroma.getOrCreateCollection({
    name,
    metadata,
    embeddingFunction: null,
  });
}

export { CHROMA_URL };
