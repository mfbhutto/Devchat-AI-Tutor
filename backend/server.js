import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import chatRouter from "./routes/chat.js";
import healthRouter from "./routes/health.js";
import ingestRouter from "./routes/ingest.js";
import memoryRouter from "./routes/memory.js";
import authRouter from "./routes/auth.js";
import conversationsRouter from "./routes/conversations.js";
import executeRouter from "./routes/execute.js";
import usageRouter from "./routes/usage.js";
import quizRouter from "./routes/quiz.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// ── Middleware ──────────────────────────────────────────────
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Guest-Id"],
  })
);

app.use(express.json({ limit: "10mb" }));

// ── Routes ──────────────────────────────────────────────────
app.use("/api/chat", chatRouter);
app.use("/api/health", healthRouter);
app.use("/api/ingest", ingestRouter);
app.use("/api/memory", memoryRouter);
app.use("/api/auth", authRouter);
app.use("/api/conversations", conversationsRouter);
app.use("/api/execute", executeRouter);
app.use("/api/usage", usageRouter);
app.use("/api/quiz", quizRouter);

// ── 404 handler ─────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// ── Global error handler ─────────────────────────────────────
app.use((err, req, res, next) => {
  console.error("[Server Error]", err);
  res.status(500).json({ error: "Internal server error", detail: err.message });
});

// ── Start ────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Chatbot backend running on http://localhost:${PORT}`);
  console.log(`   LLM Provider : ${process.env.LLM_PROVIDER}`);
  console.log(`   ChromaDB     : ${process.env.CHROMA_URL}`);
  console.log(`   Frontend     : ${process.env.FRONTEND_URL}`);
  console.log(`   Auth         : enabled (file store)`);
  console.log(`   Piston       : ${process.env.PISTON_URL || "http://localhost:2000"}\n`);
});