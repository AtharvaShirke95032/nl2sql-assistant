// src/server.js
import express from "express";
import { z } from "zod";
import { readonlyPool } from "./db.js";
import { assertReadOnlyUser } from "./safety-check.js";
import { getSchema, formatSchema } from "./schema.js";
import { askQuestion } from "./pipeline.js";
import { redisClient } from "./redis.js";
import { rateLimiter } from "atomic-ratelimit";

const PORT = process.env.PORT || 3000;

// ---------- Startup (runs once, before accepting requests) ----------
await assertReadOnlyUser(readonlyPool);                 // crash if not read-only
const schema = await getSchema(readonlyPool);           // read the database structure
const schemaText = formatSchema(schema);                // text for the AI
const allowedTables = Object.keys(schema.tables);       // list for the validator
console.log(`📚 Schema loaded: ${allowedTables.length} tables (${allowedTables.join(", ")})`);

await redisClient.connect();
console.log("🧮 Connected to Redis");
// ---------- Input rules for /ask ----------
const AskBody = z.object({
  question: z
    .string()
    .trim()
    .min(1, "question cannot be empty")
    .max(500, "question is too long (max 500 characters)"),
});

// ---------- The app ----------
const app = express();
app.set("trust proxy", 1);   // behind Render's proxy: use the real visitor IP for rate limiting
app.use(express.json({ limit: "10kb" }));   // read JSON bodies, reject anything bigger than 10 KB
app.use(express.static("public"));           // the frontend (public/index.html, styles.css, app.js)

// Quick check that the server is alive
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// At most 5 questions per minute per IP
const askLimiter = rateLimiter({
  client: redisClient,
  name: "ask",
  algorithm: "token-bucket",
  limit: 5,
  windowMs: 60_000,
  failOpen: false,   // Redis down → 503, never unlimited AI calls
});

app.post("/ask",askLimiter, async (req, res) => {
  // 1. Check the input
  const parsed = AskBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ status: "error", error: parsed.error.issues[0].message });
  }
  const { question } = parsed.data;

  // 2. Run the pipeline
  try {
    const result = await askQuestion(question, { schemaText, allowedTables });
    res.json(result);
  } catch (err) {
    // Something outside the normal flow failed, usually Gemini being unavailable
    console.error("❌ /ask failed:", err.message);
    const busy = err.status === 429 || err.status === 503;
    res.status(busy ? 503 : 500).json({
      status: "error",
      error: busy
        ? "The AI service is busy right now. Please try again in a moment."
        : "Something went wrong while answering your question.",
    });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});