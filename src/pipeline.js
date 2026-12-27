// src/pipeline.js
import { generateSql } from "./sql-generator.js";
import { validateSql } from "./validator.js";
import { readonlyPool } from "./db.js";
import { summarizeResult } from "./summarizer.js";

export async function askQuestion(question, { schemaText, allowedTables }) {
  // 1. English → SQL (or a refusal)
  const generated = await generateSql(question, schemaText);
  if (generated.type === "refuse") {
    return { status: "refused", question, reason: generated.reason };
  }

  // 2. Safety check
  const check = validateSql(generated.sql, allowedTables);
  if (!check.ok) {
    return { status: "blocked", question, sql: generated.sql, reason: check.reason };
  }

  // 3. Run the SAFE version (wrapped with LIMIT 100) as the readonly user
  let result;
  try {
    result = await readonlyPool.query(check.sql);
  } catch (err) {
    return { status: "error", question, sql: generated.sql, error: `Database error: ${err.message}` };
  }
    // 4. Plain-English answer (optional: if it fails, still return the rows)
  const columns = result.fields.map((f) => f.name);
  let answer = null;
  try {
    answer = await summarizeResult(question, columns, result.rows);
  } catch (err) {
    console.warn("⚠️ Summary failed, returning rows only:", err.message);
  }

  // 5. Success
  return {
    status: "ok",
    question,
    answer,
    sql: generated.sql,
    explanation: generated.explanation,
    assumptions: generated.assumptions,
    columns,
    rows: result.rows,
    rowCount: result.rowCount,
  };

}