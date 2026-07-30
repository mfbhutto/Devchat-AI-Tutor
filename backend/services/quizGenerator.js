import { simpleChat } from "./llm.js";

const MAX_CONTEXT_CHARS = 14000;
const MAX_MSG_CHARS = 1200;

/**
 * Build a compact text block from conversation excerpts sent by the frontend.
 */
export function buildQuizContext(conversations) {
  if (!Array.isArray(conversations) || conversations.length === 0) {
    return { context: "", messageCount: 0, conversationCount: 0 };
  }

  const parts = [];
  let messageCount = 0;
  let totalChars = 0;

  for (const conv of conversations) {
    const title = String(conv.title || "Untitled").trim();
    const messages = Array.isArray(conv.messages) ? conv.messages : [];
    const convLines = [];

    for (const msg of messages) {
      const role = msg.role === "assistant" ? "Assistant" : "User";
      const content = String(msg.content || "").trim();
      if (!content) continue;

      const clipped = content.length > MAX_MSG_CHARS
        ? content.slice(0, MAX_MSG_CHARS) + "…"
        : content;

      convLines.push(`${role}: ${clipped}`);
      messageCount += 1;
    }

    if (convLines.length === 0) continue;

    const block = `### Conversation: ${title}\n${convLines.join("\n")}`;
    if (totalChars + block.length > MAX_CONTEXT_CHARS) break;

    parts.push(block);
    totalChars += block.length;
  }

  return {
    context: parts.join("\n\n"),
    messageCount,
    conversationCount: parts.length,
  };
}

function parseQuizJson(raw) {
  const cleaned = String(raw || "")
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  const parsed = JSON.parse(cleaned);
  if (!Array.isArray(parsed.questions)) {
    throw new Error("Invalid quiz format: missing questions array");
  }
  return parsed.questions;
}

function normalizeQuestion(q, index) {
  const type = q.type === "short_answer" ? "short_answer" : "multiple_choice";
  const topic = String(q.topic || "General").trim();
  const question = String(q.question || "").trim();
  const explanation = String(q.explanation || "").trim();
  const sourceHint = String(q.sourceHint || "").trim();

  if (!question || !explanation) {
    throw new Error(`Question ${index + 1} is missing required fields`);
  }

  if (type === "multiple_choice") {
    const options = Array.isArray(q.options)
      ? q.options.map((o) => String(o).trim()).filter(Boolean)
      : [];
    if (options.length < 2) {
      throw new Error(`Question ${index + 1} needs at least 2 options`);
    }

    let correctIndex = Number(q.correctIndex);
    if (Number.isNaN(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      const letter = String(q.correctAnswer || q.correctIndex || "").trim().toUpperCase();
      const letterMap = { A: 0, B: 1, C: 2, D: 3, E: 4 };
      correctIndex = letterMap[letter] ?? 0;
    }

    return {
      id: q.id || `q${index + 1}`,
      type,
      topic,
      question,
      options,
      correctIndex,
      correctAnswer: options[correctIndex],
      explanation,
      sourceHint,
      acceptableAnswers: [],
    };
  }

  const correctAnswer = String(q.correctAnswer || "").trim();
  if (!correctAnswer) {
    throw new Error(`Question ${index + 1} is missing correctAnswer`);
  }

  const acceptableAnswers = Array.isArray(q.acceptableAnswers)
    ? q.acceptableAnswers.map((a) => String(a).trim()).filter(Boolean)
    : [];

  return {
    id: q.id || `q${index + 1}`,
    type,
    topic,
    question,
    options: [],
    correctIndex: -1,
    correctAnswer,
    explanation,
    sourceHint,
    acceptableAnswers,
  };
}

/**
 * Generate quiz questions grounded in the user's conversation history.
 */
export async function generateQuizFromConversations(conversations) {
  const { context, messageCount, conversationCount } = buildQuizContext(conversations);

  if (messageCount < 2 || context.length < 100) {
    const err = new Error(
      "Not enough conversation content to generate a quiz. Chat about a few topics first, then try again."
    );
    err.status = 400;
    throw err;
  }

  const prompt = `You are creating a learning quiz for a developer based ONLY on the conversation excerpts below.
Do NOT invent topics that are not discussed. Every question must be answerable from this material.

${context}

Rules:
- Generate exactly 5 questions
- Mix multiple_choice (3–4 options each) and short_answer questions (~60% MC, ~40% short answer)
- Each question must reference a specific topic, concept, or fact from the conversations above
- "topic" = short label for the subject (e.g. "React hooks", "Python f-strings")
- "sourceHint" = which conversation/title the fact came from (brief)
- For multiple_choice: set correctIndex (0-based) for the correct option
- For short_answer: set correctAnswer and optional acceptableAnswers (synonyms/variants)
- Explanations should teach — cite what was discussed, don't be vague
- Vary difficulty: recall facts, apply concepts, compare ideas from the chats
- Do NOT ask about meta chat UI, tokens, or the chatbot itself

Return ONLY valid JSON in this exact shape:
{
  "questions": [
    {
      "id": "q1",
      "type": "multiple_choice",
      "topic": "Topic label",
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "explanation": "Why this is correct, based on the conversation.",
      "sourceHint": "From conversation: Title"
    },
    {
      "id": "q2",
      "type": "short_answer",
      "topic": "Topic label",
      "question": "Question text?",
      "correctAnswer": "expected answer",
      "acceptableAnswers": ["alternate phrasing"],
      "explanation": "Why this is correct.",
      "sourceHint": "From conversation: Title"
    }
  ]
}`;

  const { content, usage, model } = await simpleChat(
    [{ role: "user", content: prompt }],
    { temperature: 0.4 }
  );

  const rawQuestions = parseQuizJson(content);
  const questions = rawQuestions.slice(0, 5).map(normalizeQuestion);

  if (questions.length === 0) {
    throw new Error("Failed to generate quiz questions");
  }

  return {
    questions,
    meta: {
      conversationCount,
      messageCount,
      questionCount: questions.length,
    },
    usage,
    model,
  };
}
