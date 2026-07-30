import { Router } from "express";
import { generateQuizFromConversations } from "../services/quizGenerator.js";
import { recordUsage } from "../services/usageStore.js";
import { resolveOwner } from "../middleware/auth.js";

const router = Router();

router.use(resolveOwner);

/**
 * POST /api/quiz/generate
 * Body: { conversations: [{ id, title, messages: [{ role, content }] }] }
 */
router.post("/generate", async (req, res) => {
  const { conversations } = req.body;

  if (!conversations || !Array.isArray(conversations)) {
    return res.status(400).json({ error: "conversations array is required" });
  }

  try {
    const result = await generateQuizFromConversations(conversations);

    if (result.usage) {
      recordUsage(req.ownerId, result.usage, result.model);
    }

    res.json({
      questions: result.questions,
      meta: result.meta,
    });
  } catch (err) {
    console.error("[Quiz Generate Error]", err.message);
    res.status(err.status || 500).json({
      error: err.message || "Failed to generate quiz",
    });
  }
});

export default router;
