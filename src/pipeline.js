// src/pipeline.js
import { generateSql } from "./sql-generator.js";
import { validateSql } from "./validator.js";
import { readonlyPool } from "./db.js";
import { summarizeResult } from "./summarizer.js";

const MAX_ATTEMPTS = 3;   // first try + 2 fixes

export async function askQuestion(
  question,
  { schemaText, allowedTables },
  { maxAttempts = MAX_ATTEMPTS, summarize = true } = {},   // optional, used by the benchmark
) {
  const failedAttempts = [];   // grows with each failure, sent back to the AI

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // 1. English → SQL (with earlier failures, if any)
    const generated = await generateSql(question, schemaText, failedAttempts);
    if (generated.type === "refuse") {
      return { status: "refused", question, reason: generated.reason, attempts: attempt };
    }

    // 2. Safety check → if blocked, tell the AI why and try again
    const check = validateSql(generated.sql, allowedTables);
    if (!check.ok) {
      console.warn(`🔁 Attempt ${attempt} blocked: ${check.reason}`);
      failedAttempts.push({ sql: generated.sql, error: `Blocked by safety rules: ${check.reason}` });
      continue;
    }

    // 3. Run it → if Postgres errors, tell the AI and try again
    let result;
    try {
      result = await readonlyPool.query(check.sql);
    } catch (err) {
      console.warn(`🔁 Attempt ${attempt} failed: ${err.message}`);
      failedAttempts.push({ sql: generated.sql, error: `Database error: ${err.message}` });
      continue;
    }

    // 4. Plain-English answer (optional)
    const columns = result.fields.map((f) => f.name);
    let answer = null;
    if (summarize) {
      try {
        answer = await summarizeResult(question, columns, result.rows);
      } catch (err) {
        console.warn("⚠️ Summary failed, returning rows only:", err.message);
      }
    }

    // 5. Success
    return {
      status: "ok",
      question,
      answer,
      sql: generated.sql,
      explanation: generated.explanation,
      assumptions: generated.assumptions,
      attempts: attempt,
      columns,
      rows: result.rows,
      rowCount: result.rowCount,
    };
  }

  // All attempts failed → return the last error, plus the full history
  const last = failedAttempts.at(-1);
  return {
    status: "error",
    question,
    sql: last.sql,
    error: last.error,
    attempts: maxAttempts,
    failedAttempts,
  };
}