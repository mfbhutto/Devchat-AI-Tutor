import { Router } from "express";
import { addMemory, deleteMemory, listMemories, getMemoryStats } from "../services/memory.js";
import { resolveOwner } from "../middleware/auth.js";

const router = Router();

router.use(resolveOwner);

router.get("/", async (req, res) => {
  try {
    const memories = await listMemories(req.ownerId);
    res.json({ memories });
  } catch (err) {
    console.error("[Memory Route Error]", err);
    res.status(500).json({ error: "Failed to list memories", detail: err.message });
  }
});

router.post("/", async (req, res) => {
  const { content, category } = req.body;

  if (!content?.trim()) {
    return res.status(400).json({ error: "content is required" });
  }

  try {
    const result = await addMemory({
      content: content.trim(),
      category: category || "fact",
      source: "explicit",
      ownerId: req.ownerId,
    });
    res.json({ success: true, memory: result });
  } catch (err) {
    console.error("[Memory Route Error]", err);
    res.status(500).json({ error: err.message });
  }
});

router.get("/stats", async (_req, res) => {
  try {
    const stats = await getMemoryStats();
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    await deleteMemory(req.params.id, req.ownerId);
    res.json({ success: true });
  } catch (err) {
    console.error("[Memory Route Error]", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
