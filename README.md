# DevChat

An AI coding tutor with RAG, in-browser code execution, quizzes, and branched conversations.

**Stack:** React + Vite frontend · Express backend · Groq / Ollama · ChromaDB · Piston

---

## Features

- **Streaming chat** with beginner / intermediate / advanced difficulty modes
- **RAG knowledge base** — upload PDFs or text; answers pull from your docs via ChromaDB
- **Long-term memory** — remembers facts you ask it to keep across sessions
- **Code runner** — execute code in the chat via [Piston](https://github.com/engineer-man/piston)
- **Quiz mode** — generate and take quizzes on topics you’ve been learning
- **Branched conversations** — regenerate replies and navigate alternate message paths
- **Auth + guest mode** — sign up / log in, or use the app without an account
- **Web search** — optional Serper-powered lookup for fresher answers
- **Usage stats** — track how much you’ve been chatting

---

## Project structure

```
Chatbot/
├── frontend/          # React (Vite) UI
├── backend/           # Express API + LLM / RAG / auth services
└── .piston-cli/       # Optional helper for installing Piston runtimes
```

---

## Prerequisites

- **Node.js** 18+
- **Docker** (for ChromaDB and Piston)
- A **Groq API key** ([console.groq.com](https://console.groq.com)) *or* a local **Ollama** install
- (Optional) **Serper API key** for web search ([serper.dev](https://serper.dev))

---

## Quick start

### 1. Start ChromaDB

```bash
docker run -d --name chromadb -p 8000:8000 chromadb/chroma
```

### 2. Start Piston (code runner)

```bash
docker run -d --name piston --privileged \
  -e PISTON_RUN_TIMEOUT=15000 \
  -e PISTON_RUN_CPU_TIME=15000 \
  -v piston-data:/piston/packages \
  -p 2000:2000 \
  ghcr.io/engineer-man/piston
```

Install language runtimes as needed, for example:

```bash
cd .piston-cli/cli
node index.js -u http://127.0.0.1:2000 ppman install python
node index.js -u http://127.0.0.1:2000 ppman install javascript
```

### 3. Backend

```bash
cd backend
cp .env.example .env   # or create .env from the template below
npm install
npm run dev
```

API runs at `http://localhost:3001`.

### 4. Frontend

```bash
cd frontend
npm install
npm run dev
```

App runs at `http://localhost:5173`.

---

## Environment variables

### Backend (`backend/.env`)

```env
# LLM: "groq" or "ollama"
LLM_PROVIDER=groq

GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=llama-3.1-8b-instant
GROQ_VISION_MODEL=meta-llama/llama-4-scout-17b-16e-instruct

OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=mistral
EMBEDDING_MODEL=nomic-embed-text

CHROMA_URL=http://localhost:8000
CHROMA_COLLECTION=skills_knowledge

PORT=3001
FRONTEND_URL=http://localhost:5173

JWT_SECRET=change-this-in-production

# Optional web search
SERPER_API_KEY=your_serper_api_key

PISTON_URL=http://localhost:2000
PISTON_COMPILE_TIMEOUT_MS=10000
PISTON_RUN_TIMEOUT_MS=15000
```

### Frontend (`frontend/.env`)

```env
VITE_API_URL=http://localhost:3001
```

> **Never commit `.env` files.** They contain API keys and secrets.

---

## API overview

| Route | Purpose |
|-------|---------|
| `POST /api/chat` | Streaming chat (SSE) with RAG + memory |
| `POST /api/auth/*` | Register / login |
| `/api/conversations` | Save and load chats |
| `/api/ingest` | Upload PDFs / text into the knowledge base |
| `/api/memory` | User long-term memories |
| `/api/execute` | Run code via Piston |
| `/api/quiz` | Generate quizzes |
| `/api/usage` | Usage statistics |
| `GET /api/health` | Health check |

---

## Scripts

| Location | Command | Description |
|----------|---------|-------------|
| `backend` | `npm run dev` | Start API with hot reload |
| `backend` | `npm start` | Start API in production mode |
| `frontend` | `npm run dev` | Start Vite dev server |
| `frontend` | `npm run build` | Production build |
| `frontend` | `npm run preview` | Preview production build |

---

## Notes

- Embeddings use **Ollama** (`nomic-embed-text`) even when chat uses Groq — keep Ollama running if you rely on RAG.
- Guest chats are stored in the browser; signed-in users sync conversations through the API.
- Change `JWT_SECRET` before deploying anywhere public.
