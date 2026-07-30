import { Router } from "express";
import { streamChatWithWebSearch, simpleChat } from "../services/llm.js";
import { recordUsage } from "../services/usageStore.js";
import { searchKnowledge, buildContextFromSource } from "../services/retriever.js";
import { buildSystemPrompt } from "../services/promptBuilder.js";
import { searchMemories, addMemory, detectRememberIntent, extractMemoriesFromExchange } from "../services/memory.js";
import { formatMessagesForLlm, conversationHasImages } from "../services/messageFormatter.js";
import { isLikelyGibberish } from "../services/inputQuality.js";
import { resolveOwner } from "../middleware/auth.js";

const router = Router();

router.use(resolveOwner);

/**
 * POST /api/chat
 * Body: { messages: [{role, content}], regenerate?: boolean }
 * Streams back: text/event-stream (SSE)
 */
router.post("/", async (req, res) => {
  const { messages, regenerate = false, contextSource = null, difficulty = "intermediate" } = req.body;

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "messages array is required" });
  }

  const latestUserMessage = messages[messages.length - 1]?.content || "";
  const ownerId = req.ownerId;
  const gibberish = isLikelyGibberish(latestUserMessage);

  try {
    let retrievedContext = "";
    let memoryContext = "";
    let savedMemory = null;

    if (!gibberish) {
      try {
        if (contextSource) {
          const sourceContext = await buildContextFromSource(contextSource, 12000, ownerId);
          if (sourceContext) {
            retrievedContext = sourceContext;
          }
        }

        if (!retrievedContext) {
          const results = await searchKnowledge(latestUserMessage, 4, 0.35, ownerId);
          if (results.length > 0) {
            retrievedContext = results
              .map((r, i) => `[Source ${i + 1}]\n${r.document}`)
              .join("\n\n");
          }
        } else {
          const extra = await searchKnowledge(latestUserMessage, 2, 0.5, ownerId);
          if (extra.length > 0) {
            const extraContext = extra
              .map((r, i) => `[Related ${i + 1}]\n${r.document}`)
              .join("\n\n");
            retrievedContext = `${retrievedContext}\n\n---\n\n${extraContext}`;
          }
        }
      } catch (ragErr) {
        console.warn("[RAG] Skipped (ChromaDB unavailable):", ragErr.message);
      }

      try {
        const { isRemember, content: rememberContent } = detectRememberIntent(latestUserMessage);
        if (isRemember && !regenerate) {
          savedMemory = await addMemory({ content: rememberContent, source: "explicit", ownerId });
        }

        const memoryResults = await searchMemories(latestUserMessage, 5, 0.35, ownerId);
        if (memoryResults.length > 0) {
          memoryContext = memoryResults.map((m) => `- ${m.content}`).join("\n");
        }
      } catch (memErr) {
        console.warn("[Memory] Skipped (ChromaDB unavailable):", memErr.message);
      }
    }

    const hasImages = conversationHasImages(messages);
    const systemPrompt = buildSystemPrompt(retrievedContext, memoryContext, difficulty);

    const formattedMessages = formatMessagesForLlm(messages);

    const llmMessages = [
      { role: "system", content: systemPrompt },
      ...formattedMessages,
      ...(contextSource && retrievedContext ? [{
        role: "system",
        content: `The user uploaded "${contextSource}" in this conversation. Their question refers to that file. Summarize and answer using the uploaded file content provided in the knowledge base context above. Do NOT say the file was not provided.`,
      }] : []),
      ...(hasImages ? [{
        role: "system",
        content: "The user attached an image to their message. Analyze the image carefully and answer their question based on what you see. Be specific about visual details, text in the image, code, diagrams, or errors shown.",
      }] : []),
      ...(savedMemory && !savedMemory.duplicate ? [{
        role: "system",
        content: `The user just asked you to remember: "${savedMemory.content}". Briefly confirm you saved this to long-term memory, then answer any other part of their message if applicable.`,
      }] : []),
      ...(regenerate ? [{
        role: "system",
        content: "The user was not satisfied with your previous answer. Provide a DIFFERENT response — use a different structure, different examples, and a different angle. Do NOT repeat what you said before."
      }] : []),
      ...(gibberish ? [{
        role: "system",
        content:
          "The user's latest message does not look like a clear question or request. " +
          "Do NOT search the web, do NOT repeat your previous answer, and do NOT continue an old topic. " +
          "Politely ask them to rephrase or say what they need help with (one or two short sentences).",
      }] : []),
    ];

    const llmOptions = {
      temperature: regenerate ? 0.85 : 0.3,
      regenerate,
      enableWebSearch: !gibberish,
    };

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    if (savedMemory) {
      res.write(`data: ${JSON.stringify({ memorySaved: savedMemory })}\n\n`);
    }

    const stream = await streamChatWithWebSearch(llmMessages, llmOptions, {
      onSearching: () => {
        res.write(`data: ${JSON.stringify({ searching: true })}\n\n`);
      },
    });

    let assistantReply = "";
    let sessionUsage = null;
    let sessionModel = null;
    let providerUsed = null;

    for await (const chunk of stream) {
      if (chunk.providerFallback) {
        providerUsed = chunk.provider || "ollama";
        res.write(
          `data: ${JSON.stringify({
            providerFallback: true,
            provider: chunk.provider,
            message: chunk.message,
          })}\n\n`
        );
        continue;
      }
      if (chunk.usage) {
        sessionUsage = chunk.usage;
        sessionModel = chunk.model || sessionModel;
        if (chunk.provider) providerUsed = chunk.provider;
        continue;
      }
      if (!providerUsed) providerUsed = "groq";
      const token = chunk.choices?.[0]?.delta?.content || "";
      if (token) {
        assistantReply += token;
        res.write(`data: ${JSON.stringify({ token })}\n\n`);
      }
    }

    console.log(`[Chat] Request completed — provider: ${providerUsed || process.env.LLM_PROVIDER || "unknown"}`);

    let usageStats = null;
    if (sessionUsage && (sessionUsage.prompt_tokens || sessionUsage.completion_tokens)) {
      usageStats = recordUsage(ownerId, sessionUsage, sessionModel || process.env.GROQ_MODEL);
    }

    res.write(`data: ${JSON.stringify({ done: true, usage: usageStats })}\n\n`);
    res.end();

    // Auto-learn from this exchange in the background (no user action needed)
    if (!regenerate && assistantReply.length > 40) {
      extractMemoriesFromExchange(latestUserMessage, assistantReply, ownerId).catch((err) =>
        console.warn("[Memory] Background extract error:", err.message)
      );
    }
  } catch (err) {
    console.error("[Chat Route Error]", err);
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
      res.end();
    } else {
      res.status(500).json({ error: "LLM request failed", detail: err.message });
    }
  }
});

