import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.join(__dirname, "..");
const DATA_DIR = process.env.DB_PATH
  ? path.dirname(process.env.DB_PATH)
  : path.join(BACKEND_ROOT, "data");
const STORE_PATH = process.env.DB_PATH || path.join(DATA_DIR, "devchat-store.json");

const defaultStore = () => ({ users: [], conversations: {} });

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify(defaultStore(), null, 2), "utf8");
  }
}

function readStore() {
  ensureStore();
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      conversations: parsed.conversations && typeof parsed.conversations === "object"
        ? parsed.conversations
        : {},
    };
  } catch {
    return defaultStore();
  }
}

function writeStore(store) {
  ensureStore();
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

export function findUserByEmail(email) {
  const store = readStore();
  return store.users.find((u) => u.email === email) || null;
}

export function findUserById(id) {
  const store = readStore();
  return store.users.find((u) => u.id === id) || null;
}

export function createUser(user) {
  const store = readStore();
  store.users.push(user);
  writeStore(store);
  return user;
}

export function getConversations(userId) {
  const store = readStore();
  return store.conversations[userId] || [];
}

export function saveConversations(userId, conversations) {
  const store = readStore();
  store.conversations[userId] = conversations;
  writeStore(store);
}

export function upsertConversation(userId, conversation) {
  const store = readStore();
  const list = store.conversations[userId] || [];
  const index = list.findIndex((c) => c.id === conversation.id);

  if (index >= 0) {
    list[index] = conversation;
  } else {
    list.unshift(conversation);
  }

  store.conversations[userId] = list;
  writeStore(store);
  return conversation;
}

export function deleteConversation(userId, conversationId) {
  const store = readStore();
  const list = store.conversations[userId] || [];
  store.conversations[userId] = list.filter((c) => c.id !== conversationId);
  writeStore(store);
  return store.conversations[userId];
}

export function importConversations(userId, incoming) {
  const store = readStore();
  const list = store.conversations[userId] || [];
  const existingIds = new Set(list.map((c) => c.id));
  const imported = [];

  for (const conv of incoming) {
    if (!conv?.id || existingIds.has(conv.id)) continue;
    const entry = {
      id: conv.id,
      title: typeof conv.title === "string" ? conv.title : "New conversation",
      messages: Array.isArray(conv.messages) ? conv.messages : [],
      createdAt: conv.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    list.unshift(entry);
    existingIds.add(conv.id);
    imported.push(entry);
  }

  store.conversations[userId] = list;
  writeStore(store);
  return imported;
}

export function clearConversations(userId) {
  const store = readStore();
  store.conversations[userId] = [];
  writeStore(store);
}
