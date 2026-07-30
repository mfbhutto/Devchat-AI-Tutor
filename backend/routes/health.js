import { Router } from "express";
import { getChromaClient } from "../services/chromaClient.js";
import dotenv from "dotenv";
dotenv.config();

const router = Router();

/**
 * GET /api/health
 * Returns status of backend, LLM provider, and ChromaDB
 */
router.get("/", async (req, res) => {
  const status = {
    server: "ok",
    llmProvider: process.env.LLM_PROVIDER,
    model:
      process.env.LLM_PROVIDER === "groq"
        ? process.env.GROQ_MODEL
        : process.env.OLLAMA_MODEL,
    chroma: "unknown",
    timestamp: new Date().toISOString(),
  };

  // Check ChromaDB connectivity
  try {
    const client = getChromaClient();
    await client.heartbeat();
    status.chroma = "ok";
  } catch {
    status.chroma = "unavailable (RAG disabled)";
  }

  res.json(status);
});

export default router;