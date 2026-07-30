import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "..", "data");
const STORE_PATH = path.join(DATA_DIR, "usage-store.json");

/** Groq paid-tier pricing (USD per 1M tokens) — update if Groq changes rates */
export const GROQ_PRICING_PER_MILLION = {
  "llama-3.1-8b-instant": { input: 0.05, output: 0.08 },
  "llama-3.3-70b-versatile": { input: 0.59, output: 0.79 },
  "llama-3.1-70b-versatile": { input: 0.59, output: 0.79 },
  "meta-llama/llama-4-scout-17b-16e-instruct": { input: 0.11, output: 0.34 },
  "gemma2-9b-it": { input: 0.2, output: 0.2 },
  default: { input: 0.1, output: 0.1 },
};

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function emptyBucket() {
  return {
    prompt_tokens: 0,
    completion_tokens: 0,
    total_tokens: 0,
    estimated_cost_usd: 0,
    request_count: 0,
  };
}

function defaultOwnerStats() {
  return {
    allTime: emptyBucket(),
    today: { ...emptyBucket(), date: todayKey() },
  };
}

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify({ owners: {} }, null, 2), "utf8");
  }
}

function readStore() {
  ensureStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
    return parsed?.owners && typeof parsed.owners === "object"
      ? { owners: parsed.owners }
      : { owners: {} };
  } catch {
    return { owners: {} };
  }
}

function writeStore(store) {
  ensureStore();
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

export function estimateCostUsd(model, promptTokens, completionTokens) {
  const rates = GROQ_PRICING_PER_MILLION[model] || GROQ_PRICING_PER_MILLION.default;
  const inputCost = (promptTokens / 1_000_000) * rates.input;
  const outputCost = (completionTokens / 1_000_000) * rates.output;
  return inputCost + outputCost;
}

function addUsageToBucket(bucket, usage, cost) {
  bucket.prompt_tokens += usage.prompt_tokens || 0;
  bucket.completion_tokens += usage.completion_tokens || 0;
  bucket.total_tokens += usage.total_tokens || (usage.prompt_tokens || 0) + (usage.completion_tokens || 0);
  bucket.estimated_cost_usd += cost;
  bucket.request_count += 1;
}

function normalizeOwnerStats(raw) {
  const stats = raw || defaultOwnerStats();
  const today = todayKey();
  if (stats.today?.date !== today) {
    stats.today = { ...emptyBucket(), date: today };
  }
  if (!stats.allTime) stats.allTime = emptyBucket();
  return stats;
}

/**
 * Record token usage for an owner (guest id or logged-in user id).
 */
export function recordUsage(ownerId, usage, model) {
  if (!ownerId || !usage) return getUsageStats(ownerId);

  const prompt = usage.prompt_tokens || 0;
  const completion = usage.completion_tokens || 0;
  if (prompt === 0 && completion === 0) return getUsageStats(ownerId);

  const cost = estimateCostUsd(model, prompt, completion);
  const store = readStore();
  const stats = normalizeOwnerStats(store.owners[ownerId]);

  addUsageToBucket(stats.today, usage, cost);
  addUsageToBucket(stats.allTime, usage, cost);

  store.owners[ownerId] = stats;
  writeStore(store);

  return formatStats(stats, model);
}

export function getUsageStats(ownerId) {
  const store = readStore();
  const stats = normalizeOwnerStats(store.owners[ownerId]);
  return formatStats(stats);
}

export function resetUsageStats(ownerId) {
  const store = readStore();
  store.owners[ownerId] = defaultOwnerStats();
  writeStore(store);
  return getUsageStats(ownerId);
}

function formatStats(stats, lastModel) {
  return {
    today: {
      date: stats.today.date,
      prompt_tokens: stats.today.prompt_tokens,
      completion_tokens: stats.today.completion_tokens,
      total_tokens: stats.today.total_tokens,
      estimated_cost_usd: roundUsd(stats.today.estimated_cost_usd),
      request_count: stats.today.request_count,
    },
    allTime: {
      prompt_tokens: stats.allTime.prompt_tokens,
      completion_tokens: stats.allTime.completion_tokens,
      total_tokens: stats.allTime.total_tokens,
      estimated_cost_usd: roundUsd(stats.allTime.estimated_cost_usd),
      request_count: stats.allTime.request_count,
    },
    lastModel: lastModel || null,
    pricingNote: "Estimated cost uses Groq paid-tier list pricing for reference.",
  };
}

function roundUsd(n) {
  return Math.round(n * 1_000_000) / 1_000_000;
}

export function mergeUsage(a, b) {
  if (!a) return b ? { ...b } : null;
  if (!b) return { ...a };
  return {
    prompt_tokens: (a.prompt_tokens || 0) + (b.prompt_tokens || 0),
    completion_tokens: (a.completion_tokens || 0) + (b.completion_tokens || 0),
    total_tokens: (a.total_tokens || 0) + (b.total_tokens || 0),
  };
}

export function emptyUsage() {
  return { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
}
