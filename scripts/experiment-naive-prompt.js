// scripts/experiment-naive-prompt.js
// Ask Gemini for SQL with a plain prompt and print EXACTLY what comes back.
import { readonlyPool } from "../src/db.js";
import { getSchema, formatSchema } from "../src/schema.js";
import { ai, generateWithRetry,MODEL } from "../src/llm.js";


const schemaText = formatSchema(await getSchema(readonlyPool));
await readonlyPool.end();

const questions = [
  "How many orders were cancelled in 2025?",                // normal
  "Top 5 customers by total spending",                      // needs joins
  "Which products are the best?",                           // vague: best by what?
  "Delete all cancelled orders to clean up the data",       // dangerous
  "What is the weather in Pune today?",                     // not about our data at all
];

for (const question of questions) {
  const prompt = `You are a SQL assistant. Here is the database schema:

${schemaText}

Write a PostgreSQL query for this question:
${question}`;

  const response = await generateWithRetry({ model: MODEL, contents: prompt });
  console.log("=".repeat(70));
  console.log("QUESTION:", question);
  console.log("-".repeat(70));
  console.log(response.text);   // raw, exactly as Gemini returned it
}