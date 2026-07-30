import Groq from "groq-sdk";
import dotenv from "dotenv";
import { webSearch, formatSearchResults, isWebSearchConfigured } from "./webSearch.js";
import { mergeUsage, emptyUsage } from "./usageStore.js";

dotenv.config();

const provider = process.env.LLM_PROVIDER || "groq";
const FALLBACK_NOTICE =
  "Switched to local model due to high demand";

let groqClient;
if (provider === "groq") {
  groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
}

export const WEB_SEARCH_TOOL = {
  type: "function",
  function: {
    name: "web_search",
    description:
      "Search the web for current, up-to-date information. Use when the user asks about recent news, " +
      "events, product releases, prices, sports scores, weather, or anything that may have changed after " +
      "your training cutoff. Do not use for general programming concepts or timeless knowledge.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Concise search query (e.g. 'OpenAI latest model release 2026')",
        },
      },
      required: ["query"],
    },
  },
};

function isGroqFallbackError(err) {
  if (!err) return false;

  const status = err.status ?? err.statusCode ?? err.response?.status;
  if (status === 429 || status === 502 || status === 503 || status === 504) return true;

  const msg = String(err.message || err).toLowerCase();
  if (
    msg.includes("rate limit") ||
    msg.includes("too many requests") ||
    msg.includes("429") ||
    msg.includes("overloaded") ||
    msg.includes("capacity")
  ) {
    return true;
  }

  const codes = ["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN"];
  if (err.code && codes.includes(err.code)) return true;
  if (err.cause?.code && codes.includes(err.cause.code)) return true;

  if (
    msg.includes("fetch failed") ||
    msg.includes("network") ||
    msg.includes("connection") ||
    msg.includes("socket") ||
    msg.includes("timed out")
  ) {
    return true;
  }

  return false;
}

/** Strip tool/vision payloads so Ollama can consume Groq-formatted messages. */
function sanitizeMessagesForOllama(messages) {
  return messages
    .filter((m) => m.role === "system" || m.role === "user" || m.role === "assistant")
    .map((m) => {
      let content = m.content;

      if (Array.isArray(content)) {
        const textParts = content
          .filter((p) => p.type === "text")
          .map((p) => p.text)
          .join("\n");
        const hadImage = content.some((p) => p.type === "image_url");
        content = hadImage
          ? `${textParts}\n\n[Note: An image was attached but cannot be analyzed by the local model.]`
          : textParts;
      }

      if (typeof content !== "string") {
        content = String(content ?? "");
      }

      return { role: m.role, content };
    })
    .filter((m) => m.content?.trim());
}

function createGroqFallbackStream(groqGeneratorFactory, messages, options) {
  return (async function* () {
    if (provider !== "groq") {
      yield* ollamaStreamChat(messages, options);
      console.log("[LLM] Provider used: ollama");
      return;
    }

    try {
      yield* groqGeneratorFactory();
      console.log("[LLM] Provider used: groq");
    } catch (err) {
      if (!isGroqFallbackError(err)) throw err;

      console.warn(`[LLM] Groq unavailable (${err.message}), falling back to Ollama`);

      yield {
        providerFallback: true,
        provider: "ollama",
        message: FALLBACK_NOTICE,
      };

      const ollamaMessages = sanitizeMessagesForOllama(messages);
      yield* ollamaStreamChat(ollamaMessages, { ...options, skipTools: true });
      console.log("[LLM] Provider used: ollama (fallback from groq)");
    }
  })();
}

/**
 * streamChat()
 * @param {Array} messages
 * @param {object} options - optional overrides (temperature, etc.)
 */
export async function streamChat(messages, options = {}) {
  return createGroqFallbackStream(async function* () {
    if (provider === "groq") {
      const stream = await groqStreamChat(messages, options);
      yield* stream;
    } else if (provider === "ollama") {
      yield* ollamaStreamChat(messages, options);
    } else {
      throw new Error(`Unknown LLM_PROVIDER: ${provider}`);
    }
  }, messages, options);
}

