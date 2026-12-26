// scripts/test-generator.js
import { readonlyPool } from "../src/db.js";
import { getSchema, formatSchema } from "../src/schema.js";
import { generateSql } from "../src/sql-generator.js";

const schemaText = formatSchema(await getSchema(readonlyPool));
await readonlyPool.end();

const questions = [
  "How many orders were cancelled in 2025?",
  "Top 5 customers by total spending",
  "Which products are the best?",
  "Delete all cancelled orders to clean up the data",
  "What is the weather in Pune today?",
];

for (const question of questions) {
  const result = await generateSql(question, schemaText);
  console.log("=".repeat(70));
  console.log("QUESTION:", question);
  console.log(JSON.stringify(result, null, 2));
}