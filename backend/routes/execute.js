import { Router } from "express";
import {
  executeCode,
  fetchRuntimes,
  getKnownLanguages,
  isPistonAvailable,
  prepareExecuteJob,
  resolvePistonLanguage,
} from "../services/piston.js";

const router = Router();

router.get("/status", async (_req, res) => {
  const available = await isPistonAvailable();
  res.json({
    available,
    url: process.env.PISTON_URL || "http://localhost:2000",
  });
});

router.get("/languages", async (_req, res) => {
  try {
    const available = await isPistonAvailable();
    const runtimes = available ? await fetchRuntimes() : [];
    res.json({
      available,
      aliases: getKnownLanguages(),
      runtimes: runtimes.map((r) => ({
        language: r.language,
        version: r.version,
        aliases: r.aliases || [],
      })),
    });
  } catch (err) {
    res.json({
      available: false,
      aliases: getKnownLanguages(),
      runtimes: [],
      error: err.message,
    });
  }
});

router.post("/prepare", async (req, res) => {
  const { code = "", language } = req.body;

  if (!language) {
    return res.status(400).json({ error: "language is required" });
  }

  try {
    const job = await prepareExecuteJob(language, code);
    res.json(job);
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: err.message });
  }
});

router.post("/", async (req, res) => {
  const { code, language, stdin = "" } = req.body;

  if (!code) {
    return res.status(400).json({ error: "code is required" });
  }
  if (!language) {
    return res.status(400).json({ error: "language is required" });
  }

  if (!resolvePistonLanguage(language)) {
    return res.status(400).json({
      error: `Unsupported language: ${language}`,
    });
  }

  try {
    const result = await executeCode({
      sourceCode: code,
      language,
      stdin,
    });
    res.json(result);
  } catch (err) {
    console.error("[Execute/Piston]", err.message);
    const status = err.status || 500;
    res.status(status).json({
      error: err.message,
      hint:
        status >= 500
          ? "Is Piston running? docker run -d --name piston --privileged -e PISTON_RUN_TIMEOUT=15000 -e PISTON_RUN_CPU_TIME=15000 -v piston-data:/piston/packages -p 2000:2000 ghcr.io/engineer-man/piston"
          : undefined,
    });
  }
});

export default router;