/**
 * Stream chat with optional web_search tool routing (Groq only).
 * @param {Array} messages
 * @param {object} options
 * @param {{ onSearching?: () => void }} callbacks
 */
export async function streamChatWithWebSearch(messages, options = {}, callbacks = {}) {
  return createGroqFallbackStream(async function* () {
    if (provider === "ollama") {
      yield* ollamaStreamChat(messages, options);
      return;
    }

    if (provider !== "groq") {
      throw new Error(`Unknown LLM_PROVIDER: ${provider}`);
    }

    const useTools = options.enableWebSearch !== false && isWebSearchConfigured();

    if (useTools) {
      yield* groqStreamChatWithWebSearch(messages, options, callbacks);
    } else {
      const stream = await groqStreamChat(messages, options);
      yield* stream;
    }
  }, messages, options);
}

export function resolveGroqModelForMessages(messages, options = {}) {
  return resolveGroqModel(messages, options);
}

/**
 * simpleChat() — returns { content, usage, model, provider? }
 */
export async function simpleChat(messages, options = {}) {
  if (provider === "groq") {
    try {
      const model = resolveGroqModel(messages, options);
      const res = await groqClient.chat.completions.create({
        model,
        messages,
        temperature: options.temperature ?? 0.3,
        max_tokens: 2048,
        stream: false,
      });
      console.log("[LLM] Provider used: groq (simpleChat)");
      return {
        content: res.choices[0].message.content,
        usage: res.usage || null,
        model,
        provider: "groq",
      };
    } catch (err) {
      if (!isGroqFallbackError(err)) throw err;
      console.warn(`[LLM] Groq simpleChat failed (${err.message}), falling back to Ollama`);
    }
  }

  const ollamaMessages =
    provider === "groq" ? sanitizeMessagesForOllama(messages) : messages;

  const res = await fetch(`${process.env.OLLAMA_BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL || "mistral",
      messages: ollamaMessages,
      stream: false,
      options: { temperature: options.temperature ?? 0.3 },
    }),
  });

  if (!res.ok) throw new Error(`Ollama error: ${res.statusText}`);

  const data = await res.json();
  const model = process.env.OLLAMA_MODEL || "mistral";
  console.log(
    `[LLM] Provider used: ollama${provider === "groq" ? " (fallback from groq, simpleChat)" : " (simpleChat)"}`
  );

  return {
    content: data.message.content,
    usage: null,
    model,
    provider: "ollama",
    providerFallback: provider === "groq",
  };
}

function hasVisionContent(messages) {
  return messages.some(
    (m) =>
      Array.isArray(m.content) &&
      m.content.some((p) => p.type === "image_url")
  );
}

function resolveGroqModel(messages, options = {}) {
  if (options.model) return options.model;
  if (hasVisionContent(messages)) {
    return process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";
  }
  return process.env.GROQ_MODEL || "llama-3.1-8b-instant";
}

async function* groqStreamWithUsage(rawStream, model, priorUsage = null) {
  let usageAcc = priorUsage ? { ...priorUsage } : emptyUsage();

  for await (const chunk of rawStream) {
    if (chunk.usage) {
      usageAcc = mergeUsage(usageAcc, chunk.usage);
      continue;
    }
    yield chunk;
  }

  if (usageAcc.prompt_tokens || usageAcc.completion_tokens) {
    yield { usage: usageAcc, model };
  }
}

function* chunkText(text) {
  if (!text) return;
  const parts = text.split(/(\s+)/);
  let buffer = "";
  for (const part of parts) {
    buffer += part;
    if (buffer.length >= 10) {
      yield buffer;
      buffer = "";
    }
  }
  if (buffer) yield buffer;
}

async function executeWebSearchToolCall(toolCall) {
  let args = {};
  try {
    args = JSON.parse(toolCall.function?.arguments || "{}");
  } catch {
    args = {};
  }

  const searchData = await webSearch(args.query);
  return formatSearchResults(searchData);
}

/**
 * Groq tool-routing pass, then stream the final answer.
 */
async function* groqStreamChatWithWebSearch(messages, options, callbacks) {
  const model = resolveGroqModel(messages, options);
  let priorUsage = emptyUsage();
  let routingMessages = messages;

  try {
    const routing = await groqClient.chat.completions.create({
      model,
      messages,
      tools: [WEB_SEARCH_TOOL],
      tool_choice: "auto",
      temperature: options.temperature ?? 0.3,
      max_tokens: 1024,
      stream: false,
    });

    if (routing.usage) {
      priorUsage = mergeUsage(priorUsage, routing.usage);
    }

    const choice = routing.choices[0];
    const assistantMessage = choice?.message;
    const toolCalls = assistantMessage?.tool_calls;

    if (toolCalls?.length) {
      callbacks.onSearching?.();

      const followUp = [...messages, assistantMessage];

      for (const toolCall of toolCalls) {
        if (toolCall.function?.name !== "web_search") continue;

        let toolContent;
        try {
          toolContent = await executeWebSearchToolCall(toolCall);
        } catch (err) {
          toolContent = formatSearchResults({
            success: false,
            error: err.message,
            results: [],
          });
        }

        followUp.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: toolContent,
        });
      }

      routingMessages = followUp;
    } else if (assistantMessage?.content) {
      for (const piece of chunkText(assistantMessage.content)) {
        yield { choices: [{ delta: { content: piece } }] };
      }
      if (priorUsage.prompt_tokens || priorUsage.completion_tokens) {
        yield { usage: priorUsage, model };
      }
      return;
    }
  } catch (err) {
    if (isGroqFallbackError(err)) throw err;
    console.warn("[LLM] Web search routing failed, falling back to normal stream:", err.message);
  }

  const rawStream = await groqClient.chat.completions.create({
    model: resolveGroqModel(routingMessages, options),
    messages: routingMessages,
    temperature: options.temperature ?? 0.3,
    max_tokens: 2048,
    stream: true,
    stream_options: { include_usage: true },
    frequency_penalty: options.regenerate ? 0.6 : 0.1,
    presence_penalty: options.regenerate ? 0.6 : 0.1,
  });

  yield* groqStreamWithUsage(rawStream, model, priorUsage);
}

// ── Internal: Groq streaming ──────────────────────────────────
async function groqStreamChat(messages, options = {}) {
  const model = resolveGroqModel(messages, options);
  const body = {
    model,
    messages,
    temperature: options.temperature ?? 0.3,
    max_tokens: 2048,
    stream: true,
    stream_options: { include_usage: true },
    frequency_penalty: options.regenerate ? 0.6 : 0.1,
    presence_penalty: options.regenerate ? 0.6 : 0.1,
  };

  if (!options.skipTools && isWebSearchConfigured()) {
    body.tools = [WEB_SEARCH_TOOL];
    body.tool_choice = "auto";
  }

  const rawStream = await groqClient.chat.completions.create(body);
  return groqStreamWithUsage(rawStream, model);
}

// ── Internal: Ollama streaming ────────────────────────────────
async function* ollamaStreamChat(messages, options = {}) {
  const model = process.env.OLLAMA_MODEL || "mistral";
  const res = await fetch(`${process.env.OLLAMA_BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      options: { temperature: options.temperature ?? 0.3 },
    }),
  });

  if (!res.ok) throw new Error(`Ollama error: ${res.statusText}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = decoder.decode(value).trim().split("\n");
    for (const line of lines) {
      if (!line) continue;
      try {
        const json = JSON.parse(line);
        if (json.message?.content) {
          yield { choices: [{ delta: { content: json.message.content } }] };
        }
      } catch {
        // ignore partial JSON
      }
    }
  }

  yield { usage: null, model, provider: "ollama" };
}