/**
 * POST /api/chat/suggestions
 * Body: { userMessage: string, assistantMessage: string }
 * Returns: { suggestions: string[] } — 3 follow-up questions
 */
router.post("/suggestions", async (req, res) => {
  const { userMessage, assistantMessage } = req.body;

  if (!userMessage || !assistantMessage) {
    return res.status(400).json({ error: "userMessage and assistantMessage are required" });
  }

  try {
    const prompt = `Based on this conversation:

User asked: "${userMessage}"

Assistant answered: "${assistantMessage.slice(0, 800)}"

Generate exactly 3 short follow-up questions the user might want to ask next to deepen their understanding.
Rules:
- Each question must be on its own line
- No numbering, no bullets, no dashes — just the question text
- Keep each question under 12 words
- Make them progressively deeper (basic → intermediate → advanced)
- Return ONLY the 3 questions, nothing else`;

    const { content: reply, usage, model } = await simpleChat(
      [{ role: "user", content: prompt }],
      { temperature: 0.6 }
    );

    if (usage) {
      recordUsage(req.ownerId, usage, model);
    }

    const suggestions = reply
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 5 && line.includes("?"))
      .slice(0, 3);

    res.json({ suggestions });
  } catch (err) {
    console.error("[Suggestions Error]", err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/chat/simple
 * Non-streaming version (useful for testing)
 */
router.post("/simple", async (req, res) => {
  const { messages } = req.body;
  if (!messages) return res.status(400).json({ error: "messages required" });

  try {
    const systemPrompt = buildSystemPrompt("");
    const llmMessages = [{ role: "system", content: systemPrompt }, ...messages];
    const { content: reply } = await simpleChat(llmMessages);
    res.json({ reply });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;