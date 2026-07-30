import { Router } from "express";
import { v4 as uuidv4 } from "uuid";
import {
  clearConversations,
  deleteConversation,
  getConversations,
  importConversations,
  saveConversations,
  upsertConversation,
} from "../services/userStore.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.use(requireAuth);

function freshConversation() {
  return {
    id: uuidv4(),
    title: "New conversation",
    difficulty: "intermediate",
    messages: {
      nodes: {},
      rootIds: [],
      activeRootIndex: 0,
      headId: null,
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

router.get("/", (req, res) => {
  let conversations = getConversations(req.user.id);

  if (conversations.length === 0) {
    const conv = freshConversation();
    saveConversations(req.user.id, [conv]);
    conversations = [conv];
  }

  res.json({
    conversations: conversations.map(({ id, title, messages, createdAt, difficulty }) => ({
      id,
      title,
      messages,
      createdAt,
      difficulty: difficulty || "intermediate",
    })),
  });
});

router.post("/", (req, res) => {
  const conv = freshConversation();
  upsertConversation(req.user.id, conv);
  res.status(201).json({ conversation: conv });
});

router.put("/:id", (req, res) => {
  const { id } = req.params;
  const { title, messages, difficulty } = req.body;
  const conversations = getConversations(req.user.id);
  const existing = conversations.find((c) => c.id === id);

  if (!existing) {
    return res.status(404).json({ error: "Conversation not found" });
  }

  const updated = {
    ...existing,
    title: typeof title === "string" ? title : existing.title,
    difficulty:
      typeof difficulty === "string" && ["beginner", "intermediate", "advanced"].includes(difficulty)
        ? difficulty
        : existing.difficulty || "intermediate",
    messages: messages ?? existing.messages,
    updatedAt: Date.now(),
  };

  upsertConversation(req.user.id, updated);
  res.json({ conversation: updated });
});

router.delete("/", (req, res) => {
  clearConversations(req.user.id);
  const conv = freshConversation();
  saveConversations(req.user.id, [conv]);
  res.json({ conversations: [conv] });
});

router.delete("/:id", (req, res) => {
  const { id } = req.params;
  const before = getConversations(req.user.id);

  if (!before.some((c) => c.id === id)) {
    return res.status(404).json({ error: "Conversation not found" });
  }

  const remaining = deleteConversation(req.user.id, id);

  if (remaining.length === 0) {
    const conv = freshConversation();
    saveConversations(req.user.id, [conv]);
    return res.json({ ok: true, created: conv });
  }

  res.json({ ok: true });
});

router.post("/import", (req, res) => {
  const incoming = req.body.conversations;
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return res.json({ imported: [] });
  }

  const imported = importConversations(req.user.id, incoming);
  res.json({ imported });
});

export default router;
