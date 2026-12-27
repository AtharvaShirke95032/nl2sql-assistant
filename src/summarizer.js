// src/summarizer.js
import { generateWithRetry, MODEL } from "./llm.js";

const MAX_ROWS_FOR_SUMMARY = 20;

export async function summarizeResult(question, columns, rows) {
  // Nothing found → no need to ask the AI
  if (rows.length === 0) {
    return "No matching data was found for this question.";
  }

  const sample = rows.slice(0, MAX_ROWS_FOR_SUMMARY);
  const partial = rows.length > sample.length;

  const prompt = `Question: ${question}
Result columns: ${columns.join(", ")}
Rows returned: ${rows.length}${partial ? ` (only the first ${sample.length} are shown below)` : ""}
Rows (JSON):
${JSON.stringify(sample)}

Answer the question in 1-2 plain sentences for a non-technical reader.
Use ONLY the numbers in these rows. Never invent or estimate numbers.
${partial ? "Mention that this is based on the top results." : ""}`;

  const response = await generateWithRetry({ model: MODEL, contents: prompt });
  return response.text.trim();
}